import fs from "fs";
import os from "os";
import path from "path";
import https from "https";
import {
  spawn,
  spawnSync,
  type ChildProcess,
  type ChildProcessWithoutNullStreams,
} from "child_process";

const ROOT = path.join(process.cwd(), "models", "f5-tts-vivoice");
const CHECKPOINT_PATH = path.join(ROOT, "model_last.pt");
const VOCAB_PATH = path.join(ROOT, "vocab.txt");
const RUNNER_PATH = path.join(process.cwd(), "scripts", "clean_f5_tts.py");

const ASSET_SPECS = [
  {
    id: "checkpoint",
    name: "F5-TTS Vietnamese ViVoice · model_last.pt",
    filename: "model_last.pt",
    path: CHECKPOINT_PATH,
    bytes: 1_348_597_231,
    url: "https://huggingface.co/hynt/F5-TTS-Vietnamese-ViVoice/resolve/main/model_last.pt?download=true",
  },
  {
    id: "vocab",
    name: "Vietnamese vocabulary · vocab.txt",
    filename: "vocab.txt",
    path: VOCAB_PATH,
    bytes: 11_337,
    url: "https://huggingface.co/hynt/F5-TTS-Vietnamese-ViVoice/resolve/main/config.json?download=true",
  },
] as const;

type DownloadState = {
  status: "idle" | "running" | "ready" | "error" | "cancelled";
  assetId: string | null;
  downloadedBytes: number;
  totalBytes: number;
  progressPercent: number | null;
  message: string;
  error?: string;
};

let downloadState: DownloadState = {
  status: "idle",
  assetId: null,
  downloadedBytes: 0,
  totalBytes: 0,
  progressPercent: null,
  message: "Chưa tải model F5-TTS.",
};
let downloadRequest: ReturnType<typeof https.get> | null = null;
let downloadOutput: fs.WriteStream | null = null;
let downloadCancelled = false;
let runtimeCheckedAt = 0;
let cachedRuntime: F5RuntimeState | null = null;
let inferenceQueue: Promise<void> = Promise.resolve();
let f5Worker: ChildProcessWithoutNullStreams | null = null;
let workerStopping = false;
let nextWorkerRequestId = 0;
let workerStdoutBuffer = "";
let workerStderr = "";
let workerStartupTimeout: NodeJS.Timeout | null = null;
const workerRequests = new Map<
  string,
  { resolve: (sampleRate: number) => void; reject: (error: Error) => void; timeout: NodeJS.Timeout }
>();

export type F5WorkerState = {
  status: "off" | "starting" | "running" | "stopping" | "error";
  message: string;
  device?: string;
  error?: string;
};

let workerState: F5WorkerState = {
  status: "off",
  message: "F5 TTS worker đang tắt.",
};

export type F5RuntimeState = {
  ready: boolean;
  python: string;
  message: string;
};

export type F5TtsState = {
  runtime: F5RuntimeState;
  worker: F5WorkerState;
  assets: Array<{
    id: string;
    name: string;
    filename: string;
    bytes: number;
    downloaded: boolean;
  }>;
  download: DownloadState;
};

function getPythonExecutable(): string {
  if (process.env.F5_TTS_PYTHON) return process.env.F5_TTS_PYTHON;
  const projectVenv = path.join(
    process.cwd(),
    ".venv-f5",
    process.platform === "win32" ? "Scripts" : "bin",
    process.platform === "win32" ? "python.exe" : "python",
  );
  return fs.existsSync(projectVenv) ? projectVenv : "python";
}

function getF5RuntimeState(): F5RuntimeState {
  if (cachedRuntime && Date.now() - runtimeCheckedAt < 30_000) return cachedRuntime;

  const python = getPythonExecutable();
  const result = spawnSync(
    python,
    ["-c", "import importlib.util; modules=('f5_tts','torch','soundfile'); print('f5-ready' if all(importlib.util.find_spec(name) for name in modules) else 'f5-missing')"],
    { encoding: "utf8", windowsHide: true, timeout: 5_000 },
  );
  const ready = result.status === 0 && result.stdout.trim().endsWith("f5-ready");
  cachedRuntime = {
    ready,
    python,
    message: ready
      ? "F5-TTS Python runtime đã sẵn sàng."
      : "Chưa tìm thấy F5-TTS trong Python runtime. Cài package F5-TTS và đặt F5_TTS_PYTHON nếu cần.",
  };
  runtimeCheckedAt = Date.now();
  return cachedRuntime;
}

function assetIsDownloaded(asset: (typeof ASSET_SPECS)[number]): boolean {
  try {
    const stats = fs.statSync(asset.path);
    return stats.isFile() && stats.size === asset.bytes;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return false;
    throw error;
  }
}

export function getF5TtsState(): F5TtsState {
  return {
    runtime: getF5RuntimeState(),
    worker: { ...workerState },
    assets: ASSET_SPECS.map((asset) => ({
      id: asset.id,
      name: asset.name,
      filename: asset.filename,
      bytes: asset.bytes,
      downloaded: assetIsDownloaded(asset),
    })),
    download: { ...downloadState },
  };
}

function updateDownload(patch: Partial<DownloadState>) {
  downloadState = { ...downloadState, ...patch };
}

function downloadFile(url: string, destination: string): Promise<void> {
  return new Promise((resolve, reject) => {
    let settled = false;
    let responseStream: import("http").IncomingMessage | null = null;
    let output: fs.WriteStream | null = null;
    const finish = (error?: Error) => {
      if (settled) return;
      settled = true;
      if (error) {
        responseStream?.unpipe(output || undefined);
        output?.destroy();
      }
      if (error) reject(error);
      else resolve();
    };

    const start = (target: string, redirects = 0) => {
      if (downloadCancelled) {
        finish(new Error("Đã hủy tải xuống."));
        return;
      }
      const request = https.get(
        target,
        { headers: { "User-Agent": "TTS-Subtitles-F5-TTS/1.0", "Accept-Encoding": "identity" } },
        (response) => {
          const statusCode = response.statusCode || 0;
          if ([301, 302, 303, 307, 308].includes(statusCode) && response.headers.location && redirects < 8) {
            response.resume();
            start(new URL(response.headers.location, target).toString(), redirects + 1);
            return;
          }
          if (statusCode !== 200) {
            response.resume();
            finish(new Error(`Tải xuống thất bại (HTTP ${statusCode}).`));
            return;
          }

          const total = Number(response.headers["content-length"] || response.headers["x-linked-size"]) || 0;
          let received = 0;
          updateDownload({ totalBytes: total });
          responseStream = response;
          output = fs.createWriteStream(destination);
          downloadRequest = request;
          downloadOutput = output;
          response.on("data", (chunk: Buffer) => {
            received += chunk.length;
            updateDownload({
              downloadedBytes: received,
              totalBytes: total,
              progressPercent: total ? Math.min(99, Math.floor((received * 100) / total)) : null,
              message: total
                ? `Đang tải xuống · ${Math.floor((received * 100) / total)}%`
                : `Đã tải ${(received / 1024 / 1024).toFixed(0)} MB`,
            });
          });
          response.once("error", finish);
          output.once("error", finish);
          output.once("close", () => finish(downloadCancelled ? new Error("Đã hủy tải xuống.") : undefined));
          response.pipe(output);
        },
      );
      downloadRequest = request;
      request.once("error", finish);
    };
    start(url);
  });
}

export function startF5TtsAssetDownload(assetId: unknown): F5TtsState {
  const asset = ASSET_SPECS.find((item) => item.id === assetId);
  if (!asset) throw new Error("Không nhận diện được model F5-TTS yêu cầu.");
  if (downloadState.status === "running") throw new Error("Một model F5-TTS đang được tải xuống.");
  if (assetIsDownloaded(asset)) return getF5TtsState();

  downloadCancelled = false;
  updateDownload({
    status: "running",
    assetId: asset.id,
    downloadedBytes: 0,
    totalBytes: asset.bytes,
    progressPercent: 0,
    message: `Đang tải ${asset.name}…`,
    error: undefined,
  });

  void (async () => {
    const partialPath = `${asset.path}.partial`;
    try {
      fs.mkdirSync(ROOT, { recursive: true });
      fs.rmSync(partialPath, { force: true });
      await downloadFile(asset.url, partialPath);
      if (downloadCancelled) throw new Error("Đã hủy tải xuống.");
      const downloadedBytes = fs.statSync(partialPath).size;
      if (downloadedBytes !== asset.bytes) {
        throw new Error(`Tệp tải về chưa đầy đủ (${downloadedBytes.toLocaleString()} / ${asset.bytes.toLocaleString()} byte).`);
      }
      fs.renameSync(partialPath, asset.path);
      updateDownload({
        status: "ready",
        progressPercent: 100,
        downloadedBytes,
        message: `${asset.name} đã sẵn sàng.`,
        error: undefined,
      });
    } catch (error) {
      fs.rmSync(partialPath, { force: true });
      const message = error instanceof Error ? error.message : String(error);
      updateDownload({
        status: downloadCancelled ? "cancelled" : "error",
        progressPercent: null,
        message: downloadCancelled ? "Đã hủy tải xuống." : "Tải model F5-TTS không thành công.",
        error: downloadCancelled ? undefined : message,
      });
    } finally {
      downloadRequest = null;
      downloadOutput = null;
      downloadCancelled = false;
    }
  })();

  return getF5TtsState();
}

export function cancelF5TtsAssetDownload(): F5TtsState {
  if (downloadState.status !== "running") return getF5TtsState();
  downloadCancelled = true;
  downloadRequest?.destroy(new Error("Đã hủy tải xuống."));
  downloadOutput?.destroy();
  updateDownload({ message: "Đang hủy tải xuống…" });
  return getF5TtsState();
}

async function runF5Inference(
  audioBuffer: Buffer,
  text: string,
  outputFormat: "mp3" | "wav",
  ffmpegPath: string,
): Promise<{ audio: Buffer; sampleRate: number }> {
  if (!Buffer.isBuffer(audioBuffer) || audioBuffer.length < 44 || audioBuffer.toString("ascii", 0, 4) !== "RIFF" || audioBuffer.toString("ascii", 8, 12) !== "WAVE") {
    throw new Error("F5-TTS cần audio tham chiếu WAV hợp lệ.");
  }
  if (!text.trim()) throw new Error("Transcript gửi tới F5-TTS không được để trống.");
  if (!getF5RuntimeState().ready) {
    throw new Error("Chưa cài F5-TTS Python runtime. Mở Setup để xem hướng dẫn cài đặt.");
  }
  const checkpoint = ASSET_SPECS.find((asset) => asset.id === "checkpoint")!;
  const vocab = ASSET_SPECS.find((asset) => asset.id === "vocab")!;
  if (!assetIsDownloaded(checkpoint) || !assetIsDownloaded(vocab)) {
    throw new Error("Hãy tải checkpoint và vocab của F5-TTS Vietnamese ViVoice trong Setup trước khi dùng clean.");
  }

  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "tts-f5-clean-"));
  const referencePath = path.join(tempDir, "reference.wav");
  const outputWavPath = path.join(tempDir, "clean.wav");
  const outputMp3Path = path.join(tempDir, "clean.mp3");
  try {
    fs.writeFileSync(referencePath, audioBuffer);
    const sampleRate = await runWorkerInference(referencePath, outputWavPath, text);
    let outputPath = outputWavPath;
    if (outputFormat === "mp3") {
      await runChildProcess(ffmpegPath, [
        "-y",
        "-i",
        outputWavPath,
        "-codec:a",
        "libmp3lame",
        "-b:a",
        "192k",
        outputMp3Path,
      ], "Không thể mã hóa audio F5-TTS sang MP3");
      outputPath = outputMp3Path;
    }
    const cleanedAudio = fs.readFileSync(outputPath);
    if (cleanedAudio.length === 0) throw new Error("F5-TTS tạo ra audio rỗng.");
    return { audio: cleanedAudio, sampleRate };
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
}

function rejectWorkerRequests(error: Error) {
  for (const [id, request] of workerRequests) {
    clearTimeout(request.timeout);
    request.reject(error);
    workerRequests.delete(id);
  }
}

function handleWorkerOutputLine(line: string) {
  if (line.startsWith("F5_WORKER_READY=")) {
    if (workerStartupTimeout) clearTimeout(workerStartupTimeout);
    workerStartupTimeout = null;
    let device: string | undefined;
    try {
      const ready = JSON.parse(line.slice("F5_WORKER_READY=".length)) as { device?: string };
      device = ready.device;
    } catch (error) {
      console.error("[F5-TTS] Không đọc được thiết bị worker:", error);
    }
    const deviceName = device === "xpu"
      ? "Intel XPU"
      : device === "cuda"
        ? "NVIDIA CUDA"
        : device || "không xác định";
    workerState = {
      status: "running",
      message: `F5 TTS worker đã sẵn sàng trên ${deviceName}.`,
      device,
    };
    return;
  }

  const marker = line.startsWith("F5_RESULT=")
    ? "F5_RESULT="
    : line.startsWith("F5_ERROR=")
      ? "F5_ERROR="
      : null;
  if (!marker) return;

  try {
    const result = JSON.parse(line.slice(marker.length)) as {
      id?: string;
      sampleRate?: number;
      error?: string;
    };
    if (!result.id) return;
    const request = workerRequests.get(result.id);
    if (!request) return;
    clearTimeout(request.timeout);
    workerRequests.delete(result.id);
    if (marker === "F5_ERROR=") {
      request.reject(new Error(result.error || "F5-TTS inference không thành công."));
    } else if (Number.isInteger(result.sampleRate) && result.sampleRate! > 0) {
      request.resolve(result.sampleRate!);
    } else {
      request.reject(new Error("F5-TTS trả về sample rate không hợp lệ."));
    }
  } catch (error) {
    console.error("[F5-TTS] Không đọc được phản hồi worker:", error);
  }
}

function attachWorkerHandlers(child: ChildProcessWithoutNullStreams) {
  child.stdout.setEncoding("utf8");
  child.stdout.on("data", (chunk: string) => {
    workerStdoutBuffer += chunk;
    const lines = workerStdoutBuffer.split(/\r?\n/);
    workerStdoutBuffer = lines.pop() || "";
    for (const line of lines) handleWorkerOutputLine(line.trim());
  });
  child.stderr.setEncoding("utf8");
  child.stderr.on("data", (chunk: string) => {
    workerStderr = `${workerStderr}${chunk}`.slice(-8000);
  });
  child.stdin.on("error", (error) => {
    if (workerStopping && (error as NodeJS.ErrnoException).code === "EPIPE") return;
    const message = `Không thể giao tiếp với F5-TTS worker: ${error.message}`;
    workerState = { status: "error", message: "Lỗi giao tiếp với F5 TTS worker.", error: message };
    rejectWorkerRequests(new Error(message));
  });
  child.once("error", (error) => {
    const message = `Không thể khởi chạy F5-TTS bằng Python "${getPythonExecutable()}": ${error.message}`;
    workerState = { status: "error", message: "Không thể khởi chạy F5 TTS worker.", error: message };
    rejectWorkerRequests(new Error(message));
  });
  child.once("close", (code, signal) => {
    f5Worker = null;
    const error = new Error(
      `F5-TTS worker đã dừng bất ngờ (mã ${code ?? "không rõ"}${signal ? `, tín hiệu ${signal}` : ""}). ${workerStderr.trim().slice(-3000)}`,
    );
    rejectWorkerRequests(error);
    if (workerStopping) {
      workerState = { status: "off", message: "F5 TTS worker đang tắt." };
    } else {
      workerState = { status: "error", message: "F5 TTS worker đã dừng.", error: error.message };
    }
    workerStopping = false;
    workerStdoutBuffer = "";
    workerStderr = "";
    if (workerStartupTimeout) clearTimeout(workerStartupTimeout);
    workerStartupTimeout = null;
  });
}

export function startF5TtsWorker(): F5TtsState {
  if (f5Worker && ["starting", "running"].includes(workerState.status)) {
    return getF5TtsState();
  }
  if (!getF5RuntimeState().ready) {
    throw new Error("Chưa cài F5-TTS Python runtime. Mở Setup để xem hướng dẫn cài đặt.");
  }
  const checkpoint = ASSET_SPECS.find((asset) => asset.id === "checkpoint")!;
  const vocab = ASSET_SPECS.find((asset) => asset.id === "vocab")!;
  if (!assetIsDownloaded(checkpoint) || !assetIsDownloaded(vocab)) {
    throw new Error("Hãy tải checkpoint và vocab của F5-TTS Vietnamese ViVoice trong Setup trước khi bật worker.");
  }

  workerStopping = false;
  workerStdoutBuffer = "";
  workerStderr = "";
  workerState = { status: "starting", message: "Đang khởi chạy F5 TTS và nạp model…" };
  const child = spawn(
    getPythonExecutable(),
    [
      "-u",
      RUNNER_PATH,
      "--worker",
      "--checkpoint",
      checkpoint.path,
      "--vocab",
      vocab.path,
    ],
    { windowsHide: true, stdio: ["pipe", "pipe", "pipe"] },
  );
  f5Worker = child;
  attachWorkerHandlers(child);
  workerStartupTimeout = setTimeout(() => {
    if (f5Worker !== child || workerState.status !== "starting") return;
    const error = new Error("Quá thời gian chờ F5-TTS nạp model (5 phút).");
    workerState = { status: "error", message: "F5 TTS khởi chạy quá lâu.", error: error.message };
    child.kill();
  }, 5 * 60 * 1000);
  return getF5TtsState();
}

export async function stopF5TtsWorker(): Promise<F5TtsState> {
  const child = f5Worker;
  if (!child) {
    workerState = { status: "off", message: "F5 TTS worker đang tắt." };
    return getF5TtsState();
  }

  const wasStarting = workerState.status === "starting";
  workerStopping = true;
  workerState = { status: "stopping", message: "Đang dừng F5 TTS worker…" };
  if (wasStarting || workerRequests.size > 0) {
    child.kill();
  } else {
    if (f5Worker === child && child.exitCode === null) {
      try {
        child.stdin.write(`${JSON.stringify({ command: "shutdown" })}\n`);
      } catch {
        child.kill();
      }
    }
  }

  if (f5Worker === child && child.exitCode === null) {
    await new Promise<void>((resolve) => {
      const timeout = setTimeout(() => {
        child.kill();
        resolve();
      }, 5000);
      child.once("close", () => {
        clearTimeout(timeout);
        resolve();
      });
    });
  }
  return getF5TtsState();
}

export function terminateF5TtsWorker() {
  workerStopping = true;
  f5Worker?.kill();
}

function runWorkerInference(
  referencePath: string,
  outputPath: string,
  text: string,
): Promise<number> {
  const child = f5Worker;
  if (!child || workerState.status !== "running") {
    return Promise.reject(new Error("F5 TTS worker chưa bật. Hãy bật F5 TTS trong menu trước khi dùng clean."));
  }

  const id = String(++nextWorkerRequestId);
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      workerRequests.delete(id);
      reject(new Error("F5-TTS inference vượt quá thời gian chờ 10 phút."));
    }, 10 * 60 * 1000);
    workerRequests.set(id, { resolve, reject, timeout });
    child.stdin.write(
      `${JSON.stringify({ id, reference: referencePath, output: outputPath, text })}\n`,
      (error) => {
        if (!error) return;
        const request = workerRequests.get(id);
        if (!request) return;
        clearTimeout(request.timeout);
        workerRequests.delete(id);
        reject(new Error(`Không gửi được yêu cầu tới F5-TTS worker: ${error.message}`));
      },
    );
  });
}

function runChildProcess(executable: string, args: string[], errorLabel: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const child: ChildProcess = spawn(executable, args, { windowsHide: true, stdio: ["ignore", "ignore", "pipe"] });
    let stderr = "";
    child.stderr?.on("data", (chunk: Buffer) => { stderr = `${stderr}${chunk.toString()}`.slice(-4000); });
    child.once("error", (error) => reject(new Error(`${errorLabel}: ${error.message}`)));
    child.once("close", (code) => code === 0
      ? resolve()
      : reject(new Error(`${errorLabel} (mã ${code}). ${stderr.trim()}`)));
  });
}

export function cleanF5TtsAudio(
  audioBuffer: Buffer,
  text: string,
  outputFormat: "mp3" | "wav",
  ffmpegPath: string,
): Promise<{ audio: Buffer; sampleRate: number }> {
  const result = inferenceQueue.then(
    () => runF5Inference(audioBuffer, text, outputFormat, ffmpegPath),
  );
  inferenceQueue = result.then(() => undefined, () => undefined);
  return result;
}
