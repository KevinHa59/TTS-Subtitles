import fs from "fs";
import path from "path";
import http from "http";
import https from "https";
import { URL, fileURLToPath } from "url";
import * as ort from "onnxruntime-node";
import { SUPERTONIC_VOICES, SupertonicVoiceMeta } from "./voice-catalog";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const SUPERTONIC_MODELS_DIR = path.resolve(
  __dirname,
  "models",
  "supertonic-3",
);

const HF_REPO = "Supertone/supertonic-3";
const HF_MIRRORS = [
  `https://huggingface.co/${HF_REPO}/resolve/main`,
  `https://hf-mirror.com/${HF_REPO}/resolve/main`,
];

export const SUPERTONIC_AVAILABLE_LANGUAGES = new Set([
  "en",
  "ko",
  "ja",
  "ar",
  "bg",
  "cs",
  "da",
  "de",
  "el",
  "es",
  "et",
  "fi",
  "fr",
  "hi",
  "hr",
  "hu",
  "id",
  "it",
  "lt",
  "lv",
  "nl",
  "pl",
  "pt",
  "ro",
  "ru",
  "sk",
  "sl",
  "sv",
  "tr",
  "uk",
  "vi",
  "na",
]);

interface RemoteFileSpec {
  relativePath: string;
  sizeBytes: number;
  targetId: string;
}

const CORE_FILE_SPECS: RemoteFileSpec[] = [
  { relativePath: "onnx/tts.json", sizeBytes: 8253, targetId: "core" },
  {
    relativePath: "onnx/unicode_indexer.json",
    sizeBytes: 277676,
    targetId: "core",
  },
  {
    relativePath: "onnx/duration_predictor.onnx",
    sizeBytes: 3700147,
    targetId: "core",
  },
  {
    relativePath: "onnx/text_encoder.onnx",
    sizeBytes: 36416150,
    targetId: "core",
  },
  {
    relativePath: "onnx/vector_estimator.onnx",
    sizeBytes: 256534781,
    targetId: "core",
  },
  {
    relativePath: "onnx/vocoder.onnx",
    sizeBytes: 101424195,
    targetId: "core",
  },
];

export const CORE_TOTAL_BYTES = CORE_FILE_SPECS.reduce(
  (sum, item) => sum + item.sizeBytes,
  0,
);

export type SupertonicDownloadState =
  | "not_downloaded"
  | "downloading"
  | "ready"
  | "error";

export interface SupertonicEngineStatus {
  id: "supertonic-3-core";
  name: string;
  description: string;
  status: SupertonicDownloadState;
  sizeBytes: number;
  downloadedBytes: number;
  totalBytes: number;
  downloadProgress: number;
  downloadSpeedMb: number;
  currentFile?: string;
  error?: string;
}

export interface SupertonicVoiceStatus {
  id: string;
  voiceKey: string;
  name: string;
  gender: "female" | "male" | "neutral";
  tag: string;
  description: string;
  sizeBytes: number;
  status: SupertonicDownloadState;
  downloadedBytes: number;
  totalBytes: number;
  downloadProgress: number;
  isReadyForUse: boolean;
  error?: string;
}

export interface SupertonicSystemStatus {
  engine: SupertonicEngineStatus;
  voices: SupertonicVoiceStatus[];
  readyVoiceCount: number;
  totalVoiceCount: number;
  activeDownload: {
    active: boolean;
    currentFile: string;
    downloadedBytes: number;
    totalBytes: number;
    progressPercent: number;
    speedMb: number;
    targets: string[];
  } | null;
}

interface ActiveDownloadJob {
  queue: RemoteFileSpec[];
  queuedKeys: Set<string>;
  targets: Set<string>;
  currentSpec: RemoteFileSpec | null;
  currentRequest: http.ClientRequest | null;
  currentTempPath: string;
  completedBytes: number;
  currentFileBytes: number;
  totalBytes: number;
  lastSpeedCheckTime: number;
  lastSpeedBytes: number;
  speedMb: number;
  cancelled: boolean;
}

let activeDownloadJob: ActiveDownloadJob | null = null;
const failedTargets = new Map<string, string>();

function normalizeVoiceKey(voiceIdOrKey: string): string {
  return voiceIdOrKey.replace(/^supertonic:/i, "").trim().toUpperCase();
}

function getVoiceSpec(voiceIdOrKey: string): SupertonicVoiceMeta | undefined {
  const key = normalizeVoiceKey(voiceIdOrKey);
  return SUPERTONIC_VOICES.find((v) => v.voiceKey.toUpperCase() === key);
}

function isSpecFileComplete(spec: RemoteFileSpec): boolean {
  const fullPath = path.join(SUPERTONIC_MODELS_DIR, spec.relativePath);
  if (!fs.existsSync(fullPath)) return false;
  try {
    const size = fs.statSync(fullPath).size;
    return spec.sizeBytes > 0 ? size === spec.sizeBytes : size > 0;
  } catch {
    return false;
  }
}

export function isSupertonicCoreReady(): boolean {
  return CORE_FILE_SPECS.every(isSpecFileComplete);
}

export function isSupertonicVoiceStyleDownloaded(voiceIdOrKey: string): boolean {
  const spec = getVoiceSpec(voiceIdOrKey);
  if (!spec) return false;
  return isSpecFileComplete({
    relativePath: `voice_styles/${spec.voiceKey}.json`,
    sizeBytes: spec.sizeBytes,
    targetId: spec.voiceKey,
  });
}

export function isSupertonicVoiceReady(voiceIdOrKey: string): boolean {
  return isSupertonicCoreReady() && isSupertonicVoiceStyleDownloaded(voiceIdOrKey);
}

export function getReadySupertonicVoices(): SupertonicVoiceMeta[] {
  if (!isSupertonicCoreReady()) return [];
  return SUPERTONIC_VOICES.filter((v) =>
    isSupertonicVoiceStyleDownloaded(v.voiceKey),
  );
}

function computeTargetProgress(
  targetId: string,
  specs: RemoteFileSpec[],
): {
  status: SupertonicDownloadState;
  downloadedBytes: number;
  totalBytes: number;
  downloadProgress: number;
  downloadSpeedMb: number;
  error?: string;
} {
  const totalBytes = specs.reduce((sum, s) => sum + s.sizeBytes, 0);
  const done = specs.every(isSpecFileComplete);

  if (activeDownloadJob && activeDownloadJob.targets.has(targetId)) {
    const completedOnDisk = specs.reduce(
      (sum, s) => sum + (isSpecFileComplete(s) ? s.sizeBytes : 0),
      0,
    );
    const inFlight =
      activeDownloadJob.currentSpec?.targetId === targetId
        ? activeDownloadJob.currentFileBytes
        : 0;
    const downloadedBytes = Math.min(totalBytes, completedOnDisk + inFlight);
    const downloadProgress =
      totalBytes > 0
        ? Math.min(99, Math.round((downloadedBytes / totalBytes) * 100))
        : 0;
    return {
      status: "downloading",
      downloadedBytes,
      totalBytes,
      downloadProgress,
      downloadSpeedMb: activeDownloadJob.speedMb,
    };
  }

  if (done) {
    return {
      status: "ready",
      downloadedBytes: totalBytes,
      totalBytes,
      downloadProgress: 100,
      downloadSpeedMb: 0,
    };
  }

  if (failedTargets.has(targetId)) {
    return {
      status: "error",
      downloadedBytes: 0,
      totalBytes,
      downloadProgress: 0,
      downloadSpeedMb: 0,
      error: failedTargets.get(targetId),
    };
  }

  return {
    status: "not_downloaded",
    downloadedBytes: 0,
    totalBytes,
    downloadProgress: 0,
    downloadSpeedMb: 0,
  };
}

export function getSupertonicStatus(): SupertonicSystemStatus {
  const coreProgress = computeTargetProgress("core", CORE_FILE_SPECS);
  const coreReady = coreProgress.status === "ready";

  const voices: SupertonicVoiceStatus[] = SUPERTONIC_VOICES.map((voice) => {
    const fileSpec: RemoteFileSpec = {
      relativePath: `voice_styles/${voice.voiceKey}.json`,
      sizeBytes: voice.sizeBytes,
      targetId: voice.voiceKey,
    };
    const progress = computeTargetProgress(voice.voiceKey, [fileSpec]);
    return {
      id: voice.id,
      voiceKey: voice.voiceKey,
      name: voice.name,
      gender: voice.gender,
      tag: voice.tag,
      description: voice.description,
      sizeBytes: voice.sizeBytes,
      status: progress.status,
      downloadedBytes: progress.downloadedBytes,
      totalBytes: progress.totalBytes,
      downloadProgress: progress.downloadProgress,
      isReadyForUse: coreReady && progress.status === "ready",
      error: progress.error,
    };
  });

  const job = activeDownloadJob;
  const overallDownloaded = job
    ? Math.min(job.totalBytes, job.completedBytes + job.currentFileBytes)
    : 0;

  return {
    engine: {
      id: "supertonic-3-core",
      name: "Supertonic 3 Core (ONNX · 31 ngôn ngữ)",
      description:
        "Bộ lõi ONNX của Supertone Supertonic 3 (duration_predictor, text_encoder, vector_estimator, vocoder). Tải một lần để dùng cho tất cả Voices.",
      sizeBytes: CORE_TOTAL_BYTES,
      ...coreProgress,
      currentFile:
        job?.currentSpec?.targetId === "core"
          ? job.currentSpec.relativePath
          : undefined,
    },
    voices,
    readyVoiceCount: voices.filter((v) => v.isReadyForUse).length,
    totalVoiceCount: voices.length,
    activeDownload: job
      ? {
          active: true,
          currentFile: job.currentSpec?.relativePath || "",
          downloadedBytes: overallDownloaded,
          totalBytes: job.totalBytes,
          progressPercent:
            job.totalBytes > 0
              ? Math.min(99, Math.round((overallDownloaded / job.totalBytes) * 100))
              : 0,
          speedMb: job.speedMb,
          targets: Array.from(job.targets),
        }
      : null,
  };
}

function downloadFileWithRedirect(
  targetUrl: string,
  destPath: string,
  job: ActiveDownloadJob,
  onProgress: (receivedBytes: number) => void,
  onComplete: () => void,
  onError: (err: Error) => void,
  redirectCount = 0,
): void {
  if (job.cancelled || activeDownloadJob !== job) {
    return;
  }
  if (redirectCount > 8) {
    onError(new Error("Quá nhiều lần chuyển hướng (Too many redirects)."));
    return;
  }

  const parsed = new URL(targetUrl);
  const client = parsed.protocol === "https:" ? https : http;

  const req = client.get(
    targetUrl,
    {
      headers: {
        "User-Agent": "PiperTTS-SupertonicDownloader/1.0",
        Accept: "*/*",
      },
    },
    (res) => {
      if (job.cancelled || activeDownloadJob !== job) {
        res.resume();
        return;
      }

      if (
        res.statusCode &&
        [301, 302, 303, 307, 308].includes(res.statusCode) &&
        res.headers.location
      ) {
        const nextUrl = new URL(res.headers.location, targetUrl).toString();
        res.resume();
        downloadFileWithRedirect(
          nextUrl,
          destPath,
          job,
          onProgress,
          onComplete,
          onError,
          redirectCount + 1,
        );
        return;
      }

      if (res.statusCode !== 200) {
        res.resume();
        onError(
          new Error(
            `HTTP ${res.statusCode ?? "unknown"}: ${res.statusMessage || "Lỗi tải xuống"}`,
          ),
        );
        return;
      }

      fs.mkdirSync(path.dirname(destPath), { recursive: true });
      const fileStream = fs.createWriteStream(destPath, { flags: "w" });
      let received = 0;

      res.on("data", (chunk: Buffer) => {
        if (job.cancelled || activeDownloadJob !== job) return;
        received += chunk.length;
        onProgress(received);
      });

      res.on("aborted", () => {
        fileStream.close(() => {
          try {
            fs.rmSync(destPath, { force: true });
          } catch {}
          if (!job.cancelled) {
            onError(new Error("Kết nối bị ngắt giữa chừng khi tải file."));
          }
        });
      });

      res.pipe(fileStream);

      fileStream.on("finish", () => {
        fileStream.close(() => {
          if (job.cancelled || activeDownloadJob !== job) {
            try {
              fs.rmSync(destPath, { force: true });
            } catch {}
            return;
          }
          onComplete();
        });
      });

      fileStream.on("error", (err) => {
        try {
          fs.rmSync(destPath, { force: true });
        } catch {}
        onError(err);
      });
    },
  );

  req.on("error", (err) => {
    try {
      fs.rmSync(destPath, { force: true });
    } catch {}
    if (!job.cancelled) {
      onError(err);
    }
  });

  job.currentRequest = req;
}

function runDownloadQueue(job: ActiveDownloadJob): void {
  const processNext = (): void => {
    if (job.cancelled || activeDownloadJob !== job) return;
    const nextSpec = job.queue.shift();
    if (!nextSpec) {
      activeDownloadJob = null;
      return;
    }

    job.currentSpec = nextSpec;
    job.currentFileBytes = 0;

    if (isSpecFileComplete(nextSpec)) {
      job.completedBytes += nextSpec.sizeBytes;
      processNext();
      return;
    }

    const finalPath = path.join(SUPERTONIC_MODELS_DIR, nextSpec.relativePath);
    const tempPath = `${finalPath}.download.tmp`;
    job.currentTempPath = tempPath;

    const tryMirror = (mirrorIdx: number): void => {
      if (job.cancelled || activeDownloadJob !== job) return;
      if (mirrorIdx >= HF_MIRRORS.length) {
        const msg = `Không thể tải ${nextSpec.relativePath} từ Hugging Face.`;
        failedTargets.set(nextSpec.targetId, msg);
        job.currentSpec = null;
        job.currentFileBytes = 0;
        // Continue remaining queued items for other targets
        processNext();
        return;
      }

      const url = `${HF_MIRRORS[mirrorIdx]}/${nextSpec.relativePath}`;
      downloadFileWithRedirect(
        url,
        tempPath,
        job,
        (received) => {
          job.currentFileBytes = received;
          const totalNow = job.completedBytes + received;
          const now = Date.now();
          const elapsed = (now - job.lastSpeedCheckTime) / 1000;
          if (elapsed >= 0.7) {
            const delta = totalNow - job.lastSpeedBytes;
            job.speedMb = Number(
              Math.max(0, delta / (1024 * 1024) / elapsed).toFixed(2),
            );
            job.lastSpeedCheckTime = now;
            job.lastSpeedBytes = totalNow;
          }
        },
        () => {
          try {
            if (!fs.existsSync(tempPath)) {
              throw new Error("File tạm sau khi tải không tồn tại.");
            }
            const actualSize = fs.statSync(tempPath).size;
            if (nextSpec.sizeBytes > 0 && actualSize !== nextSpec.sizeBytes) {
              fs.rmSync(tempPath, { force: true });
              throw new Error(
                `Kích thước file không khớp (${actualSize} vs ${nextSpec.sizeBytes} bytes).`,
              );
            }
            fs.renameSync(tempPath, finalPath);
            failedTargets.delete(nextSpec.targetId);
            job.completedBytes += nextSpec.sizeBytes;
            job.currentFileBytes = 0;
            processNext();
          } catch (err) {
            const msg = err instanceof Error ? err.message : String(err);
            console.warn(
              `[Supertonic] Lỗi kiểm tra file ${nextSpec.relativePath}:`,
              msg,
            );
            try {
              fs.rmSync(tempPath, { force: true });
            } catch {}
            if (mirrorIdx + 1 < HF_MIRRORS.length) {
              tryMirror(mirrorIdx + 1);
            } else {
              failedTargets.set(nextSpec.targetId, msg);
              job.currentFileBytes = 0;
              processNext();
            }
          }
        },
        (err) => {
          console.warn(
            `[Supertonic] Lỗi tải từ mirror ${HF_MIRRORS[mirrorIdx]} (${nextSpec.relativePath}):`,
            err.message,
          );
          if (mirrorIdx + 1 < HF_MIRRORS.length) {
            tryMirror(mirrorIdx + 1);
          } else {
            failedTargets.set(nextSpec.targetId, err.message);
            job.currentFileBytes = 0;
            processNext();
          }
        },
      );
    };

    tryMirror(0);
  };

  processNext();
}

function enqueueSpecs(specs: RemoteFileSpec[]): {
  success: boolean;
  message: string;
} {
  const missing = specs.filter((spec) => !isSpecFileComplete(spec));
  for (const spec of specs) {
    failedTargets.delete(spec.targetId);
  }
  if (missing.length === 0) {
    return {
      success: true,
      message: "Các tệp model Supertonic 3 đã có sẵn trên máy.",
    };
  }

  fs.mkdirSync(SUPERTONIC_MODELS_DIR, { recursive: true });

  if (!activeDownloadJob) {
    const job: ActiveDownloadJob = {
      queue: [],
      queuedKeys: new Set(),
      targets: new Set(),
      currentSpec: null,
      currentRequest: null,
      currentTempPath: "",
      completedBytes: 0,
      currentFileBytes: 0,
      totalBytes: 0,
      lastSpeedCheckTime: Date.now(),
      lastSpeedBytes: 0,
      speedMb: 0,
      cancelled: false,
    };
    for (const spec of missing) {
      job.queue.push(spec);
      job.queuedKeys.add(spec.relativePath);
      job.targets.add(spec.targetId);
      job.totalBytes += spec.sizeBytes;
    }
    activeDownloadJob = job;
    runDownloadQueue(job);
    return {
      success: true,
      message: "Đang tải model Supertonic 3 từ Hugging Face...",
    };
  }

  let added = 0;
  for (const spec of missing) {
    if (
      activeDownloadJob.queuedKeys.has(spec.relativePath) ||
      activeDownloadJob.currentSpec?.relativePath === spec.relativePath
    ) {
      continue;
    }
    activeDownloadJob.queue.push(spec);
    activeDownloadJob.queuedKeys.add(spec.relativePath);
    activeDownloadJob.targets.add(spec.targetId);
    activeDownloadJob.totalBytes += spec.sizeBytes;
    added++;
  }

  return {
    success: true,
    message:
      added > 0
        ? "Đã thêm vào hàng đợi tải xuống Supertonic 3."
        : "Model đang được tải xuống.",
  };
}

export function startSupertonicCoreDownload(): {
  success: boolean;
  message: string;
} {
  return enqueueSpecs(CORE_FILE_SPECS);
}

export function startSupertonicVoiceDownload(voiceIdOrKey: string): {
  success: boolean;
  message: string;
} {
  const voice = getVoiceSpec(voiceIdOrKey);
  if (!voice) {
    return {
      success: false,
      message: `Không tìm thấy giọng Supertonic "${voiceIdOrKey}".`,
    };
  }
  const specs: RemoteFileSpec[] = [];
  if (!isSupertonicCoreReady()) {
    specs.push(...CORE_FILE_SPECS);
  }
  specs.push({
    relativePath: `voice_styles/${voice.voiceKey}.json`,
    sizeBytes: voice.sizeBytes,
    targetId: voice.voiceKey,
  });
  return enqueueSpecs(specs);
}

export function startSupertonicAllDownload(): {
  success: boolean;
  message: string;
} {
  const specs: RemoteFileSpec[] = [
    ...CORE_FILE_SPECS,
    ...SUPERTONIC_VOICES.map((voice) => ({
      relativePath: `voice_styles/${voice.voiceKey}.json`,
      sizeBytes: voice.sizeBytes,
      targetId: voice.voiceKey,
    })),
  ];
  return enqueueSpecs(specs);
}

export function cancelSupertonicDownload(): boolean {
  if (!activeDownloadJob) return false;
  const job = activeDownloadJob;
  job.cancelled = true;
  activeDownloadJob = null;
  try {
    job.currentRequest?.destroy();
  } catch {}
  if (job.currentTempPath) {
    try {
      fs.rmSync(job.currentTempPath, { force: true });
    } catch {}
  }
  return true;
}

export function deleteSupertonicCore(): boolean {
  if (activeDownloadJob?.targets.has("core")) {
    cancelSupertonicDownload();
  }
  clearSupertonicCache();
  failedTargets.delete("core");
  const onnxDir = path.join(SUPERTONIC_MODELS_DIR, "onnx");
  if (fs.existsSync(onnxDir)) {
    fs.rmSync(onnxDir, { recursive: true, force: true });
    return true;
  }
  return false;
}

export function deleteSupertonicVoice(voiceIdOrKey: string): boolean {
  const voice = getVoiceSpec(voiceIdOrKey);
  if (!voice) return false;
  failedTargets.delete(voice.voiceKey);
  cachedVoiceStyles.delete(voice.voiceKey);
  const stylePath = path.join(
    SUPERTONIC_MODELS_DIR,
    "voice_styles",
    `${voice.voiceKey}.json`,
  );
  if (fs.existsSync(stylePath)) {
    fs.rmSync(stylePath, { force: true });
    return true;
  }
  return false;
}

// =========================================================================
// Supertonic-3 Text Processing & ONNX Inference Engine (onnxruntime-node)
// =========================================================================

const EMOJI_PATTERN =
  /[\u{1f600}-\u{1f64f}\u{1f300}-\u{1f5ff}\u{1f680}-\u{1f6ff}\u{1f700}-\u{1f77f}\u{1f780}-\u{1f7ff}\u{1f800}-\u{1f8ff}\u{1f900}-\u{1f9ff}\u{1fa00}-\u{1fa6f}\u{1fa70}-\u{1faff}\u{2600}-\u{26ff}\u{2700}-\u{27bf}\u{1f1e6}-\u{1f1ff}]+/gu;

const SYMBOL_REPLACEMENTS: Array<[string, string]> = [
  ["\u2013", "-"],
  ["\u2011", "-"],
  ["\u2014", "-"],
  ["\u00af", " "],
  ["_", " "],
  ["\u201c", '"'],
  ["\u201d", '"'],
  ["\u2018", "'"],
  ["\u2019", "'"],
  ["\u00b4", "'"],
  ["`", "'"],
  ["[", " "],
  ["]", " "],
  ["|", " "],
  ["/", " "],
  ["#", " "],
  ["→", " "],
  ["←", " "],
];

const SPECIAL_SYMBOLS_PATTERN = /[♥☆♡©\\]/g;
const PUNCTUATION_SPACING_PATTERNS: Array<[RegExp, string]> = [
  [/ ,/g, ","],
  [/ \./g, "."],
  [/ !/g, "!"],
  [/ \?/g, "?"],
  [/ ;/g, ";"],
  [/ :/g, ":"],
  [/ '/g, "'"],
];
const DUPLICATE_QUOTES_PATTERN = /(["'`])\1+/g;
const WHITESPACE_PATTERN = /\s+/g;
const ENDING_PUNCTUATION_PATTERN = /[.!?;:,'"')\]}…。」』】〉》›»]$/;

export function preprocessSupertonicText(
  rawText: string,
  lang: string = "vi",
): string {
  let text = rawText.normalize("NFKD");
  text = text.replace(EMOJI_PATTERN, "");
  for (const [oldStr, newStr] of SYMBOL_REPLACEMENTS) {
    text = text.split(oldStr).join(newStr);
  }
  text = text.replace(SPECIAL_SYMBOLS_PATTERN, "");
  text = text
    .split("@")
    .join(" at ")
    .split("e.g.,")
    .join("for example, ")
    .split("i.e.,")
    .join("that is, ");
  for (const [pattern, replacement] of PUNCTUATION_SPACING_PATTERNS) {
    text = text.replace(pattern, replacement);
  }
  text = text.replace(DUPLICATE_QUOTES_PATTERN, "$1");
  text = text.replace(WHITESPACE_PATTERN, " ").trim();
  if (!text) return "";
  if (!ENDING_PUNCTUATION_PATTERN.test(text)) {
    text += ".";
  }
  const effectiveLang = SUPERTONIC_AVAILABLE_LANGUAGES.has(lang) ? lang : "na";
  return `<${effectiveLang}>${text}</${effectiveLang}>`;
}

export function chunkSupertonicText(text: string, maxLen = 300): string[] {
  const effectiveMax = Math.max(10, maxLen);
  const paragraphs = text
    .trim()
    .split(/\n\s*\n+/)
    .map((p) => p.trim())
    .filter(Boolean);
  const chunks: string[] = [];

  for (const paragraph of paragraphs) {
    // Split at sentence endings while avoiding common English abbreviations
    const sentences = paragraph.split(
      /(?<!Mr\.)(?<!Mrs\.)(?<!Ms\.)(?<!Dr\.)(?<!Prof\.)(?<!Sr\.)(?<!Jr\.)(?<!Ph\.D\.)(?<!etc\.)(?<!e\.g\.)(?<!i\.e\.)(?<!vs\.)(?<!Inc\.)(?<!Ltd\.)(?<!Co\.)(?<!Corp\.)(?<!St\.)(?<!Ave\.)(?<!Blvd\.)(?<!\b[A-Z]\.)(?<=[.!?])\s+/,
    );
    let current = "";
    for (const sentence of sentences) {
      const s = sentence.trim();
      if (!s) continue;
      if (s.length > effectiveMax && !current) {
        // Hard wrap overly long single sentence on word boundaries
        const words = s.split(/\s+/);
        let sub = "";
        for (const word of words) {
          if (sub.length + word.length + 1 <= effectiveMax) {
            sub += (sub ? " " : "") + word;
          } else {
            if (sub) chunks.push(sub);
            sub = word;
          }
        }
        if (sub) current = sub;
        continue;
      }
      if (current.length + s.length + 1 <= effectiveMax) {
        current += (current ? " " : "") + s;
      } else {
        if (current) chunks.push(current.trim());
        current = s;
      }
    }
    if (current.trim()) {
      chunks.push(current.trim());
    }
  }
  return chunks;
}

export function encodePcm16Wav(
  samples: Float32Array,
  sampleRate: number,
): Buffer {
  const dataBytes = samples.length * 2;
  const header = Buffer.alloc(44);
  header.write("RIFF", 0);
  header.writeUInt32LE(36 + dataBytes, 4);
  header.write("WAVE", 8);
  header.write("fmt ", 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(sampleRate * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write("data", 36);
  header.writeUInt32LE(dataBytes, 40);

  const pcm = Buffer.allocUnsafe(dataBytes);
  for (let i = 0; i < samples.length; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    pcm.writeInt16LE(Math.round(clamped * 32767), i * 2);
  }
  return Buffer.concat([header, pcm]);
}

function randn(): number {
  let u = 0;
  let v = 0;
  while (u === 0) u = Math.random();
  while (v === 0) v = Math.random();
  return Math.sqrt(-2.0 * Math.log(u)) * Math.cos(2.0 * Math.PI * v);
}

function flattenNumericArray(value: unknown, out: number[] = []): number[] {
  if (typeof value === "number") {
    out.push(value);
  } else if (Array.isArray(value)) {
    for (const item of value) {
      flattenNumericArray(item, out);
    }
  }
  return out;
}

interface LoadedStyle {
  ttlData: Float32Array;
  ttlDims: number[];
  dpData: Float32Array;
  dpDims: number[];
}

interface LoadedEngine {
  sampleRate: number;
  baseChunkSize: number;
  chunkCompressFactor: number;
  latentDim: number;
  indexer: number[];
  dpSession: ort.InferenceSession;
  textEncSession: ort.InferenceSession;
  vectorEstSession: ort.InferenceSession;
  vocoderSession: ort.InferenceSession;
}

let cachedEngine: LoadedEngine | null = null;
let loadingEnginePromise: Promise<LoadedEngine> | null = null;
const cachedVoiceStyles = new Map<string, LoadedStyle>();
let inferenceQueue: Promise<unknown> = Promise.resolve();

export function clearSupertonicCache(): void {
  cachedEngine = null;
  loadingEnginePromise = null;
  cachedVoiceStyles.clear();
}

export function isSupertonicEngineLoaded(): boolean {
  return cachedEngine !== null;
}

async function getOrLoadEngine(): Promise<LoadedEngine> {
  if (cachedEngine) return cachedEngine;
  if (loadingEnginePromise) return loadingEnginePromise;

  loadingEnginePromise = (async () => {
    if (!isSupertonicCoreReady()) {
      throw new Error(
        "Chưa tải xong model lõi Supertonic 3. Vui lòng mở Setup -> Voices để tải.",
      );
    }

    const onnxDir = path.join(SUPERTONIC_MODELS_DIR, "onnx");
    const cfg = JSON.parse(
      fs.readFileSync(path.join(onnxDir, "tts.json"), "utf-8"),
    );
    const indexer: number[] = JSON.parse(
      fs.readFileSync(path.join(onnxDir, "unicode_indexer.json"), "utf-8"),
    );

    const sessionOpts: ort.InferenceSession.SessionOptions = {
      executionProviders: ["cpu"],
    };

    const [dpSession, textEncSession, vectorEstSession, vocoderSession] =
      await Promise.all([
        ort.InferenceSession.create(
          path.join(onnxDir, "duration_predictor.onnx"),
          sessionOpts,
        ),
        ort.InferenceSession.create(
          path.join(onnxDir, "text_encoder.onnx"),
          sessionOpts,
        ),
        ort.InferenceSession.create(
          path.join(onnxDir, "vector_estimator.onnx"),
          sessionOpts,
        ),
        ort.InferenceSession.create(
          path.join(onnxDir, "vocoder.onnx"),
          sessionOpts,
        ),
      ]);

    cachedEngine = {
      sampleRate: Number(cfg.ae?.sample_rate) || 44100,
      baseChunkSize: Number(cfg.ae?.base_chunk_size) || 512,
      chunkCompressFactor: Number(cfg.ttl?.chunk_compress_factor) || 6,
      latentDim: Number(cfg.ttl?.latent_dim) || 24,
      indexer,
      dpSession,
      textEncSession,
      vectorEstSession,
      vocoderSession,
    };
    return cachedEngine;
  })();

  try {
    return await loadingEnginePromise;
  } catch (err) {
    loadingEnginePromise = null;
    throw err;
  }
}

function getOrLoadVoiceStyle(voiceIdOrKey: string): LoadedStyle {
  const voice = getVoiceSpec(voiceIdOrKey);
  if (!voice) {
    throw new Error(`Không tìm thấy cấu hình giọng Supertonic "${voiceIdOrKey}".`);
  }
  const cached = cachedVoiceStyles.get(voice.voiceKey);
  if (cached) return cached;

  const stylePath = path.join(
    SUPERTONIC_MODELS_DIR,
    "voice_styles",
    `${voice.voiceKey}.json`,
  );
  if (!fs.existsSync(stylePath)) {
    throw new Error(
      `Giọng "${voice.name}" chưa được tải. Vui lòng mở Setup -> Voices để tải.`,
    );
  }

  const raw = JSON.parse(fs.readFileSync(stylePath, "utf-8"));
  if (
    !raw?.style_ttl?.dims ||
    !raw?.style_ttl?.data ||
    !raw?.style_dp?.dims ||
    !raw?.style_dp?.data
  ) {
    throw new Error(`File style giọng "${voice.voiceKey}.json" không hợp lệ.`);
  }

  const style: LoadedStyle = {
    ttlDims: raw.style_ttl.dims.map(Number),
    ttlData: Float32Array.from(flattenNumericArray(raw.style_ttl.data)),
    dpDims: raw.style_dp.dims.map(Number),
    dpData: Float32Array.from(flattenNumericArray(raw.style_dp.data)),
  };
  cachedVoiceStyles.set(voice.voiceKey, style);
  return style;
}

async function synthesizeChunk(
  engine: LoadedEngine,
  style: LoadedStyle,
  chunkText: string,
  lang: string,
  speed: number,
  totalSteps: number,
): Promise<Float32Array> {
  const processed = preprocessSupertonicText(chunkText, lang);
  if (!processed) {
    return new Float32Array(0);
  }

  const indices: number[] = [];
  for (let i = 0; i < processed.length; i++) {
    const code = processed.charCodeAt(i);
    const idx = code < engine.indexer.length ? engine.indexer[code] : -1;
    if (idx >= 0) {
      indices.push(idx);
    }
  }
  if (indices.length === 0) {
    return new Float32Array(0);
  }

  const textLen = indices.length;
  const textIdsBigInt = BigInt64Array.from(indices, (v) => BigInt(v));
  const textIdsTensor = new ort.Tensor("int64", textIdsBigInt, [1, textLen]);
  const textMaskData = new Float32Array(textLen).fill(1.0);
  const textMaskTensor = new ort.Tensor("float32", textMaskData, [
    1,
    1,
    textLen,
  ]);

  const styleDpTensor = new ort.Tensor("float32", style.dpData, style.dpDims);
  const styleTtlTensor = new ort.Tensor(
    "float32",
    style.ttlData,
    style.ttlDims,
  );

  const dpOut = await engine.dpSession.run({
    text_ids: textIdsTensor,
    style_dp: styleDpTensor,
    text_mask: textMaskTensor,
  });
  const durRaw = dpOut[engine.dpSession.outputNames[0]].data as Float32Array;
  const rawDur = Number(durRaw[0]);
  const durationSec =
    (Number.isFinite(rawDur) && rawDur > 0.05 ? rawDur : 0.4) / speed;

  const textEncOut = await engine.textEncSession.run({
    text_ids: textIdsTensor,
    style_ttl: styleTtlTensor,
    text_mask: textMaskTensor,
  });
  const textEmbTensor = textEncOut[engine.textEncSession.outputNames[0]];

  const chunkSize = engine.baseChunkSize * engine.chunkCompressFactor;
  const wavLenMax = durationSec * engine.sampleRate;
  const latentLen = Math.max(
    1,
    Math.floor((wavLenMax + chunkSize - 1) / chunkSize),
  );
  const latentDim = engine.latentDim * engine.chunkCompressFactor;

  const latentMaskData = new Float32Array(latentLen).fill(1.0);
  const latentMaskTensor = new ort.Tensor("float32", latentMaskData, [
    1,
    1,
    latentLen,
  ]);

  const xtData = new Float32Array(latentDim * latentLen);
  for (let i = 0; i < xtData.length; i++) {
    xtData[i] = randn();
  }
  let xtTensor: ort.Tensor = new ort.Tensor("float32", xtData, [
    1,
    latentDim,
    latentLen,
  ]);
  const totalStepTensor = new ort.Tensor(
    "float32",
    new Float32Array([totalSteps]),
    [1],
  );

  for (let step = 0; step < totalSteps; step++) {
    const currentStepTensor = new ort.Tensor(
      "float32",
      new Float32Array([step]),
      [1],
    );
    const vecOut = await engine.vectorEstSession.run({
      noisy_latent: xtTensor,
      text_emb: textEmbTensor,
      style_ttl: styleTtlTensor,
      text_mask: textMaskTensor,
      latent_mask: latentMaskTensor,
      current_step: currentStepTensor,
      total_step: totalStepTensor,
    });
    xtTensor = vecOut[engine.vectorEstSession.outputNames[0]];
  }

  const vocOut = await engine.vocoderSession.run({
    latent: xtTensor,
  });
  const wavTensor = vocOut[engine.vocoderSession.outputNames[0]];
  return new Float32Array(wavTensor.data as Float32Array);
}

export interface SupertonicSynthOptions {
  speed?: number;
  lang?: string;
  totalSteps?: number;
  silenceDuration?: number;
}

export function synthesizeSupertonicToWavBuffer(
  voiceIdOrKey: string,
  text: string,
  options: SupertonicSynthOptions = {},
): Promise<{ wavBuffer: Buffer; sampleRate: number }> {
  const runTask = async (): Promise<{ wavBuffer: Buffer; sampleRate: number }> => {
    const engine = await getOrLoadEngine();
    const style = getOrLoadVoiceStyle(voiceIdOrKey);

    const lang = options.lang || "vi";
    const speed = Math.max(
      0.7,
      Math.min(2.0, Number(options.speed) || 1.05),
    );
    const totalSteps = Math.max(
      1,
      Math.min(20, Math.round(Number(options.totalSteps) || 8)),
    );
    const silenceDuration = Math.max(
      0,
      Math.min(2.0, Number(options.silenceDuration ?? 0.3)),
    );

    const maxChunkLen = lang === "ko" ? 120 : 300;
    const chunks = chunkSupertonicText(text, maxChunkLen);
    if (chunks.length === 0) {
      throw new Error("Văn bản trống sau khi chuẩn hóa.");
    }

    const segmentArrays: Float32Array[] = [];
    const silenceSamples = Math.floor(silenceDuration * engine.sampleRate);
    let totalSamples = 0;

    for (let i = 0; i < chunks.length; i++) {
      const pcm = await synthesizeChunk(
        engine,
        style,
        chunks[i],
        lang,
        speed,
        totalSteps,
      );
      if (pcm.length > 0) {
        if (segmentArrays.length > 0 && silenceSamples > 0) {
          const sil = new Float32Array(silenceSamples);
          segmentArrays.push(sil);
          totalSamples += sil.length;
        }
        segmentArrays.push(pcm);
        totalSamples += pcm.length;
      }
    }

    if (totalSamples === 0) {
      throw new Error("Supertonic 3 không tạo được dữ liệu âm thanh.");
    }

    const combined = new Float32Array(totalSamples);
    let offset = 0;
    for (const seg of segmentArrays) {
      combined.set(seg, offset);
      offset += seg.length;
    }

    return {
      wavBuffer: encodePcm16Wav(combined, engine.sampleRate),
      sampleRate: engine.sampleRate,
    };
  };

  const queued = inferenceQueue.then(runTask, runTask);
  inferenceQueue = queued.catch(() => {});
  return queued;
}
