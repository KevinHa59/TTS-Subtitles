import assert from "node:assert/strict";
import { test } from "node:test";
import type {
  StoryChapter,
  StoryVideoEditorSettings,
} from "../src/types/story";
import {
  cloneStoryVideoEditorSettings,
  seedMissingChapterVideoEditorSettings,
} from "../server/pages/Story/storyChapterSettings";

function makeSettings(backgroundScale: number): StoryVideoEditorSettings {
  return {
    previewRatio: "16:9",
    layers: [
      {
        id: "title",
        type: "text",
        label: "Title",
        x: 0,
        y: 0,
        text: "Chapter title",
      },
    ],
    backgroundScale,
    backgroundImage: null,
    videoEffects: [],
  };
}

test("chapter preview settings are copied independently", () => {
  const original = makeSettings(1);
  const chapterSettings = cloneStoryVideoEditorSettings(original);
  assert.ok(chapterSettings);
  chapterSettings.layers[0].text = "Chapter 2 title";

  assert.equal(original.layers[0].text, "Chapter title");
  assert.equal(chapterSettings.layers[0].text, "Chapter 2 title");
});

test("legacy chapters without settings inherit the active preview settings", () => {
  const existingSettings = makeSettings(2);
  const chapters: StoryChapter[] = [
    { id: "one", number: 1, title: "One", paragraphs: [] },
    {
      id: "two",
      number: 2,
      title: "Two",
      paragraphs: [],
      videoEditorSettings: makeSettings(3),
    },
  ];

  assert.equal(
    seedMissingChapterVideoEditorSettings(chapters, existingSettings),
    true,
  );
  assert.deepEqual(chapters[0].videoEditorSettings, existingSettings);
  assert.equal(chapters[1].videoEditorSettings?.backgroundScale, 3);
  chapters[0].videoEditorSettings!.layers[0].text = "Changed";
  assert.equal(existingSettings.layers[0].text, "Chapter title");
});
