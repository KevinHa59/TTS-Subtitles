import { useState } from "react";
import { Copy, Download, FileText, X } from "lucide-react";
import { useOptionalStoryPageContext } from "./StoryContext";
import type { Story } from "../../../types/story";
import { createStoryTimelineCues } from "./storyTimelineUtils";

interface StorySrtExportModalProps {
  activeStory?: Story | null;
  isOpen?: boolean;
  onClose?: () => void;
  onNotify?: (text: string, type?: "success" | "error" | "info") => void;
}

export default function StorySrtExportModal(
  props: StorySrtExportModalProps = {},
) {
  const pageContext = useOptionalStoryPageContext();
  const activeStory =
    props.activeStory !== undefined
      ? props.activeStory
      : pageContext?.activeStory ?? null;
  const isOpen =
    props.isOpen ?? pageContext?.showSrtModal ?? false;
  const handleClose =
    props.onClose ?? (() => pageContext?.setShowSrtModal(false));
  const showToast = props.onNotify ?? pageContext?.showToast;

  if (
    !showToast ||
    (!props.onClose && !pageContext?.setShowSrtModal)
  ) {
    throw new Error(
      "StorySrtExportModal requires StoryPageContext or editor callbacks",
    );
  }

  const [includeCharacterInSrt, setIncludeCharacterInSrt] = useState(false);

  const generateStorySrt = () => {
    if (!activeStory) return "";
    return createStoryTimelineCues(activeStory)
      .map((cue, index) => {
        let text = cue.text;
        if (includeCharacterInSrt) {
          const character = activeStory.characters.find(
            (item) => item.id === cue.characterId,
          );
          if (character) text = `[${character.name}]: ${cue.text}`;
        }

        return `${index + 1}\n${toSrtTimestamp(cue.startTime)} --> ${toSrtTimestamp(cue.endTime)}\n${text}\n`;
      })
      .join("\n");
  };

  const handleDownloadSrt = () => {
    if (!activeStory) return;
    const blob = new Blob([generateStorySrt()], {
      type: "text/plain;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `story-${activeStory.id}.srt`;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    URL.revokeObjectURL(url);
    showToast("Đã tải tệp phụ đề .SRT thành công!", "success");
  };

  const handleCopySrt = () => {
    const srtContent = generateStorySrt();
    navigator.clipboard.writeText(srtContent).then(() => {
      showToast(
        "Đã sao chép toàn bộ nội dung phụ đề SRT vào bộ nhớ tạm!",
        "success",
      );
    });
  };

  if (!isOpen || !activeStory) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-slate-950/80 backdrop-blur-md animate-fadeIn">
      <div className="bg-slate-900 border border-slate-800 rounded-3xl max-w-3xl w-full max-h-[90vh] flex flex-col shadow-2xl overflow-hidden relative text-slate-200">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-800 bg-slate-950/60">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-amber-500/10 text-amber-400 border border-amber-500/20 flex items-center justify-center">
              <FileText className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-white flex items-center gap-2">
                <span>Tạo & Xuất Phụ Đề SRT</span>
                <span className="text-[11px] px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 font-medium">
                  Khớp Timeline Audio
                </span>
              </h3>
              <p className="text-xs text-slate-400">
                Phụ đề được tính tự động dựa trên thời lượng thực tế của từng đoạn thoại và khoảng nghỉ (
                {activeStory.gapMs ?? 300}ms)
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            className="p-1.5 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto space-y-5 flex-1">
          <div className="bg-slate-950 border border-slate-800 rounded-2xl p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
            <div>
              <h4 className="text-xs font-bold text-white flex items-center gap-2">
                <span>Hiển thị tên nhân vật trong phụ đề</span>
              </h4>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Ví dụ: [Người kể chuyện]: Ngày xửa ngày xưa...
              </p>
            </div>
            <label className="relative inline-flex items-center cursor-pointer">
              <input
                type="checkbox"
                checked={includeCharacterInSrt}
                onChange={(event) =>
                  setIncludeCharacterInSrt(event.target.checked)
                }
                className="sr-only peer"
              />
              <div className="w-11 h-6 bg-slate-800 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-amber-500"></div>
            </label>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span className="font-semibold text-slate-300">
                Xem trước nội dung file SRT (
                {activeStory.paragraphs.length} câu / đoạn):
              </span>
              <span className="font-mono text-[11px] text-amber-400">
                Tổng: {activeStory.paragraphs.length} cues
              </span>
            </div>
            <textarea
              readOnly
              rows={10}
              value={generateStorySrt()}
              className="w-full bg-slate-950 border border-slate-800 rounded-xl p-3 text-xs text-slate-300 font-mono leading-relaxed resize-none focus:outline-none select-all"
              placeholder="Đang tạo file phụ đề..."
            />
          </div>
        </div>

        <div className="flex flex-col sm:flex-row items-center justify-between gap-3 px-6 py-4 border-t border-slate-800 bg-slate-950/60">
          <span className="text-[11px] text-slate-400 order-2 sm:order-1">
            Tương thích tiêu chuẩn với VLC, Premiere, CapCut, YouTube và Tab Đồng
            Bộ Phụ Đề.
          </span>
          <div className="flex items-center gap-2 w-full sm:w-auto justify-end order-1 sm:order-2">
            <button
              type="button"
              onClick={handleCopySrt}
              className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-slate-200 transition-colors"
            >
              <Copy className="w-3.5 h-3.5 text-amber-400" />
              <span>Sao Chép</span>
            </button>
            <button
              type="button"
              onClick={handleDownloadSrt}
              className="flex items-center gap-1.5 px-5 py-2 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-slate-950 text-xs font-bold shadow-lg shadow-amber-500/20 transition-all"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Tải File .SRT</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function toSrtTimestamp(seconds: number): string {
  const safeSeconds = isNaN(seconds) || seconds < 0 ? 0 : seconds;
  const hours = Math.floor(safeSeconds / 3600);
  const minutes = Math.floor((safeSeconds % 3600) / 60);
  const wholeSeconds = Math.floor(safeSeconds % 60);
  const milliseconds = Math.floor((safeSeconds % 1) * 1000);
  const pad = (value: number, length = 2) =>
    String(value).padStart(length, "0");

  return `${pad(hours)}:${pad(minutes)}:${pad(wholeSeconds)},${pad(milliseconds, 3)}`;
}
