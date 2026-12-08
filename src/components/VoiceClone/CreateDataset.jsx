import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  Alert,
  Box,
  Button,
  Checkbox,
  ClickAwayListener,
  Chip,
  CircularProgress,
  Divider,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControl,
  FormControlLabel,
  IconButton,
  InputLabel,
  LinearProgress,
  List,
  ListItemButton,
  ListItemText,
  MenuItem,
  Paper,
  Popper,
  Select,
  Slider,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import {
  CheckCircle2Icon,
  ChevronDownIcon,
  DownloadIcon,
  FolderOpenIcon,
  ListPlusIcon,
  PlayIcon,
  PlusIcon,
  RefreshCwIcon,
  Trash2Icon,
} from "lucide-react";
import theme from "@/src/theme";
import ButtonPopup from "../customs/ButtonPopup";

const panelSx = {
  //   border: "1px solid rgba(148, 163, 184, 0.16)",
  //   borderRadius: 2,
  //   bgcolor: "rgba(15, 23, 42, 0.72)",
  //   color: "#e2e8f0",
};
const EMPTY_VOICES = [];
const SEGMENT_STATUS_PRESENTATION = {
  waiting: {
    label: "Chờ",
    color: "#94a3b8",
    background: "rgba(148, 163, 184, 0.12)",
  },
  tts: {
    label: "TTS",
    color: "#93c5fd",
    background: "rgba(59, 130, 246, 0.16)",
  },
  openvoice: {
    label: "OpenVoice",
    color: "#c4b5fd",
    background: "rgba(139, 92, 246, 0.18)",
  },
  clean: {
    label: "Clean",
    color: "#fcd34d",
    background: "rgba(245, 158, 11, 0.16)",
  },
  completed: {
    label: "Xong",
    color: "#86efac",
    background: "rgba(34, 197, 94, 0.16)",
  },
  failed: {
    label: "Lỗi",
    color: "#fca5a5",
    background: "rgba(239, 68, 68, 0.16)",
  },
};
const BATCH_SIZE_MAX = 500;

/**
 * @param {{
 *   voices?: Array<{
 *     id: string, modelId: string, name: string, speakerId?: number,
 *     hasLocalFile?: boolean, recipeId?: string, datasetVoiceName?: string
 *   }>,
 *   selectedVoice?: {id?: string}
 * }} props
 */
export default function CreateDataset(props) {
  const { voices = EMPTY_VOICES, selectedVoice } = props;
  const [voiceId, setVoiceId] = useState(selectedVoice?.id || "");
  const [speed, setSpeed] = useState(1);
  const [clean, setClean] = useState(false);
  const [batchMode, setBatchMode] = useState(false);
  const [batchSize, setBatchSize] = useState(5);
  const [shutdownOnComplete, setShutdownOnComplete] = useState(false);
  const [pendingVoiceSettings, setPendingVoiceSettings] = useState(null);
  const [sourceText, setSourceText] = useState("");
  const [segments, setSegments] = useState([]);
  const [mergeWordRange, setMergeWordRange] = useState([1, 20]);
  const [toolsAnchorEl, setToolsAnchorEl] = useState(null);
  const [saveTextDialogOpen, setSaveTextDialogOpen] = useState(false);
  const [loadTextDialogOpen, setLoadTextDialogOpen] = useState(false);
  const [savedTextName, setSavedTextName] = useState("");
  const [savedDatasetTexts, setSavedDatasetTexts] = useState([]);
  const [datasetTextDialogError, setDatasetTextDialogError] = useState("");
  const [isLoadingSavedTexts, setIsLoadingSavedTexts] = useState(false);
  const [isSavingDatasetText, setIsSavingDatasetText] = useState(false);
  const [isAppendingDatasetText, setIsAppendingDatasetText] = useState(false);
  const [datasets, setDatasets] = useState([]);
  const [datasetError, setDatasetError] = useState("");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [isLoadingDatasets, setIsLoadingDatasets] = useState(true);
  const [isGenerating, setIsGenerating] = useState(false);
  const [jobId, setJobId] = useState("");
  const [job, setJob] = useState(null);
  const [loadedDatasetId, setLoadedDatasetId] = useState("");
  const [loadingDatasetId, setLoadingDatasetId] = useState("");
  const [deletingDatasetId, setDeletingDatasetId] = useState("");
  const [isRequestingStop, setIsRequestingStop] = useState(false);
  const [isCancellingShutdown, setIsCancellingShutdown] = useState(false);
  const [isDeletingIncompleteSegments, setIsDeletingIncompleteSegments] =
    useState(false);
  const generationRef = useRef({
    segmentIds: [],
    isExtension: false,
    clipNumberOffset: 0,
  });
  const sourceTextRef = useRef("");
  const generationRequestRef = useRef(false);
  const previewAudioRef = useRef(null);

  const availableVoices = useMemo(
    () => voices.filter((voice) => voice.hasLocalFile),
    [voices],
  );
  const selectedVoiceOption = voices.find((voice) => voice.id === voiceId);
  const newSegmentCount = segments.filter(
    (segment) => !segment.hasAudio,
  ).length;
  const incompleteSegmentCount = newSegmentCount;

  useEffect(() => {
    if (!availableVoices.some((voice) => voice.id === voiceId)) {
      setVoiceId(
        availableVoices.find((voice) => voice.id === selectedVoice?.id)?.id ||
          availableVoices[0]?.id ||
          "",
      );
    }
  }, [availableVoices, selectedVoice?.id, voiceId]);

  useEffect(() => {
    if (!pendingVoiceSettings || availableVoices.length === 0) return;
    const restoredVoice =
      availableVoices.find(
        (voice) => voice.id === pendingVoiceSettings.voiceId,
      ) ||
      availableVoices.find(
        (voice) =>
          voice.modelId === pendingVoiceSettings.model &&
          voice.speakerId === pendingVoiceSettings.speakerId,
      ) ||
      availableVoices.find(
        (voice) => voice.modelId === pendingVoiceSettings.model,
      ) ||
      availableVoices.find(
        (voice) => voice.name === pendingVoiceSettings.voiceName,
      );
    if (restoredVoice) setVoiceId(restoredVoice.id);
    setPendingVoiceSettings(null);
  }, [availableVoices, pendingVoiceSettings]);

  const refreshDatasets = useCallback(async () => {
    setIsLoadingDatasets(true);
    setDatasetError("");
    try {
      const response = await fetch("/api/dataset/list");
      const data = await response.json();
      if (!response.ok || !data.success) {
        throw new Error(data.error || "Không thể tải danh sách dataset.");
      }
      setDatasets(
        [...data.datasets].sort(
          (left, right) =>
            new Date(right.createdAt).getTime() -
            new Date(left.createdAt).getTime(),
        ),
      );
    } catch (loadError) {
      setDatasetError(loadError.message || "Không thể tải danh sách dataset.");
    } finally {
      setIsLoadingDatasets(false);
    }
  }, []);

  useEffect(() => {
    refreshDatasets();
  }, [refreshDatasets]);

  useEffect(
    () => () => {
      previewAudioRef.current?.pause();
    },
    [],
  );

  useEffect(() => {
    if (!jobId) return undefined;
    let disposed = false;
    let timer;

    const pollJob = async () => {
      try {
        const response = await fetch(
          `/api/dataset/tts/${encodeURIComponent(jobId)}`,
        );
        const data = await response.json();
        if (!response.ok || !data.success) {
          throw new Error(
            data.error || "Không thể kiểm tra tiến độ tạo dataset.",
          );
        }
        if (disposed) return;

        setError("");
        setJob(data.job);
        const generation = generationRef.current;
        const completedCount = Math.min(
          data.job.completedClips,
          generation.segmentIds.length,
        );
        const generationSegmentIndexes = new Map(
          generation.segmentIds.map((segmentId, index) => [segmentId, index]),
        );
        setSegments((current) =>
          current.map((segment) => {
            const generatedIndex = generationSegmentIndexes.get(segment.id);
            if (generatedIndex === undefined) return segment;

            const segmentStatus =
              data.job.segmentStatuses?.[generatedIndex] ??
              (generatedIndex < completedCount ? "completed" : "waiting");
            const updatedSegment = {
              ...segment,
              generationStatus: segmentStatus,
            };
            if (generatedIndex >= completedCount) return updatedSegment;

            if (data.job.status === "failed") {
              return {
                ...updatedSegment,
                hasAudio: false,
                hasUnsavedAudio: false,
                audioUrl: undefined,
              };
            }

            const clipNumber = generation.clipNumberOffset + generatedIndex + 1;
            const filename = `clip_${String(clipNumber).padStart(4, "0")}.wav`;
            return {
              ...updatedSegment,
              hasAudio: data.job.status === "completed",
              hasUnsavedAudio: data.job.status === "processing",
              audioUrl:
                data.job.status === "completed" && data.job.dataset
                  ? `/api/dataset/${encodeURIComponent(data.job.dataset.id)}/audio/${encodeURIComponent(filename)}`
                  : `/api/dataset/tts/${encodeURIComponent(jobId)}/audio/${generatedIndex}`,
            };
          }),
        );
        if (data.job.status === "completed") {
          const wasExtension = generation.isExtension;
          generationRef.current = {
            segmentIds: [],
            isExtension: false,
            clipNumberOffset: 0,
          };
          generationRequestRef.current = false;
          setIsRequestingStop(false);
          setLoadedDatasetId(data.job.dataset.id);
          setIsGenerating(false);
          setJobId("");
          setSuccess(
            `${data.job.stopped
              ? `Đã dừng và lưu dataset "${data.job.dataset.voiceName}".`
              : wasExtension
                ? `Đã mở rộng dataset "${data.job.dataset.voiceName}".`
                : `Đã tạo dataset "${data.job.dataset.voiceName}".`}${
              data.job.shutdownScheduledAt
                ? " PC sẽ tắt sau 60 giây; có thể hủy bằng nút Hủy tắt PC."
                : data.job.shutdownError
                  ? ` Dataset đã lưu nhưng không thể lên lịch tắt PC: ${data.job.shutdownError}`
                  : ""
            }`,
          );
          setShutdownOnComplete(false);
          refreshDatasets();
          return;
        }
        if (data.job.status === "failed") {
          generationRef.current = {
            segmentIds: [],
            isExtension: false,
            clipNumberOffset: 0,
          };
          generationRequestRef.current = false;
          setIsRequestingStop(false);
          setIsGenerating(false);
          setJobId("");
          setError(data.job.error || "Không thể tạo dataset.");
          return;
        }
        timer = setTimeout(pollJob, 1000);
      } catch (pollError) {
        if (disposed) return;
        setError(pollError.message || "Lỗi khi kiểm tra tiến độ tạo dataset.");
        timer = setTimeout(pollJob, 3000);
      }
    };

    pollJob();
    return () => {
      disposed = true;
      clearTimeout(timer);
    };
  }, [jobId, refreshDatasets]);

  const handleSplitText = () => {
    const newSegments = sourceTextRef.current
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);
    if (newSegments.length === 0) {
      setError("Nhập văn bản, mỗi dòng là một đoạn, trước khi tách.");
      setSuccess("");
      return;
    }
    setSegments((current) => [
      ...current,
      ...newSegments.map((text) => ({
        id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
        text,
        hasAudio: false,
      })),
    ]);
    setError("");
    setSuccess(`Đã thêm ${newSegments.length} đoạn vào danh sách.`);
    // setSourceText("");
    sourceTextRef.current = "";
  };

  const handleMergeSegments = () => {
    const [minWords, maxWords] = mergeWordRange;
    let mergedGroups = 0;
    const countWords = (text) =>
      text.trim().split(/\s+/).filter(Boolean).length;

    const result = [];
    let group = [];
    let groupWordCount = 0;
    const flushGroup = () => {
      if (
        group.length > 1 &&
        groupWordCount >= minWords &&
        groupWordCount <= maxWords
      ) {
        result.push({
          id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
          text: group.map((segment) => segment.text).join(" "),
          hasAudio: false,
        });
        mergedGroups += 1;
      } else {
        result.push(...group);
      }
      group = [];
      groupWordCount = 0;
    };

    segments.forEach((segment) => {
      if (segment.hasAudio || segment.hasUnsavedAudio) {
        flushGroup();
        result.push(segment);
        return;
      }

      const wordCount = countWords(segment.text);
      if (wordCount > maxWords) {
        flushGroup();
        result.push(segment);
        return;
      }
      if (group.length > 0 && groupWordCount + wordCount > maxWords) {
        flushGroup();
      }
      group.push(segment);
      groupWordCount += wordCount;
    });
    flushGroup();
    setSegments(result);

    setToolsAnchorEl(null);
    setError("");
    setSuccess(
      mergedGroups
        ? `Đã gộp ${mergedGroups} nhóm đoạn theo khoảng ${minWords}–${maxWords} từ.`
        : "Không có nhóm câu mới nào phù hợp để gộp trong khoảng từ đã chọn.",
    );
  };

  const handleLoadDataset = async (datasetId) => {
    setLoadingDatasetId(datasetId);
    setError("");
    setSuccess("");
    try {
      const response = await fetch(
        `/api/dataset/${encodeURIComponent(datasetId)}`,
      );
      const data = await response.json();
      if (!response.ok || !data.success) {
        throw new Error(data.error || "Không thể tải dataset.");
      }
      const loadedDataset = data.dataset;
      const savedTtsSettings = loadedDataset.ttsSettings;
      if (savedTtsSettings) {
        if (
          typeof savedTtsSettings.speed === "number" &&
          Number.isFinite(savedTtsSettings.speed)
        ) {
          setSpeed(Math.min(2, Math.max(0.5, savedTtsSettings.speed)));
        }
        if (typeof savedTtsSettings.clean === "boolean") {
          setClean(savedTtsSettings.clean);
        }
        setPendingVoiceSettings({
          ...savedTtsSettings,
          voiceName: loadedDataset.voiceName,
        });
      } else {
        setPendingVoiceSettings(null);
      }
      const sourceTextSegments = Array.isArray(loadedDataset.sourceTextSegments)
        ? loadedDataset.sourceTextSegments
        : [];
      const segmentCount = Math.max(
        loadedDataset.clips.length,
        sourceTextSegments.length,
      );
      setSegments(
        Array.from({ length: segmentCount }, (_, index) => {
          const clip = loadedDataset.clips[index];
          return {
            id: `loaded-${loadedDataset.id}-${index}`,
            text: sourceTextSegments[index] ?? clip?.text ?? "",
            hasAudio: Boolean(clip),
            clipName: clip?.id || `clip_${String(index + 1).padStart(4, "0")}`,
            ...(clip
              ? {
                  audioUrl: `/api/dataset/${encodeURIComponent(loadedDataset.id)}/audio/${encodeURIComponent(clip.filename)}`,
                }
              : {}),
          };
        }),
      );
      setLoadedDatasetId(loadedDataset.id);
      setSourceText("");
      setJob(null);
      generationRef.current = {
        segmentIds: [],
        isExtension: false,
        clipNumberOffset: 0,
      };
      setSuccess(
        `Đã tải "${loadedDataset.voiceName}" gồm ${segmentCount} đoạn, ${loadedDataset.clips.length} đã có audio.`,
      );
    } catch (loadError) {
      setError(loadError.message || "Không thể tải dataset.");
    } finally {
      setLoadingDatasetId("");
    }
  };

  const openSaveDatasetTextDialog = () => {
    setToolsAnchorEl(null);
    if (segments.length === 0) {
      setError("Không có đoạn text nào để lưu.");
      return;
    }
    setError("");
    setSuccess("");
    const loadedDataset = datasets.find(
      (dataset) => dataset.id === loadedDatasetId,
    );
    setSavedTextName(
      loadedDataset?.voiceName ? `${loadedDataset.voiceName} - Text` : "",
    );
    setDatasetTextDialogError("");
    setSaveTextDialogOpen(true);
  };

  const handleSaveDatasetText = async () => {
    const name = savedTextName.trim();
    if (!name) {
      setDatasetTextDialogError("Hãy nhập tên cho dataset text.");
      return;
    }
    setIsSavingDatasetText(true);
    setDatasetTextDialogError("");
    try {
      const response = await fetch("/api/dataset-texts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          segments: segments.map((segment) => segment.text),
        }),
      });
      const data = await response.json();
      if (!response.ok || !data.success) {
        throw new Error(data.error || "Không thể lưu dataset text.");
      }
      setSaveTextDialogOpen(false);
      setSuccess(`Đã lưu dataset text "${data.text.name}".`);
      setError("");
      setSavedTextName("");
    } catch (saveError) {
      setDatasetTextDialogError(
        saveError.message || "Không thể lưu dataset text.",
      );
    } finally {
      setIsSavingDatasetText(false);
    }
  };

  const openLoadDatasetTextDialog = async () => {
    setToolsAnchorEl(null);
    setLoadTextDialogOpen(true);
    setIsLoadingSavedTexts(true);
    setError("");
    setSuccess("");
    setDatasetTextDialogError("");
    try {
      const response = await fetch("/api/dataset-texts");
      const data = await response.json();
      if (!response.ok || !data.success || !Array.isArray(data.texts)) {
        throw new Error(data.error || "Không thể tải dataset text đã lưu.");
      }
      setSavedDatasetTexts(data.texts);
    } catch (loadError) {
      setDatasetTextDialogError(
        loadError.message || "Không thể tải dataset text đã lưu.",
      );
    } finally {
      setIsLoadingSavedTexts(false);
    }
  };

  const handleLoadDatasetText = async (savedText) => {
    setDatasetTextDialogError("");
    setError("");
    setSuccess("");

    if (loadedDatasetId) {
      const combinedSegments = [
        ...segments.map((segment) => segment.text),
        ...savedText.segments,
      ];
      setIsAppendingDatasetText(true);
      try {
        const response = await fetch(
          `/api/dataset/${encodeURIComponent(loadedDatasetId)}/source-text`,
          {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ segments: combinedSegments }),
          },
        );
        const data = await response.json();
        if (!response.ok || !data.success) {
          throw new Error(data.error || "Không thể mở rộng dataset text.");
        }

        const idPrefix = `saved-text-${Date.now()}`;
        setSegments((current) => [
          ...current,
          ...savedText.segments.map((text, index) => ({
            id: `${idPrefix}-${index}`,
            text,
            hasAudio: false,
          })),
        ]);
        setJob(null);
        setLoadTextDialogOpen(false);
        setSuccess(
          `Đã thêm ${savedText.segments.length} đoạn từ "${savedText.name}" vào dataset hiện tại.`,
        );
      } catch (loadError) {
        setDatasetTextDialogError(
          loadError.message || "Không thể mở rộng dataset text.",
        );
      } finally {
        setIsAppendingDatasetText(false);
      }
      return;
    }

    setSegments(
      savedText.segments.map((text, index) => ({
        id: `saved-text-${Date.now()}-${index}`,
        text,
        hasAudio: false,
      })),
    );
    setPendingVoiceSettings(null);
    setSourceText("");
    sourceTextRef.current = "";
    setJob(null);
    generationRef.current = {
      segmentIds: [],
      isExtension: false,
      clipNumberOffset: 0,
    };
    setLoadTextDialogOpen(false);
    setSuccess(`Đã tải dataset text "${savedText.name}".`);
  };

  const handleDeleteIncompleteSegments = async () => {
    setToolsAnchorEl(null);
    const remainingSegments = segments.filter((segment) => segment.hasAudio);
    const deletedCount = segments.length - remainingSegments.length;
    if (deletedCount === 0) {
      setError("");
      setSuccess("Không có câu chưa hoàn thành để xóa.");
      return;
    }
    if (
      !window.confirm(`Xóa ${deletedCount} câu chưa hoàn thành khỏi danh sách?`)
    ) {
      return;
    }

    setError("");
    setSuccess("");
    setIsDeletingIncompleteSegments(true);
    try {
      if (loadedDatasetId) {
        const response = await fetch(
          `/api/dataset/${encodeURIComponent(loadedDatasetId)}/source-text`,
          {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              segments: remainingSegments.map((segment) => segment.text),
            }),
          },
        );
        const data = await response.json();
        if (!response.ok || !data.success) {
          throw new Error(data.error || "Không thể cập nhật dataset text.");
        }
      }
      setSegments(remainingSegments);
      setSuccess(`Đã xóa ${deletedCount} câu chưa hoàn thành.`);
    } catch (deleteError) {
      setError(deleteError.message || "Không thể xóa các câu chưa hoàn thành.");
    } finally {
      setIsDeletingIncompleteSegments(false);
    }
  };

  const handleDeleteDataset = async (dataset) => {
    if (
      !window.confirm(
        `Bạn có chắc muốn xóa dataset "${dataset.voiceName || dataset.id}"?`,
      )
    ) {
      return;
    }
    setDeletingDatasetId(dataset.id);
    setError("");
    try {
      const response = await fetch(
        `/api/dataset/${encodeURIComponent(dataset.id)}`,
        { method: "DELETE" },
      );
      const data = await response.json();
      if (!response.ok || !data.success) {
        throw new Error(data.error || "Không thể xóa dataset.");
      }
      if (loadedDatasetId === dataset.id) {
        setLoadedDatasetId("");
        setSegments((current) =>
          current.map((segment) => ({
            ...segment,
            hasAudio: false,
            audioUrl: undefined,
          })),
        );
      }
      setSuccess(`Đã xóa dataset "${dataset.voiceName || dataset.id}".`);
      await refreshDatasets();
    } catch (deleteError) {
      setError(deleteError.message || "Không thể xóa dataset.");
    } finally {
      setDeletingDatasetId("");
    }
  };

  const handleGenerateDataset = async () => {
    if (generationRequestRef.current) return;
    if (!selectedVoiceOption?.hasLocalFile) {
      setError("Vui lòng chọn một giọng đọc đã được cài đặt.");
      return;
    }
    const isExtension = Boolean(loadedDatasetId);
    const segmentsToGenerate = isExtension
      ? segments.filter((segment) => !segment.hasAudio)
      : segments;
    if (segmentsToGenerate.length === 0) {
      setError(
        isExtension
          ? "Hãy tách thêm đoạn mới trước khi mở rộng dataset."
          : "Hãy tách văn bản thành các đoạn trước khi tạo dataset.",
      );
      return;
    }
    if (
      batchMode &&
      (!Number.isInteger(batchSize) ||
        batchSize < 1 ||
        batchSize > BATCH_SIZE_MAX)
    ) {
      setError(
        `Số câu mỗi batch phải là số nguyên từ 1 đến ${BATCH_SIZE_MAX}.`,
      );
      return;
    }
    generationRequestRef.current = true;
    setIsGenerating(true);
    setError("");
    setSuccess("");
    setJob(null);
    const segmentIds = segmentsToGenerate.map((segment) => segment.id);
    const generatedSegmentIds = new Set(segmentIds);
    setSegments((current) =>
      current.map((segment) =>
        generatedSegmentIds.has(segment.id)
          ? { ...segment, generationStatus: "waiting" }
          : segment,
      ),
    );
    generationRef.current = {
      segmentIds,
      isExtension,
      clipNumberOffset: isExtension
        ? segments.filter((segment) => segment.hasAudio).length
        : 0,
    };
    try {
      const response = await fetch("/api/dataset/tts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          segments: segmentsToGenerate.map((segment) => segment.text),
          sourceTextSegments: segments.map((segment) => segment.text),
          model: selectedVoiceOption.modelId,
          voiceId: selectedVoiceOption.id,
          speakerId: selectedVoiceOption.speakerId,
          voiceName:
            selectedVoiceOption.datasetVoiceName || selectedVoiceOption.name,
          speed,
          clean,
          batchMode,
          batchSize,
          shutdownOnComplete,
          ...(selectedVoiceOption.recipeId
            ? { recipeId: selectedVoiceOption.recipeId }
            : {}),
          ...(isExtension ? { replaceDatasetId: loadedDatasetId } : {}),
        }),
      });
      const data = await response.json();
      if (!response.ok || !data.success) {
        throw new Error(data.error || "Không thể bắt đầu tạo dataset.");
      }
      setJob(data.job);
      setJobId(data.job.id);
    } catch (createError) {
      generationRef.current = {
        segmentIds: [],
        isExtension: false,
        clipNumberOffset: 0,
      };
      generationRequestRef.current = false;
      setIsGenerating(false);
      setError(createError.message || "Không thể bắt đầu tạo dataset.");
    }
  };

  const handleStopAndSave = async () => {
    if (!jobId || isRequestingStop || job?.stopRequested) return;
    setIsRequestingStop(true);
    setError("");
    try {
      const response = await fetch(
        `/api/dataset/tts/${encodeURIComponent(jobId)}/stop`,
        { method: "POST" },
      );
      const data = await response.json();
      if (!response.ok || !data.success) {
        throw new Error(data.error || "Không thể dừng tác vụ tạo dataset.");
      }
      setJob(data.job);
    } catch (stopError) {
      setError(stopError.message || "Không thể dừng tác vụ tạo dataset.");
    } finally {
      setIsRequestingStop(false);
    }
  };

  const handleCancelScheduledShutdown = async () => {
    if (!job?.id || isCancellingShutdown) return;
    setIsCancellingShutdown(true);
    setError("");
    try {
      const response = await fetch(
        `/api/dataset/tts/${encodeURIComponent(job.id)}/cancel-shutdown`,
        { method: "POST" },
      );
      const data = await response.json();
      if (!response.ok || !data.success) {
        throw new Error(data.error || "Không thể hủy lịch tắt PC.");
      }
      setJob(data.job);
      setSuccess("Đã hủy lịch tắt PC.");
    } catch (cancelError) {
      setError(cancelError.message || "Không thể hủy lịch tắt PC.");
    } finally {
      setIsCancellingShutdown(false);
    }
  };

  const handlePlayPreview = (audioUrl) => {
    if (!audioUrl) return;
    previewAudioRef.current?.pause();
    const audio = new Audio(audioUrl);
    previewAudioRef.current = audio;
    audio.play().catch((playError) => {
      setError(playError.message || "Không thể phát thử audio.");
    });
  };

  return (
    <Stack
      sx={{
        width: "100%",
        height: "100%",
        minHeight: 0,
        display: "grid",
        gap: 2,
        gridTemplateColumns: { xs: "1fr", lg: "320px minmax(0, 1fr)" },
        gridTemplateRows: {
          xs: "minmax(220px, 42vh) minmax(0, 1fr)",
          lg: "minmax(0, 1fr)",
        },
        // bgcolor: "#0b1120",
        color: "#e2e8f0",
      }}
    >
      <Stack
        spacing={2}
        sx={{ height: "calc(100vh - 100px)", overflow: "hidden" }}
      >
        <Paper component={Stack} sx={{ p: 1, gap: 1, height: "300px" }}>
          <Typography variant="button" sx={{ fontWeight: "bold" }}>
            Cài đặt giọng đọc
          </Typography>
          <Divider />
          <Stack>
            <FormControl fullWidth size="small">
              <InputLabel id="dataset-voice-label" sx={{ color: "#94a3b8" }}>
                Giọng đọc
              </InputLabel>
              <Select
                labelId="dataset-voice-label"
                value={voiceId}
                label="Giọng đọc"
                onChange={(event) => setVoiceId(event.target.value)}
                sx={{
                  color: "#e2e8f0",
                  ".MuiOutlinedInput-notchedOutline": {
                    borderColor: "rgba(148, 163, 184, 0.35)",
                  },
                  ".MuiSvgIcon-root": { color: "#94a3b8" },
                }}
                MenuProps={{
                  PaperProps: {
                    sx: { bgcolor: "#111827", color: "#e2e8f0" },
                  },
                }}
              >
                {availableVoices.map((voice) => (
                  <MenuItem key={voice.id} value={voice.id}>
                    {voice.name}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
            {availableVoices.length === 0 && (
              <Alert severity="warning">
                Chưa có giọng đọc nào được cài đặt. Hãy tải model trong Setup.
              </Alert>
            )}

            <Box>
              <Stack direction="row" sx={{ justifyContent: "space-between" }}>
                <Typography variant="body2" color="#cbd5e1">
                  Tốc độ đọc:
                </Typography>
                <Typography variant="body2" color="#94a3b8">
                  {speed.toFixed(2)}x
                </Typography>
              </Stack>
              <Slider
                value={speed}
                min={0.5}
                max={2}
                step={0.05}
                onChange={(_, value) => setSpeed(value)}
                valueLabelDisplay="auto"
                valueLabelFormat={(value) => `${value.toFixed(2)}x`}
                sx={{ color: "#818cf8", px: 0.5 }}
              />
            </Box>
            <Stack>
              <FormControlLabel
                control={
                  <Checkbox
                    checked={clean}
                    disabled={isGenerating}
                    onChange={(event) => setClean(event.target.checked)}
                    sx={{
                      color: "#64748b",
                      "&.Mui-checked": { color: "#818cf8" },
                    }}
                  />
                }
                label={
                  <Typography variant="body2">
                    Clean audio bằng F5 TTS
                  </Typography>
                }
              />
              <Typography
                variant="caption"
                display="block"
                sx={{ color: "rgba(255,255,255,0.5)" }}
              >
                {batchMode
                  ? "Batch theo nhóm, tự tắt GPU sau mỗi pha và lưu dataset sau mỗi Batch."
                  : "Cần bật F5 TTS worker trong thanh điều hướng trước khi tạo."}
              </Typography>
              <FormControlLabel
                control={
                  <Checkbox
                    checked={shutdownOnComplete}
                    disabled={isGenerating}
                    onChange={(event) =>
                      setShutdownOnComplete(event.target.checked)
                    }
                    sx={{
                      color: "#64748b",
                      "&.Mui-checked": { color: "#f59e0b" },
                    }}
                  />
                }
                label={
                  <Typography variant="body2">
                    Tắt PC sau khi tạo dataset thành công
                  </Typography>
                }
              />
              {shutdownOnComplete && (
                <Typography
                  variant="caption"
                  sx={{ color: "rgba(255,255,255,0.5)", ml: 4 }}
                >
                  PC sẽ tắt sau 60 giây; có thể hủy bằng nút Hủy tắt PC. Không
                  áp dụng nếu job lỗi hoặc Dừng &amp; Lưu.
                </Typography>
              )}
              <Stack
                direction={"row"}
                sx={{ alignItems: "center", justifyContent: "space-between" }}
              >
                <FormControlLabel
                  control={
                    <Checkbox
                      checked={batchMode}
                      disabled={isGenerating}
                      onChange={(event) => setBatchMode(event.target.checked)}
                      sx={{
                        color: "#64748b",
                        "&.Mui-checked": { color: "#818cf8" },
                      }}
                    />
                  }
                  label={
                    <Typography variant="body2">Batch (Auto GPU)</Typography>
                  }
                />
                <TextField
                  type="number"
                  size="small"
                  label="Câu/batch"
                  value={batchSize}
                  disabled={isGenerating || !batchMode}
                  onChange={(event) => setBatchSize(Number(event.target.value))}
                  inputProps={{ min: 1, max: BATCH_SIZE_MAX, step: 1 }}
                  sx={{ maxWidth: 100 }}
                />
              </Stack>
              {batchMode && (
                <Stack direction="row" sx={{ alignItems: "center", gap: 1 }}>
                  <Typography
                    variant="caption"
                    sx={{ color: "rgba(255,255,255,0.5)" }}
                  >
                    {selectedVoiceOption?.recipeId
                      ? `1–${BATCH_SIZE_MAX} câu. Piper tạo câu kế tiếp trong khi OpenVoice chuyển câu hiện tại; F5 Clean chạy sau khi xong nhóm nếu được chọn. Tự lưu sau mỗi Batch.`
                      : `1–${BATCH_SIZE_MAX} câu. Piper xử lý theo nhóm; F5 Clean chạy sau khi xong nhóm nếu được chọn. Tự lưu sau mỗi Batch.`}
                  </Typography>
                </Stack>
              )}
            </Stack>
          </Stack>
        </Paper>

        {/* Dataset đã tạo */}
        <Paper sx={{ display: 1, flex: 1, p: 1, overflow: "hidden" }}>
          <Stack
            direction="row"
            sx={{ alignItems: "center", justifyContent: "space-between" }}
          >
            <Typography variant="button" sx={{ fontWeight: "bold" }}>
              Dataset Đã Tạo
            </Typography>
            <Button
              startIcon={<RefreshCwIcon size={16} />}
              size="small"
              onClick={refreshDatasets}
              disabled={isLoadingDatasets}
              sx={{ color: "#a5b4fc", textTransform: "none" }}
            >
              Làm mới
            </Button>
          </Stack>
          {datasetError && <Alert severity="error">{datasetError}</Alert>}
          {isLoadingDatasets ? (
            <Box sx={{ display: "flex", justifyContent: "center", py: 2 }}>
              <CircularProgress size={24} />
            </Box>
          ) : datasets.length === 0 ? (
            <Typography variant="body2" color="#94a3b8">
              Chưa có dataset nào.
            </Typography>
          ) : (
            <Paper
              spacing={1}
              sx={(theme) => ({
                display: "flex",
                flexDirection: "column",
                height: "100%",
                background: theme.palette.background.default,
                overflowY: "auto",
              })}
            >
              <Stack spacing={1} sx={{ p: 1 }}>
                {datasets.map((dataset) => (
                  <Paper
                    key={dataset.id}
                    sx={(theme) => ({
                      ...panelSx,
                      p: 1,
                      cursor: "pointer",
                      backgroundColor:
                        loadedDatasetId === dataset.id
                          ? "rgba(99, 102, 241, 0.12)"
                          : theme.palette.background.default,

                      "&:hover": {
                        backgroundColor: "rgba(99, 102, 241, 0.08)",
                      },
                    })}
                    onClick={() => handleLoadDataset(dataset.id)}
                  >
                    <Stack>
                      <Stack
                        direction={"row"}
                        sx={{
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: 1,
                        }}
                      >
                        <Stack
                          direction="row"
                          spacing={1}
                          sx={{ alignItems: "center", minWidth: 0 }}
                        >
                          <Typography
                            variant="button"
                            fontWeight="bold"
                            noWrap
                            sx={(theme) => ({
                              color:
                                loadedDatasetId === dataset.id
                                  ? theme.palette.success.main
                                  : "inherit",
                            })}
                          >
                            {dataset.voiceName || dataset.id}
                          </Typography>
                        </Stack>
                        <Stack
                          direction="row"
                          spacing={0.5}
                          sx={{ flexShrink: 0 }}
                        >
                          <IconButton
                            component="a"
                            href={`/api/dataset/${encodeURIComponent(dataset.id)}/export-zip`}
                            download
                            variant="outlined"
                            size="small"
                            sx={{
                              color: "#c7d2fe",
                              borderColor: "rgba(129, 140, 248, 0.5)",
                              textTransform: "none",
                            }}
                          >
                            <DownloadIcon size={16} />
                          </IconButton>
                          <IconButton
                            aria-label={`Xóa dataset ${dataset.voiceName || dataset.id}`}
                            title="Xóa dataset"
                            size="small"
                            color="error"
                            onClick={() => handleDeleteDataset(dataset)}
                            disabled={
                              isGenerating ||
                              isDeletingIncompleteSegments ||
                              Boolean(loadingDatasetId) ||
                              Boolean(deletingDatasetId)
                            }
                          >
                            {deletingDatasetId === dataset.id ? (
                              <CircularProgress size={16} />
                            ) : (
                              <Trash2Icon size={16} />
                            )}
                          </IconButton>
                        </Stack>
                      </Stack>

                      <Stack
                        direction="row"
                        spacing={0.75}
                        useFlexGap
                        sx={{ flexWrap: "wrap" }}
                      >
                        <Chip
                          size="small"
                          label={`${dataset.totalClips} clips`}
                          sx={{
                            color: "#cbd5e1",
                            bgcolor: "rgba(100, 116, 139, 0.22)",
                          }}
                        />
                        <Chip
                          size="small"
                          label={`${dataset.totalDurationSec || 0}s`}
                          sx={{
                            color: "#cbd5e1",
                            bgcolor: "rgba(100, 116, 139, 0.22)",
                          }}
                        />
                      </Stack>
                      {/* <Typography variant="caption" color="#94a3b8">
                        {new Date(dataset.createdAt).toLocaleString("vi-VN")}
                      </Typography> */}
                    </Stack>
                  </Paper>
                ))}
              </Stack>
            </Paper>
          )}
        </Paper>
      </Stack>

      <Stack
        component="main"
        sx={{
          minWidth: 0,
          minHeight: 0,
          overflow: "hidden",
          height: "calc(100vh - 100px)",
        }}
      >
        {!job && (error || success) && (
          <Alert
            severity={error ? "error" : "success"}
            onClose={() => {
              setError("");
              setSuccess("");
            }}
          >
            {error || success}
          </Alert>
        )}
        <Stack sx={{ gap: 2, height: "100%", overflow: "hidden" }}>
          <Paper
            sx={{
              display: "flex",
              flexDirection: "column",
              p: { xs: 1.5, md: 2 },
              flex: 1,
              overflow: "hidden",
              position: "relative",
              gap: 1,
            }}
          >
            <Stack
              direction={"row"}
              sx={{ alignItems: "center", justifyContent: "space-between" }}
            >
              <Stack direction={"row"} sx={{ gap: 1, alignItems: "center" }}>
                <ButtonPopup
                  label={<PlusIcon size={16} />}
                  variant="outlined"
                  paperSx={{
                    width: {
                      xs: "80vw",
                      md: "1000px",
                    },
                  }}
                >
                  {({ close }) => {
                    return (
                      <Stack spacing={1.5}>
                        <Typography
                          variant="subtitle1"
                          sx={{ fontWeight: "bold" }}
                        >
                          Văn bản đầu vào
                        </Typography>
                        <TextField
                          multiline
                          rows={20}
                          // maxRows={12}
                          fullWidth
                          // value={sourceText}
                          defaultValue={""}
                          onChange={(event) =>
                            // setSourceText(event.target.value)
                            (sourceTextRef.current = event.target.value)
                          }
                          placeholder={
                            "Nhập văn bản, mỗi dòng là một đoạn sẽ tạo thành clip riêng..."
                          }
                          sx={{
                            "& .MuiInputBase-root": {
                              color: "#e2e8f0",
                              alignItems: "flex-start",
                              bgcolor: "rgba(2, 6, 23, 0.55)",
                            },
                            "& .MuiOutlinedInput-notchedOutline": {
                              borderColor: "rgba(148, 163, 184, 0.28)",
                            },
                            "& textarea::placeholder": {
                              color: "#64748b",
                              opacity: 1,
                            },
                          }}
                        />
                        <Stack
                          direction={{ xs: "column", sm: "row" }}
                          spacing={1}
                          sx={{ alignItems: { sm: "center" } }}
                        >
                          <Button
                            variant="outlined"
                            onClick={() => {
                              if (sourceTextRef.current.trim()) {
                                handleSplitText();
                              }
                              close();
                            }}
                            sx={{
                              color: "#c7d2fe",
                              borderColor: "rgba(129, 140, 248, 0.55)",
                              textTransform: "none",
                            }}
                          >
                            Tách Đoạn
                          </Button>
                        </Stack>
                      </Stack>
                    );
                  }}
                </ButtonPopup>
                <Button
                  variant="outlined"
                  size="small"
                  endIcon={<ChevronDownIcon size={16} />}
                  aria-haspopup="true"
                  aria-expanded={Boolean(toolsAnchorEl)}
                  onClick={(event) =>
                    setToolsAnchorEl(toolsAnchorEl ? null : event.currentTarget)
                  }
                  sx={{
                    color: "#cbd5e1",
                    borderColor: "rgba(148, 163, 184, 0.35)",
                    textTransform: "none",
                  }}
                >
                  Tools
                </Button>
                <Popper
                  open={Boolean(toolsAnchorEl)}
                  anchorEl={toolsAnchorEl}
                  placement="bottom-start"
                  disablePortal
                  sx={{ zIndex: 1300 }}
                >
                  <ClickAwayListener onClickAway={() => setToolsAnchorEl(null)}>
                    <Paper
                      elevation={8}
                      sx={{
                        mt: 0.75,
                        p: 1.5,
                        width: 340,
                        maxWidth: "90vw",
                        bgcolor: "#111827",
                        color: "#e2e8f0",
                        border: "1px solid rgba(148, 163, 184, 0.25)",
                      }}
                    >
                      <Stack spacing={1}>
                        <Typography variant="body2" sx={{ fontWeight: 600 }}>
                          Gộp câu
                        </Typography>
                        <Stack
                          direction="row"
                          spacing={1.5}
                          sx={{ alignItems: "center" }}
                        >
                          <Slider
                            value={mergeWordRange}
                            min={0}
                            max={50}
                            step={1}
                            onChange={(_, value) => setMergeWordRange(value)}
                            valueLabelDisplay="auto"
                            getAriaLabel={() => "Khoảng số từ để gộp câu"}
                            getAriaValueText={(value) => `${value} từ`}
                            sx={{ color: "#818cf8", flex: 1, mx: 1 }}
                          />
                          <Typography
                            variant="caption"
                            sx={{
                              minWidth: 66,
                              textAlign: "right",
                              color: "#94a3b8",
                            }}
                          >
                            {mergeWordRange[0]}–{mergeWordRange[1]} từ
                          </Typography>
                          <Button
                            variant="contained"
                            size="small"
                            onClick={handleMergeSegments}
                            disabled={isGenerating}
                            sx={{ textTransform: "none", flexShrink: 0 }}
                          >
                            Gộp
                          </Button>
                        </Stack>
                        <Divider
                          sx={{ borderColor: "rgba(148, 163, 184, 0.25)" }}
                        />
                        <Button
                          fullWidth
                          variant="outlined"
                          startIcon={<ListPlusIcon size={16} />}
                          onClick={openSaveDatasetTextDialog}
                          disabled={
                            isGenerating ||
                            Boolean(loadingDatasetId) ||
                            segments.length === 0
                          }
                          sx={{
                            justifyContent: "flex-start",
                            color: "#cbd5e1",
                            borderColor: "rgba(148, 163, 184, 0.35)",
                            textTransform: "none",
                          }}
                        >
                          Save Dataset Text
                        </Button>
                        <Button
                          fullWidth
                          variant="outlined"
                          startIcon={<FolderOpenIcon size={16} />}
                          onClick={() => void openLoadDatasetTextDialog()}
                          disabled={isGenerating || Boolean(loadingDatasetId)}
                          sx={{
                            justifyContent: "flex-start",
                            color: "#cbd5e1",
                            borderColor: "rgba(148, 163, 184, 0.35)",
                            textTransform: "none",
                          }}
                        >
                          {loadedDatasetId
                            ? "Expand Dataset Text"
                            : "Load Dataset Text"}
                        </Button>
                        <Button
                          fullWidth
                          variant="outlined"
                          startIcon={<Trash2Icon size={16} />}
                          onClick={() => void handleDeleteIncompleteSegments()}
                          disabled={
                            isGenerating ||
                            Boolean(loadingDatasetId) ||
                            incompleteSegmentCount === 0
                          }
                          sx={{
                            justifyContent: "flex-start",
                            color: "#fca5a5",
                            borderColor: "rgba(248, 113, 113, 0.4)",
                            textTransform: "none",
                          }}
                        >
                          Xóa câu chưa hoàn thành ({incompleteSegmentCount})
                        </Button>
                      </Stack>
                    </Paper>
                  </ClickAwayListener>
                </Popper>
                <Typography variant="subtitle1" sx={{ fontWeight: "bold" }}>
                  Danh sách đoạn
                </Typography>
                <Chip
                  label={`${segments.length} đoạn · ${newSegmentCount} chưa có audio`}
                  size="small"
                  sx={{
                    color: "#cbd5e1",
                    bgcolor: "rgba(100, 116, 139, 0.22)",
                  }}
                />
              </Stack>
            </Stack>

            {segments.length === 0 ? (
              <Paper
                sx={(theme) => ({
                  height: "calc(100% - 100px)",
                  overflowY: "auto",
                  padding: 1,
                  background: theme.palette.background.default,
                })}
              >
                <Typography
                  sx={{ color: "rgba(255,255,255,0.5)", textAlign: "center" }}
                >
                  Các đoạn văn sẽ xuất hiện ở đây sau khi nhấn “Tách Đoạn”.
                </Typography>
              </Paper>
            ) : (
              <Paper
                sx={(theme) => ({
                  height: "calc(100% - 100px)",
                  overflowY: "auto",
                  background: theme.palette.background.default,
                })}
              >
                {segments.map((segment, index) => {
                  const status =
                    segment.generationStatus ||
                    (segment.hasAudio ? "completed" : "waiting");
                  const presentation =
                    SEGMENT_STATUS_PRESENTATION[status] ||
                    SEGMENT_STATUS_PRESENTATION.waiting;
                  return (
                    <Stack
                      key={segment.id}
                      direction="row"
                      spacing={1.5}
                      sx={{
                        ...panelSx,
                        px: 1,
                        alignItems: "center",
                        bgcolor: segment.hasAudio
                          ? "rgba(34, 197, 94, 0.08)"
                          : segment.hasUnsavedAudio
                            ? "rgba(251, 191, 36, 0.12)"
                            : "rgba(148, 163, 184, 0.06)",
                      }}
                    >
                      <CheckCircle2Icon
                        size={18}
                        aria-label={
                          segment.hasAudio
                            ? "Audio đã lưu"
                            : segment.hasUnsavedAudio
                              ? "Audio đã tạo, chưa lưu"
                              : "Chưa có audio"
                        }
                        title={
                          segment.hasAudio
                            ? "Audio đã lưu"
                            : segment.hasUnsavedAudio
                              ? "Audio đã tạo, chưa lưu"
                              : "Chưa có audio"
                        }
                        style={{
                          color: segment.hasAudio
                            ? "#22c55e"
                            : segment.hasUnsavedAudio
                              ? "#fbbf24"
                              : "#64748b",
                          flexShrink: 0,
                        }}
                      />
                      <Chip
                        size="small"
                        label={presentation.label}
                        title={`Trạng thái: ${presentation.label}`}
                        sx={{
                          height: 22,
                          minWidth: 68,
                          color: presentation.color,
                          bgcolor: presentation.background,
                          "& .MuiChip-label": { px: 0.75 },
                        }}
                      />
                      <Chip
                        size="small"
                        label={
                          segment.clipName ||
                          `clip_${String(index + 1).padStart(4, "0")}`
                        }
                        sx={{
                          color: "#c7d2fe",
                          bgcolor: "rgba(99, 102, 241, 0.18)",
                          fontFamily: "monospace",
                        }}
                      />
                      {(segment.hasAudio || segment.hasUnsavedAudio) && (
                        <IconButton
                          aria-label={`Phát thử ${
                            segment.clipName ||
                            `clip_${String(index + 1).padStart(4, "0")}`
                          }`}
                          title="Phát thử audio"
                          size="small"
                          onClick={() => handlePlayPreview(segment.audioUrl)}
                          disabled={!segment.audioUrl}
                          sx={{ color: "#a5b4fc", p: 0.5 }}
                        >
                          <PlayIcon size={16} />
                        </IconButton>
                      )}
                      <Typography
                        variant="body2"
                        sx={{
                          whiteSpace: "pre-wrap",
                          overflowWrap: "anywhere",
                        }}
                      >
                        {segment.text}
                      </Typography>
                    </Stack>
                  );
                })}
              </Paper>
            )}

            <Paper
              sx={(theme) => {
                return {
                  height: "50px",
                  display: "flex",
                  alignItems: "center",
                  background: theme.palette.background.default,
                  overflow: "hidden",
                  position: "relative",
                };
              }}
            >
              <Stack
                direction={"row"}
                sx={{
                  width: "100%",
                  height: "100%",
                  alignItems: "center",
                  justifyContent: "space-between",
                  zIndex: 2,
                }}
              >
                <Stack sx={{ padding: 1 }}>
                  {job && (
                    <Stack sx={{ height: "100%" }}>
                      <Stack direction="row" spacing={2} sx={{ width: "100%" }}>
                        <Typography variant="body2">{job.message}</Typography>
                        <Typography variant="body2" color="#a5b4fc">
                          {job.completedClips}/{job.totalClips}
                        </Typography>
                      </Stack>
                      {(error || success) && (
                        <Typography
                          color={error ? "error" : "success"}
                          variant="body2"
                        >
                          {error || success}
                        </Typography>
                      )}
                    </Stack>
                  )}
                </Stack>
                <Stack
                  direction={"row"}
                  sx={{ gap: 1, alignItems: "center", paddingRight: 1 }}
                >
                  <Button
                    variant="contained"
                    color="warning"
                    onClick={handleGenerateDataset}
                    startIcon={
                      isGenerating ? <CircularProgress size={20} /> : ""
                    }
                    disabled={
                      isGenerating ||
                      Boolean(loadingDatasetId) ||
                      segments.length === 0 ||
                      (Boolean(loadedDatasetId) && newSegmentCount === 0) ||
                      !selectedVoiceOption?.hasLocalFile
                    }
                  >
                    {isGenerating
                      ? "Đang tạo Dataset..."
                      : loadedDatasetId
                        ? "Mở rộng Dataset"
                        : "Tạo Dataset"}
                  </Button>
                  {isGenerating && (
                    <Button
                      variant="outlined"
                      onClick={handleStopAndSave}
                      disabled={
                        !jobId ||
                        isRequestingStop ||
                        Boolean(job?.stopRequested)
                      }
                      sx={{
                        color: "#fbbf24",
                        borderColor: "rgba(251, 191, 36, 0.6)",
                        textTransform: "none",
                      }}
                    >
                      {isRequestingStop || job?.stopRequested
                        ? "Đang dừng..."
                        : "Dừng & Lưu Dataset"}
                    </Button>
                  )}
                  {job?.shutdownScheduledAt && (
                    <Button
                      variant="outlined"
                      color="warning"
                      onClick={handleCancelScheduledShutdown}
                      disabled={isCancellingShutdown}
                      sx={{ textTransform: "none" }}
                    >
                      {isCancellingShutdown ? "Đang hủy..." : "Hủy tắt PC"}
                    </Button>
                  )}
                </Stack>
              </Stack>
              {job && (
                <LinearProgress
                  variant="determinate"
                  value={job.progressPercent || 0}
                  sx={{
                    height: "100%",
                    position: "absolute",
                    left: 0,
                    right: 0,
                    bottom: 0,
                    zIndex: 1,
                    // borderRadius: 5,
                    border: "1px solid rgba(148, 163, 184, 0.35)",
                    bgcolor: "transparent",
                    "& .MuiLinearProgress-bar": { bgcolor: "#818df83f" },
                  }}
                />
              )}
            </Paper>
          </Paper>
        </Stack>
      </Stack>
      <Dialog
        open={saveTextDialogOpen}
        onClose={() => {
          if (!isSavingDatasetText) setSaveTextDialogOpen(false);
        }}
        fullWidth
        maxWidth="xs"
      >
        <DialogTitle>Save Dataset Text</DialogTitle>
        <DialogContent>
          <Stack spacing={1.5} sx={{ pt: 1 }}>
            <Typography variant="body2" color="text.secondary">
              Lưu {segments.length} đoạn text hiện tại để tái sử dụng, không bao
              gồm audio.
            </Typography>
            <TextField
              autoFocus
              fullWidth
              size="small"
              label="Tên dataset text"
              value={savedTextName}
              onChange={(event) => setSavedTextName(event.target.value)}
              inputProps={{ maxLength: 100 }}
            />
            {datasetTextDialogError && (
              <Alert severity="error">{datasetTextDialogError}</Alert>
            )}
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button
            onClick={() => setSaveTextDialogOpen(false)}
            disabled={isSavingDatasetText}
          >
            Hủy
          </Button>
          <Button
            variant="contained"
            onClick={() => void handleSaveDatasetText()}
            disabled={isSavingDatasetText}
          >
            {isSavingDatasetText ? "Đang lưu..." : "Lưu"}
          </Button>
        </DialogActions>
      </Dialog>
      <Dialog
        open={loadTextDialogOpen}
        onClose={() => setLoadTextDialogOpen(false)}
        fullWidth
        maxWidth="sm"
      >
        <DialogTitle>
          {loadedDatasetId ? "Expand Dataset Text" : "Load Dataset Text"}
        </DialogTitle>
        <DialogContent dividers>
          {datasetTextDialogError && (
            <Alert severity="error" sx={{ mb: 1 }}>
              {datasetTextDialogError}
            </Alert>
          )}
          {isLoadingSavedTexts ? (
            <Stack alignItems="center" sx={{ py: 4 }}>
              <CircularProgress size={24} />
            </Stack>
          ) : savedDatasetTexts.length === 0 ? (
            <Typography
              color="text.secondary"
              sx={{ py: 3, textAlign: "center" }}
            >
              Chưa có dataset text nào được lưu.
            </Typography>
          ) : (
            <List disablePadding>
              {savedDatasetTexts.map((savedText) => (
                <ListItemButton
                  key={savedText.id}
                  onClick={() => handleLoadDatasetText(savedText)}
                  disabled={isAppendingDatasetText}
                  sx={{ borderRadius: 1 }}
                >
                  <ListItemText
                    primary={savedText.name}
                    secondary={`${savedText.segments.length} đoạn · ${new Date(
                      savedText.createdAt,
                    ).toLocaleString("vi-VN")}`}
                  />
                </ListItemButton>
              ))}
            </List>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setLoadTextDialogOpen(false)}>Đóng</Button>
        </DialogActions>
      </Dialog>
    </Stack>
  );
}
