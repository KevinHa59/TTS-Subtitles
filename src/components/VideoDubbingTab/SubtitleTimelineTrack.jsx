import { useEffect, useRef, useState } from "react";
import { DEFAULT_TEXT_TRACK_ID } from "./constants";
import {
  formatDuration,
  formatElapsed,
  formatTimelineRulerTime,
} from "./helpers";

import { useVideoDubbing } from "./VideoDubbingContext";
import {
  useSubtitleTimelineCursor,
  useSubtitleTimelineCursorSelector,
} from "./videoDubbingTimeStore";
import SubtitleAudioTimelineTrack from "../video-dubbing/SubtitleAudioTimelineTrack";
import { Stack } from "@mui/material";

function TimelinePlayhead({ subtitleTimelineDuration, subtitleTimelineWidth }) {
  const cursor = useSubtitleTimelineCursor();
  return (
    <span
      className="pointer-events-none absolute inset-y-0 z-20 border-l-2 border-rose-400"
      style={{
        left: `${(cursor / subtitleTimelineDuration) * subtitleTimelineWidth}px`,
      }}
    />
  );
}

const vocalsPeaksCache = new Map();
const ttsPeaksCache = new Map();

const WAVEFORM_TILE_WIDTH = 2500;

function WaveformTile({
  tileLeft,
  tileWidth,
  trackHeight,
  timelineWidth,
  timelineDuration,
  waveform,
  color,
}) {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (
      !canvas ||
      tileWidth <= 0 ||
      waveform.status !== "ready" ||
      !waveform.peaks?.length ||
      timelineWidth <= 0 ||
      timelineDuration <= 0
    ) {
      return;
    }
    const pixelRatio = window.devicePixelRatio || 1;
    canvas.width = Math.round(tileWidth * pixelRatio);
    canvas.height = Math.round(trackHeight * pixelRatio);
    canvas.style.width = `${tileWidth}px`;
    canvas.style.height = `${trackHeight}px`;

    const context = canvas.getContext("2d");
    if (!context) return;
    context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    context.clearRect(0, 0, tileWidth, trackHeight);

    const center = trackHeight / 2;
    const sampleStep =
      (waveform.duration || timelineDuration) / waveform.peaks.length;
    context.strokeStyle = color;
    context.lineWidth = 1;
    context.beginPath();

    for (let x = 0; x < tileWidth; x += 2) {
      const globalX = tileLeft + x;
      const time = (globalX / timelineWidth) * timelineDuration;
      const sampleIndex = Math.floor(time / sampleStep);
      const peak = waveform.peaks[sampleIndex] || 0;
      const amplitude = Math.max(1, peak * (trackHeight * 0.44));
      context.moveTo(x + 0.5, center - amplitude);
      context.lineTo(x + 0.5, center + amplitude);
    }
    context.stroke();
  }, [
    tileLeft,
    tileWidth,
    trackHeight,
    timelineWidth,
    timelineDuration,
    waveform,
    color,
  ]);

  return (
    <canvas
      ref={canvasRef}
      className="pointer-events-none absolute top-0 block"
      style={{
        left: `${tileLeft}px`,
        width: `${tileWidth}px`,
        height: `${trackHeight}px`,
      }}
    />
  );
}

function WaveformCanvasLayer({
  waveform,
  timelineWidth,
  timelineDuration,
  trackHeight,
  color,
}) {
  if (
    waveform?.status !== "ready" ||
    !waveform.peaks?.length ||
    timelineWidth <= 0 ||
    timelineDuration <= 0
  ) {
    return null;
  }

  const tileCount = Math.ceil(timelineWidth / WAVEFORM_TILE_WIDTH);
  const tiles = [];
  for (let i = 0; i < tileCount; i += 1) {
    const tileLeft = i * WAVEFORM_TILE_WIDTH;
    const tileWidth = Math.min(WAVEFORM_TILE_WIDTH, timelineWidth - tileLeft);
    tiles.push(
      <WaveformTile
        key={i}
        tileLeft={tileLeft}
        tileWidth={tileWidth}
        trackHeight={trackHeight}
        timelineWidth={timelineWidth}
        timelineDuration={timelineDuration}
        waveform={waveform}
        color={color}
      />,
    );
  }
  return <>{tiles}</>;
}

function getWaveformPeaks(audioBuffer) {
  const peakCount = Math.max(
    1,
    Math.min(6000, Math.ceil(audioBuffer.duration * 8)),
  );
  const peaks = new Array(peakCount).fill(0);
  for (
    let channelIndex = 0;
    channelIndex < audioBuffer.numberOfChannels;
    channelIndex += 1
  ) {
    const samples = audioBuffer.getChannelData(channelIndex);
    for (let peakIndex = 0; peakIndex < peakCount; peakIndex += 1) {
      const start = Math.floor((peakIndex * samples.length) / peakCount);
      const end = Math.max(
        start + 1,
        Math.floor(((peakIndex + 1) * samples.length) / peakCount),
      );
      let peak = 0;
      for (let sampleIndex = start; sampleIndex < end; sampleIndex += 1) {
        peak = Math.max(peak, Math.abs(samples[sampleIndex]));
      }
      peaks[peakIndex] = Math.max(peaks[peakIndex], peak);
    }
  }
  return peaks;
}

export default function SubtitleTimelineTrack(props) {
  const context = useVideoDubbing();
  const {
    activeTextTrackId,
    endSceneDurationSeconds,
    endSceneEnabled,
    job,
    previewSubtitleCues,
    seekSubtitleTimeline,
    selectedSubtitleAudioClipId,
    selectedSubtitleCue,
    selectedSubtitleCues,
    selectedTextOverlay,
    setActiveTextTrackId,
    setSelectedSubtitleAudioClipId,
    setSelectedSubtitleCue,
    setSelectedSubtitleCues,
    setSelectedTextOverlay,
    startSubtitleTimelineDrag,
    subtitleAudioClips = [],
    subtitleTimelineDuration,
    subtitleTimelineItems,
    subtitleTimelineLaneEnds,
    subtitleTimelineScrollRef,
    subtitleTimelineStep,
    subtitleTimelineTicks,
    subtitleTimelineTrackRef,
    subtitleTimelineWidth,
    textOverlays,
    textTimelineLanes,
    textTracks,
    requestMasterEdit,
    runMasterEditAction,
    showTtsMasterTimeline,
  } = { ...context, ...props };
  const activeSubtitleCueIndexes = useSubtitleTimelineCursorSelector((cursor) =>
    subtitleTimelineItems
      .filter(({ cue }) => cue.startTime <= cursor && cue.endTime >= cursor)
      .map(({ index }) => index)
      .join(","),
  );
  const activeSubtitleCueIndexSet = new Set(
    activeSubtitleCueIndexes
      ? activeSubtitleCueIndexes.split(",").map(Number)
      : [],
  );

  const [waveform, setWaveform] = useState({ status: "missing" });
  const [ttsWaveform, setTtsWaveform] = useState({ status: "missing" });
  const [draggingClip, setDraggingClip] = useState(null);
  const [clipPositions, setClipPositions] = useState({});
  // Marquee selection state: { startX, currentX } | null (coordinates in timeline pixels)
  const [marquee, setMarquee] = useState(null);
  // Ref to suppress onClick after a marquee drag (pointer events fire before click)
  const marqueeDraggedRef = useRef(false);

  const ttsMasterAvailable = Boolean(
    job?.masterGeneration?.sizeBytes &&
    job?.masterGeneration?.durationSeconds !== undefined,
  );
  const ttsMasterVersion =
    job?.masterGeneration?.audioVersion ||
    job?.masterGeneration?.sizeBytes ||
    0;
  const masterEdit = job?.masterEdit;
  const ttsMasterUrl =
    ttsMasterAvailable && job?.id
      ? masterEdit?.clips?.length
        ? `/api/video-dubbing/jobs/${job.id}/master-edit/preview?v=${masterEdit.updatedAt}`
        : `/api/video-dubbing/jobs/${job.id}/master-audio?v=${ttsMasterVersion}`
      : undefined;

  const vocalsAvailable = Boolean(job?.separation?.vocalsSizeBytes);
  const vocalsUrl =
    vocalsAvailable && job?.id
      ? `/api/video-dubbing/jobs/${job.id}/separation/vocals`
      : undefined;

  useEffect(() => {
    if (!vocalsUrl || !job?.id) {
      setWaveform({ status: "missing" });
      return;
    }
    const cacheKey = `${job.id}_${job.separation?.vocalsSizeBytes || 0}`;
    if (vocalsPeaksCache.has(cacheKey)) {
      setWaveform(vocalsPeaksCache.get(cacheKey));
      return;
    }

    let disposed = false;
    const controller = new AbortController();
    let audioContext = null;
    setWaveform({ status: "loading" });

    void (async () => {
      try {
        if (!window.AudioContext) {
          throw new Error("Trình duyệt không hỗ trợ giải mã âm thanh.");
        }
        audioContext = new window.AudioContext();
        const response = await fetch(vocalsUrl, {
          cache: "no-store",
          signal: controller.signal,
        });
        if (!response.ok) {
          throw new Error(`Tải audio thất bại (${response.status}).`);
        }
        const audioBuffer = await audioContext.decodeAudioData(
          await response.arrayBuffer(),
        );
        const peaks = getWaveformPeaks(audioBuffer);
        const data = {
          status: "ready",
          peaks,
          duration: audioBuffer.duration,
        };
        vocalsPeaksCache.set(cacheKey, data);
        if (!disposed) {
          setWaveform(data);
        }
      } catch (error) {
        if (controller.signal.aborted) return;
        if (!disposed) {
          setWaveform({
            status: "unavailable",
            error: error instanceof Error ? error.message : String(error),
          });
        }
      } finally {
        if (audioContext && audioContext.state !== "closed") {
          void audioContext.close();
        }
      }
    })();

    return () => {
      disposed = true;
      controller.abort();
      if (audioContext && audioContext.state !== "closed") {
        void audioContext.close();
      }
    };
  }, [vocalsUrl, job?.id, job?.separation?.vocalsSizeBytes]);

  useEffect(() => {
    if (!ttsMasterUrl || !job?.id || !showTtsMasterTimeline) {
      setTtsWaveform({ status: "missing" });
      return;
    }
    const cacheKey = `${job.id}_${ttsMasterVersion}_${masterEdit?.updatedAt || 0}`;
    if (ttsPeaksCache.has(cacheKey)) {
      setTtsWaveform(ttsPeaksCache.get(cacheKey));
      return;
    }

    let disposed = false;
    const controller = new AbortController();
    let audioContext = null;
    setTtsWaveform({ status: "loading" });

    void (async () => {
      try {
        if (!window.AudioContext) {
          throw new Error("Trình duyệt không hỗ trợ giải mã âm thanh.");
        }
        audioContext = new window.AudioContext();
        const response = await fetch(ttsMasterUrl, {
          cache: "no-store",
          signal: controller.signal,
        });
        if (!response.ok) {
          throw new Error(`Tải audio thất bại (${response.status}).`);
        }
        const audioBuffer = await audioContext.decodeAudioData(
          await response.arrayBuffer(),
        );
        const peaks = getWaveformPeaks(audioBuffer);
        const data = {
          status: "ready",
          peaks,
          duration: audioBuffer.duration,
        };
        ttsPeaksCache.set(cacheKey, data);
        if (!disposed) {
          setTtsWaveform(data);
        }
      } catch (error) {
        if (controller.signal.aborted) return;
        if (!disposed) {
          setTtsWaveform({
            status: "unavailable",
            error: error instanceof Error ? error.message : String(error),
          });
        }
      } finally {
        if (audioContext && audioContext.state !== "closed") {
          void audioContext.close();
        }
      }
    })();

    return () => {
      disposed = true;
      controller.abort();
      if (audioContext && audioContext.state !== "closed") {
        void audioContext.close();
      }
    };
  }, [
    ttsMasterUrl,
    job?.id,
    ttsMasterVersion,
    masterEdit?.updatedAt,
    showTtsMasterTimeline,
  ]);

  const TTS_TRACK_HEIGHT = 50;
  const selectedAudioClipCueId =
    subtitleAudioClips.find((c) => c.id === selectedSubtitleAudioClipId)
      ?.cueId ?? null;

  return (
    <Stack
      ref={subtitleTimelineScrollRef}
      data-video-dubbing-timeline
      tabIndex={0}
      aria-label="Timeline phụ đề và card nhân vật"
      // className="max-h-96 overflow-auto overscroll-contain rounded-lg border border-slate-800 bg-slate-900/50"
      sx={{
        maxHeight: 384, // max-h-96 = 24rem
        overflow: "auto",
        overscrollBehavior: "contain",
        borderRadius: 2, // rounded-lg = 8px
        border: "1px solid",
        borderColor: "#1e293b", // slate-800
        backgroundColor: "rgba(15, 23, 42, 0.5)", // slate-900/50
      }}
    >
      <Stack
        style={{
          width: `${subtitleTimelineWidth}px`,
        }}
      >
        <Stack
          // className="relative h-7 cursor-crosshair border-b border-slate-700 bg-slate-950/80"
          sx={{
            position: "relative",
            height: 28, // h-7 = 1.75rem
            cursor: "crosshair",
            borderBottom: "1px solid",
            borderColor: "#334155", // slate-700
            backgroundColor: "rgba(2, 6, 23, 0.8)", // slate-950/80
          }}
          onClick={(event) => {
            setSelectedSubtitleAudioClipId?.(null);
            setSelectedSubtitleCue(null);
            setSelectedTextOverlay(null);
            const bounds = event.currentTarget.getBoundingClientRect();
            const position = Math.max(
              0,
              Math.min(1, (event.clientX - bounds.left) / bounds.width),
            );
            seekSubtitleTimeline(position * subtitleTimelineDuration);
          }}
        >
          {subtitleTimelineTicks.map((tick) => (
            <span
              key={tick}
              className="absolute top-1 text-[9px] tabular-nums text-slate-500"
              style={{
                left: `${(tick / subtitleTimelineDuration) * subtitleTimelineWidth}px`,
              }}
            >
              {formatTimelineRulerTime(tick, subtitleTimelineStep)}
            </span>
          ))}
        </Stack>
        <Stack
          ref={subtitleTimelineTrackRef}
          style={{}}
          sx={{
            position: "relative",
            cursor: "crosshair",
            backgroundColor: "rgba(2, 6, 23, 0.3)", // slate-950/30
            height: `${Math.max(35, subtitleTimelineLaneEnds.length * 25 + (endSceneEnabled ? 25 : 0) + 10)}px`,
          }}
          onClick={(event) => {
            if (event.target !== event.currentTarget) return;
            // Suppress click if a marquee drag just occurred (pointerUp fires before click)
            if (marqueeDraggedRef.current) {
              marqueeDraggedRef.current = false;
              return;
            }
            setSelectedSubtitleAudioClipId?.(null);
            setSelectedSubtitleCue(null);
            setSelectedTextOverlay(null);
            const bounds = event.currentTarget.getBoundingClientRect();
            const position = Math.max(
              0,
              Math.min(1, (event.clientX - bounds.left) / bounds.width),
            );
            seekSubtitleTimeline(position * subtitleTimelineDuration);
          }}
          onPointerDown={(event) => {
            if (event.target !== event.currentTarget) return;
            event.currentTarget.setPointerCapture(event.pointerId);
            const bounds = event.currentTarget.getBoundingClientRect();
            const scrollLeft =
              subtitleTimelineScrollRef?.current?.scrollLeft ?? 0;
            const x = event.clientX - bounds.left + scrollLeft;
            setMarquee({ startX: x, currentX: x });
            setSelectedSubtitleAudioClipId?.(null);
            setSelectedSubtitleCue(null);
            setSelectedTextOverlay(null);
            setSelectedSubtitleCues?.(new Set());
          }}
          onPointerMove={(event) => {
            if (!marquee) return;
            const bounds = event.currentTarget.getBoundingClientRect();
            const scrollLeft =
              subtitleTimelineScrollRef?.current?.scrollLeft ?? 0;
            const x = event.clientX - bounds.left + scrollLeft;
            setMarquee((m) => (m ? { ...m, currentX: x } : null));
          }}
          onPointerUp={(event) => {
            if (!marquee) return;
            const dragDistance = Math.abs(marquee.currentX - marquee.startX);
            if (dragDistance > 4 && subtitleTimelineItems?.length > 0) {
              // Select cues whose time range overlaps the marquee x-span
              const minX = Math.min(marquee.startX, marquee.currentX);
              const maxX = Math.max(marquee.startX, marquee.currentX);
              const minTime =
                (minX / subtitleTimelineWidth) * subtitleTimelineDuration;
              const maxTime =
                (maxX / subtitleTimelineWidth) * subtitleTimelineDuration;
              const selected = new Set(
                (subtitleTimelineItems ?? [])
                  .filter(
                    ({ cue }) =>
                      cue.startTime < maxTime && cue.endTime > minTime,
                  )
                  .map(({ index }) => index),
              );
              if (selected.size > 0) {
                setSelectedSubtitleCues?.(selected);
                // Set single selected to first item (lowest index) for style display
                const firstIndex = Math.min(...selected);
                setSelectedSubtitleCue(firstIndex);
                seekSubtitleTimeline(
                  (previewSubtitleCues ?? [])[firstIndex]?.startTime ?? 0,
                );
                // Suppress the subsequent onClick which would clear selection
                marqueeDraggedRef.current = true;
              }
            }
            setMarquee(null);
          }}
          onPointerCancel={() => setMarquee(null)}
        >
          {subtitleTimelineTicks.map((tick) => (
            <span
              key={`grid-${tick}`}
              className="pointer-events-none absolute inset-y-0 border-l border-slate-800/80"
              style={{
                left: `${(tick / subtitleTimelineDuration) * subtitleTimelineWidth}px`,
              }}
            />
          ))}
          <TimelinePlayhead
            subtitleTimelineDuration={subtitleTimelineDuration}
            subtitleTimelineWidth={subtitleTimelineWidth}
          />
          {/* Marquee selection rectangle */}
          {marquee && (
            <div
              className="pointer-events-none absolute z-30 border border-blue-400 bg-blue-400/15"
              style={{
                left: `${Math.min(marquee.startX, marquee.currentX)}px`,
                top: 0,
                width: `${Math.abs(marquee.currentX - marquee.startX)}px`,
                height: "100%",
              }}
            />
          )}

          {/* Nền waveform Voice đã tách cho timeline phụ đề đầu tiên (lane 0) */}
          <div
            className="pointer-events-none absolute left-0 top-[5px] z-0 overflow-hidden rounded-md border border-violet-500/25 bg-violet-950/20"
            style={{
              width: `${subtitleTimelineWidth}px`,
              height: "28px",
            }}
            title="Voice đã tách"
          >
            <WaveformCanvasLayer
              waveform={waveform}
              timelineWidth={subtitleTimelineWidth}
              timelineDuration={subtitleTimelineDuration}
              trackHeight={28}
              color="rgba(167, 139, 250, 0.75)"
            />
            {waveform.status === "loading" && (
              <span className="sticky left-3 top-1 text-[9px] text-violet-300/60">
                Đang tải waveform Voice đã tách…
              </span>
            )}
          </div>
          {subtitleTimelineItems.map(({ cue, index, lane }) => {
            const active = activeSubtitleCueIndexSet.has(index);
            const left =
              (cue.startTime / subtitleTimelineDuration) *
              subtitleTimelineWidth;
            const width = Math.max(
              14,
              ((cue.endTime - cue.startTime) / subtitleTimelineDuration) *
                subtitleTimelineWidth,
            );
            return (
              <div
                key={`${cue.startTime}-${cue.endTime}-${index}`}
                role="button"
                tabIndex={0}
                title={`${index + 1}. ${cue.text}\n${formatDuration(cue.startTime)} – ${formatDuration(cue.endTime)}`}
                onClick={(event) => {
                  event.stopPropagation();
                  setSelectedSubtitleAudioClipId?.(null);
                  setSelectedTextOverlay(null);
                  setSelectedSubtitleCues?.(new Set());
                  setSelectedSubtitleCue(index);
                  seekSubtitleTimeline(cue.startTime);
                }}
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    setSelectedSubtitleAudioClipId?.(null);
                    setSelectedSubtitleCues?.(new Set());
                    setSelectedSubtitleCue(index);
                    seekSubtitleTimeline(cue.startTime);
                  }
                }}
                onPointerDown={(event) => {
                  setSelectedSubtitleAudioClipId?.(null);
                  setSelectedTextOverlay(null);
                  startSubtitleTimelineDrag(
                    event,
                    index,
                    cue.startTime,
                    cue.endTime,
                    "move",
                  );
                }}
                className={`absolute z-10 flex h-7 select-none items-center overflow-hidden rounded-md border px-1 text-[9px] text-white shadow-sm ${previewSubtitleCues.length ? "cursor-grab active:cursor-grabbing" : "cursor-pointer"} ${selectedSubtitleCue === index ? "border-amber-200 bg-amber-500/30" : (selectedSubtitleCues ?? new Set()).has(index) ? "border-yellow-200 bg-yellow-500/70" : active ? "border-cyan-200 bg-cyan-500/40" : "border-cyan-500/50 bg-cyan-700/40 hover:bg-cyan-600/80"} ${selectedAudioClipCueId && cue.id === selectedAudioClipCueId ? "ring-2 ring-emerald-300" : ""}`}
                style={{
                  left: `${left}px`,
                  top: `${5 + lane * 34}px`,
                  width: `${width}px`,
                }}
              >
                {previewSubtitleCues.length > 0 && (
                  <span
                    onClick={(event) => event.stopPropagation()}
                    onPointerDown={(event) => {
                      setSelectedTextOverlay(null);
                      startSubtitleTimelineDrag(
                        event,
                        index,
                        cue.startTime,
                        cue.endTime,
                        "start",
                      );
                    }}
                    className="absolute inset-y-0 left-0 z-20 w-1.5 cursor-ew-resize bg-cyan-100/80"
                    aria-label={`Chỉnh điểm bắt đầu câu ${index + 1}`}
                  />
                )}
                <span className="pointer-events-none truncate px-1 text-white/50">
                  {index + 1}. {cue.text}
                </span>
                {previewSubtitleCues.length > 0 && (
                  <span
                    onClick={(event) => event.stopPropagation()}
                    onPointerDown={(event) => {
                      setSelectedTextOverlay(null);
                      startSubtitleTimelineDrag(
                        event,
                        index,
                        cue.startTime,
                        cue.endTime,
                        "end",
                      );
                    }}
                    className="absolute inset-y-0 right-0 z-20 w-1.5 cursor-ew-resize bg-cyan-100/80"
                    aria-label={`Chỉnh điểm kết thúc câu ${index + 1}`}
                  />
                )}
              </div>
            );
          })}
          {endSceneEnabled && job?.metadata && (
            <div
              role="button"
              tabIndex={0}
              title={`End Scene · ${formatDuration(job.metadata.durationSeconds)} – ${formatDuration(job.metadata.durationSeconds + endSceneDurationSeconds)}`}
              onClick={(event) => {
                event.stopPropagation();
                seekSubtitleTimeline(job.metadata.durationSeconds + 0.01);
              }}
              onKeyDown={(event) => {
                if (event.key === "Enter" || event.key === " ") {
                  event.preventDefault();
                  seekSubtitleTimeline(job.metadata.durationSeconds + 0.01);
                }
              }}
              className="absolute z-10 flex h-7 cursor-pointer items-center overflow-hidden rounded-md border border-orange-300/70 bg-orange-600/80 px-2 text-[9px] font-semibold text-white"
              style={{
                left: `${(job.metadata.durationSeconds / subtitleTimelineDuration) * subtitleTimelineWidth}px`,
                top: `${5 + subtitleTimelineLaneEnds.length * 34}px`,
                width: `${Math.max(22, (endSceneDurationSeconds / subtitleTimelineDuration) * subtitleTimelineWidth)}px`,
              }}
            >
              End Scene
            </div>
          )}
        </Stack>
        {/* Subtitle Cue Audio Timeline Track (nằm dưới timeline phụ đề mặc định) */}
        <SubtitleAudioTimelineTrack />
        {/* Track Timeline TTS Master (nằm dưới timeline phụ đề mặc định) */}
        {showTtsMasterTimeline && ttsMasterAvailable && (
          <div
            className="relative border-t border-slate-800 bg-slate-950/40"
            style={{ height: `${TTS_TRACK_HEIGHT}px` }}
          >
            {/* Header dính bên trái */}
            <div className="sticky left-0 top-0 z-30 -mb-5 flex h-5 w-fit items-center gap-1.5 rounded bg-slate-950/90 px-1.5 border border-slate-800/80">
              <span className="text-[9px] font-semibold text-cyan-200">
                TTS Master
              </span>
              {masterEdit?.clips?.length ? (
                <span className="text-[8px] text-cyan-400/80">
                  {masterEdit.clips.length} clip
                </span>
              ) : null}
            </div>

            {/* Grid lines */}
            {subtitleTimelineTicks.map((tick) => (
              <span
                key={`grid-tts-${tick}`}
                className="pointer-events-none absolute inset-y-0 border-l border-slate-800/80"
                style={{
                  left: `${(tick / subtitleTimelineDuration) * subtitleTimelineWidth}px`,
                }}
              />
            ))}

            {/* Playhead đỏ */}
            <TimelinePlayhead
              subtitleTimelineDuration={subtitleTimelineDuration}
              subtitleTimelineWidth={subtitleTimelineWidth}
            />

            {/* Canvas waveform TTS Master */}
            <WaveformCanvasLayer
              waveform={ttsWaveform}
              timelineWidth={subtitleTimelineWidth}
              timelineDuration={subtitleTimelineDuration}
              trackHeight={TTS_TRACK_HEIGHT}
              color="rgba(103, 232, 249, 0.8)"
            />

            {/* Thông báo trạng thái nếu chưa sẵn sàng */}
            {ttsWaveform.status === "loading" && (
              <span className="pointer-events-none sticky left-24 top-1 text-[9px] text-cyan-300/60">
                Đang tải waveform TTS Master…
              </span>
            )}
            {ttsWaveform.status === "unavailable" && (
              <span
                title={ttsWaveform.error}
                className="pointer-events-none sticky left-24 top-1 text-[9px] text-amber-300"
              >
                Không thể tải waveform TTS
              </span>
            )}

            {/* Draggable TTS Master Clips (nếu đã tách clip) */}
            {masterEdit?.clips?.map((clip) => {
              const startTime = clipPositions[clip.id] ?? clip.startTime;
              const left =
                (startTime / subtitleTimelineDuration) * subtitleTimelineWidth;
              const width = Math.max(
                10,
                (clip.durationSeconds / subtitleTimelineDuration) *
                  subtitleTimelineWidth,
              );
              return (
                <div
                  key={clip.id}
                  role="slider"
                  aria-label={`Clip TTS ${clip.text}`}
                  aria-valuemin={0}
                  aria-valuenow={startTime}
                  aria-valuemax={subtitleTimelineDuration}
                  title={`${clip.text} · ${formatDuration(startTime)} – ${formatDuration(startTime + clip.durationSeconds)}`}
                  className="absolute top-4 z-30 flex h-6 min-w-1 cursor-grab touch-none items-center overflow-hidden rounded border border-cyan-200/80 bg-cyan-600/60 px-1 text-[9px] text-white active:cursor-grabbing shadow-sm select-none hover:bg-cyan-500/70"
                  style={{
                    left: `${left}px`,
                    width: `${width}px`,
                  }}
                  onPointerDown={(event) => {
                    event.stopPropagation();
                    event.currentTarget.setPointerCapture(event.pointerId);
                    setDraggingClip({
                      id: clip.id,
                      pointerX: event.clientX,
                      startTime,
                    });
                  }}
                  onPointerMove={(event) => {
                    if (draggingClip?.id !== clip.id) return;
                    const deltaX = event.clientX - draggingClip.pointerX;
                    const timeDelta =
                      (deltaX / subtitleTimelineWidth) *
                      subtitleTimelineDuration;
                    const nextStart = Math.max(
                      0,
                      draggingClip.startTime + timeDelta,
                    );
                    setClipPositions((current) => ({
                      ...current,
                      [clip.id]: nextStart,
                    }));
                  }}
                  onPointerUp={(event) => {
                    if (draggingClip?.id !== clip.id) return;
                    const deltaX = event.clientX - draggingClip.pointerX;
                    const timeDelta =
                      (deltaX / subtitleTimelineWidth) *
                      subtitleTimelineDuration;
                    const nextStart = Math.max(
                      0,
                      draggingClip.startTime + timeDelta,
                    );
                    const clips = masterEdit.clips.map((item) => ({
                      ...item,
                      startTime:
                        item.id === clip.id
                          ? nextStart
                          : (clipPositions[item.id] ?? item.startTime),
                    }));
                    setClipPositions({});
                    setDraggingClip(null);
                    void runMasterEditAction(() =>
                      requestMasterEdit(job.id, "clips", clips),
                    );
                  }}
                  onPointerCancel={() => {
                    setClipPositions({});
                    setDraggingClip(null);
                  }}
                >
                  <span className="truncate">{clip.text}</span>
                </div>
              );
            })}

            {/* Bấm vào track để tua timeline */}
            <div
              className="absolute inset-0 cursor-crosshair"
              onClick={(event) => {
                if (event.target !== event.currentTarget) return;
                const bounds = event.currentTarget.getBoundingClientRect();
                const position = Math.max(
                  0,
                  Math.min(1, (event.clientX - bounds.left) / bounds.width),
                );
                seekSubtitleTimeline(position * subtitleTimelineDuration);
              }}
            />
          </div>
        )}
        {textTracks.map((track) => (
          <div
            key={track.id}
            onClick={() => {
              setActiveTextTrackId(track.id);
              setSelectedSubtitleCue(null);
              setSelectedTextOverlay(null);
            }}
            className={`border-t border-slate-800 transition-colors ${activeTextTrackId === track.id ? "bg-violet-500/10 ring-1 ring-inset ring-violet-400/40" : "bg-violet-950/10 hover:bg-violet-500/5"}`}
          >
            <div
              className="relative flex items-center"
              style={{
                height: `${Math.max(
                  32,
                  (textTimelineLanes.countsByTrackId[track.id] ?? 1) * 34 - 2,
                )}px`,
              }}
              onClick={(event) => {
                setActiveTextTrackId(track.id);
                if (event.target !== event.currentTarget) return;
                setSelectedSubtitleCue(null);
                setSelectedTextOverlay(null);
                const bounds = event.currentTarget.getBoundingClientRect();
                const position = Math.max(
                  0,
                  Math.min(1, (event.clientX - bounds.left) / bounds.width),
                );
                seekSubtitleTimeline(position * subtitleTimelineDuration);
              }}
            >
              <span className="pointer-events-none sticky left-2 z-0 inline-flex items-center text-[10px] font-bold uppercase tracking-wider text-violet-300/40 select-none">
                {track.name}
              </span>
              <TimelinePlayhead
                subtitleTimelineDuration={subtitleTimelineDuration}
                subtitleTimelineWidth={subtitleTimelineWidth}
              />
              {textOverlays
                .map((cue, index) => ({
                  cue,
                  index,
                }))
                .filter(
                  ({ cue }) =>
                    !cue.isTitle &&
                    (cue.trackId || DEFAULT_TEXT_TRACK_ID) === track.id,
                )
                .map(({ cue, index }) => {
                  const left =
                    (cue.startTime / subtitleTimelineDuration) *
                    subtitleTimelineWidth;
                  const width = Math.max(
                    18,
                    ((cue.endTime - cue.startTime) / subtitleTimelineDuration) *
                      subtitleTimelineWidth,
                  );
                  const lane = textTimelineLanes.lanes[index] ?? 0;
                  return (
                    <div
                      key={`text-${index}`}
                      role="button"
                      tabIndex={0}
                      title={`${cue.text}${cue.kind === "character-card" ? ` · ${cue.characterRole ?? ""}` : ""}\n${formatDuration(cue.startTime)} – ${formatDuration(cue.endTime)}`}
                      onClick={(event) => {
                        event.stopPropagation();
                        setActiveTextTrackId(track.id);
                        setSelectedSubtitleCue(null);
                        setSelectedTextOverlay(index);
                        seekSubtitleTimeline(cue.startTime);
                      }}
                      onPointerDown={(event) => {
                        setActiveTextTrackId(track.id);
                        setSelectedSubtitleCue(null);
                        startSubtitleTimelineDrag(
                          event,
                          index,
                          cue.startTime,
                          cue.endTime,
                          "move",
                          "text",
                        );
                      }}
                      className={`absolute z-10 flex h-6 select-none items-center overflow-hidden rounded-md border px-1 text-[9px] text-white ${selectedTextOverlay === index ? "border-violet-200 bg-violet-500/90" : "border-violet-400/50 bg-violet-700/75"} cursor-grab active:cursor-grabbing`}
                      style={{
                        left: `${left}px`,
                        top: `${4 + lane * 34}px`,
                        width: `${width}px`,
                      }}
                    >
                      <span
                        onClick={(event) => event.stopPropagation()}
                        onPointerDown={(event) => {
                          event.stopPropagation();
                          setActiveTextTrackId(track.id);
                          startSubtitleTimelineDrag(
                            event,
                            index,
                            cue.startTime,
                            cue.endTime,
                            "start",
                            "text",
                          );
                        }}
                        className="absolute inset-y-0 left-0 z-20 w-1.5 cursor-ew-resize bg-violet-100/80"
                      />
                      <span className="pointer-events-none truncate px-1">
                        {cue.kind === "character-card"
                          ? `${cue.text} · ${cue.characterRole ?? ""}`
                          : cue.text}
                      </span>
                      <span
                        onClick={(event) => event.stopPropagation()}
                        onPointerDown={(event) => {
                          event.stopPropagation();
                          setActiveTextTrackId(track.id);
                          startSubtitleTimelineDrag(
                            event,
                            index,
                            cue.startTime,
                            cue.endTime,
                            "end",
                            "text",
                          );
                        }}
                        className="absolute inset-y-0 right-0 z-20 w-1.5 cursor-ew-resize bg-violet-100/80"
                      />
                    </div>
                  );
                })}
            </div>
          </div>
        ))}
      </Stack>
    </Stack>
  );
}
