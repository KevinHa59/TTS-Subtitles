import { useState } from "react";
import {
  BookOpen,
  Check,
  CheckCircle2,
  Copy,
  Download,
  FileText,
  Film,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  Smartphone,
  Zap,
} from "lucide-react";
import { useStoryPageContext } from "./StoryContext";
import { copyAudioToClipboard } from "../../../utils/clipboardAudio";

export default function StoryAudioControlBar() {
  const {
    activeStory,
    cleanStoryAudio,
    formatTime,
    handleSaveStory,
    handleMasterSeek,
    handleToggleMasterPlay,
    isPlayingMaster,
    masterAudioRef,
    masterCurrentTime,
    masterDuration,
    setActiveStory,
    setCleanStoryAudio,
    setIsPlayingMaster,
    setMasterCurrentTime,
    setMasterDuration,
    setShowMobilePlayer,
    setShowSrtModal,
    setShowVideoExportModal,
    showToast,
  } = useStoryPageContext();
  const [copiedMasterAudio, setCopiedMasterAudio] = useState(false);
  const [isRemerging, setIsRemerging] = useState(false);

  const handleCopyMasterAudio = async () => {
    if (!activeStory?.id) return;
    const url = `/api/stories/${activeStory.id}/master-audio?format=mp3`;
    const result = await copyAudioToClipboard(url);
    if (result.success) {
      setCopiedMasterAudio(true);
      setTimeout(() => setCopiedMasterAudio(false), 2500);
      showToast("Đã sao chép Master Audio vào clipboard!", "success");
    } else {
      showToast(result.message, "error");
    }
  };

  const handleGenerateAudio = async () => {
    if (!activeStory) return;
    if (activeStory.paragraphs.length === 0) {
      showToast("Vui lòng thêm ít nhất 1 đoạn văn trước khi tạo audio.", "error");
      return;
    }

    await handleSaveStory();
    try {
      const response = await fetch(
        `/api/stories/${activeStory.id}/generate`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ clean: cleanStoryAudio }),
        },
      );
      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        throw new Error(errorData.error || "Không thể bắt đầu tạo audio.");
      }
      showToast(
        cleanStoryAudio
          ? "Đã bắt đầu tạo audio truyện với F5-TTS Clean! Đang xử lý từng đoạn..."
          : "Đã bắt đầu tạo audio truyện! Đang xử lý từng đoạn...",
        "info",
      );
      setActiveStory((story) =>
        story
          ? {
              ...story,
              status: "running",
              progress: {
                total: story.paragraphs.length,
                completed: 0,
                percent: 0,
                currentParagraphIndex: 1,
              },
            }
          : null,
      );
    } catch (error: unknown) {
      showToast(
        "Lỗi khởi chạy tạo audio: " +
          (error instanceof Error ? error.message : String(error)),
        "error",
      );
    }
  };

  const handleRemergeMaster = async () => {
    if (!activeStory) return;
    if (activeStory.paragraphs.length === 0) {
      showToast("Truyện chưa có đoạn văn nào.", "error");
      return;
    }

    setIsRemerging(true);
    try {
      await handleSaveStory();
      const response = await fetch(
        `/api/stories/${activeStory.id}/remerge`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            paragraphs: activeStory.paragraphs,
            gapMs: activeStory.gapMs,
          }),
        },
      );
      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        throw new Error(errorData.error || "Không thể ghép lại master audio.");
      }

      const data = await response.json();
      if (data.story) {
        setActiveStory(data.story);
      } else if (data.masterAudio) {
        setActiveStory((story) =>
          story
            ? {
                ...story,
                masterAudio: data.masterAudio,
                status: "completed",
              }
            : null,
        );
      }
      if (masterAudioRef.current) masterAudioRef.current.load();
      showToast(
        `⚡ Đã ghép lại Master Audio thành công (${data.masterAudio?.duration || 0}s) với thời gian đợi và tốc độ mới mà KHÔNG cần TTS lại!`,
        "success",
      );
    } catch (error: unknown) {
      showToast(
        "Lỗi ghép lại Master: " +
          (error instanceof Error ? error.message : String(error)),
        "error",
      );
    } finally {
      setIsRemerging(false);
    }
  };

  return (
    <>
      {/* ========================================================= */}
      {/* 4. STICKY BOTTOM BAR: TẠO AUDIO TRUYỆN & PROGRESS BAR     */}
      {/* (Requirement 4: Sticky cố định ở đáy trang kèm Progress Bar) */}
      {/* ========================================================= */}
      {activeStory && (
        <div
          role="region"
          aria-label="Thanh điều khiển tiến độ và tạo audio truyện"
          className="fixed bottom-0 left-0 right-0 z-40 bg-slate-950/95 backdrop-blur-xl border-t border-slate-800 shadow-[0_-12px_40px_rgba(0,0,0,0.85)]"
        >
          <div className="max-w-[1680px] mx-auto px-3 sm:px-6 py-3">
            <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3 sm:gap-4">
              {/* VÙNG TRÁI: Thông tin truyện & nhân vật */}
              <div className="flex items-center justify-between lg:justify-start gap-3 shrink-0">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-amber-500/15 text-amber-400 border border-amber-500/25 flex items-center justify-center shrink-0">
                    <BookOpen className="w-4 h-4" />
                  </div>
                  <div className="leading-tight">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold text-white truncate max-w-[160px] sm:max-w-[220px]">
                        {activeStory.title}
                      </span>
                      <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 border border-slate-700">
                        {activeStory.paragraphs.length} đoạn
                      </span>
                    </div>
                    <div className="flex items-center gap-2 text-[11px] text-slate-400 mt-0.5">
                      <span>{activeStory.characters.length} nhân vật</span>
                      <span>·</span>
                      <span>Khoảng nghỉ: {activeStory.gapMs ?? 300}ms</span>
                    </div>
                  </div>
                </div>
              </div>

              {/* VÙNG GIỮA: PROGRESS BAR THỜI GIAN THỰC NHƯ TAB PHỤ ĐỀ */}
              <div className="flex-1 max-w-2xl px-1 sm:px-4">
                {activeStory.status === "running" && activeStory.progress ? (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs font-semibold">
                      <span className="text-amber-400 flex items-center gap-1.5 animate-pulse">
                        <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                        <span>
                          Đang tạo đoạn #{activeStory.progress.currentParagraphIndex || 1} /{" "}
                          {activeStory.progress.total}...
                        </span>
                      </span>
                      <span className="font-mono text-white text-xs">
                        {activeStory.progress.percent}%
                      </span>
                    </div>
                    <div className="w-full h-2.5 bg-slate-800 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-gradient-to-r from-amber-500 via-orange-500 to-rose-500 transition-all duration-300"
                        style={{ width: `${activeStory.progress.percent}%` }}
                      />
                    </div>
                  </div>
                ) : activeStory.masterAudio ? (
                  /* Master Player Mini Timeline Seeker when ready */
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-emerald-400 font-semibold flex items-center gap-1">
                        <CheckCircle2 className="w-3 h-3" />
                        <span>Master Audio sẵn sàng ({formatTime(activeStory.masterAudio.duration)})</span>
                      </span>
                      <span className="font-mono text-slate-400">
                        {formatTime(masterCurrentTime)} / {formatTime(activeStory.masterAudio.duration)}
                      </span>
                    </div>
                    <input
                      type="range"
                      min="0"
                      max={masterDuration || activeStory.masterAudio.duration || 100}
                      step="0.1"
                      value={masterCurrentTime}
                      onChange={handleMasterSeek}
                      className="w-full accent-amber-500 cursor-pointer h-1.5 bg-slate-800 rounded-lg"
                    />
                  </div>
                ) : (
                  /* Idle status */
                  <div className="flex items-center justify-center text-xs text-slate-400">
                    <span>
                      Nhấn nút <strong className="text-amber-300 font-semibold">“Tạo Audio Truyện”</strong> để bắt đầu ghép toàn bộ các đoạn.
                    </span>
                  </div>
                )}
              </div>

              {/* VÙNG PHẢI: PLAY MASTER, DOWNLOAD & NÚT TẠO CHÍNH */}
              <div className="flex items-center justify-end gap-2 shrink-0">
                {activeStory.masterAudio && (
                  <>
                    {/* Play/Pause Master Audio */}
                    <button
                      type="button"
                      onClick={handleToggleMasterPlay}
                      className="px-3 py-2 bg-slate-800 hover:bg-slate-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all shadow-sm border border-slate-700"
                      title={isPlayingMaster ? "Tạm dừng master audio" : "Phát master audio hoàn chỉnh"}
                    >
                      {isPlayingMaster ? (
                        <>
                          <Pause className="w-3.5 h-3.5 fill-current text-amber-400" />
                          <span>Dừng</span>
                        </>
                      ) : (
                        <>
                          <Play className="w-3.5 h-3.5 fill-current text-emerald-400" />
                          <span>Nghe Master</span>
                        </>
                      )}
                    </button>

                    {/* Nút Mở Trình Phát 9:16 Mobile Overflow */}
                    <button
                      type="button"
                      onClick={() => setShowMobilePlayer(true)}
                      className="px-3 py-2 bg-gradient-to-r from-amber-500/20 via-orange-500/20 to-rose-500/20 hover:from-amber-500/30 hover:to-rose-500/30 text-amber-300 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all shadow-sm border border-amber-500/40"
                      title="Mở Trình Phát Di Động 9:16 (Mobile Overflow Player)"
                    >
                      <Smartphone className="w-3.5 h-3.5 text-amber-400" />
                      <span className="hidden sm:inline">Trình Phát 9:16</span>
                    </button>

                    {/* Download Master */}
                    <a
                      href={`/api/stories/${activeStory.id}/master-audio?format=mp3&download=1`}
                      download={`story-${activeStory.id}.mp3`}
                      className="p-2 bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white rounded-xl text-xs font-medium transition-all border border-slate-700"
                      title="Tải tệp Master MP3"
                    >
                      <Download className="w-3.5 h-3.5 text-amber-400" />
                    </a>

                    {/* Copy Master Audio */}
                    <button
                      type="button"
                      onClick={handleCopyMasterAudio}
                      className="p-2 bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-amber-400 rounded-xl text-xs font-medium transition-all border border-slate-700 cursor-pointer"
                      title="Sao chép Master Audio vào clipboard"
                    >
                      {copiedMasterAudio ? (
                        <Check className="w-3.5 h-3.5 text-emerald-400 stroke-[3]" />
                      ) : (
                        <Copy className="w-3.5 h-3.5 text-amber-400" />
                      )}
                    </button>

                    {/* Nút Tạo Phụ Đề SRT khi hoàn thành tạo audio */}
                    <button
                      type="button"
                      onClick={() => setShowSrtModal(true)}
                      className="px-3.5 py-2 bg-gradient-to-r from-amber-500/20 via-orange-500/20 to-rose-500/20 hover:from-amber-500/30 hover:to-rose-500/30 text-amber-300 hover:text-white rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all shadow-sm border border-amber-500/40"
                      title="Tạo và xuất file phụ đề .SRT chuẩn thời gian"
                    >
                      <FileText className="w-3.5 h-3.5 text-amber-400" />
                      <span>Tạo Phụ Đề SRT</span>
                    </button>

                    {/* Nút Xuất Video MP4 (9:16) */}
                    <button
                      type="button"
                      onClick={() => setShowVideoExportModal(true)}
                      className="px-3.5 py-2 bg-gradient-to-r from-purple-500/20 via-pink-500/20 to-orange-500/20 hover:from-purple-500/30 hover:to-orange-500/30 text-pink-300 hover:text-white rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all shadow-sm border border-pink-500/40 cursor-pointer"
                      title="Xuất Media Player 9:16 thành video MP4 (720p, 1080p, 2K, 4K)"
                    >
                      <Film className="w-3.5 h-3.5 text-pink-400" />
                      <span>Xuất Video 9:16</span>
                    </button>
                  </>
                )}

                {/* NÚT GHÉP LẠI MASTER SIÊU TỐC (RE-MERGE 1S KHÔNG CẦN TTS LẠI TOÀN BỘ) */}
                {activeStory.paragraphs.some((p) => p.audioUrl || p.duration) && (
                  <button
                    type="button"
                    disabled={
                      activeStory.status === "running" ||
                      isRemerging ||
                      activeStory.paragraphs.length === 0
                    }
                    onClick={handleRemergeMaster}
                    className="px-4 sm:px-5 py-2.5 bg-gradient-to-r from-emerald-500 via-teal-500 to-cyan-500 hover:from-emerald-400 hover:to-cyan-400 active:scale-95 text-slate-950 font-black rounded-xl text-xs sm:text-sm flex items-center gap-1.5 shadow-xl shadow-emerald-500/25 disabled:opacity-40 disabled:cursor-not-allowed transition-all cursor-pointer"
                    title="Ghép lại Master audio ngay lập tức (1s) với thời gian đợi trước và tốc độ câu mới mà KHÔNG cần TTS lại toàn bộ truyện"
                  >
                    {isRemerging ? (
                      <>
                        <RefreshCw className="w-4 h-4 animate-spin text-slate-950" />
                        <span>Đang Ghép...</span>
                      </>
                    ) : (
                      <>
                        <Zap className="w-4 h-4 fill-current text-slate-950" />
                        <span>Ghép Lại Master (1s)</span>
                      </>
                    )}
                  </button>
                )}

                {/* NÚT TẠO TOÀN BỘ AUDIO TRUYỆN (Requirement 4) */}
                <label
                  className="flex items-center gap-2 px-3 py-2 rounded-xl border border-slate-700 bg-slate-900 text-xs font-semibold text-slate-200 cursor-pointer select-none"
                  title="Dùng F5-TTS để làm sạch audio sau khi tạo"
                >
                  <input
                    type="checkbox"
                    checked={cleanStoryAudio}
                    onChange={(event) =>
                      setCleanStoryAudio(event.target.checked)
                    }
                    className="h-4 w-4 accent-amber-500"
                  />
                  <span>Clean</span>
                </label>
                <button
                  type="button"
                  disabled={activeStory.status === "running" || activeStory.paragraphs.length === 0}
                  onClick={handleGenerateAudio}
                  className="px-5 sm:px-6 py-2.5 bg-gradient-to-r from-amber-500 via-orange-500 to-rose-600 hover:from-amber-400 hover:to-rose-500 active:scale-95 text-slate-950 font-black rounded-xl text-xs sm:text-sm flex items-center gap-2 shadow-xl shadow-amber-500/25 disabled:opacity-40 disabled:cursor-not-allowed transition-all cursor-pointer"
                >
                  {activeStory.status === "running" ? (
                    <>
                      <RefreshCw className="w-4 h-4 animate-spin" />
                      <span>Đang Xử Lý...</span>
                    </>
                  ) : activeStory.masterAudio ? (
                    <>
                      <RotateCcw className="w-4 h-4" />
                      <span>Chạy Lại Audio</span>
                    </>
                  ) : (
                    <>
                      <Play className="w-4 h-4 fill-current ml-0.5" />
                      <span>Tạo Audio Truyện</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>

          {/* Hidden Audio Player for Master */}
          {activeStory.masterAudio && (
            <audio
              ref={masterAudioRef}
              src={activeStory.masterAudio.url}
              onTimeUpdate={() => {
                if (masterAudioRef.current) {
                  setMasterCurrentTime(masterAudioRef.current.currentTime);
                }
              }}
              onLoadedMetadata={() => {
                if (masterAudioRef.current) {
                  setMasterDuration(masterAudioRef.current.duration);
                }
              }}
              onEnded={() => setIsPlayingMaster(false)}
              className="hidden"
            />
          )}
        </div>
      )}
    </>
  );
}
