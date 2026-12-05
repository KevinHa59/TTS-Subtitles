import assert from "node:assert/strict";
import { test } from "node:test";
import {
  chunkSupertonicText,
  encodePcm16Wav,
  getSupertonicStatus,
  isSupertonicVoiceReady,
  preprocessSupertonicText,
} from "../utils/supertonicManager";

test("preprocessSupertonicText normalizes Vietnamese text and wraps language token", () => {
  const out = preprocessSupertonicText("Xin chào <laugh> — test , ok", "vi");
  assert.ok(out.startsWith("<vi>"));
  assert.ok(out.endsWith(".</vi>"));
  assert.ok(out.includes("<laugh>"));
  assert.ok(out.includes("test, ok"));
  assert.equal(out, out.normalize("NFKD"));
});

test("preprocessSupertonicText falls back to <na> for unsupported language codes", () => {
  const out = preprocessSupertonicText("Hello world.", "xx");
  assert.equal(out, "<na>Hello world.</na>");
});

test("chunkSupertonicText splits multi-sentence text within maxLen", () => {
  const text =
    "Câu thứ nhất rất ngắn. Câu thứ hai cũng ngắn gọn thôi. Câu thứ ba để kiểm tra việc tách đoạn văn bản.";
  const chunks = chunkSupertonicText(text, 50);
  assert.ok(chunks.length >= 2);
  for (const chunk of chunks) {
    assert.ok(chunk.length <= 60);
  }
});

test("encodePcm16Wav writes valid 44100Hz mono RIFF header and clamped PCM", () => {
  const samples = new Float32Array([0, 1.5, -1.5, 0.5]);
  const wav = encodePcm16Wav(samples, 44100);
  assert.equal(wav.toString("ascii", 0, 4), "RIFF");
  assert.equal(wav.toString("ascii", 8, 12), "WAVE");
  assert.equal(wav.readUInt32LE(24), 44100);
  assert.equal(wav.readUInt16LE(22), 1);
  assert.equal(wav.readUInt16LE(34), 16);
  assert.equal(wav.length, 44 + samples.length * 2);
  assert.equal(wav.readInt16LE(44), 0);
  assert.equal(wav.readInt16LE(46), 32767);
  assert.equal(wav.readInt16LE(48), -32767);
});

test("getSupertonicStatus exposes all 10 voices cleanly", () => {
  const status = getSupertonicStatus();
  assert.equal(status.totalVoiceCount, 10);
  assert.equal(status.voices.length, 10);
  assert.equal(status.engine.id, "supertonic-3-core");
  assert.equal(typeof isSupertonicVoiceReady("supertonic:F1"), "boolean");
});
