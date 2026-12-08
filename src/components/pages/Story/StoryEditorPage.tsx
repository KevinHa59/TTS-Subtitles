import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent,
  type MouseEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import {
  Alert,
  AppBar,
  Box,
  Button,
  Card,
  CardActionArea,
  CardContent,
  CircularProgress,
  Divider,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  Menu,
  MenuItem,
  Paper,
  Snackbar,
  Slider,
  Tab,
  Tabs,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Toolbar,
  Typography,
} from "@mui/material";
import {
  ChevronDown,
  Maximize2,
  Monitor,
  Minimize2,
  Pause,
  Play,
  Settings2,
  Smartphone,
  Trash2,
  Volume2,
} from "lucide-react";
import ProjectListDialog from "./components/ProjectListDialog";
import {
  StoryEditorProvider,
  useStoryEditorContext,
} from "./components/StoryEditorContext";
import "./storyFonts.css";
import StorySubtitleList from "./components/StorySubtitleList";
import StorySoundPanel from "./components/StorySoundPanel";
import StoryTimelinePanel from "./components/StoryTimelinePanel";
import StoryEditorExportDialog, {
  type StoryEditorAudioFormat,
  type StoryEditorExportResolution,
} from "./components/StoryEditorExportDialog";
import StoryVideoPanel, {
  DEFAULT_STORY_SUBTITLE_FX,
  DEFAULT_STORY_SUBTITLE_CHARACTER_STYLE,
  DEFAULT_STORY_SUBTITLE_COMMON_STYLE,
  DEFAULT_STORY_SUBTITLE_CONTENT_STYLE,
  DEFAULT_STORY_VIDEO_TEXT_STYLE,
  DEFAULT_STORY_VIDEO_BACKGROUND_EFFECTS,
  DEFAULT_STORY_VIDEO_WAVE_STYLE,
  STORY_VIDEO_COMPONENT_TRANSFER_TYPE,
  type StoryVideoStyleTarget,
} from "./components/StoryVideoPanel";
import type { VoiceEffectPreset } from "../VoiceEffects/VoiceEffectsPage";
import {
  createStoryTimelineCues,
  type StoryTimelineCue,
} from "./storyTimelineUtils";
import type {
  Story,
  StoryMusicClip,
  StoryMusicTrack,
  StoryMasterAudio,
  StoryParagraph,
  StorySoundAsset,
  StoryVideoEffect,
  StoryVideoEffectType,
  StoryVideoBackgroundAsset,
  StoryVideoBackgroundEffects,
  StorySubtitleEffect,
  StorySubtitleFx,
  StoryVideoEditorSettings,
  StoryVideoLayer,
  StoryVideoLayerType,
  StoryVideoTextStyle,
  StoryVideoWaveAmplitudeScale,
  StoryVideoWaveFrequencyScale,
  StoryVideoWaveVisualization,
  StoryVideoWaveStyle,
} from "../../../types/story";
import { encodeAudioBufferAsWav } from "../../../utils/audioBufferToWav";

type EditorMenu = "project" | "edit" | "audio" | "export";

interface StoryAudioSpectrum {
  data: Float32Array;
  frameRate: number;
  binCount: number;
  channelCount: number;
}

function isStoryVideoLayerType(value: string): value is StoryVideoLayerType {
  return value === "text" || value === "subtitle" || value === "wave";
}

function updateStoryProjectUrl(project: Pick<Story, "id" | "title"> | null) {
  const url = new URL(window.location.href);
  if (project) {
    url.searchParams.set("id", project.id);
    url.searchParams.set("name", project.title);
  } else {
    url.searchParams.delete("id");
    url.searchParams.delete("name");
  }
  window.history.replaceState(
    window.history.state,
    "",
    `${url.pathname}${url.search}${url.hash}`,
  );
}

const DEFAULT_STORY_VIDEO_EDITOR_SETTINGS: StoryVideoEditorSettings = {
  previewRatio: "16:9",
  layers: [],
  backgroundScale: 1,
  backgroundImage: null,
  backgroundEffects: DEFAULT_STORY_VIDEO_BACKGROUND_EFFECTS,
  videoEffects: [],
};

const menuItems: Record<EditorMenu, string[]> = {
  project: ["Tạo Truyện Mới", "Mở dự án", "Danh sách Truyện", "Lưu dự án"],
  edit: ["Hoàn tác", "Làm lại", "Thêm phụ đề"],
  audio: ["Nhập audio", "Tạo giọng đọc", "Cài đặt âm thanh"],
  export: ["Xuất video", "Xuất phụ đề"],
};

const menuLabels: Record<EditorMenu, string> = {
  project: "Tệp",
  edit: "Chỉnh sửa",
  audio: "Âm thanh",
  export: "Xuất",
};

function formatPreviewTime(seconds: number) {
  const safeSeconds = Math.max(0, seconds);
  const minutes = Math.floor(safeSeconds / 60);
  const remainingSeconds = Math.floor(safeSeconds % 60);
  return `${String(minutes).padStart(2, "0")}:${String(remainingSeconds).padStart(2, "0")}`;
}

interface StoryEditorExportProgress {
  progress: number;
  message: string;
  details?: string | string[];
}

interface StoryEditorExportJobResponse {
  id: string;
  status: "processing" | "completed" | "failed" | "cancelled";
  progress: number;
  message: string;
  encodedSeconds?: number;
  createdAt: number;
  error?: string;
}

function formatExportDuration(seconds: number) {
  const totalSeconds = Math.max(0, Math.floor(seconds));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const remainingSeconds = totalSeconds % 60;
  return hours > 0
    ? `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}:${String(remainingSeconds).padStart(2, "0")}`
    : `${String(minutes).padStart(2, "0")}:${String(remainingSeconds).padStart(2, "0")}`;
}

function formatExportBytes(bytes: number) {
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  if (bytes < 1024 * 1024 * 1024)
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function throwIfExportAborted(signal: AbortSignal) {
  if (signal.aborted) throw new DOMException("Xuất đã dừng.", "AbortError");
}

function canvasToJpegBlob(canvas: HTMLCanvasElement, quality: number) {
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error("Không thể tạo dữ liệu khung hình."));
      },
      "image/jpeg",
      quality,
    );
  });
}

function createIvfHeader(
  width: number,
  height: number,
  frameRate: number,
  frameCount: number,
) {
  const header = new Uint8Array(32);
  const view = new DataView(header.buffer);
  header.set(new TextEncoder().encode("DKIF"), 0);
  header.set(new TextEncoder().encode("VP90"), 8);
  view.setUint16(4, 0, true);
  view.setUint16(6, 32, true);
  view.setUint16(12, width, true);
  view.setUint16(14, height, true);
  view.setUint32(16, frameRate, true);
  view.setUint32(20, 1, true);
  view.setUint32(24, frameCount, true);
  return header;
}

function createIvfFrame(chunk: EncodedVideoChunk, frameRate: number) {
  const buffer = new ArrayBuffer(12 + chunk.byteLength);
  const view = new DataView(buffer);
  view.setUint32(0, chunk.byteLength, true);
  view.setBigUint64(
    4,
    BigInt(Math.round((chunk.timestamp * frameRate) / 1_000_000)),
    true,
  );
  chunk.copyTo(new Uint8Array(buffer, 12));
  return new Blob([buffer]);
}

async function waitForStoryEditorExport(
  storyId: string,
  jobId: string,
  progressOffset: number,
  progressRange: number,
  duration: number,
  onProgress: (progress: StoryEditorExportProgress) => void,
  signal: AbortSignal,
) {
  for (;;) {
    if (signal.aborted) throw new DOMException("Xuất đã dừng.", "AbortError");
    const response = await fetch(
      `/api/stories/${storyId}/editor-export/progress/${jobId}`,
      { signal },
    );
    const data = (await response.json()) as {
      error?: string;
      job?: StoryEditorExportJobResponse;
    };
    if (!response.ok || !data.job) {
      throw new Error(data.error || "Không thể đọc tiến trình xuất.");
    }

    const elapsedSeconds = Math.max(
      0.001,
      (Date.now() - data.job.createdAt) / 1000,
    );
    const hasMediaProgress =
      (data.job.encodedSeconds ?? 0) > 0 ||
      data.job.status === "completed";
    const encodedSeconds =
      data.job.encodedSeconds ?? (data.job.progress / 100) * duration;
    const encodingSpeed = encodedSeconds / elapsedSeconds;
    const remainingSeconds =
      encodingSpeed > 0
        ? Math.max(0, duration - encodedSeconds) / encodingSpeed
        : 0;
    onProgress({
      progress: progressOffset + (data.job.progress / 100) * progressRange,
      message: data.job.message,
      details:
        duration > 0 && hasMediaProgress
          ? `Đã chạy ${formatExportDuration(elapsedSeconds)} · ${formatExportDuration(encodedSeconds)} / ${formatExportDuration(duration)} · ${encodingSpeed.toFixed(2)}× · còn khoảng ${formatExportDuration(remainingSeconds)}`
          : `Đã chạy ${formatExportDuration(elapsedSeconds)}`,
    });
    if (data.job.status === "completed") {
      return `/api/stories/${storyId}/editor-export/download/${jobId}`;
    }
    if (data.job.status === "failed") {
      throw new Error(data.job.error || "Xuất tệp thất bại.");
    }
    if (data.job.status === "cancelled") {
      throw new DOMException("Xuất đã dừng.", "AbortError");
    }
    await new Promise<void>((resolve, reject) => {
      const timeout = window.setTimeout(() => {
        signal.removeEventListener("abort", handleAbort);
        resolve();
      }, 750);
      const handleAbort = () => {
        window.clearTimeout(timeout);
        signal.removeEventListener("abort", handleAbort);
        reject(new DOMException("Xuất đã dừng.", "AbortError"));
      };
      signal.addEventListener("abort", handleAbort, { once: true });
    });
  }
}

function wrapCanvasText(
  context: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number,
) {
  const words = text.trim().split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = "";
  let truncated = false;

  for (const word of words) {
    const splitWord = context.measureText(word).width > maxWidth;
    const parts = splitWord ? Array.from(word) : [word];
    for (const [index, part] of parts.entries()) {
      const separator = line && (!splitWord || index === 0) ? " " : "";
      const nextLine = `${line}${separator}${part}`;
      if (line && context.measureText(nextLine).width > maxWidth) {
        lines.push(line);
        line = part;
        if (lines.length === maxLines) {
          truncated = true;
          break;
        }
      } else {
        line = nextLine;
      }
    }
    if (truncated) break;
  }

  if (!truncated && line && lines.length < maxLines) lines.push(line);
  if (truncated) {
    const lastLine = lines[maxLines - 1];
    let shortened = lastLine;
    while (
      shortened.length > 0 &&
      context.measureText(`${shortened}…`).width > maxWidth
    ) {
      shortened = shortened.slice(0, -1);
    }
    lines[maxLines - 1] = `${shortened.trimEnd()}…`;
  }

  return lines;
}

function getStoryVideoTextLayout(
  layer: StoryVideoLayer,
  width: number,
  height: number,
  context: CanvasRenderingContext2D,
) {
  const style = layer.textStyle ?? DEFAULT_STORY_VIDEO_TEXT_STYLE;
  const x = layer.x * width;
  const baselineY = layer.y * height;
  const fontSize = style.fontSize;
  const lineHeight = fontSize * 1.2;
  const edgePadding = Math.max(12, style.paddingX + 4);
  const availableLeft = Math.max(fontSize * 0.6, x - edgePadding);
  const availableRight = Math.max(fontSize * 0.6, width - x - edgePadding);
  const maxWidth =
    style.align === "left"
      ? Math.min(width * 0.82, availableRight)
      : style.align === "right"
        ? Math.min(width * 0.82, availableLeft)
        : Math.min(width * 0.82, availableLeft * 2, availableRight * 2);
  const family = style.fontFamily.includes(" ")
    ? `"${style.fontFamily}"`
    : style.fontFamily;

  context.save();
  context.font = `${style.italic ? "italic " : ""}${style.bold ? "700" : "400"} ${fontSize}px ${family}`;
  const lines = wrapCanvasText(context, layer.text, maxWidth, 3);
  const lineWidths = lines.map((line) => context.measureText(line).width);
  context.restore();

  const contentWidth = Math.max(fontSize * 0.5, ...lineWidths);
  const contentHeight =
    fontSize * 1.2 + Math.max(0, lines.length - 1) * lineHeight;
  const contentLeft =
    style.align === "left"
      ? x
      : style.align === "right"
        ? x - contentWidth
        : x - contentWidth / 2;
  const contentTop = baselineY - fontSize * 0.8;

  return {
    lines,
    lineWidths,
    lineHeight,
    fontSize,
    x,
    baselineY,
    box: {
      x: contentLeft - style.paddingX,
      y: contentTop - style.paddingY,
      width: contentWidth + style.paddingX * 2,
      height: contentHeight + style.paddingY * 2,
    },
  };
}

function getRotatedRectBounds(
  rect: { x: number; y: number; width: number; height: number },
  rotation: number,
) {
  const corners = getRotatedRectCorners(rect, rotation);
  const left = Math.min(...corners.map((corner) => corner.x));
  const top = Math.min(...corners.map((corner) => corner.y));
  const right = Math.max(...corners.map((corner) => corner.x));
  const bottom = Math.max(...corners.map((corner) => corner.y));
  return { x: left, y: top, width: right - left, height: bottom - top };
}

function getRotatedRectCorners(
  rect: { x: number; y: number; width: number; height: number },
  rotation: number,
) {
  if (rotation % 360 === 0) {
    return [
      { x: rect.x, y: rect.y },
      { x: rect.x + rect.width, y: rect.y },
      { x: rect.x + rect.width, y: rect.y + rect.height },
      { x: rect.x, y: rect.y + rect.height },
    ];
  }
  const centerX = rect.x + rect.width / 2;
  const centerY = rect.y + rect.height / 2;
  const radians = (rotation * Math.PI) / 180;
  const cos = Math.cos(radians);
  const sin = Math.sin(radians);
  return [
    [rect.x, rect.y],
    [rect.x + rect.width, rect.y],
    [rect.x + rect.width, rect.y + rect.height],
    [rect.x, rect.y + rect.height],
  ].map(([x, y]) => ({
    x: centerX + (x - centerX) * cos - (y - centerY) * sin,
    y: centerY + (x - centerX) * sin + (y - centerY) * cos,
  }));
}

function traceRoundedRect(
  context: CanvasRenderingContext2D,
  rect: { x: number; y: number; width: number; height: number },
  radius: number,
) {
  context.beginPath();
  if (radius > 0) {
    context.roundRect(
      rect.x,
      rect.y,
      rect.width,
      rect.height,
      Math.min(radius, rect.width / 2, rect.height / 2),
    );
  } else {
    context.rect(rect.x, rect.y, rect.width, rect.height);
  }
}

function adjustHexColor(color: string, amount: number) {
  const match = /^#([0-9a-f]{6})$/i.exec(color);
  if (!match) return color;
  const channels = [0, 2, 4].map((offset) => {
    const channel = Number.parseInt(match[1].slice(offset, offset + 2), 16);
    return Math.round(
      amount > 0 ? channel + (255 - channel) * amount : channel * (1 + amount),
    );
  });
  return `rgb(${channels.join(", ")})`;
}

function drawTextOutline(
  context: CanvasRenderingContext2D,
  rect: { x: number; y: number; width: number; height: number },
  style: StoryVideoTextStyle,
) {
  if (
    style.outlineSize <= 0 ||
    style.outlineStyle === "none" ||
    style.outlineStyle === "hidden"
  ) {
    return;
  }

  const radius = Math.min(
    style.backgroundRadius,
    rect.width / 2,
    rect.height / 2,
  );
  context.save();
  context.lineWidth = style.outlineSize;

  if (
    style.outlineStyle === "groove" ||
    style.outlineStyle === "ridge" ||
    style.outlineStyle === "inset" ||
    style.outlineStyle === "outset"
  ) {
    const raised =
      style.outlineStyle === "ridge" || style.outlineStyle === "outset";
    const lightColor = adjustHexColor(style.outlineColor, 0.6);
    const darkColor = adjustHexColor(style.outlineColor, -0.6);
    const drawBevel = (
      box: { x: number; y: number; width: number; height: number },
      topLeft: string,
      bottomRight: string,
      lineWidth: number,
    ) => {
      context.lineWidth = lineWidth;
      context.strokeStyle = topLeft;
      context.beginPath();
      context.moveTo(box.x, box.y + box.height);
      context.lineTo(box.x, box.y);
      context.lineTo(box.x + box.width, box.y);
      context.stroke();
      context.strokeStyle = bottomRight;
      context.beginPath();
      context.moveTo(box.x + box.width, box.y);
      context.lineTo(box.x + box.width, box.y + box.height);
      context.lineTo(box.x, box.y + box.height);
      context.stroke();
    };
    drawBevel(
      rect,
      raised ? lightColor : darkColor,
      raised ? darkColor : lightColor,
      Math.max(1, style.outlineSize / 2),
    );
    const inset = style.outlineSize / 2;
    if (rect.width > inset * 2 && rect.height > inset * 2) {
      drawBevel(
        {
          x: rect.x + inset,
          y: rect.y + inset,
          width: rect.width - inset * 2,
          height: rect.height - inset * 2,
        },
        raised ? darkColor : lightColor,
        raised ? lightColor : darkColor,
        Math.max(1, style.outlineSize / 2),
      );
    }
    context.restore();
    return;
  }

  let paint: string | CanvasGradient = style.outlineColor;
  if (style.outlineStyle === "linear-gradient") {
    const gradient = context.createLinearGradient(
      rect.x,
      rect.y,
      rect.x + rect.width,
      rect.y + rect.height,
    );
    gradient.addColorStop(0, style.outlineColor);
    gradient.addColorStop(1, style.outlineEndColor);
    paint = gradient;
  } else if (style.outlineStyle === "radial-gradient") {
    const centerX = rect.x + rect.width / 2;
    const centerY = rect.y + rect.height / 2;
    const gradient = context.createRadialGradient(
      centerX,
      centerY,
      0,
      centerX,
      centerY,
      Math.max(rect.width, rect.height) / 2,
    );
    gradient.addColorStop(0, style.outlineColor);
    gradient.addColorStop(1, style.outlineEndColor);
    paint = gradient;
  }

  context.strokeStyle = paint;
  if (style.outlineStyle === "dotted") {
    context.lineCap = "round";
    context.setLineDash([style.outlineSize, style.outlineSize * 1.5]);
  } else if (style.outlineStyle === "dashed") {
    context.setLineDash([style.outlineSize * 3, style.outlineSize * 2]);
  } else {
    context.setLineDash([]);
  }

  if (style.outlineStyle === "double") {
    context.lineWidth = Math.max(1, style.outlineSize / 3);
    traceRoundedRect(context, rect, radius);
    context.stroke();
    const inset = style.outlineSize * 0.65;
    if (rect.width > inset * 2 && rect.height > inset * 2) {
      traceRoundedRect(
        context,
        {
          x: rect.x + inset,
          y: rect.y + inset,
          width: rect.width - inset * 2,
          height: rect.height - inset * 2,
        },
        Math.max(0, radius - inset),
      );
      context.stroke();
    }
  } else {
    traceRoundedRect(context, rect, radius);
    context.stroke();
  }
  context.restore();
}

function drawStyledSubtitleText(
  context: CanvasRenderingContext2D,
  text: string,
  style: StoryVideoTextStyle,
  anchorX: number,
  baselineY: number,
  maxWidth: number,
  maxLines: number,
  drawBox = false,
) {
  if (!text.trim()) return;

  const family = style.fontFamily.includes(" ")
    ? `"${style.fontFamily}"`
    : style.fontFamily;
  const font = `${style.italic ? "italic " : ""}${style.bold ? "700" : "400"} ${style.fontSize}px ${family}`;
  context.save();
  context.font = font;
  const lines = wrapCanvasText(context, text, maxWidth, maxLines);
  const lineWidths = lines.map((line) => context.measureText(line).width);
  context.restore();
  if (lines.length === 0) return;

  const lineHeight = style.fontSize * 1.2;
  const contentWidth = Math.max(style.fontSize * 0.5, ...lineWidths);
  const contentHeight =
    style.fontSize * 1.2 + Math.max(0, lines.length - 1) * lineHeight;
  const contentLeft =
    style.align === "left"
      ? anchorX
      : style.align === "right"
        ? anchorX - contentWidth
        : anchorX - contentWidth / 2;
  const box = {
    x: contentLeft - style.paddingX,
    y: baselineY - style.fontSize * 0.8 - style.paddingY,
    width: contentWidth + style.paddingX * 2,
    height: contentHeight + style.paddingY * 2,
  };
  const centerX = box.x + box.width / 2;
  const centerY = box.y + box.height / 2;
  const localBox = {
    ...box,
    x: box.x - centerX,
    y: box.y - centerY,
  };

  context.save();
  context.translate(centerX, centerY);
  if (drawBox) context.rotate((style.rotation * Math.PI) / 180);
  if (drawBox && style.backgroundAlpha > 0) {
    context.globalAlpha = style.backgroundAlpha / 100;
    context.fillStyle = style.backgroundColor;
    traceRoundedRect(context, localBox, style.backgroundRadius);
    context.fill();
    context.globalAlpha = 1;
  }
  if (drawBox) drawTextOutline(context, localBox, style);

  context.font = font;
  context.textAlign = style.align;
  context.fillStyle = style.color;
  lines.forEach((line, index) => {
    const baseline = baselineY - centerY + index * lineHeight;
    const textX = anchorX - centerX;
    if (style.textOutlineSize > 0) {
      context.save();
      context.strokeStyle = style.textOutlineColor;
      context.lineWidth = style.textOutlineSize;
      context.lineJoin = "round";
      context.strokeText(line, textX, baseline);
      context.restore();
    }
    context.fillText(line, textX, baseline);
    if (style.underline) {
      const lineWidth = lineWidths[index] ?? 0;
      const lineStart =
        style.align === "left"
          ? textX
          : style.align === "right"
            ? textX - lineWidth
            : textX - lineWidth / 2;
      context.strokeStyle = style.color;
      context.lineWidth = Math.max(1, style.fontSize / 16);
      context.beginPath();
      context.moveTo(lineStart, baseline + style.fontSize * 0.12);
      context.lineTo(lineStart + lineWidth, baseline + style.fontSize * 0.12);
      context.stroke();
    }
  });
  context.restore();
}

function getSubtitleLayerRect(
  layer: StoryVideoLayer,
  width: number,
  height: number,
) {
  const x = layer.x * width;
  const y = layer.y * height;
  const scaleX = layer.scaleX ?? 1;
  const scaleY = layer.scaleY ?? 1;
  const cardWidth = width * 0.84 * scaleX;
  const cardHeight = height * (height > width ? 0.2 : 0.25) * scaleY;
  const cardX = Math.max(
    width * 0.04,
    Math.min(width - cardWidth - width * 0.04, x - cardWidth / 2),
  );
  const cardY = Math.max(
    height * 0.08,
    Math.min(height - cardHeight - height * 0.08, y - cardHeight / 2),
  );
  return { x: cardX, y: cardY, width: cardWidth, height: cardHeight };
}

const subtitleResizeHandleDirections = [
  { directionX: -1, directionY: -1, resizeX: true, resizeY: true },
  { directionX: 0, directionY: -1, resizeX: false, resizeY: true },
  { directionX: 1, directionY: -1, resizeX: true, resizeY: true },
  { directionX: 1, directionY: 0, resizeX: true, resizeY: false },
  { directionX: 1, directionY: 1, resizeX: true, resizeY: true },
  { directionX: 0, directionY: 1, resizeX: false, resizeY: true },
  { directionX: -1, directionY: 1, resizeX: true, resizeY: true },
  { directionX: -1, directionY: 0, resizeX: true, resizeY: false },
] as const;

function getSubtitleScaleHandlePoints(
  layer: StoryVideoLayer,
  width: number,
  height: number,
) {
  const rect = getSubtitleLayerRect(layer, width, height);
  const centerX = rect.x + rect.width / 2;
  const centerY = rect.y + rect.height / 2;
  const rotation = (layer.subtitleCommonStyle?.rotation ?? 0) * (Math.PI / 180);
  const cos = Math.cos(rotation);
  const sin = Math.sin(rotation);
  return subtitleResizeHandleDirections.map(
    ({ directionX, directionY, resizeX, resizeY }) => {
      const localX = (rect.width / 2) * directionX;
      const localY = (rect.height / 2) * directionY;
      return {
        directionX,
        directionY,
        resizeX,
        resizeY,
        x: centerX + localX * cos - localY * sin,
        y: centerY + localX * sin + localY * cos,
      };
    },
  );
}

function getStoryVideoLayerBounds(
  layer: StoryVideoLayer,
  width: number,
  height: number,
  context: CanvasRenderingContext2D,
) {
  const x = layer.x * width;
  const y = layer.y * height;
  const minDimension = Math.min(width, height);

  if (layer.type === "text") {
    const layout = getStoryVideoTextLayout(layer, width, height, context);
    return getRotatedRectBounds(layout.box, layer.textStyle?.rotation ?? 0);
  }

  if (layer.type === "subtitle") {
    return getRotatedRectBounds(
      getSubtitleLayerRect(layer, width, height),
      layer.subtitleCommonStyle?.rotation ?? 0,
    );
  }

  const waveWidth = width * 0.32 * (layer.scaleX ?? 1);
  const waveHeight = minDimension * 0.24 * (layer.scaleY ?? 1);
  return {
    x: x - waveWidth / 2,
    y: y - waveHeight / 2,
    width: waveWidth,
    height: waveHeight,
  };
}

function getStoryVideoLayerPositionLimits(
  type: StoryVideoLayerType,
  scaleX = 1,
  scaleY = 1,
) {
  return {
    horizontal:
      type === "subtitle"
        ? Math.min(0.49, 0.42 * scaleX)
        : type === "wave"
          ? Math.min(0.49, 0.17 * scaleX)
          : 0.05,
    vertical:
      type === "subtitle" || type === "wave"
        ? Math.min(0.49, 0.12 * scaleY)
        : 0.05,
  };
}

function drawSubtitleBackdropBlur(
  canvas: HTMLCanvasElement,
  source: HTMLCanvasElement,
  context: CanvasRenderingContext2D,
  rect: { x: number; y: number; width: number; height: number },
  radius: number,
  blur: number,
) {
  if (blur <= 0) return;
  if (source.width !== canvas.width || source.height !== canvas.height) {
    source.width = canvas.width;
    source.height = canvas.height;
  }
  const sourceContext = source.getContext("2d");
  if (!sourceContext) return;
  sourceContext.clearRect(0, 0, source.width, source.height);
  sourceContext.drawImage(canvas, 0, 0);

  context.save();
  traceRoundedRect(context, rect, radius);
  context.clip();
  context.setTransform(1, 0, 0, 1, 0, 0);
  context.filter = `blur(${blur}px)`;
  context.drawImage(source, 0, 0);
  context.restore();
}

function getSubtitleEffectTransform(
  effect: StorySubtitleEffect,
  progress: number,
  phase: "in" | "out",
  width: number,
  height: number,
) {
  const amount = Math.max(0, Math.min(1, progress));
  const isEntering = phase === "in";
  const transform = { opacity: 1, scale: 1, offsetX: 0, offsetY: 0 };

  if (effect === "fade") {
    transform.opacity = isEntering ? amount : 1 - amount;
  } else if (effect === "slide-left") {
    transform.offsetX = -width * 0.2 * (isEntering ? 1 - amount : amount);
  } else if (effect === "slide-right") {
    transform.offsetX = width * 0.2 * (isEntering ? 1 - amount : amount);
  } else if (effect === "slide-up") {
    transform.offsetY = -height * 0.2 * (isEntering ? 1 - amount : amount);
  } else if (effect === "slide-down") {
    transform.offsetY = height * 0.2 * (isEntering ? 1 - amount : amount);
  } else if (effect === "zoom-in") {
    transform.scale = isEntering ? 0.75 + amount * 0.25 : 1 + amount * 0.25;
  } else if (effect === "zoom-out") {
    transform.scale = isEntering ? 1.25 - amount * 0.25 : 1 - amount * 0.25;
  }
  return transform;
}

function getSubtitleAnimationTransform(
  fx: StorySubtitleFx,
  currentTime: number,
  cueStartTime: number,
  cueEndTime: number,
  width: number,
  height: number,
) {
  const result = { opacity: 1, scale: 1, offsetX: 0, offsetY: 0 };
  if (fx.inDuration > 0 && currentTime < cueStartTime + fx.inDuration) {
    const entering = getSubtitleEffectTransform(
      fx.inEffect,
      (currentTime - cueStartTime) / fx.inDuration,
      "in",
      width,
      height,
    );
    result.opacity *= entering.opacity;
    result.scale *= entering.scale;
    result.offsetX += entering.offsetX;
    result.offsetY += entering.offsetY;
  }
  const outStartTime = cueEndTime - fx.outDuration;
  if (fx.outDuration > 0 && currentTime > outStartTime) {
    const exiting = getSubtitleEffectTransform(
      fx.outEffect,
      (currentTime - outStartTime) / fx.outDuration,
      "out",
      width,
      height,
    );
    result.opacity *= exiting.opacity;
    result.scale *= exiting.scale;
    result.offsetX += exiting.offsetX;
    result.offsetY += exiting.offsetY;
  }
  return result;
}

function getAudioWaveformPeaks(buffer: AudioBuffer, peakCount = 4096) {
  const channelCount = Math.min(2, buffer.numberOfChannels);
  const peaks = Array.from(
    { length: channelCount },
    () => new Float32Array(peakCount),
  );
  const samplesPerPeak = Math.max(1, Math.floor(buffer.length / peakCount));
  const channels = Array.from({ length: channelCount }, (_, index) =>
    buffer.getChannelData(index),
  );
  for (let peakIndex = 0; peakIndex < peakCount; peakIndex += 1) {
    const start = peakIndex * samplesPerPeak;
    const end = Math.min(buffer.length, start + samplesPerPeak);
    for (let channelIndex = 0; channelIndex < channels.length; channelIndex += 1) {
      let peak = 0;
      const channel = channels[channelIndex];
      for (let sampleIndex = start; sampleIndex < end; sampleIndex += 1) {
        const sample = channel[sampleIndex];
        if (Math.abs(sample) > Math.abs(peak)) peak = sample;
      }
      peaks[channelIndex][peakIndex] = peak;
    }
  }
  return peaks;
}

function getWaveformWindowSamples(
  peaks: ArrayLike<number>,
  duration: number,
  currentTime: number,
  sampleCount: number,
) {
  if (!peaks.length || duration <= 0) return [];
  const windowDuration = Math.min(1.5, duration);
  const windowStart = Math.max(
    0,
    Math.min(duration - windowDuration, currentTime - windowDuration / 2),
  );
  return Array.from({ length: sampleCount }, (_, index) => {
    const progress = sampleCount <= 1 ? 0.5 : index / (sampleCount - 1);
    const time = windowStart + progress * windowDuration;
    const peakIndex = Math.min(
      peaks.length - 1,
      Math.floor((time / duration) * peaks.length),
    );
    return peaks[peakIndex] ?? 0;
  });
}

function getSpectrumChannelFrame(
  samples: Float32Array,
  centerSample: number,
  fftSize: number,
  binCount: number,
) {
  const real = new Float64Array(fftSize);
  const imaginary = new Float64Array(fftSize);
  const start = centerSample - Math.floor(fftSize / 2);
  for (let index = 0; index < fftSize; index += 1) {
    const sampleIndex = start + index;
    const sample =
      sampleIndex >= 0 && sampleIndex < samples.length
        ? samples[sampleIndex]
        : 0;
    const window = 0.5 - 0.5 * Math.cos((2 * Math.PI * index) / (fftSize - 1));
    real[index] = sample * window;
  }

  for (let index = 1, reversed = 0; index < fftSize; index += 1) {
    let bit = fftSize >> 1;
    for (; reversed & bit; bit >>= 1) reversed ^= bit;
    reversed ^= bit;
    if (index < reversed) {
      [real[index], real[reversed]] = [real[reversed], real[index]];
      [imaginary[index], imaginary[reversed]] = [
        imaginary[reversed],
        imaginary[index],
      ];
    }
  }

  for (let length = 2; length <= fftSize; length *= 2) {
    const angle = (-2 * Math.PI) / length;
    const stepReal = Math.cos(angle);
    const stepImaginary = Math.sin(angle);
    for (let offset = 0; offset < fftSize; offset += length) {
      let weightReal = 1;
      let weightImaginary = 0;
      const halfLength = length / 2;
      for (let index = 0; index < halfLength; index += 1) {
        const evenIndex = offset + index;
        const oddIndex = evenIndex + halfLength;
        const oddReal =
          real[oddIndex] * weightReal - imaginary[oddIndex] * weightImaginary;
        const oddImaginary =
          real[oddIndex] * weightImaginary +
          imaginary[oddIndex] * weightReal;
        real[oddIndex] = real[evenIndex] - oddReal;
        imaginary[oddIndex] = imaginary[evenIndex] - oddImaginary;
        real[evenIndex] += oddReal;
        imaginary[evenIndex] += oddImaginary;
        const nextWeightReal =
          weightReal * stepReal - weightImaginary * stepImaginary;
        weightImaginary =
          weightReal * stepImaginary + weightImaginary * stepReal;
        weightReal = nextWeightReal;
      }
    }
  }

  const magnitudes = new Float32Array(binCount);
  let maxMagnitude = 0;
  for (let index = 0; index < binCount; index += 1) {
    const fftBin = Math.max(
      1,
      Math.min(
        fftSize / 2 - 1,
        Math.floor(((index + 1) * (fftSize / 2 - 1)) / binCount),
      ),
    );
    const magnitude = Math.hypot(real[fftBin], imaginary[fftBin]);
    magnitudes[index] = magnitude;
    maxMagnitude = Math.max(maxMagnitude, magnitude);
  }
  if (maxMagnitude > 0) {
    for (let index = 0; index < binCount; index += 1) {
      magnitudes[index] /= maxMagnitude;
    }
  }
  return magnitudes;
}

async function getAudioSpectrum(
  buffer: AudioBuffer,
  isActive: () => boolean,
): Promise<StoryAudioSpectrum | null> {
  const fftSize = 1024;
  const binCount = 128;
  const maxFrames = 24000;
  const frameCount = Math.max(
    1,
    Math.min(maxFrames, Math.ceil(buffer.duration * 8)),
  );
  const channelCount = Math.min(2, buffer.numberOfChannels);
  const channels = Array.from({ length: channelCount }, (_, index) =>
    buffer.getChannelData(index),
  );
  const data = new Float32Array(frameCount * channelCount * binCount);

  for (let frameIndex = 0; frameIndex < frameCount; frameIndex += 1) {
    const centerSample = Math.round(
      ((frameIndex + 0.5) / frameCount) * buffer.length,
    );
    for (let channelIndex = 0; channelIndex < channelCount; channelIndex += 1) {
      const frame = getSpectrumChannelFrame(
        channels[channelIndex],
        centerSample,
        fftSize,
        binCount,
      );
      data.set(
        frame,
        (frameIndex * channelCount + channelIndex) * binCount,
      );
    }
    if (frameIndex % 64 === 63) {
      await new Promise<void>((resolve) => window.setTimeout(resolve, 0));
      if (!isActive()) return null;
    }
  }

  return {
    data,
    frameRate: frameCount / Math.max(buffer.duration, 0.001),
    binCount,
    channelCount,
  };
}

function scaleWaveAmplitude(
  value: number,
  scale: StoryVideoWaveAmplitudeScale,
) {
  const magnitude = Math.min(1, Math.abs(value));
  if (scale === "log") return Math.log1p(magnitude * 9) / Math.log(10);
  if (scale === "sqrt") return Math.sqrt(magnitude);
  if (scale === "cbrt") return Math.cbrt(magnitude);
  return magnitude;
}

function getSpectrumBinIndex(
  progress: number,
  binCount: number,
  scale: StoryVideoWaveFrequencyScale,
) {
  const normalized = Math.max(0, Math.min(1, progress));
  const scaled =
    scale === "log"
      ? normalized ** 2
      : scale === "rlog"
        ? 1 - (1 - normalized) ** 2
        : normalized;
  return Math.min(binCount - 1, Math.round(scaled * (binCount - 1)));
}

function createStoryBackgroundPreview(
  image: HTMLImageElement,
  ratio: "16:9" | "9:16",
  scale: number,
  effects: StoryVideoBackgroundEffects,
  renderDimensions?: { width: number; height: number },
) {
  const width =
    renderDimensions?.width ?? (ratio === "16:9" ? 1280 : 720);
  const height =
    renderDimensions?.height ?? (ratio === "16:9" ? 720 : 1280);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) return canvas;

  const imageHeight = height * scale;
  const imageWidth = (image.naturalWidth / image.naturalHeight) * imageHeight;
  context.filter = [
    `brightness(${Math.max(0, 1 + effects.brightness)})`,
    `contrast(${effects.contrast})`,
    `saturate(${effects.saturation})`,
  ].join(" ");
  context.drawImage(
    image,
    (width - imageWidth) / 2,
    (height - imageHeight) / 2,
    imageWidth,
    imageHeight,
  );
  context.filter = "none";

  if (effects.gamma !== 1 || effects.noise > 0) {
    const imageData = context.getImageData(0, 0, width, height);
    const pixels = imageData.data;
    const gamma = 1 / effects.gamma;
    const noiseAmount = (effects.noise / 100) * 51;
    for (let index = 0; index < pixels.length; index += 4) {
      for (let channel = 0; channel < 3; channel += 1) {
        const normalized = pixels[index + channel] / 255;
        const gammaCorrected = Math.pow(normalized, gamma) * 255;
        const noise = (Math.random() * 2 - 1) * noiseAmount;
        pixels[index + channel] = Math.max(
          0,
          Math.min(255, gammaCorrected + noise),
        );
      }
    }
    context.putImageData(imageData, 0, 0);
  }

  if (effects.vignette > 0) {
    const radius = Math.hypot(width, height) * 0.62;
    const vignette = context.createRadialGradient(
      width / 2,
      height / 2,
      radius * 0.18,
      width / 2,
      height / 2,
      radius,
    );
    vignette.addColorStop(0, "rgba(0, 0, 0, 0)");
    vignette.addColorStop(
      1,
      `rgba(0, 0, 0, ${Math.min(1, effects.vignette)})`,
    );
    context.fillStyle = vignette;
    context.fillRect(0, 0, width, height);
  }

  return canvas;
}

function applyStoryVideoEffects(
  canvas: HTMLCanvasElement,
  sourceCanvas: HTMLCanvasElement,
  effects: StoryVideoEffect[],
  time: number,
  renderScale = 1,
) {
  const activeEffects = effects.filter((effect) => effect.intensity > 0);
  if (!activeEffects.length) return;

  const width = canvas.width;
  const height = canvas.height;
  if (sourceCanvas.width !== width || sourceCanvas.height !== height) {
    sourceCanvas.width = width;
    sourceCanvas.height = height;
  }
  const sourceContext = sourceCanvas.getContext("2d");
  const context = canvas.getContext("2d");
  if (!sourceContext || !context) return;
  context.save();
  context.setTransform(1, 0, 0, 1, 0, 0);
  sourceContext.clearRect(0, 0, width, height);
  sourceContext.drawImage(canvas, 0, 0);

  const strength = (type: StoryVideoEffectType) =>
    activeEffects
      .filter((effect) => effect.type === type)
      .reduce((maximum, effect) => Math.max(maximum, effect.intensity / 100), 0);
  const vhs = strength("vhs");
  const flicker = strength("flicker");
  let brightness = 1 - vhs * 0.06;
  let contrast = 1 + vhs * 0.2;
  let saturation = 1 - vhs * 0.2;
  let hue = -vhs * 12;
  let blur = 0;
  let noise = Math.max(strength("noise"), vhs * 0.75);
  let chromaShift = Math.max(strength("chromashift"), vhs * 0.7);
  let scanlines = Math.max(strength("scanlines"), vhs);
  let vignette = strength("vignette");
  const grayscale = strength("grayscale");
  const negate = strength("negate");
  const flipHorizontal =
    activeEffects.some((effect) => effect.type === "hflip");
  const flipVertical = activeEffects.some((effect) => effect.type === "vflip");

  for (const effect of activeEffects) {
    const amount = effect.intensity / 100;
    if (effect.type === "eq") {
      brightness += amount * 0.18;
      contrast += amount * 0.55;
      saturation += amount * 0.3;
    } else if (effect.type === "hue") {
      hue += amount * 90;
    } else if (effect.type === "gblur") {
      blur += amount * 4 * renderScale;
    } else if (effect.type === "unsharp") {
      contrast += amount * 0.22;
    }
  }

  if (flicker > 0) {
    let flickerSeed = (Math.floor(time * 24) + 1) * 2654435761;
    const nextFlickerRandom = () => {
      flickerSeed ^= flickerSeed << 13;
      flickerSeed ^= flickerSeed >>> 17;
      flickerSeed ^= flickerSeed << 5;
      return (flickerSeed >>> 0) / 4294967296;
    };
    const eventChance = nextFlickerRandom();
    const flickerAmount = nextFlickerRandom();
    const brightnessChange =
      eventChance < 0.08
        ? -0.4 - flickerAmount * 0.35
        : (flickerAmount - 0.5) * 0.16;
    brightness *= Math.max(0.08, 1 + brightnessChange * flicker);
  }

  const filters = [
    `brightness(${Math.max(0, brightness)})`,
    `contrast(${Math.max(0, contrast)})`,
    `saturate(${Math.max(0, saturation)})`,
    `hue-rotate(${hue}deg)`,
    `grayscale(${grayscale})`,
    `invert(${negate})`,
    `blur(${blur}px)`,
  ];
  context.clearRect(0, 0, width, height);
  context.save();
  if (flipHorizontal || flipVertical) {
    context.translate(flipHorizontal ? width : 0, flipVertical ? height : 0);
    context.scale(flipHorizontal ? -1 : 1, flipVertical ? -1 : 1);
  }
  context.filter = filters.join(" ");
  context.drawImage(sourceCanvas, 0, 0);
  context.restore();
  context.filter = "none";

  if (chromaShift > 0) {
    const offset = Math.max(
      1,
      Math.round((2 + chromaShift * 7) * renderScale),
    );
    context.save();
    context.globalAlpha = 0.12 * chromaShift;
    context.globalCompositeOperation = "screen";
    context.filter = "sepia(1) saturate(6) hue-rotate(300deg)";
    context.drawImage(sourceCanvas, -offset, 0);
    context.filter = "sepia(1) saturate(6) hue-rotate(180deg)";
    context.drawImage(sourceCanvas, offset, 0);
    context.restore();
    context.filter = "none";
  }

  let seed = (Math.floor(time * 15) + 1) * 2654435761;
  const random = () => {
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    return (seed >>> 0) / 4294967296;
  };

  if (vhs > 0) {
    context.save();
    for (let index = 0; index < Math.ceil(8 * vhs); index += 1) {
      const bandY = Math.floor(random() * height);
      const bandHeight = Math.max(2, Math.round(height * 0.004));
      const offset = Math.round(
        (random() - 0.5) * 18 * vhs * renderScale,
      );
      context.drawImage(
        sourceCanvas,
        0,
        bandY,
        width,
        bandHeight,
        offset,
        bandY,
        width,
        bandHeight,
      );
    }
    context.restore();
  }

  if (scanlines > 0) {
    context.save();
    context.fillStyle = `rgba(0, 0, 0, ${0.22 * scanlines})`;
    const lineSpacing = Math.max(3, Math.round(height / 240));
    for (let lineY = 0; lineY < height; lineY += lineSpacing) {
      context.fillRect(0, lineY, width, Math.max(1, Math.round(renderScale)));
    }
    context.restore();
  }

  if (noise > 0) {
    context.save();
    context.globalAlpha = 0.35 * noise;
    const speckCount = Math.round((width * height) / 700 * noise);
    for (let index = 0; index < speckCount; index += 1) {
      const shade = random() > 0.5 ? 255 : 0;
      const pixelSize = Math.max(1, Math.round(renderScale));
      context.fillStyle = `rgb(${shade}, ${shade}, ${shade})`;
      context.fillRect(
        Math.floor(random() * width),
        Math.floor(random() * height),
        random() > 0.9 ? pixelSize * 2 : pixelSize,
        pixelSize,
      );
    }
    context.restore();
  }

  if (vignette > 0) {
    const radius = Math.hypot(width, height) * 0.7;
    const gradient = context.createRadialGradient(
      width / 2,
      height / 2,
      radius * 0.3,
      width / 2,
      height / 2,
      radius,
    );
    gradient.addColorStop(0, "rgba(0, 0, 0, 0)");
    gradient.addColorStop(1, `rgba(0, 0, 0, ${0.8 * vignette})`);
    context.fillStyle = gradient;
    context.fillRect(0, 0, width, height);
  }
  context.restore();
}

function drawStoryPreviewCanvas(
  canvas: HTMLCanvasElement,
  subtitleBlurCanvas: HTMLCanvasElement,
  videoEffectsCanvas: HTMLCanvasElement,
  ratio: "16:9" | "9:16",
  subtitle: string,
  subtitleCharacter: string,
  backgroundPreview: HTMLCanvasElement | null,
  layers: StoryVideoLayer[],
  videoEffects: StoryVideoEffect[],
  waveformPeaks: Float32Array[],
  spectrum: StoryAudioSpectrum | null,
  waveformDuration: number,
  selectedLayerId: string | null,
  timelineCurrentTime: number,
  cueStartTime: number | null,
  cueEndTime: number | null,
  renderDimensions?: { width: number; height: number },
) {
  const width = ratio === "16:9" ? 1280 : 720;
  const height = ratio === "16:9" ? 720 : 1280;
  const outputWidth = renderDimensions?.width ?? width;
  const outputHeight = renderDimensions?.height ?? height;
  if (canvas.width !== outputWidth) canvas.width = outputWidth;
  if (canvas.height !== outputHeight) canvas.height = outputHeight;

  const context = canvas.getContext("2d");
  if (!context) return;
  const renderScale = outputWidth / width;
  context.setTransform(renderScale, 0, 0, renderScale, 0, 0);

  const background = context.createLinearGradient(0, 0, width, height);
  background.addColorStop(0, "#111827");
  background.addColorStop(0.52, "#1e1b4b");
  background.addColorStop(1, "#09090f");
  context.fillStyle = background;
  context.fillRect(0, 0, width, height);
  if (backgroundPreview) {
    context.drawImage(backgroundPreview, 0, 0, width, height);
    context.fillStyle = "rgba(2, 6, 23, 0.28)";
    context.fillRect(0, 0, width, height);
  }

  for (const layer of layers) {
    const x = layer.x * width;
    const y = layer.y * height;
    if (layer.type === "text") {
      const style = layer.textStyle ?? DEFAULT_STORY_VIDEO_TEXT_STYLE;
      const layout = getStoryVideoTextLayout(layer, width, height, context);
      const family = style.fontFamily.includes(" ")
        ? `"${style.fontFamily}"`
        : style.fontFamily;
      const centerX = layout.box.x + layout.box.width / 2;
      const centerY = layout.box.y + layout.box.height / 2;
      const localBox = {
        ...layout.box,
        x: layout.box.x - centerX,
        y: layout.box.y - centerY,
      };
      context.save();
      context.translate(centerX, centerY);
      context.rotate((style.rotation * Math.PI) / 180);
      context.font = `${style.italic ? "italic " : ""}${style.bold ? "700" : "400"} ${style.fontSize}px ${family}`;
      context.textAlign = style.align;

      if (style.backgroundAlpha > 0) {
        context.globalAlpha = style.backgroundAlpha / 100;
        context.fillStyle = style.backgroundColor;
        traceRoundedRect(context, localBox, style.backgroundRadius);
        context.fill();
        context.globalAlpha = 1;
      }

      drawTextOutline(context, localBox, style);

      context.fillStyle = style.color;
      layout.lines.forEach((line, index) => {
        const baseline = layout.baselineY - centerY + index * layout.lineHeight;
        const textX = layout.x - centerX;
        context.fillText(line, textX, baseline);
        if (style.underline) {
          const lineWidth = layout.lineWidths[index] ?? 0;
          const lineStart =
            style.align === "left"
              ? textX
              : style.align === "right"
                ? textX - lineWidth
                : textX - lineWidth / 2;
          context.strokeStyle = style.color;
          context.lineWidth = Math.max(1, layout.fontSize / 16);
          context.beginPath();
          context.moveTo(lineStart, baseline + layout.fontSize * 0.12);
          context.lineTo(
            lineStart + lineWidth,
            baseline + layout.fontSize * 0.12,
          );
          context.stroke();
        }
      });
      context.restore();
    } else if (layer.type === "subtitle") {
      const card = getSubtitleLayerRect(layer, width, height);
      const { x: cardX, y: cardY, width: cardWidth, height: cardHeight } = card;
      const centerX = cardX + cardWidth / 2;
      const centerY = cardY + cardHeight / 2;
      const localCard = {
        x: -cardWidth / 2,
        y: -cardHeight / 2,
        width: cardWidth,
        height: cardHeight,
      };
      const commonStyle =
        layer.subtitleCommonStyle ?? DEFAULT_STORY_SUBTITLE_COMMON_STYLE;
      const contentStyle =
        layer.subtitleContentStyle ?? DEFAULT_STORY_SUBTITLE_CONTENT_STYLE;
      const characterStyle =
        layer.subtitleCharacterStyle ?? DEFAULT_STORY_SUBTITLE_CHARACTER_STYLE;

      context.save();
      context.translate(centerX, centerY);
      context.rotate((commonStyle.rotation * Math.PI) / 180);
      drawSubtitleBackdropBlur(
        canvas,
        subtitleBlurCanvas,
        context,
        localCard,
        commonStyle.backgroundRadius,
        commonStyle.backgroundBlur,
      );
      if (commonStyle.backgroundAlpha > 0) {
        context.globalAlpha = commonStyle.backgroundAlpha / 100;
        context.fillStyle = commonStyle.backgroundColor;
        traceRoundedRect(context, localCard, commonStyle.backgroundRadius);
        context.fill();
        context.globalAlpha = 1;
      }
      drawTextOutline(context, localCard, commonStyle);

      const subtitleFx = { ...DEFAULT_STORY_SUBTITLE_FX, ...layer.subtitleFx };
      const animation =
        cueStartTime !== null && cueEndTime !== null
          ? getSubtitleAnimationTransform(
              subtitleFx,
              timelineCurrentTime,
              cueStartTime,
              cueEndTime,
              cardWidth,
              cardHeight,
            )
          : { opacity: 1, scale: 1, offsetX: 0, offsetY: 0 };
      context.save();
      context.globalAlpha *= animation.opacity;
      context.translate(animation.offsetX, animation.offsetY);
      context.scale(animation.scale, animation.scale);

      const characterPadding = Math.max(8, characterStyle.paddingX);
      const characterAnchorX =
        characterStyle.align === "left"
          ? localCard.x + characterPadding
          : characterStyle.align === "right"
            ? localCard.x + cardWidth - characterPadding
            : 0;
      const subtitleTextTop = localCard.y + commonStyle.paddingY;
      const characterBaseline =
        subtitleTextTop +
        characterStyle.paddingY +
        characterStyle.fontSize * 0.8;
      drawStyledSubtitleText(
        context,
        subtitleCharacter,
        characterStyle,
        characterAnchorX,
        characterBaseline,
        cardWidth - characterPadding * 2,
        1,
        true,
      );

      const contentPadding = Math.max(8, commonStyle.paddingX);
      const characterRowHeight = subtitleCharacter.trim()
        ? characterStyle.fontSize * 1.2 + characterStyle.paddingY * 2
        : 0;
      const contentAnchorX =
        contentStyle.align === "left"
          ? localCard.x + contentPadding
          : contentStyle.align === "right"
            ? localCard.x + cardWidth - contentPadding
            : 0;
      const contentBaseline =
        subtitleTextTop +
        characterRowHeight +
        contentStyle.paddingY +
        contentStyle.fontSize * 0.8;
      const contentLineHeight = contentStyle.fontSize * 1.2;
      const contentMaxLines = Math.max(
        1,
        Math.min(
          3,
          Math.floor(
            (localCard.y + cardHeight * 0.96 - contentBaseline) /
              contentLineHeight,
          ) + 1,
        ),
      );
      drawStyledSubtitleText(
        context,
        subtitle,
        contentStyle,
        contentAnchorX,
        contentBaseline,
        cardWidth - contentPadding * 2,
        contentMaxLines,
      );
      context.restore();
      context.restore();
    } else {
      const style = {
        ...DEFAULT_STORY_VIDEO_WAVE_STYLE,
        ...layer.waveStyle,
      };
      const barCount = Math.max(8, Math.min(128, Math.round(style.barCount)));
      const visualization: StoryVideoWaveVisualization =
        style.visualization ?? "waveform";
      const amplitudeScale = style.amplitudeScale ?? "linear";
      const frequencyScale = style.frequencyScale ?? "linear";
      const splitChannels = style.splitChannels ?? false;
      const drawMode = style.drawMode ?? "scale";
      const spectrumFramePosition = spectrum
        ? Math.max(
            0,
            Math.min(
              spectrum.data.length /
                (spectrum.channelCount * spectrum.binCount) -
                1,
              timelineCurrentTime * spectrum.frameRate,
            ),
          )
        : 0;
      const spectrumFrameIndex = Math.floor(spectrumFramePosition);
      const spectrumFrameProgress =
        spectrumFramePosition - spectrumFrameIndex;
      const spectrumChannels =
        spectrum && visualization === "spectrum"
          ? Array.from({ length: spectrum.channelCount }, (_, channelIndex) => {
              const start =
                (spectrumFrameIndex * spectrum.channelCount + channelIndex) *
                spectrum.binCount;
              const nextStart =
                (Math.min(
                  spectrumFrameIndex + 1,
                  spectrum.data.length /
                    (spectrum.channelCount * spectrum.binCount) -
                    1,
                ) *
                  spectrum.channelCount +
                  channelIndex) *
                spectrum.binCount;
              return Array.from({ length: barCount }, (_, index) => {
                const binIndex = getSpectrumBinIndex(
                  barCount <= 1 ? 0.5 : index / (barCount - 1),
                  spectrum.binCount,
                  frequencyScale,
                );
                const current = spectrum.data[start + binIndex] ?? 0;
                const next = spectrum.data[nextStart + binIndex] ?? current;
                return current + (next - current) * spectrumFrameProgress;
              });
            })
          : [];
      const waveformChannels =
        visualization === "waveform"
          ? waveformPeaks.map((peaks) =>
              getWaveformWindowSamples(
                peaks,
                waveformDuration,
                timelineCurrentTime,
                barCount,
              ),
            )
          : [];
      const sourceChannels =
        visualization === "spectrum" ? spectrumChannels : waveformChannels;
      const channelsToDraw =
        splitChannels && sourceChannels.length > 1
          ? sourceChannels
          : sourceChannels.length
            ? [
                Array.from({ length: barCount }, (_, index) =>
                  sourceChannels.reduce((strongest, channel) =>
                    Math.abs(channel[index] ?? 0) >
                    Math.abs(strongest)
                      ? (channel[index] ?? 0)
                      : strongest,
                  0),
                ),
              ]
            : [];
      if (channelsToDraw.length) {
        const minDimension = Math.min(width, height);
        const waveWidth = width * 0.32 * (layer.scaleX ?? 1);
        const waveHeight = minDimension * 0.24 * (layer.scaleY ?? 1);
        const laneHeight = waveHeight / channelsToDraw.length;
        const gradient = context.createLinearGradient(
          x - waveWidth / 2,
          y,
          x + waveWidth / 2,
          y,
        );
        gradient.addColorStop(0, style.color);
        gradient.addColorStop(0.5, style.accentColor);
        gradient.addColorStop(1, style.color);

        context.save();
        context.globalAlpha = style.opacity / 100;
        context.strokeStyle = gradient;
        context.fillStyle = gradient;
        context.shadowColor = style.accentColor;
        context.shadowBlur = style.glow;
        context.lineWidth = Math.max(1, minDimension * 0.003);
        channelsToDraw.forEach((samples, channelIndex) => {
          const centerY = y - waveHeight / 2 + laneHeight * (channelIndex + 0.5);
          const spacing = waveWidth / Math.max(1, samples.length);
          const pointRadius = Math.max(1, Math.min(4, spacing * 0.18));
          const points = samples.map((sample, index) => {
            const amplitude = scaleWaveAmplitude(sample, amplitudeScale);
            return {
              x: x - waveWidth / 2 + (index + 0.5) * spacing,
              y:
                centerY -
                Math.sign(sample) *
                  amplitude *
                  laneHeight *
                  0.48 *
                  style.amplitude,
              amplitude,
            };
          });

          if (visualization === "spectrum") {
            const isBarMode = style.display === "bar";
            const isDotMode = style.display === "dot";
            if (isBarMode) {
              const barWidth =
                drawMode === "full" ? spacing : Math.max(1, spacing * 0.68);
              points.forEach((point) => {
                const barHeight = Math.max(
                  1,
                  point.amplitude * laneHeight * 0.92 * style.amplitude,
                );
                context.fillRect(
                  point.x - barWidth / 2,
                  centerY + laneHeight * 0.46 - barHeight,
                  barWidth,
                  barHeight,
                );
              });
            } else if (isDotMode) {
              points.forEach((point) => {
                const dotY =
                  centerY +
                  laneHeight * 0.46 -
                  point.amplitude * laneHeight * 0.92 * style.amplitude;
                context.beginPath();
                context.arc(point.x, dotY, pointRadius, 0, Math.PI * 2);
                context.fill();
              });
            } else {
              context.beginPath();
              points.forEach((point, index) => {
                const pointY =
                  centerY +
                  laneHeight * 0.46 -
                  point.amplitude * laneHeight * 0.92 * style.amplitude;
                if (index === 0) context.moveTo(point.x, pointY);
                else context.lineTo(point.x, pointY);
              });
              context.stroke();
            }
            return;
          }

          if (style.display === "circle") {
            const innerRadius = Math.min(waveHeight * 0.18, waveWidth * 0.18);
            points.forEach((point, index) => {
              const angle = (index / points.length) * Math.PI * 2;
              const outerRadius =
                innerRadius + point.amplitude * laneHeight * 0.48 * style.amplitude;
              context.beginPath();
              context.moveTo(
                x + Math.cos(angle) * innerRadius,
                y + Math.sin(angle) * innerRadius,
              );
              context.lineTo(
                x + Math.cos(angle) * outerRadius,
                y + Math.sin(angle) * outerRadius,
              );
              context.stroke();
            });
          } else if (style.display === "point") {
            points.forEach((point) => {
              context.beginPath();
              context.arc(point.x, point.y, pointRadius, 0, Math.PI * 2);
              context.fill();
            });
          } else if (style.display === "p2p") {
            context.beginPath();
            points.forEach((point, index) => {
              if (index === 0) context.moveTo(point.x, point.y);
              else context.lineTo(point.x, point.y);
            });
            context.stroke();
          } else {
            const barWidth =
              drawMode === "full" ? spacing : Math.max(1, spacing * 0.68);
            points.forEach((point) => {
              const magnitude = Math.max(
                1,
                point.amplitude * laneHeight * 0.48 * style.amplitude,
              );
              const barX = point.x - barWidth / 2;
              if (style.display === "mirror") {
                context.fillRect(barX, centerY - magnitude, barWidth, magnitude);
                context.fillRect(barX, centerY, barWidth, magnitude);
              } else if (style.display === "cline" || style.display === "bars") {
                context.fillRect(
                  barX,
                  centerY - magnitude / 2,
                  barWidth,
                  magnitude,
                );
              } else {
                context.fillRect(
                  barX,
                  Math.min(centerY, point.y),
                  barWidth,
                  Math.abs(point.y - centerY),
                );
              }
            });
          }
        });
        context.restore();
      }
    }
  }

  applyStoryVideoEffects(
    canvas,
    videoEffectsCanvas,
    videoEffects,
    timelineCurrentTime,
    renderScale,
  );

  const selectedLayer = layers.find((layer) => layer.id === selectedLayerId);
  if (selectedLayer) {
    const padding = Math.max(5, width / 180);
    context.save();
    context.strokeStyle = "#f472b6";
    context.lineWidth = Math.max(2, width / 500);
    context.setLineDash([Math.max(6, width / 100), Math.max(4, width / 160)]);
    if (selectedLayer.type === "text") {
      const style = selectedLayer.textStyle ?? DEFAULT_STORY_VIDEO_TEXT_STYLE;
      const layout = getStoryVideoTextLayout(
        selectedLayer,
        width,
        height,
        context,
      );
      const centerX = layout.box.x + layout.box.width / 2;
      const centerY = layout.box.y + layout.box.height / 2;
      const selectionBox = {
        x: -layout.box.width / 2 - padding,
        y: -layout.box.height / 2 - padding,
        width: layout.box.width + padding * 2,
        height: layout.box.height + padding * 2,
      };
      context.translate(centerX, centerY);
      context.rotate((style.rotation * Math.PI) / 180);
      traceRoundedRect(context, selectionBox, style.backgroundRadius + padding);
      context.stroke();
    } else if (selectedLayer.type === "subtitle") {
      const rect = getSubtitleLayerRect(selectedLayer, width, height);
      const centerX = rect.x + rect.width / 2;
      const centerY = rect.y + rect.height / 2;
      const commonStyle =
        selectedLayer.subtitleCommonStyle ??
        DEFAULT_STORY_SUBTITLE_COMMON_STYLE;
      const handleSize = Math.max(12, width / 100);
      context.translate(centerX, centerY);
      context.rotate((commonStyle.rotation * Math.PI) / 180);
      traceRoundedRect(
        context,
        {
          x: -rect.width / 2 - padding,
          y: -rect.height / 2 - padding,
          width: rect.width + padding * 2,
          height: rect.height + padding * 2,
        },
        commonStyle.backgroundRadius + padding,
      );
      context.stroke();
      context.setLineDash([]);
      for (const { directionX, directionY } of subtitleResizeHandleDirections) {
        const handleX = (rect.width / 2) * directionX;
        const handleY = (rect.height / 2) * directionY;
        context.fillStyle = "#ffffff";
        context.fillRect(
          handleX - handleSize / 2,
          handleY - handleSize / 2,
          handleSize,
          handleSize,
        );
        context.strokeRect(
          handleX - handleSize / 2,
          handleY - handleSize / 2,
          handleSize,
          handleSize,
        );
      }
    } else {
      const bounds = getStoryVideoLayerBounds(
        selectedLayer,
        width,
        height,
        context,
      );
      context.strokeRect(
        bounds.x - padding,
        bounds.y - padding,
        bounds.width + padding * 2,
        bounds.height + padding * 2,
      );
    }
    context.restore();
  }
}

function getAudioDuration(url: string) {
  return new Promise<number>((resolve, reject) => {
    const audio = new Audio();
    const cleanup = () => {
      audio.removeEventListener("loadedmetadata", handleLoadedMetadata);
      audio.removeEventListener("error", handleError);
      audio.removeAttribute("src");
      audio.load();
    };
    const handleLoadedMetadata = () => {
      const { duration } = audio;
      cleanup();
      if (Number.isFinite(duration) && duration > 0) {
        resolve(duration);
      } else {
        reject(new Error("Không xác định được thời lượng audio."));
      }
    };
    const handleError = () => {
      cleanup();
      reject(new Error("Không thể đọc metadata của audio."));
    };

    audio.preload = "metadata";
    audio.addEventListener("loadedmetadata", handleLoadedMetadata, {
      once: true,
    });
    audio.addEventListener("error", handleError, { once: true });
    audio.src = url;
    audio.load();
  });
}

function isTextFieldTarget(target: EventTarget | null) {
  if (!(target instanceof Element)) return false;
  if (
    target.closest(
      'textarea, select, [role="textbox"], [role="searchbox"], [contenteditable="true"]',
    )
  ) {
    return true;
  }

  const input = target.closest("input");
  if (!(input instanceof HTMLInputElement)) return false;
  return ![
    "button",
    "submit",
    "reset",
    "checkbox",
    "radio",
    "range",
    "file",
    "color",
  ].includes(input.type);
}

export default function StoryEditorPage() {
  return (
    <StoryEditorProvider>
      <StoryEditorLayout />
    </StoryEditorProvider>
  );
}

function StoryEditorLayout() {
  const {
    activeProject,
    projects,
    isLoadingProjects,
    loadingProjectId,
    error,
    isSavingProject,
    stopParagraphPlayback,
    setProjectListOpen,
    setActiveProject,
    loadProjects,
    openProject,
    closeProject,
    replaceProjectParagraphs,
    saveProject,
  } = useStoryEditorContext();
  useEffect(() => {
    if (activeProject) updateStoryProjectUrl(activeProject);
  }, [activeProject?.id, activeProject?.title]);

  const [menuAnchor, setMenuAnchor] = useState<HTMLElement | null>(null);
  const [activeMenu, setActiveMenu] = useState<EditorMenu | null>(null);
  const [exportDialogOpen, setExportDialogOpen] = useState(false);
  const [exportCleanupDialogOpen, setExportCleanupDialogOpen] = useState(false);
  const [isCleaningExports, setIsCleaningExports] = useState(false);
  const [exportCleanupError, setExportCleanupError] = useState<string | null>(
    null,
  );
  const [exportCleanupNotice, setExportCleanupNotice] = useState<string | null>(
    null,
  );
  const [createStoryDialogOpen, setCreateStoryDialogOpen] = useState(false);
  const [newStoryTitle, setNewStoryTitle] = useState("");
  const [isCreatingStory, setIsCreatingStory] = useState(false);
  const [createStoryError, setCreateStoryError] = useState<string | null>(null);
  const [leftPanelTab, setLeftPanelTab] = useState<"subtitles" | "sound">(
    "subtitles",
  );
  const [subtitleScrollRequest, setSubtitleScrollRequest] = useState<{
    paragraphId: string;
    requestId: number;
  } | null>(null);
  const [timelineCues, setTimelineCues] = useState<StoryTimelineCue[]>([]);
  const [timelineCurrentTime, setTimelineCurrentTime] = useState(0);
  const [previewRatio, setPreviewRatio] = useState<"16:9" | "9:16">("16:9");
  const [videoPanelTab, setVideoPanelTab] = useState("video");
  const [videoLayers, setVideoLayers] = useState<StoryVideoLayer[]>([]);
  const [videoEffects, setVideoEffects] = useState<StoryVideoEffect[]>([]);
  const videoEditorDraftRef = useRef<StoryVideoEditorSettings>(
    DEFAULT_STORY_VIDEO_EDITOR_SETTINGS,
  );
  const [isDraggingVideoLayer, setIsDraggingVideoLayer] = useState(false);
  const [isScalingVideoLayer, setIsScalingVideoLayer] = useState(false);
  const [backgroundImageUrl, setBackgroundImageUrl] = useState<string | null>(
    null,
  );
  const [backgroundImageAsset, setBackgroundImageAsset] =
    useState<StoryVideoBackgroundAsset | null>(null);
  const [backgroundImageName, setBackgroundImageName] = useState("");
  const [backgroundImage, setBackgroundImage] =
    useState<HTMLImageElement | null>(null);
  const [backgroundScale, setBackgroundScale] = useState(1);
  const [backgroundEffects, setBackgroundEffects] =
    useState<StoryVideoBackgroundEffects>(
      DEFAULT_STORY_VIDEO_BACKGROUND_EFFECTS,
    );
  const [masterWaveformPeaks, setMasterWaveformPeaks] = useState<
    Float32Array[]
  >([]);
  const [masterAudioSpectrum, setMasterAudioSpectrum] =
    useState<StoryAudioSpectrum | null>(null);
  const [isLoadingMasterWaveform, setIsLoadingMasterWaveform] = useState(false);
  const [masterWaveformError, setMasterWaveformError] = useState<string | null>(
    null,
  );
  const [backgroundError, setBackgroundError] = useState("");
  const [isCanvasDropTarget, setIsCanvasDropTarget] = useState(false);
  const [isPlayingTimeline, setIsPlayingTimeline] = useState(false);
  const [timelinePlaybackError, setTimelinePlaybackError] = useState<
    string | null
  >(null);
  const [previewFullscreenError, setPreviewFullscreenError] = useState<
    string | null
  >(null);
  const [isPreviewFullscreen, setIsPreviewFullscreen] = useState(false);
  const buildTimelineHandlerRef = useRef<() => void>(() => {});
  const subtitleScrollRequestIdRef = useRef(0);
  const stableBuildTimelineHandler = useCallback(
    () => buildTimelineHandlerRef.current(),
    [],
  );
  const handleTimelineCueSelect = useCallback((paragraphId: string) => {
    setLeftPanelTab("subtitles");
    setSubtitleScrollRequest({
      paragraphId,
      requestId: ++subtitleScrollRequestIdRef.current,
    });
  }, []);
  const projectIdRef = useRef<string | null>(activeProject?.id ?? null);
  const activeProjectRef = useRef(activeProject);
  const musicTrackSaveTimeoutRef = useRef<number | null>(null);
  const videoEditorSaveTimeoutRef = useRef<number | null>(null);
  const pendingVideoEditorSaveRef = useRef<Story | null>(null);
  const skipVideoEditorAutosaveProjectIdRef = useRef<string | null>(null);
  const timelineCuesRef = useRef(timelineCues);
  const musicTracks = activeProject?.musicTracks ?? [];
  const musicTracksRef = useRef(musicTracks);
  const timelineCurrentTimeRef = useRef(0);
  const timelineContentEndRef = useRef(0);
  const playbackClockRef = useRef<{
    wallTime: number;
    timelineTime: number;
  } | null>(null);
  const timelineAudioRef = useRef<HTMLAudioElement | null>(null);
  const timelineAudioCueIdRef = useRef<string | null>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const previewCanvasContainerRef = useRef<HTMLDivElement | null>(null);
  const subtitleBlurCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const videoEffectsCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const videoLayerDragRef = useRef<
    | {
        mode: "move";
        layerId: string;
        pointerId: number;
        offsetX: number;
        offsetY: number;
      }
    | {
        mode: "resize";
        layerId: string;
        pointerId: number;
        centerX: number;
        centerY: number;
        rotation: number;
        directionX: -1 | 0 | 1;
        directionY: -1 | 0 | 1;
        resizeX: boolean;
        resizeY: boolean;
        startDistanceX: number;
        startDistanceY: number;
        startScaleX: number;
        startScaleY: number;
      }
    | null
  >(null);
  const backgroundImageUrlRef = useRef<string | null>(null);
  const videoLayerSequenceRef = useRef<Record<StoryVideoLayerType, number>>({
    text: 0,
    subtitle: 0,
    wave: 0,
  });
  useEffect(
    () => () => {
      if (musicTrackSaveTimeoutRef.current !== null) {
        window.clearTimeout(musicTrackSaveTimeoutRef.current);
      }
      if (videoEditorSaveTimeoutRef.current !== null) {
        window.clearTimeout(videoEditorSaveTimeoutRef.current);
      }
      if (pendingVideoEditorSaveRef.current) {
        void saveProject(pendingVideoEditorSaveRef.current);
      }
      if (backgroundImageUrlRef.current) {
        URL.revokeObjectURL(backgroundImageUrlRef.current);
      }
    },
    [],
  );
  useEffect(() => {
    const syncFullscreenState = () => {
      setIsPreviewFullscreen(
        document.fullscreenElement === previewCanvasContainerRef.current,
      );
    };
    document.addEventListener("fullscreenchange", syncFullscreenState);
    return () =>
      document.removeEventListener("fullscreenchange", syncFullscreenState);
  }, []);
  useEffect(() => {
    if (!backgroundImageUrl) {
      setBackgroundImage(null);
      return;
    }

    let active = true;
    const image = new Image();
    image.onload = () => {
      if (active) {
        setBackgroundError("");
        setBackgroundImage(image);
      }
    };
    image.onerror = () => {
      if (active) {
        setBackgroundError("Không thể tải hình nền này.");
        setBackgroundImage(null);
      }
    };
    image.src = backgroundImageUrl;
    return () => {
      active = false;
      image.onload = null;
      image.onerror = null;
    };
  }, [backgroundImageUrl]);
  const timelineMasterAudio = activeProject?.timelineMasterAudio;
  useEffect(() => {
    const audioUrl = timelineMasterAudio?.url;
    setMasterWaveformPeaks([]);
    setMasterAudioSpectrum(null);
    setMasterWaveformError(null);
    if (!audioUrl) {
      setIsLoadingMasterWaveform(false);
      return;
    }

    let active = true;
    let audioContext: AudioContext | null = null;
    const abortController = new AbortController();
    const closeAudioContext = () => {
      const currentContext = audioContext;
      audioContext = null;
      if (currentContext && currentContext.state !== "closed") {
        void currentContext.close();
      }
    };
    setIsLoadingMasterWaveform(true);
    const loadWaveform = async () => {
      try {
        const response = await fetch(audioUrl, {
          signal: abortController.signal,
        });
        if (!response.ok) {
          throw new Error("Không tải được Master Audio để tạo waveform.");
        }
        const audioData = await response.arrayBuffer();
        audioContext = new window.AudioContext();
        const audioBuffer = await audioContext.decodeAudioData(audioData);
        if (active) {
          setMasterWaveformPeaks(getAudioWaveformPeaks(audioBuffer));
          const spectrum = await getAudioSpectrum(audioBuffer, () => active);
          if (spectrum && active) setMasterAudioSpectrum(spectrum);
        }
      } catch (error) {
        if (active && !abortController.signal.aborted) {
          setMasterWaveformError(
            error instanceof Error
              ? error.message
              : "Không thể đọc dữ liệu Master Audio.",
          );
        }
      } finally {
        if (active) setIsLoadingMasterWaveform(false);
        closeAudioContext();
      }
    };
    void loadWaveform();

    return () => {
      active = false;
      abortController.abort();
      closeAudioContext();
    };
  }, [timelineMasterAudio?.url]);
  const timelineContentEnd = timelineCues.reduce(
    (latest, cue) => Math.max(latest, cue.endTime),
    musicTracks.reduce(
      (latest, track) =>
        Math.max(latest, ...track.clips.map((clip) => clip.endTime)),
      0,
    ),
  );
  const hasTimelinePlayback =
    timelineCues.length > 0 ||
    musicTracks.some((track) => track.clips.length > 0);
  const activePreviewCue = timelineCues.find(
    (cue) =>
      timelineCurrentTime >= cue.startTime && timelineCurrentTime < cue.endTime,
  );
  const activePreviewCharacterName =
    activeProject?.characters.find(
      (character) => character.id === activePreviewCue?.characterId,
    )?.name ?? "";
  const selectedVideoLayer =
    videoLayers.find((layer) => layer.id === videoPanelTab) ?? null;
  const videoPreviewTime = timelineCurrentTime;
  const backgroundPreview = useMemo(
    () =>
      backgroundImage?.naturalHeight
        ? createStoryBackgroundPreview(
            backgroundImage,
            previewRatio,
            backgroundScale,
            backgroundEffects,
          )
        : null,
    [backgroundEffects, backgroundImage, backgroundScale, previewRatio],
  );
  const allParagraphsReady = Boolean(
    activeProject?.paragraphs.length &&
    activeProject.paragraphs.every(
      (paragraph) =>
        Boolean(paragraph.audioUrl) &&
        Boolean(paragraph.text.trim()) &&
        typeof paragraph.duration === "number" &&
        Number.isFinite(paragraph.duration) &&
        paragraph.duration > 0,
    ),
  );

  useEffect(() => {
    if (!previewCanvasRef.current) return;
    const subtitleBlurCanvas =
      subtitleBlurCanvasRef.current ?? document.createElement("canvas");
    subtitleBlurCanvasRef.current = subtitleBlurCanvas;
    const videoEffectsCanvas =
      videoEffectsCanvasRef.current ?? document.createElement("canvas");
    videoEffectsCanvasRef.current = videoEffectsCanvas;
    drawStoryPreviewCanvas(
      previewCanvasRef.current,
      subtitleBlurCanvas,
      videoEffectsCanvas,
      previewRatio,
      activePreviewCue?.text ?? "",
      activePreviewCharacterName,
      backgroundPreview,
      videoLayers,
      videoEffects,
      masterWaveformPeaks,
      masterAudioSpectrum,
      timelineMasterAudio?.duration ?? 0,
      isPreviewFullscreen ? null : (selectedVideoLayer?.id ?? null),
      videoPreviewTime,
      activePreviewCue?.startTime ?? null,
      activePreviewCue?.endTime ?? null,
    );
  }, [
    activePreviewCue,
    activePreviewCharacterName,
    backgroundPreview,
    masterAudioSpectrum,
    masterWaveformPeaks,
    videoEffects,
    isPreviewFullscreen,
    previewRatio,
    selectedVideoLayer?.id,
    videoPreviewTime,
    videoLayers,
    timelineMasterAudio?.duration,
  ]);

  const togglePreviewFullscreen = async () => {
    const container = previewCanvasContainerRef.current;
    if (!container) return;
    try {
      if (document.fullscreenElement === container) {
        await document.exitFullscreen();
      } else {
        await container.requestFullscreen();
      }
    } catch (error) {
      setPreviewFullscreenError(
        `Không thể mở toàn màn hình: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  };

  const updateVideoLayers = useCallback(
    (update: (current: StoryVideoLayer[]) => StoryVideoLayer[]) => {
      const layers = update(videoEditorDraftRef.current.layers);
      videoEditorDraftRef.current = {
        ...videoEditorDraftRef.current,
        layers,
      };
      setVideoLayers(layers);
    },
    [],
  );

  const queueVideoEditorSave = useCallback(() => {
    const project = activeProjectRef.current;
    if (!project || project.id !== projectIdRef.current) return;

    const videoEditorSettings = videoEditorDraftRef.current;
    const updatedProject: Story = {
      ...project,
      timelineCues: undefined,
      musicTracks: undefined,
      videoEditorSettings,
    };
    activeProjectRef.current = updatedProject;
    setActiveProject((current) =>
      current?.id === project.id
        ? {
            ...current,
            videoEditorSettings,
          }
        : current,
    );
    pendingVideoEditorSaveRef.current = updatedProject;

    if (videoEditorSaveTimeoutRef.current !== null) {
      window.clearTimeout(videoEditorSaveTimeoutRef.current);
    }
    videoEditorSaveTimeoutRef.current = window.setTimeout(() => {
      videoEditorSaveTimeoutRef.current = null;
      const pendingProject = pendingVideoEditorSaveRef.current;
      if (!pendingProject || pendingProject.id !== project.id) return;
      pendingVideoEditorSaveRef.current = null;
      void saveProject(pendingProject);
    }, 500);
  }, [saveProject, setActiveProject]);

  const handleBackgroundFile = async (file: File) => {
    const projectId = activeProjectRef.current?.id;
    if (!projectId) {
      setBackgroundError("Hãy mở hoặc tạo project trước khi lưu ảnh nền.");
      return;
    }

    setBackgroundError("");
    try {
      const response = await fetch(
        `/api/stories/${projectId}/video-background`,
        {
          method: "PUT",
          headers: {
            "Content-Type": file.type,
            "X-File-Name": encodeURIComponent(file.name),
          },
          body: file,
        },
      );
      const data = (await response.json()) as {
        error?: string;
        backgroundImage?: StoryVideoBackgroundAsset;
      };
      if (!response.ok || !data.backgroundImage) {
        throw new Error(data.error || "Không thể lưu ảnh nền vào project.");
      }

      if (backgroundImageUrlRef.current?.startsWith("blob:")) {
        URL.revokeObjectURL(backgroundImageUrlRef.current);
      }
      backgroundImageUrlRef.current = data.backgroundImage.url;
      videoEditorDraftRef.current = {
        ...videoEditorDraftRef.current,
        backgroundImage: data.backgroundImage,
        backgroundScale: 1,
      };
      setBackgroundImageAsset(data.backgroundImage);
      setBackgroundImageUrl(data.backgroundImage.url);
      setBackgroundImageName(data.backgroundImage.name);
      setBackgroundScale(1);
      setBackgroundError("");
      queueVideoEditorSave();
    } catch (error) {
      setBackgroundError(
        error instanceof Error
          ? error.message
          : "Không thể lưu ảnh nền vào project.",
      );
    }
  };

  const addVideoLayer = (type: StoryVideoLayerType, x?: number, y?: number) => {
    const sequence = ++videoLayerSequenceRef.current[type];
    const label =
      type === "wave"
        ? `Wave ${sequence}`
        : `${type === "text" ? "Text" : "Subtitle"} ${sequence}`;
    const layer: StoryVideoLayer = {
      id: `video-layer-${type}-${sequence}-${Date.now()}`,
      type,
      label,
      x: x ?? 0.5,
      y: y ?? (type === "text" ? 0.5 : 0.82),
      text: type === "text" ? "Text" : "",
      scaleX: type === "subtitle" || type === "wave" ? 1 : undefined,
      scaleY: type === "subtitle" || type === "wave" ? 1 : undefined,
      textStyle:
        type === "text" ? { ...DEFAULT_STORY_VIDEO_TEXT_STYLE } : undefined,
      subtitleCommonStyle:
        type === "subtitle"
          ? { ...DEFAULT_STORY_SUBTITLE_COMMON_STYLE }
          : undefined,
      subtitleContentStyle:
        type === "subtitle"
          ? { ...DEFAULT_STORY_SUBTITLE_CONTENT_STYLE }
          : undefined,
      subtitleCharacterStyle:
        type === "subtitle"
          ? { ...DEFAULT_STORY_SUBTITLE_CHARACTER_STYLE }
          : undefined,
      subtitleFx:
        type === "subtitle" ? { ...DEFAULT_STORY_SUBTITLE_FX } : undefined,
      waveStyle:
        type === "wave" ? { ...DEFAULT_STORY_VIDEO_WAVE_STYLE } : undefined,
    };
    updateVideoLayers((current) => [...current, layer]);
    setVideoPanelTab(layer.id);
    queueVideoEditorSave();
  };

  const handleDeleteVideoLayer = useCallback(
    (id: string) => {
      updateVideoLayers((current) =>
        current.filter((layer) => layer.id !== id),
      );
      setVideoPanelTab((current) => (current === id ? "video" : current));
      videoLayerDragRef.current = null;
      setIsDraggingVideoLayer(false);
      setIsScalingVideoLayer(false);
      queueVideoEditorSave();
    },
    [queueVideoEditorSave, updateVideoLayers],
  );

  const handleUpdateVideoLayerText = (
    id: string,
    text: string,
    shouldCommit = true,
  ) => {
    updateVideoLayers((current) =>
      current.map((layer) => (layer.id === id ? { ...layer, text } : layer)),
    );
    if (shouldCommit) queueVideoEditorSave();
  };

  const handleUpdateVideoLayerStyle = (
    id: string,
    style: Partial<StoryVideoTextStyle>,
    target: StoryVideoStyleTarget,
    shouldCommit = true,
  ) => {
    const styleKey =
      target === "subtitleCommon"
        ? "subtitleCommonStyle"
        : target === "subtitleContent"
          ? "subtitleContentStyle"
          : target === "subtitleCharacter"
            ? "subtitleCharacterStyle"
            : "textStyle";
    const defaultStyle =
      target === "subtitleCommon"
        ? DEFAULT_STORY_SUBTITLE_COMMON_STYLE
        : target === "subtitleContent"
          ? DEFAULT_STORY_SUBTITLE_CONTENT_STYLE
          : target === "subtitleCharacter"
            ? DEFAULT_STORY_SUBTITLE_CHARACTER_STYLE
            : DEFAULT_STORY_VIDEO_TEXT_STYLE;
    updateVideoLayers((current) =>
      current.map((layer) =>
        layer.id === id
          ? {
              ...layer,
              [styleKey]: {
                ...defaultStyle,
                ...layer[styleKey],
                ...style,
              },
            }
          : layer,
      ),
    );
    if (shouldCommit) queueVideoEditorSave();
  };

  const handleUpdateSubtitleFx = (
    id: string,
    fx: Partial<StorySubtitleFx>,
    shouldCommit = true,
  ) => {
    updateVideoLayers((current) =>
      current.map((layer) =>
        layer.id === id
          ? {
              ...layer,
              subtitleFx: {
                ...DEFAULT_STORY_SUBTITLE_FX,
                ...layer.subtitleFx,
                ...fx,
              },
            }
          : layer,
      ),
    );
    if (shouldCommit) queueVideoEditorSave();
  };

  const handleUpdateWaveStyle = (
    id: string,
    style: Partial<StoryVideoWaveStyle>,
    shouldCommit = true,
  ) => {
    updateVideoLayers((current) =>
      current.map((layer) =>
        layer.id === id
          ? {
              ...layer,
              waveStyle: {
                ...DEFAULT_STORY_VIDEO_WAVE_STYLE,
                ...layer.waveStyle,
                ...style,
              },
            }
          : layer,
      ),
    );
    if (shouldCommit) queueVideoEditorSave();
  };

  const handleUpdateLayerScale = (
    id: string,
    scale: { scaleX: number; scaleY: number },
  ) => {
    updateVideoLayers((current) =>
      current.map((layer) =>
        layer.id === id ? { ...layer, ...scale } : layer,
      ),
    );
    queueVideoEditorSave();
  };

  const handleBackgroundScaleChange = (scale: number) => {
    videoEditorDraftRef.current = {
      ...videoEditorDraftRef.current,
      backgroundScale: scale,
    };
    setBackgroundScale(scale);
    queueVideoEditorSave();
  };

  const handleBackgroundEffectsChange = (
    effects: Partial<StoryVideoBackgroundEffects>,
  ) => {
    const nextEffects: StoryVideoBackgroundEffects = {
      ...DEFAULT_STORY_VIDEO_BACKGROUND_EFFECTS,
      ...videoEditorDraftRef.current.backgroundEffects,
      ...effects,
    };
    videoEditorDraftRef.current = {
      ...videoEditorDraftRef.current,
      backgroundEffects: nextEffects,
    };
    setBackgroundEffects(nextEffects);
    queueVideoEditorSave();
  };

  const handleAddVideoEffect = (type: StoryVideoEffectType) => {
    if (videoEditorDraftRef.current.videoEffects?.some((effect) => effect.type === type)) {
      return;
    }
    const nextEffects = [
      ...(videoEditorDraftRef.current.videoEffects ?? []),
      { id: crypto.randomUUID(), type, intensity: 50 },
    ];
    videoEditorDraftRef.current = {
      ...videoEditorDraftRef.current,
      videoEffects: nextEffects,
    };
    setVideoEffects(nextEffects);
    queueVideoEditorSave();
  };

  const handleRemoveVideoEffect = (id: string) => {
    const nextEffects = (videoEditorDraftRef.current.videoEffects ?? []).filter(
      (effect) => effect.id !== id,
    );
    videoEditorDraftRef.current = {
      ...videoEditorDraftRef.current,
      videoEffects: nextEffects,
    };
    setVideoEffects(nextEffects);
    queueVideoEditorSave();
  };

  const handleUpdateVideoEffect = (id: string, intensity: number) => {
    const nextEffects = (videoEditorDraftRef.current.videoEffects ?? []).map(
      (effect) => (effect.id === id ? { ...effect, intensity } : effect),
    );
    videoEditorDraftRef.current = {
      ...videoEditorDraftRef.current,
      videoEffects: nextEffects,
    };
    setVideoEffects(nextEffects);
    queueVideoEditorSave();
  };

  const handleCommitVideoEditorChanges = () => {
    queueVideoEditorSave();
  };

  const handleCanvasDragOver = (event: DragEvent<HTMLCanvasElement>) => {
    if (
      !Array.from(event.dataTransfer.types).includes(
        STORY_VIDEO_COMPONENT_TRANSFER_TYPE,
      )
    ) {
      return;
    }
    event.preventDefault();
    event.dataTransfer.dropEffect = "copy";
    setIsCanvasDropTarget(true);
  };

  const handleCanvasDrop = (event: DragEvent<HTMLCanvasElement>) => {
    event.preventDefault();
    setIsCanvasDropTarget(false);
    const type = event.dataTransfer.getData(
      STORY_VIDEO_COMPONENT_TRANSFER_TYPE,
    );
    if (!isStoryVideoLayerType(type) || !previewCanvasRef.current) return;

    const bounds = previewCanvasRef.current.getBoundingClientRect();
    const normalizedX = (event.clientX - bounds.left) / bounds.width;
    const normalizedY = (event.clientY - bounds.top) / bounds.height;
    const limits = getStoryVideoLayerPositionLimits(type);
    addVideoLayer(
      type,
      Math.max(limits.horizontal, Math.min(1 - limits.horizontal, normalizedX)),
      Math.max(limits.vertical, Math.min(1 - limits.vertical, normalizedY)),
    );
  };

  const handleCanvasPointerDown = (
    event: ReactPointerEvent<HTMLCanvasElement>,
  ) => {
    if (event.button !== 0) return;
    const canvas = event.currentTarget;
    const bounds = canvas.getBoundingClientRect();
    if (bounds.width === 0 || bounds.height === 0) return;
    const context = canvas.getContext("2d");
    if (!context) return;

    const point = {
      x: ((event.clientX - bounds.left) / bounds.width) * canvas.width,
      y: ((event.clientY - bounds.top) / bounds.height) * canvas.height,
    };
    const selectedLayer = videoLayers.find(
      (layer) => layer.id === videoPanelTab,
    );
    if (selectedLayer?.type === "subtitle") {
      const handle = getSubtitleScaleHandlePoints(
        selectedLayer,
        canvas.width,
        canvas.height,
      ).find(
        (corner) => Math.hypot(point.x - corner.x, point.y - corner.y) <= 20,
      );
      if (handle) {
        const rect = getSubtitleLayerRect(
          selectedLayer,
          canvas.width,
          canvas.height,
        );
        const centerX = rect.x + rect.width / 2;
        const centerY = rect.y + rect.height / 2;
        const rotation =
          (selectedLayer.subtitleCommonStyle?.rotation ?? 0) * (Math.PI / 180);
        const deltaX = point.x - centerX;
        const deltaY = point.y - centerY;
        const localX =
          deltaX * Math.cos(rotation) + deltaY * Math.sin(rotation);
        const localY =
          -deltaX * Math.sin(rotation) + deltaY * Math.cos(rotation);
        event.preventDefault();
        canvas.focus({ preventScroll: true });
        videoLayerDragRef.current = {
          mode: "resize",
          layerId: selectedLayer.id,
          pointerId: event.pointerId,
          centerX,
          centerY,
          rotation,
          directionX: handle.directionX,
          directionY: handle.directionY,
          resizeX: handle.resizeX,
          resizeY: handle.resizeY,
          startDistanceX: Math.max(1, Math.abs(localX)),
          startDistanceY: Math.max(1, Math.abs(localY)),
          startScaleX: selectedLayer.scaleX ?? 1,
          startScaleY: selectedLayer.scaleY ?? 1,
        };
        setIsDraggingVideoLayer(true);
        setIsScalingVideoLayer(true);
        canvas.setPointerCapture(event.pointerId);
        return;
      }
    }

    const hitLayer = [...videoLayers].reverse().find((layer) => {
      const layerBounds = getStoryVideoLayerBounds(
        layer,
        canvas.width,
        canvas.height,
        context,
      );
      return (
        point.x >= layerBounds.x &&
        point.x <= layerBounds.x + layerBounds.width &&
        point.y >= layerBounds.y &&
        point.y <= layerBounds.y + layerBounds.height
      );
    });

    canvas.focus({ preventScroll: true });
    if (!hitLayer) {
      videoLayerDragRef.current = null;
      setIsDraggingVideoLayer(false);
      setIsScalingVideoLayer(false);
      setVideoPanelTab("video");
      return;
    }

    event.preventDefault();
    setVideoPanelTab(hitLayer.id);
    videoLayerDragRef.current = {
      mode: "move",
      layerId: hitLayer.id,
      pointerId: event.pointerId,
      offsetX: point.x / canvas.width - hitLayer.x,
      offsetY: point.y / canvas.height - hitLayer.y,
    };
    setIsDraggingVideoLayer(true);
    setIsScalingVideoLayer(false);
    canvas.setPointerCapture(event.pointerId);
  };

  const handleCanvasPointerMove = (
    event: ReactPointerEvent<HTMLCanvasElement>,
  ) => {
    const drag = videoLayerDragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;

    const bounds = event.currentTarget.getBoundingClientRect();
    if (bounds.width === 0 || bounds.height === 0) return;
    if (drag.mode === "resize") {
      const point = {
        x:
          ((event.clientX - bounds.left) / bounds.width) *
          event.currentTarget.width,
        y:
          ((event.clientY - bounds.top) / bounds.height) *
          event.currentTarget.height,
      };
      const deltaX = point.x - drag.centerX;
      const deltaY = point.y - drag.centerY;
      const localX =
        deltaX * Math.cos(drag.rotation) + deltaY * Math.sin(drag.rotation);
      const localY =
        -deltaX * Math.sin(drag.rotation) + deltaY * Math.cos(drag.rotation);
      const scaleX = drag.resizeX
        ? drag.directionX * localX <= 0
          ? 0.5
          : Math.max(
              0.5,
              Math.min(
                2,
                drag.startScaleX * (Math.abs(localX) / drag.startDistanceX),
              ),
            )
        : drag.startScaleX;
      const scaleY = drag.resizeY
        ? drag.directionY * localY <= 0
          ? 0.5
          : Math.max(
              0.5,
              Math.min(
                2,
                drag.startScaleY * (Math.abs(localY) / drag.startDistanceY),
              ),
            )
        : drag.startScaleY;
      updateVideoLayers((current) =>
        current.map((layer) =>
          layer.id === drag.layerId ? { ...layer, scaleX, scaleY } : layer,
        ),
      );
      return;
    }

    const normalizedX =
      (event.clientX - bounds.left) / bounds.width - drag.offsetX;
    const normalizedY =
      (event.clientY - bounds.top) / bounds.height - drag.offsetY;
    updateVideoLayers((current) =>
      current.map((layer) => {
        if (layer.id !== drag.layerId) return layer;
        const limits = getStoryVideoLayerPositionLimits(
          layer.type,
          layer.scaleX ?? 1,
          layer.scaleY ?? 1,
        );
        return {
          ...layer,
          x: Math.max(
            limits.horizontal,
            Math.min(1 - limits.horizontal, normalizedX),
          ),
          y: Math.max(
            limits.vertical,
            Math.min(1 - limits.vertical, normalizedY),
          ),
        };
      }),
    );
  };

  const handleCanvasPointerEnd = (
    event: ReactPointerEvent<HTMLCanvasElement>,
  ) => {
    if (videoLayerDragRef.current?.pointerId !== event.pointerId) return;
    videoLayerDragRef.current = null;
    setIsDraggingVideoLayer(false);
    setIsScalingVideoLayer(false);
    queueVideoEditorSave();
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  };

  useEffect(() => {
    if (!selectedVideoLayer) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (
        event.key !== "Delete" ||
        event.defaultPrevented ||
        isTextFieldTarget(event.target) ||
        (event.target instanceof Element &&
          event.target.closest('input[type="range"], [role="slider"]'))
      ) {
        return;
      }

      event.preventDefault();
      handleDeleteVideoLayer(selectedVideoLayer.id);
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [handleDeleteVideoLayer, selectedVideoLayer?.id]);

  const hasPendingMusicTrackSave = Boolean(
    musicTrackSaveTimeoutRef.current !== null &&
    activeProject?.id === activeProjectRef.current?.id,
  );
  const currentMusicTracks = hasPendingMusicTrackSave
    ? musicTracksRef.current
    : musicTracks;
  activeProjectRef.current = activeProject
    ? { ...activeProject, musicTracks: currentMusicTracks }
    : activeProject;
  timelineCuesRef.current = timelineCues;
  musicTracksRef.current = currentMusicTracks;
  timelineContentEndRef.current = Math.max(
    timelineCues.reduce((latest, cue) => Math.max(latest, cue.endTime), 0),
    currentMusicTracks.reduce(
      (latest, track) =>
        Math.max(latest, ...track.clips.map((clip) => clip.endTime)),
      0,
    ),
  );

  const setTimelineTime = (time: number) => {
    timelineCurrentTimeRef.current = time;
    setTimelineCurrentTime(time);
  };

  const stopTimelineAudio = () => {
    const audio = timelineAudioRef.current;
    if (audio) {
      audio.onended = null;
      audio.onerror = null;
      audio.pause();
    }
    timelineAudioRef.current = null;
    timelineAudioCueIdRef.current = null;
  };

  useEffect(() => {
    const projectId = activeProject?.id ?? null;
    if (projectIdRef.current === projectId) return;
    const pendingVideoEditorSave = pendingVideoEditorSaveRef.current;
    if (pendingVideoEditorSave && pendingVideoEditorSave.id !== projectId) {
      if (videoEditorSaveTimeoutRef.current !== null) {
        window.clearTimeout(videoEditorSaveTimeoutRef.current);
        videoEditorSaveTimeoutRef.current = null;
      }
      pendingVideoEditorSaveRef.current = null;
      void saveProject(pendingVideoEditorSave);
    }
    projectIdRef.current = projectId;
    skipVideoEditorAutosaveProjectIdRef.current = projectId;
    setIsPlayingTimeline(false);
    const videoEditorSettings = {
      ...DEFAULT_STORY_VIDEO_EDITOR_SETTINGS,
      ...activeProject?.videoEditorSettings,
      backgroundEffects: {
        ...DEFAULT_STORY_VIDEO_BACKGROUND_EFFECTS,
        ...activeProject?.videoEditorSettings?.backgroundEffects,
      },
      videoEffects: activeProject?.videoEditorSettings?.videoEffects ?? [],
    };
    videoEditorDraftRef.current = videoEditorSettings;
    setVideoLayers(videoEditorSettings.layers);
    setVideoEffects(videoEditorSettings.videoEffects ?? []);
    setVideoPanelTab("video");
    videoLayerDragRef.current = null;
    setIsDraggingVideoLayer(false);
    setPreviewRatio(videoEditorSettings.previewRatio);
    setBackgroundScale(videoEditorSettings.backgroundScale);
    setBackgroundEffects(videoEditorSettings.backgroundEffects);
    setBackgroundImageAsset(videoEditorSettings.backgroundImage);
    setBackgroundImageName(videoEditorSettings.backgroundImage?.name ?? "");
    setBackgroundError("");
    if (backgroundImageUrlRef.current?.startsWith("blob:")) {
      URL.revokeObjectURL(backgroundImageUrlRef.current);
    }
    const savedBackgroundUrl = videoEditorSettings.backgroundImage?.url ?? null;
    backgroundImageUrlRef.current = savedBackgroundUrl;
    setBackgroundImageUrl(savedBackgroundUrl);
    const paragraphsById = new Map(
      activeProject?.paragraphs.map((paragraph) => [paragraph.id, paragraph]),
    );
    const savedTimelineCues = (activeProject?.timelineCues ?? []).map((cue) => {
      const paragraph = paragraphsById.get(cue.paragraphId);
      return {
        ...cue,
        voiceEffectPresetId:
          cue.voiceEffectPresetId ?? paragraph?.voiceEffectPresetId,
        voiceEffectSettings:
          cue.voiceEffectSettings ?? paragraph?.voiceEffectSettings,
      };
    });
    timelineCuesRef.current = savedTimelineCues;
    setTimelineCues(savedTimelineCues);
    setTimelineTime(0);
  }, [activeProject?.id]);

  useEffect(() => {
    if (!isPlayingTimeline) return;
    if (
      !timelineCuesRef.current.length &&
      !musicTracksRef.current.some((track) => track.clips.length > 0)
    ) {
      setIsPlayingTimeline(false);
      return;
    }

    const musicAudioByClipId = new Map<string, HTMLAudioElement>();
    const musicAudioNodesByClipId = new Map<
      string,
      { source: MediaElementAudioSourceNode; gain: GainNode }
    >();
    const failedMusicClipIds = new Set<string>();
    const stopMusicAudio = () => {
      for (const audio of musicAudioByClipId.values()) {
        audio.onerror = null;
        audio.pause();
        audio.removeAttribute("src");
        audio.load();
      }
      for (const { source, gain } of musicAudioNodesByClipId.values()) {
        source.disconnect();
        gain.disconnect();
      }
      musicAudioByClipId.clear();
      musicAudioNodesByClipId.clear();
      failedMusicClipIds.clear();
    };
    let musicAudioContext: AudioContext | null = null;
    let musicAudioContextResumeRequested = false;
    const syncMusicToTime = (time: number) => {
      const clips = musicTracksRef.current.flatMap((track) => track.clips);
      const activeClipIds = new Set(
        clips
          .filter((clip) => time >= clip.startTime && time < clip.endTime)
          .map((clip) => clip.id),
      );

      for (const [clipId, audio] of musicAudioByClipId) {
        if (activeClipIds.has(clipId)) continue;
        audio.onerror = null;
        audio.pause();
        audio.removeAttribute("src");
        audio.load();
        musicAudioByClipId.delete(clipId);
        const nodes = musicAudioNodesByClipId.get(clipId);
        nodes?.source.disconnect();
        nodes?.gain.disconnect();
        musicAudioNodesByClipId.delete(clipId);
      }

      for (const clip of clips) {
        if (!activeClipIds.has(clip.id) || failedMusicClipIds.has(clip.id)) {
          continue;
        }

        const playbackRate = clip.playbackRate ?? 1;
        const volume = clip.volume ?? 1;
        const expectedOffset =
          (clip.sourceStartTime ?? 0) + (time - clip.startTime) * playbackRate;
        let audio = musicAudioByClipId.get(clip.id);
        if (!audio) {
          audio = new Audio(clip.url);
          audio.preload = "auto";
          audio.onerror = () => {
            if (musicAudioByClipId.get(clip.id) !== audio) return;
            failedMusicClipIds.add(clip.id);
            setTimelinePlaybackError(`Không thể phát audio ${clip.name}.`);
          };
          musicAudioByClipId.set(clip.id, audio);
          audio.currentTime = expectedOffset;
        }

        audio.playbackRate = playbackRate;
        if (volume > 1) {
          if (!musicAudioNodesByClipId.has(clip.id)) {
            const AudioContextConstructor = window.AudioContext;
            if (!AudioContextConstructor) {
              failedMusicClipIds.add(clip.id);
              setTimelinePlaybackError(
                `Trình duyệt không hỗ trợ khuếch đại âm lượng của ${clip.name}.`,
              );
              continue;
            }
            try {
              musicAudioContext ??= new AudioContextConstructor();
              const source = musicAudioContext.createMediaElementSource(audio);
              const gain = musicAudioContext.createGain();
              source.connect(gain);
              gain.connect(musicAudioContext.destination);
              musicAudioNodesByClipId.set(clip.id, { source, gain });
            } catch (error: unknown) {
              failedMusicClipIds.add(clip.id);
              setTimelinePlaybackError(
                error instanceof Error
                  ? `Không thể điều chỉnh âm lượng ${clip.name}: ${error.message}`
                  : `Không thể điều chỉnh âm lượng ${clip.name}.`,
              );
              continue;
            }
          }
          const gain = musicAudioNodesByClipId.get(clip.id)?.gain;
          if (gain) gain.gain.value = volume;
          audio.volume = 1;
          if (
            musicAudioContext?.state === "suspended" &&
            !musicAudioContextResumeRequested
          ) {
            musicAudioContextResumeRequested = true;
            void musicAudioContext.resume().catch((error: unknown) => {
              setTimelinePlaybackError(
                error instanceof Error
                  ? `Không thể bật audio context: ${error.message}`
                  : "Không thể bật audio context.",
              );
            });
          }
        } else {
          const gain = musicAudioNodesByClipId.get(clip.id)?.gain;
          if (gain) gain.gain.value = 1;
          audio.volume = volume;
        }

        if (
          audio.readyState >= HTMLMediaElement.HAVE_METADATA &&
          Math.abs(audio.currentTime - expectedOffset) > 0.5
        ) {
          audio.currentTime = expectedOffset;
        }

        if (audio.paused) {
          void audio.play().catch(() => {
            if (musicAudioByClipId.get(clip.id) !== audio) return;
            failedMusicClipIds.add(clip.id);
            setTimelinePlaybackError(`Không thể phát audio ${clip.name}.`);
          });
        }
      }
    };

    playbackClockRef.current = {
      wallTime: performance.now(),
      timelineTime: timelineCurrentTimeRef.current,
    };
    const startCueAudio = (cue: StoryTimelineCue, offset: number) => {
      const cueTimeAtStart = cue.startTime + offset;
      playbackClockRef.current = null;
      setTimelineTime(cueTimeAtStart);

      const audio = new Audio(cue.audioUrl);
      timelineAudioRef.current = audio;
      timelineAudioCueIdRef.current = cue.id;
      const failPlayback = () => {
        if (timelineAudioRef.current !== audio) return;
        stopTimelineAudio();
        setTimelinePlaybackError(
          `Không thể phát audio câu ${cue.text.slice(0, 40)}.`,
        );
        setIsPlayingTimeline(false);
      };
      const playAtOffset = () => {
        if (timelineAudioRef.current !== audio) return;
        if (!timelineCuesRef.current.some((item) => item.id === cue.id)) return;
        if (audio.duration && offset >= audio.duration) return;
        if (offset > 0) audio.currentTime = offset;
        void audio.play().then(() => {
          if (timelineAudioRef.current !== audio) return;
          playbackClockRef.current = {
            wallTime: performance.now(),
            timelineTime: cueTimeAtStart,
          };
          syncMusicToTime(cueTimeAtStart);
          setTimelineTime(cueTimeAtStart);
        }, failPlayback);
      };
      audio.onerror = failPlayback;
      if (audio.readyState >= HTMLMediaElement.HAVE_METADATA) {
        playAtOffset();
      } else {
        audio.addEventListener("loadedmetadata", playAtOffset, { once: true });
      }
    };

    const initialTime = timelineCurrentTimeRef.current;
    const initialCue = timelineCuesRef.current.find(
      (item) => initialTime >= item.startTime && initialTime < item.endTime,
    );
    if (initialCue) {
      startCueAudio(
        initialCue,
        Math.max(0, initialTime - initialCue.startTime),
      );
    } else {
      syncMusicToTime(initialTime);
    }

    const interval = window.setInterval(() => {
      const clock = playbackClockRef.current;
      if (!clock) return;
      const currentTime =
        clock.timelineTime + (performance.now() - clock.wallTime) / 1000;
      const contentEnd = timelineContentEndRef.current;
      if (currentTime >= contentEnd) {
        setTimelineTime(contentEnd);
        setIsPlayingTimeline(false);
        return;
      }

      syncMusicToTime(currentTime);
      setTimelineTime(currentTime);
      const cue = timelineCuesRef.current.find(
        (item) => currentTime >= item.startTime && currentTime < item.endTime,
      );
      if (cue?.id === timelineAudioCueIdRef.current) return;

      stopTimelineAudio();
      if (!cue) return;
      startCueAudio(cue, 0);
    }, 50);

    return () => {
      window.clearInterval(interval);
      stopTimelineAudio();
      stopMusicAudio();
      if (musicAudioContext && musicAudioContext.state !== "closed") {
        void musicAudioContext.close();
      }
      playbackClockRef.current = null;
    };
  }, [isPlayingTimeline]);

  const openMenu =
    (menu: EditorMenu) => (event: MouseEvent<HTMLButtonElement>) => {
      setActiveMenu(menu);
      setMenuAnchor(event.currentTarget);
    };

  const closeMenu = () => {
    setMenuAnchor(null);
    setActiveMenu(null);
  };

  const handleBuildTimeline = () => {
    if (!activeProject || !allParagraphsReady) return;
    const cues = createStoryTimelineCues(activeProject);
    if (
      cues.length !== activeProject.paragraphs.length ||
      cues.some((cue) => !cue.audioUrl)
    ) {
      return;
    }
    stopTimelineAudio();
    setIsPlayingTimeline(false);
    timelineCuesRef.current = cues;
    setTimelineCues(cues);
    const updatedProject = {
      ...activeProject,
      timelineCues: cues,
      timelineMasterAudio: undefined,
    };
    setActiveProject((current) =>
      current?.id === activeProject.id
        ? { ...current, timelineCues: cues, timelineMasterAudio: undefined }
        : current,
    );
    void saveProject(updatedProject);
    setTimelineTime(0);
    setTimelinePlaybackError(null);
  };
  buildTimelineHandlerRef.current = handleBuildTimeline;

  const handleCreateMasterAudio = async (signal?: AbortSignal) => {
    const project = activeProjectRef.current;
    if (!project) throw new Error("Chưa có dự án truyện đang mở.");
    if (project.status === "running") {
      throw new Error("Hãy đợi quá trình tạo giọng đọc hoàn tất.");
    }

    if (musicTrackSaveTimeoutRef.current !== null) {
      window.clearTimeout(musicTrackSaveTimeoutRef.current);
      musicTrackSaveTimeoutRef.current = null;
    }

    const projectToSave: Story = {
      ...project,
      timelineCues: timelineCuesRef.current,
      musicTracks: musicTracksRef.current,
      videoEditorSettings: videoEditorDraftRef.current,
    };
    const saveResponse = await fetch(`/api/stories/${project.id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(projectToSave),
      signal,
    });
    const saveData = await saveResponse.json();
    if (!saveResponse.ok) {
      throw new Error(saveData.error || "Không thể lưu timeline.");
    }
    activeProjectRef.current = {
      ...projectToSave,
      timelineMasterAudio: undefined,
    };
    setActiveProject((current) =>
      current?.id === project.id
        ? { ...current, timelineMasterAudio: undefined }
        : current,
    );
    if (signal) throwIfExportAborted(signal);

    const response = await fetch(
      `/api/stories/${project.id}/timeline-master-audio`,
      { method: "POST", signal },
    );
    const data = (await response.json()) as {
      error?: string;
      timelineMasterAudio?: StoryMasterAudio;
    };
    if (!response.ok) {
      throw new Error(data.error || "Không thể tạo master audio.");
    }
    if (!data.timelineMasterAudio) {
      throw new Error("Máy chủ không trả về thông tin master audio.");
    }

    activeProjectRef.current = {
      ...projectToSave,
      timelineMasterAudio: data.timelineMasterAudio,
    };
    setActiveProject((current) =>
      current?.id === project.id
        ? { ...current, timelineMasterAudio: data.timelineMasterAudio }
        : current,
    );
  };

  const handleExportAudio = async (
    filename: string,
    format: StoryEditorAudioFormat,
    onProgress: (progress: StoryEditorExportProgress) => void,
    signal: AbortSignal,
  ) => {
    const project = activeProjectRef.current;
    if (!project) throw new Error("Chưa có dự án truyện đang mở.");

    onProgress({ progress: 3, message: "Đang tạo Master Audio…" });
    await handleCreateMasterAudio(signal);
    const masterAudio = activeProjectRef.current?.timelineMasterAudio;
    if (!masterAudio) {
      throw new Error("Không tìm thấy Master Audio sau khi tạo.");
    }
    onProgress({ progress: 12, message: "Đang chuẩn bị tệp audio…" });
    throwIfExportAborted(signal);
    const response = await fetch(`/api/stories/${project.id}/editor-export/audio`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ filename, format }),
    });
    const data = (await response.json()) as {
      error?: string;
      job?: StoryEditorExportJobResponse;
    };
    if (!response.ok || !data.job) {
      throw new Error(data.error || "Không thể bắt đầu xuất audio.");
    }

    try {
      throwIfExportAborted(signal);
      return await waitForStoryEditorExport(
        project.id,
        data.job.id,
        15,
        85,
        masterAudio.duration,
        onProgress,
        signal,
      );
    } finally {
      if (signal.aborted) {
        try {
          const cancelResponse = await fetch(
            `/api/stories/${project.id}/editor-export/cancel/${data.job.id}`,
            { method: "POST" },
          );
          if (!cancelResponse.ok) {
            throw new Error("Máy chủ không dừng được tác vụ xuất audio.");
          }
        } catch (error) {
          console.error("[StoryEditor] Không thể dừng tác vụ xuất audio:", error);
        }
      }
    }
  };

  const handleExportVideo = async (
    filename: string,
    resolution: StoryEditorExportResolution,
    onProgress: (progress: StoryEditorExportProgress) => void,
    signal: AbortSignal,
  ) => {
    const project = activeProjectRef.current;
    if (!project) throw new Error("Chưa có dự án truyện đang mở.");

    const audioContext = new window.AudioContext();
    let exportCanvas: HTMLCanvasElement | null = null;
    let videoEncoder: VideoEncoder | null = null;
    let frameUploadJobId: string | null = null;
    let frameUploadFinished = false;

    try {
      throwIfExportAborted(signal);
      onProgress({ progress: 2, message: "Đang tạo Master Audio…" });
      stopTimelineAudio();
      setIsPlayingTimeline(false);
      await handleCreateMasterAudio(signal);
      throwIfExportAborted(signal);
      const masterAudio = activeProjectRef.current?.timelineMasterAudio;
      if (!masterAudio) {
        throw new Error("Không tìm thấy Master Audio sau khi tạo.");
      }
      if (!Number.isFinite(masterAudio.duration) || masterAudio.duration <= 0) {
        throw new Error("Master Audio không có thời lượng hợp lệ.");
      }

      const settings = videoEditorDraftRef.current;
      const ratio = settings.previewRatio;
      const baseDimensions: Record<
        StoryEditorExportResolution,
        [number, number]
      > = {
        "720p": [1280, 720],
        "1080p": [1920, 1080],
        "2k": [2560, 1440],
        "4k": [3840, 2160],
      };
      const [baseWidth, baseHeight] = baseDimensions[resolution];
      const width = ratio === "16:9" ? baseWidth : baseHeight;
      const height = ratio === "16:9" ? baseHeight : baseWidth;
      const layers = settings.layers;
      const hasWaveLayer = layers.some((layer) => layer.type === "wave");
      const needsSpectrum = layers.some(
        (layer) =>
          layer.type === "wave" &&
          (layer.waveStyle?.visualization ?? "waveform") === "spectrum",
      );
      let waveformPeaks: Float32Array[] = [];
      let spectrum: StoryAudioSpectrum | null = null;
      if (hasWaveLayer) {
        onProgress({
          progress: 7,
          message: "Đang chuẩn bị dữ liệu visualization…",
        });
        const audioResponse = await fetch(masterAudio.url, { signal });
        if (!audioResponse.ok) {
          throw new Error("Không thể tải Master Audio để tạo visualization.");
        }
        const audioBuffer = await audioContext.decodeAudioData(
          await audioResponse.arrayBuffer(),
        );
        throwIfExportAborted(signal);
        waveformPeaks = getAudioWaveformPeaks(audioBuffer);
        if (needsSpectrum) {
          spectrum = await getAudioSpectrum(audioBuffer, () => true);
        }
      }

      onProgress({ progress: 10, message: "Đang dựng canvas độ phân giải cao…" });
      exportCanvas = document.createElement("canvas");
      exportCanvas.width = width;
      exportCanvas.height = height;
      const subtitleBlurCanvas = document.createElement("canvas");
      const videoEffectsCanvas = document.createElement("canvas");
      const exportBackground =
        backgroundImage?.naturalHeight && settings.backgroundImage
          ? createStoryBackgroundPreview(
              backgroundImage,
              ratio,
              settings.backgroundScale,
              settings.backgroundEffects ??
                DEFAULT_STORY_VIDEO_BACKGROUND_EFFECTS,
              { width, height },
            )
          : null;
      const renderFrame = (time: number) => {
        const currentProject = activeProjectRef.current;
        const cues = timelineCuesRef.current;
        const cue = cues.find(
          (item) => time >= item.startTime && time < item.endTime,
        );
        const characterName =
          currentProject?.characters.find(
            (character) => character.id === cue?.characterId,
          )?.name ?? "";
        drawStoryPreviewCanvas(
          exportCanvas!,
          subtitleBlurCanvas,
          videoEffectsCanvas,
          ratio,
          cue?.text ?? "",
          characterName,
          exportBackground,
          layers,
          settings.videoEffects ?? [],
          waveformPeaks,
          spectrum,
          masterAudio.duration,
          null,
          time,
          cue?.startTime ?? null,
          cue?.endTime ?? null,
          { width, height },
        );
      };

      const frameRate = 30;
      const totalFrames = Math.ceil(masterAudio.duration * frameRate);
      const exportStartedAt = performance.now();
      let renderedFrames = 0;
      let uploadedFrames = 0;
      let encodedFrames = 0;
      let lastProgressAt = exportStartedAt;
      let lastTransferProgressAt = exportStartedAt;
      let uploadedBytes = 0;
      let frameBatchBytes = 0;
      let frameBatchFrameCount = 0;
      let frameEncoderError: Error | null = null;
      const frameBatch: Blob[] = [];
      let frameFormat: "ivf" | "mjpeg" = "mjpeg";
      const encoderBitrate: Record<StoryEditorExportResolution, number> = {
        "720p": 4_000_000,
        "1080p": 8_000_000,
        "2k": 12_000_000,
        "4k": 20_000_000,
      };

      if (typeof VideoEncoder !== "undefined") {
        const encoderConfig: VideoEncoderConfig = {
          codec: "vp09.00.10.08",
          width,
          height,
          bitrate: encoderBitrate[resolution],
          framerate: frameRate,
          hardwareAcceleration: "prefer-hardware",
          latencyMode: "realtime",
        };
        try {
          const support = await VideoEncoder.isConfigSupported(encoderConfig);
          if (support.supported) {
            const encoder = new VideoEncoder({
              output: (chunk) => {
                try {
                  const frame = createIvfFrame(chunk, frameRate);
                  frameBatch.push(frame);
                  frameBatchBytes += frame.size;
                  frameBatchFrameCount += 1;
                  encodedFrames += 1;
                } catch (error) {
                  frameEncoderError =
                    error instanceof Error
                      ? error
                      : new Error("Không thể lưu frame VP9.");
                }
              },
              error: (error) => {
                frameEncoderError = error;
              },
            });
            try {
              encoder.configure(encoderConfig);
              videoEncoder = encoder;
              frameFormat = "ivf";
            } catch (error) {
              encoder.close();
              console.warn(
                "[StoryEditor] WebCodecs VP9 không cấu hình được; dùng JPEG fallback:",
                error,
              );
            }
          }
        } catch (error) {
          console.warn(
            "[StoryEditor] Không kiểm tra được hỗ trợ WebCodecs VP9; dùng JPEG fallback:",
            error,
          );
        }
      }

      throwIfExportAborted(signal);
      const startResponse = await fetch(
        `/api/stories/${project.id}/editor-export/video-frames`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ filename, resolution, ratio, frameFormat }),
        },
      );
      const startData = (await startResponse.json()) as {
        error?: string;
        job?: StoryEditorExportJobResponse;
      };
      const uploadJob = startData.job;
      if (!startResponse.ok || !uploadJob) {
        throw new Error(startData.error || "Không thể khởi tạo tác vụ xuất video.");
      }
      frameUploadJobId = uploadJob.id;

      if (videoEncoder) {
        frameBatch.push(
          new Blob(
            [createIvfHeader(width, height, frameRate, totalFrames)],
            { type: "application/octet-stream" },
          ),
        );
        frameBatchBytes = 32;
      }

      const sendFrameBatch = async () => {
        if (frameBatch.length === 0) return;
        throwIfExportAborted(signal);
        const batchParts = frameBatch.splice(0);
        const batchFrames = frameBatchFrameCount;
        const batchBytes = frameBatchBytes;
        frameBatchFrameCount = 0;
        frameBatchBytes = 0;
        const batch = new Blob(batchParts, {
          type: "application/octet-stream",
        });
        const batchStartBytes = uploadedBytes;
        const batchStartFrames = uploadedFrames;
        await new Promise<void>((resolve, reject) => {
          const request = new XMLHttpRequest();
          request.open(
            "POST",
            `/api/stories/${project.id}/editor-export/video-frames/${uploadJob.id}/chunk`,
          );
          request.setRequestHeader(
            "Content-Type",
            "application/octet-stream",
          );
          const handleAbort = () => request.abort();
          const removeAbortListener = () =>
            signal.removeEventListener("abort", handleAbort);
          signal.addEventListener("abort", handleAbort, { once: true });
          request.upload.onprogress = (event) => {
            if (!event.lengthComputable) return;
            const now = performance.now();
            if (
              now - lastTransferProgressAt < 1000 &&
              event.loaded < event.total
            ) {
              return;
            }
            lastTransferProgressAt = now;
            const elapsedSeconds = Math.max(
              0.001,
              (now - exportStartedAt) / 1000,
            );
            const bytesPerSecond =
              (batchStartBytes + event.loaded) / elapsedSeconds;
            const framesInProgress =
              batchFrames > 0
                ? (event.loaded / event.total) * batchFrames
                : 0;
            const videoSeconds =
              (batchStartFrames + framesInProgress) / frameRate;
            const speed = videoSeconds / elapsedSeconds;
            const renderFps = renderedFrames / elapsedSeconds;
            const encodeFps = encodedFrames / elapsedSeconds;
            const remainingSeconds =
              speed > 0
                ? (masterAudio.duration - videoSeconds) / speed
                : 0;
            const completedFrames = batchStartFrames + framesInProgress;
            onProgress({
              progress: Math.min(
                75,
                10 + (videoSeconds / masterAudio.duration) * 65,
              ),
              message: "Đang dựng video ngoại tuyến…",
              details: [
                `Video: ${formatExportDuration(videoSeconds)} / ${formatExportDuration(masterAudio.duration)}`,
                `Tốc độ dựng: ${speed.toFixed(2)}×`,
                `Render: ${renderFps.toFixed(1)} FPS`,
                `Mã hóa frame: ${videoEncoder ? `${encodeFps.toFixed(1)} FPS (VP9)` : "JPEG"}`,
                `Khung hình: ${Math.floor(completedFrames)} / ${totalFrames}`,
                `Tải lên: ${formatExportBytes(batchStartBytes + event.loaded)} (${(bytesPerSecond / (1024 * 1024)).toFixed(1)} MB/s)`,
                `Thời gian: ${formatExportDuration(elapsedSeconds)}`,
                `Còn khoảng: ${formatExportDuration(remainingSeconds)}`,
              ],
            });
          };
          request.onerror = () => {
            removeAbortListener();
            reject(new Error("Không thể tải khung hình lên máy chủ."));
          };
          request.onabort = () => {
            removeAbortListener();
            reject(new DOMException("Xuất đã dừng.", "AbortError"));
          };
          request.onload = () => {
            removeAbortListener();
            if (request.status < 200 || request.status >= 300) {
              const response = request.responseText;
              let errorMessage = "Không thể tải khung hình lên máy chủ.";
              try {
                errorMessage =
                  (JSON.parse(response) as { error?: string }).error ??
                  errorMessage;
              } catch {
                if (response) errorMessage = response;
              }
              reject(new Error(errorMessage));
              return;
            }
            uploadedFrames += batchFrames;
            uploadedBytes += batchBytes;
            resolve();
          };
          if (signal.aborted) {
            handleAbort();
            return;
          }
          request.send(batch);
        });
      };

      for (let frameIndex = 0; frameIndex < totalFrames; frameIndex += 1) {
        throwIfExportAborted(signal);
        renderFrame(Math.min(frameIndex / frameRate, masterAudio.duration));
        if (videoEncoder) {
          const videoFrame = new VideoFrame(exportCanvas, {
            timestamp: Math.round((frameIndex * 1_000_000) / frameRate),
          });
          videoEncoder.encode(videoFrame, { keyFrame: frameIndex % 60 === 0 });
          videoFrame.close();
          if (videoEncoder.encodeQueueSize > 8) {
            await new Promise<void>((resolve, reject) => {
              const handleDequeue = () => {
                signal.removeEventListener("abort", handleAbort);
                resolve();
              };
              const handleAbort = () => {
                videoEncoder?.removeEventListener("dequeue", handleDequeue);
                reject(new DOMException("Xuất đã dừng.", "AbortError"));
              };
              videoEncoder!.addEventListener("dequeue", handleDequeue, {
                once: true,
              });
              signal.addEventListener("abort", handleAbort, { once: true });
            });
          }
          if (frameEncoderError) throw frameEncoderError;
        } else {
          const frameBlob = await canvasToJpegBlob(exportCanvas, 0.94);
          throwIfExportAborted(signal);
          frameBatch.push(frameBlob);
          frameBatchBytes += frameBlob.size;
          frameBatchFrameCount += 1;
        }
        renderedFrames += 1;

        if (
          renderedFrames % 15 === 0 &&
          performance.now() - lastProgressAt >= 1000
        ) {
          const elapsedSeconds = Math.max(
            0.001,
            (performance.now() - exportStartedAt) / 1000,
          );
          const videoSeconds = renderedFrames / frameRate;
          const speed = videoSeconds / elapsedSeconds;
          const renderFps = renderedFrames / elapsedSeconds;
          const encodeFps = encodedFrames / elapsedSeconds;
          const remainingSeconds =
            speed > 0
              ? (masterAudio.duration - videoSeconds) / speed
              : 0;
          const bytesPerSecond = uploadedBytes / elapsedSeconds;
          onProgress({
            progress: Math.min(
              75,
              10 + (videoSeconds / masterAudio.duration) * 65,
            ),
            message: "Đang dựng video ngoại tuyến…",
            details: [
              `Video: ${formatExportDuration(videoSeconds)} / ${formatExportDuration(masterAudio.duration)}`,
              `Tốc độ dựng: ${speed.toFixed(2)}×`,
              `Render: ${renderFps.toFixed(1)} FPS`,
              `Mã hóa frame: ${videoEncoder ? `${encodeFps.toFixed(1)} FPS (VP9)` : "JPEG"}`,
              `Khung hình: ${renderedFrames} / ${totalFrames}`,
              `Tải lên: ${formatExportBytes(uploadedBytes)} (${(bytesPerSecond / (1024 * 1024)).toFixed(1)} MB/s)`,
              `Thời gian: ${formatExportDuration(elapsedSeconds)}`,
              `Còn khoảng: ${formatExportDuration(remainingSeconds)}`,
            ],
          });
          lastProgressAt = performance.now();
        }

        if (
          frameBatchFrameCount >= 30 ||
          frameBatchBytes >= 32 * 1024 * 1024 ||
          (!videoEncoder && renderedFrames === totalFrames)
        ) {
          await sendFrameBatch();
        }
      }

      if (videoEncoder) {
        throwIfExportAborted(signal);
        await videoEncoder.flush();
        if (frameEncoderError) throw frameEncoderError;
        if (encodedFrames !== totalFrames) {
          throw new Error(
            `WebCodecs mã hóa thiếu frame (${encodedFrames}/${totalFrames}).`,
          );
        }
        await sendFrameBatch();
        videoEncoder.close();
        videoEncoder = null;
      }

      onProgress({
        progress: 77,
        message: "Đang hoàn tất dữ liệu khung hình…",
        details: [
          `Khung hình: ${uploadedFrames} / ${totalFrames}`,
          `Tải lên: ${formatExportBytes(uploadedBytes)}`,
          `Thời gian: ${formatExportDuration((performance.now() - exportStartedAt) / 1000)}`,
        ],
      });
      throwIfExportAborted(signal);
      const finishResponse = await fetch(
        `/api/stories/${project.id}/editor-export/video-frames/${uploadJob.id}/finish`,
        { method: "POST" },
      );
      const finishData = (await finishResponse.json()) as {
        error?: string;
        job?: StoryEditorExportJobResponse;
      };
      if (!finishResponse.ok || !finishData.job) {
        throw new Error(finishData.error || "Không thể bắt đầu mã hóa MP4.");
      }
      frameUploadFinished = true;
      return waitForStoryEditorExport(
        project.id,
        finishData.job.id,
        80,
        20,
        masterAudio.duration,
        onProgress,
        signal,
      );
    } finally {
      if (frameUploadJobId && (!frameUploadFinished || signal.aborted)) {
        try {
          const response = await fetch(
            `/api/stories/${project.id}/editor-export/cancel/${frameUploadJobId}`,
            { method: "POST" },
          );
          if (!response.ok) {
            throw new Error("Máy chủ không dọn được dữ liệu khung hình tạm.");
          }
        } catch (error) {
          console.error("[StoryEditor] Không thể dọn tác vụ tải frame:", error);
        }
      }
      if (videoEncoder && videoEncoder.state !== "closed") {
        videoEncoder.close();
      }
      videoEncoder = null;
      if (audioContext.state !== "closed") await audioContext.close();
      exportCanvas = null;
    }
  };

  const handleClearStoryEditorExports = async () => {
    const project = activeProjectRef.current;
    if (!project) return;

    setIsCleaningExports(true);
    setExportCleanupError(null);
    try {
      const response = await fetch(
        `/api/stories/${project.id}/editor-exports`,
        { method: "DELETE" },
      );
      const data = (await response.json()) as { error?: string };
      if (!response.ok) {
        throw new Error(data.error || "Không thể dọn các tệp export.");
      }

      const updatedProject = {
        ...project,
        timelineMasterAudio: undefined,
      };
      activeProjectRef.current = updatedProject;
      setActiveProject((current) =>
        current?.id === project.id ? updatedProject : current,
      );
      setExportCleanupDialogOpen(false);
      setExportCleanupNotice("Đã xóa video, audio và dữ liệu export tạm.");
    } catch (error) {
      setExportCleanupError(
        error instanceof Error ? error.message : "Không thể dọn các tệp export.",
      );
    } finally {
      setIsCleaningExports(false);
    }
  };

  const persistMusicTracks = (
    projectId: string,
    updatedTracks: StoryMusicTrack[],
  ) => {
    if (musicTrackSaveTimeoutRef.current !== null) {
      window.clearTimeout(musicTrackSaveTimeoutRef.current);
      musicTrackSaveTimeoutRef.current = null;
    }
    const project = activeProjectRef.current;
    if (!project || project.id !== projectId) return;

    const updatedProject = {
      ...project,
      musicTracks: updatedTracks,
      timelineMasterAudio: undefined,
    };
    activeProjectRef.current = updatedProject;
    musicTracksRef.current = updatedTracks;
    setActiveProject((current) =>
      current?.id === projectId
        ? {
            ...current,
            musicTracks: updatedTracks,
            timelineMasterAudio: undefined,
          }
        : current,
    );
    void saveProject(updatedProject);
  };

  const handleAddMusicTrack = () => {
    const project = activeProjectRef.current;
    if (!project) return;
    const tracks = project.musicTracks ?? [];
    const newTrack: StoryMusicTrack = {
      id: crypto.randomUUID(),
      name: `Music Track ${tracks.length + 1}`,
      clips: [],
    };
    persistMusicTracks(project.id, [...tracks, newTrack]);
  };

  const handleDropMusic = async (
    trackId: string,
    asset: StorySoundAsset,
    startTime: number,
  ) => {
    const projectId = activeProjectRef.current?.id;
    if (!projectId) return;

    try {
      const duration = await getAudioDuration(asset.url);
      const project = activeProjectRef.current;
      if (!project || project.id !== projectId) return;
      const tracks = project.musicTracks ?? [];
      if (!tracks.some((track) => track.id === trackId)) return;

      const clip: StoryMusicClip = {
        ...asset,
        id: crypto.randomUUID(),
        startTime,
        endTime: startTime + duration,
        sourceStartTime: 0,
        sourceEndTime: duration,
        sourceDuration: duration,
        volume: 1,
        playbackRate: 1,
      };
      persistMusicTracks(
        projectId,
        tracks.map((track) =>
          track.id === trackId
            ? { ...track, clips: [...track.clips, clip] }
            : track,
        ),
      );
    } catch (error: unknown) {
      setTimelinePlaybackError(
        error instanceof Error
          ? error.message
          : `Không thể thêm audio ${asset.name} vào timeline.`,
      );
    }
  };

  const handleMoveMusicClip = (
    trackId: string,
    clipId: string,
    startTime: number,
  ) => {
    const project = activeProjectRef.current;
    if (!project) return;
    const tracks = project.musicTracks ?? [];
    if (
      !tracks.some(
        (track) =>
          track.id === trackId &&
          track.clips.some((clip) => clip.id === clipId),
      )
    ) {
      return;
    }
    const updatedTracks = tracks.map((track) =>
      track.id === trackId
        ? {
            ...track,
            clips: track.clips.map((clip) => {
              if (clip.id !== clipId) return clip;
              const duration = clip.endTime - clip.startTime;
              return {
                ...clip,
                startTime,
                endTime: startTime + duration,
              };
            }),
          }
        : track,
    );
    if (updatedTracks.every((track, index) => track === tracks[index])) return;
    persistMusicTracks(project.id, updatedTracks);
  };

  const handleTrimMusicClip = (
    trackId: string,
    clipId: string,
    update: Pick<
      StoryMusicClip,
      | "startTime"
      | "endTime"
      | "sourceStartTime"
      | "sourceEndTime"
      | "sourceDuration"
    >,
  ) => {
    const project = activeProjectRef.current;
    if (
      !project ||
      update.startTime < 0 ||
      update.endTime <= update.startTime ||
      (update.sourceStartTime ?? 0) < 0 ||
      (update.sourceEndTime ?? 0) <= (update.sourceStartTime ?? 0) ||
      (update.sourceDuration ?? 0) < (update.sourceEndTime ?? 0)
    ) {
      return;
    }
    const tracks = project.musicTracks ?? [];
    if (
      !tracks.some(
        (track) =>
          track.id === trackId &&
          track.clips.some((clip) => clip.id === clipId),
      )
    ) {
      return;
    }
    const updatedTracks = tracks.map((track) =>
      track.id === trackId
        ? {
            ...track,
            clips: track.clips.map((clip) =>
              clip.id === clipId ? { ...clip, ...update } : clip,
            ),
          }
        : track,
    );
    if (updatedTracks.every((track, index) => track === tracks[index])) return;
    persistMusicTracks(project.id, updatedTracks);
  };

  const handleUpdateMusicClip = (
    trackId: string,
    clipId: string,
    update: Pick<StoryMusicClip, "volume" | "playbackRate">,
    commit = false,
  ) => {
    const project = activeProjectRef.current;
    if (!project) return;
    const tracks = project.musicTracks ?? [];
    const clip = tracks
      .find((track) => track.id === trackId)
      ?.clips.find((item) => item.id === clipId);
    if (!clip) return;

    const volume = update.volume ?? clip.volume ?? 1;
    const playbackRate = update.playbackRate ?? clip.playbackRate ?? 1;
    if (
      !Number.isFinite(volume) ||
      volume < 0 ||
      volume > 2 ||
      !Number.isFinite(playbackRate) ||
      playbackRate < 0.5 ||
      playbackRate > 2
    ) {
      return;
    }

    const sourceStartTime = clip.sourceStartTime ?? 0;
    const sourceEndTime =
      clip.sourceEndTime ??
      sourceStartTime +
        (clip.endTime - clip.startTime) * (clip.playbackRate ?? 1);
    const updatedTracks = tracks.map((track) =>
      track.id === trackId
        ? {
            ...track,
            clips: track.clips.map((item) =>
              item.id === clipId
                ? {
                    ...item,
                    volume,
                    playbackRate,
                    sourceStartTime,
                    sourceEndTime,
                    sourceDuration: clip.sourceDuration ?? sourceEndTime,
                    endTime:
                      update.playbackRate === undefined
                        ? clip.endTime
                        : clip.startTime +
                          (sourceEndTime - sourceStartTime) / playbackRate,
                  }
                : item,
            ),
          }
        : track,
    );
    const updatedProject = {
      ...project,
      musicTracks: updatedTracks,
      timelineMasterAudio: undefined,
    };
    activeProjectRef.current = updatedProject;
    musicTracksRef.current = updatedTracks;
    timelineContentEndRef.current = Math.max(
      timelineCuesRef.current.reduce(
        (latest, cue) => Math.max(latest, cue.endTime),
        0,
      ),
      updatedTracks.reduce(
        (latest, track) =>
          Math.max(latest, ...track.clips.map((item) => item.endTime)),
        0,
      ),
    );
    if (musicTrackSaveTimeoutRef.current !== null) {
      window.clearTimeout(musicTrackSaveTimeoutRef.current);
      musicTrackSaveTimeoutRef.current = null;
    }
    if (commit) {
      setActiveProject((current) =>
        current?.id === project.id
          ? {
              ...current,
              musicTracks: updatedTracks,
              timelineMasterAudio: undefined,
            }
          : current,
      );
      void saveProject(updatedProject);
      return;
    }

    musicTrackSaveTimeoutRef.current = window.setTimeout(() => {
      musicTrackSaveTimeoutRef.current = null;
      const latestProject = activeProjectRef.current;
      if (!latestProject || latestProject.id !== project.id) return;
      setActiveProject((current) =>
        current?.id === project.id
          ? { ...current, musicTracks: latestProject.musicTracks ?? [] }
          : current,
      );
      void saveProject(latestProject);
    }, 400);
  };

  const handleDuplicateMusicClip = (trackId: string, clip: StoryMusicClip) => {
    const project = activeProjectRef.current;
    if (!project) return;
    const tracks = project.musicTracks ?? [];
    if (
      !tracks.some((track) => track.id === trackId) ||
      tracks.some((track) =>
        track.clips.some((existing) => existing.id === clip.id),
      )
    ) {
      return;
    }
    persistMusicTracks(
      project.id,
      tracks.map((track) =>
        track.id === trackId
          ? { ...track, clips: [...track.clips, clip] }
          : track,
      ),
    );
  };

  const handleDeleteMusicClips = (clipIds: string[]) => {
    const project = activeProjectRef.current;
    if (!project || clipIds.length === 0) return;
    const selectedIds = new Set(clipIds);
    let removedClip = false;
    const updatedTracks = (project.musicTracks ?? []).map((track) => {
      const clips = track.clips.filter((clip) => {
        const keep = !selectedIds.has(clip.id);
        if (!keep) removedClip = true;
        return keep;
      });
      return clips.length === track.clips.length ? track : { ...track, clips };
    });
    if (removedClip) persistMusicTracks(project.id, updatedTracks);
  };

  const handleReorderMusicTracks = (
    sourceTrackId: string,
    targetTrackId: string,
  ) => {
    const project = activeProjectRef.current;
    if (!project) return;
    const tracks = [...(project.musicTracks ?? [])];
    const sourceIndex = tracks.findIndex((track) => track.id === sourceTrackId);
    if (
      sourceIndex < 0 ||
      !tracks.some((track) => track.id === targetTrackId)
    ) {
      return;
    }

    const [sourceTrack] = tracks.splice(sourceIndex, 1);
    const targetIndex = tracks.findIndex((track) => track.id === targetTrackId);
    tracks.splice(targetIndex, 0, sourceTrack);
    persistMusicTracks(project.id, tracks);
  };

  const handleSyncTimelineToSubtitles = () => {
    if (!activeProject || !timelineCues.length) return;

    const paragraphsById = new Map(
      activeProject.paragraphs.map((paragraph) => [paragraph.id, paragraph]),
    );
    const orderedCues = [...timelineCues].sort(
      (left, right) => left.startTime - right.startTime,
    );
    const defaultGapSeconds = (activeProject.gapMs ?? 300) / 1000;
    let previousCueEnd = 0;
    const synchronizedParagraphs: StoryParagraph[] = orderedCues.map(
      (cue, index) => {
        const extraPause =
          cue.startTime -
          previousCueEnd -
          (index === 0 ? 0 : defaultGapSeconds);
        previousCueEnd = cue.endTime;
        const paragraph = paragraphsById.get(cue.paragraphId);

        return {
          ...paragraph,
          id: cue.paragraphId,
          index: index + 1,
          characterId: cue.characterId,
          text: cue.text,
          voiceEffectPresetId:
            cue.voiceEffectPresetId ?? paragraph?.voiceEffectPresetId,
          voiceEffectSettings:
            cue.voiceEffectSettings ?? paragraph?.voiceEffectSettings,
          pauseBefore: Math.abs(extraPause) < 0.000001 ? undefined : extraPause,
          status: cue.audioUrl ? "completed" : "pending",
          audioUrl: cue.audioUrl || undefined,
          duration: cue.endTime - cue.startTime,
          error: undefined,
        };
      },
    );

    replaceProjectParagraphs(synchronizedParagraphs);
  };

  const handleMoveTimelineCues = (
    updates: { cueId: string; startTime: number }[],
    commit = false,
  ) => {
    if (isPlayingTimeline) setIsPlayingTimeline(false);
    const updatedStarts = new Map(
      updates.map(({ cueId, startTime }) => [cueId, startTime]),
    );
    const updatedCues = timelineCuesRef.current.map((cue) => {
      const startTime = updatedStarts.get(cue.id);
      if (startTime === undefined) return cue;
      const duration = cue.endTime - cue.startTime;
      return {
        ...cue,
        startTime,
        endTime: startTime + duration,
      };
    });
    timelineCuesRef.current = updatedCues;
    setTimelineCues(updatedCues);

    if (commit && activeProject) {
      const updatedProject = {
        ...activeProject,
        timelineCues: updatedCues,
        timelineMasterAudio: undefined,
      };
      setActiveProject((current) =>
        current?.id === activeProject.id
          ? {
              ...current,
              timelineCues: updatedCues,
              timelineMasterAudio: undefined,
            }
          : current,
      );
      void saveProject(updatedProject);
    }
  };

  const handleTimelineSeek = (time: number) => {
    setTimelineTime(time);
    if (isPlayingTimeline) {
      playbackClockRef.current = {
        wallTime: performance.now(),
        timelineTime: time,
      };
      const activeCue = timelineCuesRef.current.find(
        (cue) => time >= cue.startTime && time < cue.endTime,
      );
      const audio = timelineAudioRef.current;
      if (
        activeCue &&
        timelineAudioCueIdRef.current === activeCue.id &&
        audio &&
        Number.isFinite(audio.duration)
      ) {
        audio.currentTime = Math.min(
          time - activeCue.startTime,
          audio.duration,
        );
      }
    }
  };

  const handleApplyVoiceEffect = async (
    cueIds: string[],
    preset: VoiceEffectPreset,
    onProgress: (completed: number, total: number) => void,
  ) => {
    const project = activeProjectRef.current;
    if (!project) throw new Error("Không có dự án truyện đang mở.");
    if (project.status === "running") {
      throw new Error("Không thể áp dụng FX khi đang tạo audio.");
    }

    stopTimelineAudio();
    setIsPlayingTimeline(false);
    const syncResponse = await fetch(`/api/stories/${project.id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...project,
        timelineCues: timelineCuesRef.current,
      }),
    });
    const syncData = (await syncResponse.json()) as Story & { error?: string };
    if (!syncResponse.ok || !syncData.id) {
      throw new Error(
        syncData.error || "Không thể đồng bộ timeline trước khi áp dụng FX.",
      );
    }

    const { renderVoiceEffectAudio } =
      await import("../VoiceEffects/VoiceEffectsPage");
    let updatedProject = syncData;
    let completed = 0;
    const total = cueIds.length;

    try {
      for (const cueId of cueIds) {
        const cue = timelineCuesRef.current.find((item) => item.id === cueId);
        const paragraph = updatedProject.paragraphs.find(
          (item) => item.id === cue?.paragraphId,
        );
        if (!cue?.audioUrl || !paragraph) {
          throw new Error(
            "Một cue đã chọn không còn audio hoặc không tồn tại.",
          );
        }

        const sourceUrl = new URL(cue.audioUrl, window.location.origin);
        sourceUrl.searchParams.set("source", "1");
        const sourceResponse = await fetch(
          `${sourceUrl.pathname}${sourceUrl.search}`,
        );
        if (!sourceResponse.ok) {
          throw new Error(`Không tải được audio gốc của cue "${cue.text}".`);
        }
        const sourceBytes = await sourceResponse.arrayBuffer();
        const audioContext = new AudioContext();
        let renderedBuffer: AudioBuffer;
        try {
          const sourceBuffer = await audioContext.decodeAudioData(
            sourceBytes.slice(0),
          );
          renderedBuffer = await renderVoiceEffectAudio(
            sourceBuffer,
            preset.settings,
          );
        } finally {
          await audioContext.close();
        }

        const uploadResponse = await fetch(
          `/api/stories/${updatedProject.id}/paragraphs/${paragraph.index}/voice-effect`,
          {
            method: "POST",
            headers: {
              "Content-Type": "audio/wav",
              "X-Voice-Effect-Preset": preset.id,
              "X-Voice-Effect-Settings": JSON.stringify(preset.settings),
            },
            body: encodeAudioBufferAsWav(renderedBuffer),
          },
        );
        const uploadData = (await uploadResponse.json()) as {
          error?: string;
          story?: Story;
        };
        if (!uploadResponse.ok || !uploadData.story) {
          throw new Error(
            uploadData.error ||
              `Không lưu được audio FX của cue "${cue.text}".`,
          );
        }

        updatedProject = uploadData.story;
        activeProjectRef.current = updatedProject;
        setActiveProject(updatedProject);
        const updatedCues = updatedProject.timelineCues ?? [];
        timelineCuesRef.current = updatedCues;
        setTimelineCues(updatedCues);
        completed += 1;
        onProgress(completed, total);
      }
    } catch (cause) {
      const message =
        cause instanceof Error ? cause.message : "Lỗi không xác định.";
      throw new Error(
        `Đã áp dụng FX cho ${completed}/${total} cue. ${message}`,
      );
    }

    if (
      updatedProject.paragraphs.length > 0 &&
      updatedProject.paragraphs.every((paragraph) => paragraph.audioUrl)
    ) {
      const remergeResponse = await fetch(
        `/api/stories/${updatedProject.id}/remerge`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            paragraphs: updatedProject.paragraphs,
            gapMs: updatedProject.gapMs,
          }),
        },
      );
      const remergeData = (await remergeResponse.json()) as {
        error?: string;
        story?: Story;
      };
      if (!remergeResponse.ok || !remergeData.story) {
        throw new Error(
          `Đã áp dụng FX cho ${completed}/${total} cue nhưng không thể cập nhật master audio: ${
            remergeData.error || "lỗi không xác định."
          }`,
        );
      }

      updatedProject = remergeData.story;
      activeProjectRef.current = updatedProject;
      setActiveProject(updatedProject);
      const updatedCues = updatedProject.timelineCues ?? [];
      timelineCuesRef.current = updatedCues;
      setTimelineCues(updatedCues);
    }
  };

  const handleTimelinePlay = useCallback(() => {
    if (!hasTimelinePlayback) return;
    if (timelineCurrentTimeRef.current >= timelineContentEnd) {
      setTimelineTime(0);
    }
    stopParagraphPlayback();
    setTimelinePlaybackError(null);
    setIsPlayingTimeline(true);
  }, [hasTimelinePlayback, stopParagraphPlayback, timelineContentEnd]);

  const handleTimelinePause = useCallback(() => {
    setIsPlayingTimeline(false);
  }, []);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (
        (event.code !== "Space" && event.key !== " ") ||
        event.repeat ||
        event.shiftKey ||
        event.altKey ||
        event.ctrlKey ||
        event.metaKey ||
        event.defaultPrevented ||
        isTextFieldTarget(event.target) ||
        !hasTimelinePlayback
      ) {
        return;
      }

      event.preventDefault();
      if (isPlayingTimeline) {
        handleTimelinePause();
      } else {
        handleTimelinePlay();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [
    handleTimelinePause,
    handleTimelinePlay,
    hasTimelinePlayback,
    isPlayingTimeline,
  ]);

  const handleCreateStory = async () => {
    const title = newStoryTitle.trim();
    if (!title) return;

    setIsCreatingStory(true);
    setCreateStoryError(null);
    try {
      const response = await fetch("/api/stories", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title }),
      });
      const data = (await response.json()) as {
        id?: string;
        error?: string;
      };
      if (!response.ok || !data.id) {
        throw new Error(data.error || "Không thể tạo truyện mới.");
      }

      setCreateStoryDialogOpen(false);
      setNewStoryTitle("");
      await loadProjects();
      await openProject(data.id);
    } catch (createError) {
      setCreateStoryError(
        createError instanceof Error
          ? createError.message
          : "Không thể tạo truyện mới.",
      );
    } finally {
      setIsCreatingStory(false);
    }
  };

  const handleReturnToLibrary = async () => {
    if (activeProject) {
      const pendingProject = pendingVideoEditorSaveRef.current;
      if (videoEditorSaveTimeoutRef.current !== null) {
        window.clearTimeout(videoEditorSaveTimeoutRef.current);
        videoEditorSaveTimeoutRef.current = null;
      }
      if (pendingProject) {
        pendingVideoEditorSaveRef.current = null;
        await saveProject(pendingProject);
      } else {
        await saveProject();
      }
    }
    stopTimelineAudio();
    setIsPlayingTimeline(false);
    closeProject();
    updateStoryProjectUrl(null);
    await loadProjects();
  };

  const handleMenuItemClick = (item: string) => {
    closeMenu();
    if (activeMenu === "project" && item === "Tạo Truyện Mới") {
      setNewStoryTitle("");
      setCreateStoryError(null);
      setCreateStoryDialogOpen(true);
    } else if (activeMenu === "project" && item === "Mở dự án") {
      setProjectListOpen(true);
    } else if (activeMenu === "project" && item === "Lưu dự án") {
      void saveProject();
    } else if (activeMenu === "project" && item === "Danh sách Truyện") {
      void handleReturnToLibrary();
    } else if (activeMenu === "project" && item === "Xuất...") {
      setExportDialogOpen(true);
    }
  };

  return (
    <>
      <Box
        sx={{
          height: "100dvh",
          minHeight: 0,
          display: "flex",
          flexDirection: "column",
          overflow: "hidden",
          bgcolor: "background.default",
          color: "text.primary",
        }}
      >
        <AppBar
          position="static"
          color="default"
          elevation={0}
          sx={{ flexShrink: 0, borderBottom: 1, borderColor: "divider" }}
        >
          <Toolbar
            variant="dense"
            sx={{ minHeight: 36, height: 36, py: 0, gap: 1, pr: 9 }}
          >
            <Typography variant="subtitle1" sx={{ mr: 1, fontWeight: 700 }}>
              Story Studio
            </Typography>
            <Divider orientation="vertical" flexItem sx={{ my: 0.5, mr: 1 }} />
            {(Object.keys(menuLabels) as EditorMenu[]).map((menu) => (
              <Button
                key={menu}
                size="small"
                color="inherit"
                endIcon={<ChevronDown size={14} />}
                onClick={openMenu(menu)}
                sx={{ textTransform: "none", minWidth: 0, py: 0.25 }}
              >
                {menuLabels[menu]}
              </Button>
            ))}
            <Box sx={{ flex: 1 }} />
            <Typography
              variant="body2"
              color="text.secondary"
              sx={{ display: { xs: "none", sm: "block" } }}
            >
              {activeProject?.title || "Chưa có dự án"}
            </Typography>
            <IconButton
              size="small"
              aria-label="Dọn tệp export của dự án"
              title="Dọn video và audio export của dự án"
              disabled={
                !activeProject || exportDialogOpen || isCleaningExports
              }
              onClick={() => {
                setExportCleanupError(null);
                setExportCleanupDialogOpen(true);
              }}
              sx={{ p: 0.5 }}
            >
              <Trash2 size={18} />
            </IconButton>
            <IconButton size="small" aria-label="Cài đặt" sx={{ p: 0.5 }}>
              <Settings2 size={18} />
            </IconButton>
          </Toolbar>
        </AppBar>

        <Menu
          anchorEl={menuAnchor}
          open={Boolean(menuAnchor)}
          onClose={closeMenu}
        >
          {activeMenu &&
            menuItems[activeMenu].map((item) => (
              <MenuItem
                key={item}
                onClick={() => handleMenuItemClick(item)}
                disabled={
                  activeMenu === "project" &&
                  item === "Lưu dự án" &&
                  (!activeProject || isSavingProject)
                }
              >
                {item}
              </MenuItem>
            ))}
          {activeMenu === "project" && <Divider />}
          {activeMenu === "project" && (
            <MenuItem
              onClick={() => handleMenuItemClick("Xuất...")}
              disabled={!activeProject}
            >
              Xuất...
            </MenuItem>
          )}
        </Menu>

        {activeProject ? (
          <>
          <Box
            component="main"
            sx={{
              flex: 1,
              minHeight: 0,
              display: "grid",
              gridTemplateColumns: {
                xs: "minmax(0, 0.6fr) minmax(0, 0.9fr) minmax(200px, 0.4fr)",
                md: "minmax(0, 0.6fr) minmax(0, 0.9fr) minmax(200px, 0.4fr)",
              },
              gap: 1.5,
              p: 1.5,
              overflow: "hidden",
            }}
          >
          <Box
            sx={{
              minWidth: 0,
              minHeight: 0,
              display: "flex",
              flexDirection: "column",
              overflow: "hidden",
            }}
          >
            <Tabs
              value={leftPanelTab}
              onChange={(_, value: "subtitles" | "sound") =>
                setLeftPanelTab(value)
              }
              variant="fullWidth"
              aria-label="Danh sách phụ đề và thư viện âm thanh"
              sx={{ minHeight: 38, flexShrink: 0 }}
            >
              <Tab
                value="subtitles"
                label="Phụ Đề"
                sx={{ minHeight: 38, py: 0, textTransform: "none" }}
              />
              <Tab
                value="sound"
                label="Sound"
                sx={{ minHeight: 38, py: 0, textTransform: "none" }}
              />
            </Tabs>
            <Box sx={{ flex: 1, minHeight: 0, pt: 0.75 }}>
              {leftPanelTab === "subtitles" ? (
                <StorySubtitleList
                  canBuildTimeline={allParagraphsReady && !isSavingProject}
                  onBuildTimeline={stableBuildTimelineHandler}
                  scrollToParagraphRequest={subtitleScrollRequest}
                />
              ) : (
                <StorySoundPanel />
              )}
            </Box>
          </Box>

          <Paper
            variant="outlined"
            sx={{
              minWidth: 0,
              minHeight: 0,
              display: "flex",
              flexDirection: "column",
              overflow: "hidden",
            }}
          >
            <Box
              sx={{
                px: 2,
                py: 1,
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 1,
                flexShrink: 0,
              }}
            >
              <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>
                Preview
              </Typography>
              <Box sx={{ display: "flex", alignItems: "center", gap: 0.5 }}>
                <ToggleButtonGroup
                  size="small"
                  exclusive
                  value={previewRatio}
                  onChange={(_, value: "16:9" | "9:16" | null) => {
                    if (value) {
                      videoEditorDraftRef.current = {
                        ...videoEditorDraftRef.current,
                        previewRatio: value,
                      };
                      setPreviewRatio(value);
                      queueVideoEditorSave();
                    }
                  }}
                  aria-label="Tỷ lệ khung hình preview"
                >
                  <ToggleButton
                    value="16:9"
                    aria-label="Khung hình ngang 16:9"
                    title="16:9"
                    sx={{ px: 1, py: 0.5 }}
                  >
                    <Monitor size={16} />
                  </ToggleButton>
                  <ToggleButton
                    value="9:16"
                    aria-label="Khung hình dọc 9:16"
                    title="9:16"
                    sx={{ px: 1, py: 0.5 }}
                  >
                    <Smartphone size={16} />
                  </ToggleButton>
                </ToggleButtonGroup>
                <IconButton
                  size="small"
                  aria-label={
                    isPreviewFullscreen
                      ? "Thoát toàn màn hình preview"
                      : "Xem preview toàn màn hình"
                  }
                  title={
                    isPreviewFullscreen
                      ? "Thoát toàn màn hình"
                      : "Xem toàn màn hình"
                  }
                  onClick={() => void togglePreviewFullscreen()}
                >
                  {isPreviewFullscreen ? (
                    <Minimize2 size={16} />
                  ) : (
                    <Maximize2 size={16} />
                  )}
                </IconButton>
              </Box>
            </Box>
            <Divider />
            <Box
              ref={previewCanvasContainerRef}
              sx={{
                flex: 1,
                minHeight: 0,
                position: "relative",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                p: 2,
                bgcolor: "action.hover",
                overflow: "hidden",
                "&:fullscreen": {
                  width: "100vw",
                  height: "100vh",
                  maxWidth: "100vw",
                  maxHeight: "100vh",
                  p: 0,
                  bgcolor: "#09090f",
                },
              }}
            >
              {isPreviewFullscreen && (
                <Box
                  sx={{
                    position: "absolute",
                    top: 1,
                    right: 1,
                    zIndex: 1,
                    display: "flex",
                    alignItems: "center",
                    gap: 0.5,
                    px: 1,
                    bgcolor: "rgba(15, 23, 42, 0.86)",
                    borderRadius: 1,
                  }}
                >
                  <Typography variant="caption" color="common.white">
                    {previewRatio === "16:9"
                      ? "1280 × 720 px"
                      : "720 × 1280 px"}
                  </Typography>
                  <IconButton
                    size="small"
                    color="inherit"
                    aria-label="Thoát toàn màn hình preview"
                    onClick={() => void togglePreviewFullscreen()}
                  >
                    <Minimize2 size={16} />
                  </IconButton>
                </Box>
              )}
              <canvas
                ref={previewCanvasRef}
                aria-label={`Khung preview ${previewRatio}`}
                tabIndex={0}
                onDragOver={
                  isPreviewFullscreen ? undefined : handleCanvasDragOver
                }
                onDragEnter={
                  isPreviewFullscreen ? undefined : handleCanvasDragOver
                }
                onDragLeave={
                  isPreviewFullscreen
                    ? undefined
                    : () => setIsCanvasDropTarget(false)
                }
                onDrop={isPreviewFullscreen ? undefined : handleCanvasDrop}
                onPointerDown={
                  isPreviewFullscreen ? undefined : handleCanvasPointerDown
                }
                onPointerMove={
                  isPreviewFullscreen ? undefined : handleCanvasPointerMove
                }
                onPointerUp={
                  isPreviewFullscreen ? undefined : handleCanvasPointerEnd
                }
                onPointerCancel={
                  isPreviewFullscreen ? undefined : handleCanvasPointerEnd
                }
                style={{
                  display: "block",
                  maxWidth: "100%",
                  maxHeight: isPreviewFullscreen
                    ? "calc(100vh - 48px)"
                    : "100%",
                  width: "auto",
                  height: "auto",
                  border: `1px ${isCanvasDropTarget ? "dashed #f472b6" : "solid rgba(148, 163, 184, 0.35)"}`,
                  boxShadow: "0 12px 32px rgba(0, 0, 0, 0.35)",
                  cursor: isPreviewFullscreen
                    ? "default"
                    : isScalingVideoLayer
                      ? "nwse-resize"
                      : isDraggingVideoLayer
                        ? "grabbing"
                        : "crosshair",
                }}
              >
                Khung preview video của dự án.
              </canvas>
            </Box>
            <Divider />
            <Box
              sx={{
                px: 2,
                pt: 0.75,
                flexShrink: 0,
              }}
            >
              <Box
                sx={{
                  display: "flex",
                  justifyContent: "space-between",
                  mb: -0.75,
                }}
              >
                <Typography variant="caption" color="text.secondary">
                  {formatPreviewTime(timelineCurrentTime)}
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  {formatPreviewTime(timelineContentEnd)}
                </Typography>
              </Box>
              <Slider
                size="small"
                min={0}
                max={Math.max(timelineContentEnd, 1)}
                step={0.01}
                value={Math.min(timelineCurrentTime, timelineContentEnd)}
                disabled={!hasTimelinePlayback || timelineContentEnd <= 0}
                onChange={(_, value) => {
                  handleTimelineSeek(Array.isArray(value) ? value[0] : value);
                }}
                aria-label="Vị trí thời gian preview"
              />
            </Box>
            <Box
              sx={{
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                gap: 1.5,
                py: 0.75,
                flexShrink: 0,
              }}
            >
              <IconButton
                size="small"
                aria-label="Phát audio timeline"
                disabled={!hasTimelinePlayback || isPlayingTimeline}
                onClick={handleTimelinePlay}
              >
                <Play size={18} />
              </IconButton>
              <IconButton
                size="small"
                aria-label="Tạm dừng audio timeline"
                disabled={!isPlayingTimeline}
                onClick={handleTimelinePause}
              >
                <Pause size={18} />
              </IconButton>
              <Volume2 size={17} />
            </Box>
          </Paper>

          <StoryVideoPanel
            layers={videoLayers}
            videoEffects={videoEffects}
            selectedTab={videoPanelTab}
            backgroundImageName={backgroundImageName}
            backgroundScale={backgroundScale}
            backgroundEffects={backgroundEffects}
            backgroundError={backgroundError}
            timelineMasterAudio={timelineMasterAudio}
            isLoadingMasterWaveform={isLoadingMasterWaveform}
            masterWaveformError={masterWaveformError}
            onSelectTab={setVideoPanelTab}
            onBackgroundFile={handleBackgroundFile}
            onBackgroundScaleChange={handleBackgroundScaleChange}
            onBackgroundEffectsChange={handleBackgroundEffectsChange}
            onAddVideoEffect={handleAddVideoEffect}
            onRemoveVideoEffect={handleRemoveVideoEffect}
            onUpdateVideoEffect={handleUpdateVideoEffect}
            onAddLayer={(type) => addVideoLayer(type)}
            onDeleteLayer={handleDeleteVideoLayer}
            onUpdateLayerText={handleUpdateVideoLayerText}
            onUpdateLayerStyle={handleUpdateVideoLayerStyle}
            onUpdateSubtitleFx={handleUpdateSubtitleFx}
            onUpdateWaveStyle={handleUpdateWaveStyle}
            onUpdateLayerScale={handleUpdateLayerScale}
            onCommitChanges={handleCommitVideoEditorChanges}
          />
        </Box>

        <StoryTimelinePanel
          cues={timelineCues}
          characters={activeProject?.characters ?? []}
          musicTracks={musicTracks}
          currentTime={timelineCurrentTime}
          isPlaying={isPlayingTimeline}
          canAddMusicTrack={Boolean(activeProject)}
          canCreateMasterAudio={Boolean(
            activeProject && activeProject.status !== "running",
          )}
          timelineMasterAudio={activeProject?.timelineMasterAudio}
          canApplyVoiceEffect={Boolean(
            activeProject && activeProject.status !== "running",
          )}
          onCreateMasterAudio={handleCreateMasterAudio}
          onAddMusicTrack={handleAddMusicTrack}
          onDropMusic={handleDropMusic}
          onMoveMusicClip={handleMoveMusicClip}
          onTrimMusicClip={handleTrimMusicClip}
          onUpdateMusicClip={handleUpdateMusicClip}
          onDuplicateMusicClip={handleDuplicateMusicClip}
          onDeleteMusicClips={handleDeleteMusicClips}
          onReorderMusicTracks={handleReorderMusicTracks}
          onSelectTimelineCue={handleTimelineCueSelect}
          onMoveCues={handleMoveTimelineCues}
          onSyncTimelineToSubtitles={handleSyncTimelineToSubtitles}
          onApplyVoiceEffect={handleApplyVoiceEffect}
          onSeek={handleTimelineSeek}
        />
          </>
        ) : (
          <Box
            component="main"
            sx={{
              flex: 1,
              minHeight: 0,
              overflow: "auto",
              px: { xs: 2, md: 4 },
              py: { xs: 2.5, md: 4 },
            }}
          >
            <Box sx={{ maxWidth: 1440, mx: "auto" }}>
              <Typography variant="h6" sx={{ fontWeight: 700, mb: 2 }}>
                Danh sách Truyện
              </Typography>
              {error && (
                <Alert
                  severity="error"
                  action={
                    <Button
                      color="inherit"
                      size="small"
                      onClick={() => void loadProjects()}
                    >
                      Tải lại
                    </Button>
                  }
                  sx={{ mb: 2 }}
                >
                  {error}
                </Alert>
              )}
              {isLoadingProjects ? (
                <Box sx={{ display: "grid", placeItems: "center", py: 8 }}>
                  <CircularProgress size={28} />
                </Box>
              ) : projects.length === 0 ? (
                <Typography color="text.secondary">
                  Chưa có truyện nào. Chọn Tệp → Tạo Truyện Mới để bắt đầu.
                </Typography>
              ) : (
                <Box
                  sx={{
                    display: "grid",
                    gridTemplateColumns:
                      "repeat(auto-fill, minmax(min(100%, 190px), 1fr))",
                    gap: 2,
                  }}
                >
                  {projects.map((project) => (
                    <Card key={project.id} variant="outlined">
                      <CardActionArea
                        onClick={() => void openProject(project.id)}
                        disabled={loadingProjectId !== null}
                        aria-label={`Mở truyện ${project.title}`}
                      >
                        <Box
                          sx={{
                            position: "relative",
                            aspectRatio: "16 / 9",
                            bgcolor: "action.hover",
                            overflow: "hidden",
                          }}
                        >
                          {project.backgroundImageUrl && (
                            <Box
                              component="img"
                              src={project.backgroundImageUrl}
                              alt=""
                              loading="lazy"
                              sx={{
                                display: "block",
                                width: "100%",
                                height: "100%",
                                objectFit: "cover",
                              }}
                            />
                          )}
                          {loadingProjectId === project.id && (
                            <Box
                              sx={{
                                position: "absolute",
                                inset: 0,
                                display: "grid",
                                placeItems: "center",
                                bgcolor: "rgba(0, 0, 0, 0.45)",
                              }}
                            >
                              <CircularProgress size={26} color="inherit" />
                            </Box>
                          )}
                        </Box>
                        <CardContent sx={{ px: 1.25, py: 1 }}>
                          <Typography
                            variant="caption"
                            component="div"
                            noWrap
                            title={project.title}
                          >
                            {project.title}
                          </Typography>
                        </CardContent>
                      </CardActionArea>
                    </Card>
                  ))}
                </Box>
              )}
            </Box>
          </Box>
        )}
      </Box>
      <ProjectListDialog />
      <Dialog
        open={createStoryDialogOpen}
        onClose={() => {
          if (!isCreatingStory) setCreateStoryDialogOpen(false);
        }}
        fullWidth
        maxWidth="xs"
      >
        <DialogTitle>Tạo Truyện Mới</DialogTitle>
        <DialogContent>
          <TextField
            autoFocus
            fullWidth
            label="Tên truyện"
            value={newStoryTitle}
            onChange={(event) => setNewStoryTitle(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && newStoryTitle.trim()) {
                void handleCreateStory();
              }
            }}
            disabled={isCreatingStory}
            error={Boolean(createStoryError)}
            helperText={createStoryError}
            sx={{ mt: 1 }}
          />
        </DialogContent>
        <DialogActions>
          <Button
            onClick={() => setCreateStoryDialogOpen(false)}
            disabled={isCreatingStory}
          >
            Hủy
          </Button>
          <Button
            variant="contained"
            onClick={() => void handleCreateStory()}
            disabled={!newStoryTitle.trim() || isCreatingStory}
          >
            {isCreatingStory ? "Đang tạo…" : "Tạo"}
          </Button>
        </DialogActions>
      </Dialog>
      <StoryEditorExportDialog
        open={exportDialogOpen}
        projectName={activeProject?.title ?? ""}
        onClose={() => setExportDialogOpen(false)}
        onExportAudio={handleExportAudio}
        onExportVideo={handleExportVideo}
      />
      <Dialog
        open={exportCleanupDialogOpen}
        onClose={() => {
          if (!isCleaningExports) setExportCleanupDialogOpen(false);
        }}
        maxWidth="xs"
        fullWidth
      >
        <DialogTitle>Dọn tệp export</DialogTitle>
        <DialogContent>
          <Typography variant="body2" color="text.secondary">
            Xóa MP4, MP3/WAV, frame trung gian và Master Audio cache được tạo
            cho dự án này. Audio gốc của từng câu và media nguồn sẽ không bị
            xóa; Master Audio cần được tạo lại nếu muốn nghe hoặc export tiếp.
          </Typography>
          {exportCleanupError && (
            <Alert severity="error" sx={{ mt: 2 }}>
              {exportCleanupError}
            </Alert>
          )}
        </DialogContent>
        <DialogActions>
          <Button
            onClick={() => setExportCleanupDialogOpen(false)}
            disabled={isCleaningExports}
          >
            Hủy
          </Button>
          <Button
            color="error"
            variant="contained"
            startIcon={<Trash2 size={16} />}
            onClick={() => void handleClearStoryEditorExports()}
            disabled={isCleaningExports}
          >
            {isCleaningExports ? "Đang dọn…" : "Xóa tệp"}
          </Button>
        </DialogActions>
      </Dialog>
      <Snackbar
        open={Boolean(exportCleanupNotice)}
        autoHideDuration={4000}
        onClose={() => setExportCleanupNotice(null)}
        anchorOrigin={{ vertical: "bottom", horizontal: "center" }}
      >
        <Alert
          severity="success"
          variant="filled"
          onClose={() => setExportCleanupNotice(null)}
        >
          {exportCleanupNotice}
        </Alert>
      </Snackbar>
      <Snackbar
        open={Boolean(timelinePlaybackError)}
        autoHideDuration={4000}
        onClose={() => setTimelinePlaybackError(null)}
        anchorOrigin={{ vertical: "bottom", horizontal: "center" }}
      >
        <Alert
          severity="error"
          variant="filled"
          onClose={() => setTimelinePlaybackError(null)}
        >
          {timelinePlaybackError}
        </Alert>
      </Snackbar>
      <Snackbar
        open={Boolean(previewFullscreenError)}
        autoHideDuration={4000}
        onClose={() => setPreviewFullscreenError(null)}
        anchorOrigin={{ vertical: "bottom", horizontal: "center" }}
      >
        <Alert
          severity="error"
          variant="filled"
          onClose={() => setPreviewFullscreenError(null)}
        >
          {previewFullscreenError}
        </Alert>
      </Snackbar>
    </>
  );
}
