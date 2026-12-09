import assert from "node:assert/strict";
import { test } from "node:test";
import type {
  StoryChapter,
  StoryVideoEditorSettings,
} from "../src/types/story";
import {
  createLocalStoryVideoEditorProfile,
  createStoryVideoEditorTemplate,
  createTemplateStoryVideoEditorProfile,
  getStoryChapterVideoEditorSettings,
  resolveStoryVideoEditorProfile,
} from "../server/pages/Story/storyVideoEditorTemplates";

function makeSettings(
  previewRatio: "16:9" | "9:16" = "16:9",
): StoryVideoEditorSettings {
  return {
    previewRatio,
    layers: [
      {
        id: "title",
        type: "text",
        label: "Title",
        x: 0.5,
        y: 0.2,
        text: "Chapter title",
        textStyle: {
          fontFamily: "Arial",
          fontSize: 64,
          bold: true,
          italic: false,
          underline: false,
          color: "#ffffff",
          textOutlineSize: 0,
          textOutlineColor: "#000000",
          backgroundColor: "#000000",
          backgroundAlpha: 0,
          backgroundRadius: 0,
          backgroundBlur: 0,
          paddingX: 0,
          paddingY: 0,
          outlineSize: 0,
          outlineStyle: "none",
          outlineColor: "#000000",
          outlineEndColor: "#000000",
          align: "center",
          rotation: 0,
        },
      },
    ],
    backgroundScale: 1,
    backgroundImage: null,
    videoEffects: [],
  };
}

test("template profiles share visual settings while retaining chapter text", () => {
  const chapterSettings = makeSettings();
  const template = createStoryVideoEditorTemplate(chapterSettings);
  const profile = createTemplateStoryVideoEditorProfile(chapterSettings);
  template.layers[0].x = 0.25;
  template.layers[0].textStyle!.fontSize = 80;

  const resolved = resolveStoryVideoEditorProfile(profile, template, "16:9");
  assert.ok(resolved);
  assert.equal(resolved.layers[0].x, 0.25);
  assert.equal(resolved.layers[0].textStyle?.fontSize, 80);
  assert.equal(resolved.layers[0].text, "Chapter title");
  assert.equal(template.layers[0].text, "");
  assert.equal(chapterSettings.layers[0].text, "Chapter title");
});

test("detaching a synced profile isolates later chapter edits", () => {
  const settings = makeSettings("9:16");
  const template = createStoryVideoEditorTemplate(settings);
  const linkedProfile = createTemplateStoryVideoEditorProfile(settings);
  const localProfile = createLocalStoryVideoEditorProfile(
    resolveStoryVideoEditorProfile(linkedProfile, template, "9:16")!,
  );
  assert.equal(localProfile.mode, "local");
  if (localProfile.mode !== "local") return;
  localProfile.settings.layers[0].x = 0.75;

  assert.equal(template.layers[0].x, 0.5);
  assert.equal(settings.layers[0].x, 0.5);
});

test("existing chapter settings can seed a separate ratio profile", () => {
  const chapter: StoryChapter = {
    id: "chapter-1",
    number: 1,
    title: "Chapter 1",
    paragraphs: [],
    videoEditorSettings: makeSettings("16:9"),
  };
  const settings = getStoryChapterVideoEditorSettings(
    chapter,
    "9:16",
    {},
  );

  assert.equal(settings?.previewRatio, "9:16");
  assert.equal(settings?.layers[0].x, chapter.videoEditorSettings?.layers[0].x);
});
