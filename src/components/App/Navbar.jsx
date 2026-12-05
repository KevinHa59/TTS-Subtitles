import { BellRing, LayoutGrid, Volume2, X } from "lucide-react";
import { useEffect, useState } from "react";
import { playAiStudioCompletionChime } from "../../utils/textNormalizer";
import NavbarPageGrid from "./NavbarPageGrid";
import NavbarUtilities from "./NavbarUtilities";
import { NAV_PAGES } from "./navbarPages";

/**
 * Navbar dạng nút nổi (floating) góc trên bên phải, không chiếm diện tích layout.
 * Popup gồm: tiêu đề trang hiện tại → grid trang/công cụ → F5 worker → tiện ích.
 */
const initialF5WorkerState = {
  status: "off",
  message: "F5 TTS worker đang tắt.",
};

export default function Navbar({
  activeTab,
  handleNavigateTab,
  navMenuOpen,
  navRef,
  setNavMenuOpen,
  setShowApiModal,
  setShowAudioCleanupModal,
  setShowSetupModal,
  setShowThemeModal,
  setSoundNotificationEnabled,
  setSoundOnlyWhenUnfocused,
  soundNotificationEnabled,
  soundOnlyWhenUnfocused,
  theme,
  themes,
}) {
  const activePage = NAV_PAGES.find((page) => page.id === activeTab);
  const closeMenu = () => setNavMenuOpen(false);
  const [f5WorkerState, setF5WorkerState] = useState(initialF5WorkerState);
  const [f5WorkerError, setF5WorkerError] = useState("");
  const [f5WorkerBusy, setF5WorkerBusy] = useState(false);

  useEffect(() => {
    let active = true;
    fetch("/api/f5-tts/state")
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok || !data.success) {
          throw new Error(data.error || "Không thể đọc trạng thái F5 TTS.");
        }
        if (active) setF5WorkerState(data.state.worker);
      })
      .catch((error) => {
        if (active) setF5WorkerError(error.message);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!["starting", "stopping"].includes(f5WorkerState.status)) return undefined;
    let active = true;
    const timer = setInterval(() => {
      fetch("/api/f5-tts/state")
        .then(async (response) => {
          const data = await response.json();
          if (!response.ok || !data.success) {
            throw new Error(data.error || "Không thể đọc trạng thái F5 TTS.");
          }
          if (active) {
            setF5WorkerState(data.state.worker);
            setF5WorkerError("");
          }
        })
        .catch((error) => {
          if (active) setF5WorkerError(error.message);
        });
    }, 1500);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [f5WorkerState.status]);

  const toggleF5Worker = async () => {
    if (f5WorkerBusy) return;
    setF5WorkerBusy(true);
    setF5WorkerError("");
    const enabled = ["off", "error"].includes(f5WorkerState.status);
    try {
      const response = await fetch("/api/f5-tts/worker", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled }),
      });
      const data = await response.json();
      if (!response.ok || !data.success) {
        throw new Error(data.error || "Không thể thay đổi trạng thái F5 TTS.");
      }
      setF5WorkerState(data.state.worker);
    } catch (error) {
      setF5WorkerError(error.message);
    } finally {
      setF5WorkerBusy(false);
    }
  };

  const f5WorkerEnabled = ["starting", "running"].includes(f5WorkerState.status);
  const f5WorkerLabel = {
    off: "Đang tắt",
    starting: "Đang nạp model",
    running:
      f5WorkerState.device === "xpu"
        ? "Intel Arc · XPU"
        : f5WorkerState.device === "cuda"
          ? "NVIDIA CUDA"
          : f5WorkerState.device === "cpu"
            ? "CPU"
            : "Đang bật",
    stopping: "Đang dừng",
    error: "Có lỗi",
  }[f5WorkerState.status] || "Đang tắt";
  const run = (action) => () => {
    action();
    closeMenu();
  };

  return (
    <div
      ref={navRef}
      className="fixed right-2 top-[max(0.5rem,env(safe-area-inset-top))] z-[60] select-none"
    >
      <button
        type="button"
        onClick={() => setNavMenuOpen((open) => !open)}
        aria-label={navMenuOpen ? "Đóng menu" : "Mở menu trang và công cụ"}
        aria-haspopup="dialog"
        aria-expanded={navMenuOpen}
        title="Menu"
        className={`flex h-9 w-9 items-center justify-center rounded-full border shadow-lg backdrop-blur transition-all cursor-pointer ${
          navMenuOpen
            ? "border-amber-500/60 bg-slate-900 text-amber-400"
            : "border-slate-700 bg-slate-900/70 text-slate-300 opacity-60 hover:border-amber-500/50 hover:text-amber-400 hover:opacity-100"
        }`}
      >
        {navMenuOpen ? (
          <X className="h-4 w-4" />
        ) : (
          <LayoutGrid className="h-4 w-4" />
        )}
      </button>

      {navMenuOpen && (
        <div
          role="dialog"
          aria-label="Menu trang và công cụ"
          className="absolute right-0 top-full mt-2 max-h-[calc(100vh-4rem)] w-[min(94vw,380px)] overflow-y-auto rounded-xl border border-slate-700 bg-slate-900/95 shadow-2xl backdrop-blur"
        >
          {/* 1. Page title */}
          <div className="flex items-center gap-2.5 border-b border-slate-800 px-3 py-2.5 pr-12">
            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-gradient-to-br from-amber-500 via-orange-500 to-rose-600 text-[10px] font-black tracking-tighter text-slate-950">
              TTS
            </div>
            <div className="min-w-0">
              <div className="text-[10px] font-medium uppercase tracking-wider text-slate-500">
                Piper TTS Studio
              </div>
              <h2 className="truncate text-sm font-bold text-white">
                {activePage?.title ?? "Piper TTS Studio"}
              </h2>
            </div>
          </div>

          {/* 2. Pages & tools grid */}
          <NavbarPageGrid
            activeTab={activeTab}
            onSelect={(id) => {
              handleNavigateTab(id);
              closeMenu();
            }}
          />

          {/* Persistent F5 model worker toggle */}
          <div className="border-y border-slate-800 px-3 py-2.5">
            <button
              type="button"
              role="switch"
              aria-checked={f5WorkerEnabled}
              aria-label="Bật hoặc tắt F5 TTS worker"
              aria-busy={f5WorkerBusy || ["starting", "stopping"].includes(f5WorkerState.status)}
              title={f5WorkerState.message}
              onClick={toggleF5Worker}
              disabled={f5WorkerBusy || f5WorkerState.status === "stopping"}
              className="flex w-full items-center gap-3 rounded-lg px-1 py-1 text-left transition-colors hover:bg-slate-800/70 disabled:cursor-wait"
            >
              <span
                className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                  f5WorkerEnabled ? "bg-emerald-500/15 text-emerald-400" : "bg-slate-800 text-slate-400"
                }`}
              >
                <span className={`h-2.5 w-2.5 rounded-full ${f5WorkerEnabled ? "bg-emerald-400" : "bg-slate-500"}`} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-2 text-xs font-semibold text-slate-200">
                  F5 TTS
                  <span className={`text-[10px] font-medium ${f5WorkerState.status === "error" ? "text-rose-400" : f5WorkerEnabled ? "text-emerald-400" : "text-slate-500"}`}>
                    {f5WorkerLabel}
                  </span>
                </span>
                <span className="mt-0.5 block text-[10px] leading-4 text-slate-500">
                  Giữ model trong bộ nhớ để dùng Clean nhanh hơn
                </span>
              </span>
              <span
                aria-hidden="true"
                className={`relative h-5 w-9 shrink-0 rounded-full transition-colors ${
                  f5WorkerEnabled ? "bg-emerald-500" : "bg-slate-700"
                }`}
              >
                <span
                  className={`absolute top-0.5 h-4 w-4 rounded-full bg-white transition-transform ${
                    f5WorkerEnabled ? "translate-x-4" : "translate-x-0.5"
                  }`}
                />
              </span>
            </button>
            {(f5WorkerError || f5WorkerState.error) && (
              <p role="alert" className="mt-1 px-1 text-[10px] leading-4 text-rose-400">
                {f5WorkerError || f5WorkerState.error}
              </p>
            )}
            <button
              type="button"
              role="switch"
              aria-checked={soundNotificationEnabled}
              aria-label="Bật hoặc tắt âm báo hoàn thành"
              onClick={() =>
                setSoundNotificationEnabled(!soundNotificationEnabled)
              }
              className="mt-2 flex w-full items-center gap-3 rounded-lg border-t border-slate-800 px-1 py-2 text-left transition-colors hover:bg-slate-800/70"
            >
              <span
                className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                  soundNotificationEnabled
                    ? "bg-emerald-500/15 text-emerald-400"
                    : "bg-slate-800 text-slate-400"
                }`}
              >
                <BellRing className="h-4 w-4" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-2 text-xs font-semibold text-slate-200">
                  Âm báo hoàn thành
                  <span
                    className={`text-[10px] font-medium ${
                      soundNotificationEnabled
                        ? "text-emerald-400"
                        : "text-slate-500"
                    }`}
                  >
                    {soundNotificationEnabled ? "Đang bật" : "Đang tắt"}
                  </span>
                </span>
                <span className="mt-0.5 block text-[10px] leading-4 text-slate-500">
                  Phát chuông khi tác vụ hoàn tất
                </span>
              </span>
              <span
                aria-hidden="true"
                className={`relative h-5 w-9 shrink-0 rounded-full transition-colors ${
                  soundNotificationEnabled ? "bg-emerald-500" : "bg-slate-700"
                }`}
              >
                <span
                  className={`absolute top-0.5 h-4 w-4 rounded-full bg-white transition-transform ${
                    soundNotificationEnabled ? "translate-x-4" : "translate-x-0.5"
                  }`}
                />
              </span>
            </button>
            {soundNotificationEnabled && (
              <button
                type="button"
                role="switch"
                aria-checked={soundOnlyWhenUnfocused}
                aria-label="Chỉ phát âm báo khi ứng dụng không được focus"
                onClick={() =>
                  setSoundOnlyWhenUnfocused(!soundOnlyWhenUnfocused)
                }
                className="flex w-full items-center gap-3 rounded-lg px-1 py-1 text-left transition-colors hover:bg-slate-800/70"
              >
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-800 text-slate-400">
                  <BellRing className="h-4 w-4" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2 text-xs font-semibold text-slate-200">
                    Chỉ khi không focus
                    <span
                      className={`text-[10px] font-medium ${
                        soundOnlyWhenUnfocused
                          ? "text-emerald-400"
                          : "text-slate-500"
                      }`}
                    >
                      {soundOnlyWhenUnfocused ? "Đang bật" : "Đang tắt"}
                    </span>
                  </span>
                  <span className="mt-0.5 block text-[10px] leading-4 text-slate-500">
                    Chỉ phát khi bạn đang ở tab khác
                  </span>
                </span>
                <span
                  aria-hidden="true"
                  className={`relative h-5 w-9 shrink-0 rounded-full transition-colors ${
                    soundOnlyWhenUnfocused
                      ? "bg-emerald-500"
                      : "bg-slate-700"
                  }`}
                >
                  <span
                    className={`absolute top-0.5 h-4 w-4 rounded-full bg-white transition-transform ${
                      soundOnlyWhenUnfocused
                        ? "translate-x-4"
                        : "translate-x-0.5"
                    }`}
                  />
                </span>
              </button>
            )}
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => playAiStudioCompletionChime()}
                className="inline-flex items-center gap-1 rounded px-2 py-1 text-[10px] font-semibold text-emerald-400 transition-colors hover:bg-emerald-500/10 hover:text-emerald-300"
                title="Nghe thử âm báo hoàn thành"
              >
                <Volume2 className="h-3 w-3" />
                Nghe thử âm báo
              </button>
            </div>
          </div>

          {/* 3. Utilities */}
          <NavbarUtilities
            onOpenApi={run(() => setShowApiModal(true))}
            onOpenAudioCleanup={run(() => setShowAudioCleanupModal(true))}
            onOpenSetup={run(() => setShowSetupModal(true))}
            onOpenTheme={run(() => setShowThemeModal(true))}
            theme={theme}
            themes={themes}
          />
        </div>
      )}
    </div>
  );
}
