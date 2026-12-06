import type { StoryCharacter } from "../../../types/story";

export interface VoiceOption {
  id: string;
  modelId: string;
  speakerId?: number;
  name: string;
  tag: string;
  gender: "female" | "male" | "neutral";
  description: string;
  sampleText: string;
  recommended: boolean;
  hasLocalFile?: boolean;
  localFilePath?: string | null;
  isLoaded?: boolean;
  engine?: "piper" | "vieneu" | "supertonic";
  region?: "Bắc" | "Trung" | "Nam";
  style?: string;
}

export const BADGE_COLORS: {
  label: string;
  value: string;
  bg: string;
  text: string;
  border: string;
  ring: string;
}[] = [
  { label: "Vàng Hổ Phách", value: "amber", bg: "bg-amber-500/10", text: "text-amber-400", border: "border-amber-500/30", ring: "ring-amber-500" },
  { label: "Xanh Dương", value: "blue", bg: "bg-blue-500/10", text: "text-blue-400", border: "border-blue-500/30", ring: "ring-blue-500" },
  { label: "Ngọc Lục Bảo", value: "emerald", bg: "bg-emerald-500/10", text: "text-emerald-400", border: "border-emerald-500/30", ring: "ring-emerald-500" },
  { label: "Tím Mộng Mơ", value: "purple", bg: "bg-purple-500/10", text: "text-purple-400", border: "border-purple-500/30", ring: "ring-purple-500" },
  { label: "Hồng Sen", value: "rose", bg: "bg-rose-500/10", text: "text-rose-400", border: "border-rose-500/30", ring: "ring-rose-500" },
  { label: "Cam San Hô", value: "orange", bg: "bg-orange-500/10", text: "text-orange-400", border: "border-orange-500/30", ring: "ring-orange-500" },
  { label: "Lam Nhạt", value: "cyan", bg: "bg-cyan-500/10", text: "text-cyan-400", border: "border-cyan-500/30", ring: "ring-cyan-500" },
];

const CHARACTER_COLOR_HEX: Record<string, string> = {
  amber: "#f59e0b",
  blue: "#3b82f6",
  emerald: "#10b981",
  purple: "#a855f7",
  rose: "#f43f5e",
  orange: "#f97316",
  cyan: "#06b6d4",
};

export function getCharacterColorHex(colorName?: string) {
  return CHARACTER_COLOR_HEX[colorName || "amber"] || CHARACTER_COLOR_HEX.amber;
}

export function getColorConfig(colorName?: string) {
  return BADGE_COLORS.find((color) => color.value === colorName) ?? BADGE_COLORS[0];
}

export function getCharacterVoice(
  voices: VoiceOption[],
  character: StoryCharacter,
) {
  return (
    voices.find(
      (voice) =>
        voice.id === character.voiceId ||
        (voice.modelId === character.voiceId &&
          voice.speakerId === character.speakerId),
    ) ??
    voices.find(
      (voice) =>
        voice.modelId === character.voiceId ||
        voice.id === character.voiceId,
    )
  );
}
