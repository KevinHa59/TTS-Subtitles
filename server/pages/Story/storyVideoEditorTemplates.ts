import type {
  StoryChapter,
  StoryVideoEditorProfile,
  StoryVideoEditorProfiles,
  StoryVideoEditorRatio,
  StoryVideoEditorSettings,
} from "../../../src/types/story";

export function cloneStoryVideoEditorProfiles(
  profiles?: StoryVideoEditorProfiles,
): StoryVideoEditorProfiles | undefined {
  return profiles ? structuredClone(profiles) : undefined;
}

export function createStoryVideoEditorTemplate(
  settings: StoryVideoEditorSettings,
): StoryVideoEditorSettings {
  return {
    ...structuredClone(settings),
    layers: settings.layers.map((layer) =>
      layer.type === "text" ? { ...layer, text: "" } : { ...layer },
    ),
  };
}

export function createTemplateStoryVideoEditorProfile(
  settings: StoryVideoEditorSettings,
): StoryVideoEditorProfile {
  return {
    mode: "template",
    textContent: Object.fromEntries(
      settings.layers
        .filter((layer) => layer.type === "text")
        .map((layer) => [layer.id, layer.text]),
    ),
  };
}

export function resolveStoryVideoEditorProfile(
  profile: StoryVideoEditorProfile | undefined,
  template: StoryVideoEditorSettings | undefined,
  ratio: StoryVideoEditorRatio,
): StoryVideoEditorSettings | undefined {
  if (!profile) return undefined;
  if (profile.mode === "local") {
    return structuredClone(profile.settings);
  }
  if (!template) return undefined;

  return {
    ...structuredClone(template),
    previewRatio: ratio,
    layers: template.layers.map((layer) =>
      layer.type === "text"
        ? { ...layer, text: profile.textContent[layer.id] ?? "" }
        : { ...layer },
    ),
  };
}

export function getStoryChapterVideoEditorSettings(
  chapter: StoryChapter,
  ratio: StoryVideoEditorRatio,
  templates: Partial<Record<StoryVideoEditorRatio, StoryVideoEditorSettings>>,
  fallbackSettings?: StoryVideoEditorSettings,
): StoryVideoEditorSettings | undefined {
  const resolved = resolveStoryVideoEditorProfile(
    chapter.videoEditorProfiles?.[ratio],
    templates[ratio],
    ratio,
  );
  if (resolved) return resolved;

  const legacySettings = chapter.videoEditorSettings ?? fallbackSettings;
  if (!legacySettings) return undefined;
  return {
    ...structuredClone(legacySettings),
    previewRatio: ratio,
  };
}

export function createLocalStoryVideoEditorProfile(
  settings: StoryVideoEditorSettings,
): StoryVideoEditorProfile {
  return { mode: "local", settings: structuredClone(settings) };
}
