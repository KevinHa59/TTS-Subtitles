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
import StoryTimelinePanel from "./components/StoryTimelinePanel";
import {
  createStoryTimelineCues,
  type StoryTimelineCue,
} from "./storyTimelineUtils";
import type { StoryParagraph } from "../../../types/story";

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
  const [timelineCues, setTimelineCues] = useState<StoryTimelineCue[]>([]);
  const [timelineCurrentTime, setTimelineCurrentTime] = useState(0);
  const [isPlayingTimeline, setIsPlayingTimeline] = useState(false);
  const [timelinePlaybackError, setTimelinePlaybackError] = useState<
    string | null
  >(null);
  const projectIdRef = useRef<string | null>(activeProject?.id ?? null);
  const timelineCuesRef = useRef(timelineCues);
  const timelineCurrentTimeRef = useRef(0);
  const timelineContentEndRef = useRef(0);
  const playbackClockRef = useRef<{
    wallTime: number;
    timelineTime: number;
  } | null>(null);
  const timelineAudioRef = useRef<HTMLAudioElement | null>(null);
  const timelineAudioCueIdRef = useRef<string | null>(null);
  const timelineContentEnd = timelineCues.reduce(
    (latest, cue) => Math.max(latest, cue.endTime),
    0,
  );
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

  timelineCuesRef.current = timelineCues;
  timelineContentEndRef.current = timelineContentEnd;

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
    const savedTimelineCues = activeProject?.timelineCues ?? [];
    timelineCuesRef.current = savedTimelineCues;
    setTimelineCues(savedTimelineCues);
    setTimelineTime(0);
  }, [activeProject?.id]);

  useEffect(() => {
    if (!isPlayingTimeline) return;
    if (!timelineCuesRef.current.length) {
      setIsPlayingTimeline(false);
      return;
    }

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
    const updatedProject = { ...activeProject, timelineCues: cues };
    setActiveProject((current) =>
      current?.id === activeProject.id
        ? { ...current, timelineCues: cues }
        : current,
    );
    void saveProject(updatedProject);
    setTimelineTime(0);
    setTimelinePlaybackError(null);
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

        return {
          ...paragraphsById.get(cue.paragraphId),
          id: cue.paragraphId,
          index: index + 1,
          characterId: cue.characterId,
          text: cue.text,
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
      };
      setActiveProject((current) =>
        current?.id === activeProject.id
          ? { ...current, timelineCues: updatedCues }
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

  const handleTimelinePlay = useCallback(() => {
    if (!timelineCues.length) return;
    if (timelineCurrentTimeRef.current >= timelineContentEnd) {
      setTimelineTime(0);
    }
    stopParagraphPlayback();
    setTimelinePlaybackError(null);
    setIsPlayingTimeline(true);
  }, [stopParagraphPlayback, timelineContentEnd, timelineCues.length]);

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
        !timelineCuesRef.current.length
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
  }, [handleTimelinePause, handleTimelinePlay, isPlayingTimeline]);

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
          <StorySubtitleList
            canBuildTimeline={allParagraphsReady && !isSavingProject}
            onBuildTimeline={handleBuildTimeline}
          />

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
                disabled={!timelineCues.length || isPlayingTimeline}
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
          currentTime={timelineCurrentTime}
          isPlaying={isPlayingTimeline}
          onMoveCues={handleMoveTimelineCues}
          onSyncTimelineToSubtitles={handleSyncTimelineToSubtitles}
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
