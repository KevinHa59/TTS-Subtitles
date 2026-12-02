import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Alert,
  Box,
  Button,
  Checkbox,
  Chip,
  CircularProgress,
  Divider,
  FormControl,
  FormControlLabel,
  InputLabel,
  LinearProgress,
  MenuItem,
  Paper,
  Select,
  Slider,
  Stack,
  TextField,
  Typography,
} from "@mui/material";

const panelSx = {
  border: "1px solid rgba(148, 163, 184, 0.16)",
  borderRadius: 2,
  bgcolor: "rgba(15, 23, 42, 0.72)",
  color: "#e2e8f0",
};
const EMPTY_VOICES = [];

/**
 * @param {{
 *   voices?: Array<{id: string, modelId: string, name: string, speakerId?: number, hasLocalFile?: boolean}>,
 *   selectedVoice?: {id?: string}
 * }} props
 */
export default function CreateDataset(props) {
  const { voices = EMPTY_VOICES, selectedVoice } = props;
  const [voiceId, setVoiceId] = useState(selectedVoice?.id || "");
  const [speed, setSpeed] = useState(1);
  const [clean, setClean] = useState(false);
  const [sourceText, setSourceText] = useState("");
  const [segments, setSegments] = useState([]);
  const [datasets, setDatasets] = useState([]);
  const [datasetError, setDatasetError] = useState("");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [isLoadingDatasets, setIsLoadingDatasets] = useState(true);
  const [isGenerating, setIsGenerating] = useState(false);
  const [jobId, setJobId] = useState("");
  const [job, setJob] = useState(null);

  const availableVoices = useMemo(
    () => voices.filter((voice) => voice.hasLocalFile),
    [voices],
  );
  const selectedVoiceOption = voices.find((voice) => voice.id === voiceId);

  useEffect(() => {
    if (!availableVoices.some((voice) => voice.id === voiceId)) {
      setVoiceId(
        availableVoices.find((voice) => voice.id === selectedVoice?.id)?.id ||
          availableVoices[0]?.id ||
          "",
      );
    }
  }, [availableVoices, selectedVoice?.id, voiceId]);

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
          throw new Error(data.error || "Không thể kiểm tra tiến độ tạo dataset.");
        }
        if (disposed) return;

        setError("");
        setJob(data.job);
        if (data.job.status === "completed") {
          setIsGenerating(false);
          setJobId("");
          setSuccess(`Đã tạo dataset "${data.job.dataset.voiceName}".`);
          refreshDatasets();
          return;
        }
        if (data.job.status === "failed") {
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
    const newSegments = sourceText
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);
    if (newSegments.length === 0) {
      setError("Nhập văn bản, mỗi dòng là một đoạn, trước khi tách.");
      setSuccess("");
      return;
    }
    setSegments((current) => [...current, ...newSegments]);
    setError("");
    setSuccess(`Đã thêm ${newSegments.length} đoạn vào danh sách.`);
  };

  const handleCreateDataset = async () => {
    if (!selectedVoiceOption?.hasLocalFile) {
      setError("Vui lòng chọn một giọng đọc đã được cài đặt.");
      return;
    }
    if (segments.length === 0) {
      setError("Hãy tách văn bản thành các đoạn trước khi tạo dataset.");
      return;
    }

    setIsGenerating(true);
    setError("");
    setSuccess("");
    setJob(null);
    try {
      const response = await fetch("/api/dataset/tts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          segments,
          model: selectedVoiceOption.modelId,
          speakerId: selectedVoiceOption.speakerId,
          voiceName: selectedVoiceOption.name,
          speed,
          clean,
        }),
      });
      const data = await response.json();
      if (!response.ok || !data.success) {
        throw new Error(data.error || "Không thể bắt đầu tạo dataset.");
      }
      setJob(data.job);
      setJobId(data.job.id);
    } catch (createError) {
      setIsGenerating(false);
      setError(createError.message || "Không thể bắt đầu tạo dataset.");
    }
  };

  return (
    <Box
      sx={{
        width: "100%",
        height: "100%",
        minHeight: 0,
        display: "grid",
        gridTemplateColumns: { xs: "1fr", lg: "320px minmax(0, 1fr)" },
        gridTemplateRows: {
          xs: "minmax(220px, 42vh) minmax(0, 1fr)",
          lg: "minmax(0, 1fr)",
        },
        bgcolor: "#0b1120",
        color: "#e2e8f0",
      }}
    >
      <Box
        component="aside"
        sx={{
          minHeight: 0,
          overflowY: "auto",
          p: 2,
          borderRight: { lg: "1px solid rgba(148, 163, 184, 0.18)" },
          borderBottom: {
            xs: "1px solid rgba(148, 163, 184, 0.18)",
            lg: "none",
          },
        }}
      >
        <Stack spacing={2}>
          <Typography variant="h6" fontWeight={700}>
            Cài đặt giọng đọc
          </Typography>
          <Paper sx={{ ...panelSx, p: 2 }}>
            <Stack spacing={2}>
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
                <Stack direction="row" justifyContent="space-between" mb={0.5}>
                  <Typography variant="body2" color="#cbd5e1">
                    Tốc độ đọc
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

              <Divider sx={{ borderColor: "rgba(148, 163, 184, 0.16)" }} />
              <Box>
                <FormControlLabel
                  control={
                    <Checkbox
                      checked={clean}
                      onChange={(event) => setClean(event.target.checked)}
                      sx={{
                        color: "#64748b",
                        "&.Mui-checked": { color: "#818cf8" },
                      }}
                    />
                  }
                  label={<Typography variant="body2">Clean audio bằng F5 TTS</Typography>}
                />
                <Typography
                  variant="caption"
                  display="block"
                  color="#94a3b8"
                  sx={{ pl: 4.5 }}
                >
                  Cần bật F5 TTS worker trong thanh điều hướng trước khi tạo.
                </Typography>
              </Box>
            </Stack>
          </Paper>

          <Stack direction="row" alignItems="center" justifyContent="space-between">
            <Typography variant="h6" fontWeight={700}>
              Dataset đã tạo
            </Typography>
            <Button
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
            <Box display="flex" justifyContent="center" py={2}>
              <CircularProgress size={24} />
            </Box>
          ) : datasets.length === 0 ? (
            <Typography variant="body2" color="#94a3b8">
              Chưa có dataset nào.
            </Typography>
          ) : (
            <Stack spacing={1}>
              {datasets.map((dataset) => (
                <Paper key={dataset.id} sx={{ ...panelSx, p: 1.5 }}>
                  <Stack spacing={1}>
                    <Typography variant="subtitle2" fontWeight={700}>
                      {dataset.voiceName || dataset.id}
                    </Typography>
                    <Stack direction="row" spacing={0.75} flexWrap="wrap" useFlexGap>
                      <Chip
                        size="small"
                        label={`${dataset.totalClips} clips`}
                        sx={{ color: "#cbd5e1", bgcolor: "rgba(100, 116, 139, 0.22)" }}
                      />
                      <Chip
                        size="small"
                        label={`${dataset.totalDurationSec || 0}s`}
                        sx={{ color: "#cbd5e1", bgcolor: "rgba(100, 116, 139, 0.22)" }}
                      />
                    </Stack>
                    <Typography variant="caption" color="#94a3b8">
                      {new Date(dataset.createdAt).toLocaleString("vi-VN")}
                    </Typography>
                    <Button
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
                      Tải ZIP
                    </Button>
                  </Stack>
                </Paper>
              ))}
            </Stack>
          )}
        </Stack>
      </Box>

      <Box
        component="main"
        sx={{ minWidth: 0, minHeight: 0, overflowY: "auto", p: { xs: 2, md: 3 } }}
      >
        <Stack spacing={2}>
          <Typography variant="h5" fontWeight={700}>
            Tạo dataset từ văn bản
          </Typography>
          <Paper sx={{ ...panelSx, p: { xs: 1.5, md: 2 } }}>
            <Stack spacing={1.5}>
              <Typography variant="subtitle1" fontWeight={600}>
                Văn bản đầu vào
              </Typography>
              <TextField
                multiline
                minRows={5}
                maxRows={12}
                fullWidth
                value={sourceText}
                onChange={(event) => setSourceText(event.target.value)}
                placeholder={"Nhập văn bản, mỗi dòng là một đoạn sẽ tạo thành clip riêng..."}
                sx={{
                  "& .MuiInputBase-root": {
                    color: "#e2e8f0",
                    alignItems: "flex-start",
                    bgcolor: "rgba(2, 6, 23, 0.55)",
                  },
                  "& .MuiOutlinedInput-notchedOutline": {
                    borderColor: "rgba(148, 163, 184, 0.28)",
                  },
                  "& textarea::placeholder": { color: "#64748b", opacity: 1 },
                }}
              />
              <Stack
                direction={{ xs: "column", sm: "row" }}
                spacing={1}
                alignItems={{ sm: "center" }}
              >
                <Button
                  variant="outlined"
                  onClick={handleSplitText}
                  disabled={!sourceText.trim()}
                  sx={{
                    color: "#c7d2fe",
                    borderColor: "rgba(129, 140, 248, 0.55)",
                    textTransform: "none",
                  }}
                >
                  Tách Đoạn
                </Button>
                <Button
                  variant="contained"
                  onClick={handleCreateDataset}
                  disabled={
                    isGenerating ||
                    segments.length === 0 ||
                    !selectedVoiceOption?.hasLocalFile
                  }
                  sx={{ bgcolor: "#4f46e5", textTransform: "none" }}
                >
                  {isGenerating ? "Đang tạo Dataset..." : "Tạo Dataset"}
                </Button>
                <Chip
                  label={`${segments.length} đoạn`}
                  size="small"
                  sx={{ color: "#cbd5e1", bgcolor: "rgba(100, 116, 139, 0.22)" }}
                />
                {isGenerating && <CircularProgress size={20} />}
              </Stack>
            </Stack>
          </Paper>

          {(error || success) && (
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

          {job && (
            <Paper sx={{ ...panelSx, p: 2 }}>
              <Stack spacing={1}>
                <Stack direction="row" justifyContent="space-between" spacing={2}>
                  <Typography variant="body2">{job.message}</Typography>
                  <Typography variant="body2" color="#a5b4fc">
                    {job.completedClips}/{job.totalClips}
                  </Typography>
                </Stack>
                <LinearProgress
                  variant="determinate"
                  value={job.progressPercent || 0}
                  sx={{
                    height: 7,
                    borderRadius: 5,
                    bgcolor: "rgba(100, 116, 139, 0.28)",
                    "& .MuiLinearProgress-bar": { bgcolor: "#818cf8" },
                  }}
                />
              </Stack>
            </Paper>
          )}

          <Stack direction="row" alignItems="center" spacing={1}>
            <Typography variant="h6" fontWeight={700}>
              Danh sách đoạn
            </Typography>
            <Chip
              size="small"
              label={segments.length}
              sx={{ color: "#c7d2fe", bgcolor: "rgba(99, 102, 241, 0.18)" }}
            />
          </Stack>
          {segments.length === 0 ? (
            <Paper sx={{ ...panelSx, p: 3, textAlign: "center" }}>
              <Typography color="#94a3b8">
                Các đoạn văn sẽ xuất hiện ở đây sau khi nhấn “Tách Đoạn”.
              </Typography>
            </Paper>
          ) : (
            <Stack spacing={1}>
              {segments.map((segment, index) => (
                <Paper key={`${index}-${segment}`} sx={{ ...panelSx, p: 1.5 }}>
                  <Stack direction="row" spacing={1.5} alignItems="flex-start">
                    <Chip
                      size="small"
                      label={`clip_${String(index + 1).padStart(4, "0")}`}
                      sx={{
                        color: "#c7d2fe",
                        bgcolor: "rgba(99, 102, 241, 0.18)",
                        fontFamily: "monospace",
                      }}
                    />
                    <Typography
                      variant="body2"
                      sx={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}
                    >
                      {segment}
                    </Typography>
                  </Stack>
                </Paper>
              ))}
            </Stack>
          )}
        </Stack>
      </Box>
    </Box>
  );
}
