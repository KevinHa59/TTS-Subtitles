import { useCallback, useEffect, useRef, useState } from "react";
import { DEFAULT_PRESETS } from "../../App/constants.js";
import { copyAudioToClipboard } from "../../../utils/clipboardAudio";
import SingleTtsTab from "./SingleTtsTab";

const DEFAULT_TEXT =
  "Xin chào! Đây là Piper TTS Studio - hệ thống tổng hợp giọng đọc tiếng Việt tự nhiên 100% Offline, hỗ trợ nhiều giọng đọc và đồng bộ timeline phụ đề.";

const FALLBACK_VOICE = {
  id: "local:hoaimy-vietnamese-vi-medium-ljkjhi",
  modelId: "local:hoaimy-vietnamese-vi-medium-ljkjhi",
  name: "Hoài My (Khuyên Dùng)",
  tag: "Nữ · Miền Bắc · Chuẩn & Truyền cảm (Offline)",
  gender: "female",
};

function getProjectPresets() {
  try {
    const saved = localStorage.getItem("hoaimy_project_presets");
    if (saved) {
      const parsed = JSON.parse(saved);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return [
          ...DEFAULT_PRESETS,
          ...parsed.filter((preset) => !preset.isDefault),
        ];
      }
    }
  } catch {
    // Keep the built-in preset available if stored settings are invalid.
  }
  return DEFAULT_PRESETS;
}

export default function SingleTtsPage() {
  const [voices, setVoices] = useState([]);
  const [voiceError, setVoiceError] = useState("");
  const [selectedVoiceId, setSelectedVoiceId] = useState(FALLBACK_VOICE.id);
  const [singleText, setSingleText] = useState(DEFAULT_TEXT);
  const [singleSpeed, setSingleSpeed] = useState(1);
  const [singleSilence, setSingleSilence] = useState(0.2);
  const [singleClean, setSingleClean] = useState(false);
  const [singleAudioUrl, setSingleAudioUrl] = useState(null);
  const [singleIsLoading, setSingleIsLoading] = useState(false);
  const [synthesisError, setSynthesisError] = useState("");
  const [copiedSingleAudio, setCopiedSingleAudio] = useState(false);
  const [projectPresets] = useState(getProjectPresets);
  const [selectedPresetId, setSelectedPresetId] = useState(
    DEFAULT_PRESETS[0]?.id ?? "",
  );
  const singleAudioRef = useRef(null);
  const audioUrlRef = useRef(null);

  const loadVoices = useCallback(async () => {
    try {
      const response = await fetch("/api/voices");
      const data = await response.json();
      if (!response.ok) {
        throw new Error(
          data.error || `Không thể tải danh sách giọng (HTTP ${response.status}).`,
        );
      }
      if (!Array.isArray(data.voices)) {
        throw new Error("Máy chủ trả về danh sách giọng không hợp lệ.");
      }

      setVoices(data.voices);
      setVoiceError("");
    } catch (reason) {
      setVoiceError(reason instanceof Error ? reason.message : String(reason));
    }
  }, []);

  useEffect(() => {
    void loadVoices();
  }, [loadVoices]);

  useEffect(
    () => () => {
      if (audioUrlRef.current) URL.revokeObjectURL(audioUrlRef.current);
    },
    [],
  );

  const selectedVoice =
    voices.find((voice) => voice.id === selectedVoiceId) ??
    voices[0] ??
    FALLBACK_VOICE;

  const handleApplyPreset = (presetId) => {
    const preset = projectPresets.find((item) => item.id === presetId);
    if (!preset) return;

    setSelectedPresetId(preset.id);
    setSelectedVoiceId(preset.voiceId);
    if (Number.isFinite(preset.minSpeed) && Number.isFinite(preset.maxSpeed)) {
      setSingleSpeed(
        Math.min(1.8, Math.max(0.6, (preset.minSpeed + preset.maxSpeed) / 2)),
      );
    }
  };

  const handleSingleSynthesize = async () => {
    if (!singleText.trim()) return;

    setSingleIsLoading(true);
    setSynthesisError("");
    try {
      const response = await fetch("/api/tts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: singleText.trim(),
          model: selectedVoice.modelId,
          speakerId: selectedVoice.speakerId,
          speed: singleSpeed,
          sentenceSilence: singleSilence,
          format: "mp3",
          clean: singleClean,
          normalizeNumbers: true,
          customReplacements: [],
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || `Tạo giọng đọc thất bại (HTTP ${response.status}).`);
      }
      if (typeof data.audioBase64 !== "string") {
        throw new Error("Máy chủ không trả về audio hợp lệ.");
      }

      const bytes = Uint8Array.from(atob(data.audioBase64), (character) =>
        character.charCodeAt(0),
      );
      const audioUrl = URL.createObjectURL(
        new Blob([bytes], { type: data.mimeType || "audio/mpeg" }),
      );
      if (audioUrlRef.current) URL.revokeObjectURL(audioUrlRef.current);
      audioUrlRef.current = audioUrl;
      setSingleAudioUrl(audioUrl);

      window.setTimeout(() => {
        const audio = singleAudioRef.current;
        if (!audio) return;
        audio.src = audioUrl;
        void audio.play().catch((reason) => {
          if (reason?.name !== "NotAllowedError") {
            setSynthesisError(
              reason instanceof Error ? reason.message : String(reason),
            );
          }
        });
      }, 50);
    } catch (reason) {
      setSynthesisError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setSingleIsLoading(false);
    }
  };

  const handleCopySingleAudio = async () => {
    if (!singleAudioUrl) return;

    try {
      const result = await copyAudioToClipboard(singleAudioUrl);
      if (!result.success) {
        setSynthesisError(result.message);
        return;
      }

      setCopiedSingleAudio(true);
      window.setTimeout(() => setCopiedSingleAudio(false), 2500);
    } catch (reason) {
      setSynthesisError(reason instanceof Error ? reason.message : String(reason));
    }
  };

  return (
    <>
      {voiceError && (
        <div
          role="alert"
          className="m-4 flex items-center justify-between gap-3 border border-rose-700 bg-rose-950/50 px-3 py-2 text-xs text-rose-200"
        >
          <span>Không thể tải danh sách giọng đọc: {voiceError}</span>
          <button
            type="button"
            onClick={() => void loadVoices()}
            className="shrink-0 font-semibold underline"
          >
            Thử lại
          </button>
        </div>
      )}
      <SingleTtsTab
        copiedSingleAudio={copiedSingleAudio}
        handleApplyPreset={handleApplyPreset}
        handleCopySingleAudio={handleCopySingleAudio}
        handleSelectVoice={(voice) => setSelectedVoiceId(voice.id)}
        handleSingleSynthesize={handleSingleSynthesize}
        projectPresets={projectPresets}
        selectedPresetId={selectedPresetId}
        selectedVoice={selectedVoice}
        setSingleClean={setSingleClean}
        setSingleSilence={setSingleSilence}
        setSingleSpeed={setSingleSpeed}
        setSingleText={setSingleText}
        showPresetManagerButton={false}
        singleAudioRef={singleAudioRef}
        singleAudioUrl={singleAudioUrl}
        singleClean={singleClean}
        singleFormat="mp3"
        singleIsLoading={singleIsLoading}
        singleSilence={singleSilence}
        singleSpeed={singleSpeed}
        singleText={singleText}
        standalone
        synthesisError={synthesisError}
        voices={voices}
      />
    </>
  );
}
