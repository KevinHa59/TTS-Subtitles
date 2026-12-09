import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import type { StoryParagraph } from "../src/types/story";
import {
  remapStoryParagraphAudioFiles,
  resolveStoryParagraphAudioIndex,
} from "../server/pages/Story/storyParagraphAudioFiles";

function makeParagraph(index: number, id = `paragraph-${index}`): StoryParagraph {
  return {
    id,
    index,
    characterId: "narrator",
    text: `Sentence ${index}`,
    status: "completed",
    audioUrl: `/api/stories/story/paragraph-audio/${index}`,
  };
}

test("remaps generated audio and source files when paragraph indexes shift", (context) => {
  const audioDirectory = fs.mkdtempSync(
    path.join(os.tmpdir(), "story-paragraph-audio-"),
  );
  context.after(() => fs.rmSync(audioDirectory, { recursive: true, force: true }));

  fs.writeFileSync(path.join(audioDirectory, "para_1.wav"), "first");
  fs.writeFileSync(path.join(audioDirectory, "para_2.wav"), "deleted");
  fs.writeFileSync(path.join(audioDirectory, "para_3.wav"), "third-final");
  fs.writeFileSync(
    path.join(audioDirectory, "para_3.source.wav"),
    "third-source",
  );
  fs.writeFileSync(path.join(audioDirectory, "para_4.wav"), "fourth");

  remapStoryParagraphAudioFiles(
    audioDirectory,
    [1, 2, 3, 4].map((index) => makeParagraph(index)),
    [
      makeParagraph(1, "paragraph-1"),
      makeParagraph(2, "paragraph-3"),
      makeParagraph(3, "paragraph-4"),
    ],
  );

  assert.equal(
    fs.readFileSync(path.join(audioDirectory, "para_1.wav"), "utf8"),
    "first",
  );
  assert.equal(
    fs.readFileSync(path.join(audioDirectory, "para_2.wav"), "utf8"),
    "third-final",
  );
  assert.equal(
    fs.readFileSync(path.join(audioDirectory, "para_2.source.wav"), "utf8"),
    "third-source",
  );
  assert.equal(
    fs.readFileSync(path.join(audioDirectory, "para_3.wav"), "utf8"),
    "fourth",
  );
  assert.equal(fs.existsSync(path.join(audioDirectory, "para_4.wav")), false);
});

test("resolves a shifted paragraph by stable ID before and after files are saved", () => {
  const oldParagraphs = [1, 2, 3].map((index) => makeParagraph(index));
  const newParagraphs = [
    makeParagraph(1, "paragraph-1"),
    makeParagraph(2, "paragraph-3"),
  ];

  assert.equal(resolveStoryParagraphAudioIndex(oldParagraphs, 2, "paragraph-3"), 3);
  assert.equal(resolveStoryParagraphAudioIndex(newParagraphs, 2, "paragraph-3"), 2);
  assert.equal(resolveStoryParagraphAudioIndex(oldParagraphs, 2, "missing"), undefined);
});
