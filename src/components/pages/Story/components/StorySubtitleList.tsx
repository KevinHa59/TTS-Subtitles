import {
  memo,
  useEffect,
  useRef,
  useState,
  type MouseEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import {
  Alert,
  Button,
  Box,
  Checkbox,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  IconButton,
  LinearProgress,
  Menu,
  MenuItem,
  Paper,
  Snackbar,
  TextField,
  Tooltip,
  Typography,
} from "@mui/material";
import {
  AlignLeft,
  FileDown,
  ListChecks,
  ListMusic,
  Merge,
  Play,
  Settings2,
  Square,
  Trash2,
  UsersRound,
  X,
} from "lucide-react";
import { useStoryEditorContext } from "./StoryEditorContext";
import {
  BADGE_COLORS,
  getCharacterColorHex,
  getCharacterVoice,
} from "../storyCharacterUtils";
import CharacterSettingsModal from "../CharacterSettingsModal";
import StorySrtExportModal from "../StorySrtExportModal";
import type {
  Story,
  StoryCharacter,
  StoryParagraph,
} from "../../../../types/story";

type RawInputResult =
  | {
      valid: true;
      paragraphs: StoryParagraph[];
      newCharacterNames: string[];
    }
  | { valid: false; error: string };

interface ParsedRawInputLine {
  characterName: string;
  text: string;
  pauseBefore?: number;
}

function serializeProject(project: Story | null) {
  if (!project) return "";
  return project.paragraphs
    .map((paragraph) => {
      const character = project.characters.find(
        (item) => item.id === paragraph.characterId,
      );
      const characterName = character?.name || "";
      const text = paragraph.text.replace(/\r?\n/g, " ");
      return `${characterName}|${text}|${paragraph.pauseBefore ?? ""}`;
    })
    .join("\n");
}

function parseRawInput(rawText: string, project: Story): RawInputResult {
  const lines = rawText.split(/\r?\n/);
  const parsedLines: ParsedRawInputLine[] = [];
  const newCharacterNames = new Map<string, string>();

  for (const [lineIndex, line] of lines.entries()) {
    if (!line.trim()) continue;
    const firstSeparator = line.indexOf("|");
    const lastSeparator = line.lastIndexOf("|");
    if (firstSeparator <= 0) {
      return {
        valid: false,
        error: `Dòng ${lineIndex + 1}: dùng định dạng Tên nhân vật|nội dung|độ lệch thời gian chờ.`,
      };
    }

    const characterName = line.slice(0, firstSeparator).trim();
    const text =
      lastSeparator === firstSeparator
        ? line.slice(firstSeparator + 1).trim()
        : line.slice(firstSeparator + 1, lastSeparator).trim();
    const pauseText =
      lastSeparator === firstSeparator
        ? ""
        : line.slice(lastSeparator + 1).trim();
    let pauseBefore: number | undefined;
    if (pauseText) {
      const parsedPause = Number(pauseText);
      if (!Number.isFinite(parsedPause)) {
        return {
          valid: false,
          error: `Dòng ${lineIndex + 1}: độ lệch thời gian chờ phải là số hữu hạn.`,
        };
      }
      pauseBefore = parsedPause;
    }

    const characterExists = project.characters.some(
      (item) =>
        item.name.trim().toLowerCase() === characterName.toLowerCase(),
    );
    if (!characterExists) {
      const normalizedName = characterName.toLowerCase();
      if (!newCharacterNames.has(normalizedName)) {
        newCharacterNames.set(normalizedName, characterName);
      }
    }
    parsedLines.push({ characterName, text, pauseBefore });
  }

  if (newCharacterNames.size > 0) {
    return {
      valid: true,
      paragraphs: [],
      newCharacterNames: [...newCharacterNames.values()],
    };
  }

  const parsedParagraphs: StoryParagraph[] = [];
  for (const [index, line] of parsedLines.entries()) {
    const character = project.characters.find(
      (item) =>
        item.name.trim().toLowerCase() === line.characterName.toLowerCase(),
    );
    if (!character) {
      return {
        valid: false,
        error: `Không tìm thấy nhân vật "${line.characterName}" trong dự án.`,
      };
    }
    const existing = project.paragraphs[index];
    const contentChanged =
      !existing ||
      existing.text !== line.text ||
      existing.characterId !== character.id;
    parsedParagraphs.push({
      ...existing,
      id: existing?.id || `p_${Date.now()}_${index + 1}`,
      index: index + 1,
      characterId: character.id,
      text: line.text,
      pauseBefore: line.pauseBefore,
      status: contentChanged ? "pending" : existing.status,
      audioUrl: contentChanged ? undefined : existing.audioUrl,
      duration: contentChanged ? undefined : existing?.duration,
    });
  }

  return {
    valid: true,
    paragraphs: parsedParagraphs,
    newCharacterNames: [],
  };
}

interface SubtitleRowProps {
  paragraph: StoryParagraph;
  rowNumber: number;
}

interface StorySubtitleListProps {
  canBuildTimeline: boolean;
  onBuildTimeline: () => void;
  scrollToParagraphRequest: {
    paragraphId: string;
    requestId: number;
  } | null;
}

function SubtitleRow({ paragraph, rowNumber }: SubtitleRowProps) {
  const {
    activeProject,
    voices,
    playingParagraphId,
    toggleParagraphPlayback,
    updateParagraphText,
    updateParagraphPause,
    updateParagraphCharacter,
    mergeParagraphWithPrevious,
    deleteParagraph,
  } = useStoryEditorContext();
  const [menuAnchor, setMenuAnchor] = useState<HTMLElement | null>(null);
  const [textDraft, setTextDraft] = useState(paragraph.text);
  const [pauseDraft, setPauseDraft] = useState(
    paragraph.pauseBefore?.toString() ?? "",
  );
  const character = activeProject?.characters.find(
    (item) => item.id === paragraph.characterId,
  );
  const voice = character ? getCharacterVoice(voices, character) : undefined;
  const color = getCharacterColorHex(character?.color);
  const characterName = character?.name || "Chưa gán nhân vật";
  const voiceName =
    voice?.name ||
    character?.voiceId.replace(/^local:/, "") ||
    "Chưa có giọng đọc";

  const openMenu = (event: MouseEvent<HTMLButtonElement>) => {
    setMenuAnchor(event.currentTarget);
  };

  useEffect(() => {
    setTextDraft(paragraph.text);
  }, [paragraph.id, paragraph.text]);

  useEffect(() => {
    setPauseDraft(paragraph.pauseBefore?.toString() ?? "");
  }, [paragraph.id, paragraph.pauseBefore]);

  const commitText = () => {
    if (textDraft !== paragraph.text) {
      updateParagraphText(paragraph.index, textDraft);
    }
  };

  const commitPause = () => {
    const trimmed = pauseDraft.trim();
    if (!trimmed) {
      if (paragraph.pauseBefore !== undefined) {
        updateParagraphPause(paragraph.index, undefined);
      }
      return;
    }

    const parsedPause = Number(trimmed);
    if (!Number.isFinite(parsedPause)) {
      setPauseDraft(paragraph.pauseBefore?.toString() ?? "");
      return;
    }

    setPauseDraft(parsedPause.toString());
    if (parsedPause !== paragraph.pauseBefore) {
      updateParagraphPause(paragraph.index, parsedPause);
    }
  };

  return (
    <Box
      sx={{
        display: "grid",
        gridTemplateColumns:
          "28px 32px 68px minmax(0, 1fr) 28px 28px 28px",
        alignItems: "start",
        gap: 0.5,
      }}
    >
      <Typography
        variant="caption"
        color="text.secondary"
        sx={{ pt: 0.75, textAlign: "center" }}
      >
        {paragraph.index || rowNumber}
      </Typography>
      <Tooltip title={`${characterName} (${voiceName})`} placement="top">
        <IconButton
          size="small"
          aria-label={`Chọn nhân vật cho câu ${rowNumber}`}
          onClick={openMenu}
          sx={{
            width: 28,
            height: 28,
            mt: 0.25,
            p: 0.5,
            color,
            border: `1px solid ${color}`,
            bgcolor: `${color}80`,
            "&:hover": { bgcolor: `${color}99` },
          }}
        >
          <UsersRound size={16} />
        </IconButton>
      </Tooltip>
      <Menu
        anchorEl={menuAnchor}
        open={Boolean(menuAnchor)}
        onClose={() => setMenuAnchor(null)}
        anchorOrigin={{ vertical: "bottom", horizontal: "left" }}
        transformOrigin={{ vertical: "top", horizontal: "left" }}
      >
        {activeProject?.characters.length ? (
          activeProject.characters.map((option) => {
            const optionVoice = getCharacterVoice(voices, option);
            return (
              <MenuItem
                key={option.id}
                selected={option.id === paragraph.characterId}
                onClick={() => {
                  updateParagraphCharacter(paragraph.index, option.id);
                  setMenuAnchor(null);
                }}
              >
                {option.name} (
                {optionVoice?.name ||
                  option.voiceId.replace(/^local:/, "") ||
                  "Chưa có giọng đọc"}
                )
              </MenuItem>
            );
          })
        ) : (
          <MenuItem disabled>Chưa có nhân vật trong dự án</MenuItem>
        )}
      </Menu>
      <TextField
        value={pauseDraft}
        onChange={(event) => setPauseDraft(event.target.value)}
        onBlur={commitPause}
        type="number"
        size="small"
        placeholder="± s"
        title="Độ lệch thời gian chờ so với mặc định (giây)"
        aria-label={`Độ lệch thời gian chờ trước câu ${rowNumber} (giây)`}
        slotProps={{ htmlInput: { step: "any" } }}
        sx={{
          width: 68,
          "& .MuiInputBase-input": {
            px: 0.5,
            py: 0.5,
            fontSize: "0.75rem",
            textAlign: "center",
          },
        }}
      />
      <TextField
        value={textDraft}
        onChange={(event) => setTextDraft(event.target.value)}
        onBlur={commitText}
        multiline
        minRows={1}
        fullWidth
        size="small"
        placeholder="Nội dung câu..."
        aria-label={`Nội dung câu ${rowNumber}`}
        sx={{
          "& .MuiInputBase-root": { p: 0, alignItems: "flex-start" },
          "& .MuiInputBase-input": {
            px: 1,
            py: 0.5,
            fontSize: "0.75rem",
            lineHeight: 1.35,
          },
        }}
      />
      <Tooltip
        title={
          playingParagraphId === paragraph.id
            ? "Dừng phát câu"
            : "Nghe audio câu"
        }
      >
        <span>
          <IconButton
            size="small"
            aria-label={
              playingParagraphId === paragraph.id
                ? `Dừng phát audio câu ${rowNumber}`
                : `Nghe audio câu ${rowNumber}`
            }
            aria-pressed={playingParagraphId === paragraph.id}
            disabled={!paragraph.audioUrl}
            onClick={() => toggleParagraphPlayback(paragraph)}
            sx={{ width: 28, height: 28 }}
          >
            {playingParagraphId === paragraph.id ? (
              <Square size={14} />
            ) : (
              <Play size={16} />
            )}
          </IconButton>
        </span>
      </Tooltip>
      <Tooltip title="Gộp câu này với câu phía trên">
        <span>
          <IconButton
            size="small"
            aria-label={`Gộp câu ${rowNumber} với câu phía trên`}
            disabled={rowNumber === 1}
            onClick={() => mergeParagraphWithPrevious(paragraph.id)}
            sx={{ width: 28, height: 28 }}
          >
            <Merge size={16} />
          </IconButton>
        </span>
      </Tooltip>
      <Tooltip title="Xóa câu">
        <IconButton
          size="small"
          aria-label={`Xóa câu ${rowNumber}`}
          onClick={() => deleteParagraph(paragraph.id)}
          sx={{ width: 28, height: 28 }}
        >
          <X size={16} />
        </IconButton>
      </Tooltip>
    </Box>
  );
}

function StorySubtitleList({
  canBuildTimeline,
  onBuildTimeline,
  scrollToParagraphRequest,
}: StorySubtitleListProps) {
  const {
    activeProject,
    canMergeSelectedParagraphs,
    cleanAudio,
    clearAllAudio,
    deleteParagraphs,
    error,
    isSavingProject,
    isStoppingAudioGeneration,
    mergeSelectedParagraphs,
    projectListOpen,
    saveProject,
    setActiveProject,
    setCleanAudio,
    startAudioGeneration,
    stopAudioGeneration,
    voices,
    voiceError,
    replaceProjectParagraphs,
  } = useStoryEditorContext();
  const [view, setView] = useState<"list" | "raw">("list");
  const [rawDraft, setRawDraft] = useState("");
  const [rawError, setRawError] = useState<string | null>(null);
  const [newRawCharacterNames, setNewRawCharacterNames] = useState<string[]>(
    [],
  );
  const [newRawCharacterDialogOpen, setNewRawCharacterDialogOpen] =
    useState(false);
  const [characterSettingsOpen, setCharacterSettingsOpen] = useState(false);
  const [srtExportOpen, setSrtExportOpen] = useState(false);
  const [toast, setToast] = useState<{
    message: string;
    type: "success" | "error" | "info";
  } | null>(null);
  const [selectedParagraphIds, setSelectedParagraphIds] = useState<Set<string>>(
    new Set(),
  );
  const listRef = useRef<HTMLDivElement | null>(null);
  const selectionBoxRef = useRef<HTMLDivElement | null>(null);
  const selectionAnchorRef = useRef<string | null>(null);
  const previousUserSelectRef = useRef<string | null>(null);
  const dragSelectionIdsRef = useRef<string[]>([]);
  const dragStartRef = useRef<{
    pointerId: number;
    x: number;
    y: number;
    anchorId: string | null;
    isDragging: boolean;
  } | null>(null);
  const suppressClickRef = useRef(false);

  useEffect(() => {
    setRawDraft(serializeProject(activeProject));
    setRawError(null);
  }, [
    activeProject?.id,
    activeProject?.paragraphs,
    activeProject?.characters,
  ]);

  useEffect(() => {
    if (!scrollToParagraphRequest) return;
    if (view !== "list") {
      setView("list");
      return;
    }

    const list = listRef.current;
    if (!list) return;
    const row = Array.from(
      list.querySelectorAll<HTMLElement>("[data-subtitle-paragraph-id]"),
    ).find(
      (item) =>
        item.dataset.subtitleParagraphId ===
        scrollToParagraphRequest.paragraphId,
    );
    if (!row) return;

    const listTop = list.getBoundingClientRect().top;
    const rowTop = row.getBoundingClientRect().top;
    list.scrollTop += rowTop - listTop;
  }, [scrollToParagraphRequest, view, activeProject?.paragraphs]);

  useEffect(() => {
    if (error) setToast({ message: error, type: "error" });
  }, [error]);

  useEffect(() => {
    const availableIds = new Set(
      activeProject?.paragraphs.map((paragraph) => paragraph.id) ?? [],
    );
    setSelectedParagraphIds((current) => {
      const next = new Set(
        [...current].filter((paragraphId) => availableIds.has(paragraphId)),
      );
      return next.size === current.size ? current : next;
    });
    if (
      selectionAnchorRef.current &&
      !availableIds.has(selectionAnchorRef.current)
    ) {
      selectionAnchorRef.current = null;
    }
  }, [activeProject?.id, activeProject?.paragraphs]);

  useEffect(() => {
    const handlePointerMove = (event: PointerEvent) => {
      const drag = dragStartRef.current;
      const list = listRef.current;
      if (!drag || !list || drag.pointerId !== event.pointerId) return;

      const deltaX = event.clientX - drag.x;
      const deltaY = event.clientY - drag.y;
      if (!drag.isDragging && Math.hypot(deltaX, deltaY) < 4) return;

      if (!drag.isDragging) {
        drag.isDragging = true;
        suppressClickRef.current = true;
        previousUserSelectRef.current = document.body.style.userSelect;
        document.body.style.userSelect = "none";
      }
      const left = Math.min(drag.x, event.clientX);
      const top = Math.min(drag.y, event.clientY);
      const right = Math.max(drag.x, event.clientX);
      const bottom = Math.max(drag.y, event.clientY);
      const listRect = list.getBoundingClientRect();
      const selectionBox = selectionBoxRef.current;
      if (selectionBox) {
        selectionBox.style.display = "block";
        selectionBox.style.left = `${left - listRect.left + list.scrollLeft}px`;
        selectionBox.style.top = `${top - listRect.top + list.scrollTop}px`;
        selectionBox.style.width = `${right - left}px`;
        selectionBox.style.height = `${bottom - top}px`;
      }

      const selectedIds: string[] = [];
      list
        .querySelectorAll<HTMLElement>("[data-subtitle-paragraph-id]")
        .forEach((row) => {
          const rowRect = row.getBoundingClientRect();
          if (
            rowRect.left < right &&
            rowRect.right > left &&
            rowRect.top < bottom &&
            rowRect.bottom > top
          ) {
            const paragraphId = row.dataset.subtitleParagraphId;
            if (paragraphId) selectedIds.push(paragraphId);
          }
        });
      dragSelectionIdsRef.current = selectedIds;
      selectionAnchorRef.current =
        drag.anchorId || selectedIds[0] || selectionAnchorRef.current;
    };

    const handlePointerUp = (event: PointerEvent) => {
      const drag = dragStartRef.current;
      if (!drag || drag.pointerId !== event.pointerId) return;
      dragStartRef.current = null;
      if (drag.isDragging) {
        setSelectedParagraphIds(new Set(dragSelectionIdsRef.current));
      }
      dragSelectionIdsRef.current = [];
      if (selectionBoxRef.current) {
        selectionBoxRef.current.style.display = "none";
      }
      if (drag.isDragging && previousUserSelectRef.current !== null) {
        document.body.style.userSelect = previousUserSelectRef.current;
        previousUserSelectRef.current = null;
      }
    };

    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerup", handlePointerUp);
    window.addEventListener("pointercancel", handlePointerUp);
    return () => {
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", handlePointerUp);
      window.removeEventListener("pointercancel", handlePointerUp);
      if (previousUserSelectRef.current !== null) {
        document.body.style.userSelect = previousUserSelectRef.current;
        previousUserSelectRef.current = null;
      }
      if (selectionBoxRef.current) {
        selectionBoxRef.current.style.display = "none";
      }
    };
  }, []);

  const handlePointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || view !== "list") return;
    const target = event.target;
    if (!(target instanceof Element)) return;
    if (
      target.closest(
        "button, input, textarea, select, [role='button'], [contenteditable='true']",
      )
    ) {
      return;
    }

    suppressClickRef.current = false;
    dragSelectionIdsRef.current = [];
    if (selectionBoxRef.current) {
      selectionBoxRef.current.style.display = "none";
    }
    const row = target.closest<HTMLElement>("[data-subtitle-paragraph-id]");
    if (!row) {
      setSelectedParagraphIds(new Set());
      selectionAnchorRef.current = null;
    }
    dragStartRef.current = {
      pointerId: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      anchorId: row?.dataset.subtitleParagraphId ?? null,
      isDragging: false,
    };
  };

  const handleRowClick = (
    paragraphId: string,
    event: MouseEvent<HTMLDivElement>,
  ) => {
    if ((event.target as HTMLElement).closest("button")) return;
    if (suppressClickRef.current) {
      suppressClickRef.current = false;
      return;
    }

    const paragraphIds =
      activeProject?.paragraphs.map((paragraph) => paragraph.id) ?? [];
    if (event.shiftKey && selectionAnchorRef.current) {
      const anchorIndex = paragraphIds.indexOf(selectionAnchorRef.current);
      const targetIndex = paragraphIds.indexOf(paragraphId);
      if (anchorIndex >= 0 && targetIndex >= 0) {
        const rangeStart = Math.min(anchorIndex, targetIndex);
        const rangeEnd = Math.max(anchorIndex, targetIndex);
        setSelectedParagraphIds(
          new Set(paragraphIds.slice(rangeStart, rangeEnd + 1)),
        );
        return;
      }
    }

    selectionAnchorRef.current = paragraphId;
    setSelectedParagraphIds(new Set([paragraphId]));
  };

  const allParagraphIds =
    activeProject?.paragraphs.map((paragraph) => paragraph.id) ?? [];
  const allParagraphsSelected =
    allParagraphIds.length > 0 &&
    allParagraphIds.every((paragraphId) =>
      selectedParagraphIds.has(paragraphId),
    );
  const selectedCount = selectedParagraphIds.size;
  const canMergeSelection =
    selectedCount >= 2 &&
    canMergeSelectedParagraphs([...selectedParagraphIds]);
  const isGeneratingAudio = activeProject?.status === "running";
  const missingAudioCount =
    activeProject?.paragraphs.filter(
      (paragraph) => !paragraph.audioUrl,
    ).length ?? 0;
  const canShowAudioActions = Boolean(
    activeProject &&
      activeProject.paragraphs.length > 0 &&
      activeProject.status !== "running" &&
      missingAudioCount === 0,
  );
  const audioButtonLabel = isGeneratingAudio
    ? isStoppingAudioGeneration
      ? "Đang Dừng..."
      : `Đang Tạo (${activeProject?.progress?.percent ?? 0}%)`
    : selectedCount > 0
      ? `Tạo Audio (${selectedCount})`
      : "Tạo Audio";

  const toggleSelectAll = () => {
    if (allParagraphsSelected) {
      setSelectedParagraphIds(new Set());
      selectionAnchorRef.current = null;
      return;
    }

    setSelectedParagraphIds(new Set(allParagraphIds));
    selectionAnchorRef.current = allParagraphIds[0] ?? null;
  };

  const handleDeleteSelected = () => {
    if (selectedParagraphIds.size < 2) return;
    deleteParagraphs([...selectedParagraphIds]);
    setSelectedParagraphIds(new Set());
    selectionAnchorRef.current = null;
  };

  const handleMergeSelected = () => {
    if (!canMergeSelection) return;
    mergeSelectedParagraphs([...selectedParagraphIds]);
  };

  const handleAudioButtonClick = () => {
    if (isGeneratingAudio) {
      void stopAudioGeneration();
    } else {
      void startAudioGeneration(
        selectedParagraphIds.size > 0
          ? [...selectedParagraphIds]
          : undefined,
      );
    }
  };

  const handleClearAllAudio = () => {
    if (!activeProject) return;
    const confirmed = window.confirm(
      `Bạn có chắc muốn xóa toàn bộ audio của ${activeProject.paragraphs.length} câu và Master Audio? Thao tác này không thể hoàn tác.`,
    );
    if (confirmed) void clearAllAudio();
  };

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (view !== "list" || characterSettingsOpen || projectListOpen) return;
      const target = event.target;
      if (
        target instanceof Element &&
        target.closest(
          "button, input, textarea, select, [role='button'], [contenteditable='true']",
        )
      ) {
        return;
      }

      if (event.key === "Delete" && selectedParagraphIds.size >= 2) {
        event.preventDefault();
        handleDeleteSelected();
        return;
      }

      if (
        (event.ctrlKey || event.metaKey) &&
        event.key.toLowerCase() === "j" &&
        canMergeSelection
      ) {
        event.preventDefault();
        handleMergeSelected();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [
    view,
    characterSettingsOpen,
    projectListOpen,
    selectedParagraphIds,
    canMergeSelection,
    handleDeleteSelected,
    handleMergeSelected,
  ]);

  const commitRawInput = () => {
    if (!activeProject) return;
    const result = parseRawInput(rawDraft, activeProject);
    if (!result.valid) {
      setRawError(result.error);
      return;
    }
    if (result.newCharacterNames.length > 0) return;
    setRawError(null);
    replaceProjectParagraphs(result.paragraphs);
  };

  const handleReturnToSubtitleList = () => {
    if (!activeProject) return;
    const result = parseRawInput(rawDraft, activeProject);
    if (!result.valid) {
      setRawError(result.error);
      return;
    }
    if (result.newCharacterNames.length > 0) {
      setNewRawCharacterNames(result.newCharacterNames);
      setNewRawCharacterDialogOpen(true);
      setRawError(null);
      return;
    }

    setRawError(null);
    replaceProjectParagraphs(result.paragraphs);
    setView("list");
  };

  const handleConfirmNewRawCharacters = () => {
    if (!activeProject) return;

    const existingNames = new Set(
      activeProject.characters.map((character) =>
        character.name.trim().toLowerCase(),
      ),
    );
    const defaultVoice = voices[0];
    const addedCharacters: StoryCharacter[] = [];
    for (const name of newRawCharacterNames) {
      const normalizedName = name.trim().toLowerCase();
      if (existingNames.has(normalizedName)) continue;
      existingNames.add(normalizedName);
      const colorIndex =
        (activeProject.characters.length + addedCharacters.length) %
        BADGE_COLORS.length;
      addedCharacters.push({
        id: `char_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        name,
        voiceId:
          defaultVoice?.modelId ||
          "local:hoaimy-vietnamese-vi-medium-ljkjhi",
        speakerId: defaultVoice?.speakerId,
        speed: 1,
        color: BADGE_COLORS[colorIndex].value,
      });
    }

    const updatedProject = {
      ...activeProject,
      characters: [...activeProject.characters, ...addedCharacters],
    };
    const result = parseRawInput(rawDraft, updatedProject);
    if (!result.valid || result.newCharacterNames.length > 0) {
      setRawError(
        result.valid
          ? `Chưa thể thêm các nhân vật: ${result.newCharacterNames.join(", ")}.`
          : result.error,
      );
      return;
    }

    setActiveProject((current) =>
      current?.id === activeProject.id
        ? { ...current, characters: updatedProject.characters }
        : current,
    );
    replaceProjectParagraphs(result.paragraphs);
    setRawError(null);
    setNewRawCharacterDialogOpen(false);
    setNewRawCharacterNames([]);
    setView("list");
  };

  return (
    <>
      <Paper
        variant="outlined"
        sx={{
          flex: 1,
          height: "100%",
          minWidth: 0,
          minHeight: 0,
          display: "flex",
          flexDirection: "column",
          overflow: "hidden",
        }}
      >
      <Box
        sx={{
          px: 1.5,
          py: 0.75,
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          flexShrink: 0,
        }}
      >
        <Box sx={{ display: "flex", alignItems: "center", gap: 0.5 }}>
          <Tooltip
            title={
              allParagraphsSelected ? "Bỏ chọn tất cả câu" : "Chọn tất cả câu"
            }
          >
            <span>
              <IconButton
                size="small"
                aria-label={
                  allParagraphsSelected ? "Bỏ chọn tất cả câu" : "Chọn tất cả câu"
                }
                aria-pressed={allParagraphsSelected}
                disabled={!allParagraphIds.length}
                onClick={toggleSelectAll}
              >
                <ListChecks size={17} />
              </IconButton>
            </span>
          </Tooltip>
          <ListMusic size={18} />
          <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>
            {view === "list" ? "Danh sách phụ đề" : "Raw Input"}
          </Typography>
        </Box>
        <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
          <Typography variant="caption" color="text.secondary">
            {activeProject?.paragraphs.length ?? 0} câu
          </Typography>
          {view === "list" && selectedCount > 0 && (
            <Tooltip title="Bỏ chọn các câu">
              <IconButton
                size="small"
                aria-label={`Bỏ chọn ${selectedCount} câu`}
                onClick={() => {
                  setSelectedParagraphIds(new Set());
                  selectionAnchorRef.current = null;
                }}
              >
                <X size={16} />
              </IconButton>
            </Tooltip>
          )}
          {view === "list" && selectedCount >= 2 && (
            <Box
              sx={{
                display: "flex",
                border: 1,
                borderColor: "divider",
                borderRadius: 1,
                overflow: "hidden",
              }}
            >
              <Tooltip title={`Xóa ${selectedCount} câu (Delete)`}>
                <IconButton
                  size="small"
                  aria-label={`Xóa ${selectedCount} câu đã chọn`}
                  onClick={handleDeleteSelected}
                >
                  <X size={16} />
                </IconButton>
              </Tooltip>
              <Tooltip
                title="Gộp các nhóm liền kề cùng nhân vật, không chờ (Ctrl+J)"
              >
                <span>
                  <IconButton
                    size="small"
                    aria-label="Gộp các câu đã chọn (Ctrl+J)"
                    disabled={!canMergeSelection}
                    onClick={handleMergeSelected}
                  >
                    <Merge size={16} />
                  </IconButton>
                </span>
              </Tooltip>
            </Box>
          )}
          <Tooltip title="Thiết lập nhân vật và giọng đọc">
            <span>
              <IconButton
                size="small"
                aria-label="Thiết lập nhân vật và giọng đọc"
                disabled={!activeProject}
                onClick={() => setCharacterSettingsOpen(true)}
              >
                <Settings2 size={16} />
              </IconButton>
            </span>
          </Tooltip>
          <Box
            sx={{
              display: "flex",
              border: 1,
              borderColor: "divider",
              borderRadius: 1,
              overflow: "hidden",
            }}
          >
            <Tooltip title="Danh sách phụ đề">
              <IconButton
                size="small"
                aria-label="Xem danh sách phụ đề"
                aria-pressed={view === "list"}
                onClick={handleReturnToSubtitleList}
                sx={{
                  borderRadius: 0,
                  bgcolor: view === "list" ? "action.selected" : "transparent",
                }}
              >
                <ListMusic size={16} />
              </IconButton>
            </Tooltip>
            <Tooltip title="Raw Input">
              <IconButton
                size="small"
                aria-label="Xem Raw Input"
                aria-pressed={view === "raw"}
                onClick={() => {
                  setRawDraft(serializeProject(activeProject));
                  setRawError(null);
                  setView("raw");
                }}
                sx={{
                  borderRadius: 0,
                  bgcolor: view === "raw" ? "action.selected" : "transparent",
                }}
              >
                <AlignLeft size={16} />
              </IconButton>
            </Tooltip>
          </Box>
        </Box>
      </Box>
      <Box
        sx={{
          flex: 1,
          minHeight: 0,
          overflowY: "auto",
          position: "relative",
          px: 1,
          pb: 1,
          display: "flex",
          flexDirection: "column",
          gap: 0.5,
        }}
        ref={listRef}
        onPointerDown={handlePointerDown}
      >
        {view === "list" && (
          <Box
            ref={selectionBoxRef}
            sx={{
              position: "absolute",
              border: 1,
              borderColor: "primary.main",
              bgcolor: "primary.main",
              opacity: 0.16,
              pointerEvents: "none",
              zIndex: 2,
              display: "none",
            }}
          />
        )}
        {error && <Alert severity="error">{error}</Alert>}
        {voiceError && <Alert severity="warning">{voiceError}</Alert>}
        {rawError && <Alert severity="error">{rawError}</Alert>}
        {!activeProject ? (
          <Typography color="text.secondary" sx={{ py: 2 }}>
            Mở dự án để xem danh sách câu.
          </Typography>
        ) : view === "raw" ? (
          <>
            <Typography variant="caption" color="text.secondary">
              Mỗi dòng: Tên nhân vật|nội dung|độ lệch thời gian chờ so với mặc định (giây)
            </Typography>
            <TextField
              value={rawDraft}
              onChange={(event) => setRawDraft(event.target.value)}
              onBlur={commitRawInput}
              multiline
              minRows={1}
              fullWidth
              placeholder={
                "Tên nhân vật|Nội dung|Độ lệch chờ\nNgười kể chuyện|Xin chào|0.5"
              }
              aria-label="Raw Input phụ đề"
              sx={{
                flex: 1,
                minHeight: 0,
                "& .MuiInputBase-root": {
                  height: "100%",
                  alignItems: "flex-start",
                },
                "& .MuiInputBase-input": {
                  height: "100% !important",
                  overflowY: "auto !important",
                  boxSizing: "border-box",
                  fontSize: "0.75rem",
                  lineHeight: 1.4,
                },
              }}
            />
          </>
        ) : (
          activeProject.paragraphs.map((paragraph, index) => (
            <Box
              key={paragraph.id}
              data-subtitle-paragraph-id={paragraph.id}
              onClick={(event) => handleRowClick(paragraph.id, event)}
              sx={{
                border: 1,
                borderColor: selectedParagraphIds.has(paragraph.id)
                  ? "primary.main"
                  : "transparent",
                borderRadius: 0.5,
                bgcolor: selectedParagraphIds.has(paragraph.id)
                  ? "action.selected"
                  : "transparent",
              }}
            >
              <SubtitleRow paragraph={paragraph} rowNumber={index + 1} />
            </Box>
          ))
        )}
      </Box>
      <Box
        component="footer"
        sx={{
          position: "relative",
          flexShrink: 0,
          minHeight: 48,
          px: 1.5,
          py: 0.5,
          display: "flex",
          alignItems: "center",
          gap: 1,
          borderTop: 1,
          borderColor: "divider",
          overflow: "hidden",
        }}
      >
        <Tooltip title="Dùng F5-TTS để làm sạch audio sau khi tạo">
          <FormControlLabel
            label="Clean"
            control={
              <Checkbox
                size="small"
                checked={cleanAudio}
                disabled={isGeneratingAudio || isSavingProject}
                onChange={(event) => setCleanAudio(event.target.checked)}
              />
            }
            sx={{ ml: 0, mr: 0.5, "& .MuiFormControlLabel-label": { fontSize: "0.8rem" } }}
          />
        </Tooltip>
        <Button
          size="small"
          variant="contained"
          disabled={
            !activeProject ||
            activeProject.paragraphs.length === 0 ||
            isSavingProject ||
            (isGeneratingAudio
              ? isStoppingAudioGeneration
              : selectedCount === 0 &&
                missingAudioCount === 0 &&
                activeProject?.status === "completed")
          }
          onClick={handleAudioButtonClick}
          title={
            selectedCount > 0
              ? `Tạo lại audio cho ${selectedCount} câu được chọn`
              : undefined
          }
        >
          {audioButtonLabel}
        </Button>
        <Button
          size="small"
          variant="outlined"
          disabled={!canBuildTimeline}
          onClick={onBuildTimeline}
          sx={{ textTransform: "none", whiteSpace: "nowrap" }}
        >
          Build Timeline
        </Button>
        <Box sx={{ flex: 1 }} />
        {canShowAudioActions && (
          <Box sx={{ display: "flex", alignItems: "center", gap: 0.5 }}>
            <Tooltip title="Xóa toàn bộ audio của các câu và Master Audio">
              <IconButton
                size="small"
                aria-label="Xóa toàn bộ audio"
                onClick={handleClearAllAudio}
              >
                <Trash2 size={17} />
              </IconButton>
            </Tooltip>
            <Tooltip title="Tải phụ đề SRT">
              <IconButton
                size="small"
                aria-label="Tải phụ đề SRT"
                onClick={() => setSrtExportOpen(true)}
              >
                <FileDown size={17} />
              </IconButton>
            </Tooltip>
          </Box>
        )}
        {isGeneratingAudio && (
          <LinearProgress
            variant="determinate"
            value={activeProject.progress?.percent ?? 0}
            sx={{
              position: "absolute",
              left: 0,
              right: 0,
              bottom: 0,
              height: 3,
              pointerEvents: "none",
            }}
          />
        )}
      </Box>
      </Paper>
      <Dialog
        open={newRawCharacterDialogOpen}
        onClose={() => {
          setNewRawCharacterDialogOpen(false);
          setNewRawCharacterNames([]);
        }}
        fullWidth
        maxWidth="xs"
      >
        <DialogTitle>Thêm nhân vật mới?</DialogTitle>
        <DialogContent>
          <Typography>
            Script có các nhân vật chưa nằm trong thiết lập. Bạn có muốn thêm
            các nhân vật này với giọng mặc định và chuyển sang Danh sách phụ đề
            không?
          </Typography>
          <Box
            component="ul"
            sx={{ mb: 0, pl: 3, maxHeight: 240, overflowY: "auto" }}
          >
            {newRawCharacterNames.map((name) => (
              <li key={name}>
                <Typography component="span">{name}</Typography>
              </li>
            ))}
          </Box>
        </DialogContent>
        <DialogActions>
          <Button
            onClick={() => {
              setNewRawCharacterDialogOpen(false);
              setNewRawCharacterNames([]);
            }}
          >
            Ở lại Raw Input
          </Button>
          <Button
            variant="contained"
            onClick={handleConfirmNewRawCharacters}
          >
            Thêm và chuyển
          </Button>
        </DialogActions>
      </Dialog>
      <CharacterSettingsModal
        isOpen={characterSettingsOpen}
        activeStory={activeProject}
        setActiveStory={setActiveProject}
        voices={voices}
        onClose={() => setCharacterSettingsOpen(false)}
        onSave={saveProject}
        onNotify={(message, type = "info") =>
          setToast({ message, type })
        }
      />
      <StorySrtExportModal
        activeStory={activeProject}
        isOpen={srtExportOpen}
        onClose={() => setSrtExportOpen(false)}
        onNotify={(message, type = "info") =>
          setToast({ message, type })
        }
      />
      <Snackbar
        open={Boolean(toast)}
        autoHideDuration={4000}
        onClose={() => setToast(null)}
        anchorOrigin={{ vertical: "bottom", horizontal: "left" }}
      >
        <Alert
          onClose={() => setToast(null)}
          severity={toast?.type ?? "info"}
          variant="filled"
        >
          {toast?.message}
        </Alert>
      </Snackbar>
    </>
  );
}

export default memo(StorySubtitleList);
