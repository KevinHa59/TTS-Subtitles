import { useEffect, useRef, useState } from "react";
import {
  Alert,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControl,
  FormControlLabel,
  FormLabel,
  IconButton,
  LinearProgress,
  Radio,
  RadioGroup,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import { X } from "lucide-react";

export type StoryEditorExportResolution = "720p" | "1080p" | "2k" | "4k";
export type StoryEditorAudioFormat = "mp3" | "wav";

interface StoryEditorExportProgress {
  progress: number;
  message: string;
  details?: string | string[];
}

function formatElapsedTime(seconds: number) {
  const totalSeconds = Math.max(0, Math.floor(seconds));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const remainingSeconds = totalSeconds % 60;
  return hours > 0
    ? `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}:${String(remainingSeconds).padStart(2, "0")}`
    : `${String(minutes).padStart(2, "0")}:${String(remainingSeconds).padStart(2, "0")}`;
}

interface StoryEditorExportDialogProps {
  open: boolean;
  projectName: string;
  onClose: () => void;
  onExportAudio: (
    filename: string,
    format: StoryEditorAudioFormat,
    onProgress: (progress: StoryEditorExportProgress) => void,
    signal: AbortSignal,
  ) => Promise<string>;
  onExportVideo: (
    filename: string,
    resolution: StoryEditorExportResolution,
    onProgress: (progress: StoryEditorExportProgress) => void,
    signal: AbortSignal,
  ) => Promise<string>;
}

const resolutionOptions: Array<{
  value: StoryEditorExportResolution;
  label: string;
}> = [
  { value: "720p", label: "HD" },
  { value: "1080p", label: "Full HD" },
  { value: "2k", label: "2K" },
  { value: "4k", label: "4K" },
];

export default function StoryEditorExportDialog({
  open,
  projectName,
  onClose,
  onExportAudio,
  onExportVideo,
}: StoryEditorExportDialogProps) {
  const [filename, setFilename] = useState(projectName);
  const [resolution, setResolution] =
    useState<StoryEditorExportResolution>("1080p");
  const [audioFormat, setAudioFormat] = useState<StoryEditorAudioFormat>("mp3");
  const [isExporting, setIsExporting] = useState(false);
  const [progress, setProgress] = useState(0);
  const [progressMessage, setProgressMessage] = useState("");
  const [progressDetails, setProgressDetails] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [downloadUrl, setDownloadUrl] = useState<string | null>(null);
  const exportStartedAtRef = useRef<number | null>(null);
  const exportAbortControllerRef = useRef<AbortController | null>(null);
  const [isCancelling, setIsCancelling] = useState(false);

  useEffect(() => {
    if (!open) return;
    setFilename(projectName);
    setResolution("1080p");
    setAudioFormat("mp3");
    setProgress(0);
    setProgressMessage("");
    setProgressDetails([]);
    setError(null);
    setDownloadUrl(null);
    exportStartedAtRef.current = null;
  }, [open, projectName]);

  const exportFile = async (kind: "audio" | "video") => {
    const controller = new AbortController();
    exportAbortControllerRef.current = controller;
    setIsCancelling(false);
    setIsExporting(true);
    setProgress(1);
    setProgressMessage("Đang chuẩn bị xuất…");
    setProgressDetails([]);
    exportStartedAtRef.current = performance.now();
    setError(null);
    setDownloadUrl(null);

    try {
      const onProgress = (next: StoryEditorExportProgress) => {
        setProgress(Math.max(0, Math.min(100, next.progress)));
        setProgressMessage(next.message);
        const totalElapsed =
          exportStartedAtRef.current === null
            ? 0
            : (performance.now() - exportStartedAtRef.current) / 1000;
        const detailRows = Array.isArray(next.details)
          ? next.details
          : (next.details ?? "")
              .split("·")
              .map((detail) => detail.trim())
              .filter(Boolean);
        setProgressDetails([
          `Tổng thời gian: ${formatElapsedTime(totalElapsed)}`,
          ...detailRows,
        ]);
      };
      const url =
        kind === "audio"
          ? await onExportAudio(
              filename,
              audioFormat,
              onProgress,
              controller.signal,
            )
          : await onExportVideo(
              filename,
              resolution,
              onProgress,
              controller.signal,
            );
      if (controller.signal.aborted) {
        setProgressMessage("Đã dừng xuất.");
        return;
      }
      setProgress(100);
      setDownloadUrl(url);
    } catch (exportError) {
      if (controller.signal.aborted) {
        setProgressMessage("Đã dừng xuất.");
        setError(null);
        return;
      }
      setError(
        exportError instanceof Error
          ? exportError.message
          : "Đã xảy ra lỗi khi xuất tệp.",
      );
    } finally {
      exportAbortControllerRef.current = null;
      setIsCancelling(false);
      setIsExporting(false);
    }
  };

  const cancelExport = () => {
    const controller = exportAbortControllerRef.current;
    if (!controller || controller.signal.aborted) return;
    setIsCancelling(true);
    setProgressMessage("Đang dừng xuất…");
    controller.abort();
  };

  return (
    <Dialog
      open={open}
      onClose={isExporting ? undefined : onClose}
      fullWidth
      maxWidth="sm"
      aria-labelledby="story-editor-export-title"
    >
      <DialogTitle
        id="story-editor-export-title"
        sx={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
        }}
      >
        Xuất tệp
        <IconButton
          aria-label="Đóng"
          size="small"
          onClick={onClose}
          disabled={isExporting}
        >
          <X size={18} />
        </IconButton>
      </DialogTitle>
      <DialogContent>
        <Stack spacing={2.5} sx={{ pt: 1 }}>
          <TextField
            label="Tên tệp"
            value={filename}
            onChange={(event) => {
              setFilename(event.target.value);
              setDownloadUrl(null);
            }}
            disabled={isExporting}
            fullWidth
            size="small"
          />
          <FormControl>
            <FormLabel>Chất lượng video</FormLabel>
            <RadioGroup
              row
              value={resolution}
              onChange={(event) =>
                setResolution(event.target.value as StoryEditorExportResolution)
              }
            >
              {resolutionOptions.map((option) => (
                <FormControlLabel
                  key={option.value}
                  value={option.value}
                  control={<Radio size="small" />}
                  label={option.label}
                  disabled={isExporting}
                />
              ))}
            </RadioGroup>
          </FormControl>
          <FormControl>
            <FormLabel>Định dạng audio</FormLabel>
            <RadioGroup
              row
              value={audioFormat}
              onChange={(event) =>
                setAudioFormat(event.target.value as StoryEditorAudioFormat)
              }
            >
              <FormControlLabel
                value="mp3"
                control={<Radio size="small" />}
                label="MP3"
                disabled={isExporting}
              />
              <FormControlLabel
                value="wav"
                control={<Radio size="small" />}
                label="WAV"
                disabled={isExporting}
              />
            </RadioGroup>
          </FormControl>
          {isExporting && (
            <Stack spacing={0.75}>
              <LinearProgress variant="determinate" value={progress} />
              <Typography variant="caption" color="text.secondary">
                {progressMessage} {Math.round(progress)}%
              </Typography>
              {progressDetails.map((detail, index) => (
                <Typography
                  key={index}
                  variant="caption"
                  color="text.secondary"
                  noWrap
                >
                  {detail}
                </Typography>
              ))}
            </Stack>
          )}
          {error && <Alert severity="error">{error}</Alert>}
          {!isExporting &&
            !error &&
            !downloadUrl &&
            progressMessage === "Đã dừng xuất." && (
              <Alert severity="info">{progressMessage}</Alert>
            )}
          {downloadUrl && (
            <>
              <Alert
                severity="success"
                action={
                  <Button
                    color="inherit"
                    size="small"
                    href={downloadUrl}
                    download
                  >
                    Tải xuống
                  </Button>
                }
              >
                {progressMessage || "Tệp đã sẵn sàng."}
              </Alert>
              <Stack spacing={0}>
                {progressDetails.map((detail, index) => (
                  <Typography
                    key={index}
                    variant="caption"
                    color="text.secondary"
                    noWrap
                  >
                    {detail}
                  </Typography>
                ))}
              </Stack>
            </>
          )}
        </Stack>
      </DialogContent>
      <DialogActions sx={{ justifyContent: "flex-end", px: 3, pb: 2 }}>
        <Stack direction="row" spacing={1}>
          {isExporting && (
            <Button
              variant="outlined"
              color="error"
              onClick={cancelExport}
              disabled={isCancelling}
            >
              {isCancelling ? "Đang dừng…" : "Dừng"}
            </Button>
          )}
          <Button
            variant="outlined"
            onClick={() => void exportFile("audio")}
            disabled={isExporting || !filename.trim()}
          >
            Xuất audio
          </Button>
          <Button
            variant="contained"
            onClick={() => void exportFile("video")}
            disabled={isExporting || !filename.trim()}
          >
            Video
          </Button>
        </Stack>
      </DialogActions>
    </Dialog>
  );
}
