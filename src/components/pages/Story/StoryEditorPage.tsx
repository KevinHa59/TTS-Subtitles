import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type MouseEvent,
} from "react";
import {
  Alert,
  AppBar,
  Box,
  Button,
  Divider,
  IconButton,
  Menu,
  MenuItem,
  Paper,
  Snackbar,
  Tab,
  Tabs,
  Toolbar,
  Typography,
} from "@mui/material";
import {
  ChevronDown,
  Film,
  Pause,
  Play,
  Settings2,
  Volume2,
} from "lucide-react";
import ProjectListDialog from "./components/ProjectListDialog";
import {
  StoryEditorProvider,
  useStoryEditorContext,
} from "./components/StoryEditorContext";
import StorySubtitleList from "./components/StorySubtitleList";
import StorySoundPanel from "./components/StorySoundPanel";
import StoryTimelinePanel from "./components/StoryTimelinePanel";
import type { VoiceEffectPreset } from "../VoiceEffects/VoiceEffectsPage";
import {
  createStoryTimelineCues,
  type StoryTimelineCue,
} from "./storyTimelineUtils";
import type {
  Story,
  StoryMusicClip,
  StoryMusicTrack,
  StoryMasterAudio,
  StoryParagraph,
  StorySoundAsset,
} from "../../../types/story";
import { encodeAudioBufferAsWav } from "../../../utils/audioBufferToWav";

type EditorMenu = "project" | "edit" | "audio" | "export";

const menuItems: Record<EditorMenu, string[]> = {
  project: ["Mở dự án", "Lưu dự án"],
  edit: ["Hoàn tác", "Làm lại", "Thêm phụ đề"],
  audio: ["Nhập audio", "Tạo giọng đọc", "Cài đặt âm thanh"],
  export: ["Xuất video", "Xuất phụ đề"],
};

const menuLabels: Record<EditorMenu, string> = {
  project: "Tệp",
  edit: "Chỉnh sửa",
  audio: "Âm thanh",
  export: "Xuất",
};

function formatPreviewTime(seconds: number) {
  const safeSeconds = Math.max(0, seconds);
  const minutes = Math.floor(safeSeconds / 60);
  const remainingSeconds = Math.floor(safeSeconds % 60);
  return `${String(minutes).padStart(2, "0")}:${String(remainingSeconds).padStart(2, "0")}`;
}

function getAudioDuration(url: string) {
  return new Promise<number>((resolve, reject) => {
    const audio = new Audio();
    const cleanup = () => {
      audio.removeEventListener("loadedmetadata", handleLoadedMetadata);
      audio.removeEventListener("error", handleError);
      audio.removeAttribute("src");
      audio.load();
    };
    const handleLoadedMetadata = () => {
      const { duration } = audio;
      cleanup();
      if (Number.isFinite(duration) && duration > 0) {
        resolve(duration);
      } else {
        reject(new Error("Không xác định được thời lượng audio."));
      }
    };
    const handleError = () => {
      cleanup();
      reject(new Error("Không thể đọc metadata của audio."));
    };

    audio.preload = "metadata";
    audio.addEventListener("loadedmetadata", handleLoadedMetadata, {
      once: true,
    });
    audio.addEventListener("error", handleError, { once: true });
    audio.src = url;
    audio.load();
  });
}

function isTextFieldTarget(target: EventTarget | null) {
  if (!(target instanceof Element)) return false;
  if (
    target.closest(
      'textarea, select, [role="textbox"], [role="searchbox"], [contenteditable="true"]',
    )
  ) {
    return true;
  }

  const input = target.closest("input");
  if (!(input instanceof HTMLInputElement)) return false;
  return ![
    "button",
    "submit",
    "reset",
    "checkbox",
    "radio",
    "range",
    "file",
    "color",
  ].includes(input.type);
}

export default function StoryEditorPage() {
  return (
    <StoryEditorProvider>
      <StoryEditorLayout />
    </StoryEditorProvider>
  );
}

function StoryEditorLayout() {
  const {
    activeProject,
    isSavingProject,
    stopParagraphPlayback,
    setProjectListOpen,
    setActiveProject,
    replaceProjectParagraphs,
    saveProject,
  } = useStoryEditorContext();
  const [menuAnchor, setMenuAnchor] = useState<HTMLElement | null>(null);
  const [activeMenu, setActiveMenu] = useState<EditorMenu | null>(null);
  const [leftPanelTab, setLeftPanelTab] = useState<"subtitles" | "sound">(
    "subtitles",
  );
  const [subtitleScrollRequest, setSubtitleScrollRequest] = useState<{
    paragraphId: string;
    requestId: number;
  } | null>(null);
  const [timelineCues, setTimelineCues] = useState<StoryTimelineCue[]>([]);
  const [timelineCurrentTime, setTimelineCurrentTime] = useState(0);
  const [isPlayingTimeline, setIsPlayingTimeline] = useState(false);
  const [timelinePlaybackError, setTimelinePlaybackError] = useState<
    string | null
  >(null);
  const buildTimelineHandlerRef = useRef<() => void>(() => {});
  const subtitleScrollRequestIdRef = useRef(0);
  const stableBuildTimelineHandler = useCallback(
    () => buildTimelineHandlerRef.current(),
    [],
  );
  const handleTimelineCueSelect = useCallback((paragraphId: string) => {
    setLeftPanelTab("subtitles");
    setSubtitleScrollRequest({
      paragraphId,
      requestId: ++subtitleScrollRequestIdRef.current,
    });
  }, []);
  const projectIdRef = useRef<string | null>(activeProject?.id ?? null);
  const activeProjectRef = useRef(activeProject);
  const musicTrackSaveTimeoutRef = useRef<number | null>(null);
  const timelineCuesRef = useRef(timelineCues);
  const musicTracks = activeProject?.musicTracks ?? [];
  const musicTracksRef = useRef(musicTracks);
  const timelineCurrentTimeRef = useRef(0);
  const timelineContentEndRef = useRef(0);
  const playbackClockRef = useRef<{
    wallTime: number;
    timelineTime: number;
  } | null>(null);
  const timelineAudioRef = useRef<HTMLAudioElement | null>(null);
  const timelineAudioCueIdRef = useRef<string | null>(null);
  useEffect(
    () => () => {
      if (musicTrackSaveTimeoutRef.current !== null) {
        window.clearTimeout(musicTrackSaveTimeoutRef.current);
      }
    },
    [],
  );
  const timelineContentEnd = timelineCues.reduce(
    (latest, cue) => Math.max(latest, cue.endTime),
    musicTracks.reduce(
      (latest, track) =>
        Math.max(latest, ...track.clips.map((clip) => clip.endTime)),
      0,
    ),
  );
  const hasTimelinePlayback =
    timelineCues.length > 0 ||
    musicTracks.some((track) => track.clips.length > 0);
  const allParagraphsReady = Boolean(
    activeProject?.paragraphs.length &&
      activeProject.paragraphs.every(
        (paragraph) =>
          Boolean(paragraph.audioUrl) &&
          Boolean(paragraph.text.trim()) &&
          typeof paragraph.duration === "number" &&
          Number.isFinite(paragraph.duration) &&
          paragraph.duration > 0,
      ),
  );

  const hasPendingMusicTrackSave = Boolean(
    musicTrackSaveTimeoutRef.current !== null &&
      activeProject?.id === activeProjectRef.current?.id,
  );
  const currentMusicTracks = hasPendingMusicTrackSave
    ? musicTracksRef.current
    : musicTracks;
  activeProjectRef.current = activeProject
    ? { ...activeProject, musicTracks: currentMusicTracks }
    : activeProject;
  timelineCuesRef.current = timelineCues;
  musicTracksRef.current = currentMusicTracks;
  timelineContentEndRef.current = Math.max(
    timelineCues.reduce((latest, cue) => Math.max(latest, cue.endTime), 0),
    currentMusicTracks.reduce(
      (latest, track) =>
        Math.max(latest, ...track.clips.map((clip) => clip.endTime)),
      0,
    ),
  );

  const setTimelineTime = (time: number) => {
    timelineCurrentTimeRef.current = time;
    setTimelineCurrentTime(time);
  };

  const stopTimelineAudio = () => {
    const audio = timelineAudioRef.current;
    if (audio) {
      audio.onended = null;
      audio.onerror = null;
      audio.pause();
    }
    timelineAudioRef.current = null;
    timelineAudioCueIdRef.current = null;
  };

  useEffect(() => {
    const projectId = activeProject?.id ?? null;
    if (projectIdRef.current === projectId) return;
    projectIdRef.current = projectId;
    setIsPlayingTimeline(false);
    const paragraphsById = new Map(
      activeProject?.paragraphs.map((paragraph) => [paragraph.id, paragraph]),
    );
    const savedTimelineCues = (activeProject?.timelineCues ?? []).map((cue) => {
      const paragraph = paragraphsById.get(cue.paragraphId);
      return {
        ...cue,
        voiceEffectPresetId:
          cue.voiceEffectPresetId ?? paragraph?.voiceEffectPresetId,
        voiceEffectSettings:
          cue.voiceEffectSettings ?? paragraph?.voiceEffectSettings,
      };
    });
    timelineCuesRef.current = savedTimelineCues;
    setTimelineCues(savedTimelineCues);
    setTimelineTime(0);
  }, [activeProject?.id]);

  useEffect(() => {
    if (!isPlayingTimeline) return;
    if (
      !timelineCuesRef.current.length &&
      !musicTracksRef.current.some((track) => track.clips.length > 0)
    ) {
      setIsPlayingTimeline(false);
      return;
    }

    const musicAudioByClipId = new Map<string, HTMLAudioElement>();
    const musicAudioNodesByClipId = new Map<
      string,
      { source: MediaElementAudioSourceNode; gain: GainNode }
    >();
    const failedMusicClipIds = new Set<string>();
    const stopMusicAudio = () => {
      for (const audio of musicAudioByClipId.values()) {
        audio.onerror = null;
        audio.pause();
        audio.removeAttribute("src");
        audio.load();
      }
      for (const { source, gain } of musicAudioNodesByClipId.values()) {
        source.disconnect();
        gain.disconnect();
      }
      musicAudioByClipId.clear();
      musicAudioNodesByClipId.clear();
      failedMusicClipIds.clear();
    };
    let musicAudioContext: AudioContext | null = null;
    let musicAudioContextResumeRequested = false;
    const syncMusicToTime = (time: number) => {
      const clips = musicTracksRef.current.flatMap((track) => track.clips);
      const activeClipIds = new Set(
        clips
          .filter((clip) => time >= clip.startTime && time < clip.endTime)
          .map((clip) => clip.id),
      );

      for (const [clipId, audio] of musicAudioByClipId) {
        if (activeClipIds.has(clipId)) continue;
        audio.onerror = null;
        audio.pause();
        audio.removeAttribute("src");
        audio.load();
        musicAudioByClipId.delete(clipId);
        const nodes = musicAudioNodesByClipId.get(clipId);
        nodes?.source.disconnect();
        nodes?.gain.disconnect();
        musicAudioNodesByClipId.delete(clipId);
      }

      for (const clip of clips) {
        if (!activeClipIds.has(clip.id) || failedMusicClipIds.has(clip.id)) {
          continue;
        }

        const playbackRate = clip.playbackRate ?? 1;
        const volume = clip.volume ?? 1;
        const expectedOffset =
          (clip.sourceStartTime ?? 0) +
          (time - clip.startTime) * playbackRate;
        let audio = musicAudioByClipId.get(clip.id);
        if (!audio) {
          audio = new Audio(clip.url);
          audio.preload = "auto";
          audio.onerror = () => {
            if (musicAudioByClipId.get(clip.id) !== audio) return;
            failedMusicClipIds.add(clip.id);
            setTimelinePlaybackError(
              `Không thể phát audio ${clip.name}.`,
            );
          };
          musicAudioByClipId.set(clip.id, audio);
          audio.currentTime = expectedOffset;
        }

        audio.playbackRate = playbackRate;
        if (volume > 1) {
          if (!musicAudioNodesByClipId.has(clip.id)) {
            const AudioContextConstructor = window.AudioContext;
            if (!AudioContextConstructor) {
              failedMusicClipIds.add(clip.id);
              setTimelinePlaybackError(
                `Trình duyệt không hỗ trợ khuếch đại âm lượng của ${clip.name}.`,
              );
              continue;
            }
            try {
              musicAudioContext ??= new AudioContextConstructor();
              const source =
                musicAudioContext.createMediaElementSource(audio);
              const gain = musicAudioContext.createGain();
              source.connect(gain);
              gain.connect(musicAudioContext.destination);
              musicAudioNodesByClipId.set(clip.id, { source, gain });
            } catch (error: unknown) {
              failedMusicClipIds.add(clip.id);
              setTimelinePlaybackError(
                error instanceof Error
                  ? `Không thể điều chỉnh âm lượng ${clip.name}: ${error.message}`
                  : `Không thể điều chỉnh âm lượng ${clip.name}.`,
              );
              continue;
            }
          }
          const gain = musicAudioNodesByClipId.get(clip.id)?.gain;
          if (gain) gain.gain.value = volume;
          audio.volume = 1;
          if (
            musicAudioContext?.state === "suspended" &&
            !musicAudioContextResumeRequested
          ) {
            musicAudioContextResumeRequested = true;
            void musicAudioContext.resume().catch((error: unknown) => {
              setTimelinePlaybackError(
                error instanceof Error
                  ? `Không thể bật audio context: ${error.message}`
                  : "Không thể bật audio context.",
              );
            });
          }
        } else {
          const gain = musicAudioNodesByClipId.get(clip.id)?.gain;
          if (gain) gain.gain.value = 1;
          audio.volume = volume;
        }

        if (
          audio.readyState >= HTMLMediaElement.HAVE_METADATA &&
          Math.abs(audio.currentTime - expectedOffset) > 0.5
        ) {
          audio.currentTime = expectedOffset;
        }

        if (audio.paused) {
          void audio.play().catch(() => {
            if (musicAudioByClipId.get(clip.id) !== audio) return;
            failedMusicClipIds.add(clip.id);
            setTimelinePlaybackError(
              `Không thể phát audio ${clip.name}.`,
            );
          });
        }
      }
    };

    playbackClockRef.current = {
      wallTime: performance.now(),
      timelineTime: timelineCurrentTimeRef.current,
    };
    const startCueAudio = (cue: StoryTimelineCue, offset: number) => {
      const cueTimeAtStart = cue.startTime + offset;
      playbackClockRef.current = null;
      setTimelineTime(cueTimeAtStart);

      const audio = new Audio(cue.audioUrl);
      timelineAudioRef.current = audio;
      timelineAudioCueIdRef.current = cue.id;
      const failPlayback = () => {
        if (timelineAudioRef.current !== audio) return;
        stopTimelineAudio();
        setTimelinePlaybackError(
          `Không thể phát audio câu ${cue.text.slice(0, 40)}.`,
        );
        setIsPlayingTimeline(false);
      };
      const playAtOffset = () => {
        if (timelineAudioRef.current !== audio) return;
        if (!timelineCuesRef.current.some((item) => item.id === cue.id)) return;
        if (audio.duration && offset >= audio.duration) return;
        if (offset > 0) audio.currentTime = offset;
        void audio.play().then(
          () => {
            if (timelineAudioRef.current !== audio) return;
            playbackClockRef.current = {
              wallTime: performance.now(),
              timelineTime: cueTimeAtStart,
            };
            syncMusicToTime(cueTimeAtStart);
            setTimelineTime(cueTimeAtStart);
          },
          failPlayback,
        );
      };
      audio.onerror = failPlayback;
      if (audio.readyState >= HTMLMediaElement.HAVE_METADATA) {
        playAtOffset();
      } else {
        audio.addEventListener("loadedmetadata", playAtOffset, { once: true });
      }
    };

    const initialTime = timelineCurrentTimeRef.current;
    const initialCue = timelineCuesRef.current.find(
      (item) => initialTime >= item.startTime && initialTime < item.endTime,
    );
    if (initialCue) {
      startCueAudio(initialCue, Math.max(0, initialTime - initialCue.startTime));
    } else {
      syncMusicToTime(initialTime);
    }

    const interval = window.setInterval(() => {
      const clock = playbackClockRef.current;
      if (!clock) return;
      const currentTime =
        clock.timelineTime + (performance.now() - clock.wallTime) / 1000;
      const contentEnd = timelineContentEndRef.current;
      if (currentTime >= contentEnd) {
        setTimelineTime(contentEnd);
        setIsPlayingTimeline(false);
        return;
      }

      syncMusicToTime(currentTime);
      setTimelineTime(currentTime);
      const cue = timelineCuesRef.current.find(
        (item) =>
          currentTime >= item.startTime && currentTime < item.endTime,
      );
      if (cue?.id === timelineAudioCueIdRef.current) return;

      stopTimelineAudio();
      if (!cue) return;
      startCueAudio(cue, 0);
    }, 50);

    return () => {
      window.clearInterval(interval);
      stopTimelineAudio();
      stopMusicAudio();
      if (musicAudioContext && musicAudioContext.state !== "closed") {
        void musicAudioContext.close();
      }
      playbackClockRef.current = null;
    };
  }, [isPlayingTimeline]);

  const openMenu =
    (menu: EditorMenu) => (event: MouseEvent<HTMLButtonElement>) => {
      setActiveMenu(menu);
      setMenuAnchor(event.currentTarget);
    };

  const closeMenu = () => {
    setMenuAnchor(null);
    setActiveMenu(null);
  };

  const handleBuildTimeline = () => {
    if (!activeProject || !allParagraphsReady) return;
    const cues = createStoryTimelineCues(activeProject);
    if (
      cues.length !== activeProject.paragraphs.length ||
      cues.some((cue) => !cue.audioUrl)
    ) {
      return;
    }
    stopTimelineAudio();
    setIsPlayingTimeline(false);
    timelineCuesRef.current = cues;
    setTimelineCues(cues);
    const updatedProject = {
      ...activeProject,
      timelineCues: cues,
      timelineMasterAudio: undefined,
    };
    setActiveProject((current) =>
      current?.id === activeProject.id
        ? { ...current, timelineCues: cues, timelineMasterAudio: undefined }
        : current,
    );
    void saveProject(updatedProject);
    setTimelineTime(0);
    setTimelinePlaybackError(null);
  };
  buildTimelineHandlerRef.current = handleBuildTimeline;

  const handleCreateMasterAudio = async () => {
    const project = activeProjectRef.current;
    if (!project) throw new Error("Chưa có dự án truyện đang mở.");
    if (project.status === "running") {
      throw new Error("Hãy đợi quá trình tạo giọng đọc hoàn tất.");
    }

    if (musicTrackSaveTimeoutRef.current !== null) {
      window.clearTimeout(musicTrackSaveTimeoutRef.current);
      musicTrackSaveTimeoutRef.current = null;
    }

    const projectToSave: Story = {
      ...project,
      timelineCues: timelineCuesRef.current,
      musicTracks: musicTracksRef.current,
    };
    const saveResponse = await fetch(`/api/stories/${project.id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(projectToSave),
    });
    const saveData = await saveResponse.json();
    if (!saveResponse.ok) {
      throw new Error(saveData.error || "Không thể lưu timeline.");
    }
    activeProjectRef.current = {
      ...projectToSave,
      timelineMasterAudio: undefined,
    };
    setActiveProject((current) =>
      current?.id === project.id
        ? { ...current, timelineMasterAudio: undefined }
        : current,
    );

    const response = await fetch(
      `/api/stories/${project.id}/timeline-master-audio`,
      { method: "POST" },
    );
    const data = (await response.json()) as {
      error?: string;
      timelineMasterAudio?: StoryMasterAudio;
    };
    if (!response.ok) {
      throw new Error(data.error || "Không thể tạo master audio.");
    }
    if (!data.timelineMasterAudio) {
      throw new Error("Máy chủ không trả về thông tin master audio.");
    }

    activeProjectRef.current = {
      ...projectToSave,
      timelineMasterAudio: data.timelineMasterAudio,
    };
    setActiveProject((current) =>
      current?.id === project.id
        ? { ...current, timelineMasterAudio: data.timelineMasterAudio }
        : current,
    );
  };

  const persistMusicTracks = (
    projectId: string,
    updatedTracks: StoryMusicTrack[],
  ) => {
    if (musicTrackSaveTimeoutRef.current !== null) {
      window.clearTimeout(musicTrackSaveTimeoutRef.current);
      musicTrackSaveTimeoutRef.current = null;
    }
    const project = activeProjectRef.current;
    if (!project || project.id !== projectId) return;

    const updatedProject = {
      ...project,
      musicTracks: updatedTracks,
      timelineMasterAudio: undefined,
    };
    activeProjectRef.current = updatedProject;
    musicTracksRef.current = updatedTracks;
    setActiveProject((current) =>
      current?.id === projectId
        ? {
            ...current,
            musicTracks: updatedTracks,
            timelineMasterAudio: undefined,
          }
        : current,
    );
    void saveProject(updatedProject);
  };

  const handleAddMusicTrack = () => {
    const project = activeProjectRef.current;
    if (!project) return;
    const tracks = project.musicTracks ?? [];
    const newTrack: StoryMusicTrack = {
      id: crypto.randomUUID(),
      name: `Music Track ${tracks.length + 1}`,
      clips: [],
    };
    persistMusicTracks(project.id, [...tracks, newTrack]);
  };

  const handleDropMusic = async (
    trackId: string,
    asset: StorySoundAsset,
    startTime: number,
  ) => {
    const projectId = activeProjectRef.current?.id;
    if (!projectId) return;

    try {
      const duration = await getAudioDuration(asset.url);
      const project = activeProjectRef.current;
      if (!project || project.id !== projectId) return;
      const tracks = project.musicTracks ?? [];
      if (!tracks.some((track) => track.id === trackId)) return;

      const clip: StoryMusicClip = {
        ...asset,
        id: crypto.randomUUID(),
        startTime,
        endTime: startTime + duration,
        sourceStartTime: 0,
        sourceEndTime: duration,
        sourceDuration: duration,
        volume: 1,
        playbackRate: 1,
      };
      persistMusicTracks(
        projectId,
        tracks.map((track) =>
          track.id === trackId
            ? { ...track, clips: [...track.clips, clip] }
            : track,
        ),
      );
    } catch (error: unknown) {
      setTimelinePlaybackError(
        error instanceof Error
          ? error.message
          : `Không thể thêm audio ${asset.name} vào timeline.`,
      );
    }
  };

  const handleMoveMusicClip = (
    trackId: string,
    clipId: string,
    startTime: number,
  ) => {
    const project = activeProjectRef.current;
    if (!project) return;
    const tracks = project.musicTracks ?? [];
    if (
      !tracks.some(
        (track) =>
          track.id === trackId &&
          track.clips.some((clip) => clip.id === clipId),
      )
    ) {
      return;
    }
    const updatedTracks = tracks.map((track) =>
      track.id === trackId
        ? {
            ...track,
            clips: track.clips.map((clip) => {
              if (clip.id !== clipId) return clip;
              const duration = clip.endTime - clip.startTime;
              return {
                ...clip,
                startTime,
                endTime: startTime + duration,
              };
            }),
          }
        : track,
    );
    if (updatedTracks.every((track, index) => track === tracks[index])) return;
    persistMusicTracks(project.id, updatedTracks);
  };

  const handleTrimMusicClip = (
    trackId: string,
    clipId: string,
    update: Pick<
      StoryMusicClip,
      | "startTime"
      | "endTime"
      | "sourceStartTime"
      | "sourceEndTime"
      | "sourceDuration"
    >,
  ) => {
    const project = activeProjectRef.current;
    if (
      !project ||
      update.startTime < 0 ||
      update.endTime <= update.startTime ||
      (update.sourceStartTime ?? 0) < 0 ||
      (update.sourceEndTime ?? 0) <= (update.sourceStartTime ?? 0) ||
      (update.sourceDuration ?? 0) < (update.sourceEndTime ?? 0)
    ) {
      return;
    }
    const tracks = project.musicTracks ?? [];
    if (
      !tracks.some(
        (track) =>
          track.id === trackId &&
          track.clips.some((clip) => clip.id === clipId),
      )
    ) {
      return;
    }
    const updatedTracks = tracks.map((track) =>
      track.id === trackId
        ? {
            ...track,
            clips: track.clips.map((clip) =>
              clip.id === clipId
                ? { ...clip, ...update }
                : clip,
            ),
          }
        : track,
    );
    if (updatedTracks.every((track, index) => track === tracks[index])) return;
    persistMusicTracks(project.id, updatedTracks);
  };

  const handleUpdateMusicClip = (
    trackId: string,
    clipId: string,
    update: Pick<StoryMusicClip, "volume" | "playbackRate">,
    commit = false,
  ) => {
    const project = activeProjectRef.current;
    if (!project) return;
    const tracks = project.musicTracks ?? [];
    const clip = tracks
      .find((track) => track.id === trackId)
      ?.clips.find((item) => item.id === clipId);
    if (!clip) return;

    const volume = update.volume ?? clip.volume ?? 1;
    const playbackRate = update.playbackRate ?? clip.playbackRate ?? 1;
    if (
      !Number.isFinite(volume) ||
      volume < 0 ||
      volume > 2 ||
      !Number.isFinite(playbackRate) ||
      playbackRate < 0.5 ||
      playbackRate > 2
    ) {
      return;
    }

    const sourceStartTime = clip.sourceStartTime ?? 0;
    const sourceEndTime =
      clip.sourceEndTime ??
      sourceStartTime +
        (clip.endTime - clip.startTime) * (clip.playbackRate ?? 1);
    const updatedTracks = tracks.map((track) =>
      track.id === trackId
        ? {
            ...track,
            clips: track.clips.map((item) =>
              item.id === clipId
                ? {
                    ...item,
                    volume,
                    playbackRate,
                    sourceStartTime,
                    sourceEndTime,
                    sourceDuration: clip.sourceDuration ?? sourceEndTime,
                    endTime:
                      update.playbackRate === undefined
                        ? clip.endTime
                        : clip.startTime +
                          (sourceEndTime - sourceStartTime) / playbackRate,
                  }
                : item,
            ),
          }
        : track,
    );
    const updatedProject = {
      ...project,
      musicTracks: updatedTracks,
      timelineMasterAudio: undefined,
    };
    activeProjectRef.current = updatedProject;
    musicTracksRef.current = updatedTracks;
    timelineContentEndRef.current = Math.max(
      timelineCuesRef.current.reduce(
        (latest, cue) => Math.max(latest, cue.endTime),
        0,
      ),
      updatedTracks.reduce(
        (latest, track) =>
          Math.max(latest, ...track.clips.map((item) => item.endTime)),
        0,
      ),
    );
    if (musicTrackSaveTimeoutRef.current !== null) {
      window.clearTimeout(musicTrackSaveTimeoutRef.current);
      musicTrackSaveTimeoutRef.current = null;
    }
    if (commit) {
      setActiveProject((current) =>
        current?.id === project.id
          ? {
              ...current,
              musicTracks: updatedTracks,
              timelineMasterAudio: undefined,
            }
          : current,
      );
      void saveProject(updatedProject);
      return;
    }

    musicTrackSaveTimeoutRef.current = window.setTimeout(() => {
      musicTrackSaveTimeoutRef.current = null;
      const latestProject = activeProjectRef.current;
      if (!latestProject || latestProject.id !== project.id) return;
      setActiveProject((current) =>
        current?.id === project.id
          ? { ...current, musicTracks: latestProject.musicTracks ?? [] }
          : current,
      );
      void saveProject(latestProject);
    }, 400);
  };

  const handleDuplicateMusicClip = (
    trackId: string,
    clip: StoryMusicClip,
  ) => {
    const project = activeProjectRef.current;
    if (!project) return;
    const tracks = project.musicTracks ?? [];
    if (
      !tracks.some((track) => track.id === trackId) ||
      tracks.some((track) => track.clips.some((existing) => existing.id === clip.id))
    ) {
      return;
    }
    persistMusicTracks(
      project.id,
      tracks.map((track) =>
        track.id === trackId
          ? { ...track, clips: [...track.clips, clip] }
          : track,
      ),
    );
  };

  const handleDeleteMusicClips = (clipIds: string[]) => {
    const project = activeProjectRef.current;
    if (!project || clipIds.length === 0) return;
    const selectedIds = new Set(clipIds);
    let removedClip = false;
    const updatedTracks = (project.musicTracks ?? []).map((track) => {
      const clips = track.clips.filter((clip) => {
        const keep = !selectedIds.has(clip.id);
        if (!keep) removedClip = true;
        return keep;
      });
      return clips.length === track.clips.length ? track : { ...track, clips };
    });
    if (removedClip) persistMusicTracks(project.id, updatedTracks);
  };

  const handleReorderMusicTracks = (
    sourceTrackId: string,
    targetTrackId: string,
  ) => {
    const project = activeProjectRef.current;
    if (!project) return;
    const tracks = [...(project.musicTracks ?? [])];
    const sourceIndex = tracks.findIndex(
      (track) => track.id === sourceTrackId,
    );
    if (sourceIndex < 0 || !tracks.some((track) => track.id === targetTrackId)) {
      return;
    }

    const [sourceTrack] = tracks.splice(sourceIndex, 1);
    const targetIndex = tracks.findIndex(
      (track) => track.id === targetTrackId,
    );
    tracks.splice(targetIndex, 0, sourceTrack);
    persistMusicTracks(project.id, tracks);
  };

  const handleSyncTimelineToSubtitles = () => {
    if (!activeProject || !timelineCues.length) return;

    const paragraphsById = new Map(
      activeProject.paragraphs.map((paragraph) => [paragraph.id, paragraph]),
    );
    const orderedCues = [...timelineCues].sort(
      (left, right) => left.startTime - right.startTime,
    );
    const defaultGapSeconds = (activeProject.gapMs ?? 300) / 1000;
    let previousCueEnd = 0;
    const synchronizedParagraphs: StoryParagraph[] = orderedCues.map(
      (cue, index) => {
        const extraPause =
          cue.startTime -
          previousCueEnd -
          (index === 0 ? 0 : defaultGapSeconds);
        previousCueEnd = cue.endTime;
        const paragraph = paragraphsById.get(cue.paragraphId);

        return {
          ...paragraph,
          id: cue.paragraphId,
          index: index + 1,
          characterId: cue.characterId,
          text: cue.text,
          voiceEffectPresetId:
            cue.voiceEffectPresetId ?? paragraph?.voiceEffectPresetId,
          voiceEffectSettings:
            cue.voiceEffectSettings ?? paragraph?.voiceEffectSettings,
          pauseBefore: Math.abs(extraPause) < 0.000001 ? undefined : extraPause,
          status: cue.audioUrl ? "completed" : "pending",
          audioUrl: cue.audioUrl || undefined,
          duration: cue.endTime - cue.startTime,
          error: undefined,
        };
      },
    );

    replaceProjectParagraphs(synchronizedParagraphs);
  };

  const handleMoveTimelineCues = (
    updates: { cueId: string; startTime: number }[],
    commit = false,
  ) => {
    if (isPlayingTimeline) setIsPlayingTimeline(false);
    const updatedStarts = new Map(
      updates.map(({ cueId, startTime }) => [cueId, startTime]),
    );
    const updatedCues = timelineCuesRef.current.map((cue) => {
      const startTime = updatedStarts.get(cue.id);
      if (startTime === undefined) return cue;
      const duration = cue.endTime - cue.startTime;
      return {
        ...cue,
        startTime,
        endTime: startTime + duration,
      };
    });
    timelineCuesRef.current = updatedCues;
    setTimelineCues(updatedCues);

    if (commit && activeProject) {
      const updatedProject = {
        ...activeProject,
        timelineCues: updatedCues,
        timelineMasterAudio: undefined,
      };
      setActiveProject((current) =>
        current?.id === activeProject.id
          ? {
              ...current,
              timelineCues: updatedCues,
              timelineMasterAudio: undefined,
            }
          : current,
      );
      void saveProject(updatedProject);
    }
  };

  const handleTimelineSeek = (time: number) => {
    setTimelineTime(time);
    if (isPlayingTimeline) {
      playbackClockRef.current = {
        wallTime: performance.now(),
        timelineTime: time,
      };
    }
  };

  const handleApplyVoiceEffect = async (
    cueIds: string[],
    preset: VoiceEffectPreset,
    onProgress: (completed: number, total: number) => void,
  ) => {
    const project = activeProjectRef.current;
    if (!project) throw new Error("Không có dự án truyện đang mở.");
    if (project.status === "running") {
      throw new Error("Không thể áp dụng FX khi đang tạo audio.");
    }

    stopTimelineAudio();
    setIsPlayingTimeline(false);
    const syncResponse = await fetch(`/api/stories/${project.id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...project,
        timelineCues: timelineCuesRef.current,
      }),
    });
    const syncData = (await syncResponse.json()) as Story & { error?: string };
    if (!syncResponse.ok || !syncData.id) {
      throw new Error(
        syncData.error || "Không thể đồng bộ timeline trước khi áp dụng FX.",
      );
    }

    const { renderVoiceEffectAudio } = await import(
      "../VoiceEffects/VoiceEffectsPage"
    );
    let updatedProject = syncData;
    let completed = 0;
    const total = cueIds.length;

    try {
      for (const cueId of cueIds) {
        const cue = timelineCuesRef.current.find((item) => item.id === cueId);
        const paragraph = updatedProject.paragraphs.find(
          (item) => item.id === cue?.paragraphId,
        );
        if (!cue?.audioUrl || !paragraph) {
          throw new Error("Một cue đã chọn không còn audio hoặc không tồn tại.");
        }

        const sourceUrl = new URL(cue.audioUrl, window.location.origin);
        sourceUrl.searchParams.set("source", "1");
        const sourceResponse = await fetch(
          `${sourceUrl.pathname}${sourceUrl.search}`,
        );
        if (!sourceResponse.ok) {
          throw new Error(`Không tải được audio gốc của cue "${cue.text}".`);
        }
        const sourceBytes = await sourceResponse.arrayBuffer();
        const audioContext = new AudioContext();
        let renderedBuffer: AudioBuffer;
        try {
          const sourceBuffer = await audioContext.decodeAudioData(
            sourceBytes.slice(0),
          );
          renderedBuffer = await renderVoiceEffectAudio(
            sourceBuffer,
            preset.settings,
          );
        } finally {
          await audioContext.close();
        }

        const uploadResponse = await fetch(
          `/api/stories/${updatedProject.id}/paragraphs/${paragraph.index}/voice-effect`,
          {
            method: "POST",
            headers: {
              "Content-Type": "audio/wav",
              "X-Voice-Effect-Preset": preset.id,
              "X-Voice-Effect-Settings": JSON.stringify(preset.settings),
            },
            body: encodeAudioBufferAsWav(renderedBuffer),
          },
        );
        const uploadData = (await uploadResponse.json()) as {
          error?: string;
          story?: Story;
        };
        if (!uploadResponse.ok || !uploadData.story) {
          throw new Error(
            uploadData.error || `Không lưu được audio FX của cue "${cue.text}".`,
          );
        }

        updatedProject = uploadData.story;
        activeProjectRef.current = updatedProject;
        setActiveProject(updatedProject);
        const updatedCues = updatedProject.timelineCues ?? [];
        timelineCuesRef.current = updatedCues;
        setTimelineCues(updatedCues);
        completed += 1;
        onProgress(completed, total);
      }
    } catch (cause) {
      const message =
        cause instanceof Error ? cause.message : "Lỗi không xác định.";
      throw new Error(
        `Đã áp dụng FX cho ${completed}/${total} cue. ${message}`,
      );
    }

    if (
      updatedProject.paragraphs.length > 0 &&
      updatedProject.paragraphs.every((paragraph) => paragraph.audioUrl)
    ) {
      const remergeResponse = await fetch(
        `/api/stories/${updatedProject.id}/remerge`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            paragraphs: updatedProject.paragraphs,
            gapMs: updatedProject.gapMs,
          }),
        },
      );
      const remergeData = (await remergeResponse.json()) as {
        error?: string;
        story?: Story;
      };
      if (!remergeResponse.ok || !remergeData.story) {
        throw new Error(
          `Đã áp dụng FX cho ${completed}/${total} cue nhưng không thể cập nhật master audio: ${
            remergeData.error || "lỗi không xác định."
          }`,
        );
      }

      updatedProject = remergeData.story;
      activeProjectRef.current = updatedProject;
      setActiveProject(updatedProject);
      const updatedCues = updatedProject.timelineCues ?? [];
      timelineCuesRef.current = updatedCues;
      setTimelineCues(updatedCues);
    }
  };

  const handleTimelinePlay = useCallback(() => {
    if (!hasTimelinePlayback) return;
    if (timelineCurrentTimeRef.current >= timelineContentEnd) {
      setTimelineTime(0);
    }
    stopParagraphPlayback();
    setTimelinePlaybackError(null);
    setIsPlayingTimeline(true);
  }, [hasTimelinePlayback, stopParagraphPlayback, timelineContentEnd]);

  const handleTimelinePause = useCallback(() => {
    setIsPlayingTimeline(false);
  }, []);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (
        (event.code !== "Space" && event.key !== " ") ||
        event.repeat ||
        event.shiftKey ||
        event.altKey ||
        event.ctrlKey ||
        event.metaKey ||
        event.defaultPrevented ||
        isTextFieldTarget(event.target) ||
        !hasTimelinePlayback
      ) {
        return;
      }

      event.preventDefault();
      if (isPlayingTimeline) {
        handleTimelinePause();
      } else {
        handleTimelinePlay();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [
    handleTimelinePause,
    handleTimelinePlay,
    hasTimelinePlayback,
    isPlayingTimeline,
  ]);

  const handleMenuItemClick = (item: string) => {
    closeMenu();
    if (activeMenu === "project" && item === "Mở dự án") {
      setProjectListOpen(true);
    } else if (activeMenu === "project" && item === "Lưu dự án") {
      void saveProject();
    }
  };

  return (
    <>
      <Box
        sx={{
          height: "100dvh",
          minHeight: 0,
          display: "flex",
          flexDirection: "column",
          overflow: "hidden",
          bgcolor: "background.default",
          color: "text.primary",
        }}
      >
        <AppBar
          position="static"
          color="default"
          elevation={0}
          sx={{ flexShrink: 0, borderBottom: 1, borderColor: "divider" }}
        >
          <Toolbar
            variant="dense"
            sx={{ minHeight: 36, height: 36, py: 0, gap: 1, pr: 9 }}
          >
            <Typography variant="subtitle1" sx={{ mr: 1, fontWeight: 700 }}>
              Story Studio
            </Typography>
            <Divider orientation="vertical" flexItem sx={{ my: 0.5, mr: 1 }} />
            {(Object.keys(menuLabels) as EditorMenu[]).map((menu) => (
              <Button
                key={menu}
                size="small"
                color="inherit"
                endIcon={<ChevronDown size={14} />}
                onClick={openMenu(menu)}
                sx={{ textTransform: "none", minWidth: 0, py: 0.25 }}
              >
                {menuLabels[menu]}
              </Button>
            ))}
            <Box sx={{ flex: 1 }} />
            <Typography
              variant="body2"
              color="text.secondary"
              sx={{ display: { xs: "none", sm: "block" } }}
            >
              {activeProject?.title || "Chưa có dự án"}
            </Typography>
            <IconButton
              size="small"
              aria-label="Cài đặt"
              sx={{ p: 0.5 }}
            >
              <Settings2 size={18} />
            </IconButton>
          </Toolbar>
        </AppBar>

        <Menu
          anchorEl={menuAnchor}
          open={Boolean(menuAnchor)}
          onClose={closeMenu}
        >
          {activeMenu &&
            menuItems[activeMenu].map((item) => (
              <MenuItem
                key={item}
                onClick={() => handleMenuItemClick(item)}
                disabled={
                  activeMenu === "project" &&
                  item === "Lưu dự án" &&
                  (!activeProject || isSavingProject)
                }
              >
                {item}
              </MenuItem>
            ))}
        </Menu>

        <Box
          component="main"
          sx={{
            flex: 1,
            minHeight: 0,
            display: "grid",
            gridTemplateColumns: {
              xs: "minmax(0, 0.9fr) minmax(0, 1.1fr)",
              md: "minmax(320px, 0.9fr) minmax(0, 1.1fr)",
            },
            gap: 1.5,
            p: 1.5,
            overflow: "hidden",
          }}
        >
          <Box
            sx={{
              minWidth: 0,
              minHeight: 0,
              display: "flex",
              flexDirection: "column",
              overflow: "hidden",
            }}
          >
            <Tabs
              value={leftPanelTab}
              onChange={(_, value: "subtitles" | "sound") =>
                setLeftPanelTab(value)
              }
              variant="fullWidth"
              aria-label="Danh sách phụ đề và thư viện âm thanh"
              sx={{ minHeight: 38, flexShrink: 0 }}
            >
              <Tab
                value="subtitles"
                label="Phụ Đề"
                sx={{ minHeight: 38, py: 0, textTransform: "none" }}
              />
              <Tab
                value="sound"
                label="Sound"
                sx={{ minHeight: 38, py: 0, textTransform: "none" }}
              />
            </Tabs>
            <Box sx={{ flex: 1, minHeight: 0, pt: 0.75 }}>
              {leftPanelTab === "subtitles" ? (
                <StorySubtitleList
                  canBuildTimeline={allParagraphsReady && !isSavingProject}
                  onBuildTimeline={stableBuildTimelineHandler}
                  scrollToParagraphRequest={subtitleScrollRequest}
                />
              ) : (
                <StorySoundPanel />
              )}
            </Box>
          </Box>

          <Paper
            variant="outlined"
            sx={{
              minWidth: 0,
              minHeight: 0,
              display: "flex",
              flexDirection: "column",
              overflow: "hidden",
            }}
          >
            <Box sx={{ px: 2, py: 1.25, flexShrink: 0 }}>
              <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>
                Preview
              </Typography>
            </Box>
            <Divider />
            <Box
              sx={{
                flex: 1,
                minHeight: 0,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                p: 2,
                bgcolor: "action.hover",
              }}
            >
              <Box
                sx={{
                  width: "min(100%, 640px)",
                  aspectRatio: "16 / 9",
                  borderRadius: 1,
                  border: 1,
                  borderColor: "divider",
                  bgcolor: "background.default",
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 1,
                }}
              >
                <Film size={36} strokeWidth={1.4} />
                <Typography variant="body2" color="text.secondary">
                  Khu vực xem trước video
                </Typography>
              </Box>
            </Box>
            <Divider />
            <Box
              sx={{
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                gap: 1.5,
                py: 0.75,
                flexShrink: 0,
              }}
            >
              <Typography variant="caption" color="text.secondary">
                {formatPreviewTime(timelineCurrentTime)}
              </Typography>
              <IconButton
                size="small"
                aria-label="Phát audio timeline"
                disabled={!hasTimelinePlayback || isPlayingTimeline}
                onClick={handleTimelinePlay}
              >
                <Play size={18} />
              </IconButton>
              <IconButton
                size="small"
                aria-label="Tạm dừng audio timeline"
                disabled={!isPlayingTimeline}
                onClick={handleTimelinePause}
              >
                <Pause size={18} />
              </IconButton>
              <Volume2 size={17} />
              <Typography variant="caption" color="text.secondary">
                {formatPreviewTime(timelineContentEnd)}
              </Typography>
            </Box>
          </Paper>
        </Box>

        <StoryTimelinePanel
          cues={timelineCues}
          characters={activeProject?.characters ?? []}
          musicTracks={musicTracks}
          currentTime={timelineCurrentTime}
          isPlaying={isPlayingTimeline}
          canAddMusicTrack={Boolean(activeProject)}
          canCreateMasterAudio={Boolean(
            activeProject && activeProject.status !== "running",
          )}
          timelineMasterAudio={activeProject?.timelineMasterAudio}
          canApplyVoiceEffect={Boolean(
            activeProject && activeProject.status !== "running",
          )}
          onCreateMasterAudio={handleCreateMasterAudio}
          onAddMusicTrack={handleAddMusicTrack}
          onDropMusic={handleDropMusic}
          onMoveMusicClip={handleMoveMusicClip}
          onTrimMusicClip={handleTrimMusicClip}
          onUpdateMusicClip={handleUpdateMusicClip}
          onDuplicateMusicClip={handleDuplicateMusicClip}
          onDeleteMusicClips={handleDeleteMusicClips}
          onReorderMusicTracks={handleReorderMusicTracks}
          onSelectTimelineCue={handleTimelineCueSelect}
          onMoveCues={handleMoveTimelineCues}
          onSyncTimelineToSubtitles={handleSyncTimelineToSubtitles}
          onApplyVoiceEffect={handleApplyVoiceEffect}
          onSeek={handleTimelineSeek}
        />
      </Box>
      <ProjectListDialog />
      <Snackbar
        open={Boolean(timelinePlaybackError)}
        autoHideDuration={4000}
        onClose={() => setTimelinePlaybackError(null)}
        anchorOrigin={{ vertical: "bottom", horizontal: "center" }}
      >
        <Alert
          severity="error"
          variant="filled"
          onClose={() => setTimelinePlaybackError(null)}
        >
          {timelinePlaybackError}
        </Alert>
      </Snackbar>
    </>
  );
}
