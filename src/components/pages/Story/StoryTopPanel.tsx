import {
  BookOpen,
  Check,
  ChevronDown,
  Plus,
  RotateCcw,
  Save,
  Trash2,
  Users,
} from "lucide-react";
import { useStoryPageContext } from "./StoryContext";
import type { Story, StoryCharacter } from "../../../types/story";

interface StoryTopPanelProps {
  onOpenCleanupModal: () => void;
}

export default function StoryTopPanel({
  onOpenCleanupModal,
}: StoryTopPanelProps) {
  const {
    activeStory,
    fetchStories,
    handleSaveStory,
    loadStory,
    saveSuccess,
    saving,
    setActiveStory,
    setRawText,
    setShowCharacterModal,
    showToast,
    storiesList,
    voices,
  } = useStoryPageContext();

  const handleCreateNewStory = async () => {
    try {
      const defaultCharacter: StoryCharacter = {
        id: `char_${Date.now()}`,
        name: "Người kể chuyện",
        voiceId:
          voices[0]?.modelId || "local:hoaimy-vietnamese-vi-medium-ljkjhi",
        speakerId: voices[0]?.speakerId,
        speed: 1,
        color: "amber",
      };
      const newStory: Partial<Story> = {
        id: `story_${Date.now()}`,
        title: "Truyện Mới Chưa Đặt Tên",
        characters: [
          defaultCharacter,
          {
            id: `char_a_${Date.now()}`,
            name: "Nhân vật A",
            voiceId:
              voices[1]?.modelId ||
              "local:doanhdoanh-vietnamese-vi-congchualong",
            speakerId: voices[1]?.speakerId,
            speed: 1,
            color: "blue",
          },
        ],
        paragraphs: [
          {
            id: "p_1",
            index: 1,
            characterId: defaultCharacter.id,
            text: "Nhập nội dung đoạn đầu tiên ở đây...",
            status: "pending",
          },
        ],
        gapMs: 300,
        outputFormat: "mp3",
      };

      const response = await fetch("/api/stories", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(newStory),
      });
      if (!response.ok) throw new Error("Lỗi tạo truyện mới.");
      const created: Story = await response.json();
      setActiveStory(created);
      setRawText("");
      showToast("Đã tạo truyện mới thành công!", "success");
      await fetchStories(created.id);
    } catch (error: unknown) {
      showToast(
        "Lỗi tạo truyện: " +
          (error instanceof Error ? error.message : String(error)),
        "error",
      );
    }
  };

  const handleDeleteStory = async () => {
    if (!activeStory) return;
    if (
      !window.confirm(
        `Bạn có chắc chắn muốn xóa truyện "${activeStory.title}" không? Thao tác này không thể hoàn tác.`,
      )
    ) {
      return;
    }
    try {
      const response = await fetch(`/api/stories/${activeStory.id}`, {
        method: "DELETE",
      });
      if (!response.ok) throw new Error("Lỗi xóa truyện.");
      showToast("Đã xóa truyện thành công.", "info");
      setActiveStory(null);
      await fetchStories();
    } catch (error: unknown) {
      showToast(
        "Lỗi xóa truyện: " +
          (error instanceof Error ? error.message : String(error)),
        "error",
      );
    }
  };

  return (
    <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-4 sm:p-5 shadow-xl flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4">
      <div className="flex flex-col sm:flex-row items-start sm:items-center gap-3 w-full lg:w-auto">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-amber-500 via-orange-500 to-rose-600 flex items-center justify-center text-white shadow-lg shadow-amber-500/20 shrink-0">
            <BookOpen className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xs uppercase font-extrabold tracking-wider px-2.5 py-0.5 rounded-full bg-amber-500/10 text-amber-400 border border-amber-500/20">
                Kể Truyện Đa Nhân Vật
              </span>
              <span className="text-xs text-slate-400">100% Offline</span>
            </div>
            <h2 className="text-lg font-bold text-white flex items-center gap-2 mt-0.5">
              {activeStory ? (
                <input
                  type="text"
                  value={activeStory.title}
                  onChange={(event) =>
                    setActiveStory({ ...activeStory, title: event.target.value })
                  }
                  className="bg-transparent border-b border-transparent hover:border-slate-700 focus:border-amber-500 focus:outline-none text-white font-bold text-base sm:text-lg transition-colors px-1"
                  title="Bấm để đổi tên truyện"
                />
              ) : (
                "Kể Truyện TTS"
              )}
            </h2>
          </div>
        </div>

        {activeStory && (
          <button
            type="button"
            onClick={() => setShowCharacterModal(true)}
            className="flex items-center gap-2 px-3.5 py-2 rounded-xl bg-gradient-to-r from-amber-500/15 via-orange-500/15 to-rose-500/15 hover:from-amber-500/25 hover:to-rose-500/25 border border-amber-500/30 text-amber-300 font-bold text-xs shadow-md transition-all sm:ml-2"
            title="Mở popup quản lý nhân vật, gán giọng đọc và cấu hình khoảng nghỉ"
          >
            <Users className="w-4 h-4 text-amber-400" />
            <span>Thiết Lập Nhân Vật</span>
            <span className="px-1.5 py-0.5 rounded-full bg-amber-500/20 text-amber-300 text-[10px] font-mono">
              {activeStory.characters.length}
            </span>
          </button>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto justify-start lg:justify-end">
        <div className="relative">
          <select
            value={activeStory?.id || ""}
            onChange={(event) => loadStory(event.target.value)}
            className="bg-slate-950 border border-slate-700 text-xs text-slate-300 rounded-xl px-3 py-2 pr-8 focus:outline-none focus:ring-1 focus:ring-amber-500 appearance-none font-medium cursor-pointer"
            title="Chọn truyện đã lưu"
          >
            {storiesList.map((story) => (
              <option key={story.id} value={story.id}>
                📖 {story.title} ({story.paragraphsCount || 0} đoạn)
              </option>
            ))}
          </select>
          <ChevronDown className="w-3.5 h-3.5 text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
        </div>

        <button
          type="button"
          onClick={handleCreateNewStory}
          className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs text-white font-medium transition-all shadow-sm"
          title="Tạo truyện mới"
        >
          <Plus className="w-3.5 h-3.5 text-amber-400" />
          <span className="hidden sm:inline">Truyện Mới</span>
        </button>

        <button
          type="button"
          onClick={handleSaveStory}
          disabled={saving}
          className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl border text-xs font-semibold transition-all ${
            saveSuccess
              ? "bg-emerald-500 text-slate-950 border-emerald-400"
              : "bg-amber-500 hover:bg-amber-400 text-slate-950 border-amber-400 shadow-md shadow-amber-500/20"
          }`}
          title="Lưu truyện vào hệ thống"
        >
          {saveSuccess ? (
            <>
              <Check className="w-3.5 h-3.5 stroke-[3]" />
              <span>Đã Lưu!</span>
            </>
          ) : (
            <>
              <Save className="w-3.5 h-3.5" />
              <span>{saving ? "Đang lưu..." : "Lưu Truyện"}</span>
            </>
          )}
        </button>

        <button
          type="button"
          onClick={handleDeleteStory}
          className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800/80 hover:bg-rose-950/80 border border-slate-700 hover:border-rose-800 text-xs text-slate-400 hover:text-rose-300 font-medium transition-all"
          title="Xóa truyện này"
        >
          <Trash2 className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Xóa</span>
        </button>

        <button
          type="button"
          onClick={onOpenCleanupModal}
          className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800/80 hover:bg-amber-950/40 border border-slate-700 hover:border-amber-500/40 text-xs text-amber-400 font-medium transition-all"
          title="Dọn dẹp các tệp audio tạm thời của TTS"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>Dọn Dẹp Audio</span>
        </button>
      </div>
    </div>
  );
}
