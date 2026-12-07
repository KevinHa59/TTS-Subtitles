import { useState } from "react";
import {
  Alert,
  Box,
  Button,
  Checkbox,
  FormControlLabel,
  LinearProgress,
  Popover,
  Typography,
} from "@mui/material";
import type { StoryTimelineCue } from "../storyTimelineUtils";
import type { VoiceEffectPreset } from "../../VoiceEffects/VoiceEffectsPage";

interface StoryPasteStylesPopoverProps {
  anchorEl: HTMLElement;
  preset: VoiceEffectPreset;
  cues: StoryTimelineCue[];
  onClose: () => void;
  onApply: (
    cueIds: string[],
    preset: VoiceEffectPreset,
    onProgress: (completed: number, total: number) => void,
  ) => Promise<void>;
}

export default function StoryPasteStylesPopover({
  anchorEl,
  preset,
  cues,
  onClose,
  onApply,
}: StoryPasteStylesPopoverProps) {
  const [soundFxSelected, setSoundFxSelected] = useState(true);
  const [isApplying, setIsApplying] = useState(false);
  const [progress, setProgress] = useState({ completed: 0, total: cues.length });
  const [error, setError] = useState("");

  const handleApply = async () => {
    if (!soundFxSelected || isApplying) return;
    setIsApplying(true);
    setError("");
    try {
      await onApply(cues.map((cue) => cue.id), preset, (completed, total) =>
        setProgress({ completed, total }),
      );
      onClose();
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Không thể áp dụng style cho các cue đã chọn.",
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
            width: 320,
            maxWidth: "calc(100vw - 24px)",
            p: 2,
          },
        },
      }}
    >
      <Box sx={{ display: "flex", flexDirection: "column", gap: 1 }}>
        <Typography variant="subtitle2">Paste Styles</Typography>
        <Typography variant="caption" color="text.secondary">
          Style nguồn: {preset.name} · {cues.length} cue đích
        </Typography>
        <FormControlLabel
          control={
            <Checkbox
              checked={soundFxSelected}
              disabled={isApplying}
              onChange={(event) => setSoundFxSelected(event.target.checked)}
            />
          }
          label="Sound FX"
        />
        {isApplying && (
          <Box>
            <Typography variant="caption" color="text.secondary">
              Đang áp dụng {progress.completed}/{progress.total}
            </Typography>
            <LinearProgress
              variant="determinate"
              value={
                progress.total
                  ? (progress.completed / progress.total) * 100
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
            disabled={!soundFxSelected || isApplying || cues.length === 0}
            onClick={() => void handleApply()}
          >
            Áp dụng
          </Button>
        </Box>
      </Box>
    </Popover>
  );
}
