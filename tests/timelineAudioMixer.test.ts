import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { renderTimelineMasterAudio } from "../server/pages/Story/timelineAudioMixer";

const ffmpegPath = process.env.FFMPEG_PATH ?? "ffmpeg";
const ffprobePath =
  process.env.FFPROBE_PATH ??
  (path.isAbsolute(ffmpegPath)
    ? path.join(
        path.dirname(ffmpegPath),
        process.platform === "win32" ? "ffprobe.exe" : "ffprobe",
      )
    : process.platform === "win32"
      ? "ffprobe.exe"
      : "ffprobe");
const hasFfmpeg = spawnSync(ffmpegPath, ["-version"], {
  stdio: "ignore",
}).status === 0;
const hasFfprobe = spawnSync(ffprobePath, ["-version"], {
  stdio: "ignore",
}).status === 0;

test(
  "renders a delayed master at its requested duration for normal and adjusted playback rates",
  { skip: !hasFfmpeg || !hasFfprobe },
  async () => {
    const directory = await mkdtemp(
      path.join(os.tmpdir(), "timeline-audio-mixer-"),
    );
    try {
      const sourcePath = path.join(directory, "source.wav");
      const outputPath = path.join(directory, "master.mp3");
      const sourceResult = spawnSync(
        ffmpegPath,
        [
          "-hide_banner",
          "-y",
          "-loglevel",
          "error",
          "-f",
          "lavfi",
          "-i",
          "sine=frequency=440:duration=1",
          sourcePath,
        ],
        { encoding: "utf8" },
      );
      assert.equal(
        sourceResult.status,
        0,
        sourceResult.stderr || "Could not create test audio.",
      );

      await renderTimelineMasterAudio(
        ffmpegPath,
        [
          {
            filePath: sourcePath,
            startTime: 2,
            endTime: 2.5,
            sourceStartTime: 0,
            sourceEndTime: 0.5,
            volume: 1,
            playbackRate: 1,
          },
          {
            filePath: sourcePath,
            startTime: 3,
            endTime: 3.5,
            sourceStartTime: 0,
            sourceEndTime: 0.65,
            volume: 1,
            playbackRate: 1.3,
          },
        ],
        5,
        outputPath,
      );

      const probeResult = spawnSync(
        ffprobePath,
        [
          "-v",
          "error",
          "-show_entries",
          "format=duration",
          "-of",
          "default=noprint_wrappers=1:nokey=1",
          outputPath,
        ],
        { encoding: "utf8" },
      );
      assert.equal(
        probeResult.status,
        0,
        probeResult.stderr || "Could not inspect rendered test audio.",
      );
      const duration = Number(probeResult.stdout.trim());
      assert.ok(
        Math.abs(duration - 5) < 0.1,
        `Expected a 5-second master, got ${duration} seconds.`,
      );
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  },
);
