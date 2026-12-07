import { useEffect, useMemo, useRef, useState } from "react";
import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  Dialog,
  IconButton,
  InputAdornment,
  Paper,
  Popover,
  Stack,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  Typography,
} from "@mui/material";
import { blue, pink } from "@mui/material/colors";
import { alpha } from "@mui/material/styles";
import {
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
  { value: "vieneu", label: "VieNeu" },
  { value: "piper", label: "Piper" },
  { value: "supertonic", label: "Supertonic" },
];

const GENDER_FILTERS = [
  { value: "all", label: "Tất cả" },
  { value: "male", label: "Nam" },
  { value: "female", label: "Nữ" },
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

function matchesVoiceFilter(voice, filter) {
  switch (filter) {
    case "recommended":
      return Boolean(voice.recommended);
    case "female":
      return voice.gender === "female";
    case "male":
      return voice.gender === "male";
    case "vieneu":
      return isVieNeu(voice);
    case "piper":
      return !isVieNeu(voice) && !isSupertonic(voice);
    case "supertonic":
      return isSupertonic(voice);
    default:
      return true;
  }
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
  const [genderFilter, setGenderFilter] = useState("all");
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
    selectedVoiceProp === undefined ? internalSelectedVoice : selectedVoiceProp;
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
        throw new Error(
          data.error ||
            `Không thể tải danh sách giọng (HTTP ${response.status}).`,
        );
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
          throw new Error(
            data.error ||
              `Không thể tạo âm thanh mẫu (HTTP ${response.status}).`,
          );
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
      if (!matchesVoiceFilter(voice, voiceFilter)) return false;
      if (!matchesVoiceFilter(voice, genderFilter)) return false;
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
  }, [genderFilter, searchQuery, sortOrder, voiceFilter, voices]);

  const groupedVoices = useMemo(
    () =>
      VOICE_FILTERS.map((filter) => ({
        ...filter,
        voices: filteredVoices.filter((voice) =>
          matchesVoiceFilter(voice, filter.value),
        ),
      })).filter(({ voices: groupVoices }) => groupVoices.length > 0),
    [filteredVoices],
  );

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
      <Dialog
        open={open}
        anchorEl={anchorEl}
        onClose={closePopover}
        anchorOrigin={{ vertical: "bottom", horizontal: "left" }}
        transformOrigin={{ vertical: "top", horizontal: "left" }}
        sx={{
          // maxHeight: "min(82dvh, 760px)",

          overflow: "hidden",
        }}
        slotProps={{
          paper: {
            sx: {
              maxWidth: "calc(100vw - 24px)",
            },
          },
        }}
      >
        <Paper
          role="dialog"
          aria-label="Bảng chọn giọng đọc"
          sx={{
            width: {
              xs: "calc(100vw - 24px)",
              sm: "90vw",
              md: "80vw",
              lg: "70vw",
            },
            p: 1,

            display: "flex",
            flexDirection: "column",
            maxHeight: "min(82dvh, 760px)",
          }}
        >
          <Stack
            direction="row"
            spacing={2}
            sx={{
              px: 2,
              borderBottom: 1,
              borderColor: "divider",
              alignItems: "center",
              justifyContent: "space-between",
            }}
          >
            <Box>
              <Typography variant="h6">
                Bảng Chọn Giọng Đọc Tiếng Việt
              </Typography>
            </Box>
            <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
              <Chip size="small" label={`${voices.length} giọng`} />
              <Tooltip title="Đóng">
                <IconButton
                  aria-label="Đóng bảng chọn giọng"
                  onClick={closePopover}
                >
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
            <Stack
              direction={"row"}
              sx={{ alignItems: "center", justifyContent: "space-between" }}
            >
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
              <Stack
                direction="row"
                spacing={1}
                sx={{ alignItems: "center", flexWrap: "wrap" }}
              >
                <Typography variant="caption" color="text.secondary">
                  Giới tính
                </Typography>
                <ToggleButtonGroup
                  value={genderFilter}
                  exclusive
                  size="small"
                  aria-label="Lọc theo giới tính"
                  onChange={(_event, value) => {
                    if (value) setGenderFilter(value);
                  }}
                  sx={{ flexWrap: "wrap", gap: 0.5 }}
                >
                  {GENDER_FILTERS.map(({ value, label: filterLabel }) => (
                    <ToggleButton
                      key={value}
                      value={value}
                      sx={{ px: 1.25, py: 0.5, border: "1px solid !important" }}
                    >
                      {filterLabel}
                    </ToggleButton>
                  ))}
                </ToggleButtonGroup>
              </Stack>
            </Stack>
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

          <Paper
            sx={(theme) => ({
              flex: 1,
              minHeight: 160,
              overflow: "auto",
              px: 2,
              pb: 2,
              background: theme.palette.background.default,
            })}
          >
            {loadingVoices && voices.length === 0 ? (
              <Stack
                alignItems="center"
                justifyContent="center"
                spacing={1}
                sx={{ minHeight: 160 }}
              >
                <CircularProgress size={24} />
                <Typography variant="body2">
                  Đang tải danh sách giọng...
                </Typography>
              </Stack>
            ) : filteredVoices.length === 0 ? (
              <Typography
                variant="body2"
                color="text.secondary"
                align="center"
                sx={{ py: 4 }}
              >
                {voicesLoaded
                  ? "Không tìm thấy giọng đọc phù hợp."
                  : "Chưa có danh sách giọng."}
              </Typography>
            ) : (
              <Stack spacing={2}>
                {groupedVoices.map(
                  ({ value, label: groupLabel, voices: groupVoices }) => (
                    <Box key={value} component="section">
                      <Stack
                        direction="row"
                        spacing={1}
                        sx={{ alignItems: "center", mb: 1 }}
                      >
                        <Typography variant="subtitle1" fontWeight={600}>
                          {groupLabel}
                        </Typography>
                        <Chip size="small" label={groupVoices.length} />
                      </Stack>
                      <Box
                        aria-label={`Nhóm giọng ${groupLabel}`}
                        sx={{
                          display: "grid",
                          gridTemplateColumns:
                            "repeat(auto-fill, minmax(min(100%, 170px), 1fr))",
                          gap: 1.5,
                        }}
                      >
                        {groupVoices.map((voice) => {
                          const isSelected = selectedVoice?.id === voice.id;
                          const isPlaying = previewVoiceId === voice.id;
                          const isLoadingPreview =
                            previewLoadingVoiceId === voice.id;

                          return (
                            <Box
                              key={voice.id}
                              role="button"
                              tabIndex={0}
                              aria-label={`Chọn giọng ${voice.name}`}
                              aria-pressed={isSelected}
                              onClick={() => handleSelectVoice(voice)}
                              onKeyDown={(event) => {
                                if (event.target !== event.currentTarget)
                                  return;
                                if (
                                  event.key === "Enter" ||
                                  event.key === " "
                                ) {
                                  event.preventDefault();
                                  handleSelectVoice(voice);
                                }
                              }}
                              sx={(theme) => ({
                                display: "flex",
                                flexDirection: "column",
                                alignItems: "center",
                                gap: 0.75,
                                p: 1.5,
                                cursor: "pointer",
                                border: 1,
                                borderColor: isSelected
                                  ? "primary.main"
                                  : "divider",
                                borderRadius: 1,
                                bgcolor:
                                  voice.gender === "female"
                                    ? alpha(pink[700], 0.2)
                                    : voice.gender === "male"
                                      ? alpha(blue[700], 0.2)
                                      : theme.palette.background.paper,
                                textAlign: "center",
                                "&:hover": { borderColor: "primary.main" },
                                "&:focus-visible": {
                                  outline: "2px solid",
                                  outlineColor: "primary.main",
                                  outlineOffset: 2,
                                },
                              })}
                            >
                              <Tooltip
                                title={isPlaying ? "Dừng nghe thử" : "Nghe thử"}
                              >
                                <span>
                                  <IconButton
                                    aria-label={
                                      isPlaying
                                        ? `Dừng nghe thử ${voice.name}`
                                        : `Nghe thử ${voice.name}`
                                    }
                                    onClick={(event) => {
                                      event.stopPropagation();
                                      void handlePreviewVoice(voice);
                                    }}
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
                              <Typography
                                variant="body2"
                                fontWeight={600}
                                sx={{ overflowWrap: "anywhere" }}
                              >
                                {voice.name}
                              </Typography>
                              <Typography
                                variant="caption"
                                color="text.secondary"
                                sx={{
                                  minHeight: "1.25em",
                                  overflowWrap: "anywhere",
                                  opacity: 0.6,
                                }}
                              >
                                {getVoiceType(voice)}
                                {voice.tag ? ` · ${voice.tag}` : ""}
                              </Typography>
                            </Box>
                          );
                        })}
                      </Box>
                    </Box>
                  ),
                )}
              </Stack>
            )}
          </Paper>

          <Stack
            direction={{ xs: "column", sm: "row" }}
            spacing={1}
            sx={{
              px: 1.5,
              // borderTop: 1,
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
        </Paper>
      </Dialog>
    </>
  );
}
