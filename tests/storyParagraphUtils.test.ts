import assert from "node:assert/strict";
import { test } from "node:test";
import type { StoryParagraph } from "../src/types/story";
import { removeStoryParagraphs } from "../src/components/pages/Story/storyParagraphUtils";

function makeGeneratedParagraph(index: number): StoryParagraph {
  return {
    id: `paragraph-${index}`,
    index,
    characterId: "narrator",
    text: `Sentence ${index}`,
    status: "completed",
    audioUrl: `/api/stories/story/paragraph-audio/${index}?chapterId=chapter-1&t=${index}`,
    duration: index,
    voiceEffectPresetId: "effect",
    voiceEffectSettings: { amount: 0.5 },
  };
}

test("deleting a paragraph preserves following audio and shifts its URL index", () => {
  const paragraphs = [1, 2, 3, 4].map(makeGeneratedParagraph);
  const remaining = removeStoryParagraphs(paragraphs, ["paragraph-2"]);

  assert.deepEqual(
    remaining.map(({ id, index }) => ({ id, index })),
    [
      { id: "paragraph-1", index: 1 },
      { id: "paragraph-3", index: 2 },
      { id: "paragraph-4", index: 3 },
    ],
  );
  assert.deepEqual(
    remaining.map((paragraph) => paragraph.audioUrl),
    [
      "/api/stories/story/paragraph-audio/1?chapterId=chapter-1&t=1&paragraphId=paragraph-1",
      "/api/stories/story/paragraph-audio/2?chapterId=chapter-1&t=3&paragraphId=paragraph-3",
      "/api/stories/story/paragraph-audio/3?chapterId=chapter-1&t=4&paragraphId=paragraph-4",
    ],
  );
  assert.deepEqual(
    remaining.map((paragraph) => paragraph.status),
    ["completed", "completed", "completed"],
  );
  assert.deepEqual(
    remaining.map((paragraph) => paragraph.duration),
    [1, 3, 4],
  );
});

test("deleting multiple paragraphs keeps and reindexes all remaining audio", () => {
  const paragraphs = [1, 2, 3, 4, 5].map(makeGeneratedParagraph);
  const remaining = removeStoryParagraphs(paragraphs, [
    "paragraph-2",
    "paragraph-4",
  ]);

  assert.equal(
    remaining[1].audioUrl,
    "/api/stories/story/paragraph-audio/2?chapterId=chapter-1&t=3&paragraphId=paragraph-3",
  );
  assert.equal(
    remaining[2].audioUrl,
    "/api/stories/story/paragraph-audio/3?chapterId=chapter-1&t=5&paragraphId=paragraph-5",
  );
  assert.deepEqual(
    remaining.map((paragraph) => paragraph.status),
    ["completed", "completed", "completed"],
  );
});
