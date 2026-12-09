import {
  memo,
  useEffect,
  useRef,
  useState,
  type DragEvent as ReactDragEvent,
} from "react";
import {
  Alert,
  Box,
  CircularProgress,
  Divider,
  IconButton,
  ListItemButton,
  ListItemText,
  Paper,
  Slider,
  Typography,
} from "@mui/material";
import { AudioLines, Music2, Pause, Play, RefreshCw } from "lucide-react";
import type { StorySoundAsset } from "../../../../types/story";

type SoundCategory = "music" | "sfx" | "soundtrack";

interface SoundLibrary {
  music: StorySoundAsset[];
  sfx: StorySoundAsset[];
  soundtrack: StorySoundAsset[];
}

function isSoundTrack(value: unknown): value is StorySoundAsset {
  if (!value || typeof value !== "object") return false;
  const track = value as Record<string, unknown>;
  return (
    typeof track.name === "string" &&
    typeof track.sizeBytes === "number" &&
    typeof track.url === "string"
  );
}

function formatTime(seconds: number) {
  const safeSeconds = Number.isFinite(seconds) ? Math.max(0, seconds) : 0;
  const minutes = Math.floor(safeSeconds / 60);
  const remainingSeconds = Math.floor(safeSeconds % 60);
  return `${String(minutes).padStart(2, "0")}:${String(remainingSeconds).padStart(2, "0")}`;
}

function formatFileSize(sizeBytes: number) {
  if (sizeBytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(sizeBytes / 1024))} KB`;
  }
  return `${(sizeBytes / (1024 * 1024)).toFixed(1)} MB`;
}

function setSoundAssetDragImage(
  event: ReactDragEvent<HTMLElement>,
  track: StorySoundAsset,
) {
  const preview = document.createElement("div");
  Object.assign(preview.style, {
    position: "fixed",
    left: "-10000px",
    top: "-10000px",
    display: "flex",
    alignItems: "center",
    gap: "12px",
    boxSizing: "border-box",
    width: "260px",
    padding: "6px 10px",
    border: "1px solid rgba(255, 255, 255, 0.24)",
    borderRadius: "6px",
    background: "rgba(35, 35, 35, 0.96)",
    color: "#fff",
    boxShadow: "0 4px 12px rgba(0, 0, 0, 0.28)",
    font: "12px sans-serif",
    pointerEvents: "none",
    whiteSpace: "nowrap",
  });

  const name = document.createElement("span");
  name.textContent = track.name;
  Object.assign(name.style, {
    flex: "1",
    minWidth: "0",
    overflow: "hidden",
    textOverflow: "ellipsis",
  });
  const size = document.createElement("span");
  size.textContent = formatFileSize(track.sizeBytes);
  size.style.opacity = "0.75";
  preview.append(name, size);
  document.body.appendChild(preview);
  event.dataTransfer.setDragImage(preview, 14, 16);
  window.setTimeout(() => preview.remove(), 0);
}

function StorySoundPanel() {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [category, setCategory] = useState<SoundCategory>("music");
  const [library, setLibrary] = useState<SoundLibrary>({
    music: [],
    sfx: [],
    soundtrack: [],
  });
  const [selectedTrack, setSelectedTrack] = useState<StorySoundAsset | null>(
    null,
  );
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [playbackError, setPlaybackError] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;

    const loadLibrary = async () => {
      setIsLoading(true);
      setLoadError(null);
      try {
        const response = await fetch("/api/story-sound-library");
        const data: unknown = await response.json();
        if (!response.ok) {
          const message =
            data && typeof data === "object" && "error" in data
              ? String(data.error)
              : "Không thể tải thư viện audio.";
          throw new Error(message);
        }
        if (
          !data ||
          typeof data !== "object" ||
          !("music" in data) ||
          !("sfx" in data) ||
          !("soundtrack" in data) ||
          !Array.isArray(data.music) ||
          !Array.isArray(data.sfx) ||
          !Array.isArray(data.soundtrack) ||
          !data.music.every(isSoundTrack) ||
          !data.sfx.every(isSoundTrack) ||
          !data.soundtrack.every(isSoundTrack)
        ) {
          throw new Error("Dữ liệu thư viện audio không hợp lệ.");
        }
        if (!cancelled) {
          setLibrary({
            music: data.music,
            sfx: data.sfx,
            soundtrack: data.soundtrack,
          });
        }
      } catch (error: unknown) {
        if (!cancelled) {
          setLoadError(
            error instanceof Error
              ? error.message
              : "Không thể tải thư viện audio.",
          );
        }
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    };

    void loadLibrary();
    return () => {
      cancelled = true;
      audioRef.current?.pause();
    };
  }, [reloadKey]);

  const tracks = library[category];

  const selectTrack = (track: StorySoundAsset) => {
    const audio = audioRef.current;
    if (!audio) return;
    setPlaybackError(null);
    setSelectedTrack(track);
    setCurrentTime(0);
    setDuration(0);
    setIsPlaying(false);
    audio.pause();
    audio.src = track.url;
    audio.load();
    void audio.play().catch((error: unknown) => {
      setPlaybackError(
        error instanceof Error ? error.message : "Không thể phát audio này.",
      );
    });
  };

  const handleCategoryChange = (nextCategory: SoundCategory) => {
    if (nextCategory === category) return;
    audioRef.current?.pause();
    setCategory(nextCategory);
    setSelectedTrack(null);
    setCurrentTime(0);
    setDuration(0);
    setPlaybackError(null);
  };

  const togglePlayback = () => {
    const audio = audioRef.current;
    if (!audio || !selectedTrack) return;
    if (audio.paused) {
      void audio.play().catch((error: unknown) => {
        setPlaybackError(
          error instanceof Error ? error.message : "Không thể phát audio này.",
        );
      });
    } else {
      audio.pause();
    }
  };

  return (
    <Paper
      variant="outlined"
      sx={{
        flex: 1,
        height: "100%",
        minWidth: 0,
        minHeight: 0,
        display: "grid",
        gridTemplateColumns: "120px minmax(0, 1fr)",
        overflow: "hidden",
      }}
    >
      <Box
        component="nav"
        aria-label="Loại audio"
        sx={{
          minWidth: 0,
          p: 1,
          borderRight: 1,
          borderColor: "divider",
        }}
      >
        <ListItemButton
          selected={category === "music"}
          onClick={() => handleCategoryChange("music")}
          sx={{ borderRadius: 1, px: 1, mb: 0.5 }}
        >
          <Music2 size={16} />
          <Typography variant="body2" sx={{ ml: 1 }}>
            Background
          </Typography>
        </ListItemButton>
        <ListItemButton
          selected={category === "sfx"}
          onClick={() => handleCategoryChange("sfx")}
          sx={{ borderRadius: 1, px: 1 }}
        >
          <AudioLines size={16} />
          <Typography variant="body2" sx={{ ml: 1 }}>
            SoundFX
          </Typography>
        </ListItemButton>
        <ListItemButton
          selected={category === "soundtrack"}
          onClick={() => handleCategoryChange("soundtrack")}
          sx={{ borderRadius: 1, px: 1 }}
        >
          <AudioLines size={16} />
          <Typography variant="body2" sx={{ ml: 1 }}>
            Sound Track
          </Typography>
        </ListItemButton>
      </Box>

      <Box
        sx={{
          minWidth: 0,
          minHeight: 0,
          display: "flex",
          flexDirection: "column",
        }}
      >
        <Box sx={{ p: 1.5, flexShrink: 0 }}>
          <Typography variant="subtitle2" sx={{ fontWeight: 700 }} noWrap>
            {selectedTrack?.name ?? "Chọn audio để nghe thử"}
          </Typography>
          <Box sx={{ display: "flex", alignItems: "center", gap: 1, mt: 1 }}>
            <IconButton
              size="small"
              aria-label={isPlaying ? "Tạm dừng audio" : "Phát audio"}
              disabled={!selectedTrack}
              onClick={togglePlayback}
            >
              {isPlaying ? <Pause size={17} /> : <Play size={17} />}
            </IconButton>
            <Slider
              size="small"
              min={0}
              max={Math.max(duration, 0.1)}
              step={0.01}
              value={Math.min(currentTime, duration || 0)}
              aria-label="Vị trí phát audio"
              disabled={!selectedTrack || duration <= 0}
              onChange={(_, value) => {
                if (typeof value === "number") setCurrentTime(value);
              }}
              onChangeCommitted={(_, value) => {
                if (typeof value !== "number" || !audioRef.current) return;
                audioRef.current.currentTime = value;
              }}
            />
            <Typography
              variant="caption"
              color="text.secondary"
              sx={{ whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" }}
            >
              {formatTime(currentTime)} / {formatTime(duration)}
            </Typography>
          </Box>
          {playbackError && (
            <Alert severity="error" sx={{ mt: 1 }}>
              {playbackError}
            </Alert>
          )}
          <audio
            ref={audioRef}
            preload="metadata"
            onPlay={() => setIsPlaying(true)}
            onPause={() => setIsPlaying(false)}
            onTimeUpdate={(event) =>
              setCurrentTime(event.currentTarget.currentTime)
            }
            onLoadedMetadata={(event) => {
              const audioDuration = event.currentTarget.duration;
              setDuration(Number.isFinite(audioDuration) ? audioDuration : 0);
            }}
            onEnded={() => {
              setIsPlaying(false);
              setCurrentTime(duration);
            }}
            onError={() => setPlaybackError("Không thể đọc file audio này.")}
          />
        </Box>
        <Divider />
        <Box
          sx={{
            px: 1.5,
            py: 1,
            minHeight: 0,
            flex: 1,
            display: "flex",
            flexDirection: "column",
            overflowY: "auto",
          }}
        >
          <Box
            sx={{
              mb: 0.75,
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
            }}
          >
            <Typography variant="caption" color="text.secondary">
              {category === "music" ? "Background" : "SoundFX"} ·{" "}
              {tracks.length} file
            </Typography>
            <IconButton
              size="small"
              aria-label="Tải lại danh sách audio"
              title="Tải lại danh sách audio"
              onClick={() => setReloadKey((current) => current + 1)}
            >
              <RefreshCw size={15} />
            </IconButton>
          </Box>
          {isLoading ? (
            <Box sx={{ flex: 1, display: "grid", placeItems: "center" }}>
              <CircularProgress size={24} />
            </Box>
          ) : loadError ? (
            <Alert severity="error">{loadError}</Alert>
          ) : tracks.length === 0 ? (
            <Typography variant="body2" color="text.secondary" sx={{ py: 2 }}>
              Chưa có file audio trong thư mục này.
            </Typography>
          ) : (
            <Box sx={{ display: "flex", flexDirection: "column", gap: 0.5 }}>
              {tracks.map((track) => (
                <ListItemButton
                  key={track.url}
                  selected={selectedTrack?.url === track.url}
                  onClick={() => selectTrack(track)}
                  draggable
                  onDragStart={(event) => {
                    event.dataTransfer.effectAllowed = "copy";
                    event.dataTransfer.setData(
                      "application/x-story-sound-asset",
                      JSON.stringify(track),
                    );
                    setSoundAssetDragImage(event, track);
                  }}
                  sx={{
                    minWidth: 0,
                    minHeight: 30,
                    height: 30,
                    borderRadius: 1,
                    px: 1,
                    py: 0,
                    cursor: "grab",
                  }}
                >
                  <Box
                    sx={{
                      width: "100%",
                      minWidth: 0,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 1,
                    }}
                  >
                    <ListItemText
                      disableTypography
                      sx={{ minWidth: 0, my: 0 }}
                      primary={
                        <Typography variant="body2" noWrap>
                          {track.name}
                        </Typography>
                      }
                    />
                    <Typography
                      variant="caption"
                      color="text.secondary"
                      sx={{ flexShrink: 0, whiteSpace: "nowrap" }}
                    >
                      {formatFileSize(track.sizeBytes)}
                    </Typography>
                  </Box>
                </ListItemButton>
              ))}
            </Box>
          )}
        </Box>
      </Box>
    </Paper>
  );
}

export default memo(StorySoundPanel);
