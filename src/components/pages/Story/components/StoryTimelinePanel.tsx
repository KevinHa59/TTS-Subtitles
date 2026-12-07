import {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  Box,
  Button,
  Divider,
  IconButton,
  Menu,
  MenuItem,
  Paper,
  Snackbar,
  Slider,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  Typography,
  Alert,
} from "@mui/material";
import { alpha } from "@mui/material/styles";
import {
  GripVertical,
  Download,
  LoaderCircle,
  Plus,
  RefreshCw,
  Volume2,
  Waves,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import type {
  DragEvent as ReactDragEvent,
  MouseEvent as ReactMouseEvent,
  PointerEvent as ReactPointerEvent,
} from "react";
import type { StoryTimelineCue } from "../storyTimelineUtils";
import type {
  StoryCharacter,
  StoryMusicClip,
  StoryMusicTrack,
  StoryMasterAudio,
  StorySoundAsset,
} from "../../../../types/story";
import { getCharacterColorHex } from "../storyCharacterUtils";
import StoryVoiceEffectPopover from "./StoryVoiceEffectPopover";
import StoryPasteStylesPopover from "./StoryPasteStylesPopover";
import type { VoiceEffectPreset } from "../../VoiceEffects/VoiceEffectsPage";

const DEFAULT_PIXELS_PER_SECOND = 12;
const MIN_PIXELS_PER_SECOND = 0.05;
const MAX_PIXELS_PER_SECOND = 48;
const ZOOM_STEP = 2;
const SOUND_ASSET_DRAG_TYPE = "application/x-story-sound-asset";
const MUSIC_TRACK_DRAG_TYPE = "application/x-story-music-track";
const MUSIC_CLIP_LANE_HEIGHT = 34;
const MUSIC_CLIP_HEIGHT = 30;
const MIN_MUSIC_CLIP_DURATION = 0.1;
const MUSIC_WAVEFORM_PEAK_COUNT = 160;
const musicWaveformCache = new Map<string, Promise<number[]>>();

type CueSelectionMode = "left" | "x" | "right";
type MusicClipDragMode = "move" | "trim-start" | "trim-end";
type MusicClipTrimUpdate = Pick<
  StoryMusicClip,
  | "startTime"
  | "endTime"
  | "sourceStartTime"
  | "sourceEndTime"
  | "sourceDuration"
>;
type MusicClipSettingsDraft = {
  trackId: string;
  clipId: string;
  volume: number;
  playbackRate: number;
};

function getMusicTrackLayout(clips: StoryMusicClip[]) {
  const laneEndTimes: number[] = [];
  const laneByClipId = new Map<string, number>();
  const orderedClips = [...clips].sort(
    (left, right) =>
      left.startTime - right.startTime || left.endTime - right.endTime,
  );

  for (const clip of orderedClips) {
    let lane = laneEndTimes.findIndex((endTime) => endTime <= clip.startTime);
    if (lane === -1) lane = laneEndTimes.length;
    laneEndTimes[lane] = clip.endTime;
    laneByClipId.set(clip.id, lane);
  }

  const laneCount = Math.max(1, laneEndTimes.length);
  return {
    laneByClipId,
    height: 4 + laneCount * MUSIC_CLIP_LANE_HEIGHT,
  };
}

interface StoryTimelinePanelProps {
  cues: StoryTimelineCue[];
  characters: StoryCharacter[];
  musicTracks: StoryMusicTrack[];
  currentTime: number;
  isPlaying: boolean;
  canAddMusicTrack: boolean;
  canApplyVoiceEffect: boolean;
  canCreateMasterAudio: boolean;
  timelineMasterAudio?: StoryMasterAudio;
  onCreateMasterAudio: () => Promise<void>;
  onAddMusicTrack: () => void;
  onDropMusic: (
    trackId: string,
    asset: StorySoundAsset,
    startTime: number,
  ) => void;
  onMoveMusicClip: (
    trackId: string,
    clipId: string,
    startTime: number,
  ) => void;
  onTrimMusicClip: (
    trackId: string,
    clipId: string,
    update: MusicClipTrimUpdate,
  ) => void;
  onUpdateMusicClip: (
    trackId: string,
    clipId: string,
    update: Pick<StoryMusicClip, "volume" | "playbackRate">,
    commit?: boolean,
  ) => void;
  onDuplicateMusicClip: (trackId: string, clip: StoryMusicClip) => void;
  onDeleteMusicClips: (clipIds: string[]) => void;
  onReorderMusicTracks: (sourceTrackId: string, targetTrackId: string) => void;
  onSelectTimelineCue: (paragraphId: string) => void;
  onMoveCues: (
    updates: { cueId: string; startTime: number }[],
    commit?: boolean,
  ) => void;
  onSyncTimelineToSubtitles: () => void;
  onApplyVoiceEffect: (
    cueIds: string[],
    preset: VoiceEffectPreset,
    onProgress: (completed: number, total: number) => void,
  ) => Promise<void>;
  onSeek: (time: number) => void;
}

function formatTime(seconds: number) {
  const safeSeconds = Math.max(0, seconds);
  const minutes = Math.floor(safeSeconds / 60);
  const remainingSeconds = Math.floor(safeSeconds % 60);
  const hundredths = Math.floor((safeSeconds % 1) * 100);
  return `${String(minutes).padStart(2, "0")}:${String(remainingSeconds).padStart(2, "0")}.${String(hundredths).padStart(2, "0")}`;
}

function parseSoundAsset(value: string): StorySoundAsset | null {
  try {
    const parsed: unknown = JSON.parse(value);
    if (!parsed || typeof parsed !== "object") return null;
    const asset = parsed as Record<string, unknown>;
    if (
      typeof asset.name !== "string" ||
      typeof asset.sizeBytes !== "number" ||
      typeof asset.url !== "string"
    ) {
      return null;
    }
    return {
      name: asset.name,
      sizeBytes: asset.sizeBytes,
      url: asset.url,
    };
  } catch {
    return null;
  }
}

function getMusicWaveform(url: string) {
  const cached = musicWaveformCache.get(url);
  if (cached) return cached;

  const waveformPromise = (async () => {
    const response = await fetch(url);
    if (!response.ok) {
      throw new Error(`Tải audio thất bại (${response.status}).`);
    }

    const AudioContextConstructor = window.AudioContext;
    if (!AudioContextConstructor) {
      throw new Error("Trình duyệt không hỗ trợ giải mã âm thanh.");
    }

    const audioContext = new AudioContextConstructor();
    try {
      const audioBuffer = await audioContext.decodeAudioData(
        await response.arrayBuffer(),
      );
      const peaks = new Array<number>(MUSIC_WAVEFORM_PEAK_COUNT).fill(0);

      for (
        let channelIndex = 0;
        channelIndex < audioBuffer.numberOfChannels;
        channelIndex += 1
      ) {
        const samples = audioBuffer.getChannelData(channelIndex);
        for (let peakIndex = 0; peakIndex < peaks.length; peakIndex += 1) {
          const start = Math.floor((peakIndex * samples.length) / peaks.length);
          const end = Math.max(
            start + 1,
            Math.floor(((peakIndex + 1) * samples.length) / peaks.length),
          );
          const sampleStride = Math.max(1, Math.floor((end - start) / 64));
          for (
            let sampleIndex = start;
            sampleIndex < end;
            sampleIndex += sampleStride
          ) {
            peaks[peakIndex] = Math.max(
              peaks[peakIndex],
              Math.abs(samples[sampleIndex]),
            );
          }
        }
      }

      return peaks;
    } finally {
      if (audioContext.state !== "closed") void audioContext.close();
    }
  })();

  musicWaveformCache.set(url, waveformPromise);
  void waveformPromise.catch(() => {
    if (musicWaveformCache.get(url) === waveformPromise) {
      musicWaveformCache.delete(url);
    }
  });
  return waveformPromise;
}

const MusicClipWaveform = memo(function MusicClipWaveform({
  url,
  sourceStartTime,
  sourceEndTime,
  sourceDuration,
}: {
  url: string;
  sourceStartTime: number;
  sourceEndTime: number;
  sourceDuration: number;
}) {
  const [peaks, setPeaks] = useState<number[] | null>(null);
  const [waveformError, setWaveformError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setPeaks(null);
    setWaveformError(null);
    void getMusicWaveform(url).then(
      (waveform) => {
        if (!cancelled) setPeaks(waveform);
      },
      (error: unknown) => {
        if (!cancelled) {
          setWaveformError(
            error instanceof Error ? error.message : "Không thể tạo waveform.",
          );
        }
      },
    );
    return () => {
      cancelled = true;
    };
  }, [url]);

  if (!peaks) {
    return waveformError ? (
      <Box
        title={waveformError}
        sx={{ position: "absolute", inset: 0, display: "grid", placeItems: "center" }}
      >
        <Waves size={15} />
      </Box>
    ) : null;
  }

  const maxPeak = Math.max(...peaks, 0.0001);
  const viewStart = (sourceStartTime / sourceDuration) * MUSIC_WAVEFORM_PEAK_COUNT;
  const viewWidth = Math.max(
    0.1,
    ((sourceEndTime - sourceStartTime) / sourceDuration) *
      MUSIC_WAVEFORM_PEAK_COUNT,
  );

  return (
    <Box
      aria-hidden="true"
      sx={{ position: "absolute", inset: 1, pointerEvents: "none" }}
    >
      <svg
        viewBox={`${viewStart} 0 ${viewWidth} 30`}
        preserveAspectRatio="none"
        width="100%"
        height="100%"
      >
        {peaks.map((peak, index) => {
          const normalizedPeak = Math.sqrt(peak / maxPeak);
          const height = Math.max(4, normalizedPeak * 28);
          const width = (160 / peaks.length) * 0.62;
          return (
            <rect
              key={index}
              x={index * (160 / peaks.length)}
              y={(30 - height) / 2}
              width={width}
              height={height}
              rx={0.3}
              fill="currentColor"
              opacity={0.82}
            />
          );
        })}
      </svg>
    </Box>
  );
});

interface TimelineCueItemProps {
  cue: StoryTimelineCue;
  pixelsPerSecond: number;
  characterColor: string;
  isSelected: boolean;
  onPointerDown: (event: ReactPointerEvent<HTMLDivElement>) => void;
  onPointerMove: (event: ReactPointerEvent<HTMLDivElement>) => void;
  onPointerUp: (event: ReactPointerEvent<HTMLDivElement>) => void;
}

const TimelineCueItem = memo(function TimelineCueItem({
  cue,
  pixelsPerSecond,
  characterColor,
  isSelected,
  onPointerDown,
  onPointerMove,
  onPointerUp,
}: TimelineCueItemProps) {
  const widthPx = (cue.endTime - cue.startTime) * pixelsPerSecond;
  const showCueText = widthPx >= 40;
  return (
    <Box
      data-timeline-cue=""
      data-timeline-cue-id={cue.id}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      title={cue.text}
      sx={{
        position: "absolute",
        left: cue.startTime * pixelsPerSecond,
        top: 7,
        width: `${widthPx}px`,
        boxSizing: "border-box",
        height: 38,
        px: showCueText ? 0.75 : 0,
        display: "flex",
        alignItems: "center",
        overflow: "hidden",
        border: 1,
        borderColor: isSelected ? "warning.main" : characterColor,
        borderRadius: 0.75,
        bgcolor: characterColor,
        color: "primary.contrastText",
        opacity: isSelected ? 1 : 0.82,
        cursor: "grab",
        touchAction: "none",
        userSelect: "none",
        zIndex: isSelected ? 1 : 0,
        "&:active": { cursor: "grabbing" },
      }}
    >
      {showCueText && (
        <Typography
          variant="caption"
          noWrap
          sx={{ fontSize: "0.68rem", lineHeight: 1.2 }}
        >
          {cue.text}
        </Typography>
      )}
    </Box>
  );
});

export default function StoryTimelinePanel({
  cues,
  characters,
  musicTracks,
  currentTime,
  isPlaying,
  canAddMusicTrack,
  canApplyVoiceEffect,
  canCreateMasterAudio,
  timelineMasterAudio,
  onCreateMasterAudio,
  onAddMusicTrack,
  onDropMusic,
  onMoveMusicClip,
  onTrimMusicClip,
  onUpdateMusicClip,
  onDuplicateMusicClip,
  onDeleteMusicClips,
  onReorderMusicTracks,
  onSelectTimelineCue,
  onMoveCues,
  onSyncTimelineToSubtitles,
  onApplyVoiceEffect,
  onSeek,
}: StoryTimelinePanelProps) {
  const [isCreatingMasterAudio, setIsCreatingMasterAudio] = useState(false);
  const [masterAudioError, setMasterAudioError] = useState<string | null>(null);
  const characterColors = useMemo(
    () => new Map(characters.map((character) => [character.id, character.color])),
    [characters],
  );
  const cueById = useMemo(
    () => new Map(cues.map((cue) => [cue.id, cue])),
    [cues],
  );
  const [pixelsPerSecond, setPixelsPerSecond] = useState(
    DEFAULT_PIXELS_PER_SECOND,
  );
  const pixelsPerSecondRef = useRef(DEFAULT_PIXELS_PER_SECOND);
  const currentTimeRef = useRef(currentTime);
  const onMoveCuesRef = useRef(onMoveCues);
  onMoveCuesRef.current = onMoveCues;
  const scrollViewportRef = useRef<HTMLDivElement | null>(null);
  const timelinePanelRef = useRef<HTMLDivElement | null>(null);
  const marqueeBoxRef = useRef<HTMLDivElement | null>(null);
  const scrubPointerIdRef = useRef<number | null>(null);
  const pendingScrubTimeRef = useRef<number | null>(null);
  const scrubFrameRef = useRef<number | null>(null);
  const marqueePointerRef = useRef<{
    pointerId: number;
    startX: number;
    currentX: number;
  } | null>(null);
  const marqueeCueIdsRef = useRef(new Set<string>());
  const dragRef = useRef<{
    cueStarts: { cueId: string; startTime: number }[];
    pointerId: number;
    startX: number;
    minStartTime: number;
    hasMoved: boolean;
  } | null>(null);
  const musicClipDragRef = useRef<{
    trackId: string;
    clipId: string;
    pointerId: number;
    startX: number;
    startTime: number;
    endTime: number;
    sourceStartTime: number;
    sourceEndTime: number;
    sourceDuration: number;
    playbackRate: number;
    mode: MusicClipDragMode;
  } | null>(null);
  const [musicClipDragPreview, setMusicClipDragPreview] = useState<{
    clipId: string;
    startTime: number;
    endTime: number;
    sourceStartTime: number;
    sourceEndTime: number;
    sourceDuration: number;
  } | null>(null);
  const musicClipClipboardRef = useRef<{
    trackId: string;
    clip: StoryMusicClip;
  } | null>(null);
  const [selectedMusicClipIds, setSelectedMusicClipIds] = useState<Set<string>>(
    () => new Set(),
  );
  const [musicClipMenu, setMusicClipMenu] = useState<{
    x: number;
    y: number;
    trackId: string;
    clipId: string;
  } | null>(null);
  const [musicClipSettingsDraft, setMusicClipSettingsDraft] =
    useState<MusicClipSettingsDraft | null>(null);
  const [selectedCueIds, setSelectedCueIds] = useState<Set<string>>(
    () => new Set(),
  );
  const [selectMode, setSelectMode] = useState<CueSelectionMode>("x");
  const [selectMenuAnchor, setSelectMenuAnchor] =
    useState<HTMLElement | null>(null);
  const [voiceEffectAnchor, setVoiceEffectAnchor] =
    useState<HTMLElement | null>(null);
  const [pasteStylesAnchor, setPasteStylesAnchor] =
    useState<HTMLElement | null>(null);
  const pasteStylesButtonRef = useRef<HTMLButtonElement | null>(null);
  const [copiedVoiceStyle, setCopiedVoiceStyle] =
    useState<VoiceEffectPreset | null>(null);
  const [styleClipboardMessage, setStyleClipboardMessage] = useState("");
  const styleClipboardTimeoutRef = useRef<number | null>(null);
  const showStyleClipboardMessage = useCallback((message: string) => {
    setStyleClipboardMessage(message);
    if (styleClipboardTimeoutRef.current !== null) {
      window.clearTimeout(styleClipboardTimeoutRef.current);
    }
    styleClipboardTimeoutRef.current = window.setTimeout(() => {
      setStyleClipboardMessage("");
      styleClipboardTimeoutRef.current = null;
    }, 3000);
  }, []);
  useEffect(
    () => () => {
      if (styleClipboardTimeoutRef.current !== null) {
        window.clearTimeout(styleClipboardTimeoutRef.current);
      }
    },
    [],
  );
  const [addTrackMenuAnchor, setAddTrackMenuAnchor] =
    useState<HTMLElement | null>(null);
  const musicTracksForRender = useMemo(() => {
    if (!musicClipSettingsDraft) return musicTracks;
    return musicTracks.map((track) => ({
      ...track,
      clips: track.clips.map((clip) => {
        if (clip.id !== musicClipSettingsDraft.clipId) return clip;
        const sourceStartTime = clip.sourceStartTime ?? 0;
        const sourceEndTime =
          clip.sourceEndTime ??
          sourceStartTime +
            (clip.endTime - clip.startTime) * (clip.playbackRate ?? 1);
        return {
          ...clip,
          volume: musicClipSettingsDraft.volume,
          playbackRate: musicClipSettingsDraft.playbackRate,
          endTime:
            clip.startTime +
            (sourceEndTime - sourceStartTime) /
              musicClipSettingsDraft.playbackRate,
        };
      }),
    }));
  }, [musicClipSettingsDraft, musicTracks]);
  useEffect(() => {
    if (!musicClipSettingsDraft) return;
    const clip = musicTracks
      .find((track) => track.id === musicClipSettingsDraft.trackId)
      ?.clips.find((item) => item.id === musicClipSettingsDraft.clipId);
    if (
      clip &&
      (clip.volume ?? 1) === musicClipSettingsDraft.volume &&
      (clip.playbackRate ?? 1) === musicClipSettingsDraft.playbackRate
    ) {
      setMusicClipSettingsDraft(null);
    }
  }, [musicClipSettingsDraft, musicTracks]);
  const musicTrackLayouts = useMemo(
    () =>
      new Map(
        musicTracksForRender.map((track) => [
          track.id,
          getMusicTrackLayout(
            track.clips.map((clip) =>
              musicClipDragPreview?.clipId === clip.id
                ? {
                    ...clip,
                    startTime: musicClipDragPreview.startTime,
                    endTime: musicClipDragPreview.endTime,
                  }
                : clip,
            ),
          ),
        ]),
      ),
    [musicClipDragPreview, musicTracksForRender],
  );
  const currentCue = cues.find(
    (cue) => currentTime >= cue.startTime && currentTime < cue.endTime,
  );
  const selectedVoiceCues = useMemo(
    () =>
      cues
        .filter((cue) => selectedCueIds.has(cue.id) && Boolean(cue.audioUrl))
        .sort(
          (left, right) =>
            left.startTime - right.startTime || left.endTime - right.endTime,
        ),
    [cues, selectedCueIds],
  );
  const contextMusicClip = musicClipMenu
    ? musicTracksForRender
        .find((track) => track.id === musicClipMenu.trackId)
        ?.clips.find((clip) => clip.id === musicClipMenu.clipId)
    : undefined;
  const copySelectedVoiceStyle = useCallback(async () => {
    const sourceCue = selectedVoiceCues.find(
      (cue) => cue.voiceEffectPresetId || cue.voiceEffectSettings,
    );
    if (!sourceCue) {
      showStyleClipboardMessage("Chọn voice cue đã có FX để copy style.");
      return;
    }

    let settings = sourceCue.voiceEffectSettings;
    let name = sourceCue.voiceEffectPresetId || "Copied Sound FX";
    if (!settings && sourceCue.voiceEffectPresetId) {
      try {
        const module = await import("../../VoiceEffects/VoiceEffectsPage");
        const savedPreset = module
          .readVoiceEffectPresets()
          .find((preset) => preset.id === sourceCue.voiceEffectPresetId);
        settings = savedPreset?.settings;
        if (savedPreset) name = savedPreset.name;
      } catch (cause) {
        showStyleClipboardMessage(
          cause instanceof Error
            ? `Không tải được style FX: ${cause.message}`
            : "Không tải được style FX.",
        );
        return;
      }
    }

    if (
      !settings ||
      Object.keys(settings).length === 0 ||
      Object.values(settings).some(
        (value) => typeof value !== "number" || !Number.isFinite(value),
      )
    ) {
      showStyleClipboardMessage("Không tìm thấy thông số của Sound FX đã copy.");
      return;
    }

    setCopiedVoiceStyle({
      id: sourceCue.voiceEffectPresetId || "copied-sound-fx",
      name,
      settings: { ...settings },
    });
    showStyleClipboardMessage(`Đã copy Sound FX: ${name}`);
  }, [selectedVoiceCues, showStyleClipboardMessage]);
  const contentEnd = Math.max(
    cues.reduce((latest, cue) => Math.max(latest, cue.endTime), 0),
    musicTracksForRender.reduce(
      (latest, track) =>
        Math.max(
          latest,
          ...track.clips.map((clip) => clip.endTime),
        ),
      0,
    ),
  );
  const hasTimelineContent =
    cues.length > 0 ||
    musicTracksForRender.some((track) => track.clips.length > 0);
  const timelineEnd = contentEnd + 300;
  const timelineWidth = Math.max(timelineEnd, 300) * pixelsPerSecond;
  const tickInterval = timelineEnd > 1200 ? 120 : timelineEnd > 300 ? 30 : 10;
  const tickCount = Math.ceil(timelineEnd / tickInterval);
  currentTimeRef.current = currentTime;

  useEffect(() => {
    const cueIds = new Set(cues.map((cue) => cue.id));
    setSelectedCueIds((current) => {
      const next = new Set(
        [...current].filter((cueId) => cueIds.has(cueId)),
      );
      return next.size === current.size ? current : next;
    });

    if (cues.length === 0) setSelectMode("x");
  }, [cues]);

  useEffect(() => {
    const clipIds = new Set(
      musicTracks.flatMap((track) => track.clips.map((clip) => clip.id)),
    );
    setSelectedMusicClipIds((current) => {
      const next = new Set([...current].filter((clipId) => clipIds.has(clipId)));
      return next.size === current.size ? current : next;
    });
  }, [musicTracks]);

  const updateZoom = useCallback(
    (requestedZoom: number, focusPlayhead = true) => {
      const viewport = scrollViewportRef.current;
      const currentZoom = pixelsPerSecondRef.current;
      const nextZoom = Math.min(
        MAX_PIXELS_PER_SECOND,
        Math.max(MIN_PIXELS_PER_SECOND, requestedZoom),
      );

      if (!viewport) {
        pixelsPerSecondRef.current = nextZoom;
        setPixelsPerSecond(nextZoom);
        return;
      }

      if (nextZoom !== currentZoom) {
        pixelsPerSecondRef.current = nextZoom;
        setPixelsPerSecond(nextZoom);
      }
      window.requestAnimationFrame(() => {
        viewport.scrollLeft = focusPlayhead
          ? Math.max(
              0,
              currentTimeRef.current * nextZoom - viewport.clientWidth / 2,
            )
          : 0;
      });
    },
    [],
  );

  const focusPlayhead = useCallback(() => {
    const viewport = scrollViewportRef.current;
    if (!viewport) return;
    window.requestAnimationFrame(() => {
      viewport.scrollLeft = Math.max(
        0,
        currentTimeRef.current * pixelsPerSecondRef.current -
          viewport.clientWidth / 2,
      );
    });
  }, []);

  const fitTimeline = useCallback(() => {
    const viewport = scrollViewportRef.current;
    if (!viewport || !hasTimelineContent) return;
    const fitZoom = viewport.clientWidth / Math.max(1, timelineEnd);
    updateZoom(fitZoom, false);
  }, [hasTimelineContent, timelineEnd, updateZoom]);

  useEffect(() => {
    const viewport = scrollViewportRef.current;
    if (!viewport) return;

    const handleHorizontalWheel = (event: WheelEvent) => {
      if (!event.shiftKey || event.ctrlKey) return;
      event.preventDefault();
      viewport.scrollLeft += event.deltaY || event.deltaX;
    };

    const handleZoomWheel = (event: WheelEvent) => {
      if (
        !event.ctrlKey ||
        !viewport.contains(event.target as Node)
      ) {
        return;
      }
      event.preventDefault();
      updateZoom(
        pixelsPerSecondRef.current * Math.exp(-event.deltaY * 0.0015),
      );
    };

    viewport.addEventListener("wheel", handleHorizontalWheel, {
      passive: false,
    });
    window.addEventListener("wheel", handleZoomWheel, {
      capture: true,
      passive: false,
    });
    return () => {
      viewport.removeEventListener("wheel", handleHorizontalWheel);
      window.removeEventListener("wheel", handleZoomWheel, true);
    };
  }, [cues.length, updateZoom]);

  useEffect(() => {
    if (isPlaying) focusPlayhead();
  }, [focusPlayhead, isPlaying]);

  useEffect(() => {
    const viewport = scrollViewportRef.current;
    if (!isPlaying || !viewport) return;

    const playheadPosition =
      currentTime * pixelsPerSecond - viewport.scrollLeft;
    const focusMargin = viewport.clientWidth * 0.2;
    if (
      playheadPosition < focusMargin ||
      playheadPosition > viewport.clientWidth - focusMargin
    ) {
      focusPlayhead();
    }
  }, [currentTime, focusPlayhead, isPlaying, pixelsPerSecond]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (
        !event.shiftKey ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey ||
        event.key.toLowerCase() !== "z" ||
        !hasTimelineContent
      ) {
        return;
      }

      const target = event.target;
      if (
        target instanceof HTMLElement &&
        (target.closest(
          "input:not([readonly]), textarea, select, [contenteditable='true']",
        ) ||
          target.closest('[role="dialog"]'))
      ) {
        return;
      }

      const panel = timelinePanelRef.current;
      if (
        !panel?.matches(":hover") &&
        !panel?.contains(document.activeElement)
      ) {
        return;
      }

      event.preventDefault();
      fitTimeline();
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [fitTimeline, hasTimelineContent]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const target = event.target;
      const isMusicClipMenuTarget =
        musicClipMenu &&
        target instanceof HTMLElement &&
        Boolean(target.closest('[role="menu"]'));
      if (
        !isMusicClipMenuTarget &&
        target instanceof HTMLElement &&
        (target.closest(
          "input:not([readonly]), textarea, select, [contenteditable='true']",
        ) ||
          target.closest('[role="dialog"]'))
      ) {
        return;
      }

      const hasClipboardModifier = event.ctrlKey || event.metaKey;
      if (
        hasClipboardModifier &&
        event.shiftKey &&
        !event.altKey &&
        !event.defaultPrevented &&
        !voiceEffectAnchor &&
        !pasteStylesAnchor
      ) {
        const key = event.key.toLowerCase();
        if (key === "c" || key === "v") {
          event.preventDefault();
          event.stopPropagation();
          event.stopImmediatePropagation();
          if (key === "c") {
            void copySelectedVoiceStyle();
          } else if (!copiedVoiceStyle) {
            showStyleClipboardMessage("Hãy copy style Sound FX trước.");
          } else if (!selectedVoiceCues.length) {
            showStyleClipboardMessage("Chọn voice cue đích để paste style.");
          } else if (!canApplyVoiceEffect) {
            showStyleClipboardMessage("Không thể paste FX khi đang tạo audio.");
          } else if (pasteStylesButtonRef.current) {
            setVoiceEffectAnchor(null);
            setPasteStylesAnchor(pasteStylesButtonRef.current);
            setStyleClipboardMessage("");
          }
          return;
        }
      }

      const panel = timelinePanelRef.current;
      if (
        !musicClipMenu &&
        !panel?.matches(":hover") &&
        !panel?.contains(document.activeElement)
      ) {
        return;
      }

      if (
        hasClipboardModifier &&
        !event.shiftKey &&
        !event.altKey &&
        !event.defaultPrevented
      ) {
        const key = event.key.toLowerCase();
        if (key === "c" && selectedMusicClipIds.size > 0) {
          const selectedClip = musicTracksForRender
            .flatMap((track) =>
              track.clips.map((clip) => ({ trackId: track.id, clip })),
            )
            .find(({ clip }) => selectedMusicClipIds.has(clip.id));
          if (selectedClip) {
            musicClipClipboardRef.current = {
              trackId: selectedClip.trackId,
              clip: { ...selectedClip.clip },
            };
            setMusicClipMenu(null);
            event.preventDefault();
            return;
          }
        }

        if (key === "v" && musicClipClipboardRef.current) {
          const { trackId, clip } = musicClipClipboardRef.current;
          if (musicTracksForRender.some((track) => track.id === trackId)) {
            const startTime = currentTimeRef.current;
            const pastedClip = {
              ...clip,
              id: crypto.randomUUID(),
              startTime,
              endTime: startTime + (clip.endTime - clip.startTime),
            };
            onDuplicateMusicClip(trackId, pastedClip);
            setSelectedMusicClipIds(new Set([pastedClip.id]));
            event.preventDefault();
            return;
          }
        }
      }

      if (
        event.key !== "Delete" ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey ||
        event.defaultPrevented ||
        selectedMusicClipIds.size === 0
      ) {
        return;
      }

      event.preventDefault();
      onDeleteMusicClips([...selectedMusicClipIds]);
      setSelectedMusicClipIds(new Set());
      setMusicClipMenu(null);
    };

    window.addEventListener("keydown", handleKeyDown, true);
    return () => window.removeEventListener("keydown", handleKeyDown, true);
  }, [
    copySelectedVoiceStyle,
    canApplyVoiceEffect,
    copiedVoiceStyle,
    musicClipMenu,
    musicTracksForRender,
    onDeleteMusicClips,
    onDuplicateMusicClip,
    pasteStylesAnchor,
    selectedVoiceCues,
    selectedMusicClipIds,
    showStyleClipboardMessage,
    voiceEffectAnchor,
  ]);

  const seekFromPointer = (event: ReactPointerEvent<HTMLDivElement>) => {
    const bounds = event.currentTarget.getBoundingClientRect();
    const time = (event.clientX - bounds.left) / pixelsPerSecond;
    onSeek(Math.max(0, Math.min(timelineEnd, time)));
  };

  const handleScrubPointerDown = (
    event: ReactPointerEvent<HTMLDivElement>,
  ) => {
    if (event.button !== 0) return;
    event.preventDefault();
    scrubPointerIdRef.current = event.pointerId;
    event.currentTarget.setPointerCapture(event.pointerId);
    seekFromPointer(event);
  };

  const handleScrubPointerMove = (
    event: ReactPointerEvent<HTMLDivElement>,
  ) => {
    if (scrubPointerIdRef.current !== event.pointerId) return;
    const bounds = event.currentTarget.getBoundingClientRect();
    pendingScrubTimeRef.current = Math.max(
      0,
      Math.min(
        timelineEnd,
        (event.clientX - bounds.left) / pixelsPerSecond,
      ),
    );
    if (scrubFrameRef.current !== null) return;
    scrubFrameRef.current = window.requestAnimationFrame(() => {
      scrubFrameRef.current = null;
      const time = pendingScrubTimeRef.current;
      pendingScrubTimeRef.current = null;
      if (time !== null) onSeek(time);
    });
  };

  const handleScrubPointerUp = (
    event: ReactPointerEvent<HTMLDivElement>,
  ) => {
    if (scrubPointerIdRef.current === event.pointerId) {
      if (scrubFrameRef.current !== null) {
        window.cancelAnimationFrame(scrubFrameRef.current);
        scrubFrameRef.current = null;
      }
      pendingScrubTimeRef.current = null;
      seekFromPointer(event);
      scrubPointerIdRef.current = null;
    }
  };

  const clearSelectionOutsideCue = (
    event: ReactPointerEvent<HTMLDivElement>,
  ) => {
    if (event.button !== 0) return;
    const target = event.target;
    if (!(target instanceof Element)) return;
    if (!target.closest("[data-music-clip]")) {
      setSelectedMusicClipIds(new Set());
    }
    if (
      !target.closest("[data-timeline-cue]") &&
      !target.closest("[data-audio-cue-track]")
    ) {
      setSelectedCueIds(new Set());
    }
  };

  const selectCue = useCallback(
    (cue: StoryTimelineCue) => {
      const orderedCues = [...cues].sort(
        (left, right) => left.startTime - right.startTime,
      );
      const cueIndex = orderedCues.findIndex((item) => item.id === cue.id);

      if (selectMode === "left") {
        return orderedCues.slice(0, cueIndex + 1).map((item) => item.id);
      }
      if (selectMode === "right") {
        return orderedCues.slice(cueIndex).map((item) => item.id);
      }
      if (selectedCueIds.has(cue.id)) {
        return [...selectedCueIds].filter((cueId) =>
          cues.some((item) => item.id === cueId),
        );
      }
      return [cue.id];
    },
    [cues, selectMode, selectedCueIds],
  );

  const updateMarquee = (currentX: number) => {
    const marquee = marqueePointerRef.current;
    if (!marquee) return;
    marquee.currentX = currentX;

    const left = Math.min(marquee.startX, currentX);
    const width = Math.abs(currentX - marquee.startX);
    const selectionBox = marqueeBoxRef.current;
    if (selectionBox) {
      selectionBox.style.display = width >= 3 ? "block" : "none";
      selectionBox.style.left = `${left}px`;
      selectionBox.style.width = `${width}px`;
    }

    if (width < 3) {
      marqueeCueIdsRef.current = new Set();
      return;
    }

    const startTime = left / pixelsPerSecond;
    const endTime = (left + width) / pixelsPerSecond;
    marqueeCueIdsRef.current = new Set(
      cues
        .filter(
          (cue) => cue.startTime < endTime && cue.endTime > startTime,
        )
        .map((cue) => cue.id),
    );
  };

  const handleAudioTrackPointerDown = (
    event: ReactPointerEvent<HTMLDivElement>,
  ) => {
    if (event.button !== 0) return;
    event.preventDefault();
    const bounds = event.currentTarget.getBoundingClientRect();
    const startX = Math.max(
      0,
      Math.min(timelineWidth, event.clientX - bounds.left),
    );
    marqueePointerRef.current = {
      pointerId: event.pointerId,
      startX,
      currentX: startX,
    };
    marqueeCueIdsRef.current = new Set();
    if (marqueeBoxRef.current) marqueeBoxRef.current.style.display = "none";
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const handleAudioTrackPointerMove = (
    event: ReactPointerEvent<HTMLDivElement>,
  ) => {
    if (marqueePointerRef.current?.pointerId !== event.pointerId) return;
    const bounds = event.currentTarget.getBoundingClientRect();
    const currentX = Math.max(
      0,
      Math.min(timelineWidth, event.clientX - bounds.left),
    );
    updateMarquee(currentX);
  };

  const handleAudioTrackPointerUp = (
    event: ReactPointerEvent<HTMLDivElement>,
  ) => {
    const marquee = marqueePointerRef.current;
    if (!marquee || marquee.pointerId !== event.pointerId) return;
    const bounds = event.currentTarget.getBoundingClientRect();
    const currentX = Math.max(
      0,
      Math.min(timelineWidth, event.clientX - bounds.left),
    );
    updateMarquee(currentX);
    setSelectedCueIds(new Set(marqueeCueIdsRef.current));
    marqueePointerRef.current = null;
    marqueeCueIdsRef.current = new Set();
    if (marqueeBoxRef.current) marqueeBoxRef.current.style.display = "none";
  };

  const handleAudioTrackPointerCancel = (
    event: ReactPointerEvent<HTMLDivElement>,
  ) => {
    if (marqueePointerRef.current?.pointerId !== event.pointerId) return;
    marqueePointerRef.current = null;
    marqueeCueIdsRef.current = new Set();
    if (marqueeBoxRef.current) marqueeBoxRef.current.style.display = "none";
  };

  const handleMusicDragOver = (event: ReactDragEvent<HTMLDivElement>) => {
    if (!Array.from(event.dataTransfer.types).includes(SOUND_ASSET_DRAG_TYPE)) {
      return;
    }
    event.preventDefault();
    event.dataTransfer.dropEffect = "copy";
  };

  const handleMusicDrop = (
    event: ReactDragEvent<HTMLDivElement>,
    trackId: string,
  ) => {
    const rawAsset = event.dataTransfer.getData(SOUND_ASSET_DRAG_TYPE);
    if (!rawAsset) return;
    event.preventDefault();
    const asset = parseSoundAsset(rawAsset);
    if (!asset) return;

    const bounds = event.currentTarget.getBoundingClientRect();
    const startTime = Math.max(
      0,
      (event.clientX - bounds.left) / pixelsPerSecond,
    );
    onDropMusic(trackId, asset, startTime);
  };

  const handleMusicTrackDrop = (
    event: ReactDragEvent<HTMLDivElement>,
    targetTrackId: string,
  ) => {
    const sourceTrackId = event.dataTransfer.getData(MUSIC_TRACK_DRAG_TYPE);
    if (!sourceTrackId || sourceTrackId === targetTrackId) return;
    event.preventDefault();
    onReorderMusicTracks(sourceTrackId, targetTrackId);
  };

  const getMusicClipDragPreview = (
    event: ReactPointerEvent<HTMLDivElement>,
    drag: NonNullable<typeof musicClipDragRef.current>,
  ) => {
    const deltaTime = (event.clientX - drag.startX) / pixelsPerSecond;
    if (drag.mode === "trim-start") {
      const requestedStartTime = Math.max(
        0,
        drag.startTime + deltaTime,
      );
      const sourceStartTime = Math.max(
        0,
        Math.min(
          drag.sourceEndTime - MIN_MUSIC_CLIP_DURATION,
          drag.sourceStartTime +
            (requestedStartTime - drag.startTime) * drag.playbackRate,
        ),
      );
      return {
        startTime:
          drag.startTime +
          (sourceStartTime - drag.sourceStartTime) / drag.playbackRate,
        endTime: drag.endTime,
        sourceStartTime,
        sourceEndTime: drag.sourceEndTime,
        sourceDuration: drag.sourceDuration,
      };
    }
    if (drag.mode === "trim-end") {
      const requestedEndTime = drag.endTime + deltaTime;
      const sourceEndTime = Math.max(
        drag.sourceStartTime + MIN_MUSIC_CLIP_DURATION,
        Math.min(
          drag.sourceDuration,
          drag.sourceEndTime +
            (requestedEndTime - drag.endTime) * drag.playbackRate,
        ),
      );
      return {
        startTime: drag.startTime,
        endTime:
          drag.startTime +
          (sourceEndTime - drag.sourceStartTime) / drag.playbackRate,
        sourceStartTime: drag.sourceStartTime,
        sourceEndTime,
        sourceDuration: drag.sourceDuration,
      };
    }

    const startTime = Math.max(0, drag.startTime + deltaTime);
    return {
      startTime,
      endTime: startTime + (drag.endTime - drag.startTime),
      sourceStartTime: drag.sourceStartTime,
      sourceEndTime: drag.sourceEndTime,
      sourceDuration: drag.sourceDuration,
    };
  };

  const handleMusicClipPointerDown = (
    event: ReactPointerEvent<HTMLDivElement>,
    trackId: string,
    clip: StoryMusicClip,
  ) => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    setSelectedMusicClipIds(new Set([clip.id]));
    event.currentTarget.focus();
    const trimHandle =
      event.target instanceof HTMLElement
        ? event.target.closest<HTMLElement>("[data-music-clip-trim]")
        : null;
    const trimEdge = trimHandle?.dataset.musicClipTrim;
    const sourceStartTime = clip.sourceStartTime ?? 0;
    const sourceEndTime =
      clip.sourceEndTime ??
      sourceStartTime +
        (clip.endTime - clip.startTime) * (clip.playbackRate ?? 1);
    musicClipDragRef.current = {
      trackId,
      clipId: clip.id,
      pointerId: event.pointerId,
      startX: event.clientX,
      startTime: clip.startTime,
      endTime: clip.endTime,
      sourceStartTime,
      sourceEndTime,
      sourceDuration: clip.sourceDuration ?? sourceEndTime,
      playbackRate: clip.playbackRate ?? 1,
      mode:
        trimEdge === "start"
          ? "trim-start"
          : trimEdge === "end"
            ? "trim-end"
            : "move",
    };
    setMusicClipDragPreview({
      clipId: clip.id,
      startTime: clip.startTime,
      endTime: clip.endTime,
      sourceStartTime,
      sourceEndTime,
      sourceDuration: clip.sourceDuration ?? sourceEndTime,
    });
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const handleMusicClipContextMenu = (
    event: ReactMouseEvent<HTMLDivElement>,
    trackId: string,
    clip: StoryMusicClip,
  ) => {
    event.preventDefault();
    event.stopPropagation();
    setSelectedMusicClipIds(new Set([clip.id]));
    setMusicClipMenu({
      x: event.clientX,
      y: event.clientY,
      trackId,
      clipId: clip.id,
    });
  };

  const updateMusicClipSetting = (
    trackId: string,
    clip: StoryMusicClip,
    setting: "volume" | "playbackRate",
    value: number,
    commit = false,
  ) => {
    const current =
      musicClipSettingsDraft?.clipId === clip.id
        ? musicClipSettingsDraft
        : {
            trackId,
            clipId: clip.id,
            volume: clip.volume ?? 1,
            playbackRate: clip.playbackRate ?? 1,
          };
    setMusicClipSettingsDraft({ ...current, [setting]: value });
    onUpdateMusicClip(
      trackId,
      clip.id,
      setting === "volume" ? { volume: value } : { playbackRate: value },
      commit,
    );
  };

  const handleMusicClipPointerMove = (
    event: ReactPointerEvent<HTMLDivElement>,
  ) => {
    const drag = musicClipDragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    setMusicClipDragPreview({
      clipId: drag.clipId,
      ...getMusicClipDragPreview(event, drag),
    });
  };

  const handleMusicClipPointerUp = (
    event: ReactPointerEvent<HTMLDivElement>,
  ) => {
    const drag = musicClipDragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const preview = getMusicClipDragPreview(event, drag);
    musicClipDragRef.current = null;
    setMusicClipDragPreview(null);
    if (
      preview.startTime !== drag.startTime ||
      preview.endTime !== drag.endTime ||
      preview.sourceStartTime !== drag.sourceStartTime ||
      preview.sourceEndTime !== drag.sourceEndTime
    ) {
      if (drag.mode === "move") {
        onMoveMusicClip(drag.trackId, drag.clipId, preview.startTime);
      } else {
        onTrimMusicClip(
          drag.trackId,
          drag.clipId,
          preview,
        );
      }
    }
  };

  const handlePointerDown = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      if (event.button !== 0) return;
      const cue = cueById.get(event.currentTarget.dataset.timelineCueId ?? "");
      if (!cue) return;
      event.preventDefault();
      event.stopPropagation();
      const cueIds = selectCue(cue);
      const selectedCues = cues.filter((item) => cueIds.includes(item.id));
      setSelectedCueIds(new Set(cueIds));
      onSelectTimelineCue(cue.paragraphId);
      if (selectMode !== "x") setSelectMode("x");
      dragRef.current = {
        cueStarts: selectedCues.map((item) => ({
          cueId: item.id,
          startTime: item.startTime,
        })),
        pointerId: event.pointerId,
        startX: event.clientX,
        minStartTime: Math.min(...selectedCues.map((item) => item.startTime)),
        hasMoved: false,
      };
      event.currentTarget.setPointerCapture(event.pointerId);
    },
    [cueById, cues, onSelectTimelineCue, selectCue, selectMode],
  );

  const getDragUpdates = useCallback(
    (
      event: ReactPointerEvent<HTMLDivElement>,
      drag: NonNullable<typeof dragRef.current>,
    ) => {
      const requestedDelta =
        (event.clientX - drag.startX) / pixelsPerSecondRef.current;
      const deltaTime = Math.max(-drag.minStartTime, requestedDelta);
      return drag.cueStarts.map(({ cueId, startTime }) => ({
        cueId,
        startTime: startTime + deltaTime,
      }));
    },
    [],
  );

  const handlePointerMove = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      const drag = dragRef.current;
      if (!drag || drag.pointerId !== event.pointerId) return;
      const updates = getDragUpdates(event, drag);
      if (
        updates.every(
          (update, index) =>
            update.startTime === drag.cueStarts[index].startTime,
        )
      ) {
        return;
      }
      drag.hasMoved = true;
      onMoveCuesRef.current(updates);
    },
    [getDragUpdates],
  );

  const handlePointerUp = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      const drag = dragRef.current;
      if (!drag || drag.pointerId !== event.pointerId) return;
      const updates = getDragUpdates(event, drag);
      const hasMoved =
        drag.hasMoved ||
        updates.some(
          (update, index) =>
            update.startTime !== drag.cueStarts[index].startTime,
        );
      if (hasMoved) onMoveCuesRef.current(updates, true);
      dragRef.current = null;
    },
    [getDragUpdates],
  );

  return (
    <Paper
      ref={timelinePanelRef}
      component="footer"
      square
      variant="outlined"
      sx={{
        flexShrink: 0,
        height: "clamp(168px, 24vh, 220px)",
        mx: 1.5,
        mb: 1.5,
        display: "flex",
        flexDirection: "column",
        overflow: "hidden",
      }}
    >
      <Box
        sx={{
          px: 2,
          py: 0.75,
          display: "flex",
          alignItems: "center",
          gap: 1,
          flexShrink: 0,
        }}
      >
        <IconButton
          size="small"
          aria-label="Thêm track"
          aria-haspopup="menu"
          aria-expanded={Boolean(addTrackMenuAnchor)}
          disabled={!canAddMusicTrack}
          onClick={(event) => setAddTrackMenuAnchor(event.currentTarget)}
        >
          <Plus size={17} />
        </IconButton>
        <Menu
          anchorEl={addTrackMenuAnchor}
          open={Boolean(addTrackMenuAnchor)}
          onClose={() => setAddTrackMenuAnchor(null)}
        >
          <MenuItem
            onClick={() => {
              setAddTrackMenuAnchor(null);
              onAddMusicTrack();
            }}
          >
            Music Track
          </MenuItem>
        </Menu>
        <Box
          sx={{
            display: "flex",
            alignItems: "center",
            gap: 1,
            flexShrink: 0,
          }}
        >
          <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>
            Timeline
          </Typography>
          <Typography variant="caption" color="text.secondary">
            {formatTime(currentTime)}
          </Typography>
        </Box>
        <TextField
          size="small"
          value={currentCue?.text ?? ""}
          placeholder="Không có câu tại playhead"
          slotProps={{
            input: { readOnly: true },
            htmlInput: { "aria-label": "Nội dung câu tại playhead" },
          }}
          title={currentCue?.text ?? ""}
          sx={{
            flex: "1 1 0",
            minWidth: 120,
            "& .MuiInputBase-input": {
              overflow: "hidden",
              textOverflow: "ellipsis",
              fontSize: "0.75rem",
            },
          }}
        />
        <Box
          sx={{
            display: "flex",
            alignItems: "center",
            gap: 0.5,
            flexShrink: 0,
          }}
        >
          <Button
            size="small"
            variant="text"
            disabled={!cues.length}
            aria-haspopup="menu"
            aria-expanded={Boolean(selectMenuAnchor)}
            onClick={(event) => setSelectMenuAnchor(event.currentTarget)}
            color={selectMode === "x" ? "inherit" : "primary"}
            sx={{ minWidth: 0, textTransform: "none" }}
          >
            Select
          </Button>
          <Tooltip
            title={
              timelineMasterAudio
                ? "Tạo lại master audio"
                : "Tạo master audio từ timeline"
            }
          >
            <span>
              <IconButton
                size="small"
                aria-label="Tạo master audio"
                disabled={
                  !canCreateMasterAudio ||
                  !hasTimelineContent ||
                  isCreatingMasterAudio
                }
                onClick={async () => {
                  setIsCreatingMasterAudio(true);
                  setMasterAudioError(null);
                  try {
                    await onCreateMasterAudio();
                  } catch (error: unknown) {
                    setMasterAudioError(
                      error instanceof Error
                        ? error.message
                        : "Không thể tạo master audio.",
                    );
                  } finally {
                    setIsCreatingMasterAudio(false);
                  }
                }}
              >
                {isCreatingMasterAudio ? (
                  <LoaderCircle size={17} className="animate-spin" />
                ) : (
                  <Waves size={17} />
                )}
              </IconButton>
            </span>
          </Tooltip>
          {timelineMasterAudio && (
            <Tooltip title="Tải master audio xuống">
              <IconButton
                component="a"
                href={timelineMasterAudio.downloadUrl}
                size="small"
                aria-label="Tải master audio xuống"
              >
                <Download size={17} />
              </IconButton>
            </Tooltip>
          )}
          <Menu
            anchorEl={selectMenuAnchor}
            open={Boolean(selectMenuAnchor)}
            onClose={() => setSelectMenuAnchor(null)}
          >
            <Box sx={{ p: 1 }}>
              <ToggleButtonGroup
                size="small"
                exclusive
                value={selectMode}
                aria-label="Select cue range"
                onChange={(_, mode: CueSelectionMode | null) => {
                  if (mode) {
                    setSelectMode(mode);
                    setSelectMenuAnchor(null);
                  }
                }}
              >
                <ToggleButton value="left">Left</ToggleButton>
                <ToggleButton value="x">X</ToggleButton>
                <ToggleButton value="right">Right</ToggleButton>
              </ToggleButtonGroup>
            </Box>
          </Menu>
          <Tooltip title="Sound FX · Ctrl+Shift+C copy · Ctrl+Shift+V paste">
            <span>
              <IconButton
                ref={pasteStylesButtonRef}
                size="small"
                aria-label="Sound FX"
                aria-haspopup="dialog"
                aria-expanded={Boolean(voiceEffectAnchor || pasteStylesAnchor)}
                disabled={!canApplyVoiceEffect || !selectedVoiceCues.length}
                onClick={(event) => {
                  setPasteStylesAnchor(null);
                  setVoiceEffectAnchor(event.currentTarget);
                }}
              >
                <Volume2 size={17} />
              </IconButton>
            </span>
          </Tooltip>
          {styleClipboardMessage && (
            <Typography
              variant="caption"
              color="text.secondary"
              aria-live="polite"
              noWrap
              sx={{ maxWidth: 150 }}
            >
              {styleClipboardMessage}
            </Typography>
          )}
          <Snackbar
            open={Boolean(masterAudioError)}
            autoHideDuration={6000}
            onClose={() => setMasterAudioError(null)}
            anchorOrigin={{ vertical: "bottom", horizontal: "center" }}
          >
            <Alert
              severity="error"
              variant="filled"
              onClose={() => setMasterAudioError(null)}
            >
              {masterAudioError}
            </Alert>
          </Snackbar>
          {voiceEffectAnchor && selectedVoiceCues.length > 0 && (
            <StoryVoiceEffectPopover
              key={selectedVoiceCues[0].id}
              anchorEl={voiceEffectAnchor}
              cues={selectedVoiceCues}
              onClose={() => setVoiceEffectAnchor(null)}
              onApply={onApplyVoiceEffect}
            />
          )}
          {pasteStylesAnchor &&
            copiedVoiceStyle &&
            selectedVoiceCues.length > 0 && (
              <StoryPasteStylesPopover
                anchorEl={pasteStylesAnchor}
                preset={copiedVoiceStyle}
                cues={selectedVoiceCues}
                onClose={() => setPasteStylesAnchor(null)}
                onApply={onApplyVoiceEffect}
              />
            )}
          <Button
            size="small"
            variant="text"
            disabled={!hasTimelineContent}
            title="Fit toàn bộ timeline (Shift+Z)"
            onClick={fitTimeline}
            sx={{ minWidth: 0, textTransform: "none" }}
          >
            Fit
          </Button>
          <Button
            size="small"
            variant="text"
            disabled={!hasTimelineContent}
            title="Focus vào playhead"
            onClick={focusPlayhead}
            sx={{ minWidth: 0, textTransform: "none" }}
          >
            Focus
          </Button>
          <IconButton
            size="small"
            aria-label="Thu nhỏ timeline"
            disabled={
              !hasTimelineContent ||
              pixelsPerSecond <= MIN_PIXELS_PER_SECOND
            }
            onClick={() => updateZoom(pixelsPerSecond - ZOOM_STEP)}
          >
            <ZoomOut size={16} />
          </IconButton>
          <Slider
            size="small"
            min={MIN_PIXELS_PER_SECOND}
            max={MAX_PIXELS_PER_SECOND}
            step={0.05}
            value={pixelsPerSecond}
            aria-label="Mức zoom timeline"
            valueLabelDisplay="auto"
            valueLabelFormat={(value) => `${Number(value).toFixed(2)} px/s`}
            onChange={(_, value) => {
              if (typeof value === "number") updateZoom(value);
            }}
            disabled={!hasTimelineContent}
            sx={{ width: 84, mx: 0.75 }}
          />
          <IconButton
            size="small"
            aria-label="Phóng to timeline"
            disabled={
              !hasTimelineContent ||
              pixelsPerSecond >= MAX_PIXELS_PER_SECOND
            }
            onClick={() => updateZoom(pixelsPerSecond + ZOOM_STEP)}
          >
            <ZoomIn size={16} />
          </IconButton>
          <Typography
            variant="caption"
            color="text.secondary"
            sx={{ width: 48, textAlign: "right" }}
          >
            {pixelsPerSecond.toFixed(2)} px/s
          </Typography>
          <Tooltip title="Cập Nhật Danh Sách Phụ Đề">
            <span>
              <IconButton
                size="small"
                aria-label="Cập Nhật Danh Sách Phụ Đề"
                disabled={!cues.length}
                onClick={onSyncTimelineToSubtitles}
              >
                <RefreshCw size={17} />
              </IconButton>
            </span>
          </Tooltip>
        </Box>
      </Box>
      <Divider />
      {cues.length === 0 && musicTracksForRender.length === 0 ? (
        <Box
          sx={{
            flex: 1,
            display: "grid",
            placeItems: "center",
            color: "text.secondary",
          }}
        >
          <Typography variant="caption">
            Hoàn tất audio và phụ đề, sau đó nhấn Build Timeline ở footer danh sách.
          </Typography>
        </Box>
      ) : (
        <Box
          sx={{
            flex: 1,
            minHeight: 0,
            display: "grid",
            gridTemplateColumns: "104px minmax(0, 1fr)",
            overflowY: "auto",
          }}
          onPointerDownCapture={clearSelectionOutsideCue}
        >
          <Box
            sx={{
              display: "grid",
              gridTemplateRows: [
                "26px",
                "52px",
                ...musicTracksForRender.map(
                  (track) =>
                    `${musicTrackLayouts.get(track.id)?.height ?? 38}px`,
                ),
              ].join(" "),
              borderRight: 1,
              borderColor: "divider",
            }}
          >
            <Box />
            <Box sx={{ display: "flex", alignItems: "center", px: 1 }}>
              <Typography variant="caption" color="text.secondary">
                Phụ đề Audio
              </Typography>
            </Box>
            {musicTracksForRender.map((track) => (
              <Box
                key={track.id}
                draggable
                onDragStart={(event) => {
                  event.dataTransfer.effectAllowed = "move";
                  event.dataTransfer.setData(MUSIC_TRACK_DRAG_TYPE, track.id);
                }}
                onDragOver={(event) => {
                  if (
                    Array.from(event.dataTransfer.types).includes(
                      MUSIC_TRACK_DRAG_TYPE,
                    )
                  ) {
                    event.preventDefault();
                  }
                }}
                onDrop={(event) => handleMusicTrackDrop(event, track.id)}
                title="Kéo để sắp xếp track"
                sx={{
                  px: 0.75,
                  display: "flex",
                  alignItems: "center",
                  gap: 0.5,
                  overflow: "hidden",
                  borderBottom: 1,
                  borderColor: "divider",
                  cursor: "grab",
                  "&:active": { cursor: "grabbing" },
                }}
              >
                <GripVertical size={13} />
                <Typography variant="caption" noWrap color="text.secondary">
                  {track.name}
                </Typography>
              </Box>
            ))}
          </Box>
          <Box
            ref={scrollViewportRef}
            sx={{ minWidth: 0, overflowX: "auto", overflowY: "hidden" }}
          >
            <Box
              sx={{ width: timelineWidth, position: "relative" }}
            >
              <Box
                onPointerDown={handleScrubPointerDown}
                onPointerMove={handleScrubPointerMove}
                onPointerUp={handleScrubPointerUp}
                onPointerCancel={handleScrubPointerUp}
                sx={{
                  height: 26,
                  position: "relative",
                  cursor: "pointer",
                  borderBottom: 1,
                  borderColor: "divider",
                }}
              >
                {Array.from({ length: tickCount + 1 }, (_, index) => {
                  const seconds = index * tickInterval;
                  return (
                    <Typography
                      key={seconds}
                      variant="caption"
                      color="text.secondary"
                      sx={{
                        position: "absolute",
                        left: seconds * pixelsPerSecond,
                        top: 3,
                        transform: "translateX(3px)",
                        fontSize: "0.65rem",
                        whiteSpace: "nowrap",
                      }}
                    >
                      {formatTime(seconds)}
                    </Typography>
                  );
                })}
              </Box>
              <Box
                data-audio-cue-track=""
                onPointerDown={handleAudioTrackPointerDown}
                onPointerMove={handleAudioTrackPointerMove}
                onPointerUp={handleAudioTrackPointerUp}
                onPointerCancel={handleAudioTrackPointerCancel}
                sx={{
                  height: 52,
                  position: "relative",
                  borderBottom: 1,
                  borderColor: "divider",
                  bgcolor: "action.hover",
                }}
              >
                {cues.map((cue) => (
                  <TimelineCueItem
                    key={cue.id}
                    cue={cue}
                    pixelsPerSecond={pixelsPerSecond}
                    characterColor={getCharacterColorHex(
                      characterColors.get(cue.characterId),
                    )}
                    isSelected={selectedCueIds.has(cue.id)}
                    onPointerDown={handlePointerDown}
                    onPointerMove={handlePointerMove}
                    onPointerUp={handlePointerUp}
                  />
                ))}
                <Box
                  ref={marqueeBoxRef}
                  sx={{
                    display: "none",
                    position: "absolute",
                    zIndex: 3,
                    top: 0,
                    bottom: 0,
                    border: 1,
                    borderColor: "primary.main",
                    bgcolor: "primary.main",
                    opacity: 0.2,
                    pointerEvents: "none",
                  }}
                />
              </Box>
              {musicTracksForRender.map((track) => {
                const layout = musicTrackLayouts.get(track.id);
                return (
                  <Box
                    key={track.id}
                    onDragOver={handleMusicDragOver}
                    onDrop={(event) => handleMusicDrop(event, track.id)}
                    sx={{
                      height: layout?.height ?? 38,
                      position: "relative",
                      bgcolor: "action.hover",
                      borderBottom: 1,
                      borderColor: "divider",
                      "&:hover": { bgcolor: "action.selected" },
                    }}
                  >
                    {track.clips.map((clip) => {
                      const lane = layout?.laneByClipId.get(clip.id) ?? 0;
                      const isSelected = selectedMusicClipIds.has(clip.id);
                      const startTime =
                        musicClipDragPreview?.clipId === clip.id
                          ? musicClipDragPreview.startTime
                          : clip.startTime;
                      const endTime =
                        musicClipDragPreview?.clipId === clip.id
                          ? musicClipDragPreview.endTime
                          : clip.endTime;
                      const sourceStartTime =
                        musicClipDragPreview?.clipId === clip.id
                          ? musicClipDragPreview.sourceStartTime
                          : (clip.sourceStartTime ?? 0);
                      const sourceEndTime =
                        musicClipDragPreview?.clipId === clip.id
                          ? musicClipDragPreview.sourceEndTime
                          : (clip.sourceEndTime ??
                            sourceStartTime +
                              (clip.endTime - clip.startTime) *
                                (clip.playbackRate ?? 1));
                      const sourceDuration =
                        musicClipDragPreview?.clipId === clip.id
                          ? musicClipDragPreview.sourceDuration
                          : (clip.sourceDuration ?? sourceEndTime);
                      const clipWidth = Math.max(
                        3,
                        (endTime - startTime) * pixelsPerSecond,
                      );
                      const trimHandleWidth = Math.max(
                        1,
                        Math.min(8, clipWidth / 2),
                      );
                      return (
                        <Box
                          key={clip.id}
                          data-music-clip=""
                          role="button"
                          tabIndex={0}
                          aria-label={clip.name}
                          aria-pressed={isSelected}
                          onPointerDown={(event) =>
                            handleMusicClipPointerDown(event, track.id, clip)
                          }
                          onPointerMove={handleMusicClipPointerMove}
                          onPointerUp={handleMusicClipPointerUp}
                          onPointerCancel={handleMusicClipPointerUp}
                          onContextMenu={(event) =>
                            handleMusicClipContextMenu(
                              event,
                              track.id,
                              clip,
                            )
                          }
                          onKeyDown={(event) => {
                            if (event.key !== "Enter" && event.key !== " ") {
                              return;
                            }
                            event.preventDefault();
                            setSelectedMusicClipIds(new Set([clip.id]));
                          }}
                          title={clip.name}
                          sx={{
                            position: "absolute",
                            left: startTime * pixelsPerSecond,
                            top: 4 + lane * MUSIC_CLIP_LANE_HEIGHT,
                            width: clipWidth,
                            height: MUSIC_CLIP_HEIGHT,
                            boxSizing: "border-box",
                            overflow: "hidden",
                            border: isSelected ? 2 : 1,
                            borderColor: isSelected
                              ? "warning.main"
                              : "secondary.dark",
                            borderRadius: 0.75,
                            bgcolor: (theme) =>
                              alpha(theme.palette.secondary.main, 0.4),
                            color: "secondary.contrastText",
                            cursor: "grab",
                            touchAction: "none",
                            userSelect: "none",
                            "&:active": { cursor: "grabbing" },
                          }}
                        >
                          <MusicClipWaveform
                            url={clip.url}
                            sourceStartTime={sourceStartTime}
                            sourceEndTime={sourceEndTime}
                            sourceDuration={sourceDuration}
                          />
                          {(["start", "end"] as const).map((edge) => (
                            <Box
                              key={edge}
                              data-music-clip-trim={edge}
                              aria-hidden="true"
                              title={
                                edge === "start"
                                  ? "Kéo để trim đầu cue"
                                  : "Kéo để trim cuối cue"
                              }
                              sx={{
                                position: "absolute",
                                zIndex: 1,
                                top: 0,
                                bottom: 0,
                                [edge === "start" ? "left" : "right"]: 0,
                                width: trimHandleWidth,
                                cursor: "ew-resize",
                                bgcolor: (theme) =>
                                  alpha(
                                    theme.palette.warning.main,
                                    isSelected ? 0.65 : 0.35,
                                  ),
                                "&:hover": {
                                  bgcolor: "warning.main",
                                },
                                "&::after": {
                                  content: '""',
                                  position: "absolute",
                                  top: "25%",
                                  bottom: "25%",
                                  left: "50%",
                                  width: 1,
                                  transform: "translateX(-50%)",
                                  bgcolor: "warning.contrastText",
                                },
                              }}
                            />
                          ))}
                        </Box>
                      );
                    })}
                  </Box>
                );
              })}
              <Box
                sx={{
                  position: "absolute",
                  zIndex: 2,
                  top: 0,
                  bottom: 0,
                  left: currentTime * pixelsPerSecond,
                  width: "2px",
                  bgcolor: "error.main",
                  pointerEvents: "none",
                }}
              />
            </Box>
          </Box>
        </Box>
      )}
      <Menu
        open={Boolean(musicClipMenu && contextMusicClip)}
        onClose={() => setMusicClipMenu(null)}
        anchorReference="anchorPosition"
        anchorPosition={
          musicClipMenu
            ? { top: musicClipMenu.y, left: musicClipMenu.x }
            : undefined
        }
      >
        {musicClipMenu && contextMusicClip && (
          <>
            <Box sx={{ width: 260, px: 2, py: 1 }}>
              <Typography variant="caption" color="text.secondary">
                Volume · {(contextMusicClip.volume ?? 1).toFixed(2)}x
              </Typography>
              <Slider
                size="small"
                min={0}
                max={2}
                step={0.01}
                value={contextMusicClip.volume ?? 1}
                aria-label="Âm lượng music cue"
                valueLabelDisplay="auto"
                valueLabelFormat={(value) => `${Number(value).toFixed(2)}x`}
                onChange={(_, value) => {
                  if (typeof value === "number") {
                    updateMusicClipSetting(
                      musicClipMenu.trackId,
                      contextMusicClip,
                      "volume",
                      value,
                    );
                  }
                }}
                onChangeCommitted={(_, value) => {
                  if (typeof value === "number") {
                    updateMusicClipSetting(
                      musicClipMenu.trackId,
                      contextMusicClip,
                      "volume",
                      value,
                      true,
                    );
                  }
                }}
              />
              <Typography variant="caption" color="text.secondary">
                Speed · {(contextMusicClip.playbackRate ?? 1).toFixed(2)}x
              </Typography>
              <Slider
                size="small"
                min={0.5}
                max={2}
                step={0.05}
                value={contextMusicClip.playbackRate ?? 1}
                aria-label="Tốc độ music cue"
                valueLabelDisplay="auto"
                valueLabelFormat={(value) => `${Number(value).toFixed(2)}x`}
                onChange={(_, value) => {
                  if (typeof value === "number") {
                    updateMusicClipSetting(
                      musicClipMenu.trackId,
                      contextMusicClip,
                      "playbackRate",
                      value,
                    );
                  }
                }}
                onChangeCommitted={(_, value) => {
                  if (typeof value === "number") {
                    updateMusicClipSetting(
                      musicClipMenu.trackId,
                      contextMusicClip,
                      "playbackRate",
                      value,
                      true,
                    );
                  }
                }}
              />
            </Box>
            <Divider />
            <MenuItem
              onClick={() => {
                musicClipClipboardRef.current = {
                  trackId: musicClipMenu.trackId,
                  clip: { ...contextMusicClip },
                };
                setSelectedMusicClipIds(new Set([contextMusicClip.id]));
                setMusicClipMenu(null);
              }}
            >
              Copy (Ctrl+C)
            </MenuItem>
            <MenuItem
              onClick={() => {
                onDeleteMusicClips([contextMusicClip.id]);
                setSelectedMusicClipIds(new Set());
                setMusicClipMenu(null);
              }}
            >
              Delete (Delete)
            </MenuItem>
          </>
        )}
      </Menu>
    </Paper>
  );
}
