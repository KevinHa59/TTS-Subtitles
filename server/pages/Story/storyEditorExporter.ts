import { spawn, type ChildProcess } from "child_process";
import fs from "fs";

export type StoryEditorExportKind = "audio" | "video";
export type StoryEditorAudioFormat = "mp3" | "wav";

export interface StoryEditorExportJob {
  id: string;
  storyId: string;
  kind: StoryEditorExportKind;
  status: "processing" | "completed" | "failed" | "cancelled";
  progress: number;
  encodedSeconds?: number;
  message: string;
  encoder?: string;
  outputPath: string;
  filename: string;
  error?: string;
  fileSizeBytes?: number;
  createdAt: number;
}

export const storyEditorExportJobs = new Map<string, StoryEditorExportJob>();

interface BaseExportOptions {
  jobId: string;
  storyId: string;
  sourcePath: string;
  outputPath: string;
  filename: string;
  duration: number;
  ffmpegPath: string;
}

interface FfmpegAttempt {
  encoder: string;
  label: string;
  hardware: boolean;
  args: string[];
}

interface StoryEditorFrameUploadOptions extends BaseExportOptions {
  audioPath: string;
  frameFormat: "ivf" | "mjpeg";
  width: number;
  height: number;
  frameRate: number;
  frameCount: number;
  useGpu: boolean;
}

const storyEditorFrameUploads = new Map<
  string,
  StoryEditorFrameUploadOptions
>();
const activeFfmpegProcesses = new Map<string, ChildProcess>();
const ffmpegCleanupPaths = new Map<string, string>();

function createJob(
  options: BaseExportOptions,
  kind: StoryEditorExportKind,
  message: string,
) {
  const job: StoryEditorExportJob = {
    id: options.jobId,
    storyId: options.storyId,
    kind,
    status: "processing",
    progress: 0,
    message,
    outputPath: options.outputPath,
    filename: options.filename,
    createdAt: Date.now(),
  };
  storyEditorExportJobs.set(job.id, job);
  return job;
}

function runFfmpeg(
  job: StoryEditorExportJob,
  ffmpegPath: string,
  attempts: FfmpegAttempt[],
  duration: number,
  cleanupPath?: string,
) {
  let attemptIndex = 0;
  if (cleanupPath) ffmpegCleanupPaths.set(job.id, cleanupPath);

  const cleanupSource = () => {
    if (cleanupPath) {
      ffmpegCleanupPaths.delete(job.id);
      void fs.promises.rm(cleanupPath, { force: true });
    }
  };
  const failJob = (error: string) => {
    if (job.status === "cancelled") return;
    job.status = "failed";
    job.error = error;
    job.message = "Xuất tệp thất bại.";
    cleanupSource();
  };
  const runAttempt = () => {
    if (job.status === "cancelled") {
      cleanupSource();
      return;
    }
    const attempt = attempts[attemptIndex];
    job.encoder = attempt.encoder;
    job.error = undefined;
    job.encodedSeconds = 0;
    job.progress = 0;
    job.message = attempt.hardware
      ? `Đang mã hóa video bằng ${attempt.label} (GPU)…`
      : job.kind === "video"
        ? "Đang mã hóa video bằng CPU (libx264)…"
        : "Đang mã hóa audio bằng CPU…";
    let outputBuffer = "";
    let errorOutput = "";
    let progressSeconds = 0;
    let settled = false;
    const child = spawn(ffmpegPath, attempt.args, {
      stdio: ["ignore", "pipe", "pipe"],
    });
    activeFfmpegProcesses.set(job.id, child);

    const updateProgress = (line: string) => {
      const separator = line.indexOf("=");
      if (separator < 0) return;
      const key = line.slice(0, separator);
      const value = line.slice(separator + 1);
      if (key === "out_time_us" || key === "out_time_ms") {
        const parsed = Number(value);
        if (Number.isFinite(parsed)) progressSeconds = parsed / 1_000_000;
      } else if (key === "out_time") {
        const parts = value.split(":").map(Number);
        if (parts.length === 3 && parts.every(Number.isFinite)) {
          progressSeconds = parts[0] * 3600 + parts[1] * 60 + parts[2];
        }
      } else if (key === "progress" && value === "end") {
        progressSeconds = duration;
      }

      if (duration > 0) {
        job.encodedSeconds = progressSeconds;
        job.progress = Math.max(
          job.progress,
          Math.min(99, Math.floor((progressSeconds / duration) * 100)),
        );
      }
    };

    const retryOrFail = (error: string) => {
      if (settled) return;
      settled = true;
      if (job.status === "cancelled") {
        cleanupSource();
        return;
      }
      if (attemptIndex + 1 >= attempts.length) {
        failJob(error);
        return;
      }
      const nextAttempt = attempts[attemptIndex + 1];
      job.message = attempt.hardware
        ? `${attempt.label} không khả dụng; đang thử ${nextAttempt.label}…`
        : `Đang thử encoder dự phòng ${nextAttempt.label}…`;
      attemptIndex += 1;
      void fs.promises
        .rm(job.outputPath, { force: true })
        .then(runAttempt)
        .catch((cleanupError: unknown) => {
          failJob(
            cleanupError instanceof Error
              ? cleanupError.message
              : "Không thể dọn tệp mã hóa chưa hoàn tất.",
          );
        });
    };

    child.stdout.on("data", (chunk: Buffer) => {
      outputBuffer += chunk.toString();
      const lines = outputBuffer.split(/\r?\n/);
      outputBuffer = lines.pop() ?? "";
      lines.forEach(updateProgress);
    });
    child.stderr.on("data", (chunk: Buffer) => {
      errorOutput = `${errorOutput}${chunk.toString()}`.slice(-8000);
    });

    child.once("error", (error) => {
      if (activeFfmpegProcesses.get(job.id) === child) {
        activeFfmpegProcesses.delete(job.id);
      }
      retryOrFail(error.message);
    });
    child.once("close", (code) => {
      if (activeFfmpegProcesses.get(job.id) === child) {
        activeFfmpegProcesses.delete(job.id);
      }
      if (job.status === "cancelled") {
        cleanupSource();
        void fs.promises.rm(job.outputPath, { force: true });
        return;
      }
      if (code !== 0) {
        retryOrFail(errorOutput.trim() || `FFmpeg kết thúc với mã ${code}.`);
        return;
      }
      if (settled) return;
      settled = true;
      cleanupSource();
      void fs.promises
        .stat(job.outputPath)
        .then((stats) => {
          if (job.status === "cancelled") {
            return fs.promises.rm(job.outputPath, { force: true });
          }
          if (stats.size === 0) throw new Error("Tệp xuất không có dữ liệu.");
          job.fileSizeBytes = stats.size;
          job.encodedSeconds = duration;
          job.progress = 100;
          job.status = "completed";
          job.message =
            job.kind === "video" && attempt.hardware
              ? `Xuất tệp hoàn tất bằng ${attempt.label} (GPU).`
              : job.kind === "video"
                ? "Xuất tệp hoàn tất bằng CPU (libx264)."
                : "Xuất audio hoàn tất.";
        })
        .catch((error: unknown) => {
          failJob(
            error instanceof Error ? error.message : "Không đọc được tệp xuất.",
          );
        });
    });
  };

  runAttempt();
}

export function startStoryEditorVideoExport(
  options: BaseExportOptions & {
    width: number;
    height: number;
    useGpu: boolean;
  },
) {
  const job = createJob(options, "video", "Đang mã hóa video MP4…");
  const commonArgs = [
    "-hide_banner",
    "-y",
    "-i",
    options.sourcePath,
    "-vf",
    `scale=${options.width}:${options.height}:flags=lanczos`,
  ];
  const attempts: FfmpegAttempt[] = [];
  if (options.useGpu) {
    attempts.push(
      {
        encoder: "h264_nvenc",
        label: "NVIDIA NVENC",
        hardware: true,
        args: [
          ...commonArgs,
          "-c:v",
          "h264_nvenc",
          "-preset",
          "p4",
          "-cq",
          "20",
          "-b:v",
          "0",
          "-pix_fmt",
          "yuv420p",
        ],
      },
      {
        encoder: "h264_qsv",
        label: "Intel Quick Sync",
        hardware: true,
        args: [
          ...commonArgs,
          "-c:v",
          "h264_qsv",
          "-preset",
          "veryfast",
          "-global_quality",
          "22",
          "-pix_fmt",
          "yuv420p",
        ],
      },
      {
        encoder: "h264_amf",
        label: "AMD AMF",
        hardware: true,
        args: [
          ...commonArgs,
          "-c:v",
          "h264_amf",
          "-quality",
          "quality",
          "-rc",
          "cqp",
          "-qp_i",
          "20",
          "-qp_p",
          "22",
          "-pix_fmt",
          "yuv420p",
        ],
      },
    );
  }
  attempts.push({
    encoder: "libx264",
    label: "CPU",
    hardware: false,
    args: [
      ...commonArgs,
      "-c:v",
      "libx264",
      "-preset",
      "fast",
      "-crf",
      "20",
      "-pix_fmt",
      "yuv420p",
    ],
  });
  for (const attempt of attempts) {
    attempt.args.push(
      "-c:a",
      "aac",
      "-b:a",
      "192k",
      "-movflags",
      "+faststart",
      "-progress",
      "pipe:1",
      "-nostats",
      options.outputPath,
    );
  }
  runFfmpeg(
    job,
    options.ffmpegPath,
    attempts,
    options.duration,
    options.sourcePath,
  );
  return job;
}

export async function createStoryEditorFrameUpload(
  options: StoryEditorFrameUploadOptions,
) {
  const job = createJob(options, "video", "Đang dựng các khung hình…");
  await fs.promises.writeFile(options.sourcePath, Buffer.alloc(0));
  storyEditorFrameUploads.set(job.id, options);
  return job;
}

export async function appendStoryEditorFrameChunk(
  jobId: string,
  chunk: Buffer,
) {
  const options = storyEditorFrameUploads.get(jobId);
  if (!options) throw new Error("Không tìm thấy phiên tải khung hình.");
  if (chunk.length === 0) throw new Error("Gói khung hình tải lên bị trống.");
  const { size } = await fs.promises.stat(options.sourcePath);
  if (size + chunk.length > 8 * 1024 * 1024 * 1024) {
    throw new Error("Dữ liệu khung hình vượt quá giới hạn 8 GB.");
  }
  await fs.promises.appendFile(options.sourcePath, chunk);
}

export async function cancelStoryEditorFrameUpload(jobId: string) {
  const options = storyEditorFrameUploads.get(jobId);
  if (!options) return;
  storyEditorFrameUploads.delete(jobId);
  const job = storyEditorExportJobs.get(jobId);
  if (job?.status === "processing") {
    job.status = "cancelled";
    job.message = "Đã dừng xuất.";
  }
  await fs.promises.rm(options.sourcePath, { force: true });
}

export async function cancelStoryEditorExport(jobId: string) {
  const job = storyEditorExportJobs.get(jobId);
  if (!job || job.status !== "processing") return;
  job.status = "cancelled";
  job.message = "Đã dừng xuất.";
  await cancelStoryEditorFrameUpload(jobId);
  const child = activeFfmpegProcesses.get(jobId);
  if (child) {
    child.kill();
    return;
  }
  const cleanupPath = ffmpegCleanupPaths.get(jobId);
  if (cleanupPath) {
    ffmpegCleanupPaths.delete(jobId);
    await fs.promises.rm(cleanupPath, { force: true });
  }
  await fs.promises.rm(job.outputPath, { force: true });
}

export async function clearStoryEditorExports(
  storyId: string,
  exportDirectory: string,
): Promise<boolean> {
  const jobs = [...storyEditorExportJobs.values()].filter(
    (job) => job.storyId === storyId,
  );
  if (
    jobs.some(
      (job) =>
        job.status === "processing" || activeFfmpegProcesses.has(job.id),
    )
  ) {
    return false;
  }

  for (const job of jobs) {
    const frameUpload = storyEditorFrameUploads.get(job.id);
    storyEditorFrameUploads.delete(job.id);
    const cleanupPath = ffmpegCleanupPaths.get(job.id);
    ffmpegCleanupPaths.delete(job.id);
    await Promise.all(
      [job.outputPath, frameUpload?.sourcePath, cleanupPath]
        .filter((filePath): filePath is string => Boolean(filePath))
        .map((filePath) => fs.promises.rm(filePath, { force: true })),
    );
    storyEditorExportJobs.delete(job.id);
  }

  await fs.promises.rm(exportDirectory, { recursive: true, force: true });
  return true;
}

export async function finishStoryEditorFrameUpload(jobId: string) {
  const options = storyEditorFrameUploads.get(jobId);
  if (!options) throw new Error("Không tìm thấy phiên tải khung hình.");
  const stats = await fs.promises.stat(options.sourcePath);
  if (stats.size === 0) throw new Error("Không có dữ liệu khung hình để mã hóa.");
  storyEditorFrameUploads.delete(jobId);

  const frameInputArgs =
    options.frameFormat === "ivf"
      ? ["-f", "ivf", "-i", options.sourcePath]
      : [
          "-framerate",
          String(options.frameRate),
          "-f",
          "image2pipe",
          "-vcodec",
          "mjpeg",
          "-i",
          options.sourcePath,
        ];
  const commonArgs = [
    "-hide_banner",
    "-y",
    ...frameInputArgs,
    "-i",
    options.audioPath,
    "-map",
    "0:v:0",
    "-map",
    "1:a:0",
    "-r",
    String(options.frameRate),
    "-frames:v",
    String(options.frameCount),
    "-t",
    String(options.duration),
  ];
  const qsvDecodeArgs =
    options.frameFormat === "ivf"
      ? [
          "-hide_banner",
          "-y",
          "-hwaccel",
          "qsv",
          "-hwaccel_output_format",
          "qsv",
          ...frameInputArgs,
          "-i",
          options.audioPath,
          "-map",
          "0:v:0",
          "-map",
          "1:a:0",
          "-r",
          String(options.frameRate),
          "-frames:v",
          String(options.frameCount),
          "-t",
          String(options.duration),
          "-c:v",
          "h264_qsv",
          "-preset",
          "veryfast",
          "-global_quality",
          "22",
        ]
      : null;
  const attempts: FfmpegAttempt[] = [];
  if (options.useGpu) {
    attempts.push(
      {
        encoder: "h264_nvenc",
        label: "NVIDIA NVENC",
        hardware: true,
        args: [
          ...commonArgs,
          "-c:v",
          "h264_nvenc",
          "-preset",
          "p4",
          "-cq",
          "20",
          "-b:v",
          "0",
          "-pix_fmt",
          "yuv420p",
        ],
      },
      ...(qsvDecodeArgs
        ? [
            {
              encoder: "h264_qsv",
              label: "Intel Quick Sync decode/encode",
              hardware: true,
              args: qsvDecodeArgs,
            },
          ]
        : []),
      {
        encoder: "h264_qsv",
        label: "Intel Quick Sync",
        hardware: true,
        args: [
          ...commonArgs,
          "-c:v",
          "h264_qsv",
          "-preset",
          "veryfast",
          "-global_quality",
          "22",
          "-pix_fmt",
          "yuv420p",
        ],
      },
      {
        encoder: "h264_amf",
        label: "AMD AMF",
        hardware: true,
        args: [
          ...commonArgs,
          "-c:v",
          "h264_amf",
          "-quality",
          "quality",
          "-rc",
          "cqp",
          "-qp_i",
          "20",
          "-qp_p",
          "22",
          "-pix_fmt",
          "yuv420p",
        ],
      },
    );
  }
  attempts.push({
    encoder: "libx264",
    label: "CPU",
    hardware: false,
    args: [
      ...commonArgs,
      "-c:v",
      "libx264",
      "-preset",
      "fast",
      "-crf",
      "20",
      "-pix_fmt",
      "yuv420p",
    ],
  });
  for (const attempt of attempts) {
    attempt.args.push(
      "-c:a",
      "aac",
      "-b:a",
      "192k",
      "-movflags",
      "+faststart",
      "-progress",
      "pipe:1",
      "-nostats",
      options.outputPath,
    );
  }

  const job = storyEditorExportJobs.get(jobId);
  if (!job) throw new Error("Không tìm thấy tác vụ xuất video.");
  runFfmpeg(
    job,
    options.ffmpegPath,
    attempts,
    options.duration,
    options.sourcePath,
  );
  return job;
}

export function startStoryEditorAudioExport(
  options: BaseExportOptions & { format: StoryEditorAudioFormat },
) {
  const extension = options.format;
  const job = createJob(options, "audio", `Đang xuất ${extension.toUpperCase()}…`);

  if (extension === "mp3") {
    void fs.promises
      .copyFile(options.sourcePath, options.outputPath)
      .then(() => fs.promises.stat(options.outputPath))
      .then((stats) => {
        if (job.status === "cancelled") {
          return fs.promises.rm(options.outputPath, { force: true });
        }
        job.fileSizeBytes = stats.size;
        job.progress = 100;
        job.status = "completed";
        job.message = "Xuất audio hoàn tất.";
      })
      .catch((error: unknown) => {
        if (job.status === "cancelled") return;
        job.status = "failed";
        job.error =
          error instanceof Error ? error.message : "Không thể sao chép audio.";
        job.message = "Xuất audio thất bại.";
      });
    return job;
  }

  runFfmpeg(
    job,
    options.ffmpegPath,
    [
      {
        encoder: "pcm_s16le",
        label: "CPU",
        hardware: false,
        args: [
          "-hide_banner",
          "-y",
          "-i",
          options.sourcePath,
          "-vn",
          "-c:a",
          "pcm_s16le",
          "-progress",
          "pipe:1",
          "-nostats",
          options.outputPath,
        ],
      },
    ],
    options.duration,
  );
  return job;
}
