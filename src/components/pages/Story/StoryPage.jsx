import { useEffect, useState } from "react";
import { Alert } from "@mui/material";
import AudioCleanupModal from "../../AudioCleanupModal";
import StorytellingView from "./StorytellingView";

export default function StoryPage() {
  const [voices, setVoices] = useState([]);
  const [voiceError, setVoiceError] = useState("");
  const [showCleanupModal, setShowCleanupModal] = useState(false);

  useEffect(() => {
    let active = true;

    const loadVoices = async () => {
      try {
        const response = await fetch("/api/voices");
        const data = await response.json();
        if (!response.ok || !Array.isArray(data.voices)) {
          throw new Error(data.error || "Không thể tải danh sách giọng đọc.");
        }

        if (active) {
          setVoices(data.voices);
          setVoiceError("");
        }
      } catch (error) {
        if (active) {
          setVoiceError(
            error instanceof Error
              ? error.message
              : "Không thể tải danh sách giọng đọc.",
          );
        }
      }
    };

    void loadVoices();
    return () => {
      active = false;
    };
  }, []);

  return (
    <>
      {voiceError && <Alert severity="error">{voiceError}</Alert>}
      <StorytellingView
        voices={voices}
        onOpenCleanupModal={() => setShowCleanupModal(true)}
      />
      <AudioCleanupModal
        isOpen={showCleanupModal}
        onClose={() => setShowCleanupModal(false)}
      />
    </>
  );
}
