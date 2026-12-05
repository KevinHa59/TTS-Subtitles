import { useState } from "react";
import SubtitleTranslationSetupModal from "../../SubtitleTranslationSetupModal";
import SubtitleEditorView from "./SubtitleEditorView";

export default function SubtitleEditorPage() {
  const [showSetupModal, setShowSetupModal] = useState(false);

  return (
    <>
      <SubtitleEditorView onOpenSetup={() => setShowSetupModal(true)} />
      <SubtitleTranslationSetupModal
        open={showSetupModal}
        onClose={() => setShowSetupModal(false)}
      />
    </>
  );
}
