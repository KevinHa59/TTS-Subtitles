import type {
  StoryChapter,
  StoryVideoEditorSettings,
} from "../../../src/types/story";

export function cloneStoryVideoEditorSettings(
  settings?: StoryVideoEditorSettings,
) {
  return settings ? structuredClone(settings) : undefined;
}

export function seedMissingChapterVideoEditorSettings(
  chapters: StoryChapter[],
  activeSettings?: StoryVideoEditorSettings,
) {
  if (!activeSettings) return false;

  let changed = false;
  for (const chapter of chapters) {
    if (chapter.videoEditorSettings) continue;
    chapter.videoEditorSettings = cloneStoryVideoEditorSettings(activeSettings);
    changed = true;
  }
  return changed;
}
