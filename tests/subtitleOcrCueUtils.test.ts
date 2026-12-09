import assert from "node:assert/strict";
import test from "node:test";
import { applyCueGroupAction, type EditableSubtitleCue } from "../src/components/pages/SubtitleOcr/subtitleOcrCueUtils";

const cues: EditableSubtitleCue[] = [
  { startTime: 0, endTime: 1, text: "First", translatedText: "Một" },
  { startTime: 1.2, endTime: 2, text: "Second", translatedText: "Hai" },
  { startTime: 2.2, endTime: 3, text: "Third", translatedText: "Ba" },
  { startTime: 3.2, endTime: 4, text: "Fourth", translatedText: "Bốn" },
];

test("merge keeps the first cue content and extends it to the last selected end time", () => {
  assert.deepEqual(applyCueGroupAction(cues, [1, 2], "merge"), [
    cues[0],
    { ...cues[1], endTime: cues[2].endTime },
    cues[3],
  ]);
});

test("merge uses the chosen cue's content while keeping the group's full time range", () => {
  assert.deepEqual(applyCueGroupAction(cues, [1, 2], "merge", 2), [
    cues[0],
    {
      ...cues[2],
      startTime: cues[1].startTime,
      endTime: cues[2].endTime,
    },
    cues[3],
  ]);
});

test("join combines selected cue text and translations in order", () => {
  assert.deepEqual(applyCueGroupAction(cues, [1, 2], "join"), [
    cues[0],
    {
      ...cues[1],
      endTime: cues[2].endTime,
      text: "Second Third",
      translatedText: "Hai Ba",
    },
    cues[3],
  ]);
});

test("delete removes every selected cue", () => {
  assert.deepEqual(applyCueGroupAction(cues, [0, 2], "delete"), [cues[1], cues[3]]);
});

test("merge and join leave a single selected cue unchanged", () => {
  assert.equal(applyCueGroupAction(cues, [1], "merge"), cues);
  assert.equal(applyCueGroupAction(cues, [1], "join"), cues);
});
