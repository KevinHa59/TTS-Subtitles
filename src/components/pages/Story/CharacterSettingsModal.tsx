import {
  useEffect,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
} from "react";
import { Clock, Plus, Trash2, Users, Volume2, X } from "lucide-react";
import { useOptionalStoryPageContext } from "./StoryContext";
import {
  BADGE_COLORS,
  getCharacterVoice,
  getColorConfig,
} from "./storyCharacterUtils";
import type { VoiceOption } from "./storyCharacterUtils";
import type { Story, StoryCharacter } from "../../../types/story";

interface CharacterSettingsModalProps {
  isOpen?: boolean;
  activeStory?: Story | null;
  setActiveStory?: Dispatch<SetStateAction<Story | null>>;
  voices?: VoiceOption[];
  onClose?: () => void;
  onSave?: () => Promise<void>;
  onNotify?: (text: string, type?: "success" | "error" | "info") => void;
}

export default function CharacterSettingsModal(
  props: CharacterSettingsModalProps = {},
) {
  const pageContext = useOptionalStoryPageContext();
  const activeStory =
    props.activeStory !== undefined
      ? props.activeStory
      : pageContext?.activeStory ?? null;
  const setActiveStory = props.setActiveStory ?? pageContext?.setActiveStory;
  const voices = props.voices ?? pageContext?.voices;
  const isOpen =
    props.isOpen ?? pageContext?.showCharacterModal ?? false;
  const handleClose =
    props.onClose ?? (() => pageContext?.setShowCharacterModal(false));
  const handleSaveStory = props.onSave ?? pageContext?.handleSaveStory;
  const showToast = props.onNotify ?? pageContext?.showToast;

  if (
    !setActiveStory ||
    !voices ||
    !handleSaveStory ||
    !showToast ||
    (!props.onClose && !pageContext?.setShowCharacterModal)
  ) {
    throw new Error(
      "CharacterSettingsModal requires StoryPageContext or editor callbacks",
    );
  }

  const [previewingCharId, setPreviewingCharId] = useState<string | null>(null);
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(
    () => () => {
      previewAudioRef.current?.pause();
    },
    [],
  );

  const handleAddCharacter = () => {
    if (!activeStory) return;
    const colorIndex = activeStory.characters.length % BADGE_COLORS.length;
    const voiceIndex = activeStory.characters.length % voices.length;
    const newCharacter: StoryCharacter = {
      id: `char_${Date.now()}_${Math.random().toString(36).substring(2, 5)}`,
      name: `Nhân vật ${String.fromCharCode(65 + activeStory.characters.length)}`,
      voiceId:
        voices[voiceIndex]?.modelId ||
        voices[0]?.modelId ||
        "local:hoaimy-vietnamese-vi-medium-ljkjhi",
      speakerId: voices[voiceIndex]?.speakerId,
      speed: 1,
      color: BADGE_COLORS[colorIndex].value,
    };
    setActiveStory({
      ...activeStory,
      characters: [...activeStory.characters, newCharacter],
    });
  };

  const handleUpdateCharacter = (
    id: string,
    updates: Partial<StoryCharacter>,
  ) => {
    if (!activeStory) return;
    const character = activeStory.characters.find((item) => item.id === id);
    const voiceConfigurationChanged =
      character !== undefined &&
      ((updates.voiceId !== undefined &&
        updates.voiceId !== character.voiceId) ||
        (updates.speakerId !== undefined &&
          updates.speakerId !== character.speakerId) ||
        (updates.speed !== undefined && updates.speed !== character.speed));
    const assignedParagraphsNeedUpdate =
      voiceConfigurationChanged &&
      activeStory.paragraphs.some((paragraph) => paragraph.characterId === id);
    setActiveStory({
      ...activeStory,
      status:
        assignedParagraphsNeedUpdate && activeStory.status === "completed"
          ? "idle"
          : activeStory.status,
      masterAudio: assignedParagraphsNeedUpdate
        ? undefined
        : activeStory.masterAudio,
      characters: activeStory.characters.map((character) =>
        character.id === id ? { ...character, ...updates } : character,
      ),
      paragraphs: voiceConfigurationChanged
        ? activeStory.paragraphs.map((paragraph) =>
            paragraph.characterId === id
              ? {
                  ...paragraph,
                  status: "pending",
                  audioUrl: undefined,
                  duration: undefined,
                }
              : paragraph,
          )
        : activeStory.paragraphs,
    });
  };

  const handleDeleteCharacter = (id: string) => {
    if (!activeStory) return;
    if (activeStory.characters.length <= 1) {
      showToast("Truyện phải có ít nhất 1 nhân vật hoặc người kể chuyện.", "error");
      return;
    }
    const fallbackCharacterId =
      activeStory.characters.find((character) => character.id !== id)?.id ||
      activeStory.characters[0].id;
    const hasAssignedParagraphs = activeStory.paragraphs.some(
      (paragraph) => paragraph.characterId === id,
    );
    setActiveStory({
      ...activeStory,
      status:
        hasAssignedParagraphs && activeStory.status === "completed"
          ? "idle"
          : activeStory.status,
      masterAudio: hasAssignedParagraphs
        ? undefined
        : activeStory.masterAudio,
      characters: activeStory.characters.filter(
        (character) => character.id !== id,
      ),
      paragraphs: activeStory.paragraphs.map((paragraph) =>
        paragraph.characterId === id
          ? {
              ...paragraph,
              characterId: fallbackCharacterId,
              status: "pending",
              audioUrl: undefined,
              duration: undefined,
            }
          : paragraph,
      ),
    });
  };

  const handlePreviewVoice = async (character: StoryCharacter) => {
    if (previewAudioRef.current) previewAudioRef.current.pause();
    setPreviewingCharId(character.id);
    try {
      const sample = `Xin chào! Tôi là ${character.name}, đọc với giọng này.`;
      const response = await fetch(
        `/api/stories/${activeStory?.id || "temp"}/preview-paragraph`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            text: sample,
            voiceId: character.voiceId,
            speakerId: character.speakerId,
            speed: character.speed,
          }),
        },
      );
      if (!response.ok) throw new Error("Không thể tạo giọng nghe thử.");
      const audio = new Audio(URL.createObjectURL(await response.blob()));
      previewAudioRef.current = audio;
      audio.onended = () => setPreviewingCharId(null);
      audio.onerror = () => setPreviewingCharId(null);
      await audio.play();
    } catch (error: unknown) {
      setPreviewingCharId(null);
      showToast(
        "Lỗi nghe thử giọng: " +
          (error instanceof Error ? error.message : String(error)),
        "error",
      );
    }
  };

  const handleBulkAssign = (characterId: string) => {
    if (!activeStory) return;
    const character = activeStory.characters.find(
      (item) => item.id === characterId,
    );
    const hasChangedAssignments = activeStory.paragraphs.some(
      (paragraph) => paragraph.characterId !== characterId,
    );
    setActiveStory({
      ...activeStory,
      status:
        hasChangedAssignments && activeStory.status === "completed"
          ? "idle"
          : activeStory.status,
      masterAudio: hasChangedAssignments
        ? undefined
        : activeStory.masterAudio,
      paragraphs: activeStory.paragraphs.map((paragraph) => ({
        ...paragraph,
        characterId,
        status: "pending",
        audioUrl: undefined,
        duration: undefined,
      })),
    });
    showToast(
      `Đã gán toàn bộ các đoạn cho: ${character?.name || "Nhân vật"}`,
      "info",
    );
  };

  return (
    <>
      {isOpen && activeStory && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-slate-950/80 backdrop-blur-md animate-fadeIn">
          <div className="bg-slate-900 border border-slate-800 rounded-3xl max-w-4xl w-full max-h-[90vh] flex flex-col shadow-2xl overflow-hidden relative text-slate-200">
            {/* Modal Header */}
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-800 bg-slate-950/60">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-amber-500/10 text-amber-400 border border-amber-500/20 flex items-center justify-center">
                  <Users className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-white">
                    Thiết Lập Nhân Vật & Giọng Đọc Truyện
                  </h3>
                  <p className="text-xs text-slate-400">
                    Cấu hình mô hình giọng Piper TTS, tốc độ đọc và khoảng nghỉ giữa các đoạn
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleAddCharacter}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold shadow-md shadow-amber-500/20 transition-all"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Thêm Nhân Vật</span>
                </button>
                <button
                  type="button"
                  onClick={handleClose}
                  className="p-1.5 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Modal Body: Scrollable Table of Characters */}
            <div className="p-6 overflow-y-auto space-y-6 flex-1">
              {/* TABLE QUẢN LÝ NHÂN VẬT (Requirement 2: dạng TABLE) */}
              <div className="border border-slate-800 rounded-2xl overflow-hidden bg-slate-950 shadow-inner">
                <table className="w-full text-left text-xs border-collapse">
                  <thead className="bg-slate-900/90 border-b border-slate-800 text-[11px] uppercase tracking-wider text-slate-400 font-bold">
                    <tr>
                      <th scope="col" className="py-3 px-3 w-28">
                        Màu Sắc
                      </th>
                      <th scope="col" className="py-3 px-3 w-44">
                        Tên Nhân Vật
                      </th>
                      <th scope="col" className="py-3 px-3">
                        Mô Hình Giọng Đọc (Piper TTS)
                      </th>
                      <th scope="col" className="py-3 px-3 w-44 text-center">
                        Tốc Độ Đọc
                      </th>
                      <th scope="col" className="py-3 px-3 w-28 text-right">
                        Thao Tác
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60">
                    {activeStory.characters.map((char) => {
                      const colorConfig = getColorConfig(char.color);
                      const isPreviewing = previewingCharId === char.id;

                      return (
                        <tr key={char.id} className="hover:bg-slate-900/40 transition-colors">
                          {/* Color Selector */}
                          <td className="py-3 px-3">
                            <div className="flex items-center gap-2">
                              <span
                                className={`w-3.5 h-3.5 rounded-full shrink-0 ring-2 ${colorConfig.ring} bg-current ${colorConfig.text}`}
                              />
                              <select
                                value={char.color || "amber"}
                                onChange={(e) => handleUpdateCharacter(char.id, { color: e.target.value })}
                                className="bg-slate-900 border border-slate-700 text-xs text-slate-200 rounded-lg px-2 py-1 focus:outline-none"
                              >
                                {BADGE_COLORS.map((c) => (
                                  <option key={c.value} value={c.value}>
                                    {c.label}
                                  </option>
                                ))}
                              </select>
                            </div>
                          </td>

                          {/* Character Name */}
                          <td className="py-3 px-3">
                            <input
                              type="text"
                              value={char.name}
                              onChange={(e) => handleUpdateCharacter(char.id, { name: e.target.value })}
                              className="w-full bg-slate-900 border border-slate-700 focus:border-amber-500 rounded-lg px-2.5 py-1 text-xs font-bold text-white focus:outline-none"
                              placeholder="Tên nhân vật..."
                            />
                          </td>

                          {/* Voice Model Selection */}
                          <td className="py-3 px-3">
                            <select
                              value={getCharacterVoice(voices, char)?.id || char.voiceId}
                              onChange={(e) => {
                                const voice = voices.find((item) => item.id === e.target.value);
                                if (voice) {
                                  handleUpdateCharacter(char.id, {
                                    voiceId: voice.id || voice.modelId,
                                    speakerId: voice.speakerId,
                                  });
                                }
                              }}
                              className="w-full bg-slate-900 border border-slate-700 text-xs text-amber-300 font-medium rounded-lg px-2.5 py-1.5 focus:outline-none focus:ring-1 focus:ring-amber-500"
                            >
                              <optgroup label="✨ VieNeu-TTS v3 Turbo (48 kHz)">
                                {voices
                                  .filter((v) => v.id.startsWith("vieneu:") || v.engine === "vieneu")
                                  .map((v) => (
                                    <option key={v.id} value={v.id}>
                                      {v.name} ({v.tag})
                                    </option>
                                  ))}
                              </optgroup>
                              {voices.some((v) => v.id.startsWith("supertonic:") || v.engine === "supertonic") && (
                                <optgroup label="🔊 Supertonic 3 (Đa ngôn ngữ)">
                                  {voices
                                    .filter((v) => v.id.startsWith("supertonic:") || v.engine === "supertonic")
                                    .map((v) => (
                                      <option key={v.id} value={v.id}>
                                        {v.name} ({v.tag})
                                      </option>
                                    ))}
                                </optgroup>
                              )}
                              <optgroup label="🎙️ Piper TTS (100% Offline)">
                                {voices
                                  .filter(
                                    (v) =>
                                      !v.id.startsWith("vieneu:") &&
                                      v.engine !== "vieneu" &&
                                      !v.id.startsWith("supertonic:") &&
                                      v.engine !== "supertonic",
                                  )
                                  .map((v) => (
                                    <option key={v.id} value={v.id}>
                                      {v.name} ({v.tag})
                                    </option>
                                  ))}
                              </optgroup>
                            </select>
                          </td>

                          {/* Speed Slider */}
                          <td className="py-3 px-3">
                            <div className="flex items-center gap-2">
                              <input
                                type="range"
                                min="0.6"
                                max="1.8"
                                step="0.05"
                                value={char.speed || 1.0}
                                onChange={(e) => handleUpdateCharacter(char.id, { speed: parseFloat(e.target.value) })}
                                className="w-full accent-amber-500 cursor-pointer h-1.5 bg-slate-800 rounded-lg"
                              />
                              <span className="font-mono text-amber-400 font-bold text-xs w-10 text-right shrink-0">
                                {(char.speed || 1.0).toFixed(2)}x
                              </span>
                            </div>
                          </td>

                          {/* Action Buttons: Preview & Delete */}
                          <td className="py-3 px-3 text-right">
                            <div className="flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => handlePreviewVoice(char)}
                                disabled={isPreviewing}
                                className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition-all"
                                title="Nghe thử giọng nhân vật"
                              >
                                <Volume2 className={`w-3.5 h-3.5 text-amber-400 ${isPreviewing ? "animate-pulse" : ""}`} />
                              </button>

                              {activeStory.characters.length > 1 && (
                                <button
                                  type="button"
                                  onClick={() => handleDeleteCharacter(char.id)}
                                  className="p-1.5 rounded-lg hover:bg-rose-950/60 text-slate-500 hover:text-rose-400 transition-colors"
                                  title="Xóa nhân vật này"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* KHU VỰC THIẾT LẬP KHOẢNG NGHỈ GIỮA CÁC ĐOẠN (Requirement 1) */}
              <div className="bg-slate-950 border border-slate-800 rounded-2xl p-4 sm:p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <h4 className="text-xs font-bold text-white uppercase tracking-wider flex items-center gap-1.5">
                      <Clock className="w-4 h-4 text-orange-400" />
                      <span>Khoảng Nghỉ Giữa Các Đoạn (Gap Silence)</span>
                    </h4>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      Thời gian im lặng (miligiây) được chèn vào giữa các đoạn khi ghép file Master
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="number"
                      min="0"
                      max="3000"
                      step="50"
                      value={activeStory.gapMs ?? 300}
                      onChange={(e) => setActiveStory({ ...activeStory, gapMs: parseInt(e.target.value) || 0 })}
                      className="w-20 bg-slate-900 border border-slate-700 focus:border-amber-500 rounded-xl px-2 py-1 text-xs text-amber-400 font-mono font-bold text-center focus:outline-none"
                    />
                    <span className="text-xs text-slate-400">ms</span>
                  </div>
                </div>

                <input
                  type="range"
                  min="0"
                  max="2000"
                  step="50"
                  value={activeStory.gapMs ?? 300}
                  onChange={(e) => setActiveStory({ ...activeStory, gapMs: parseInt(e.target.value) || 0 })}
                  className="w-full accent-amber-500 cursor-pointer h-2 bg-slate-800 rounded-lg"
                />

                <div className="flex justify-between text-[10px] text-slate-500">
                  <span>0 ms (Liền mạch)</span>
                  <span className="text-amber-400 font-semibold">300 ms (Mặc định chuẩn)</span>
                  <span>1000 ms (Chậm rãi)</span>
                </div>
              </div>

              {/* Bulk Assign Action */}
              <div className="bg-slate-950 border border-slate-800 rounded-2xl p-4 space-y-2">
                <label className="text-xs font-bold text-slate-300 block">
                  Gán nhanh toàn bộ các đoạn trong truyện cho nhân vật:
                </label>
                <div className="flex flex-wrap gap-2">
                  {activeStory.characters.map((c) => {
                    const cfg = getColorConfig(c.color);
                    return (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => handleBulkAssign(c.id)}
                        className={`px-3 py-1.5 rounded-xl text-xs font-medium border transition-all ${cfg.bg} ${cfg.text} ${cfg.border} hover:opacity-80 shadow-sm`}
                        title={`Gán toàn bộ đoạn cho ${c.name}`}
                      >
                        {c.name}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Modal Footer */}
            <div className="flex items-center justify-end gap-3 px-6 py-4 border-t border-slate-800 bg-slate-950/60">
              <button
                type="button"
                onClick={handleClose}
                className="px-5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-300 hover:text-white transition-colors"
              >
                Đóng
              </button>
              <button
                type="button"
                onClick={() => {
                  handleSaveStory();
                  handleClose();
                }}
                className="px-6 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold shadow-lg shadow-amber-500/20 transition-all"
              >
                Lưu & Áp Dụng
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
