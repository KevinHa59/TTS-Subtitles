import type {
  VideoDubbingOverlayPosition,
  VideoDubbingTextOverlayCue,
} from "../types/videoDubbing";

export const SUBTITLE_TEXT_STYLE_KEYS = [
  "fontFamily",
  "fontSize",
  "bold",
  "underline",
  "italic",
  "textCase",
  "color",
  "outlineEnabled",
  "outlineColor",
  "outlineWidthPx",
  "characterSpacingPx",
  "lineSpacingPx",
] as const;

export const SUBTITLE_CUE_STYLE_KEYS = [
  ...SUBTITLE_TEXT_STYLE_KEYS,
  "backgroundMode",
  "backgroundColor",
  "backgroundTransparent",
  "backgroundImage",
  "paddingPx",
  "marginPx",
  "position",
] as const;

export interface SubtitleTextStyle {
  fontFamily: string;
  fontSize: number;
  bold: boolean;
  underline: boolean;
  italic: boolean;
  textCase: "none" | "uppercase" | "lowercase" | "capitalize";
  color: string;
  outlineEnabled: boolean;
  outlineColor: string;
  outlineWidthPx: number;
  characterSpacingPx: number;
  lineSpacingPx: number;
}

export interface SubtitleCueStyle extends SubtitleTextStyle {
  backgroundMode: "none" | "color" | "image";
  backgroundColor: string;
  backgroundTransparent: boolean;
  backgroundImage: string | null;
  paddingPx: number;
  marginPx: number;
  position: VideoDubbingOverlayPosition;
}

export function pickSubtitleCueStyle(
  cue: Partial<SubtitleCueStyle> | null | undefined,
): Partial<SubtitleCueStyle> {
  if (!cue) return {};
  const style: Partial<SubtitleCueStyle> = {};
  for (const key of SUBTITLE_CUE_STYLE_KEYS) {
    const value = cue[key];
    if (value !== undefined) {
      (style as Record<string, unknown>)[key] = value;
    }
  }
  return style;
}

export function stripSubtitleCueStyle<T extends Record<string, unknown>>(
  cue: T,
): Omit<T, (typeof SUBTITLE_CUE_STYLE_KEYS)[number]> {
  const next = { ...cue };
  for (const key of SUBTITLE_CUE_STYLE_KEYS) {
    delete next[key];
  }
  return next as Omit<T, (typeof SUBTITLE_CUE_STYLE_KEYS)[number]>;
}

export function resolveSubtitleCueTextStyle(
  cue: Partial<SubtitleTextStyle> | null | undefined,
  timelineStyle: SubtitleTextStyle,
): SubtitleTextStyle {
  return {
    fontFamily: cue?.fontFamily ?? timelineStyle.fontFamily,
    fontSize: cue?.fontSize ?? timelineStyle.fontSize,
    bold: cue?.bold ?? timelineStyle.bold,
    underline: cue?.underline ?? timelineStyle.underline,
    italic: cue?.italic ?? timelineStyle.italic,
    textCase: cue?.textCase ?? timelineStyle.textCase,
    color: cue?.color ?? timelineStyle.color,
    outlineEnabled: cue?.outlineEnabled ?? timelineStyle.outlineEnabled,
    outlineColor: cue?.outlineColor ?? timelineStyle.outlineColor,
    outlineWidthPx: cue?.outlineWidthPx ?? timelineStyle.outlineWidthPx,
    characterSpacingPx: cue?.characterSpacingPx ?? timelineStyle.characterSpacingPx,
    lineSpacingPx: cue?.lineSpacingPx ?? timelineStyle.lineSpacingPx,
  };
}

export function resolveSubtitleCueFullStyle(
  cue: Partial<SubtitleCueStyle> | null | undefined,
  timelineStyle: SubtitleCueStyle,
): SubtitleCueStyle {
  return {
    ...resolveSubtitleCueTextStyle(cue, timelineStyle),
    backgroundMode: cue?.backgroundMode ?? timelineStyle.backgroundMode,
    backgroundColor: cue?.backgroundColor ?? timelineStyle.backgroundColor,
    backgroundTransparent:
      cue?.backgroundTransparent ?? timelineStyle.backgroundTransparent,
    backgroundImage:
      cue?.backgroundImage !== undefined
        ? cue.backgroundImage
        : timelineStyle.backgroundImage,
    paddingPx: cue?.paddingPx ?? timelineStyle.paddingPx,
    marginPx: cue?.marginPx ?? timelineStyle.marginPx,
    position: cue?.position ?? timelineStyle.position,
  };
}

export function hasSubtitleCueStyleOverride(
  cue: Partial<SubtitleCueStyle> | null | undefined,
): boolean {
  if (!cue) return false;
  return SUBTITLE_CUE_STYLE_KEYS.some((key) => cue[key] !== undefined);
}

export function fitTextOverlaysToVideoDuration(
  cues: VideoDubbingTextOverlayCue[],
  duration: number,
): VideoDubbingTextOverlayCue[] {
  return cues
    .filter((cue) => cue.enabled !== false && (cue.isTitle || cue.startTime < duration))
    .map((cue) => ({
      ...cue,
      startTime: cue.isTitle ? 0 : cue.startTime,
      endTime: (cue.isTitle || cue.extendToVideoEnd) && Number.isFinite(duration)
        ? duration
        : Math.min(cue.endTime, duration),
    }))
    .filter((cue) => cue.endTime > cue.startTime);
}
