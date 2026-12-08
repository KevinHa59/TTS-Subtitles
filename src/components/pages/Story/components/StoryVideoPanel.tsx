import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
  type ReactNode,
} from "react";
import {
  Alert,
  Box,
  Button,
  Checkbox,
  FormControl,
  FormControlLabel,
  MenuItem,
  Paper,
  Slider,
  Tab,
  Tabs,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
  Select,
  IconButton,
} from "@mui/material";
import { AudioLines, Captions, ImagePlus, Type, X } from "lucide-react";
import type {
  StorySubtitleEffect,
  StorySubtitleFx,
  StoryMasterAudio,
  StoryVideoLayer,
  StoryVideoLayerType,
  StoryVideoEffect,
  StoryVideoEffectType,
  StoryVideoWaveStyle,
  StoryVideoOutlineStyle,
  StoryVideoBackgroundEffects,
  StoryVideoTextAlign,
  StoryVideoTextStyle,
} from "../../../../types/story";

export type StoryVideoStyleTarget =
  | "text"
  | "subtitleCommon"
  | "subtitleContent"
  | "subtitleCharacter";

export const DEFAULT_STORY_SUBTITLE_FX: StorySubtitleFx = {
  inDuration: 0.4,
  outDuration: 0.4,
  inEffect: "none",
  outEffect: "none",
};

export const DEFAULT_STORY_VIDEO_BACKGROUND_EFFECTS: StoryVideoBackgroundEffects = {
  brightness: 0,
  contrast: 1,
  saturation: 1,
  gamma: 1,
  noise: 0,
  vignette: 0,
};

export const DEFAULT_STORY_VIDEO_WAVE_STYLE: StoryVideoWaveStyle = {
  visualization: "waveform",
  display: "bars",
  amplitudeScale: "linear",
  frequencyScale: "linear",
  drawMode: "scale",
  splitChannels: false,
  color: "#a78bfa",
  accentColor: "#f472b6",
  opacity: 100,
  barCount: 48,
  amplitude: 1,
  glow: 0,
};

export const DEFAULT_STORY_VIDEO_TEXT_STYLE: StoryVideoTextStyle = {
  fontFamily: "system-ui",
  fontSize: 48,
  bold: true,
  italic: false,
  underline: false,
  color: "#ffffff",
  textOutlineSize: 0,
  textOutlineColor: "#000000",
  backgroundColor: "#000000",
  backgroundAlpha: 0,
  backgroundRadius: 0,
  backgroundBlur: 0,
  paddingX: 8,
  paddingY: 4,
  outlineSize: 0,
  outlineStyle: "solid",
  outlineColor: "#000000",
  outlineEndColor: "#ff5fa2",
  align: "center",
  rotation: 0,
};

export const DEFAULT_STORY_SUBTITLE_COMMON_STYLE: StoryVideoTextStyle = {
  ...DEFAULT_STORY_VIDEO_TEXT_STYLE,
  backgroundColor: "#020617",
  backgroundAlpha: 78,
  paddingX: 20,
  paddingY: 12,
};

export const DEFAULT_STORY_SUBTITLE_CONTENT_STYLE: StoryVideoTextStyle = {
  ...DEFAULT_STORY_VIDEO_TEXT_STYLE,
  fontSize: 43,
  bold: false,
  color: "#f8fafc",
};

export const DEFAULT_STORY_SUBTITLE_CHARACTER_STYLE: StoryVideoTextStyle = {
  ...DEFAULT_STORY_VIDEO_TEXT_STYLE,
  fontSize: 25,
  color: "#f9a8d4",
  backgroundAlpha: 0,
};

export const STORY_VIDEO_COMPONENT_TRANSFER_TYPE =
  "application/x-story-video-component";

const fontFamilies = [
  "system-ui",
  "Arial",
  "Roboto",
  "Inter",
  "Georgia",
  "Times New Roman",
  "Courier New",
  "Asimovian",
  "Bangers",
  "Conthrax",
  "Genos",
  "Goldman",
  "Kolker Brush",
  "Lemon Tuesday",
  "Lemonada",
  "Miama",
  "Playball",
  "Protest Revolution",
  "Rajdhani",
  "Science Gothic",
  "Ysabeau",
];

interface StoryVideoPanelProps {
  layers: StoryVideoLayer[];
  selectedTab: string;
  backgroundImageName: string;
  backgroundScale: number;
  backgroundEffects: StoryVideoBackgroundEffects;
  videoEffects: StoryVideoEffect[];
  backgroundError: string;
  timelineMasterAudio?: StoryMasterAudio;
  isLoadingMasterWaveform: boolean;
  masterWaveformError: string | null;
  onSelectTab: (tab: string) => void;
  onBackgroundFile: (file: File) => void;
  onBackgroundScaleChange: (scale: number) => void;
  onBackgroundEffectsChange: (
    effects: Partial<StoryVideoBackgroundEffects>,
  ) => void;
  onAddVideoEffect: (type: StoryVideoEffectType) => void;
  onRemoveVideoEffect: (id: string) => void;
  onUpdateVideoEffect: (id: string, intensity: number) => void;
  onAddLayer: (type: StoryVideoLayerType) => void;
  onDeleteLayer: (id: string) => void;
  onUpdateLayerText: (
    id: string,
    text: string,
    shouldCommit?: boolean,
  ) => void;
  onUpdateLayerStyle: (
    id: string,
    style: Partial<StoryVideoTextStyle>,
    target: StoryVideoStyleTarget,
    shouldCommit?: boolean,
  ) => void;
  onUpdateSubtitleFx: (
    id: string,
    fx: Partial<StorySubtitleFx>,
    shouldCommit?: boolean,
  ) => void;
  onUpdateWaveStyle: (
    id: string,
    style: Partial<StoryVideoWaveStyle>,
    shouldCommit?: boolean,
  ) => void;
  onUpdateLayerScale: (
    id: string,
    scale: { scaleX: number; scaleY: number },
  ) => void;
  onCommitChanges: () => void;
}

const videoComponents: Array<{
  type: StoryVideoLayerType;
  label: string;
  icon: ReactNode;
}> = [
  { type: "text", label: "Text", icon: <Type size={16} /> },
  { type: "subtitle", label: "Subtitle", icon: <Captions size={16} /> },
  { type: "wave", label: "Wave Visualize", icon: <AudioLines size={16} /> },
];

const videoEffectCatalog: Array<{
  type: StoryVideoEffectType;
  label: string;
  description: string;
}> = [
  {
    type: "vhs",
    label: "VHS",
    description: "Preset tổng hợp: eq, noise, chromashift, scanlines và jitter",
  },
  {
    type: "flicker",
    label: "Flicker · Đèn chập chờn",
    description: "Độ sáng nhấp nháy ngẫu nhiên theo thời gian",
  },
  { type: "eq", label: "EQ màu", description: "FFmpeg eq: sáng, tương phản, bão hòa" },
  { type: "hue", label: "Hue", description: "FFmpeg hue: xoay sắc độ màu" },
  { type: "noise", label: "Noise", description: "FFmpeg noise: hạt nhiễu" },
  {
    type: "chromashift",
    label: "Chroma Shift",
    description: "FFmpeg chromashift: lệch sắc độ RGB",
  },
  {
    type: "scanlines",
    label: "Scanlines",
    description: "Các dòng quét kiểu màn hình CRT",
  },
  { type: "gblur", label: "Gaussian Blur", description: "FFmpeg gblur: làm mờ" },
  { type: "unsharp", label: "Sharpen", description: "FFmpeg unsharp: tăng nét" },
  {
    type: "vignette",
    label: "Vignette",
    description: "FFmpeg vignette: tối góc hình",
  },
  {
    type: "grayscale",
    label: "Grayscale",
    description: "FFmpeg hue: chuyển ảnh sang đơn sắc",
  },
  { type: "negate", label: "Negate", description: "FFmpeg negate: đảo màu" },
  { type: "hflip", label: "Lật ngang", description: "FFmpeg hflip" },
  { type: "vflip", label: "Lật dọc", description: "FFmpeg vflip" },
];

function CommitSlider({
  label,
  value,
  min,
  max,
  step,
  ariaLabel,
  formatValue,
  onCommit,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  ariaLabel: string;
  formatValue: (value: number) => string;
  onCommit: (value: number) => void;
}) {
  const [draftValue, setDraftValue] = useState(value);

  useEffect(() => setDraftValue(value), [value]);

  return (
    <Box
      sx={{
        display: "grid",
        gridTemplateColumns: "84px minmax(0, 1fr) 42px",
        alignItems: "center",
        gap: 0.75,
      }}
    >
      <Typography variant="caption" color="text.secondary">
        {label}
      </Typography>
      <Slider
        size="small"
        min={min}
        max={max}
        step={step}
        value={draftValue}
        onChange={(_, nextValue) =>
          setDraftValue(Array.isArray(nextValue) ? nextValue[0] : nextValue)
        }
        onChangeCommitted={(_, nextValue) => {
          const committedValue = Array.isArray(nextValue)
            ? nextValue[0]
            : nextValue;
          setDraftValue(committedValue);
          onCommit(committedValue);
        }}
        aria-label={ariaLabel}
      />
      <Typography
        variant="caption"
        color="text.secondary"
        sx={{ textAlign: "right" }}
      >
        {formatValue(draftValue)}
      </Typography>
    </Box>
  );
}

function TextStyleEditor({
  style,
  onChange,
  onCommit,
  section = "all",
  showBackgroundBlur = false,
  showTextOutline = false,
}: {
  style: StoryVideoTextStyle;
  onChange: (
    style: Partial<StoryVideoTextStyle>,
    shouldCommit?: boolean,
  ) => void;
  onCommit: () => void;
  section?: "all" | "font" | "common";
  showBackgroundBlur?: boolean;
  showTextOutline?: boolean;
}) {
  const controlSx = {
    "& .MuiInputBase-root": { minHeight: 30, fontSize: "0.72rem" },
    "& .MuiSelect-select": { py: 0.5, px: 0.75 },
    "& .MuiSvgIcon-root": { fontSize: 18 },
  };
  const updateNumber = (
    event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>,
    field: "paddingX" | "paddingY" | "outlineSize" | "textOutlineSize",
    maximum: number,
  ) => {
    const number = Number(event.target.value);
    onChange(
      {
        [field]: Math.max(
          0,
          Math.min(maximum, Number.isFinite(number) ? number : 0),
        ),
      },
      false,
    );
  };

  return (
    <Box sx={{ display: "flex", flexDirection: "column", gap: 1 }}>
      {section !== "common" && (
      <Box
        sx={{
          display: "grid",
          gridTemplateColumns: "minmax(0, 1fr) 66px",
          gap: 0.75,
        }}
      >
        <Box sx={{ minWidth: 0 }}>
          <Typography variant="caption" color="text.secondary">
            Font
          </Typography>
          <FormControl fullWidth size="small" sx={controlSx}>
            <Select
              value={style.fontFamily}
              onChange={(event) =>
                onChange({ fontFamily: String(event.target.value) })
              }
              inputProps={{ "aria-label": "Font chữ" }}
              renderValue={(value) => (
                <Box
                  component="span"
                  sx={{
                    display: "block",
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    whiteSpace: "nowrap",
                    fontFamily: value,
                  }}
                >
                  {value}
                </Box>
              )}
            >
              {fontFamilies.map((fontFamily) => (
                <MenuItem
                  key={fontFamily}
                  value={fontFamily}
                  sx={{ minHeight: 30, fontSize: "0.75rem", fontFamily }}
                >
                  {fontFamily}
                </MenuItem>
              ))}
            </Select>
          </FormControl>
        </Box>
        <Box>
          <Typography variant="caption" color="text.secondary">
            Font size
          </Typography>
          <FormControl fullWidth size="small" sx={controlSx}>
            <Select
              value={style.fontSize}
              onChange={(event) =>
                onChange({ fontSize: Number(event.target.value) })
              }
              inputProps={{ "aria-label": "Cỡ chữ" }}
            >
              {Array.from({ length: 68 }, (_, index) => index + 5).map(
                (fontSize) => (
                  <MenuItem
                    key={fontSize}
                    value={fontSize}
                    sx={{ minHeight: 28, fontSize: "0.75rem" }}
                  >
                    {fontSize}
                  </MenuItem>
                ),
              )}
            </Select>
          </FormControl>
        </Box>
      </Box>
      )}

      {section !== "common" && showTextOutline && (
        <Box>
          <Typography variant="caption" color="text.secondary">
            Text outline
          </Typography>
          <Box
            sx={{
              display: "grid",
              gridTemplateColumns: "1fr 34px",
              alignItems: "center",
              gap: 0.75,
            }}
          >
            <TextField
              size="small"
              type="number"
              value={style.textOutlineSize}
              onChange={(event) =>
                updateNumber(event, "textOutlineSize", 20)
              }
              onBlur={onCommit}
              slotProps={{ htmlInput: { "aria-label": "Text outline size" } }}
              sx={controlSx}
            />
            <Box
              component="input"
              type="color"
              value={style.textOutlineColor}
              aria-label="Text outline color"
              onChange={(event: ChangeEvent<HTMLInputElement>) =>
                onChange({ textOutlineColor: event.target.value }, false)
              }
              onBlur={onCommit}
              sx={{
                width: 34,
                height: 25,
                p: 0.25,
                border: 1,
                borderColor: "divider",
                bgcolor: "transparent",
                cursor: "pointer",
              }}
            />
          </Box>
        </Box>
      )}

      {section !== "common" && (
      <Box sx={{ display: "flex", alignItems: "center", gap: 0.5 }}>
        <Typography variant="caption" color="text.secondary" sx={{ mr: "auto" }}>
          Font style
        </Typography>
        <ToggleButton
          value="bold"
          selected={style.bold}
          aria-label="Bold"
          onClick={() => onChange({ bold: !style.bold })}
          sx={{ width: 30, height: 28, p: 0, fontWeight: 800 }}
        >
          B
        </ToggleButton>
        <ToggleButton
          value="italic"
          selected={style.italic}
          aria-label="Italic"
          onClick={() => onChange({ italic: !style.italic })}
          sx={{ width: 30, height: 28, p: 0, fontStyle: "italic" }}
        >
          I
        </ToggleButton>
        <ToggleButton
          value="underline"
          selected={style.underline}
          aria-label="Underline"
          onClick={() => onChange({ underline: !style.underline })}
          sx={{ width: 30, height: 28, p: 0, textDecoration: "underline" }}
        >
          U
        </ToggleButton>
      </Box>
      )}

      {section !== "common" && (
      <Box
        sx={{
          display: "grid",
          gridTemplateColumns: "minmax(0, 1fr) 34px",
          alignItems: "center",
          gap: 0.75,
        }}
      >
        <Typography variant="caption" color="text.secondary">
          Font color
        </Typography>
        <Box
          component="input"
          type="color"
          value={style.color}
          aria-label="Màu chữ"
          onChange={(event: ChangeEvent<HTMLInputElement>) =>
            onChange({ color: event.target.value }, false)
          }
          onBlur={onCommit}
          sx={{
            width: 34,
            height: 25,
            p: 0.25,
            border: 1,
            borderColor: "divider",
            bgcolor: "transparent",
            cursor: "pointer",
          }}
        />
      </Box>
      )}

      {section !== "font" && (
      <Box>
        <Box sx={{ display: "flex", justifyContent: "space-between" }}>
          <Typography variant="caption" color="text.secondary">
            Background color
          </Typography>
          <Typography variant="caption" color="text.secondary">
            {style.backgroundAlpha}%
          </Typography>
        </Box>
        <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
          <Box
            component="input"
            type="color"
            value={style.backgroundColor}
            aria-label="Màu nền chữ"
            onChange={(event: ChangeEvent<HTMLInputElement>) =>
              onChange({ backgroundColor: event.target.value }, false)
            }
            onBlur={onCommit}
            sx={{
              width: 34,
              height: 25,
              p: 0.25,
              border: 1,
              borderColor: "divider",
              bgcolor: "transparent",
              cursor: "pointer",
              flexShrink: 0,
            }}
          />
          <Slider
            size="small"
            min={0}
            max={100}
            step={1}
            value={style.backgroundAlpha}
            onChange={(_, value) =>
              onChange(
                { backgroundAlpha: Array.isArray(value) ? value[0] : value },
                false,
              )
            }
            onChangeCommitted={onCommit}
            aria-label="Độ mờ nền chữ"
          />
        </Box>
      </Box>
      )}

      {section !== "font" && (
      <Box>
        <Box sx={{ display: "flex", justifyContent: "space-between" }}>
          <Typography variant="caption" color="text.secondary">
            Round
          </Typography>
          <Typography variant="caption" color="text.secondary">
            {style.backgroundRadius}px
          </Typography>
        </Box>
        <Slider
          size="small"
          min={0}
          max={100}
          step={1}
          value={style.backgroundRadius}
          onChange={(_, value) =>
            onChange({
              backgroundRadius: Array.isArray(value) ? value[0] : value,
            }, false)
          }
          onChangeCommitted={onCommit}
          aria-label="Bo góc nền chữ"
        />
      </Box>
      )}
      {section !== "font" && showBackgroundBlur && (
        <Box>
          <Box sx={{ display: "flex", justifyContent: "space-between" }}>
            <Typography variant="caption" color="text.secondary">
              Blur nền
            </Typography>
            <Typography variant="caption" color="text.secondary">
              {style.backgroundBlur}px
            </Typography>
          </Box>
          <Slider
            size="small"
            min={0}
            max={30}
            step={1}
            value={style.backgroundBlur}
            onChange={(_, value) =>
              onChange({
                backgroundBlur: Array.isArray(value) ? value[0] : value,
              }, false)
            }
            onChangeCommitted={onCommit}
            aria-label="Blur nền phụ đề"
          />
        </Box>
      )}

      {section !== "font" && (
      <Box>
        <Typography variant="caption" color="text.secondary">
          Padding · X / Y (px)
        </Typography>
        <Box sx={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 0.75 }}>
          <TextField
            size="small"
            type="number"
            value={style.paddingX}
            onChange={(event) => updateNumber(event, "paddingX", 100)}
            onBlur={onCommit}
            slotProps={{ htmlInput: { "aria-label": "Padding X" } }}
            sx={controlSx}
          />
          <TextField
            size="small"
            type="number"
            value={style.paddingY}
            onChange={(event) => updateNumber(event, "paddingY", 100)}
            onBlur={onCommit}
            slotProps={{ htmlInput: { "aria-label": "Padding Y" } }}
            sx={controlSx}
          />
        </Box>
      </Box>
      )}

      {section !== "font" && (
      <Box>
        <Typography variant="caption" color="text.secondary">
          Border / Outline
        </Typography>
        <Box
          sx={{
            display: "grid",
            gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1.15fr) 34px",
            alignItems: "center",
            gap: 0.5,
          }}
        >
          <Typography variant="caption" color="text.secondary">
            Size px
          </Typography>
          <Typography variant="caption" color="text.secondary">
            Style
          </Typography>
          <Typography variant="caption" color="text.secondary">
            Color
          </Typography>
          <TextField
            size="small"
            type="number"
            value={style.outlineSize}
            onChange={(event) => updateNumber(event, "outlineSize", 20)}
            onBlur={onCommit}
            slotProps={{ htmlInput: { "aria-label": "Độ dày viền" } }}
            sx={controlSx}
          />
          <FormControl size="small" sx={controlSx}>
            <Select
              value={style.outlineStyle}
              onChange={(event) => {
                const outlineStyle = event.target.value;
                if (
                  outlineStyle === "none" ||
                  outlineStyle === "hidden" ||
                  outlineStyle === "solid" ||
                  outlineStyle === "dotted" ||
                  outlineStyle === "dashed" ||
                  outlineStyle === "double" ||
                  outlineStyle === "groove" ||
                  outlineStyle === "ridge" ||
                  outlineStyle === "inset" ||
                  outlineStyle === "outset" ||
                  outlineStyle === "linear-gradient" ||
                  outlineStyle === "radial-gradient"
                ) {
                  onChange({ outlineStyle });
                }
              }}
              inputProps={{ "aria-label": "Kiểu viền" }}
            >
              <MenuItem value="none" sx={{ minHeight: 28, fontSize: "0.72rem" }}>
                None
              </MenuItem>
              <MenuItem value="hidden" sx={{ minHeight: 28, fontSize: "0.72rem" }}>
                Hidden
              </MenuItem>
              <MenuItem value="solid" sx={{ minHeight: 28, fontSize: "0.72rem" }}>
                Solid
              </MenuItem>
              <MenuItem value="dotted" sx={{ minHeight: 28, fontSize: "0.72rem" }}>
                Dot
              </MenuItem>
              <MenuItem value="dashed" sx={{ minHeight: 28, fontSize: "0.72rem" }}>
                Dash
              </MenuItem>
              <MenuItem value="double" sx={{ minHeight: 28, fontSize: "0.72rem" }}>
                Double
              </MenuItem>
              <MenuItem value="groove" sx={{ minHeight: 28, fontSize: "0.72rem" }}>
                Groove
              </MenuItem>
              <MenuItem value="ridge" sx={{ minHeight: 28, fontSize: "0.72rem" }}>
                Ridge
              </MenuItem>
              <MenuItem value="inset" sx={{ minHeight: 28, fontSize: "0.72rem" }}>
                Inset
              </MenuItem>
              <MenuItem value="outset" sx={{ minHeight: 28, fontSize: "0.72rem" }}>
                Outset
              </MenuItem>
              <MenuItem
                value="linear-gradient"
                sx={{ minHeight: 28, fontSize: "0.72rem" }}
              >
                Linear
              </MenuItem>
              <MenuItem
                value="radial-gradient"
                sx={{ minHeight: 28, fontSize: "0.72rem" }}
              >
                Radial
              </MenuItem>
            </Select>
          </FormControl>
          <Box
            component="input"
            type="color"
            value={style.outlineColor}
            aria-label="Màu viền"
            onChange={(event: ChangeEvent<HTMLInputElement>) =>
              onChange({ outlineColor: event.target.value }, false)
            }
            onBlur={onCommit}
            sx={{
              width: 34,
              height: 25,
              p: 0.25,
              border: 1,
              borderColor: "divider",
              bgcolor: "transparent",
              cursor: "pointer",
            }}
          />
        </Box>
        {(style.outlineStyle === "linear-gradient" ||
          style.outlineStyle === "radial-gradient") && (
          <Box
            sx={{
              display: "grid",
              gridTemplateColumns: "minmax(0, 1fr) 34px",
              alignItems: "center",
              gap: 0.75,
              mt: 0.5,
            }}
          >
            <Typography variant="caption" color="text.secondary">
              Gradient end
            </Typography>
            <Box
              component="input"
              type="color"
              value={style.outlineEndColor}
              aria-label="Màu cuối viền gradient"
              onChange={(event: ChangeEvent<HTMLInputElement>) =>
                onChange({ outlineEndColor: event.target.value }, false)
              }
              onBlur={onCommit}
              sx={{
                width: 34,
                height: 25,
                p: 0.25,
                border: 1,
                borderColor: "divider",
                bgcolor: "transparent",
                cursor: "pointer",
              }}
            />
          </Box>
        )}
      </Box>
      )}

      {section !== "common" && (
      <Box>
        <Typography variant="caption" color="text.secondary">
          Align
        </Typography>
        <ToggleButtonGroup
          exclusive
          fullWidth
          size="small"
          value={style.align}
          onChange={(_, value: StoryVideoTextAlign | null) => {
            if (value) onChange({ align: value });
          }}
          aria-label="Căn chỉnh chữ"
          sx={{
            "& .MuiToggleButton-root": {
              height: 28,
              py: 0,
              fontSize: "0.68rem",
              textTransform: "none",
            },
          }}
        >
          <ToggleButton value="left" aria-label="Left">
            Left
          </ToggleButton>
          <ToggleButton value="center" aria-label="Center">
            Center
          </ToggleButton>
          <ToggleButton value="right" aria-label="Right">
            Right
          </ToggleButton>
        </ToggleButtonGroup>
      </Box>
      )}

      {section !== "font" && (
      <Box>
        <Box sx={{ display: "flex", justifyContent: "space-between" }}>
          <Typography variant="caption" color="text.secondary">
            Rotate
          </Typography>
          <Typography variant="caption" color="text.secondary">
            {style.rotation}°
          </Typography>
        </Box>
        <Slider
          size="small"
          min={0}
          max={360}
          step={1}
          value={style.rotation}
          onChange={(_, value) =>
            onChange(
              { rotation: Array.isArray(value) ? value[0] : value },
              false,
            )
          }
          onChangeCommitted={onCommit}
          aria-label="Xoay chữ"
        />
      </Box>
      )}
    </Box>
  );
}

const subtitleEffectOptions: Array<{
  value: StorySubtitleEffect;
  inLabel: string;
  outLabel: string;
}> = [
  { value: "none", inLabel: "None", outLabel: "None" },
  { value: "fade", inLabel: "Fade", outLabel: "Fade" },
  { value: "slide-left", inLabel: "From left", outLabel: "To left" },
  { value: "slide-right", inLabel: "From right", outLabel: "To right" },
  { value: "slide-up", inLabel: "From top", outLabel: "To top" },
  { value: "slide-down", inLabel: "From bottom", outLabel: "To bottom" },
  { value: "zoom-in", inLabel: "Zoom in", outLabel: "Zoom in" },
  { value: "zoom-out", inLabel: "Zoom out", outLabel: "Zoom out" },
];

function isStorySubtitleEffect(value: string): value is StorySubtitleEffect {
  return subtitleEffectOptions.some((option) => option.value === value);
}

function SubtitleFxEditor({
  fx,
  onChange,
  onCommit,
}: {
  fx: StorySubtitleFx;
  onChange: (
    fx: Partial<StorySubtitleFx>,
    shouldCommit?: boolean,
  ) => void;
  onCommit: () => void;
}) {
  return (
    <Box sx={{ display: "flex", flexDirection: "column", gap: 1.5 }}>
      <Box
        sx={{
          display: "grid",
          gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
          gap: 1.5,
        }}
      >
        {(
          [
            { key: "inDuration", label: "In", value: fx.inDuration },
            { key: "outDuration", label: "Out", value: fx.outDuration },
          ] as const
        ).map(({ key, label, value }) => (
          <Box key={key} sx={{ minWidth: 0 }}>
            <Typography variant="caption" color="text.secondary">
              {label} · {value.toFixed(1)}s
            </Typography>
            <Slider
              size="small"
              min={0}
              max={2}
              step={0.1}
              value={value}
              onChange={(_, nextValue) => {
                const duration = Array.isArray(nextValue)
                  ? nextValue[0]
                  : nextValue;
                onChange(
                  key === "inDuration"
                    ? { inDuration: duration }
                    : { outDuration: duration },
                  false,
                );
              }}
              onChangeCommitted={onCommit}
              aria-label={`Thời gian ${label}`}
            />
          </Box>
        ))}
      </Box>
      <Box
        sx={{
          display: "grid",
          gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
          gap: 1,
        }}
      >
        {(["inEffect", "outEffect"] as const).map((key) => (
          <FormControl key={key} size="small" sx={{ minWidth: 0 }}>
            <Typography variant="caption" color="text.secondary">
              {key === "inEffect" ? "Hiệu ứng In" : "Hiệu ứng Out"}
            </Typography>
            <Select
              value={fx[key]}
              onChange={(event) => {
                const effect = String(event.target.value);
                if (!isStorySubtitleEffect(effect)) return;
                onChange(
                  key === "inEffect"
                    ? { inEffect: effect }
                    : { outEffect: effect },
                );
              }}
              sx={{
                "& .MuiSelect-select": {
                  py: 0.5,
                  px: 0.75,
                  fontSize: "0.72rem",
                },
              }}
              inputProps={{
                "aria-label":
                  key === "inEffect" ? "Hiệu ứng In" : "Hiệu ứng Out",
              }}
            >
              {subtitleEffectOptions.map((option) => (
                <MenuItem
                  key={option.value}
                  value={option.value}
                  sx={{ minHeight: 30, fontSize: "0.72rem" }}
                >
                  {key === "inEffect" ? option.inLabel : option.outLabel}
                </MenuItem>
              ))}
            </Select>
          </FormControl>
        ))}
      </Box>
    </Box>
  );
}

export default function StoryVideoPanel({
  layers,
  selectedTab,
  backgroundImageName,
  backgroundScale,
  backgroundEffects,
  videoEffects,
  backgroundError,
  timelineMasterAudio,
  isLoadingMasterWaveform,
  masterWaveformError,
  onSelectTab,
  onBackgroundFile,
  onBackgroundScaleChange,
  onBackgroundEffectsChange,
  onAddVideoEffect,
  onRemoveVideoEffect,
  onUpdateVideoEffect,
  onAddLayer,
  onDeleteLayer,
  onUpdateLayerText,
  onUpdateLayerStyle,
  onUpdateSubtitleFx,
  onUpdateWaveStyle,
  onUpdateLayerScale,
  onCommitChanges,
}: StoryVideoPanelProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [fileError, setFileError] = useState("");
  const [subtitleStyleTab, setSubtitleStyleTab] = useState<
    "common" | "content" | "character" | "fx"
  >("common");
  const selectedLayer = layers.find((layer) => layer.id === selectedTab);
  const selectedTabLabel =
    selectedLayer?.type === "wave"
      ? "Wave Visualize"
      : selectedLayer?.type === "subtitle"
        ? "Subtitle"
        : "Text";
  const backgroundEffectControls: Array<{
    key: keyof StoryVideoBackgroundEffects;
    label: string;
    min: number;
    max: number;
    step: number;
    formatValue: (value: number) => string;
  }> = [
    {
      key: "brightness",
      label: "Độ sáng",
      min: -1,
      max: 1,
      step: 0.01,
      formatValue: (value) => value.toFixed(2),
    },
    {
      key: "contrast",
      label: "Tương phản",
      min: 0,
      max: 2,
      step: 0.01,
      formatValue: (value) => `${value.toFixed(2)}×`,
    },
    {
      key: "saturation",
      label: "Bão hòa",
      min: 0,
      max: 3,
      step: 0.01,
      formatValue: (value) => `${value.toFixed(2)}×`,
    },
    {
      key: "gamma",
      label: "Gamma",
      min: 0.1,
      max: 3,
      step: 0.01,
      formatValue: (value) => value.toFixed(2),
    },
    {
      key: "noise",
      label: "Hạt nhiễu",
      min: 0,
      max: 100,
      step: 1,
      formatValue: (value) => `${Math.round(value)}%`,
    },
    {
      key: "vignette",
      label: "Vignette",
      min: 0,
      max: 1,
      step: 0.01,
      formatValue: (value) => `${Math.round(value * 100)}%`,
    },
  ];

  const acceptBackgroundFile = (file?: File) => {
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setFileError("Chỉ hỗ trợ tệp hình ảnh.");
      return;
    }
    setFileError("");
    onBackgroundFile(file);
  };

  const handleFileInputChange = (event: ChangeEvent<HTMLInputElement>) => {
    acceptBackgroundFile(event.target.files?.[0]);
    event.target.value = "";
  };

  const handleBackgroundDrop = (event: DragEvent<HTMLButtonElement>) => {
    event.preventDefault();
    acceptBackgroundFile(event.dataTransfer.files[0]);
  };

  const handleComponentDragStart = (
    event: DragEvent<HTMLButtonElement>,
    type: StoryVideoLayerType,
  ) => {
    event.dataTransfer.setData(STORY_VIDEO_COMPONENT_TRANSFER_TYPE, type);
    event.dataTransfer.effectAllowed = "copy";
  };

  return (
    <Paper
      component="aside"
      aria-label="Cài đặt video"
      variant="outlined"
      sx={{
        minWidth: 0,
        minHeight: 0,
        display: "flex",
        flexDirection: "column",
        overflow: "hidden",
      }}
    >
      <Tabs
        value={
          selectedLayer
            ? selectedTab
            : selectedTab === "background" || selectedTab === "effects"
              ? selectedTab
              : "video"
        }
        onChange={(_, value: string) => onSelectTab(value)}
        variant="scrollable"
        scrollButtons="auto"
        aria-label="Các tab chỉnh sửa video"
        sx={{
          minHeight: 38,
          flexShrink: 0,
          "& .MuiTab-root": { minWidth: 64, minHeight: 38, px: 1 },
        }}
      >
        <Tab value="video" label="Video" />
        <Tab value="background" label="Ảnh Nền" />
        <Tab value="effects" label="Hiệu ứng" />
        {selectedLayer && (
          <Tab value={selectedLayer.id} label={selectedTabLabel} />
        )}
      </Tabs>
      <Box sx={{ flex: 1, minHeight: 0, overflowY: "auto", p: 1 }}>
        {selectedTab === "effects" ? (
          <Box sx={{ display: "flex", flexDirection: "column", gap: 1.5 }}>
            <Alert severity="info" sx={{ py: 0 }}>
              Hiệu ứng áp dụng trên canvas preview; chưa được encode khi xuất
              video.
            </Alert>
            <Typography variant="caption" color="text.secondary">
              Đã áp dụng
            </Typography>
            {videoEffects.length === 0 ? (
              <Typography variant="caption" color="text.secondary">
                Chưa có hiệu ứng nào trên canvas.
              </Typography>
            ) : (
              <Box sx={{ display: "flex", flexDirection: "column", gap: 1 }}>
                {videoEffects.map((effect) => {
                  const definition = videoEffectCatalog.find(
                    (item) => item.type === effect.type,
                  );
                  return (
                    <Box
                      key={effect.id}
                      sx={{
                        p: 0.75,
                        border: 1,
                        borderColor: "divider",
                        borderRadius: 1,
                      }}
                    >
                      <Box
                        sx={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: 1,
                        }}
                      >
                        <Typography variant="body2">
                          {definition?.label ?? effect.type}
                        </Typography>
                        <IconButton
                          size="small"
                          aria-label={`Bỏ hiệu ứng ${definition?.label ?? effect.type}`}
                          title="Bỏ hiệu ứng"
                          onClick={() => onRemoveVideoEffect(effect.id)}
                          sx={{ width: 25, height: 25 }}
                        >
                          <X size={14} />
                        </IconButton>
                      </Box>
                      <CommitSlider
                        label="Cường độ"
                        ariaLabel={`Cường độ ${definition?.label ?? effect.type}`}
                        min={0}
                        max={100}
                        step={1}
                        value={effect.intensity}
                        formatValue={(value) => `${Math.round(value)}%`}
                        onCommit={(intensity) =>
                          onUpdateVideoEffect(effect.id, intensity)
                        }
                      />
                    </Box>
                  );
                })}
              </Box>
            )}
            <Typography variant="caption" color="text.secondary">
              Filter hình ảnh
            </Typography>
            <Box sx={{ display: "flex", flexDirection: "column", gap: 0.5 }}>
              {videoEffectCatalog.map((effect) => {
                const isApplied = videoEffects.some(
                  (item) => item.type === effect.type,
                );
                return (
                  <Button
                    key={effect.type}
                    variant="outlined"
                    size="small"
                    disabled={isApplied}
                    onClick={() => onAddVideoEffect(effect.type)}
                    sx={{
                      justifyContent: "space-between",
                      px: 1,
                      py: 0.6,
                      textTransform: "none",
                      textAlign: "left",
                    }}
                  >
                    <Box sx={{ minWidth: 0 }}>
                      <Typography variant="caption" component="span">
                        {effect.label}
                      </Typography>
                      <Typography
                        variant="caption"
                        component="div"
                        color="text.secondary"
                        sx={{ whiteSpace: "normal" }}
                      >
                        {effect.description}
                      </Typography>
                    </Box>
                    <Typography variant="caption" sx={{ ml: 1, flexShrink: 0 }}>
                      {isApplied ? "Đã thêm" : "Thêm"}
                    </Typography>
                  </Button>
                );
              })}
            </Box>
          </Box>
        ) : selectedTab === "background" ? (
          <Box sx={{ display: "flex", flexDirection: "column", gap: 1.5 }}>
            <Box
              component="button"
              type="button"
              onClick={() => fileInputRef.current?.click()}
              onDragOver={(event: DragEvent<HTMLButtonElement>) =>
                event.preventDefault()
              }
              onDrop={handleBackgroundDrop}
              sx={{
                minHeight: 72,
                width: "100%",
                p: 1,
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                justifyContent: "center",
                gap: 0.5,
                border: "1px dashed",
                borderColor: "divider",
                borderRadius: 1,
                bgcolor: "action.hover",
                color: "text.secondary",
                cursor: "pointer",
                "&:hover": { borderColor: "primary.main", color: "text.primary" },
              }}
              aria-label="Chọn hoặc thả ảnh nền video"
            >
              <ImagePlus size={19} />
              <Typography variant="caption" sx={{ textAlign: "center" }}>
                {backgroundImageName || "Thả ảnh nền hoặc bấm để chọn"}
              </Typography>
            </Box>
            <input
              ref={fileInputRef}
              hidden
              type="file"
              accept="image/*"
              onChange={handleFileInputChange}
            />
            {fileError && (
              <Alert severity="error" sx={{ py: 0, px: 1 }}>
                {fileError}
              </Alert>
            )}
            {backgroundError && (
              <Alert severity="error" sx={{ py: 0, px: 1 }}>
                {backgroundError}
              </Alert>
            )}
            <Box>
              <CommitSlider
                label="Phóng ảnh nền"
                ariaLabel="Tỷ lệ phóng ảnh nền"
                min={1}
                max={10}
                step={0.1}
                value={backgroundScale}
                formatValue={(value) => `${value.toFixed(1)}×`}
                onCommit={onBackgroundScaleChange}
              />
            </Box>
            <Typography variant="caption" color="text.secondary">
              Hiệu ứng ảnh
            </Typography>
            {backgroundEffectControls.map((control) => (
              <CommitSlider
                key={control.key}
                label={control.label}
                ariaLabel={control.label}
                min={control.min}
                max={control.max}
                step={control.step}
                value={backgroundEffects[control.key]}
                formatValue={control.formatValue}
                onCommit={(value) =>
                  onBackgroundEffectsChange({ [control.key]: value })
                }
              />
            ))}
          </Box>
        ) : !selectedLayer ? (
          <Box sx={{ display: "flex", flexDirection: "column", gap: 1.5 }}>
            <Typography variant="caption" color="text.secondary">
              Components
            </Typography>
            <Box sx={{ display: "flex", flexDirection: "column", gap: 0.75 }}>
              {videoComponents.map((component) => (
                <Button
                  key={component.type}
                  variant="outlined"
                  size="small"
                  fullWidth
                  draggable
                  startIcon={component.icon}
                  onDragStart={(event) =>
                    handleComponentDragStart(event, component.type)
                  }
                  onClick={() => onAddLayer(component.type)}
                  sx={{
                    justifyContent: "flex-start",
                    px: 1,
                    py: 0.5,
                    textTransform: "none",
                    fontSize: "0.72rem",
                    "& .MuiButton-startIcon": { mr: 0.75 },
                  }}
                >
                  {component.label}
                </Button>
              ))}
            </Box>
          </Box>
        ) : (
          <Box sx={{ display: "flex", flexDirection: "column", gap: 1.5 }}>
            <Box
              sx={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 1,
              }}
            >
              <Typography variant="subtitle2">{selectedLayer.label}</Typography>
              <IconButton
                size="small"
                color="error"
                aria-label="Xóa component"
                title="Xóa component"
                onClick={() => onDeleteLayer(selectedLayer.id)}
                sx={{ width: 26, height: 26, flexShrink: 0 }}
              >
                <X size={15} />
              </IconButton>
            </Box>
            {selectedLayer.type === "text" ? (
              <>
                <TextField
                  size="small"
                  label="Text"
                  value={selectedLayer.text}
                  onChange={(event) =>
                    onUpdateLayerText(
                      selectedLayer.id,
                      event.target.value,
                      false,
                    )
                  }
                  onBlur={onCommitChanges}
                  multiline
                  minRows={2}
                  maxRows={4}
                  fullWidth
                />
                <TextStyleEditor
                  style={
                    selectedLayer.textStyle ?? DEFAULT_STORY_VIDEO_TEXT_STYLE
                  }
                  onChange={(style, shouldCommit) =>
                    onUpdateLayerStyle(
                      selectedLayer.id,
                      style,
                      "text",
                      shouldCommit,
                    )
                  }
                  onCommit={onCommitChanges}
                />
              </>
            ) : selectedLayer.type === "subtitle" ? (
              <>
                <Tabs
                  value={subtitleStyleTab}
                  onChange={(
                    _,
                    value: "common" | "content" | "character" | "fx",
                  ) =>
                    setSubtitleStyleTab(value)
                  }
                  variant="fullWidth"
                  aria-label="Kiểu phụ đề"
                  sx={{
                    minHeight: 32,
                    "& .MuiTab-root": {
                      minHeight: 32,
                      py: 0,
                      fontSize: "0.72rem",
                    },
                  }}
                >
                  <Tab value="common" label="Chung" />
                  <Tab value="content" label="Nội Dung" />
                  <Tab value="character" label="Nhân Vật" />
                  <Tab value="fx" label="FX" />
                </Tabs>
                {subtitleStyleTab === "fx" ? (
                  <SubtitleFxEditor
                    fx={{
                      ...DEFAULT_STORY_SUBTITLE_FX,
                      ...selectedLayer.subtitleFx,
                    }}
                    onChange={(fx, shouldCommit) =>
                      onUpdateSubtitleFx(selectedLayer.id, fx, shouldCommit)
                    }
                    onCommit={onCommitChanges}
                  />
                ) : subtitleStyleTab === "common" ? (
                  <TextStyleEditor
                    style={
                      selectedLayer.subtitleCommonStyle ??
                      DEFAULT_STORY_SUBTITLE_COMMON_STYLE
                    }
                    section="common"
                    showBackgroundBlur
                    onChange={(style, shouldCommit) =>
                      onUpdateLayerStyle(
                        selectedLayer.id,
                        style,
                        "subtitleCommon",
                        shouldCommit,
                      )
                    }
                    onCommit={onCommitChanges}
                  />
                ) : (
                  <TextStyleEditor
                    style={
                      subtitleStyleTab === "content"
                        ? selectedLayer.subtitleContentStyle ??
                          DEFAULT_STORY_SUBTITLE_CONTENT_STYLE
                        : selectedLayer.subtitleCharacterStyle ??
                          DEFAULT_STORY_SUBTITLE_CHARACTER_STYLE
                    }
                    section={subtitleStyleTab === "content" ? "font" : "all"}
                    showTextOutline
                    onChange={(style, shouldCommit) =>
                      onUpdateLayerStyle(
                        selectedLayer.id,
                        style,
                        subtitleStyleTab === "content"
                          ? "subtitleContent"
                          : "subtitleCharacter",
                        shouldCommit,
                      )
                    }
                    onCommit={onCommitChanges}
                  />
                )}
              </>
            ) : (
              <>
                <Alert severity={timelineMasterAudio ? "success" : "info"}>
                  {timelineMasterAudio
                    ? `Master audio đã được gắn · ${timelineMasterAudio.duration.toFixed(1)} giây`
                    : "Chưa có master audio để gắn vào Wave. Hãy tạo Master Audio từ timeline trước."}
                </Alert>
                {isLoadingMasterWaveform && (
                  <Typography variant="caption" color="text.secondary">
                    Đang phân tích dữ liệu âm thanh...
                  </Typography>
                )}
                {masterWaveformError && (
                  <Alert severity="error">{masterWaveformError}</Alert>
                )}
                <Box sx={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 1 }}>
                  <Box>
                    <Typography variant="caption" color="text.secondary">
                      Dạng trực quan hóa
                    </Typography>
                    <FormControl fullWidth size="small">
                      <Select
                        value={
                          selectedLayer.waveStyle?.visualization ?? "waveform"
                        }
                        onChange={(event) => {
                          const visualization = event.target.value;
                          if (
                            visualization === "waveform" ||
                            visualization === "spectrum"
                          ) {
                            onUpdateWaveStyle(selectedLayer.id, {
                              visualization,
                              display:
                                visualization === "spectrum" ? "bar" : "cline",
                            });
                          }
                        }}
                        inputProps={{ "aria-label": "Dạng trực quan hóa" }}
                      >
                        <MenuItem value="waveform">Waveform</MenuItem>
                        <MenuItem value="spectrum">Spectrum / Equalizer</MenuItem>
                      </Select>
                    </FormControl>
                  </Box>
                  <Box>
                    <Typography variant="caption" color="text.secondary">
                      Kiểu hiển thị
                    </Typography>
                    <FormControl fullWidth size="small">
                      <Select
                        value={(() => {
                          const visualization =
                            selectedLayer.waveStyle?.visualization ??
                            "waveform";
                          const display = selectedLayer.waveStyle?.display;
                          const choices =
                            visualization === "spectrum"
                              ? ["line", "bar", "dot"]
                              : [
                                  "point",
                                  "line",
                                  "p2p",
                                  "cline",
                                  "bars",
                                  "mirror",
                                  "circle",
                                ];
                          return display && choices.includes(display)
                            ? display
                            : visualization === "spectrum"
                              ? "bar"
                              : "cline";
                        })()}
                        onChange={(event) => {
                          const display = event.target.value;
                          if (
                            [
                              "point",
                              "line",
                              "p2p",
                              "cline",
                              "bar",
                              "dot",
                              "bars",
                              "mirror",
                              "circle",
                            ].includes(display)
                          ) {
                            onUpdateWaveStyle(selectedLayer.id, {
                              display: display as StoryVideoWaveStyle["display"],
                            });
                          }
                        }}
                        inputProps={{ "aria-label": "Kiểu hiển thị" }}
                      >
                        {(selectedLayer.waveStyle?.visualization === "spectrum"
                          ? [
                              ["line", "Line"],
                              ["bar", "Bar"],
                              ["dot", "Dot"],
                            ]
                          : [
                              ["point", "Point"],
                              ["line", "Line"],
                              ["p2p", "Point-to-point"],
                              ["cline", "Centered line"],
                              ["bars", "Bars (custom)"],
                              ["mirror", "Mirror (custom)"],
                              ["circle", "Circle (custom)"],
                            ]
                        ).map(([value, label]) => (
                          <MenuItem key={value} value={value}>
                            {label}
                          </MenuItem>
                        ))}
                      </Select>
                    </FormControl>
                  </Box>
                  <Box>
                    <Typography variant="caption" color="text.secondary">
                      Tỉ lệ biên độ
                    </Typography>
                    <FormControl fullWidth size="small">
                      <Select
                        value={
                          selectedLayer.waveStyle?.amplitudeScale ?? "linear"
                        }
                        onChange={(event) => {
                          const amplitudeScale = event.target.value;
                          if (
                            ["linear", "log", "sqrt", "cbrt"].includes(
                              amplitudeScale,
                            )
                          ) {
                            onUpdateWaveStyle(selectedLayer.id, {
                              amplitudeScale:
                                amplitudeScale as NonNullable<
                                  StoryVideoWaveStyle["amplitudeScale"]
                                >,
                            });
                          }
                        }}
                        inputProps={{ "aria-label": "Tỉ lệ biên độ" }}
                      >
                        <MenuItem value="linear">Linear</MenuItem>
                        <MenuItem value="log">Log</MenuItem>
                        <MenuItem value="sqrt">Square root</MenuItem>
                        <MenuItem value="cbrt">Cube root</MenuItem>
                      </Select>
                    </FormControl>
                  </Box>
                  {selectedLayer.waveStyle?.visualization === "spectrum" ? (
                    <Box>
                      <Typography variant="caption" color="text.secondary">
                        Tỉ lệ tần số
                      </Typography>
                      <FormControl fullWidth size="small">
                        <Select
                          value={
                            selectedLayer.waveStyle?.frequencyScale ?? "linear"
                          }
                          onChange={(event) => {
                            const frequencyScale = event.target.value;
                            if (
                              ["linear", "log", "rlog"].includes(
                                frequencyScale,
                              )
                            ) {
                              onUpdateWaveStyle(selectedLayer.id, {
                                frequencyScale:
                                  frequencyScale as NonNullable<
                                    StoryVideoWaveStyle["frequencyScale"]
                                  >,
                              });
                            }
                          }}
                          inputProps={{ "aria-label": "Tỉ lệ tần số" }}
                        >
                          <MenuItem value="linear">Linear</MenuItem>
                          <MenuItem value="log">Log</MenuItem>
                          <MenuItem value="rlog">Reverse log</MenuItem>
                        </Select>
                      </FormControl>
                    </Box>
                  ) : (
                    <Box>
                      <Typography variant="caption" color="text.secondary">
                        Chế độ vẽ
                      </Typography>
                      <FormControl fullWidth size="small">
                        <Select
                          value={selectedLayer.waveStyle?.drawMode ?? "scale"}
                          onChange={(event) => {
                            const drawMode = event.target.value;
                            if (drawMode === "scale" || drawMode === "full") {
                              onUpdateWaveStyle(selectedLayer.id, { drawMode });
                            }
                          }}
                          inputProps={{ "aria-label": "Chế độ vẽ waveform" }}
                        >
                          <MenuItem value="scale">Scale</MenuItem>
                          <MenuItem value="full">Full</MenuItem>
                        </Select>
                      </FormControl>
                    </Box>
                  )}
                  {selectedLayer.waveStyle?.visualization === "spectrum" && (
                    <Box>
                      <Typography variant="caption" color="text.secondary">
                        Chế độ vẽ
                      </Typography>
                      <FormControl fullWidth size="small">
                        <Select
                          value={selectedLayer.waveStyle?.drawMode ?? "scale"}
                          onChange={(event) => {
                            const drawMode = event.target.value;
                            if (drawMode === "scale" || drawMode === "full") {
                              onUpdateWaveStyle(selectedLayer.id, { drawMode });
                            }
                          }}
                          inputProps={{ "aria-label": "Chế độ vẽ spectrum" }}
                        >
                          <MenuItem value="scale">Scale</MenuItem>
                          <MenuItem value="full">Full</MenuItem>
                        </Select>
                      </FormControl>
                    </Box>
                  )}
                  <FormControlLabel
                    control={
                      <Checkbox
                        size="small"
                        checked={selectedLayer.waveStyle?.splitChannels ?? false}
                        onChange={(_, splitChannels) =>
                          onUpdateWaveStyle(selectedLayer.id, {
                            splitChannels,
                          })
                        }
                      />
                    }
                    label={
                      <Typography variant="caption">
                        Tách kênh stereo
                      </Typography>
                    }
                    sx={{ gridColumn: "1 / -1", m: 0 }}
                  />
                </Box>
                <Box sx={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 1 }}>
                  {(
                    [
                      ["color", "Màu chính"],
                      ["accentColor", "Màu phụ"],
                    ] as const
                  ).map(([key, label]) => (
                    <Box
                      key={key}
                      sx={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: 0.75,
                      }}
                    >
                      <Typography variant="caption" color="text.secondary">
                        {label}
                      </Typography>
                      <Box
                        component="input"
                        type="color"
                        value={
                          selectedLayer.waveStyle?.[key] ??
                          DEFAULT_STORY_VIDEO_WAVE_STYLE[key]
                        }
                        aria-label={label}
                        onChange={(event: ChangeEvent<HTMLInputElement>) =>
                          onUpdateWaveStyle(selectedLayer.id, {
                            [key]: event.target.value,
                          })
                        }
                        sx={{
                          width: 34,
                          height: 25,
                          p: 0.25,
                          border: 1,
                          borderColor: "divider",
                          bgcolor: "transparent",
                          cursor: "pointer",
                        }}
                      />
                    </Box>
                  ))}
                </Box>
                <CommitSlider
                  label="Số thanh"
                  ariaLabel="Số thanh waveform"
                  min={8}
                  max={128}
                  step={1}
                  value={
                    selectedLayer.waveStyle?.barCount ??
                    DEFAULT_STORY_VIDEO_WAVE_STYLE.barCount
                  }
                  formatValue={(value) => `${Math.round(value)}`}
                  onCommit={(barCount) =>
                    onUpdateWaveStyle(selectedLayer.id, { barCount })
                  }
                />
                <CommitSlider
                  label="Biên độ"
                  ariaLabel="Biên độ waveform"
                  min={0.1}
                  max={3}
                  step={0.1}
                  value={
                    selectedLayer.waveStyle?.amplitude ??
                    DEFAULT_STORY_VIDEO_WAVE_STYLE.amplitude
                  }
                  formatValue={(value) => `${value.toFixed(1)}×`}
                  onCommit={(amplitude) =>
                    onUpdateWaveStyle(selectedLayer.id, { amplitude })
                  }
                />
                <CommitSlider
                  label="Độ mờ"
                  ariaLabel="Độ mờ waveform"
                  min={0}
                  max={100}
                  step={1}
                  value={
                    selectedLayer.waveStyle?.opacity ??
                    DEFAULT_STORY_VIDEO_WAVE_STYLE.opacity
                  }
                  formatValue={(value) => `${Math.round(value)}%`}
                  onCommit={(opacity) =>
                    onUpdateWaveStyle(selectedLayer.id, { opacity })
                  }
                />
                <CommitSlider
                  label="Glow"
                  ariaLabel="Glow waveform"
                  min={0}
                  max={30}
                  step={1}
                  value={
                    selectedLayer.waveStyle?.glow ??
                    DEFAULT_STORY_VIDEO_WAVE_STYLE.glow
                  }
                  formatValue={(value) => `${Math.round(value)}px`}
                  onCommit={(glow) =>
                    onUpdateWaveStyle(selectedLayer.id, { glow })
                  }
                />
                <CommitSlider
                  label="Chiều rộng"
                  ariaLabel="Chiều rộng waveform"
                  min={0.5}
                  max={2}
                  step={0.05}
                  value={selectedLayer.scaleX ?? 1}
                  formatValue={(value) => `${value.toFixed(2)}×`}
                  onCommit={(scaleX) =>
                    onUpdateLayerScale(selectedLayer.id, {
                      scaleX,
                      scaleY: selectedLayer.scaleY ?? 1,
                    })
                  }
                />
                <CommitSlider
                  label="Chiều cao"
                  ariaLabel="Chiều cao waveform"
                  min={0.5}
                  max={2}
                  step={0.05}
                  value={selectedLayer.scaleY ?? 1}
                  formatValue={(value) => `${value.toFixed(2)}×`}
                  onCommit={(scaleY) =>
                    onUpdateLayerScale(selectedLayer.id, {
                      scaleX: selectedLayer.scaleX ?? 1,
                      scaleY,
                    })
                  }
                />
              </>
            )}
          </Box>
        )}
      </Box>
    </Paper>
  );
}
