import { useCallback, useEffect, useState } from "react";
import { Alert } from "@mui/material";
import SubtitleTranslationSetupModal from "../../SubtitleTranslationSetupModal";
import VoiceCloneView from "./VoiceCloneView";

export default function VoiceClonePage() {
  const [voices, setVoices] = useState([]);
  const [recipes, setRecipes] = useState([]);
  const [voiceError, setVoiceError] = useState("");
  const [recipeError, setRecipeError] = useState("");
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
      return;
    }

    try {
      const recipeResponse = await fetch("/api/voice-blend/recipes");
      const recipeData = await recipeResponse.json();
      if (
        !recipeResponse.ok ||
        !recipeData.success ||
        !Array.isArray(recipeData.recipes)
      ) {
        throw new Error(recipeData.error || "Không thể tải công thức giọng.");
      }
      setRecipes(recipeData.recipes);
      setRecipeError("");
    } catch (error) {
      setRecipeError(
        error instanceof Error
          ? error.message
          : "Không thể tải công thức giọng.",
      );
    }
  }, []);

  useEffect(() => {
    void loadVoices();
  }, [loadVoices]);

  const selectedVoice =
    voices.find((voice) => voice.hasLocalFile) || voices[0];
  const recipeVoices = recipes.map((recipe) => {
    const sourceVoice = recipe.sourceVoice;
    const sourceIsAvailable = voices.some(
      (voice) =>
        voice.modelId === sourceVoice.modelId &&
        voice.speakerId === sourceVoice.speakerId &&
        voice.hasLocalFile,
    );
    return {
      id: `blend-recipe:${recipe.id}`,
      modelId: sourceVoice.modelId,
      speakerId: sourceVoice.speakerId,
      name: `${recipe.name} (Công thức)`,
      hasLocalFile: sourceIsAvailable,
      recipeId: recipe.id,
      datasetVoiceName: recipe.name,
    };
  });

  return (
    <>
      {voiceError && <Alert severity="error">{voiceError}</Alert>}
      {recipeError && <Alert severity="warning">{recipeError}</Alert>}
      <VoiceCloneView
        onVoiceInstalled={loadVoices}
        onOpenSetup={() => setShowSetupModal(true)}
        voices={[...recipeVoices, ...voices]}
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
