import { useMemo, useRef, useState, type ChangeEvent, type DragEvent } from "react";
import {
  BookOpen,
  ChevronDown,
  Film,
  Heart,
  Image as ImageIcon,
  MoreVertical,
  Pause,
  Play,
  Repeat,
  Shuffle,
  SkipBack,
  SkipForward,
  Smartphone,
  X,
} from "lucide-react";
import { useStoryPageContext } from "./StoryContext";

export default function StoryMobilePlayer() {
  const {
    activeStory,
    customBgImage,
    formatTime,
    handleMasterSeek,
    handleToggleMasterPlay,
    isPlayingMaster,
    masterAudioRef,
    masterCurrentTime,
    masterDuration,
    setCustomBgImage,
    setMasterCurrentTime,
    setShowMobilePlayer,
    setShowVideoExportModal,
    showToast,
    showMobilePlayer,
  } = useStoryPageContext();
  const [showPlayerOptions, setShowPlayerOptions] = useState(false);
  const [isDraggingOver, setIsDraggingOver] = useState(false);
  const [isFavorited, setIsFavorited] = useState(false);
  const [playbackSpeed, setPlaybackSpeed] = useState(1);
  const [playerMuted, setPlayerMuted] = useState(false);
  const bgFileInputRef = useRef<HTMLInputElement | null>(null);

  const paragraphTimelines = useMemo(() => {
    if (!activeStory) return [];
    const defaultGap = (activeStory.gapMs ?? 300) / 1000;
    let currentTime = 0;
    return activeStory.paragraphs.map((paragraph, index) => {
      const pauseValue = paragraph.pauseBefore;
      const hasCustomPause =
        pauseValue !== undefined &&
        pauseValue !== null &&
        String(pauseValue).trim() !== "" &&
        !Number.isNaN(Number(pauseValue));
      const pauseSec =
        (index === 0 ? 0 : defaultGap) +
        (hasCustomPause ? Number(paragraph.pauseBefore) : 0);
      const start = Math.max(0, currentTime + pauseSec);
      const duration =
        paragraph.duration ||
        Math.max(1, Number((paragraph.text.length * 0.08).toFixed(2)));
      const end = start + duration;
      currentTime = end;
      const character =
        activeStory.characters.find(
          (item) => item.id === paragraph.characterId,
        ) || activeStory.characters[0];

      return {
        id: paragraph.id,
        index: paragraph.index,
        text: paragraph.text,
        characterId: paragraph.characterId,
        character,
        start,
        end,
        duration,
        pauseSec,
      };
    });
  }, [activeStory?.paragraphs, activeStory?.characters, activeStory?.gapMs]);

  const activeTimelineIndex = useMemo(() => {
    if (!paragraphTimelines.length) return -1;
    const found = paragraphTimelines.findIndex(
      (timeline) =>
        masterCurrentTime >= timeline.start &&
        masterCurrentTime < timeline.end,
    );
    if (found !== -1) return found;
    if (
      masterCurrentTime >=
      (paragraphTimelines[paragraphTimelines.length - 1]?.end || 0)
    ) {
      return paragraphTimelines.length - 1;
    }
    for (let index = 0; index < paragraphTimelines.length - 1; index += 1) {
      if (
        masterCurrentTime >= paragraphTimelines[index].end &&
        masterCurrentTime < paragraphTimelines[index + 1].start
      ) {
        return index + 1;
      }
    }
    return 0;
  }, [paragraphTimelines, masterCurrentTime]);

  const handleCycleSpeed = () => {
    const speeds = [0.8, 1, 1.25, 1.5];
    const currentIndex = speeds.indexOf(playbackSpeed);
    const nextSpeed = speeds[(currentIndex + 1) % speeds.length];
    setPlaybackSpeed(nextSpeed);
    if (masterAudioRef.current) {
      masterAudioRef.current.playbackRate = nextSpeed;
    }
  };

  const seekToParagraph = (index: number) => {
    const timeline = paragraphTimelines[index];
    if (!timeline) return;
    setMasterCurrentTime(timeline.start);
    if (masterAudioRef.current) masterAudioRef.current.currentTime = timeline.start;
  };

  const handlePrevParagraph = () => {
    if (paragraphTimelines.length) {
      seekToParagraph(Math.max(0, activeTimelineIndex - 1));
    }
  };

  const handleNextParagraph = () => {
    if (paragraphTimelines.length) {
      seekToParagraph(
        Math.min(paragraphTimelines.length - 1, activeTimelineIndex + 1),
      );
    }
  };

  const handleToggleMute = () => {
    if (!masterAudioRef.current) return;
    if (playerMuted) {
      masterAudioRef.current.muted = false;
      masterAudioRef.current.volume = 1;
      setPlayerMuted(false);
    } else {
      masterAudioRef.current.muted = true;
      setPlayerMuted(true);
    }
  };

  const handleDragOver = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    setIsDraggingOver(true);
  };

  const handleDragLeave = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    setIsDraggingOver(false);
  };

  const readBackgroundImage = (file: File, successMessage: string) => {
    const reader = new FileReader();
    reader.onload = (event) => {
      if (typeof event.target?.result === "string") {
        setCustomBgImage(event.target.result);
        showToast(successMessage, "success");
      }
    };
    reader.readAsDataURL(file);
  };

  const handleDropImage = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDraggingOver(false);
    const file = event.dataTransfer.files?.[0];
    if (file && file.type.startsWith("image/")) {
      readBackgroundImage(file, "Đã cập nhật hình nền Media Player thành công!");
    } else {
      showToast("Vui lòng kéo thả tệp hình ảnh hợp lệ (PNG, JPG, WEBP).", "error");
    }
  };

  const handleFileSelect = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file && file.type.startsWith("image/")) {
      readBackgroundImage(file, "Đã tải hình nền thành công!");
    }
  };

  const handleRemoveBgImage = () => {
    setCustomBgImage(null);
    showToast("Đã khôi phục giao diện mặc định.", "info");
  };

  return (
    <>
      {showMobilePlayer && activeStory && activeStory.masterAudio && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Trình Phát Media 9:16"
          className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-black/85 backdrop-blur-md animate-fadeIn"
          onClick={() => {
            setShowMobilePlayer(false);
            setShowPlayerOptions(false);
          }}
        >
          {/* Mobile Phone Screen Frame (9:16 Aspect Ratio - Góc Vuông Sắc Nét) */}
          <div
            className="relative w-full max-w-[360px] sm:max-w-[385px] aspect-[9/16] max-h-[92vh] rounded-none border-2 border-slate-700 shadow-[0_25px_80px_rgba(0,0,0,0.95)] overflow-hidden flex flex-col text-slate-100 select-none animate-in fade-in zoom-in-95 duration-200"
            onClick={(e) => {
              e.stopPropagation();
              setShowPlayerOptions(false);
            }}
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDropImage}
          >
            {/* Hidden File Input for Image Upload */}
            <input
              ref={bgFileInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={handleFileSelect}
            />

            {/* Background Layer: Custom Drag-and-Drop Image or Default Deep Indigo Theme */}
            {customBgImage ? (
              <div
                className="absolute inset-0 bg-cover bg-center z-0 transition-all duration-700"
                style={{ backgroundImage: `url(${customBgImage})` }}
              >
                {/* Deep dark gradient overlay so UI elements remain pristine & readable */}
                <div className="absolute inset-0 bg-gradient-to-b from-[#0b0c1c]/85 via-[#0e1026]/90 to-[#070812]/95 backdrop-blur-md" />
              </div>
            ) : (
              /* Default Modern Dark Theme matching reference image */
              <div className="absolute inset-0 bg-gradient-to-b from-[#0b0c1c] via-[#101229] to-[#080914] z-0 pointer-events-none" />
            )}

            {/* Drag & Drop Visual Dropzone Overlay */}
            {isDraggingOver && (
              <div className="absolute inset-0 z-50 bg-purple-950/90 backdrop-blur-md border-4 border-dashed border-pink-400 flex flex-col items-center justify-center text-center p-6 animate-pulse">
                <ImageIcon className="w-14 h-14 text-pink-400 mb-3 animate-bounce" />
                <h3 className="text-base font-bold text-white mb-1">Thả hình ảnh vào đây</h3>
                <p className="text-xs text-pink-200">Hình ảnh sẽ được đặt làm hình nền và ảnh đĩa nhạc</p>
              </div>
            )}

            {/* Top Bar: Chevron Down (Left), "Now Playing" (Center), More (Right) */}
            <div className="px-5 pt-4 pb-2 flex items-center justify-between shrink-0 z-10">
              {/* Chevron Down Button to Minimize/Close */}
              <button
                type="button"
                onClick={() => setShowMobilePlayer(false)}
                className="w-10 h-10 rounded-full bg-slate-800/60 hover:bg-slate-700/80 backdrop-blur-md flex items-center justify-center text-slate-200 hover:text-white transition-all shadow-sm cursor-pointer"
                title="Thu nhỏ / Đóng trình phát"
              >
                <ChevronDown className="w-5 h-5" />
              </button>

              {/* Center "Now Playing" Title */}
              <span className="text-sm font-semibold text-white tracking-wide">
                Now Playing
              </span>

              {/* Right Action Buttons */}
              <div className="flex items-center gap-1.5">
                {/* Quick Video Export Button */}
                <button
                  type="button"
                  onClick={() => setShowVideoExportModal(true)}
                  className="w-10 h-10 rounded-full bg-slate-800/60 hover:bg-slate-700/80 backdrop-blur-md flex items-center justify-center text-pink-300 hover:text-white transition-all shadow-sm cursor-pointer"
                  title="Xuất Video MP4 9:16 (720p, 1080p, 2K, 4K)"
                >
                  <Film className="w-4 h-4" />
                </button>

                {/* Right More Options Button */}
                <div className="relative" onClick={(e) => e.stopPropagation()}>
                  <button
                    type="button"
                    onClick={() => setShowPlayerOptions(!showPlayerOptions)}
                    className="w-10 h-10 rounded-full bg-slate-800/60 hover:bg-slate-700/80 backdrop-blur-md flex items-center justify-center text-slate-200 hover:text-white transition-all shadow-sm cursor-pointer"
                    title="Tùy chọn trình phát"
                  >
                    <MoreVertical className="w-5 h-5" />
                  </button>

                  {/* Dropdown Menu */}
                  {showPlayerOptions && (
                    <div className="absolute right-0 top-12 z-50 w-56 bg-slate-900/95 border border-slate-700 rounded-2xl shadow-2xl p-1.5 space-y-1 text-xs backdrop-blur-xl">
                      <button
                        type="button"
                        onClick={() => {
                          setShowVideoExportModal(true);
                          setShowPlayerOptions(false);
                        }}
                        className="w-full flex items-center gap-2 px-3 py-2 rounded-xl text-left hover:bg-purple-950/60 text-pink-300 hover:text-pink-200 transition-colors font-medium"
                      >
                        <Film className="w-4 h-4 text-pink-400" />
                        <div className="flex-1 flex items-center justify-between">
                          <span>Xuất Video MP4 (9:16)...</span>
                          <span className="text-[9px] px-1.5 py-0.5 rounded bg-pink-500/20 text-pink-300 font-mono font-bold">4K</span>
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          bgFileInputRef.current?.click();
                          setShowPlayerOptions(false);
                        }}
                        className="w-full flex items-center gap-2 px-3 py-2 rounded-xl text-left hover:bg-slate-800 text-slate-200 hover:text-white transition-colors"
                      >
                        <ImageIcon className="w-4 h-4 text-pink-400" />
                        <span>Chọn ảnh nền / bìa...</span>
                      </button>
                    {customBgImage && (
                      <button
                        type="button"
                        onClick={() => {
                          handleRemoveBgImage();
                          setShowPlayerOptions(false);
                        }}
                        className="w-full flex items-center gap-2 px-3 py-2 rounded-xl text-left hover:bg-rose-950/60 text-rose-300 transition-colors"
                      >
                        <X className="w-4 h-4" />
                        <span>Xóa ảnh nền đã chọn</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setShowMobilePlayer(false);
                        setShowPlayerOptions(false);
                      }}
                      className="w-full flex items-center gap-2 px-3 py-2 rounded-xl text-left hover:bg-slate-800 text-slate-400 transition-colors border-t border-slate-800"
                    >
                      <X className="w-4 h-4" />
                      <span>Đóng trình phát</span>
                    </button>
                  </div>
                )}
                </div>
              </div>
            </div>

            {/* Central Circular Artwork with Ambient Glowing Spheres */}
            <div className="relative my-auto flex items-center justify-center py-2 shrink-0 z-10">
              {/* Ambient Glowing Planetary Sphere (Top-Left) */}
              <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-full bg-gradient-to-br from-rose-600 via-pink-600 to-purple-800 absolute -top-2 left-6 sm:left-10 opacity-70 blur-[1px] pointer-events-none" />

              {/* Ambient Glowing Planetary Sphere (Bottom-Right) */}
              <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-full bg-gradient-to-br from-purple-700 via-violet-800 to-indigo-900 absolute -bottom-1 right-8 sm:right-12 opacity-80 blur-[1px] pointer-events-none" />

              {/* Main Central Circular Disc Artwork */}
              <div
                onClick={() => bgFileInputRef.current?.click()}
                className="relative w-44 h-44 sm:w-52 sm:h-52 rounded-full overflow-hidden shadow-[0_20px_50px_rgba(0,0,0,0.7)] border-2 border-white/10 flex items-center justify-center cursor-pointer group z-10 transition-transform duration-500 hover:scale-[1.02]"
                title="Bấm hoặc kéo thả ảnh vào đây để đổi ảnh đại diện / hình nền"
              >
                {customBgImage ? (
                  <img
                    src={customBgImage}
                    alt="Cover"
                    className={`w-full h-full object-cover transition-transform duration-700 ${
                      isPlayingMaster ? "animate-[spin_24s_linear_infinite]" : ""
                    }`}
                  />
                ) : (
                  /* Default Glowing Neon Sunset Gradient matching reference image */
                  <div
                    className={`w-full h-full flex flex-col items-center justify-center bg-gradient-to-tr from-amber-600 via-rose-600 to-purple-900 p-4 text-center transition-transform duration-700 ${
                      isPlayingMaster ? "animate-[spin_24s_linear_infinite]" : ""
                    }`}
                  >
                    <BookOpen className="w-12 h-12 text-white/95 drop-shadow-md mb-1" />
                    <span className="text-[10px] text-white/90 font-bold tracking-wider uppercase drop-shadow-sm">
                      TTS Story
                    </span>
                  </div>
                )}

                {/* Subtle Hover Overlay */}
                <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity flex flex-col items-center justify-center text-white text-[11px] font-medium p-2 text-center backdrop-blur-xs z-20">
                  <ImageIcon className="w-6 h-6 mb-1 text-pink-300" />
                  <span>Kéo thả hoặc bấm để đổi ảnh</span>
                </div>
              </div>
            </div>

            {/* Story Title & Favorite Heart Row */}
            <div className="px-6 flex items-center justify-between gap-3 shrink-0 z-10">
              <div className="min-w-0 flex-1 leading-tight">
                <h2 className="text-base sm:text-lg font-bold text-white tracking-tight truncate" title={activeStory.title}>
                  {activeStory.title}
                </h2>
                <p className="text-xs text-slate-400 font-medium truncate mt-0.5">
                  {paragraphTimelines[activeTimelineIndex]?.character?.name || "Kể Truyện TTS"}
                </p>
              </div>

              {/* Heart Favorite Button */}
              <button
                type="button"
                onClick={() => setIsFavorited(!isFavorited)}
                className={`w-10 h-10 rounded-full border flex items-center justify-center transition-all shrink-0 cursor-pointer ${
                  isFavorited
                    ? "bg-purple-900/40 border-purple-500 text-purple-300 shadow-md shadow-purple-500/20"
                    : "bg-slate-800/60 hover:bg-slate-800 border-slate-700/60 text-slate-400 hover:text-white"
                }`}
                title={isFavorited ? "Đã yêu thích" : "Yêu thích truyện này"}
              >
                <Heart className={`w-4 h-4 ${isFavorited ? "fill-purple-400 text-purple-400" : ""}`} />
              </button>
            </div>

            {/* Timeline Progress Scrubber with Neon Gradient */}
            <div className="px-6 pt-3 shrink-0 z-10 space-y-1">
              <div className="relative flex items-center">
                <input
                  type="range"
                  min="0"
                  max={masterDuration || activeStory.masterAudio.duration || 100}
                  step="0.1"
                  value={masterCurrentTime}
                  onChange={handleMasterSeek}
                  className="w-full accent-pink-500 cursor-pointer h-1.5 bg-slate-800/90 rounded-full appearance-none outline-none focus:outline-none"
                  style={{
                    background: `linear-gradient(to right, #f97316 0%, #ec4899 ${(masterCurrentTime / (masterDuration || activeStory.masterAudio.duration || 100)) * 100}%, #1e293b ${(masterCurrentTime / (masterDuration || activeStory.masterAudio.duration || 100)) * 100}%, #1e293b 100%)`
                  }}
                />
              </div>
              <div className="flex items-center justify-between text-[11px] font-mono text-slate-400">
                <span>{formatTime(masterCurrentTime)}</span>
                <span>{formatTime(masterDuration || activeStory.masterAudio.duration || 0)}</span>
              </div>
            </div>

            {/* Playback Controls Row (Repeat, Prev, Big Gradient Play/Pause, Next, Shuffle) */}
            <div className="px-6 py-1 flex items-center justify-between shrink-0 z-10">
              {/* Speed / Repeat Button */}
              <button
                type="button"
                onClick={handleCycleSpeed}
                className="p-2 text-slate-400 hover:text-white transition-colors relative cursor-pointer"
                title={`Tốc độ đọc: ${playbackSpeed.toFixed(2)}x`}
              >
                <Repeat className="w-5 h-5" />
                <span className="absolute -bottom-1 left-1/2 -translate-x-1/2 text-[9px] font-mono text-pink-400 font-bold">
                  {playbackSpeed}x
                </span>
              </button>

              {/* Previous Paragraph */}
              <button
                type="button"
                onClick={handlePrevParagraph}
                className="p-2 text-slate-200 hover:text-white transition-colors cursor-pointer"
                title="Đoạn trước"
              >
                <SkipBack className="w-6 h-6 fill-current" />
              </button>

              {/* Center Play / Pause Button with Purple-Pink-Orange Gradient */}
              <button
                type="button"
                onClick={handleToggleMasterPlay}
                className="w-14 h-14 rounded-full bg-gradient-to-tr from-purple-700 via-rose-600 to-orange-500 hover:from-purple-600 hover:to-orange-400 active:scale-95 text-white flex items-center justify-center shadow-xl shadow-rose-600/35 transition-all cursor-pointer"
                title={isPlayingMaster ? "Tạm dừng" : "Phát tiếp"}
              >
                {isPlayingMaster ? (
                  <Pause className="w-6 h-6 fill-current" />
                ) : (
                  <Play className="w-6 h-6 fill-current ml-0.5" />
                )}
              </button>

              {/* Next Paragraph */}
              <button
                type="button"
                onClick={handleNextParagraph}
                className="p-2 text-slate-200 hover:text-white transition-colors cursor-pointer"
                title="Đoạn tiếp theo"
              >
                <SkipForward className="w-6 h-6 fill-current" />
              </button>

              {/* Shuffle / Mute Button */}
              <button
                type="button"
                onClick={handleToggleMute}
                className="p-2 text-slate-400 hover:text-white transition-colors cursor-pointer"
                title={playerMuted ? "Bật âm" : "Tắt âm"}
              >
                <Shuffle className={`w-5 h-5 ${playerMuted ? "text-rose-400" : ""}`} />
              </button>
            </div>

            {/* Subtitle / Phụ Đề Card (Chỉ hiện câu đang đọc, không scroll, fading in/out) */}
            <div className="px-4 pb-4 pt-1 flex-1 min-h-[110px] max-h-[150px] sm:max-h-[170px] flex flex-col shrink-0 z-10">
              <div className="flex-1 bg-gradient-to-b from-[#181b36]/90 via-[#14162e]/90 to-[#0e1022]/95 border border-purple-500/25 rounded-2xl p-3 shadow-xl backdrop-blur-xl flex flex-col justify-between overflow-hidden">
                {/* Subtitle Card Header */}
                <div className="flex items-center justify-between pb-1 border-b border-purple-500/15 shrink-0">
                  <div className="flex items-center gap-1.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-pink-500 animate-pulse" />
                    <span className="text-[10px] font-bold text-white tracking-wider uppercase">Phụ Đề</span>
                  </div>
                  <span className="text-[10px] font-mono text-purple-300">
                    {paragraphTimelines[activeTimelineIndex]
                      ? formatTime(paragraphTimelines[activeTimelineIndex].start)
                      : "00:00"}
                  </span>
                </div>

                {/* Subtitle Content: Chỉ hiện duy nhất câu đang đọc với hiệu ứng fade-in mượt mà */}
                <div className="flex-1 flex items-center justify-center p-2 text-center overflow-hidden">
                  {paragraphTimelines[activeTimelineIndex] ? (
                    <p
                      key={`subtitle_line_${activeTimelineIndex}`}
                      className="text-xs sm:text-sm font-semibold text-pink-300 leading-relaxed drop-shadow-md select-text animate-subtitle"
                    >
                      {paragraphTimelines[activeTimelineIndex].text}
                    </p>
                  ) : (
                    <p className="text-xs text-slate-500 italic select-none">
                      (Đang chờ phát...)
                    </p>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Floating Re-Open Badge if user minimizes 9:16 player while playing */}

      {activeStory?.masterAudio && isPlayingMaster && !showMobilePlayer && (
        <button
          type="button"
          onClick={() => setShowMobilePlayer(true)}
          className="fixed bottom-24 right-5 z-40 flex items-center gap-2 px-3.5 py-2 rounded-full bg-gradient-to-r from-amber-500 via-orange-500 to-rose-500 text-slate-950 font-bold text-xs shadow-2xl hover:scale-105 active:scale-95 transition-all animate-bounce border border-amber-300/40 cursor-pointer"
          title="Mở lại Trình Phát Di Động 9:16"
        >
          <Smartphone className="w-4 h-4" />
          <span>Mở Trình Phát 9:16</span>
          <span className="w-2 h-2 rounded-full bg-slate-950 animate-ping" />
        </button>
      )}
    </>
  );
}
