import { useState } from "react";
import SubtitleTranslationSetupModal from "../../SubtitleTranslationSetupModal";
import SubtitleOcrView from "./SubtitleOcrView";

export default function SubtitleOcrPage() {
  const [showSetupModal, setShowSetupModal] = useState(false);

  return (
    <>
      <SubtitleOcrView onOpenSetup={() => setShowSetupModal(true)} />
      <SubtitleTranslationSetupModal
        open={showSetupModal}
        onClose={() => setShowSetupModal(false)}
      />
    </>
  );
}
