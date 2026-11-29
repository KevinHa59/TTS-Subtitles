import { ChevronDown } from "lucide-react";
import { hasSubtitleCueStyleOverride } from "../../utils/videoDubbingOverlays";
import { OVERLAY_POSITION_OPTIONS } from "./constants";
import TextStyleControls from "./TextStyleControls";

import { useVideoDubbing } from "./VideoDubbingContext";

export default function SubtitleOverlayTab(props) {
  const context = useVideoDubbing();
  const {
    job,
    previewSubtitleCues = [],
    resetSelectedSubtitleCueStyle,
    saveSelectedSubtitleCueAsTimelineStyle,
    selectedSubtitleCue,
    selectedSubtitleCues,
    selectedSubtitleCueFullStyleValue,
    selectedSubtitleCueItem,
    selectedSubtitleCueTextStyleValue,
    setSubtitleBackgroundPickerOpen,
    setSubtitlesEnabled,
    srt,
    subtitleBackgrounds,
    subtitleFontOptions,
    subtitleTextStyleValue,
    subtitleTimelineFullStyleValue,
    subtitlesEnabled,
    updateSelectedSubtitleCue,
    updateSelectedSubtitleCues,
  } = { ...context, ...props };
  const hasCueOverride = hasSubtitleCueStyleOverride(selectedSubtitleCueItem);
  const hasSubtitles =
    previewSubtitleCues.length > 0 ||
    Boolean(srt?.analysis?.items.length) ||
    Boolean(job?.overlaySettings?.subtitles.length);
  const activeStyle = selectedSubtitleCueItem
    ? selectedSubtitleCueFullStyleValue
    : subtitleTimelineFullStyleValue;
  const cueEditDisabled = !selectedSubtitleCueItem;
  // Multi-select: more than 1 cue selected
  const multiSelectCount = selectedSubtitleCues?.size ?? 0;
  const isMultiSelect = multiSelectCount > 1;
  // Route style changes: multi-select applies to all selected cues
  const handleStyleChange = isMultiSelect
    ? updateSelectedSubtitleCues
    : updateSelectedSubtitleCue;
  return (
    <div className="space-y-3 rounded-xl p-2">
      <label className="flex items-center gap-2 text-sm font-semibold text-slate-100">
        <input
          type="checkbox"
          checked={subtitlesEnabled}
          disabled={!hasSubtitles}
          onChange={(event) => setSubtitlesEnabled(event.target.checked)}
          className="accent-sky-400"
        />
        Chèn phụ đề SRT
      </label>
      <p className="text-xs text-slate-400">
        {srt?.analysis
          ? `${srt.fileName} · ${srt.analysis.subtitleCount} dòng`
          : job?.overlaySettings?.subtitles.length
            ? `${job.overlaySettings.subtitles.length} dòng phụ đề đã lưu`
            : "Chọn và phân tích tệp SRT ở phần phụ đề trước khi xuất."}
      </p>
      <div className="space-y-2.5 rounded-lg border border-slate-800 bg-slate-950/50 p-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-[11px] text-slate-300">
            {isMultiSelect ? (
              <span className="inline-flex items-center gap-1.5">
                <span>
                  Đang chỉnh style cho{" "}
                  <strong className="text-yellow-300">
                    {multiSelectCount} câu
                  </strong>{" "}
                  được chọn
                </span>
                <span className="rounded bg-yellow-500/20 px-1.5 py-0.5 text-[10px] font-medium text-yellow-200">
                  Multi-select
                </span>
              </span>
            ) : selectedSubtitleCueItem ? (
              <span className="inline-flex items-center gap-1.5">
                <span>
                  Đang chỉnh style cho câu{" "}
                  <strong className="text-cyan-300">
                    #{selectedSubtitleCue + 1}
                  </strong>
                </span>
                {hasCueOverride ? (
                  <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-medium text-amber-200">
                    Style riêng
                  </span>
                ) : (
                  <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-400">
                    Theo Timeline
                  </span>
                )}
              </span>
            ) : (
              <span className="text-slate-400">
                Chọn một câu phụ đề trên timeline để chỉnh style riêng.
              </span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              disabled={!selectedSubtitleCueItem}
              onClick={saveSelectedSubtitleCueAsTimelineStyle}
              title="Lưu style hiện tại làm style mặc định của timeline và áp dụng cho tất cả các câu trên timeline"
              className="rounded-md border border-cyan-500/40 bg-cyan-950/40 px-2.5 py-1 text-[11px] font-semibold text-cyan-100 hover:bg-cyan-900/50 disabled:cursor-not-allowed disabled:opacity-40"
            >
              Save as Timeline Style
            </button>
            <button
              type="button"
              disabled={!selectedSubtitleCueItem || !hasCueOverride}
              onClick={resetSelectedSubtitleCueStyle}
              title="Reset style của câu đang chọn về style của timeline"
              className="rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-slate-200 hover:border-slate-500 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
            >
              Reset Style
            </button>
          </div>
        </div>
        <TextStyleControls
          value={
            selectedSubtitleCueItem
              ? selectedSubtitleCueTextStyleValue
              : subtitleTextStyleValue
          }
          onChange={handleStyleChange}
          fontOptions={subtitleFontOptions}
          minFontSize={12}
          maxFontSize={72}
          disabled={cueEditDisabled}
        />
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="flex items-center justify-between gap-2 text-xs text-slate-300">
            Kiểu nền phụ đề
            <select
              value={activeStyle.backgroundMode}
              onChange={(event) => {
                const mode = event.target.value;
                const patch = {
                  backgroundMode: mode,
                  backgroundTransparent: mode === "none",
                };
                if (
                  mode === "image" &&
                  !activeStyle.backgroundImage &&
                  subtitleBackgrounds.length > 0
                ) {
                  patch.backgroundImage = subtitleBackgrounds[0];
                }
                handleStyleChange(patch);
              }}
              disabled={cueEditDisabled}
              className="min-w-0 rounded-lg border border-slate-700 bg-slate-900 px-2 py-2 text-xs text-slate-100 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <option value="none">Không nền / Trong suốt</option>
              <option value="color">Màu nền</option>
              <option value="image">Nền ảnh 3-slice</option>
            </select>
          </label>
          {activeStyle.backgroundMode === "color" && (
            <label className="flex items-center justify-between gap-2 text-xs text-slate-300">
              Màu nền
              <input
                type="color"
                value={activeStyle.backgroundColor}
                onChange={(event) =>
                  handleStyleChange({
                    backgroundColor: event.target.value,
                  })
                }
                disabled={cueEditDisabled}
                className="h-8 w-12 cursor-pointer rounded border border-slate-700 bg-slate-900 p-1 disabled:cursor-not-allowed disabled:opacity-50"
              />
            </label>
          )}
          {activeStyle.backgroundMode === "image" && (
            <div className="flex items-center justify-between gap-2 text-xs text-slate-300">
              <span>Ảnh nền</span>
              <button
                type="button"
                onClick={() => setSubtitleBackgroundPickerOpen(true)}
                disabled={cueEditDisabled || subtitleBackgrounds.length === 0}
                className="flex min-w-0 items-center gap-2 rounded-lg border border-slate-700 bg-slate-900 px-2 py-2 text-xs text-slate-100 hover:border-sky-500/50 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <span className="max-w-32 truncate">
                  {activeStyle.backgroundImage?.replace(/\.(png|webp)$/i, "") ||
                    "Chọn nền"}
                </span>
                <ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate-400" />
              </button>
            </div>
          )}
        </div>
        <label className="block space-y-1.5 text-xs text-slate-300">
          <span className="flex justify-between gap-2">
            <span>Padding nền phụ đề</span>
            <span>{activeStyle.paddingPx} px</span>
          </span>
          <input
            type="range"
            min="0"
            max="40"
            value={activeStyle.paddingPx}
            onChange={(event) =>
              handleStyleChange({
                paddingPx: Number(event.target.value),
              })
            }
            disabled={cueEditDisabled}
            className="w-full accent-sky-400 disabled:cursor-not-allowed disabled:opacity-50"
          />
        </label>
        <label className="block space-y-1.5 text-xs text-slate-300">
          <span className="flex justify-between gap-2">
            <span>Khoảng cách phụ đề tới mép video</span>
            <span>{activeStyle.marginPx} px</span>
          </span>
          <input
            type="range"
            min="0"
            max="200"
            step="4"
            value={activeStyle.marginPx}
            onChange={(event) =>
              handleStyleChange({
                marginPx: Number(event.target.value),
              })
            }
            disabled={cueEditDisabled}
            className="w-full accent-sky-400 disabled:cursor-not-allowed disabled:opacity-50"
          />
        </label>
        <label className="flex items-center justify-between gap-3 text-xs text-slate-300">
          Vị trí phụ đề
          <select
            value={activeStyle.position}
            onChange={(event) =>
              handleStyleChange({
                position: event.target.value,
              })
            }
            disabled={cueEditDisabled}
            className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-2 text-xs text-slate-100 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {OVERLAY_POSITION_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
        <p className="text-[11px] text-slate-500">Mặc định: dưới giữa.</p>
      </div>
    </div>
  );
}
