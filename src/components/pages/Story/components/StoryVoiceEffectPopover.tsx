import { useEffect, useMemo, useRef, useState } from "react";
import {
  Alert,
  Box,
  Button,
  CircularProgress,
  LinearProgress,
  Paper,
  Popover,
  Typography,
} from "@mui/material";
import type { StoryTimelineCue } from "../storyTimelineUtils";
import type {
  VoiceEffectPreset,
  VoiceEffectSettings,
} from "../../VoiceEffects/VoiceEffectsPage";
import { encodeAudioBufferAsWav } from "../../../../utils/audioBufferToWav";

type RenderVoiceEffectAudio = (
  sourceBuffer: AudioBuffer,
  settings: VoiceEffectSettings,
) => Promise<AudioBuffer>;

interface StoryVoiceEffectPopoverProps {
  anchorEl: HTMLElement;
  cues: StoryTimelineCue[];
  onClose: () => void;
  onApply: (
    cueIds: string[],
    preset: VoiceEffectPreset,
    onProgress: (completed: number, total: number) => void,
  ) => Promise<void>;
}

function getOriginalAudioUrl(url: string) {
  const originalUrl = new URL(url, window.location.origin);
  originalUrl.searchParams.set("source", "1");
  return `${originalUrl.pathname}${originalUrl.search}${originalUrl.hash}`;
}

export default function StoryVoiceEffectPopover({
  anchorEl,
  cues,
  onClose,
  onApply,
}: StoryVoiceEffectPopoverProps) {
  const sampleCue = cues[0];
  const sampleAudioUrl = useMemo(
    () => (sampleCue?.audioUrl ? getOriginalAudioUrl(sampleCue.audioUrl) : ""),
    [sampleCue?.audioUrl],
  );
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const previewUrlRef = useRef("");
  const previewRequestRef = useRef(0);
  const [presets, setPresets] = useState<VoiceEffectPreset[]>([]);
  const [renderAudio, setRenderAudio] = useState<RenderVoiceEffectAudio | null>(
    null,
  );
  const [selectedPreset, setSelectedPreset] = useState<VoiceEffectPreset | null>(
    null,
  );
  const [isLoadingPresets, setIsLoadingPresets] = useState(true);
  const [isPreviewing, setIsPreviewing] = useState(false);
  const [isApplying, setIsApplying] = useState(false);
  const [applyProgress, setApplyProgress] = useState({ completed: 0, total: 0 });
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    import("../../VoiceEffects/VoiceEffectsPage")
      .then((module) => {
        if (!active) return;
        setPresets(module.readVoiceEffectPresets());
        setRenderAudio(() => module.renderVoiceEffectAudio);
      })
      .catch((cause: unknown) => {
        if (active) {
          setError(
            cause instanceof Error
              ? cause.message
              : "Không tải được preset hiệu ứng.",
          );
        }
      })
      .finally(() => {
        if (active) setIsLoadingPresets(false);
      });

    return () => {
      active = false;
      previewRequestRef.current += 1;
      audioRef.current?.pause();
      audioRef.current?.removeAttribute("src");
      audioRef.current?.load();
      if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
    };
  }, []);

  const playPresetPreview = async (preset: VoiceEffectPreset) => {
    if (!sampleAudioUrl || !renderAudio) return;
    const requestId = previewRequestRef.current + 1;
    previewRequestRef.current = requestId;
    setSelectedPreset(preset);
    setIsPreviewing(true);
    setError("");

    try {
      const response = await fetch(sampleAudioUrl);
      if (!response.ok) {
        throw new Error("Không tải được audio gốc để xem trước.");
      }
      const audioBytes = await response.arrayBuffer();
      const audioContext = new AudioContext();
      let rendered: AudioBuffer;
      try {
        const sourceBuffer = await audioContext.decodeAudioData(audioBytes.slice(0));
        rendered = await renderAudio(sourceBuffer, preset.settings);
      } finally {
        await audioContext.close();
      }
      if (previewRequestRef.current !== requestId) return;

      const url = URL.createObjectURL(encodeAudioBufferAsWav(rendered));
      if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = url;
      if (audioRef.current) {
        audioRef.current.src = url;
        audioRef.current.currentTime = 0;
        await audioRef.current.play();
      }
    } catch (cause) {
      if (previewRequestRef.current === requestId) {
        setError(
          cause instanceof Error
            ? cause.message
            : "Không thể phát audio xem trước với FX.",
        );
      }
    } finally {
      if (previewRequestRef.current === requestId) setIsPreviewing(false);
    }
  };

  const handleApply = async () => {
    if (!selectedPreset || isApplying) return;
    audioRef.current?.pause();
    setIsApplying(true);
    setError("");
    setApplyProgress({ completed: 0, total: cues.length });
    try {
      await onApply(
        cues.map((cue) => cue.id),
        selectedPreset,
        (completed, total) => setApplyProgress({ completed, total }),
      );
      onClose();
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Không thể áp dụng hiệu ứng cho các cue đã chọn.",
      );
    } finally {
      setIsApplying(false);
    }
  };

  return (
    <Popover
      open
      anchorEl={anchorEl}
      onClose={() => {
        if (!isApplying) onClose();
      }}
      anchorOrigin={{ vertical: "bottom", horizontal: "left" }}
      transformOrigin={{ vertical: "top", horizontal: "left" }}
      slotProps={{
        paper: {
          sx: {
            width: 400,
            maxWidth: "calc(100vw - 24px)",
            p: 2,
          },
        },
      }}
    >
      <Box sx={{ display: "flex", flexDirection: "column", gap: 1.5 }}>
        <Box>
          <Typography variant="subtitle2">Sound FX</Typography>
          <Typography variant="caption" color="text.secondary">
            Sample: {sampleCue?.text || "Không có cue được chọn"}
          </Typography>
          <audio
            key={sampleCue?.id}
            ref={audioRef}
            controls
            preload="metadata"
            src={sampleAudioUrl}
            style={{ display: "block", width: "100%", height: 36, marginTop: 8 }}
          />
        </Box>

        <Typography variant="caption" color="text.secondary">
          Chọn preset để nghe thử trên audio gốc:
        </Typography>
        {isLoadingPresets ? (
          <Box sx={{ display: "grid", placeItems: "center", py: 2 }}>
            <CircularProgress size={22} />
          </Box>
        ) : presets.length ? (
          <Box
            sx={{
              display: "grid",
              gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
              gap: 1,
              maxHeight: 220,
              overflowY: "auto",
            }}
          >
            {presets.map((preset) => (
              <Paper
                key={preset.id}
                component="button"
                type="button"
                variant="outlined"
                disabled={isPreviewing || isApplying}
                onClick={() => void playPresetPreview(preset)}
                sx={{
                  px: 1.25,
                  py: 1,
                  textAlign: "left",
                  cursor: "pointer",
                  borderColor:
                    selectedPreset?.id === preset.id
                      ? "primary.main"
                      : "divider",
                  bgcolor:
                    selectedPreset?.id === preset.id
                      ? "action.selected"
                      : "background.paper",
                }}
              >
                <Typography variant="body2" noWrap>
                  {preset.name}
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  {preset.builtIn ? "Mặc định" : "Tùy chỉnh"}
                </Typography>
              </Paper>
            ))}
          </Box>
        ) : (
          <Typography variant="body2" color="text.secondary">
            Chưa có preset hiệu ứng.
          </Typography>
        )}

        {isPreviewing && <LinearProgress />}
        {isApplying && (
          <Box>
            <Typography variant="caption" color="text.secondary">
              Đang áp dụng FX {applyProgress.completed}/{applyProgress.total}
            </Typography>
            <LinearProgress
              variant="determinate"
              value={
                applyProgress.total
                  ? (applyProgress.completed / applyProgress.total) * 100
                  : 0
              }
            />
          </Box>
        )}
        {error && <Alert severity="error">{error}</Alert>}
        <Box sx={{ display: "flex", justifyContent: "flex-end", gap: 1 }}>
          <Button size="small" disabled={isApplying} onClick={onClose}>
            Hủy
          </Button>
          <Button
            size="small"
            variant="contained"
            disabled={!selectedPreset || isPreviewing || isApplying}
            onClick={() => void handleApply()}
          >
            Áp dụng cho {cues.length} cue
          </Button>
        </Box>
      </Box>
    </Popover>
  );
}
