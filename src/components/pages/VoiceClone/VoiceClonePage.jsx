import { useCallback, useEffect, useState } from "react";
import { Alert } from "@mui/material";
import SubtitleTranslationSetupModal from "../../SubtitleTranslationSetupModal";
import VoiceCloneView from "./VoiceCloneView";

export default function VoiceClonePage() {
  const [voices, setVoices] = useState([]);
  const [voiceError, setVoiceError] = useState("");
  const [showSetupModal, setShowSetupModal] = useState(false);

  const loadVoices = useCallback(async () => {
    try {
      const response = await fetch("/api/voices");
      const data = await response.json();
      if (!response.ok || !Array.isArray(data.voices)) {
        throw new Error(data.error || "Không thể tải danh sách giọng đọc.");
      }

      setVoices(data.voices);
      setVoiceError("");
    } catch (error) {
      setVoiceError(
        error instanceof Error
          ? error.message
          : "Không thể tải danh sách giọng đọc.",
      );
    }
  }, []);

  useEffect(() => {
    void loadVoices();
  }, [loadVoices]);

  const selectedVoice =
    voices.find((voice) => voice.hasLocalFile) || voices[0];

  return (
    <>
      {voiceError && <Alert severity="error">{voiceError}</Alert>}
      <VoiceCloneView
        onVoiceInstalled={loadVoices}
        onOpenSetup={() => setShowSetupModal(true)}
        voices={voices}
        selectedVoice={selectedVoice}
      />
      <SubtitleTranslationSetupModal
        open={showSetupModal}
        onClose={() => {
          setShowSetupModal(false);
          void loadVoices();
        }}
        onVoicesChanged={loadVoices}
      />
    </>
  );
}
