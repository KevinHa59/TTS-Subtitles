import { useEffect, useMemo, useRef, useState } from "react";
import type { Story, StoryCharacter, StoryParagraph } from "../../../types/story";
import { copyAudioToClipboard } from "../../../utils/clipboardAudio";
import {
  ArrowDown,
  ArrowUp,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  FileText,
  Filter,
  Merge,
  Plus,
  RefreshCw,
  Scissors,
  Search,
  Sliders,
  Smartphone,
  Sparkles,
  Trash2,
  Volume2,
  X,
} from "lucide-react";
import { useStoryPageContext } from "./StoryContext";
import { BADGE_COLORS, getCharacterVoice, getColorConfig } from "./storyCharacterUtils";

interface ParsedStoryBlock {
  text: string;
  pauseBefore?: number;
  characterName?: string;
}

// Auto-parse raw story text into paragraphs and extract [PAUSE: ns] tags into pauseBefore values
function parseRawStoryContent(raw: string): ParsedStoryBlock[] {
  if (!raw || !raw.trim()) return [];
  const ONLY_PAUSE_LINE_REGEX = /^\s*\[(?:PAUSE|pause)\s*:\s*([0-9]+(?:\.[0-9]+)?)\s*s?\]\s*$/i;
  const lines = raw.split(/\r?\n/);
  const blocks: ParsedStoryBlock[] = [];
  let currentLines: string[] = [];
  let pendingPause: number | undefined = undefined;
  let currentPause: number | undefined = undefined;
  let currentCharacterName: string | undefined;

  const flushParagraph = () => {
    if (currentLines.length === 0) return;
    let fullText = currentLines.join("\n").trim();
    // Remove any embedded pause tags from the spoken text so TTS does not read them
    fullText = fullText.replace(/\[(?:PAUSE|pause)\s*:\s*[0-9]+(?:\.[0-9]+)?\s*s?\]/gi, "").trim();
    if (fullText.length > 0) {
      blocks.push({
        text: fullText,
        pauseBefore: currentPause,
        characterName: currentCharacterName,
      });
    }
    currentLines = [];
    currentPause = undefined;
    currentCharacterName = undefined;
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();

    // 1. Line is solely a [PAUSE: ns] tag
    const onlyPauseMatch = trimmed.match(ONLY_PAUSE_LINE_REGEX);
    if (onlyPauseMatch) {
      flushParagraph();
      const val = parseFloat(onlyPauseMatch[1]);
      if (!isNaN(val) && val >= 0) {
        pendingPause = val;
      }
      continue;
    }

    // 2. Blank line indicates paragraph break
    if (trimmed === "") {
      flushParagraph();
      continue;
    }

    const leadingPauseMatch = trimmed.match(
      /^\s*\[(?:PAUSE|pause)\s*:\s*([0-9]+(?:\.[0-9]+)?)\s*s?\]\s*(.+)$/i,
    );
    const speakerLine = leadingPauseMatch?.[2] || trimmed;
    const separatorIndex = speakerLine.indexOf("|");
    if (separatorIndex > 0) {
      const characterName = speakerLine.slice(0, separatorIndex).trim();
      const speakerText = speakerLine.slice(separatorIndex + 1).trim();
      if (characterName && speakerText) {
        flushParagraph();
        currentCharacterName = characterName;
        if (leadingPauseMatch) {
          currentPause = parseFloat(leadingPauseMatch[1]);
        } else if (pendingPause !== undefined) {
          currentPause = pendingPause;
        }
        pendingPause = undefined;

        const onlySpeakerPauseMatch = speakerText.match(ONLY_PAUSE_LINE_REGEX);
        if (onlySpeakerPauseMatch) {
          pendingPause = parseFloat(onlySpeakerPauseMatch[1]);
          currentCharacterName = undefined;
          currentPause = undefined;
          continue;
        }

        const speakerStartsWithPauseMatch = speakerText.match(
          /^\s*\[(?:PAUSE|pause)\s*:\s*([0-9]+(?:\.[0-9]+)?)\s*s?\]\s*(.+)$/i,
        );
        if (speakerStartsWithPauseMatch) {
          currentPause = parseFloat(speakerStartsWithPauseMatch[1]);
          currentLines.push(speakerStartsWithPauseMatch[2]);
          flushParagraph();
          continue;
        }

        const speakerEndsWithPauseMatch = speakerText.match(
          /^(.+?)\s*\[(?:PAUSE|pause)\s*:\s*([0-9]+(?:\.[0-9]+)?)\s*s?\]\s*$/i,
        );
        if (speakerEndsWithPauseMatch) {
          currentLines.push(speakerEndsWithPauseMatch[1]);
          flushParagraph();
          pendingPause = parseFloat(speakerEndsWithPauseMatch[2]);
          continue;
        }

        currentLines.push(speakerText);
        flushParagraph();
        continue;
      }
    }

    // 3. Line starts with [PAUSE: ns] followed by text
    const startsWithPauseMatch = trimmed.match(/^\s*\[(?:PAUSE|pause)\s*:\s*([0-9]+(?:\.[0-9]+)?)\s*s?\]\s*(.+)$/i);
    if (startsWithPauseMatch) {
      flushParagraph();
      const val = parseFloat(startsWithPauseMatch[1]);
      if (!isNaN(val) && val >= 0) {
        pendingPause = val;
      }
      currentPause = pendingPause;
      pendingPause = undefined;
      currentLines.push(startsWithPauseMatch[2]);
      continue;
    }

    // 4. Line ends with [PAUSE: ns]
    const endsWithPauseMatch = trimmed.match(/^(.+?)\s*\[(?:PAUSE|pause)\s*:\s*([0-9]+(?:\.[0-9]+)?)\s*s?\]\s*$/i);
    if (endsWithPauseMatch) {
      if (currentLines.length === 0 && pendingPause !== undefined) {
        currentPause = pendingPause;
        pendingPause = undefined;
      }
      currentLines.push(endsWithPauseMatch[1]);
      flushParagraph();
      const val = parseFloat(endsWithPauseMatch[2]);
      if (!isNaN(val) && val >= 0) {
        pendingPause = val;
      }
      continue;
    }

    // 5. Normal text line
    if (currentLines.length === 0 && pendingPause !== undefined) {
      currentPause = pendingPause;
      pendingPause = undefined;
    }
    currentLines.push(trimmed);
  }

  flushParagraph();
  return blocks;
}

export default function StoryParagraphList() {
  const {
    activeStory,
    setActiveStory,
    cleanStoryAudio,
    showToast,
    rawText,
    setRawText,
    setShowMobilePlayer,
    setShowSrtModal,
    voices,
  } = useStoryPageContext();

  const [showRawInput, setShowRawInput] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [filterCharId, setFilterCharId] = useState("all");
  const [previewingParagraphId, setPreviewingParagraphId] = useState<string | null>(null);
  const [copiedParagraphId, setCopiedParagraphId] = useState<string | null>(null);
  const [regeneratingParaIndex, setRegeneratingParaIndex] = useState<number | null>(null);
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(
    () => () => {
      previewAudioRef.current?.pause();
    },
    [],
  );

  const handleCopyParagraphAudio = async (paragraph: StoryParagraph) => {
    if (!activeStory?.id) return;
    const url =
      paragraph.audioUrl ||
      "/api/stories/" + activeStory.id + "/paragraphs/" + paragraph.index + "/audio";
    const result = await copyAudioToClipboard(url);
    if (result.success) {
      setCopiedParagraphId(paragraph.id);
      setTimeout(() => setCopiedParagraphId(null), 2500);
      showToast(
        "Đã sao chép audio đoạn #" + paragraph.index + " vào clipboard!",
        "success",
      );
    } else {
      showToast(result.message, "error");
    }
  };

// Auto split raw text into paragraphs based on blank lines & [PAUSE: ns] tags
  const handleSplitFromRawText = () => {
    if (!activeStory) return;
    if (!rawText.trim()) {
      showToast("Vui lòng nhập hoặc dán nội dung truyện trước khi chia đoạn.", "error");
      return;
    }

    const parsedBlocks = parseRawStoryContent(rawText);

    if (parsedBlocks.length === 0) {
      showToast("Không tìm thấy đoạn văn nào hợp lệ.", "error");
      return;
    }

    const updatedCharacters = [...activeStory.characters];
    const characterIdsByName = new Map<string, string>();
    const normalizeCharacterName = (name: string) => name.trim().toLocaleLowerCase();
    for (const character of updatedCharacters) {
      const key = normalizeCharacterName(character.name);
      if (!characterIdsByName.has(key)) {
        characterIdsByName.set(key, character.id);
      }
    }

    let addedCharactersCount = 0;
    for (const block of parsedBlocks) {
      if (!block.characterName) continue;
      const key = normalizeCharacterName(block.characterName);
      if (characterIdsByName.has(key)) continue;

      const colorIndex = updatedCharacters.length % BADGE_COLORS.length;
      const defaultVoice = voices[0];
      const newCharacter: StoryCharacter = {
        id: `char_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
        name: block.characterName,
        voiceId:
          defaultVoice?.modelId ||
          "local:hoaimy-vietnamese-vi-medium-ljkjhi",
        speakerId: defaultVoice?.speakerId,
        speed: 1.0,
        color: BADGE_COLORS[colorIndex].value,
      };
      updatedCharacters.push(newCharacter);
      characterIdsByName.set(key, newCharacter.id);
      addedCharactersCount += 1;
    }

    const defaultCharId = updatedCharacters[0]?.id || "char_default";

    const newParagraphs: StoryParagraph[] = parsedBlocks.map((block, idx) => {
      const existing = activeStory.paragraphs[idx];
      return {
        id: existing?.id || `p_${Date.now()}_${idx + 1}`,
        index: idx + 1,
        characterId: block.characterName
          ? characterIdsByName.get(normalizeCharacterName(block.characterName)) ||
            defaultCharId
          : existing?.characterId || defaultCharId,
        text: block.text,
        pauseBefore: block.pauseBefore,
        status: "pending",
      };
    });

    const pausesDetected = parsedBlocks.filter((b) => b.pauseBefore !== undefined).length;
    const pauseNote =
      pausesDetected > 0
        ? ` (đã tự động gán ${pausesDetected} khoảng đợi [PAUSE: ns] vào Đợi Trước)`
        : "";

    const updated: Story = {
      ...activeStory,
      characters: updatedCharacters,
      rawContent: rawText,
      paragraphs: newParagraphs,
      status: "idle",
      masterAudio: undefined,
    };

    setActiveStory(updated);
    setShowRawInput(false);
    const characterNote =
      addedCharactersCount > 0
        ? `, đã thêm ${addedCharactersCount} nhân vật mới với giọng mặc định`
        : "";
    showToast(
      `Đã tự động chia thành ${newParagraphs.length} đoạn${pauseNote}${characterNote}!`,
      "success",
    );
  };

// Preview paragraph
  const handlePreviewParagraph = async (p: StoryParagraph) => {
    if (previewAudioRef.current) {
      previewAudioRef.current.pause();
    }

    if (p.audioUrl) {
      setPreviewingParagraphId(p.id);
      const audio = new Audio(p.audioUrl);
      previewAudioRef.current = audio;
      audio.onended = () => setPreviewingParagraphId(null);
      audio.onerror = () => setPreviewingParagraphId(null);
      await audio.play();
      return;
    }

    setPreviewingParagraphId(p.id);
    const char = activeStory?.characters.find((c) => c.id === p.characterId) || activeStory?.characters[0];
    try {
      const res = await fetch(`/api/stories/${activeStory?.id}/preview-paragraph`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: p.text,
          voiceId: char?.voiceId,
          speakerId: char?.speakerId,
          speed: char?.speed,
        }),
      });
      if (!res.ok) throw new Error("Lỗi khi đọc đoạn văn.");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const audio = new Audio(url);
      previewAudioRef.current = audio;
      audio.onended = () => setPreviewingParagraphId(null);
      audio.onerror = () => setPreviewingParagraphId(null);
      await audio.play();
    } catch (err: any) {
      setPreviewingParagraphId(null);
      showToast("Lỗi nghe thử đoạn: " + err.message, "error");
    }
  };

// Paragraph manipulations
  const handleParagraphTextChange = (id: string, text: string) => {
    if (!activeStory) return;
    setActiveStory({
      ...activeStory,
      paragraphs: activeStory.paragraphs.map((p) =>
        p.id === id ? { ...p, text, status: "pending", audioUrl: undefined } : p
      ),
    });
  };

  const handleParagraphCharChange = (id: string, characterId: string) => {
    if (!activeStory) return;
    setActiveStory({
      ...activeStory,
      paragraphs: activeStory.paragraphs.map((p) =>
        p.id === id ? { ...p, characterId, status: "pending", audioUrl: undefined } : p
      ),
    });
  };

  const handleParagraphPauseChange = (id: string, value: string) => {
    if (!activeStory) return;
    const trimmed = value.trim();
    const num = trimmed === "" ? undefined : parseFloat(trimmed);
    const validNum = num !== undefined && Number.isFinite(num) ? num : undefined;

    setActiveStory({
      ...activeStory,
      paragraphs: activeStory.paragraphs.map((p) =>
        p.id === id ? { ...p, pauseBefore: validNum } : p
      ),
    });
  };

  const handleParagraphSpeedChange = (id: string, value: string) => {
    if (!activeStory) return;
    const trimmed = value.trim();
    const num = trimmed === "" ? undefined : parseFloat(trimmed);
    const validNum = num !== undefined && !isNaN(num) ? Math.max(0.5, Math.min(2.0, num)) : undefined;

    setActiveStory({
      ...activeStory,
      paragraphs: activeStory.paragraphs.map((p) =>
        p.id === id ? { ...p, speed: validNum } : p
      ),
    });
  };

  const handleAddParagraphAfter = (idx: number) => {
    if (!activeStory) return;
    const defaultCharId = activeStory.characters[0]?.id || "char_default";
    const newPara: StoryParagraph = {
      id: `p_${Date.now()}_${idx + 1}`,
      index: idx + 2,
      characterId: defaultCharId,
      text: "Nhập nội dung cho đoạn mới...",
      pauseBefore: undefined,
      status: "pending",
    };
    const updated = [...activeStory.paragraphs];
    updated.splice(idx + 1, 0, newPara);
    const reindexed = updated.map((p, i) => ({ ...p, index: i + 1 }));
    setActiveStory({ ...activeStory, paragraphs: reindexed });
  };

  const handleDeleteParagraph = (idx: number) => {
    if (!activeStory) return;
    if (activeStory.paragraphs.length <= 1) {
      showToast("Truyện cần có ít nhất 1 đoạn văn.", "error");
      return;
    }
    const updated = activeStory.paragraphs.filter((_, i) => i !== idx);
    const reindexed = updated.map((p, i) => ({ ...p, index: i + 1 }));
    setActiveStory({ ...activeStory, paragraphs: reindexed });
  };

  const handleMoveParagraph = (idx: number, direction: "up" | "down") => {
    if (!activeStory) return;
    const targetIdx = direction === "up" ? idx - 1 : idx + 1;
    if (targetIdx < 0 || targetIdx >= activeStory.paragraphs.length) return;
    const updated = [...activeStory.paragraphs];
    const temp = updated[idx];
    updated[idx] = updated[targetIdx];
    updated[targetIdx] = temp;
    const reindexed = updated.map((p, i) => ({ ...p, index: i + 1 }));
    setActiveStory({ ...activeStory, paragraphs: reindexed });
  };

  const handleMergeNext = (idx: number) => {
    if (!activeStory) return;
    if (idx >= activeStory.paragraphs.length - 1) return;
    const current = activeStory.paragraphs[idx];
    const next = activeStory.paragraphs[idx + 1];
    const mergedText = `${current.text} ${next.text}`;

    const updated = [...activeStory.paragraphs];
    updated[idx] = {
      ...current,
      text: mergedText,
      pauseBefore: current.pauseBefore,
      status: "pending",
      audioUrl: undefined,
    };
    updated.splice(idx + 1, 1);
    const reindexed = updated.map((p, i) => ({ ...p, index: i + 1 }));
    setActiveStory({ ...activeStory, paragraphs: reindexed });
    showToast(`Đã gộp đoạn #${idx + 1} và #${idx + 2} thành công!`, "info");
  };

  // Tách văn bản theo các dấu câu (, . ! ? ; : …) trong khi giữ lại dấu câu ở cuối từng câu
  const splitTextByPunctuation = (text: string): string[] => {
    if (!text || !text.trim()) return [];
    // Tách dựa trên khoảng trắng sau các dấu câu, bảo vệ các số có dấu chấm/phẩy như 5.000 hoặc 3,5
    const regex = /(?<=(?<!\d)[,.;:?!…\u2026]["'\u201d\u2019)\]]?)\s+/;
    const parts = text
      .trim()
      .split(regex)
      .map((s) => s.trim())
      .filter(Boolean);

    return parts.length > 0 ? parts : [text.trim()];
  };

  // Tách toàn bộ đoạn bởi dấu câu (Requirement: Tách toàn bộ đoạn bởi dấu câu)
  const handleSplitParagraphByPunctuation = (idx: number) => {
    if (!activeStory) return;
    const current = activeStory.paragraphs[idx];
    const sentences = splitTextByPunctuation(current.text);

    if (sentences.length <= 1) {
      showToast("Đoạn này không chứa dấu câu phù hợp để tách thêm.", "info");
      return;
    }

    const newParagraphs: StoryParagraph[] = sentences.map((sentence, sIdx) => ({
      id: sIdx === 0 ? current.id : `p_${Date.now()}_${sIdx}`,
      index: 0,
      characterId: current.characterId,
      text: sentence,
      pauseBefore: sIdx === 0 ? current.pauseBefore : undefined,
      status: "pending",
    }));

    const updated = [...activeStory.paragraphs];
    updated.splice(idx, 1, ...newParagraphs);
    const reindexed = updated.map((p, i) => ({ ...p, index: i + 1 }));

    setActiveStory({
      ...activeStory,
      paragraphs: reindexed,
      status: "idle",
      masterAudio: undefined,
    });

    showToast(`Đã tách đoạn #${idx + 1} thành ${sentences.length} câu theo dấu câu!`, "success");
  };

  // Tách toàn bộ tất cả các đoạn trong truyện theo dấu câu
  const handleSplitAllParagraphsByPunctuation = () => {
    if (!activeStory) return;
    const countBefore = activeStory.paragraphs.length;
    let anySplit = false;
    const resultParagraphs: StoryParagraph[] = [];

    activeStory.paragraphs.forEach((p) => {
      const sentences = splitTextByPunctuation(p.text);
      if (sentences.length > 1) anySplit = true;
      sentences.forEach((sentence, sIdx) => {
        resultParagraphs.push({
          id: sIdx === 0 ? p.id : `p_${Date.now()}_${resultParagraphs.length + 1}`,
          index: resultParagraphs.length + 1,
          characterId: p.characterId,
          text: sentence,
          pauseBefore: sIdx === 0 ? p.pauseBefore : undefined,
          status: "pending",
        });
      });
    });

    if (!anySplit) {
      showToast("Tất cả các đoạn đều đã là câu đơn hoặc không có dấu câu phù hợp.", "info");
      return;
    }

    setActiveStory({
      ...activeStory,
      paragraphs: resultParagraphs,
      status: "idle",
      masterAudio: undefined,
    });

    showToast(
      `Đã phân tách từ ${countBefore} đoạn thành ${resultParagraphs.length} câu dựa trên dấu câu!`,
      "success",
    );
  };

// Re-generate ONLY a single paragraph
  const handleRegenerateSingleParagraph = async (p: StoryParagraph) => {
    if (!activeStory) return;
    setRegeneratingParaIndex(p.index);

    try {
      const res = await fetch(
        `/api/stories/${activeStory.id}/paragraphs/${p.index}/regenerate`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            speed: p.speed,
            text: p.text,
            characterId: p.characterId,
            pauseBefore: p.pauseBefore,
            clean: cleanStoryAudio,
          }),
        },
      );

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || "Không thể tạo lại audio đoạn này.");
      }

      const data = await res.json();
      if (data.paragraph) {
        setActiveStory((prev) => {
          if (!prev) return null;
          return {
            ...prev,
            paragraphs: prev.paragraphs.map((item) =>
              item.index === p.index ? { ...item, ...data.paragraph } : item,
            ),
          };
        });
      }
      showToast(
        `Đã tạo lại audio câu #${p.index} thành công (${p.speed ? p.speed + "x" : "tốc độ nhân vật"}, ${data.paragraph?.duration || 0}s)! Hãy bấm "Ghép Lại Master" để nối vào file tổng.`,
        "success",
      );
    } catch (err: any) {
      showToast("Lỗi tạo lại đoạn: " + err.message, "error");
    } finally {
      setRegeneratingParaIndex(null);
    }
  };

  const filteredParagraphs = useMemo(() => {
    if (!activeStory) return [];
    return activeStory.paragraphs.filter((paragraph) => {
      const matchesSearch =
        !searchQuery.trim() ||
        paragraph.text.toLowerCase().includes(searchQuery.toLowerCase());
      const matchesCharacter =
        filterCharId === "all" || paragraph.characterId === filterCharId;
      return matchesSearch && matchesCharacter;
    });
  }, [activeStory?.paragraphs, searchQuery, filterCharId]);

  return (
    <>
      {/* ========================================================= */}
      {/* 2 & 3. DANH SÁCH ĐOẠN TRUYỆN: FULL SCREEN WIDTH & DẠNG TABLE */}
      {/* ========================================================= */}
      {activeStory && (
        <div className="w-full space-y-4">
          {/* Quick Raw Text Drawer (Dán toàn bộ truyện để chia đoạn) */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 shadow-xl">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <FileText className="w-4 h-4 text-amber-400" />
                <span className="text-xs sm:text-sm font-bold text-white">
                  Dán Nội Dung & Tự Động Chia Đoạn
                </span>
                <span className="text-[11px] text-slate-400 hidden sm:inline">
                  (Dựa trên dòng trống hoặc Tên nhân vật|nội dung)
                </span>
              </div>
              <button
                type="button"
                onClick={() => setShowRawInput(!showRawInput)}
                className="flex items-center gap-1 text-xs text-amber-400 hover:text-amber-300 font-medium px-2 py-1 rounded-lg hover:bg-slate-800 transition-colors"
              >
                <span>{showRawInput ? "Đóng khung nhập" : "Mở khung dán văn bản"}</span>
                {showRawInput ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
              </button>
            </div>

            {showRawInput && (
              <div className="space-y-3 pt-3 mt-3 border-t border-slate-800">
                <textarea
                  rows={6}
                  value={rawText}
                  onChange={(e) => setRawText(e.target.value)}
                  placeholder="Dán toàn bộ kịch bản truyện tại đây. Có thể nhập từng câu theo dạng Tên nhân vật|nội dung; dòng không có dấu | vẫn được chia như cũ. Giữa các đoạn có thể để dòng trống hoặc chèn thẻ [PAUSE: 2s] để thiết lập thời gian đợi trước..."
                  className="w-full bg-slate-950 border border-slate-800 focus:border-amber-500 rounded-xl p-3 text-xs sm:text-sm text-slate-200 focus:outline-none font-mono leading-relaxed resize-y"
                />
                <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2">
                  <span className="text-[11px] text-slate-400">
                    💡 Hỗ trợ tag <strong className="text-amber-400 font-mono">[PAUSE: ns]</strong> (ví dụ: <span className="text-amber-300 font-mono">[PAUSE: 2s]</span>, <span className="text-amber-300 font-mono">[PAUSE: 1.5s]</span>) — Hệ thống sẽ tự động gán vào <strong>Đợi Trước (s)</strong> của đoạn ngay phía dưới!
                  </span>
                  <button
                    type="button"
                    onClick={handleSplitFromRawText}
                    className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold shadow-md shadow-amber-500/20 transition-all shrink-0 cursor-pointer"
                  >
                    <Scissors className="w-3.5 h-3.5" />
                    <span>Tự Động Phân Chia Đoạn</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Table Toolbar: Search, Filter character, Add Paragraph, Stats */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 shadow-xl flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3 flex-1">
              {/* Search Box */}
              <div className="relative flex-1 min-w-[200px] max-w-md">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Tìm kiếm nội dung đoạn..."
                  className="w-full bg-slate-950 border border-slate-800 focus:border-amber-500 rounded-xl pl-9 pr-3 py-1.5 text-xs text-slate-200 focus:outline-none"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery("")}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-300"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {/* Filter by Character */}
              <div className="flex items-center gap-1.5 text-xs">
                <Filter className="w-3.5 h-3.5 text-slate-400" />
                <select
                  value={filterCharId}
                  onChange={(e) => setFilterCharId(e.target.value)}
                  className="bg-slate-950 border border-slate-800 focus:border-amber-500 text-xs text-slate-300 rounded-xl px-2.5 py-1.5 focus:outline-none"
                >
                  <option value="all">Tất cả nhân vật ({activeStory.paragraphs.length})</option>
                  {activeStory.characters.map((c) => {
                    const count = activeStory.paragraphs.filter((p) => p.characterId === c.id).length;
                    return (
                      <option key={c.id} value={c.id}>
                        {c.name} ({count} đoạn)
                      </option>
                    );
                  })}
                </select>
              </div>
            </div>

            {/* Right actions: Add Paragraph, Split All & Counts */}
            <div className="flex flex-wrap items-center gap-2.5 shrink-0 justify-between md:justify-end">
              <span className="text-xs text-slate-400">
                Hiển thị: <strong className="text-amber-400 font-mono">{filteredParagraphs.length}</strong> /{" "}
                <span className="font-mono">{activeStory.paragraphs.length}</span> đoạn
              </span>

              {activeStory.masterAudio && (
                <>
                  <button
                    type="button"
                    onClick={() => setShowMobilePlayer(true)}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-gradient-to-r from-amber-500/20 via-orange-500/20 to-rose-500/20 hover:from-amber-500/30 hover:to-rose-500/30 border border-amber-500/40 text-amber-300 text-xs font-bold transition-all shadow-sm"
                    title="Mở Trình Phát Di Động 9:16 (Mobile Overflow Player)"
                  >
                    <Smartphone className="w-3.5 h-3.5 text-amber-400" />
                    <span>Trình Phát 9:16</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowSrtModal(true)}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/30 text-amber-300 text-xs font-bold transition-all shadow-sm"
                    title="Tạo và xuất file phụ đề .SRT theo timeline của các đoạn truyện"
                  >
                    <FileText className="w-3.5 h-3.5 text-amber-400" />
                    <span>Xuất Phụ Đề SRT</span>
                  </button>
                </>
              )}

              <button
                type="button"
                onClick={handleSplitAllParagraphsByPunctuation}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs text-slate-300 hover:text-amber-300 font-medium transition-all shadow-sm"
                title="Tự động phân tách toàn bộ các đoạn trong truyện thành từng câu dựa theo dấu câu"
              >
                <Scissors className="w-3.5 h-3.5 text-amber-400" />
                <span>Tách Tất Cả Theo Dấu Câu</span>
              </button>

              <button
                type="button"
                onClick={() => handleAddParagraphAfter(activeStory.paragraphs.length - 1)}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/30 text-amber-400 text-xs font-bold transition-all shadow-sm"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Thêm Đoạn Mới</span>
              </button>
            </div>
          </div>

          {/* ========================================================= */}
          {/* BẢNG DANH SÁCH ĐOẠN TRUYỆN DẠNG TABLE (Requirement 3)       */}
          {/* ========================================================= */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl shadow-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="bg-slate-950/80 border-b border-slate-800 text-[11px] uppercase tracking-wider text-slate-400 font-bold select-none">
                  <tr>
                    <th scope="col" className="py-3 px-3 w-14 text-center">
                      #
                    </th>
                    <th scope="col" className="py-3 px-3 w-56 sm:w-64">
                      Nhân Vật Đọc
                    </th>
                    <th scope="col" className="py-3 px-4 min-w-[320px]">
                      Nội Dung Đoạn Văn
                    </th>
                    <th scope="col" className="py-3 px-3 w-32 text-center" title="Thời gian đợi/nghỉ (giây) trước khi bắt đầu đọc đoạn này">
                      <div className="flex items-center justify-center gap-1">
                        <Clock className="w-3.5 h-3.5 text-amber-400" />
                        <span>Đợi Trước (s)</span>
                      </div>
                    </th>
                    <th scope="col" className="py-3 px-2 w-28 text-center" title="Tốc độ đọc riêng cho đoạn này. Để trống dùng tốc độ nhân vật.">
                      <div className="flex items-center justify-center gap-1">
                        <Sliders className="w-3.5 h-3.5 text-amber-400" />
                        <span>Tốc Độ</span>
                      </div>
                    </th>
                    <th scope="col" className="py-3 px-3 w-28 text-center">
                      Thời Lượng
                    </th>
                    <th scope="col" className="py-3 px-3 w-56 text-right">
                      Thao Tác
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {filteredParagraphs.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-12 text-center text-slate-500">
                        Không tìm thấy đoạn văn nào phù hợp.
                      </td>
                    </tr>
                  ) : (
                    filteredParagraphs.map((p) => {
                      const actualIdx = activeStory.paragraphs.findIndex((item) => item.id === p.id);
                      const assignedChar =
                        activeStory.characters.find((c) => c.id === p.characterId) || activeStory.characters[0];
                      const colorConfig = getColorConfig(assignedChar?.color);
                      const isPreviewing = previewingParagraphId === p.id;
                      const isGenerating = p.status === "generating";
                      const isCompleted = p.status === "completed";

                      return (
                        <tr
                          key={p.id}
                          className={`hover:bg-slate-800/40 transition-colors ${
                            isGenerating
                              ? "bg-amber-500/5 ring-1 ring-inset ring-amber-500/30"
                              : ""
                          }`}
                        >
                          {/* STT Column */}
                          <td className="py-3 px-3 text-center align-top">
                            <span className="inline-flex w-7 h-7 rounded-lg bg-slate-950 border border-slate-800 text-slate-300 font-mono text-xs font-bold items-center justify-center">
                              #{p.index}
                            </span>
                          </td>

                          {/* Character Selector Column */}
                          <td className="py-3 px-3 align-top">
                            <div className="relative">
                              <select
                                value={p.characterId}
                                onChange={(e) => handleParagraphCharChange(p.id, e.target.value)}
                                className={`w-full text-xs font-bold rounded-xl px-2.5 py-1.5 pr-7 border focus:outline-none appearance-none cursor-pointer transition-all shadow-sm ${colorConfig.bg} ${colorConfig.text} ${colorConfig.border}`}
                                title="Chọn nhân vật đọc đoạn này"
                              >
                                {activeStory.characters.map((c) => {
                                  const voice = getCharacterVoice(voices, c);
                                  return (
                                    <option key={c.id} value={c.id} className="bg-slate-900 text-white">
                                      👤 {c.name} ({voice ? voice.name : c.voiceId.replace(/^local:/, "")})
                                    </option>
                                  );
                                })}
                              </select>
                              <ChevronDown
                                className={`w-3.5 h-3.5 absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none ${colorConfig.text}`}
                              />
                            </div>
                            <div className="mt-1 flex items-center gap-1.5 px-1 text-[10px] text-slate-500">
                              <span
                                className={`w-2 h-2 rounded-full ${colorConfig.text} bg-current`}
                              />
                              <span className="truncate">
                                {assignedChar ? `${assignedChar.speed || 1.0}x tốc độ` : ""}
                              </span>
                            </div>
                          </td>

                          {/* Textarea Content Column */}
                          <td className="py-3 px-4 align-top">
                            <div className="space-y-1">
                              <textarea
                                rows={Math.max(2, Math.min(6, Math.ceil(p.text.length / 90)))}
                                value={p.text}
                                onChange={(e) => handleParagraphTextChange(p.id, e.target.value)}
                                className="w-full bg-slate-950/70 border border-slate-800 focus:border-amber-500 rounded-xl p-2.5 text-xs sm:text-sm text-slate-200 focus:outline-none leading-relaxed resize-y font-normal"
                                placeholder="Nhập nội dung đoạn truyện..."
                              />
                              <div className="flex items-center justify-between text-[10px] text-slate-500 px-1">
                                <span>
                                  {p.text.trim().split(/\s+/).filter(Boolean).length} từ · {p.text.length} ký tự
                                </span>
                              </div>
                            </div>
                          </td>

                          {/* Wait Time / Pause Before Column */}
                          <td className="py-3 px-3 text-center align-top">
                            <div className="flex flex-col items-center justify-center gap-1 pt-1">
                              <div className="relative inline-flex items-center">
                                <input
                                  type="number"
                                  step="0.5"
                                  value={
                                    p.pauseBefore !== undefined && p.pauseBefore !== null
                                      ? p.pauseBefore
                                      : ""
                                  }
                                  onChange={(e) => handleParagraphPauseChange(p.id, e.target.value)}
                                  placeholder="0.0"
                                  className="w-16 bg-slate-950/80 border border-slate-800 focus:border-amber-500 rounded-xl px-2 py-1.5 text-xs text-center font-mono font-bold text-amber-300 focus:outline-none placeholder:text-slate-600 transition-colors"
                                  title="Thời gian chờ thêm/bớt (giây) so với khoảng nghỉ mặc định. Giá trị âm sẽ giảm thời gian nghỉ."
                                />
                                <span className="ml-1 text-[11px] font-mono text-slate-500">s</span>
                              </div>
                              <span className="text-[10px] text-slate-500 font-mono">
                                {p.pauseBefore !== undefined && p.pauseBefore !== null
                                  ? `${p.pauseBefore > 0 ? "+" : ""}${p.pauseBefore}s so với mặc định`
                                  : "Mặc định"}
                              </span>
                            </div>
                          </td>

                          {/* Speed Override Column */}
                          <td className="py-3 px-2 text-center align-top">
                            <div className="flex flex-col items-center justify-center gap-1 pt-1">
                              <div className="relative inline-flex items-center">
                                <input
                                  type="number"
                                  min="0.5"
                                  max="2.0"
                                  step="0.05"
                                  value={
                                    p.speed !== undefined && p.speed !== null
                                      ? p.speed
                                      : ""
                                  }
                                  onChange={(e) => handleParagraphSpeedChange(p.id, e.target.value)}
                                  placeholder={`${assignedChar?.speed || 1.0}`}
                                  className="w-16 bg-slate-950/80 border border-slate-800 focus:border-amber-500 rounded-xl px-2 py-1.5 text-xs text-center font-mono font-bold text-amber-300 focus:outline-none placeholder:text-slate-600 transition-colors"
                                  title={`Tốc độ đọc riêng cho đoạn này (0.5x - 2.0x). Để trống dùng tốc độ nhân vật (${assignedChar?.speed || 1.0}x)`}
                                />
                                <span className="ml-1 text-[11px] font-mono text-slate-500">x</span>
                              </div>
                              <span className="text-[10px] text-slate-500 font-mono">
                                {p.speed !== undefined && p.speed !== null
                                  ? `${p.speed}x riêng`
                                  : `NV (${assignedChar?.speed || 1.0}x)`}
                              </span>
                            </div>
                          </td>

                          {/* Duration & Status Column */}
                          <td className="py-3 px-3 text-center align-top">
                            {isGenerating && (
                              <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-500/10 border border-amber-500/30 text-amber-400 font-semibold text-[11px] animate-pulse">
                                <RefreshCw className="w-3 h-3 animate-spin" />
                                <span>Đang đọc...</span>
                              </div>
                            )}

                            {isCompleted && (
                              <div className="inline-flex flex-col items-center">
                                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 font-bold font-mono text-[11px]">
                                  <CheckCircle2 className="w-3 h-3" />
                                  <span>{p.duration ? `${p.duration}s` : "Xong"}</span>
                                </span>
                              </div>
                            )}

                            {!isGenerating && !isCompleted && (
                              <span className="text-[11px] text-slate-500">Chờ xử lý</span>
                            )}
                          </td>

                          {/* Action Buttons Column */}
                          <td className="py-3 px-3 align-top text-right">
                            <div className="flex items-center justify-end gap-1">
                              {/* Re-generate ONLY this paragraph */}
                              <button
                                type="button"
                                onClick={() => handleRegenerateSingleParagraph(p)}
                                disabled={regeneratingParaIndex === p.index || activeStory.status === "running"}
                                className="flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-semibold bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 hover:text-white border border-amber-500/30 transition-all disabled:opacity-30"
                                title="Tạo lại giọng đọc riêng cho đoạn này với tốc độ/nội dung mới (không render lại cả truyện)"
                              >
                                {regeneratingParaIndex === p.index ? (
                                  <RefreshCw className="w-3.5 h-3.5 animate-spin text-amber-400" />
                                ) : (
                                  <Sparkles className="w-3.5 h-3.5 text-amber-400" />
                                )}
                                <span className="hidden xl:inline">
                                  {regeneratingParaIndex === p.index ? "Đang tạo..." : "Tạo lại"}
                                </span>
                              </button>

                              {/* Preview paragraph */}
                              <button
                                type="button"
                                onClick={() => handlePreviewParagraph(p)}
                                disabled={isPreviewing || isGenerating}
                                className={`flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-semibold transition-all ${
                                  isPreviewing
                                    ? "bg-amber-500 text-slate-950"
                                    : "bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white"
                                }`}
                                title="Nghe thử riêng đoạn này"
                              >
                                <Volume2 className="w-3.5 h-3.5 text-amber-400" />
                                <span className="hidden sm:inline">
                                  {isPreviewing ? "Phát..." : "Nghe"}
                                </span>
                              </button>

                              {/* Copy audio paragraph */}
                              {(isCompleted || p.audioUrl) && (
                                <button
                                  type="button"
                                  onClick={() => handleCopyParagraphAudio(p)}
                                  className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-amber-400 border border-slate-700 transition-colors cursor-pointer"
                                  title={`Sao chép audio đoạn #${p.index} vào clipboard`}
                                >
                                  {copiedParagraphId === p.id ? (
                                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                                  ) : (
                                    <Copy className="w-3.5 h-3.5" />
                                  )}
                                </button>
                              )}

                              {/* Tách toàn bộ đoạn bởi dấu câu (Requirement: Tách toàn bộ đoạn bởi dấu câu) */}
                              <button
                                type="button"
                                onClick={() => handleSplitParagraphByPunctuation(actualIdx)}
                                className="p-1.5 rounded-lg hover:bg-amber-500/20 text-slate-400 hover:text-amber-300 transition-colors"
                                title="Tách toàn bộ đoạn này theo dấu câu (, . ! ? ; :)"
                              >
                                <Scissors className="w-3.5 h-3.5" />
                              </button>

                              {/* Merge next */}
                              {actualIdx < activeStory.paragraphs.length - 1 && (
                                <button
                                  type="button"
                                  onClick={() => handleMergeNext(actualIdx)}
                                  className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-white transition-colors"
                                  title="Gộp với đoạn kế tiếp"
                                >
                                  <Merge className="w-3.5 h-3.5" />
                                </button>
                              )}

                              {/* Move Up */}
                              <button
                                type="button"
                                disabled={actualIdx === 0}
                                onClick={() => handleMoveParagraph(actualIdx, "up")}
                                className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-white disabled:opacity-30 disabled:hover:bg-transparent transition-colors"
                                title="Di chuyển lên"
                              >
                                <ArrowUp className="w-3.5 h-3.5" />
                              </button>

                              {/* Move Down */}
                              <button
                                type="button"
                                disabled={actualIdx === activeStory.paragraphs.length - 1}
                                onClick={() => handleMoveParagraph(actualIdx, "down")}
                                className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-white disabled:opacity-30 disabled:hover:bg-transparent transition-colors"
                                title="Di chuyển xuống"
                              >
                                <ArrowDown className="w-3.5 h-3.5" />
                              </button>

                              {/* Add after */}
                              <button
                                type="button"
                                onClick={() => handleAddParagraphAfter(actualIdx)}
                                className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-amber-400 transition-colors"
                                title="Chèn thêm đoạn ngay sau"
                              >
                                <Plus className="w-3.5 h-3.5" />
                              </button>

                              {/* Delete */}
                              <button
                                type="button"
                                onClick={() => handleDeleteParagraph(actualIdx)}
                                className="p-1.5 rounded-lg hover:bg-rose-950/60 text-slate-400 hover:text-rose-400 transition-colors"
                                title="Xóa đoạn này"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
