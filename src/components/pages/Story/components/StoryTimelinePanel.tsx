import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Box,
  Button,
  Divider,
  IconButton,
  Menu,
  Paper,
  Slider,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  Typography,
} from "@mui/material";
import { RefreshCw, ZoomIn, ZoomOut } from "lucide-react";
import type { PointerEvent as ReactPointerEvent } from "react";
import type { StoryTimelineCue } from "../storyTimelineUtils";
import type { StoryCharacter } from "../../../../types/story";
import { getCharacterColorHex } from "../storyCharacterUtils";

const DEFAULT_PIXELS_PER_SECOND = 12;
const MIN_PIXELS_PER_SECOND = 0.05;
const MAX_PIXELS_PER_SECOND = 48;
const ZOOM_STEP = 2;

type CueSelectionMode = "left" | "x" | "right";

interface StoryTimelinePanelProps {
  cues: StoryTimelineCue[];
  characters: StoryCharacter[];
  currentTime: number;
  isPlaying: boolean;
  onMoveCues: (
    updates: { cueId: string; startTime: number }[],
    commit?: boolean,
  ) => void;
  onSyncTimelineToSubtitles: () => void;
  onSeek: (time: number) => void;
}

function formatTime(seconds: number) {
  const safeSeconds = Math.max(0, seconds);
  const minutes = Math.floor(safeSeconds / 60);
  const remainingSeconds = Math.floor(safeSeconds % 60);
  const hundredths = Math.floor((safeSeconds % 1) * 100);
  return `${String(minutes).padStart(2, "0")}:${String(remainingSeconds).padStart(2, "0")}.${String(hundredths).padStart(2, "0")}`;
}

export default function StoryTimelinePanel({
  cues,
  characters,
  currentTime,
  isPlaying,
  onMoveCues,
  onSyncTimelineToSubtitles,
  onSeek,
}: StoryTimelinePanelProps) {
  const characterColors = useMemo(
    () => new Map(characters.map((character) => [character.id, character.color])),
    [characters],
  );
  const [pixelsPerSecond, setPixelsPerSecond] = useState(
    DEFAULT_PIXELS_PER_SECOND,
  );
  const pixelsPerSecondRef = useRef(DEFAULT_PIXELS_PER_SECOND);
  const currentTimeRef = useRef(currentTime);
  const scrollViewportRef = useRef<HTMLDivElement | null>(null);
  const timelinePanelRef = useRef<HTMLDivElement | null>(null);
  const marqueeBoxRef = useRef<HTMLDivElement | null>(null);
  const scrubPointerIdRef = useRef<number | null>(null);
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
  const [selectedCueIds, setSelectedCueIds] = useState<Set<string>>(
    () => new Set(),
  );
  const [selectMode, setSelectMode] = useState<CueSelectionMode>("x");
  const [selectMenuAnchor, setSelectMenuAnchor] =
    useState<HTMLElement | null>(null);
  const currentCue = cues.find(
    (cue) => currentTime >= cue.startTime && currentTime < cue.endTime,
  );
  const contentEnd = cues.reduce(
    (latest, cue) => Math.max(latest, cue.endTime),
    0,
  );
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
    if (!viewport || !cues.length) return;
    const fitZoom = viewport.clientWidth / Math.max(1, timelineEnd);
    updateZoom(fitZoom, false);
  }, [cues.length, timelineEnd, updateZoom]);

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
        !cues.length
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
  }, [cues.length, fitTimeline]);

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
    seekFromPointer(event);
  };

  const handleScrubPointerUp = (
    event: ReactPointerEvent<HTMLDivElement>,
  ) => {
    if (scrubPointerIdRef.current === event.pointerId) {
      scrubPointerIdRef.current = null;
    }
  };

  const clearSelectionOutsideCue = (
    event: ReactPointerEvent<HTMLDivElement>,
  ) => {
    if (event.button !== 0) return;
    const target = event.target;
    if (
      !(target instanceof Element) ||
      (!target.closest("[data-timeline-cue]") &&
        !target.closest("[data-audio-cue-track]"))
    ) {
      setSelectedCueIds(new Set());
    }
  };

  const selectCue = (cue: StoryTimelineCue) => {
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
  };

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

  const handlePointerDown = (
    event: ReactPointerEvent<HTMLDivElement>,
    cue: StoryTimelineCue,
  ) => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    const cueIds = selectCue(cue);
    const selectedCues = cues.filter((item) => cueIds.includes(item.id));
    setSelectedCueIds(new Set(cueIds));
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
  };

  const getDragUpdates = (
    event: ReactPointerEvent<HTMLDivElement>,
    drag: NonNullable<typeof dragRef.current>,
  ) => {
    const requestedDelta = (event.clientX - drag.startX) / pixelsPerSecond;
    const deltaTime = Math.max(-drag.minStartTime, requestedDelta);
    return drag.cueStarts.map(({ cueId, startTime }) => ({
      cueId,
      startTime: startTime + deltaTime,
    }));
  };

  const handlePointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const updates = getDragUpdates(event, drag);
    if (updates.every((update, index) => update.startTime === drag.cueStarts[index].startTime)) {
      return;
    }
    drag.hasMoved = true;
    onMoveCues(updates);
  };

  const handlePointerUp = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const updates = getDragUpdates(event, drag);
    const hasMoved =
      drag.hasMoved ||
      updates.some(
        (update, index) =>
          update.startTime !== drag.cueStarts[index].startTime,
      );
    if (hasMoved) onMoveCues(updates, true);
    dragRef.current = null;
  };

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
          <Button
            size="small"
            variant="text"
            disabled={!cues.length}
            title="Fit toàn bộ timeline (Shift+Z)"
            onClick={fitTimeline}
            sx={{ minWidth: 0, textTransform: "none" }}
          >
            Fit
          </Button>
          <Button
            size="small"
            variant="text"
            disabled={!cues.length}
            title="Focus vào playhead"
            onClick={focusPlayhead}
            sx={{ minWidth: 0, textTransform: "none" }}
          >
            Focus
          </Button>
          <IconButton
            size="small"
            aria-label="Thu nhỏ timeline"
            disabled={pixelsPerSecond <= MIN_PIXELS_PER_SECOND}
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
            disabled={!cues.length}
            sx={{ width: 84, mx: 0.75 }}
          />
          <IconButton
            size="small"
            aria-label="Phóng to timeline"
            disabled={pixelsPerSecond >= MAX_PIXELS_PER_SECOND}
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
      {cues.length === 0 ? (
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
          }}
          onPointerDownCapture={clearSelectionOutsideCue}
        >
          <Box
            sx={{
              display: "grid",
              gridTemplateRows: "26px 52px 38px",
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
            <Box sx={{ display: "flex", alignItems: "center", px: 1 }}>
              <Typography variant="caption" color="text.secondary">
                Music track
              </Typography>
            </Box>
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
                {cues.map((cue) => {
                  const duration = cue.endTime - cue.startTime;
                  const widthPx = duration * pixelsPerSecond;
                  const showCueText = widthPx >= 40;
                  const isSelected = selectedCueIds.has(cue.id);
                  const characterColor = getCharacterColorHex(
                    characterColors.get(cue.characterId),
                  );
                  return (
                    <Box
                      key={cue.id}
                      data-timeline-cue=""
                      onPointerDown={(event) =>
                        handlePointerDown(event, cue)
                      }
                      onPointerMove={handlePointerMove}
                      onPointerUp={handlePointerUp}
                      onPointerCancel={handlePointerUp}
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
                })}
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
              <Box
                sx={{
                  height: 38,
                  bgcolor: "action.hover",
                  borderRadius: 0.5,
                }}
              />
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
    </Paper>
  );
}
