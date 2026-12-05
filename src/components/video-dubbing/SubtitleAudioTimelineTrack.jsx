import { useEffect, useMemo, useRef, useState } from "react";
import {
  LoaderCircle,
  Pause,
  Play,
  RefreshCw,
  Scissors,
  Trash2,
  VolumeX,
} from "lucide-react";
import { formatDuration } from "../VideoDubbingTab/helpers";
import { useVideoDubbing } from "../VideoDubbingTab/VideoDubbingContext";
import {
  useSubtitleTimelineCursor,
  useSubtitleTimelineCursorSelector,
} from "../VideoDubbingTab/videoDubbingTimeStore";

const MIN_SPLIT_PART_SECONDS = 0.05;
const DRAG_THRESHOLD_PX = 3;

function SubtitleAudioPlayhead({
  subtitleTimelineDuration,
  subtitleTimelineWidth,
}) {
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

function SubtitleAudioSplitButton({ busy, splitSubtitleAudioClip, splittableClip }) {
  const cursor = useSubtitleTimelineCursor();
  return (
    <button
      type="button"
      disabled={!splittableClip || busy}
      onClick={() => {
        if (splittableClip) {
          void splitSubtitleAudioClip?.(splittableClip.id, cursor);
        }
      }}
      title={
        splittableClip
          ? `Cắt audio clip tại playhead (${formatDuration(cursor)})`
          : "Đưa playhead vào bên trong 1 audio clip để cắt"
      }
      className="inline-flex items-center gap-1 rounded border border-amber-500/40 bg-amber-500/10 px-1.5 py-0.5 font-medium text-amber-200 hover:bg-amber-500/20 disabled:cursor-not-allowed disabled:opacity-40"
    >
      <Scissors className="h-3 w-3" />
      Cắt
    </button>
  );
}

export default function SubtitleAudioTimelineTrack(props) {
  const context = useVideoDubbing();
  const {
    deleteSubtitleAudioClip,
    isMasterGenerating,
    isMediaProcessing,
    job,
    moveSubtitleAudioClips,
    playSubtitleAudio,
    previewSubtitleCues = [],
    rebuildMasterFromSubtitleAudio,
    regenerateSubtitleAudio,
    seekSubtitleTimeline,
    selectedSubtitleAudioClipId,
    selectedSubtitleCue,
    selectedVoice,
    setSelectedSubtitleAudioClipId,
    setSelectedSubtitleCue,
    setSelectedSubtitleCues,
    setSelectedTextOverlay,
    setSubtitleAudioRazorMode,
    splitSubtitleAudioClip,
    subtitleAudioClipActionBusy,
    subtitleAudioClips = [],
    subtitleAudioInput = [],
    subtitleAudioMasterBusy,
    subtitleAudioMasterDirty = false,
    subtitleAudioPlayingId,
    subtitleAudioRazorMode = false,
    subtitleAudioRegeneratingId,
    subtitleAudioSyncing,
    subtitleTimelineDuration = 1,
    subtitleTimelineTicks = [],
    subtitleTimelineWidth = 720,
    trimSubtitleAudioSilence,
  } = { ...context, ...props };

  const [dragState, setDragState] = useState(null);
  const [razorHover, setRazorHover] = useState(null); // { clipId, splitTime }
  const dragRef = useRef(null);

  const busy =
    subtitleAudioSyncing ||
    subtitleAudioClipActionBusy ||
    Boolean(subtitleAudioRegeneratingId) ||
    subtitleAudioMasterBusy ||
    isMasterGenerating ||
    isMediaProcessing;

  const cueMetaById = useMemo(() => {
    const map = new Map();
    subtitleAudioInput.forEach((item, idx) => {
      map.set(item.id, {
        ...item,
        cueArrayIndex: previewSubtitleCues.findIndex((c) => c.id === item.id),
        orderIndex: idx + 1,
      });
    });
    return map;
  }, [subtitleAudioInput, previewSubtitleCues]);

  // Compute part numbering for cues split into multiple clips + non-overlapping lanes
  const { timelineClips, laneCount, partsByClipId } = useMemo(() => {
    const groupedByCue = new Map();
    for (const clip of subtitleAudioClips) {
      const list = groupedByCue.get(clip.cueId) || [];
      list.push(clip);
      groupedByCue.set(clip.cueId, list);
    }
    const partsMap = new Map();
    for (const list of groupedByCue.values()) {
      const sorted = [...list].sort(
        (a, b) => a.startTime - b.startTime || a.id.localeCompare(b.id),
      );
      sorted.forEach((clip, idx) => {
        partsMap.set(clip.id, {
          part: idx + 1,
          total: sorted.length,
        });
      });
    }

    const laneEnds = [];
    const items = [];
    [...subtitleAudioClips]
      .sort((a, b) => a.startTime - b.startTime || a.id.localeCompare(b.id))
      .forEach((clip) => {
        const end = clip.startTime + clip.durationSeconds;
        let lane = laneEnds.findIndex(
          (laneEnd) => laneEnd <= clip.startTime + 0.002,
        );
        if (lane < 0) lane = laneEnds.length;
        laneEnds[lane] = end;
        items.push({ clip, lane });
      });

    return {
      timelineClips: items,
      laneCount: Math.max(1, laneEnds.length),
      partsByClipId: partsMap,
    };
  }, [subtitleAudioClips]);

  // Keep drag window listeners active while dragging an audio clip
  useEffect(() => {
    if (!dragState) return;
    const onPointerMove = (event) => {
      const current = dragRef.current;
      if (!current || event.pointerId !== current.pointerId) return;
      const deltaX = event.clientX - current.startClientX;
      if (!current.moved && Math.abs(deltaX) < DRAG_THRESHOLD_PX) return;
      const deltaTime =
        (deltaX / Math.max(1, subtitleTimelineWidth)) *
        subtitleTimelineDuration;
      const maxStart = Math.max(0, subtitleTimelineDuration - 0.05);
      const nextStart =
        Math.round(
          Math.max(0, Math.min(maxStart, current.originalStart + deltaTime)) *
            100,
        ) / 100;
      const nextDrag = {
        ...current,
        moved: true,
        currentStart: nextStart,
      };
      dragRef.current = nextDrag;
      setDragState(nextDrag);
    };
    const onPointerUp = (event) => {
      const current = dragRef.current;
      if (!current || event.pointerId !== current.pointerId) return;
      dragRef.current = null;
      setDragState(null);
      if (current.moved) {
        if (Math.abs(current.currentStart - current.originalStart) >= 0.005) {
          void moveSubtitleAudioClips?.([
            { id: current.clipId, startTime: current.currentStart },
          ]);
        }
        return;
      }
      // Plain click selects audio clip, selects its linked subtitle cue, and seeks timeline
      const clickedClip = subtitleAudioClips.find(
        (c) => c.id === current.clipId,
      );
      if (!clickedClip) return;
      setSelectedTextOverlay?.(null);
      setSelectedSubtitleCues?.(new Set());
      setSelectedSubtitleAudioClipId?.(clickedClip.id);
      const cueMeta = cueMetaById.get(clickedClip.cueId);
      if (cueMeta && cueMeta.cueArrayIndex >= 0) {
        setSelectedSubtitleCue?.(cueMeta.cueArrayIndex);
      }
      seekSubtitleTimeline?.(clickedClip.startTime);
    };
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    window.addEventListener("pointercancel", onPointerUp);
    return () => {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("pointercancel", onPointerUp);
    };
  }, [
    Boolean(dragState),
    subtitleTimelineWidth,
    subtitleTimelineDuration,
    subtitleAudioClips,
    cueMetaById,
    moveSubtitleAudioClips,
    setSelectedTextOverlay,
    setSelectedSubtitleCues,
    setSelectedSubtitleAudioClipId,
    setSelectedSubtitleCue,
    seekSubtitleTimeline,
  ]);

  const selectedClip =
    subtitleAudioClips.find((c) => c.id === selectedSubtitleAudioClipId) ??
    null;
  const selectedClipCueMeta = selectedClip
    ? cueMetaById.get(selectedClip.cueId) ?? null
    : null;
  const selectedClipPart = selectedClip
    ? partsByClipId.get(selectedClip.id)
    : null;

  const selectedSubtitleCueObj =
    selectedSubtitleCue !== null && selectedSubtitleCue !== undefined
      ? previewSubtitleCues[selectedSubtitleCue]
      : null;
  const focusedCueId = selectedClip?.cueId ?? selectedSubtitleCueObj?.id ?? null;

  const splittableClipId = useSubtitleTimelineCursorSelector((cursor) => {
    const canSplitAtCursor = (clip) =>
      clip &&
      cursor >= clip.startTime + MIN_SPLIT_PART_SECONDS &&
      cursor <=
        clip.startTime + clip.durationSeconds - MIN_SPLIT_PART_SECONDS;
    return canSplitAtCursor(selectedClip)
      ? selectedClip.id
      : (subtitleAudioClips.find(canSplitAtCursor)?.id ?? null);
  });
  const splittableClip =
    subtitleAudioClips.find((clip) => clip.id === splittableClipId) ?? null;

  if (previewSubtitleCues.length === 0 && subtitleAudioClips.length === 0) {
    return null;
  }

  const trackHeight = Math.max(46, laneCount * 34 + 10);

  return (
    <div className="border-t border-slate-800 bg-slate-950/55">
      {/* Sticky header & toolbar for TTS Audio track */}
      <div className="sticky left-0 z-30 flex w-fit flex-wrap items-center gap-1.5 border-b border-r border-slate-800/80 bg-slate-950/95 px-2 py-1 text-[10px]">
        <span className="font-semibold text-emerald-300">TTS Audio</span>
        <span className="text-slate-400">
          {subtitleAudioClips.length} clip
        </span>
        {selectedClip && selectedClipCueMeta && (
          <span className="rounded border border-emerald-500/30 bg-emerald-950/40 px-1.5 py-0.5 text-emerald-200">
            Câu #{selectedClipCueMeta.index}
            {selectedClipPart && selectedClipPart.total > 1
              ? ` (${selectedClipPart.part}/${selectedClipPart.total})`
              : ""}
          </span>
        )}
        <SubtitleAudioSplitButton
          busy={busy}
          splitSubtitleAudioClip={splitSubtitleAudioClip}
          splittableClip={splittableClip}
        />
        <button
          type="button"
          disabled={!subtitleAudioClips.length || busy}
          onClick={() => setSubtitleAudioRazorMode?.((prev) => !prev)}
          aria-pressed={subtitleAudioRazorMode}
          title={
            subtitleAudioRazorMode
              ? "Đang bật Dao cắt: bấm trực tiếp lên clip audio để cắt (Esc để tắt)"
              : "Bật Dao cắt để bấm trực tiếp lên vị trí muốn cắt trên clip audio"
          }
          className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
            subtitleAudioRazorMode
              ? "border-rose-400 bg-rose-500 text-slate-950 font-semibold"
              : "border-slate-700 bg-slate-900 text-slate-300 hover:border-rose-400/60 hover:text-rose-200"
          }`}
        >
          <Scissors className="h-3 w-3" />
          {subtitleAudioRazorMode ? "Dao cắt: BẬT" : "Dao cắt"}
        </button>
        {focusedCueId && subtitleAudioClips.some((c) => c.cueId === focusedCueId) && (
          <button
            type="button"
            disabled={busy || !job}
            onClick={() => void trimSubtitleAudioSilence?.(focusedCueId)}
            title="Cắt bỏ toàn bộ khoảng lặng của câu đang chọn (giữ nguyên mốc thời gian các đoạn có tiếng)"
            className="inline-flex items-center gap-1 rounded border border-teal-500/40 bg-teal-500/10 px-1.5 py-0.5 font-medium text-teal-200 hover:bg-teal-500/20 disabled:cursor-not-allowed disabled:opacity-40"
          >
            {subtitleAudioClipActionBusy ? (
              <LoaderCircle className="h-3 w-3 animate-spin" />
            ) : (
              <VolumeX className="h-3 w-3" />
            )}
            Cắt silence câu
          </button>
        )}
        <button
          type="button"
          disabled={!subtitleAudioClips.length || busy || !job}
          onClick={() => void trimSubtitleAudioSilence?.()}
          title="Quét toàn bộ audio cue trên timeline và cắt bỏ khoảng lặng (giữ nguyên mốc thời gian các đoạn có tiếng)"
          className="inline-flex items-center gap-1 rounded border border-teal-500/40 bg-teal-500/15 px-1.5 py-0.5 font-medium text-teal-200 hover:bg-teal-500/25 disabled:cursor-not-allowed disabled:opacity-40"
        >
          {subtitleAudioClipActionBusy ? (
            <LoaderCircle className="h-3 w-3 animate-spin" />
          ) : (
            <VolumeX className="h-3 w-3" />
          )}
          Cắt silence tất cả
        </button>
        {selectedClip && (
          <>
            <button
              type="button"
              disabled={!selectedClip.audioUrl}
              onClick={() => void playSubtitleAudio?.(selectedClip)}
              title="Nghe clip audio đang chọn"
              className="inline-flex items-center gap-1 rounded border border-violet-500/40 bg-violet-500/10 px-1.5 py-0.5 font-medium text-violet-200 hover:bg-violet-500/20 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {subtitleAudioPlayingId === selectedClip.id ? (
                <>
                  <Pause className="h-3 w-3" />
                  Dừng
                </>
              ) : (
                <>
                  <Play className="h-3 w-3" />
                  Nghe
                </>
              )}
            </button>
            <button
              type="button"
              disabled={!selectedClipCueMeta || !selectedVoice || busy}
              onClick={() => {
                if (selectedClipCueMeta) {
                  void regenerateSubtitleAudio?.(selectedClipCueMeta);
                }
              }}
              title="TTS lại câu phụ đề này (xóa toàn bộ phần audio cũ và tạo 1 audio mới)"
              className="inline-flex items-center gap-1 rounded border border-cyan-500/40 bg-cyan-500/10 px-1.5 py-0.5 font-medium text-cyan-200 hover:bg-cyan-500/20 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {subtitleAudioRegeneratingId === selectedClip.cueId ? (
                <LoaderCircle className="h-3 w-3 animate-spin" />
              ) : (
                <RefreshCw className="h-3 w-3" />
              )}
              TTS lại
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void deleteSubtitleAudioClip?.(selectedClip.id)}
              title="Xóa clip audio đang chọn (giữ nguyên câu phụ đề)"
              className="inline-flex items-center gap-1 rounded border border-rose-500/40 bg-rose-500/10 px-1.5 py-0.5 font-medium text-rose-200 hover:bg-rose-500/20 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Trash2 className="h-3 w-3" />
              Xóa clip
            </button>
          </>
        )}
        <button
          type="button"
          disabled={!subtitleAudioClips.length || busy || !job}
          onClick={() => void rebuildMasterFromSubtitleAudio?.()}
          title={
            subtitleAudioMasterDirty
              ? "Audio từng câu đã thay đổi (preview đang phát trực tiếp từ clip từng câu). Bấm để gộp thành file TTS Master mới khi chỉnh xong."
              : "Gộp tất cả clip audio trên timeline thành file TTS Master mới"
          }
          className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 font-medium disabled:cursor-not-allowed disabled:opacity-40 ${
            subtitleAudioMasterDirty
              ? "border-amber-400/70 bg-amber-500/20 text-amber-200 hover:bg-amber-500/30"
              : "border-violet-500/40 bg-violet-500/15 text-violet-200 hover:bg-violet-500/25"
          }`}
        >
          {subtitleAudioMasterBusy ? (
            <LoaderCircle className="h-3 w-3 animate-spin" />
          ) : (
            <RefreshCw className="h-3 w-3" />
          )}
          <span>Gộp Master</span>
          {subtitleAudioMasterDirty && (
            <span className="h-1.5 w-1.5 rounded-full bg-amber-300" />
          )}
        </button>
      </div>

      {/* Audio clips timeline lane area */}
      <div
        className={`relative bg-slate-950/35 ${subtitleAudioRazorMode ? "cursor-crosshair" : "cursor-default"}`}
        style={{ height: `${trackHeight}px` }}
        onClick={(event) => {
          if (event.target !== event.currentTarget) return;
          setSelectedSubtitleAudioClipId?.(null);
          const bounds = event.currentTarget.getBoundingClientRect();
          const position = Math.max(
            0,
            Math.min(1, (event.clientX - bounds.left) / bounds.width),
          );
          seekSubtitleTimeline?.(position * subtitleTimelineDuration);
        }}
      >
        {subtitleTimelineTicks.map((tick) => (
          <span
            key={`grid-sub-audio-${tick}`}
            className="pointer-events-none absolute inset-y-0 border-l border-slate-800/80"
            style={{
              left: `${(tick / subtitleTimelineDuration) * subtitleTimelineWidth}px`,
            }}
          />
        ))}
        <SubtitleAudioPlayhead
          subtitleTimelineDuration={subtitleTimelineDuration}
          subtitleTimelineWidth={subtitleTimelineWidth}
        />
        {subtitleAudioClips.length === 0 && (
          <span className="pointer-events-none sticky left-2 top-3 inline-block px-1 text-[10px] text-slate-500">
            Chưa có TTS audio — chọn câu phụ đề và bấm TTS để tạo audio liên kết.
          </span>
        )}
        {timelineClips.map(({ clip, lane }) => {
          const isDragging = dragState?.clipId === clip.id;
          const displayStartTime = isDragging
            ? dragState.currentStart
            : clip.startTime;
          const left =
            (displayStartTime / subtitleTimelineDuration) *
            subtitleTimelineWidth;
          const width = Math.max(
            14,
            (clip.durationSeconds / subtitleTimelineDuration) *
              subtitleTimelineWidth,
          );
          const cueMeta = cueMetaById.get(clip.cueId);
          const partInfo = partsByClipId.get(clip.id);
          const isSelected = selectedSubtitleAudioClipId === clip.id;
          const isLinkedToFocused =
            Boolean(focusedCueId) && clip.cueId === focusedCueId;
          const isRegeneratingCue = subtitleAudioRegeneratingId === clip.cueId;
          const peaks = Array.isArray(clip.peaks) ? clip.peaks : [];
          const labelPrefix = cueMeta
            ? `#${cueMeta.index}${partInfo && partInfo.total > 1 ? ` (${partInfo.part}/${partInfo.total})` : ""}`
            : "Clip";
          const hoverCutPercent =
            subtitleAudioRazorMode && razorHover?.clipId === clip.id
              ? Math.max(
                  0,
                  Math.min(
                    100,
                    ((razorHover.splitTime - displayStartTime) /
                      clip.durationSeconds) *
                      100,
                  ),
                )
              : null;

          return (
            <div
              key={clip.id}
              role="button"
              tabIndex={0}
              title={`${labelPrefix}${cueMeta ? ` · ${cueMeta.text}` : ""}\n${formatDuration(displayStartTime)} – ${formatDuration(displayStartTime + clip.durationSeconds)} (${clip.durationSeconds.toFixed(2)}s)`}
              onClick={(event) => {
                event.stopPropagation();
                if (subtitleAudioRazorMode && !busy) {
                  const bounds = event.currentTarget.getBoundingClientRect();
                  const ratio = Math.max(
                    0,
                    Math.min(
                      1,
                      (event.clientX - bounds.left) /
                        Math.max(1, bounds.width),
                    ),
                  );
                  const rawSplit =
                    displayStartTime + ratio * clip.durationSeconds;
                  const clampedSplit = Math.max(
                    displayStartTime + MIN_SPLIT_PART_SECONDS,
                    Math.min(
                      displayStartTime +
                        clip.durationSeconds -
                        MIN_SPLIT_PART_SECONDS,
                      rawSplit,
                    ),
                  );
                  void splitSubtitleAudioClip?.(clip.id, clampedSplit);
                }
              }}
              onPointerMove={(event) => {
                if (!subtitleAudioRazorMode) return;
                const bounds = event.currentTarget.getBoundingClientRect();
                const ratio = Math.max(
                  0,
                  Math.min(
                    1,
                    (event.clientX - bounds.left) / Math.max(1, bounds.width),
                  ),
                );
                const splitTime =
                  displayStartTime + ratio * clip.durationSeconds;
                setRazorHover({ clipId: clip.id, splitTime });
              }}
              onPointerLeave={() => {
                if (razorHover?.clipId === clip.id) setRazorHover(null);
              }}
              onPointerDown={(event) => {
                if (event.button !== 0 || subtitleAudioRazorMode || busy) return;
                event.stopPropagation();
                const initialDrag = {
                  clipId: clip.id,
                  pointerId: event.pointerId,
                  startClientX: event.clientX,
                  originalStart: clip.startTime,
                  currentStart: clip.startTime,
                  moved: false,
                };
                dragRef.current = initialDrag;
                setDragState(initialDrag);
              }}
              onKeyDown={(event) => {
                if (event.key === "Enter" || event.key === " ") {
                  event.preventDefault();
                  setSelectedTextOverlay?.(null);
                  setSelectedSubtitleCues?.(new Set());
                  setSelectedSubtitleAudioClipId?.(clip.id);
                  if (cueMeta && cueMeta.cueArrayIndex >= 0) {
                    setSelectedSubtitleCue?.(cueMeta.cueArrayIndex);
                  }
                  seekSubtitleTimeline?.(displayStartTime);
                }
              }}
              className={`absolute z-10 flex h-7 select-none items-center overflow-hidden rounded-md border px-1.5 text-[9px] text-white shadow-sm touch-none ${
                subtitleAudioRazorMode
                  ? "cursor-crosshair"
                  : isDragging
                    ? "cursor-grabbing opacity-90"
                    : "cursor-grab active:cursor-grabbing"
              } ${
                isSelected
                  ? "border-amber-200 bg-amber-500/80 ring-1 ring-amber-200"
                  : isLinkedToFocused
                    ? "border-emerald-200 bg-emerald-500/75 ring-1 ring-emerald-300/80"
                    : "border-emerald-500/50 bg-emerald-700/70 hover:bg-emerald-600/80"
              }`}
              style={{
                left: `${left}px`,
                top: `${5 + lane * 34}px`,
                width: `${width}px`,
              }}
            >
              {/* Mini amplitude waveform */}
              {peaks.length > 0 && (
                <svg
                  viewBox={`0 0 ${peaks.length} 24`}
                  preserveAspectRatio="none"
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 h-full w-full opacity-45"
                >
                  {peaks.map((peak, index) => {
                    const barHeight = Math.max(1.5, (peak / 100) * 20);
                    const y = (24 - barHeight) / 2;
                    return (
                      <rect
                        key={index}
                        x={index + 0.1}
                        y={y}
                        width={0.75}
                        height={barHeight}
                        fill="currentColor"
                      />
                    );
                  })}
                </svg>
              )}

              <span className="pointer-events-none relative z-10 truncate font-medium drop-shadow">
                {isRegeneratingCue
                  ? `${labelPrefix} · Đang TTS lại…`
                  : `${labelPrefix}${cueMeta ? ` · ${cueMeta.text}` : ""}`}
              </span>

              {/* Razor cut preview indicator */}
              {hoverCutPercent !== null && (
                <span
                  className="pointer-events-none absolute inset-y-0 z-20 border-l-2 border-dashed border-rose-300"
                  style={{ left: `${hoverCutPercent}%` }}
                />
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
