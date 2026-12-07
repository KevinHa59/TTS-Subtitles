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

export interface StoryLogEntry {
  timestamp: string;
  level: 'INFO' | 'SUCCESS' | 'WARNING' | 'ERROR';
  message: string;
}

export interface Story {
  id: string;
  title: string;
  rawContent?: string;
  characters: StoryCharacter[];
  paragraphs: StoryParagraph[];
  timelineCues?: StoryTimelineCue[];
  musicTracks?: StoryMusicTrack[];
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
