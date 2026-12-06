import {
  createContext,
  useContext,
  type ChangeEvent,
  type Dispatch,
  type RefObject,
  type SetStateAction,
} from "react";
import type {
  Story,
} from "../../../types/story";
import type { VoiceOption } from "./storyCharacterUtils";

export interface StoryPageContextValue {
  activeStory: Story | null;
  setActiveStory: Dispatch<SetStateAction<Story | null>>;
  storiesList: Array<{
    id: string;
    title: string;
    paragraphsCount?: number;
  }>;
  fetchStories: (selectStoryId?: string) => Promise<void>;
  loadStory: (storyId: string) => Promise<void>;
  saving: boolean;
  saveSuccess: boolean;
  showToast: (text: string, type?: "success" | "error" | "info") => void;
  rawText: string;
  setRawText: Dispatch<SetStateAction<string>>;
  showCharacterModal: boolean;
  setShowCharacterModal: Dispatch<SetStateAction<boolean>>;
  showSrtModal: boolean;
  setShowSrtModal: Dispatch<SetStateAction<boolean>>;
  masterAudioRef: RefObject<HTMLAudioElement | null>;
  setMasterCurrentTime: Dispatch<SetStateAction<number>>;
  setMasterDuration: Dispatch<SetStateAction<number>>;
  setIsPlayingMaster: Dispatch<SetStateAction<boolean>>;
  cleanStoryAudio: boolean;
  setCleanStoryAudio: Dispatch<SetStateAction<boolean>>;
  voices: VoiceOption[];
  handleSaveStory: () => Promise<void>;
  showMobilePlayer: boolean;
  setShowMobilePlayer: Dispatch<SetStateAction<boolean>>;
  setShowVideoExportModal: Dispatch<SetStateAction<boolean>>;
  isPlayingMaster: boolean;
  masterCurrentTime: number;
  masterDuration: number;
  customBgImage: string | null;
  setCustomBgImage: Dispatch<SetStateAction<string | null>>;
  handleToggleMasterPlay: () => void;
  handleMasterSeek: (event: ChangeEvent<HTMLInputElement>) => void;
  formatTime: (seconds: number) => string;
}

export const StoryPageContext = createContext<StoryPageContextValue | null>(
  null,
);

export function useOptionalStoryPageContext() {
  return useContext(StoryPageContext);
}

export function useStoryPageContext() {
  const context = useOptionalStoryPageContext();
  if (!context) {
    throw new Error(
      "useStoryPageContext must be used within StoryPageContext.Provider",
    );
  }
  return context;
}
