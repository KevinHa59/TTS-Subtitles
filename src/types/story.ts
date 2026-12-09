export interface StoryCharacter {
  id: string;
  name: string;
  voiceId: string;
  speakerId?: number;
  speed: number;
  color?: string;
  description?: string;
}

export interface StoryParagraph {
  id: string;
  index: number;
  characterId: string;
  text: string;
  pauseBefore?: number;
  speed?: number;
  audioUrl?: string;
  duration?: number;
  voiceEffectPresetId?: string;
  voiceEffectSettings?: Record<string, number>;
  status: 'pending' | 'generating' | 'completed' | 'failed';
  error?: string;
}

export interface StoryTimelineCue {
  id: string;
  paragraphId: string;
  characterId: string;
  text: string;
  audioUrl: string;
  startTime: number;
  endTime: number;
  voiceEffectPresetId?: string;
  voiceEffectSettings?: Record<string, number>;
}

export interface StorySoundAsset {
  name: string;
  sizeBytes: number;
  url: string;
}

export interface StoryMusicClip extends StorySoundAsset {
  id: string;
  startTime: number;
  endTime: number;
  sourceStartTime?: number;
  sourceEndTime?: number;
  sourceDuration?: number;
  volume?: number;
  playbackRate?: number;
}

export interface StoryMusicTrack {
  id: string;
  name: string;
  clips: StoryMusicClip[];
}

export interface StoryMasterAudio {
  url: string;
  downloadUrl: string;
  duration: number;
  format: 'mp3' | 'wav';
  sizeBytes: number;
}

export interface StoryProgress {
  total: number;
  completed: number;
  percent: number;
  currentParagraphIndex?: number;
}

export interface StoryChapter {
  id: string;
  number: number;
  title: string;
  rawContent?: string;
  paragraphs: StoryParagraph[];
  timelineCues?: StoryTimelineCue[];
  musicTracks?: StoryMusicTrack[];
  timelineMasterAudio?: StoryMasterAudio;
  videoEditorSettings?: StoryVideoEditorSettings;
  videoEditorProfiles?: StoryVideoEditorProfiles;
  legacyAudio?: boolean;
}

export interface StoryLogEntry {
  timestamp: string;
  level: 'INFO' | 'SUCCESS' | 'WARNING' | 'ERROR';
  message: string;
}

export type StoryVideoLayerType = "text" | "subtitle" | "wave";
export type StoryVideoWaveVisualization = "waveform" | "spectrum";
export type StoryVideoWaveDisplay =
  | "point"
  | "line"
  | "p2p"
  | "cline"
  | "bar"
  | "dot"
  | "bars"
  | "mirror"
  | "circle";
export type StoryVideoWaveAmplitudeScale = "linear" | "log" | "sqrt" | "cbrt";
export type StoryVideoWaveFrequencyScale = "linear" | "log" | "rlog";
export type StoryVideoWaveDrawMode = "scale" | "full";
export type StoryVideoTextAlign = "left" | "center" | "right";
export type StorySubtitleEffect =
  | "none"
  | "fade"
  | "slide-left"
  | "slide-right"
  | "slide-up"
  | "slide-down"
  | "zoom-in"
  | "zoom-out";
export type StoryVideoOutlineStyle =
  | "none"
  | "hidden"
  | "solid"
  | "dotted"
  | "dashed"
  | "double"
  | "groove"
  | "ridge"
  | "inset"
  | "outset"
  | "linear-gradient"
  | "radial-gradient";

export interface StoryVideoTextStyle {
  fontFamily: string;
  fontSize: number;
  bold: boolean;
  italic: boolean;
  underline: boolean;
  color: string;
  textOutlineSize: number;
  textOutlineColor: string;
  backgroundColor: string;
  backgroundAlpha: number;
  backgroundRadius: number;
  backgroundBlur: number;
  paddingX: number;
  paddingY: number;
  outlineSize: number;
  outlineStyle: StoryVideoOutlineStyle;
  outlineColor: string;
  outlineEndColor: string;
  align: StoryVideoTextAlign;
  rotation: number;
}

export interface StorySubtitleFx {
  inDuration: number;
  outDuration: number;
  inEffect: StorySubtitleEffect;
  outEffect: StorySubtitleEffect;
}

export interface StoryVideoWaveStyle {
  visualization?: StoryVideoWaveVisualization;
  display: StoryVideoWaveDisplay;
  amplitudeScale?: StoryVideoWaveAmplitudeScale;
  frequencyScale?: StoryVideoWaveFrequencyScale;
  drawMode?: StoryVideoWaveDrawMode;
  splitChannels?: boolean;
  color: string;
  accentColor: string;
  opacity: number;
  barCount: number;
  amplitude: number;
  glow: number;
}

export interface StoryVideoLayer {
  id: string;
  type: StoryVideoLayerType;
  label: string;
  x: number;
  y: number;
  scaleX?: number;
  scaleY?: number;
  text: string;
  textStyle?: StoryVideoTextStyle;
  subtitleCommonStyle?: StoryVideoTextStyle;
  subtitleContentStyle?: StoryVideoTextStyle;
  subtitleCharacterStyle?: StoryVideoTextStyle;
  subtitleFx?: StorySubtitleFx;
  waveStyle?: StoryVideoWaveStyle;
}

export interface StoryVideoBackgroundAsset {
  name: string;
  url: string;
  mimeType: string;
  storageKey: string;
}

export interface StoryVideoBackgroundEffects {
  brightness: number;
  contrast: number;
  saturation: number;
  gamma: number;
  noise: number;
  vignette: number;
}

export type StoryVideoEffectType =
  | "vhs"
  | "flicker"
  | "eq"
  | "hue"
  | "noise"
  | "chromashift"
  | "scanlines"
  | "gblur"
  | "unsharp"
  | "vignette"
  | "grayscale"
  | "negate"
  | "hflip"
  | "vflip";

export interface StoryVideoEffect {
  id: string;
  type: StoryVideoEffectType;
  intensity: number;
}

export type StoryVideoEditorRatio = "16:9" | "9:16";

export interface StoryVideoEditorSettings {
  previewRatio: StoryVideoEditorRatio;
  layers: StoryVideoLayer[];
  backgroundScale: number;
  backgroundImage: StoryVideoBackgroundAsset | null;
  backgroundEffects?: StoryVideoBackgroundEffects;
  videoEffects?: StoryVideoEffect[];
}

export type StoryVideoEditorProfile =
  | {
      mode: "local";
      settings: StoryVideoEditorSettings;
    }
  | {
      mode: "template";
      textContent: Record<string, string>;
    };

export type StoryVideoEditorProfiles = Partial<
  Record<StoryVideoEditorRatio, StoryVideoEditorProfile>
>;

export interface Story {
  id: string;
  title: string;
  chapters?: StoryChapter[];
  activeChapterId?: string;
  rawContent?: string;
  characters: StoryCharacter[];
  paragraphs: StoryParagraph[];
  timelineCues?: StoryTimelineCue[];
  musicTracks?: StoryMusicTrack[];
  videoEditorSettings?: StoryVideoEditorSettings;
  videoEditorProfiles?: StoryVideoEditorProfiles;
  videoEditorTemplates?: Partial<
    Record<StoryVideoEditorRatio, StoryVideoEditorSettings>
  >;
  timelineMasterAudio?: StoryMasterAudio;
  gapMs: number;
  outputFormat: 'mp3' | 'wav';
  status: 'idle' | 'running' | 'completed' | 'failed';
  progress?: StoryProgress;
  masterAudio?: StoryMasterAudio;
  logs?: StoryLogEntry[];
  error?: string;
  createdAt?: string;
  updatedAt?: string;
}
