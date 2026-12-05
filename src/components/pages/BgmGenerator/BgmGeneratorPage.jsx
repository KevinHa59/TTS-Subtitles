import { useCallback, useEffect, useState } from "react";
import { Alert, Button, Stack } from "@mui/material";
import SubtitleTranslationSetupModal from "../../SubtitleTranslationSetupModal";
import BgmGeneratorTab from "./BgmGeneratorTab";

export default function BgmGeneratorPage() {
  const [voices, setVoices] = useState([]);
  const [voiceError, setVoiceError] = useState("");
  const [showSetupModal, setShowSetupModal] = useState(false);

  const loadVoices = useCallback(async () => {
    try {
      const response = await fetch("/api/voices");
      if (!response.ok) {
        throw new Error(`Không tải được danh sách giọng đọc (HTTP ${response.status}).`);
      }

      const data = await response.json();
      if (!Array.isArray(data.voices)) {
        throw new Error(data.error || "Phản hồi danh sách giọng đọc không hợp lệ.");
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

  return (
    <>
      {voiceError && (
        <Stack sx={{ p: 2 }}>
          <Alert
            severity="error"
            action={
              <Button color="inherit" size="small" onClick={() => void loadVoices()}>
                Thử lại
              </Button>
            }
          >
            Không thể tải danh sách giọng đọc: {voiceError}
          </Alert>
        </Stack>
      )}
      <BgmGeneratorTab
        voices={voices}
        onOpenSetup={() => setShowSetupModal(true)}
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
