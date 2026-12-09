import { randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

export interface TimelineAudioSource {
  filePath: string;
  startTime: number;
  endTime: number;
  sourceStartTime: number;
  sourceEndTime: number;
  volume: number;
  playbackRate: number;
}

function formatFilterNumber(value: number) {
  return value.toFixed(6).replace(/\.?0+$/, "");
}

function runFfmpeg(
  ffmpegPath: string,
  args: string[],
  signal?: AbortSignal,
): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException("Tạo master audio đã dừng.", "AbortError"));
      return;
    }
    let stderr = "";
    const process = spawn(ffmpegPath, args, {
      stdio: ["ignore", "ignore", "pipe"],
    });
    const handleAbort = () => {
      process.kill();
    };
    signal?.addEventListener("abort", handleAbort, { once: true });
    const cleanup = () => signal?.removeEventListener("abort", handleAbort);

    process.stderr.setEncoding("utf8");
    process.stderr.on("data", (chunk: string) => {
      stderr = `${stderr}${chunk}`.slice(-16_000);
    });
    process.once("error", (error) => {
      cleanup();
      reject(
        signal?.aborted
          ? new DOMException("Tạo master audio đã dừng.", "AbortError")
          : error,
      );
    });
    process.once("close", (code) => {
      cleanup();
      if (signal?.aborted) {
        reject(new DOMException("Tạo master audio đã dừng.", "AbortError"));
        return;
      }
      if (code === 0) {
        resolve();
      } else {
        reject(
          new Error(
            stderr.trim() || `FFmpeg exited with code ${code ?? "unknown"}.`,
          ),
        );
      }
    });
  });
}

export async function renderTimelineMasterAudio(
  ffmpegPath: string,
  sources: TimelineAudioSource[],
  duration: number,
  outputPath: string,
  signal?: AbortSignal,
) {
  if (sources.length === 0) {
    throw new Error("Timeline không có audio để tạo master.");
  }
  if (!Number.isFinite(duration) || duration <= 0) {
    throw new Error("Thời lượng timeline không hợp lệ.");
  }

  const directory = path.dirname(outputPath);
  const runId = randomUUID();
  const filterPath = path.join(directory, `timeline-master-${runId}.txt`);
  const temporaryOutputPath = path.join(
    directory,
    `timeline-master-${runId}.mp3`,
  );
  const filters = sources.map((source, index) => {
    const delayMs = Math.round(
      source.startTime * source.playbackRate * 1000,
    );
    const sourceLabel = `[${index}:a]`;
    const outputLabel = `[audio${index}]`;
    const tempoFilter =
      source.playbackRate === 1
        ? ""
        : `,atempo=${formatFilterNumber(source.playbackRate)}`;
    return `${sourceLabel}atrim=start=${formatFilterNumber(source.sourceStartTime)}:end=${formatFilterNumber(source.sourceEndTime)},asetpts=PTS-STARTPTS,volume=${formatFilterNumber(source.volume)},adelay=delays=${delayMs}:all=1${tempoFilter},asetpts=PTS-STARTPTS${outputLabel}`;
  });
  const audioLabels = sources.map((_, index) => `[audio${index}]`).join("");
  filters.push(
    `${audioLabels}amix=inputs=${sources.length}:duration=longest:dropout_transition=0:normalize=0,apad=whole_dur=${formatFilterNumber(duration)},atrim=duration=${formatFilterNumber(duration)}[out]`,
  );

  const args = ["-hide_banner", "-y", "-loglevel", "error"];
  for (const source of sources) {
    args.push("-i", source.filePath);
  }
  args.push(
    "-filter_complex_script",
    filterPath,
    "-map",
    "[out]",
    "-vn",
    "-c:a",
    "libmp3lame",
    "-b:a",
    "192k",
    "-ar",
    "44100",
    "-ac",
    "2",
    temporaryOutputPath,
  );

  try {
    await fs.promises.mkdir(directory, { recursive: true });
    await fs.promises.writeFile(filterPath, filters.join(";\n"), "utf8");
    await runFfmpeg(ffmpegPath, args, signal);
    if (signal?.aborted) {
      throw new DOMException("Tạo master audio đã dừng.", "AbortError");
    }
    const outputStats = await fs.promises.stat(temporaryOutputPath);
    if (outputStats.size === 0) {
      throw new Error("FFmpeg tạo master audio rỗng.");
    }

    await fs.promises.rm(outputPath, { force: true });
    await fs.promises.rename(temporaryOutputPath, outputPath);
    return await fs.promises.stat(outputPath);
  } finally {
    await fs.promises.rm(filterPath, { force: true });
    await fs.promises.rm(temporaryOutputPath, { force: true });
  }
}
