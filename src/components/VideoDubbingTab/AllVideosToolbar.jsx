import { Stack } from "@mui/material";
import { useState } from "react";
import { ClipboardPaste, Download, FileText, RefreshCw, X } from "lucide-react";

export default function AllVideosToolbar({
  allSrtDownloadTargets,
  allVideosAction,
  allVideosActionDisabled,
  allVideosJobs,
  allVideosRunning,
  allVideosTtsReady,
  downloadAllSrts,
  onImportRawSrts,
  queueRowCount,
  queueRunning,
  runAllVideosAction,
  separationAvailability,
  settingsSyncMessage,
  settingsSyncRunning,
  srtDownloadMessage,
  syncSettingsToAllVideos,
  videoFiles,
}) {
  const [rawSrtImportOpen, setRawSrtImportOpen] = useState(false);
  const [rawSrtImportText, setRawSrtImportText] = useState("");
  const [rawSrtImporting, setRawSrtImporting] = useState(false);
  const [rawSrtImportMessage, setRawSrtImportMessage] = useState("");

  const importRawSrts = async () => {
    if (!rawSrtImportText.trim() || rawSrtImporting) return;
    setRawSrtImporting(true);
    setRawSrtImportMessage("");
    try {
      const result = await onImportRawSrts(rawSrtImportText);
      const message = [
        `Đã nhập ${result.importedCount} SRT.`,
        result.skippedCount ? `Bỏ qua ${result.skippedCount} SRT không khớp video.` : "",
        result.failedFileNames.length
          ? `Không thể nhập: ${result.failedFileNames.join(", ")}.`
          : "",
      ].filter(Boolean).join(" ");
      setRawSrtImportMessage(message);
    } catch (error) {
      setRawSrtImportMessage(
        error instanceof Error ? error.message : "Không thể nhập Raw SRTs.",
      );
    } finally {
      setRawSrtImporting(false);
    }
  };

  return (
    <div className="border-b border-slate-800 p-2.5 shrink-0 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <span className="text-xs font-bold text-white uppercase tracking-wider">
            All Videos ({allVideosJobs.length || queueRowCount || 0})
          </span>
          {allVideosRunning && (
            <span className="h-2 w-2 rounded-full bg-amber-400 animate-ping" />
          )}
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={() => {
              setRawSrtImportMessage("");
              setRawSrtImportOpen(true);
            }}
            disabled={queueRunning}
            title="Import Raw SRTs từ clipboard"
            aria-label="Import Raw SRTs"
            className="flex items-center justify-center border border-violet-400/30 bg-violet-950/30 p-1.5 text-violet-200 hover:bg-violet-900/40 disabled:opacity-40 cursor-pointer"
          >
            <ClipboardPaste className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => void syncSettingsToAllVideos()}
            disabled={
              settingsSyncRunning ||
              queueRunning ||
              allVideosRunning ||
              videoFiles.some((item) => item.uploading) ||
              !videoFiles.some((item) => item.job?.status === "completed")
            }
            title="Lưu cài đặt preview vào tất cả job video trong danh sách, không bắt đầu xử lý"
            className="px-1.5 py-1.5 rounded-none border border-cyan-400/30 bg-cyan-950/30 text-cyan-200 hover:bg-cyan-900/40 text-[11px] font-semibold flex items-center justify-center gap-1 disabled:opacity-40 cursor-pointer"
          >
            <RefreshCw
              className={`h-3 w-3 ${settingsSyncRunning ? "animate-spin" : ""}`}
            />
            <span>{settingsSyncRunning ? "Đang lưu…" : "Đồng Bộ Cài Đặt"}</span>
          </button>
        </div>
      </div>

      <div className="space-y-1">
        <Stack
          direction={"row"}
          sx={{
            flex: 1,
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <button
            type="button"
            onClick={() => void runAllVideosAction("tts")}
            disabled={allVideosActionDisabled || !allVideosTtsReady}
            title="Tạo riêng TTS Master cho tất cả video"
            className="px-1.5 py-1.5 rounded-none border border-indigo-400/35 bg-indigo-950/20 text-indigo-100 hover:bg-indigo-950/50 text-[11px] font-semibold flex items-center justify-center gap-1 disabled:opacity-40 cursor-pointer"
          >
            <span>TTS</span>
          </button>
          <button
            type="button"
            onClick={() =>
              void runAllVideosAction(
                "demucs",
                allVideosJobs.filter(
                  (item) =>
                    item.metadata?.audioCodec &&
                    item.separation?.status !== "processing",
                ),
              )
            }
            disabled={
              allVideosActionDisabled ||
              !allVideosJobs.some(
                (item) =>
                  item.metadata?.audioCodec &&
                  item.separation?.status !== "processing",
              ) ||
              separationAvailability?.status !== "ready"
            }
            title={
              separationAvailability?.status === "ready"
                ? "Tách vocals và instrumental cho tất cả video có audio"
                : separationAvailability?.message || "Demucs chưa sẵn sàng"
            }
            className="px-1.5 py-1.5 rounded-none border border-violet-400/35 bg-violet-950/20 text-violet-100 hover:bg-violet-950/50 text-[11px] font-semibold flex items-center justify-center gap-1 disabled:opacity-40 cursor-pointer"
          >
            <span>Demucs</span>
          </button>
          <button
            type="button"
            onClick={() => void runAllVideosAction("mix")}
            disabled={allVideosActionDisabled}
            title="Chỉ render final mix cho tất cả video"
            className="px-1.5 py-1.5 rounded-none border border-cyan-400/35 bg-cyan-950/20 text-cyan-100 hover:bg-cyan-950/50 text-[11px] font-semibold flex items-center justify-center gap-1 disabled:opacity-40 cursor-pointer"
          >
            <span>Mix Audio</span>
          </button>
          <button
            type="button"
            onClick={() => void runAllVideosAction("render")}
            disabled={allVideosActionDisabled}
            title="Chỉ export tất cả video"
            className="px-1.5 py-1.5 rounded-none border border-sky-400/35 bg-sky-950/20 text-sky-100 hover:bg-sky-950/50 text-[11px] font-semibold flex items-center justify-center gap-1 disabled:opacity-40 cursor-pointer"
          >
            <span>Render</span>
          </button>
          <button
            type="button"
            onClick={downloadAllSrts}
            disabled={!allSrtDownloadTargets.length}
            title="Tải phụ đề đã chỉnh sửa của tất cả video trong project"
            className="px-1.5 py-1.5 rounded-none border border-emerald-500/35 bg-emerald-950/20 text-emerald-200 hover:bg-emerald-950/50 text-[11px] font-semibold flex items-center justify-center gap-1 disabled:opacity-40 cursor-pointer"
          >
            <Download className="h-3 w-3" />
            <span>SRT</span>
          </button>
          <button
            type="button"
            onClick={() => void runAllVideosAction("download")}
            disabled={
              allVideosActionDisabled ||
              !allVideosJobs.some(
                (item) => item.videoExport?.status === "completed",
              )
            }
            title="Tải tất cả MP4 đã export hoàn tất trong một file ZIP"
            aria-label="Download tất cả video đã export"
            className="px-1.5 py-1.5 rounded-none border border-emerald-500/35 bg-emerald-950/20 text-emerald-200 hover:bg-emerald-950/50 text-[11px] font-semibold flex items-center justify-center gap-1 disabled:opacity-40 cursor-pointer"
          >
            <Download className="h-3 w-3" />
            <span>Zip Video</span>
          </button>
        </Stack>
      </div>

      {settingsSyncMessage && (
        <p className="text-[10px] text-cyan-200" role="status">
          {settingsSyncMessage}
        </p>
      )}
      {srtDownloadMessage && (
        <p className="text-[10px] text-emerald-200" role="status">
          {srtDownloadMessage}
        </p>
      )}
      {allVideosAction && (
        <div
          className="space-y-0.5 text-[10px]"
          role="status"
          aria-live="polite"
        >
          <p className="text-slate-300">
            {allVideosAction.status === "running"
              ? `Đang ${allVideosAction.action === "tts" ? "tạo TTS" : allVideosAction.action === "demucs" ? "tách Demucs" : allVideosAction.action === "mix" ? "render Mix Audio" : allVideosAction.action === "render" ? "export" : "tải"} ${allVideosAction.currentIndex}/${allVideosAction.total}${allVideosAction.currentFileName ? `: ${allVideosAction.currentFileName}` : "…"}`
              : `${allVideosAction.action === "tts" ? "TTS" : allVideosAction.action === "demucs" ? "Demucs" : allVideosAction.action === "mix" ? "Mix Audio" : allVideosAction.action === "render" ? "Render" : "Download"} hoàn tất: ${allVideosAction.completed}/${allVideosAction.total} video thành công.`}
          </p>
          {allVideosAction.errors.length > 0 && (
            <p className="text-rose-300">
              {allVideosAction.errors.slice(0, 3).join(" · ")}
              {allVideosAction.errors.length > 3
                ? ` · và ${allVideosAction.errors.length - 3} lỗi khác`
                : ""}
            </p>
          )}
        </div>
      )}
      {rawSrtImportOpen && (
        <div
          className="fixed inset-0 z-[150] flex items-center justify-center bg-black/75 p-3 backdrop-blur-sm sm:p-5"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !rawSrtImporting) {
              setRawSrtImportOpen(false);
            }
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="video-dubbing-raw-srt-title"
            className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden border border-slate-700 bg-slate-900 text-slate-200 shadow-2xl"
          >
            <header className="flex items-center justify-between gap-3 border-b border-slate-800 px-4 py-3">
              <div>
                <h2 id="video-dubbing-raw-srt-title" className="text-sm font-bold text-white">Import Raw SRTs</h2>
                <p className="mt-1 text-[10px] text-slate-400">
                  Chỉ nhập các SRT có tên trùng với video trong danh sách; phần không khớp sẽ được bỏ qua.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRawSrtImportOpen(false)}
                disabled={rawSrtImporting}
                aria-label="Đóng Import Raw SRTs"
                className="shrink-0 p-2 text-slate-400 hover:bg-slate-800 hover:text-white disabled:opacity-40"
              >
                <X className="h-4 w-4" />
              </button>
            </header>
            <div className="min-h-0 flex-1 overflow-y-auto p-4">
              <textarea
                autoFocus
                value={rawSrtImportText}
                onChange={(event) => setRawSrtImportText(event.target.value)}
                disabled={rawSrtImporting}
                placeholder={"061.srt\n\n1\n00:00:00,208 --> 00:00:01,292\nNội dung phụ đề\n\n062.srt\n\n1\n00:00:01,875 --> 00:00:03,041\nNội dung phụ đề tiếp theo"}
                className="min-h-64 w-full resize-y border border-slate-700 bg-slate-950 p-3 font-mono text-xs leading-relaxed text-slate-200 outline-none placeholder:text-slate-600 focus:border-cyan-500 disabled:opacity-60"
              />
              {rawSrtImportMessage && (
                <p role="status" aria-live="polite" className="mt-2 text-[11px] text-cyan-200">
                  {rawSrtImportMessage}
                </p>
              )}
            </div>
            <footer className="flex justify-end gap-2 border-t border-slate-800 px-4 py-3">
              <button
                type="button"
                onClick={() => setRawSrtImportOpen(false)}
                disabled={rawSrtImporting}
                className="border border-slate-700 px-3 py-2 text-xs font-semibold text-slate-300 hover:bg-slate-800 disabled:opacity-40"
              >
                Đóng
              </button>
              <button
                type="button"
                onClick={() => void importRawSrts()}
                disabled={!rawSrtImportText.trim() || rawSrtImporting || queueRunning}
                className="border border-cyan-500/40 bg-cyan-500/15 px-3 py-2 text-xs font-bold text-cyan-100 hover:bg-cyan-500/25 disabled:opacity-40"
              >
                {rawSrtImporting ? "Đang nhập…" : "Import"}
              </button>
            </footer>
          </section>
        </div>
      )}
    </div>
  );
}
