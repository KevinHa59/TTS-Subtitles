import assert from "node:assert/strict";
import test from "node:test";
import {
  matchRawSrtBlocksToVideos,
  parseRawSrtBlocks,
} from "../src/utils/rawSrtImport";

test("parses named SRT blocks from OCR Raw SRT text", () => {
  assert.deepEqual(parseRawSrtBlocks(
    "061.srt\n\n1\n00:00:00,208 --> 00:00:01,292\nFirst subtitle\n\n062.srt\n\n1\n00:00:01,875 --> 00:00:03,041\nSecond subtitle",
  ), [
    {
      fileName: "061.srt",
      content: "1\n00:00:00,208 --> 00:00:01,292\nFirst subtitle",
    },
    {
      fileName: "062.srt",
      content: "1\n00:00:01,875 --> 00:00:03,041\nSecond subtitle",
    },
  ]);
});

test("matches by filename stem and skips unmatched, ambiguous, or duplicate entries", () => {
  const result = matchRawSrtBlocksToVideos(
    [
      { fileName: "061.srt", content: "first" },
      { fileName: "missing.srt", content: "unmatched" },
      { fileName: "duplicate.srt", content: "ambiguous" },
      { fileName: "061.SRT", content: "duplicate import" },
    ],
    [
      { id: "job-61", name: "061.mp4" },
      { id: "duplicate-a", name: "duplicate.mkv" },
      { id: "duplicate-b", name: "duplicate.mov" },
    ],
  );

  assert.deepEqual(result, {
    matched: [{ fileName: "061.srt", content: "first", videoId: "job-61" }],
    skipped: ["missing.srt", "duplicate.srt", "061.SRT"],
  });
});

test("does not interpret ordinary SRT entries as filename headers", () => {
  assert.deepEqual(parseRawSrtBlocks(
    "1\n00:00:00,000 --> 00:00:01,000\nA line ending in .srt\n\n2\n00:00:01,000 --> 00:00:02,000\nAnother cue",
  ), []);
});
