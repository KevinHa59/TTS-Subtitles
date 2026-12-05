import { useEffect, useMemo, useRef, useState } from "react";
import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  IconButton,
  InputAdornment,
  Popover,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  Typography,
} from "@mui/material";
import {
  Check,
  Close,
  Pause,
  PlayArrow,
  Refresh,
  Search,
  Sort,
} from "@mui/icons-material";

const VOICE_FILTERS = [
  { value: "all", label: "Tất cả" },
  { value: "recommended", label: "Khuyên dùng" },
  { value: "female", label: "Nữ" },
  { value: "male", label: "Nam" },
  { value: "vieneu", label: "VieNeu" },
  { value: "piper", label: "Piper" },
  { value: "supertonic", label: "Supertonic" },
];

function isVieNeu(voice) {
  return voice.id?.startsWith("vieneu:") || voice.engine === "vieneu";
}

function isSupertonic(voice) {
  return voice.id?.startsWith("supertonic:") || voice.engine === "supertonic";
}

function getVoiceType(voice) {
  if (isVieNeu(voice)) return "VieNeu";
  if (isSupertonic(voice)) return "Supertonic 3";
  return "Piper";
}

function getErrorMessage(error) {
  return error instanceof Error ? error.message : String(error);
}

export default function VoicePicker({
  buttonLabel,
  disabled = false,
  label = "Chọn giọng đọc",
  onSelect,
  selectedVoice: selectedVoiceProp,
}) {
  const [anchorEl, setAnchorEl] = useState(null);
  const [voices, setVoices] = useState([]);
  const [voicesLoaded, setVoicesLoaded] = useState(false);
  const [loadingVoices, setLoadingVoices] = useState(false);
  const [voiceFilter, setVoiceFilter] = useState("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [sortOrder, setSortOrder] = useState("none");
  const [error, setError] = useState("");
  const [internalSelectedVoice, setInternalSelectedVoice] = useState(null);
  const [previewVoiceId, setPreviewVoiceId] = useState(null);
  const [previewLoadingVoiceId, setPreviewLoadingVoiceId] = useState(null);
  const audioRef = useRef(null);
  const audioCacheRef = useRef(new Map());
  const requestRef = useRef(null);
  const previewRequestRef = useRef(null);
  const selectedVoice =
    selectedVoiceProp === undefined
      ? internalSelectedVoice
      : selectedVoiceProp;
  const open = Boolean(anchorEl);

  useEffect(
    () => () => {
      requestRef.current?.abort();
      previewRequestRef.current?.abort();
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current.onended = null;
        audioRef.current.onerror = null;
      }
      for (const audioUrl of audioCacheRef.current.values()) {
        URL.revokeObjectURL(audioUrl);
      }
    },
    [],
  );

  const loadVoices = async () => {
    requestRef.current?.abort();
    const request = new AbortController();
    requestRef.current = request;
    setLoadingVoices(true);
    setError("");

    try {
      const response = await fetch("/api/voices", { signal: request.signal });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || `Không thể tải danh sách giọng (HTTP ${response.status}).`);
      }
      if (!Array.isArray(data.voices)) {
        throw new Error("Máy chủ trả về danh sách giọng không hợp lệ.");
      }

      setVoices(data.voices);
      setVoicesLoaded(true);
      if (
        selectedVoiceProp === undefined &&
        !internalSelectedVoice &&
        data.defaultModel
      ) {
        setInternalSelectedVoice(
          data.voices.find((voice) => voice.id === data.defaultModel) ?? null,
        );
      }
    } catch (loadError) {
      if (loadError.name !== "AbortError") {
        setError(`Lỗi tải giọng đọc: ${getErrorMessage(loadError)}`);
      }
    } finally {
      if (requestRef.current === request) {
        requestRef.current = null;
        setLoadingVoices(false);
      }
    }
  };

  const stopPreview = () => {
    previewRequestRef.current?.abort();
    previewRequestRef.current = null;
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
      audioRef.current.onended = null;
      audioRef.current.onerror = null;
    }
    setPreviewVoiceId(null);
    setPreviewLoadingVoiceId(null);
  };

  const closePopover = () => {
    setAnchorEl(null);
    stopPreview();
  };

  const togglePopover = (event) => {
    if (open) {
      closePopover();
      return;
    }

    setAnchorEl(event.currentTarget);
    setError("");
    if (!voicesLoaded && !loadingVoices) {
      void loadVoices();
    }
  };

  const handlePreviewVoice = async (voice) => {
    if (previewVoiceId === voice.id) {
      stopPreview();
      return;
    }

    stopPreview();
    const request = new AbortController();
    previewRequestRef.current = request;
    setPreviewLoadingVoiceId(voice.id);
    setError("");

    try {
      let audioUrl = audioCacheRef.current.get(voice.id);
      if (!audioUrl) {
        const response = await fetch("/api/tts", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: request.signal,
          body: JSON.stringify({
            text:
              voice.sampleText ||
              `Xin chào, tôi là ${voice.name}. Rất hân hạnh được đồng hành cùng bạn.`,
            model: voice.modelId,
            speakerId: voice.speakerId,
            speed: 1,
            format: "mp3",
          }),
        });
        const data = await response.json();
        if (!response.ok) {
          throw new Error(data.error || `Không thể tạo âm thanh mẫu (HTTP ${response.status}).`);
        }
        if (typeof data.audioBase64 !== "string") {
          throw new Error("Máy chủ không trả về âm thanh mẫu hợp lệ.");
        }

        const binary = atob(data.audioBase64);
        const bytes = Uint8Array.from(binary, (character) =>
          character.charCodeAt(0),
        );
        audioUrl = URL.createObjectURL(
          new Blob([bytes], { type: data.mimeType || "audio/mpeg" }),
        );
        audioCacheRef.current.set(voice.id, audioUrl);
      }

      if (request.signal.aborted) return;
      const audio = audioRef.current ?? new Audio();
      audioRef.current = audio;
      audio.src = audioUrl;
      audio.onended = () => setPreviewVoiceId(null);
      audio.onerror = () => {
        setPreviewVoiceId(null);
        setError("Không thể phát âm thanh mẫu.");
      };
      await audio.play();
      setPreviewVoiceId(voice.id);
    } catch (previewError) {
      if (previewError.name !== "AbortError") {
        setError(`Lỗi nghe thử giọng: ${getErrorMessage(previewError)}`);
      }
    } finally {
      if (previewRequestRef.current === request) {
        previewRequestRef.current = null;
        setPreviewLoadingVoiceId(null);
      }
    }
  };

  const handleSelectVoice = (voice) => {
    setInternalSelectedVoice(voice);
    onSelect?.(voice);
    closePopover();
  };

  const filteredVoices = useMemo(() => {
    const query = searchQuery.trim().toLocaleLowerCase("vi");
    const filtered = voices.filter((voice) => {
      if (voiceFilter === "recommended" && !voice.recommended) return false;
      if (voiceFilter === "female" && voice.gender !== "female") return false;
      if (voiceFilter === "male" && voice.gender !== "male") return false;
      if (voiceFilter === "vieneu" && !isVieNeu(voice)) return false;
      if (voiceFilter === "supertonic" && !isSupertonic(voice)) return false;
      if (voiceFilter === "piper" && (isVieNeu(voice) || isSupertonic(voice))) {
        return false;
      }
      if (!query) return true;

      return [
        voice.name,
        voice.tag,
        voice.description,
        voice.sampleText,
        getVoiceType(voice),
      ]
        .filter(Boolean)
        .join(" ")
        .toLocaleLowerCase("vi")
        .includes(query);
    });

    if (sortOrder === "asc") {
      filtered.sort((a, b) =>
        a.name.localeCompare(b.name, "vi", { sensitivity: "base" }),
      );
    } else if (sortOrder === "desc") {
      filtered.sort((a, b) =>
        b.name.localeCompare(a.name, "vi", { sensitivity: "base" }),
      );
    }
    return filtered;
  }, [searchQuery, sortOrder, voiceFilter, voices]);

  const filterCounts = useMemo(
    () => ({
      all: voices.length,
      recommended: voices.filter((voice) => voice.recommended).length,
      female: voices.filter((voice) => voice.gender === "female").length,
      male: voices.filter((voice) => voice.gender === "male").length,
      vieneu: voices.filter(isVieNeu).length,
      piper: voices.filter((voice) => !isVieNeu(voice) && !isSupertonic(voice))
        .length,
      supertonic: voices.filter(isSupertonic).length,
    }),
    [voices],
  );

  return (
    <>
      <Button
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={togglePopover}
        disabled={disabled}
        variant="outlined"
        sx={{ textTransform: "none", maxWidth: "100%" }}
      >
        {buttonLabel || selectedVoice?.name || label}
      </Button>
      <Popover
        open={open}
        anchorEl={anchorEl}
        onClose={closePopover}
        anchorOrigin={{ vertical: "bottom", horizontal: "left" }}
        transformOrigin={{ vertical: "top", horizontal: "left" }}
        sx={{
          "& .MuiPopover-paper": {
            width: 900,
            maxWidth: "calc(100vw - 24px)",
            maxHeight: "min(82dvh, 760px)",
            overflow: "hidden",
          },
        }}
      >
        <Box
          role="dialog"
          aria-label="Bảng chọn giọng đọc"
          sx={{ display: "flex", flexDirection: "column", maxHeight: "min(82dvh, 760px)" }}
        >
          <Stack
            direction="row"
            spacing={2}
            sx={{
              p: 2,
              borderBottom: 1,
              borderColor: "divider",
              alignItems: "center",
              justifyContent: "space-between",
            }}
          >
            <Box>
              <Typography variant="h6">Bảng Chọn Giọng Đọc Tiếng Việt</Typography>
              <Typography variant="body2" color="text.secondary">
                Chọn giọng để nhận đối tượng giọng qua callback.
              </Typography>
            </Box>
            <Stack
              direction="row"
              spacing={1}
              sx={{ alignItems: "center" }}
            >
              <Chip size="small" label={`${voices.length} giọng`} />
              <Tooltip title="Đóng">
                <IconButton aria-label="Đóng bảng chọn giọng" onClick={closePopover}>
                  <Close />
                </IconButton>
              </Tooltip>
            </Stack>
          </Stack>

          <Box sx={{ p: 2, display: "grid", gap: 1.5 }}>
            <TextField
              size="small"
              fullWidth
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
              placeholder="Tìm tên giọng, tag hoặc mô tả"
              slotProps={{
                htmlInput: { "aria-label": "Tìm giọng đọc" },
                input: {
                  startAdornment: (
                    <InputAdornment position="start">
                      <Search fontSize="small" />
                    </InputAdornment>
                  ),
                  endAdornment: searchQuery ? (
                    <InputAdornment position="end">
                      <IconButton
                        size="small"
                        aria-label="Xóa tìm kiếm"
                        onClick={() => setSearchQuery("")}
                      >
                        <Close fontSize="small" />
                      </IconButton>
                    </InputAdornment>
                  ) : null,
                },
              }}
            />
            <ToggleButtonGroup
              value={voiceFilter}
              exclusive
              size="small"
              aria-label="Lọc giọng đọc"
              onChange={(_event, value) => {
                if (value) setVoiceFilter(value);
              }}
              sx={{ flexWrap: "wrap", gap: 0.5 }}
            >
              {VOICE_FILTERS.map(({ value, label: filterLabel }) => (
                <ToggleButton
                  key={value}
                  value={value}
                  sx={{ px: 1.25, py: 0.5, border: "1px solid !important" }}
                >
                  {filterLabel} ({filterCounts[value]})
                </ToggleButton>
              ))}
              <Tooltip title="Sắp xếp theo tên">
                <IconButton
                  aria-label={`Đổi thứ tự sắp xếp (${sortOrder})`}
                  onClick={() =>
                    setSortOrder((current) =>
                      current === "none"
                        ? "asc"
                        : current === "asc"
                          ? "desc"
                          : "none",
                    )
                  }
                  size="small"
                  color={sortOrder === "none" ? "default" : "primary"}
                >
                  {sortOrder === "none" ? (
                    <Sort fontSize="small" />
                  ) : sortOrder === "asc" ? (
                    <Typography variant="caption">A–Z</Typography>
                  ) : (
                    <Typography variant="caption">Z–A</Typography>
                  )}
                </IconButton>
              </Tooltip>
            </ToggleButtonGroup>
          </Box>

          {error && (
            <Alert
              severity="error"
              sx={{ mx: 2, mb: 1 }}
              action={
                !voicesLoaded ? (
                  <Button
                    color="inherit"
                    size="small"
                    startIcon={<Refresh />}
                    onClick={() => void loadVoices()}
                    disabled={loadingVoices}
                  >
                    Thử lại
                  </Button>
                ) : undefined
              }
            >
              {error}
            </Alert>
          )}

          <TableContainer sx={{ flex: 1, minHeight: 160, overflow: "auto" }}>
            <Table stickyHeader size="small" aria-label="Danh sách giọng đọc">
              <TableHead>
                <TableRow>
                  <TableCell>Tên giọng</TableCell>
                  <TableCell>Giới tính</TableCell>
                  <TableCell>Loại / Tag</TableCell>
                  <TableCell align="center">Nghe thử</TableCell>
                  <TableCell align="center">Chọn</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {loadingVoices && voices.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={5} align="center" sx={{ py: 5 }}>
                      <CircularProgress size={24} />
                      <Typography variant="body2" sx={{ mt: 1 }}>
                        Đang tải danh sách giọng...
                      </Typography>
                    </TableCell>
                  </TableRow>
                ) : filteredVoices.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={5} align="center" sx={{ py: 4 }}>
                      {voicesLoaded
                        ? "Không tìm thấy giọng đọc phù hợp."
                        : "Chưa có danh sách giọng."}
                    </TableCell>
                  </TableRow>
                ) : (
                  filteredVoices.map((voice) => {
                    const isSelected = selectedVoice?.id === voice.id;
                    const isPlaying = previewVoiceId === voice.id;
                    const isLoadingPreview =
                      previewLoadingVoiceId === voice.id;

                    return (
                      <TableRow
                        key={voice.id}
                        hover
                        selected={isSelected}
                        sx={{ "&:last-child td": { borderBottom: 0 } }}
                      >
                        <TableCell>
                          <Stack spacing={0.25}>
                            <Stack
                              direction="row"
                              spacing={0.75}
                              sx={{ alignItems: "center" }}
                            >
                              <Typography variant="body2" fontWeight={600}>
                                {voice.name}
                              </Typography>
                              {voice.recommended && (
                                <Chip
                                  size="small"
                                  color="warning"
                                  label="Khuyên dùng"
                                  sx={{ height: 20 }}
                                />
                              )}
                            </Stack>
                            {voice.description && (
                              <Typography variant="caption" color="text.secondary">
                                {voice.description}
                              </Typography>
                            )}
                          </Stack>
                        </TableCell>
                        <TableCell>
                          {voice.gender === "female" ? "Nữ" : "Nam"}
                        </TableCell>
                        <TableCell>
                          <Stack spacing={0.25}>
                            <Typography variant="body2">
                              {getVoiceType(voice)}
                            </Typography>
                            <Typography variant="caption" color="text.secondary">
                              {voice.tag || "—"}
                            </Typography>
                          </Stack>
                        </TableCell>
                        <TableCell align="center">
                          <Tooltip title={isPlaying ? "Dừng nghe thử" : "Nghe thử"}>
                            <span>
                              <IconButton
                                aria-label={
                                  isPlaying
                                    ? `Dừng nghe thử ${voice.name}`
                                    : `Nghe thử ${voice.name}`
                                }
                                onClick={() => void handlePreviewVoice(voice)}
                                disabled={isLoadingPreview}
                                size="small"
                              >
                                {isLoadingPreview ? (
                                  <CircularProgress size={18} />
                                ) : isPlaying ? (
                                  <Pause />
                                ) : (
                                  <PlayArrow />
                                )}
                              </IconButton>
                            </span>
                          </Tooltip>
                        </TableCell>
                        <TableCell align="center">
                          {isSelected ? (
                            <Chip
                              size="small"
                              icon={<Check />}
                              color="success"
                              label="Đang chọn"
                            />
                          ) : (
                            <Button
                              size="small"
                              variant="contained"
                              onClick={() => handleSelectVoice(voice)}
                            >
                              Chọn
                            </Button>
                          )}
                        </TableCell>
                      </TableRow>
                    );
                  })
                )}
              </TableBody>
            </Table>
          </TableContainer>

          <Stack
            direction={{ xs: "column", sm: "row" }}
            spacing={1}
            sx={{
              p: 1.5,
              borderTop: 1,
              borderColor: "divider",
              alignItems: { xs: "stretch", sm: "center" },
              justifyContent: "space-between",
            }}
          >
            <Typography variant="body2" color="text.secondary">
              {selectedVoice
                ? `Đang chọn: ${selectedVoice.name}`
                : "Chưa chọn giọng"}
            </Typography>
            <Button onClick={closePopover}>Đóng</Button>
          </Stack>
        </Box>
      </Popover>
    </>
  );
}
