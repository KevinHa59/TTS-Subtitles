import {
  BookOpen,
  Code,
  Settings,
  Sliders,
  Trash2,
  UploadCloud,
} from "lucide-react";

export default function MoreMenu({
  activeTab,
  handleNavigateTab,
  setMoreMenuOpen,
  setShowApiModal,
  setShowAudioCleanupModal,
  setShowSetupModal,
  setShowThemeModal,
  theme,
  themes,
}) {
  return (
    <div
      role="menu"
      className="absolute right-4 top-full z-50 mt-2 max-h-[calc(100dvh-5rem)] w-72 overflow-y-auto rounded-xl border border-slate-700 bg-slate-900/98 p-2 shadow-2xl shadow-black/40 backdrop-blur-xl"
    >
      <div className="px-3 pb-1 pt-1 text-[10px] font-bold uppercase tracking-wider text-slate-500">
        Công cụ
      </div>
      <button
        type="button"
        role="menuitem"
        onClick={() => {
          handleNavigateTab("story");
          setMoreMenuOpen(false);
        }}
        className={`mt-1 flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm font-medium transition-colors ${
          activeTab === "story"
            ? "bg-amber-500 text-slate-950"
            : "text-slate-200 hover:bg-slate-800 hover:text-white"
        }`}
      >
        <BookOpen className="h-4 w-4" />
        <span>
          Kể Truyện
          <span
            className={`mt-0.5 block text-xs ${activeTab === "story" ? "text-slate-800" : "text-slate-500"}`}
          >
            Kể chuyện đa nhân vật
          </span>
        </span>
      </button>
      <button
        type="button"
        role="menuitem"
        onClick={() => {
          handleNavigateTab("file-transfer");
          setMoreMenuOpen(false);
        }}
        className={`mt-1 flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm font-medium transition-colors ${
          activeTab === "file-transfer"
            ? "bg-cyan-400 text-slate-950"
            : "text-slate-200 hover:bg-slate-800 hover:text-white"
        }`}
      >
        <UploadCloud className="h-4 w-4" />
        <span>
          Transfer File
          <span
            className={`mt-0.5 block text-xs ${activeTab === "file-transfer" ? "text-slate-800" : "text-slate-500"}`}
          >
            Gửi và nhận file qua mạng LAN
          </span>
        </span>
      </button>
      <div className="my-2 border-t border-slate-800" />
      <div className="px-3 pb-1 text-[10px] font-bold uppercase tracking-wider text-slate-500">
        Tiện ích
      </div>
      <button
        type="button"
        role="menuitem"
        onClick={() => {
          setShowThemeModal(true);
          setMoreMenuOpen(false);
        }}
        className="flex w-full items-center gap-3 rounded-none px-3 py-2.5 text-left text-sm font-medium text-amber-300 transition-colors hover:bg-slate-800 hover:text-amber-200"
      >
        <Sliders className="h-4 w-4 text-amber-400" />
        <span>
          Cài Đặt Theme
          <span className="mt-0.5 block text-xs text-slate-400">
            {themes.find((t) => t.id === theme)?.name || "Đổi theme"}
          </span>
        </span>
      </button>
      <button
        type="button"
        role="menuitem"
        onClick={() => {
          setShowAudioCleanupModal(true);
          setMoreMenuOpen(false);
        }}
        className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm font-medium text-rose-300 transition-colors hover:bg-rose-950/60 hover:text-rose-200"
      >
        <Trash2 className="h-4 w-4" />
        <span>Dọn Dẹp Audio</span>
      </button>
      <button
        type="button"
        role="menuitem"
        onClick={() => {
          setShowSetupModal(true);
          setMoreMenuOpen(false);
        }}
        className="mt-1 flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm font-medium text-slate-200 transition-colors hover:bg-slate-800 hover:text-white"
      >
        <Settings className="h-4 w-4" />
        <span>Setup</span>
      </button>
      <button
        type="button"
        role="menuitem"
        onClick={() => {
          setShowApiModal(true);
          setMoreMenuOpen(false);
        }}
        className="mt-1 flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm font-medium text-slate-200 transition-colors hover:bg-slate-800 hover:text-white"
      >
        <Code className="h-4 w-4" />
        <span>Mã Nguồn</span>
      </button>
    </div>
  );
}
