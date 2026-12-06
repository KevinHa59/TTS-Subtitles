import { useState, useEffect, useRef, type ChangeEvent } from "react";
import {
  Sparkles,
  CheckCircle2,
  AlertCircle,
} from "lucide-react";
import type { Story } from "../../../types/story";
import { VideoExportModal } from "../../VideoExportModal";
import CharacterSettingsModal from "./CharacterSettingsModal";
import StorySrtExportModal from "./StorySrtExportModal";
import StoryAudioControlBar from "./StoryAudioControlBar";
import StoryTopPanel from "./StoryTopPanel";
import StoryParagraphList from "./StoryParagraphList";
import StoryMobilePlayer from "./StoryMobilePlayer";
import { StoryPageContext } from "./StoryContext";
import type { VoiceOption } from "./storyCharacterUtils";

interface StorytellingTabProps {
  voices: VoiceOption[];
  onOpenCleanupModal: () => void;
}

export default function StorytellingView({ voices, onOpenCleanupModal }: StorytellingTabProps) {
  // Stories List & Active Story
  const [storiesList, setStoriesList] = useState<any[]>([]);
  const [activeStory, setActiveStory] = useState<Story | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);

  // Popup Modal: Thiết Lập Nhân Vật & Khoảng Nghỉ
  const [showCharacterModal, setShowCharacterModal] = useState(false);

  // Popup Modal: Xuất Phụ Đề SRT (Requirement: tạo file phụ đề srt dựa vào thông tin mỗi đoạn)
  const [showSrtModal, setShowSrtModal] = useState(false);

  // Raw Content Input Drawer for Quick Import
  const [rawText, setRawText] = useState("");

  // Table Filter & Search States

  // Audio Playback States
  const [isPlayingMaster, setIsPlayingMaster] = useState(false);
  const [masterCurrentTime, setMasterCurrentTime] = useState(0);
  const [masterDuration, setMasterDuration] = useState(0);
  const masterAudioRef = useRef<HTMLAudioElement | null>(null);
  const [cleanStoryAudio, setCleanStoryAudio] = useState(false);

  // 9:16 Mobile Overflow Media Player States
  const [showMobilePlayer, setShowMobilePlayer] = useState<boolean>(false);
  const [customBgImage, setCustomBgImage] = useState<string | null>(null);
  const [showVideoExportModal, setShowVideoExportModal] = useState<boolean>(false);

  // SSE Event Source for live generation updates
  const sseRef = useRef<EventSource | null>(null);

  // Toast / Status Message
  const [toastMessage, setToastMessage] = useState<{ text: string; type: "success" | "error" | "info" } | null>(null);

  const showToast = (text: string, type: "success" | "error" | "info" = "info") => {
    setToastMessage({ text, type });
    setTimeout(() => {
      setToastMessage(null);
    }, 4000);
  };

  // Fetch all stories on mount
  useEffect(() => {
    fetchStories();
  }, []);

  const fetchStories = async (selectStoryId?: string) => {
    try {
      const res = await fetch("/api/stories");
      const data = await res.json();
      setStoriesList(data.stories || []);

      if (data.stories && data.stories.length > 0) {
        const idToLoad = selectStoryId || (activeStory ? activeStory.id : data.stories[0].id);
        loadStory(idToLoad);
      }
    } catch (err: any) {
      console.error("Lỗi tải danh sách truyện:", err);
      showToast("Không thể tải danh sách truyện từ máy chủ.", "error");
    }
  };

  const loadStory = async (storyId: string) => {
    try {
      const res = await fetch(`/api/stories/${storyId}`);
      if (!res.ok) throw new Error("Không thể tải truyện.");
      const story: Story = await res.json();
      setActiveStory(story);
      setRawText(story.rawContent || story.paragraphs.map((p) => p.text).join("\n\n"));
      connectStorySSE(story.id);
    } catch (err: any) {
      console.error("Lỗi nạp truyện:", err);
      showToast("Lỗi nạp truyện: " + err.message, "error");
    }
  };

  // Connect SSE for active story
  const connectStorySSE = (storyId: string) => {
    if (sseRef.current) {
      sseRef.current.close();
    }
    const es = new EventSource(`/api/stories/${storyId}/events`);
    sseRef.current = es;

    es.addEventListener("story_state", (e) => {
      try {
        const updated: Story = JSON.parse(e.data);
        setActiveStory((prev) => (prev && prev.id === updated.id ? updated : prev));
      } catch {}
    });

    es.addEventListener("story_progress", (e) => {
      try {
        const progress = JSON.parse(e.data);
        setActiveStory((prev) => (prev ? { ...prev, progress } : null));
      } catch {}
    });

    es.addEventListener("paragraph_start", (e) => {
      try {
        const data = JSON.parse(e.data);
        setActiveStory((prev) => {
          if (!prev) return null;
          return {
            ...prev,
            paragraphs: prev.paragraphs.map((p) =>
              p.index === data.index ? { ...p, status: "generating" } : p
            ),
          };
        });
      } catch {}
    });

    es.addEventListener("paragraph_completed", (e) => {
      try {
        const data = JSON.parse(e.data);
        setActiveStory((prev) => {
          if (!prev) return null;
          return {
            ...prev,
            paragraphs: prev.paragraphs.map((p) =>
              p.index === data.index
                ? { ...p, status: "completed", duration: data.duration, audioUrl: data.audioUrl }
                : p
            ),
          };
        });
      } catch {}
    });

    es.addEventListener("story_completed", (e) => {
      try {
        const updated: Story = JSON.parse(e.data);
        setActiveStory(updated);
        showToast("Tạo audio truyện thành công! Đã ghép nối master audio.", "success");
      } catch {}
    });

    es.addEventListener("story_failed", (e) => {
      try {
        const data = JSON.parse(e.data);
        setActiveStory((prev) => (prev ? { ...prev, status: "failed", error: data.error } : null));
        showToast("Lỗi tạo audio: " + data.error, "error");
      } catch {}
    });
  };

  useEffect(() => {
    return () => {
      if (sseRef.current) sseRef.current.close();
      if (masterAudioRef.current) {
        masterAudioRef.current.pause();
        masterAudioRef.current = null;
      }
    };
  }, []);

  // Save story to backend
  const handleSaveStory = async () => {
    if (!activeStory) return;
    setSaving(true);
    try {
      const res = await fetch(`/api/stories/${activeStory.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(activeStory),
      });
      if (!res.ok) throw new Error("Lỗi khi lưu truyện.");
      const updated = await res.json();
      setActiveStory(updated);
      setSaveSuccess(true);
      setTimeout(() => setSaveSuccess(false), 2500);
      showToast("Đã lưu truyện thành công!", "success");
      setStoriesList((prev) =>
        prev.map((s) => (s.id === updated.id ? { ...s, title: updated.title, paragraphsCount: updated.paragraphs.length } : s))
      );
    } catch (err: any) {
      showToast("Lỗi lưu truyện: " + err.message, "error");
    } finally {
      setSaving(false);
    }
  };

  const seekMasterAudio = (timeSec: number) => {
    const maxDur = masterDuration || activeStory?.masterAudio?.duration || 99999;
    const clamped = Math.max(0, Math.min(maxDur, timeSec));
    setMasterCurrentTime(clamped);
    if (masterAudioRef.current) {
      masterAudioRef.current.currentTime = clamped;
    }
  };

  // Master Audio playback handlers
  const handleToggleMasterPlay = () => {
    if (!masterAudioRef.current) return;
    if (isPlayingMaster) {
      masterAudioRef.current.pause();
      setIsPlayingMaster(false);
    } else {
      masterAudioRef.current.play();
      setIsPlayingMaster(true);
      // Khi play master, tự động mở overflow panel mobile 9x16
      setShowMobilePlayer(true);
    }
  };

  const handleMasterSeek = (e: ChangeEvent<HTMLInputElement>) => {
    const time = parseFloat(e.target.value);
    seekMasterAudio(time);
  };

  const formatTime = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = Math.floor(secs % 60);
    return `${m}:${s < 10 ? "0" : ""}${s}`;
  };

  return (
    <StoryPageContext.Provider
      value={{
        activeStory,
        setActiveStory,
        storiesList,
        fetchStories,
        loadStory,
        saving,
        saveSuccess,
        showToast,
        rawText,
        setRawText,
        showCharacterModal,
        setShowCharacterModal,
        showSrtModal,
        setShowSrtModal,
        masterAudioRef,
        setMasterCurrentTime,
        setMasterDuration,
        setIsPlayingMaster,
        cleanStoryAudio,
        setCleanStoryAudio,
        voices,
        handleSaveStory,
        showMobilePlayer,
        setShowMobilePlayer,
        setShowVideoExportModal,
        isPlayingMaster,
        masterCurrentTime,
        masterDuration,
        customBgImage,
        setCustomBgImage,
        handleToggleMasterPlay,
        handleMasterSeek,
        formatTime,
      }}
    >
      <div className="space-y-6 pb-40">
      {/* Toast Notification */}
      {toastMessage && (
        <div
          className={`fixed top-4 right-4 z-50 flex items-center gap-2 px-4 py-3 rounded-xl shadow-2xl text-xs font-semibold backdrop-blur-md transition-all border ${
            toastMessage.type === "success"
              ? "bg-emerald-950/90 text-emerald-300 border-emerald-500/40"
              : toastMessage.type === "error"
              ? "bg-rose-950/90 text-rose-300 border-rose-500/40"
              : "bg-slate-900/90 text-amber-300 border-amber-500/40"
          }`}
        >
          {toastMessage.type === "success" ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-400" />
          ) : toastMessage.type === "error" ? (
            <AlertCircle className="w-4 h-4 text-rose-400" />
          ) : (
            <Sparkles className="w-4 h-4 text-amber-400" />
          )}
          <span>{toastMessage.text}</span>
        </div>
      )}

      <StoryTopPanel onOpenCleanupModal={onOpenCleanupModal} />

      <StoryParagraphList />
      <CharacterSettingsModal />

      <StoryAudioControlBar />
      <StorySrtExportModal />

      {/* ========================================================= */}
      {/* POPUP / MODAL: XUẤT VIDEO MP4 9:16 (720p, 1080p, 2K, 4K)  */}
      {/* ========================================================= */}
      {activeStory && (
        <VideoExportModal
          isOpen={showVideoExportModal}
          onClose={() => setShowVideoExportModal(false)}
          story={activeStory}
          customBgImage={customBgImage}
          masterDuration={masterDuration || activeStory.masterAudio?.duration || 0}
        />
      )}

      <StoryMobilePlayer />

      </div>
    </StoryPageContext.Provider>
  );
}
