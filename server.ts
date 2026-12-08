// Force CLI phonemizer to prevent the buggy espeak_bridge NAPI addon
// from cutting off audio at the first comma or period.
// Must be set before loading pipertts so the native addon uses the CLI path.
process.env.PIPER_ESPEAK_BRIDGE = "0";

// Load environment variables from .env file (if exists)
try {
  const { config } = await import("dotenv");
  config();
  console.log("[Server] Loaded environment variables from .env");
} catch {
  console.log(
    "[Server] dotenv not available, using system environment variables",
  );
}

const { PiperNativeTTS } = await import("pipertts");

import express, { Request, Response } from "express";
import { createServer as createViteServer } from "vite";
import path from "path";
import { fileURLToPath } from "url";
import fs from "fs";
import os from "os";
import { randomUUID } from "crypto";
import { Transform } from "stream";
import { pipeline } from "stream/promises";
import { exec, execSync, spawn, spawnSync } from "child_process";
import multer from "multer";
import {
  AVAILABLE_MODELS,
  DEFAULT_MODEL,
  LOCAL_MODEL_FILES,
} from "./utils/voice-catalog";
import {
  normalizeVietnameseDollars,
  normalizeVietnameseUnits,
} from "./src/utils/textNormalizer";
import type {
  StoryMasterAudio,
  StoryMusicTrack,
  StoryTimelineCue,
  StoryVideoEditorSettings,
} from "./src/types/story";
import {
  startBgmGeneration,
  getBgmGenerationJob,
  getBgmHistory,
  deleteBgmTrack,
} from "./server/pages/BgmGenerator/bgmService";
import {
  getBgmSystemStatus,
  startModelDownload,
  cancelModelDownload,
  deleteModel as deleteBgmModel,
} from "./server/pages/BgmGenerator/bgmModelManager";
import {
  startStoryVideoExport,
  videoExportJobs,
  VIDEO_RESOLUTIONS,
} from "./server/pages/Story/storyVideoExporter";
import { renderTimelineMasterAudio } from "./server/pages/Story/timelineAudioMixer";
import {
  appendStoryEditorFrameChunk,
  cancelStoryEditorExport,
  clearStoryEditorExports,
  createStoryEditorFrameUpload,
  finishStoryEditorFrameUpload,
  startStoryEditorAudioExport,
  startStoryEditorVideoExport,
  storyEditorExportJobs,
  type StoryEditorExportJob,
  type StoryEditorAudioFormat,
} from "./server/pages/Story/storyEditorExporter";
import {
  scanCustomModelsOnDisk,
  registerCustomVoice,
  deleteCustomVoice,
  loadCustomVoices,
} from "./utils/customVoiceManager";
import {
  prepareOfflineDataset,
  DatasetPreparationProgress,
  DatasetChunkStatus,
  type DatasetInfo,
  type DatasetTtsSettings,
  type GeneratedTtsDatasetClip,
  listDatasets,
  getDataset,
  appendGeneratedTtsDataset,
  updateDatasetClip,
  updateDatasetMetadata,
  updateDatasetSourceText,
  deleteDataset,
  createDatasetZip,
  saveGeneratedTtsDataset,
  replaceDatasetWithGeneratedTts,
  mergeDatasetZips,
  getAvailableWhisperModels,
} from "./server/pages/VoiceClone/datasetManager";
import {
  getSystemToolsStatus,
  startCompileWhisperCpp,
  startDownloadWhisperModel,
  deleteWhisperModel,
  resetCurrentJob,
} from "./utils/systemToolsManager";
import {
  cancelSubtitleTranslationDownload,
  deleteSubtitleTranslationModel,
  getSubtitleTranslationState,
  getSubtitleTranslationPrompt,
  saveSubtitleTranslationConfig,
  startSubtitleTranslationDownload,
  startSubtitleTranslationEngine,
  stopSubtitleTranslationEngine,
  translateSubtitleCues,
} from "./utils/subtitleTranslationManager";
import {
  cancelF5TtsAssetDownload,
  cleanF5TtsAudio,
  getF5TtsState,
  startF5TtsWorker,
  startF5TtsAssetDownload,
  stopF5TtsWorker,
  terminateF5TtsWorker,
} from "./utils/f5TtsManager";
import {
  getOpenVoiceApiState,
  startOpenVoiceApi,
  stopOpenVoiceApi,
  terminateOpenVoiceApi,
} from "./utils/openVoiceManager";
import {
  getGeminiTranslationStatus,
  initializeGeminiTranslation,
  translateWithGemini,
  translateWithGeminiStream,
} from "./utils/geminiTranslationManager";
import {
  getFreeLLMTranslationStatus,
  initializeFreeLLMTranslation,
  translateWithFreeLLM,
} from "./utils/geminiTranslationManager";
import { VideoDubbingManager } from "./server/pages/VideoDubbing/videoDubbingManager";
import { VideoDubbingProjects } from "./server/pages/VideoDubbing/videoDubbingProjects";
import { createVideoDubbingRouter } from "./server/pages/VideoDubbing/videoDubbingRoutes";
import { JoinAudioManager } from "./server/pages/JoinSplitVideo/joinAudioManager";
import { createJoinAudioRouter } from "./server/pages/JoinSplitVideo/joinAudioRoutes";
import { JoinSplitVideoManager } from "./server/pages/JoinSplitVideo/joinSplitVideoManager";
import { createJoinSplitVideoRouter } from "./server/pages/JoinSplitVideo/joinSplitVideoRoutes";
import { createHongguoRouter } from "./src/routes/hongguoRoutes";
import { VideoDubbingPipelineCoordinator } from "./server/pages/VideoDubbing/videoDubbingPipeline";
import { VideoDubbingMediaCoordinator } from "./server/pages/VideoDubbing/videoDubbingMedia";
import { VideoDubbingSeparationCoordinator } from "./server/pages/VideoDubbing/videoDubbingSeparation";
import {
  VideoDubbingMasterCoordinator,
  VideoDubbingMasterRequest,
} from "./server/pages/VideoDubbing/videoDubbingMaster";
import { VideoDubbingMasterEditCoordinator } from "./server/pages/VideoDubbing/videoDubbingMasterEdit";
import { normalizeVieNeuAudioForTimeline } from "./server/pages/VideoDubbing/videoDubbingAudio";
import { vieneuWorkerPool } from "./utils/vieneuWorkerPool";
import {
  cancelSupertonicDownload,
  deleteSupertonicCore,
  deleteSupertonicVoice,
  getReadySupertonicVoices,
  getSupertonicStatus,
  isSupertonicCoreReady,
  isSupertonicEngineLoaded,
  isSupertonicVoiceReady,
  startSupertonicAllDownload,
  startSupertonicCoreDownload,
  startSupertonicVoiceDownload,
  synthesizeSupertonicToWavBuffer,
} from "./utils/supertonicManager";
import {
  cancelCharacterCardReferenceScanJob,
  cancelSubtitleOcrInstall,
  cancelSubtitleOcrJob,
  createCharacterCardReferenceScanJob,
  createSubtitleOcrJob,
  createPersistentSubtitleOcrJob,
  getCharacterCardReferenceScanJob,
  getSubtitleOcrJob,
  getSubtitleOcrMaxUploadBytes,
  getSubtitleOcrInstallStatus,
  getSubtitleOcrWorkerStatus,
  type CharacterCardReferenceScanOptions,
  startSubtitleOcrInstall,
  startSubtitleOcrWorker,
  stopSubtitleOcrWorker,
  type OcrJobOptions,
} from "./server/pages/SubtitleOcr/subtitleOcrManager";
import {
  getGpuExecutionSettings,
  saveGpuExecutionSettings,
  shouldUseGpu,
} from "./utils/gpuExecutionSettings";
import {
  getFileTransferStatus,
  respondToFileTransferRequest,
  setReceivedFilesDirectory,
  startFileTransferSession,
  stopFileTransferSession,
} from "./server/pages/FileTransfer/fileTransferManager";
import freeLLMAPIchatRoutes from "./src/routes/freellmapi-chat";
import freeLLMAPItranlationRoutes from "./src/routes/freellmapi-translation";
import voiceBlend from "./src/routes/voice-blend";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();

const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === "production";

function isLocalSubtitleTranslationRequest(
  req: Request,
  res: Response,
  next: () => void,
) {
  const address = req.socket.remoteAddress?.replace(/^::ffff:/, "");
  if (address !== "127.0.0.1" && address !== "::1") {
    return res.status(403).json({
      success: false,
      error: "Tính năng dịch cục bộ chỉ cho phép truy cập từ máy này.",
    });
  }
  next();
}

interface DatasetPreparationJob {
  id: string;
  status: "processing" | "completed" | "failed";
  progressPercent: number;
  message: string;
  totalChunks?: number;
  completedChunks?: number;
  concurrency?: number;
  chunks?: DatasetChunkStatus[];
  dataset?: Awaited<ReturnType<typeof prepareOfflineDataset>>;
  error?: string;
  updatedAt: number;
}

const datasetPreparationJobs = new Map<string, DatasetPreparationJob>();

type TextToSpeechDatasetSegmentStatus =
  | "waiting"
  | "tts"
  | "openvoice"
  | "clean"
  | "completed"
  | "failed";

interface TextToSpeechDatasetJob {
  id: string;
  status: "processing" | "completed" | "failed";
  progressPercent: number;
  completedClips: number;
  totalClips: number;
  segmentStatuses: TextToSpeechDatasetSegmentStatus[];
  message: string;
  stopRequested: boolean;
  batchMode: boolean;
  batchSize: number;
  stopped?: boolean;
  shutdownScheduledAt?: number;
  shutdownCancelled?: boolean;
  shutdownError?: string;
  dataset?: Pick<
    DatasetInfo,
    "id" | "voiceName" | "totalClips" | "totalDurationSec"
  >;
  error?: string;
  updatedAt: number;
}

interface VoiceBlendRecipe {
  id: string;
  name: string;
  sourceVoice: {
    id: string;
    modelId: string;
    name: string;
    speakerId?: number;
  };
  profileId: string;
  profileName: string;
  createdAt: string;
}

const textToSpeechDatasetJobs = new Map<string, TextToSpeechDatasetJob>();
const activeDatasetExtensionJobs = new Map<string, string>();
const SHUTDOWN_DELAY_SECONDS = 60;
let scheduledDatasetShutdownJobId: string | undefined;

function runWindowsShutdown(action: "schedule" | "cancel") {
  if (process.platform !== "win32") {
    throw new Error("Tự động tắt máy hiện chỉ được hỗ trợ trên Windows.");
  }
  const shutdownCommand =
    action === "schedule"
      ? `[DatasetShutdown]::Schedule([uint32]${SHUTDOWN_DELAY_SECONDS})`
      : "[DatasetShutdown]::Cancel()";
  const script = `
$ErrorActionPreference = 'Stop'
try {
  Add-Type -TypeDefinition @'
using System;
using System.ComponentModel;
using System.Runtime.InteropServices;

public static class DatasetShutdown
{
    [DllImport("advapi32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool InitiateSystemShutdownEx(
        string machineName,
        string message,
        uint timeout,
        bool forceAppsClosed,
        bool rebootAfterShutdown,
        uint reason);

    [DllImport("advapi32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool AbortSystemShutdown(string machineName);

    public static void Schedule(uint timeout)
    {
        if (!InitiateSystemShutdownEx(
            null,
            "Dataset generation completed. The computer will shut down soon.",
            timeout,
            false,
            false,
            0x80000000))
        {
            throw new Win32Exception(Marshal.GetLastWin32Error());
        }
    }

    public static void Cancel()
    {
        if (!AbortSystemShutdown(null))
        {
            throw new Win32Exception(Marshal.GetLastWin32Error());
        }
    }
}
'@
  ${shutdownCommand}
} catch {
  [Console]::Error.WriteLine($_.Exception.Message)
  exit 1
}`;
  const result = spawnSync(
    "powershell.exe",
    ["-NoProfile", "-NonInteractive", "-Command", script],
    {
      encoding: "utf8",
      timeout: 15000,
      windowsHide: true,
    },
  );
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(
      result.stderr?.trim() || `PowerShell thoát với mã ${result.status}.`,
    );
  }
}

function cancelScheduledDatasetShutdown() {
  if (!scheduledDatasetShutdownJobId) return;

  runWindowsShutdown("cancel");
  const job = textToSpeechDatasetJobs.get(scheduledDatasetShutdownJobId);
  if (job) {
    job.shutdownScheduledAt = undefined;
    job.shutdownCancelled = true;
    job.message = "Đã hủy lịch tắt PC.";
    job.updatedAt = Date.now();
  }
  scheduledDatasetShutdownJobId = undefined;
}

function scheduleDatasetShutdown(job: TextToSpeechDatasetJob) {
  if (scheduledDatasetShutdownJobId) {
    throw new Error("Đã có một lịch tắt PC đang chờ.");
  }
  runWindowsShutdown("schedule");
  scheduledDatasetShutdownJobId = job.id;
  job.shutdownScheduledAt = Date.now() + SHUTDOWN_DELAY_SECONDS * 1000;
  job.updatedAt = Date.now();
}

function isDatasetBatchModeActive() {
  return [...textToSpeechDatasetJobs.values()].some(
    (job) => job.batchMode && job.status === "processing",
  );
}
const textToSpeechDatasetPreviewPaths = new Map<
  string,
  { paths: string[]; clipNumberOffset: number }
>();
const MAX_DATASET_UPLOAD_BYTES = 4 * 1024 * 1024 * 1024;
const VOICE_BLEND_STORAGE_DIR = path.resolve(__dirname, "voice_blend_storage");
const VOICE_BLEND_RECIPES_FILE = path.join(
  VOICE_BLEND_STORAGE_DIR,
  "recipes.json",
);

function isVoiceBlendRecipe(value: unknown): value is VoiceBlendRecipe {
  if (typeof value !== "object" || value === null) return false;
  const recipe = value as Record<string, unknown>;
  const sourceVoice = recipe.sourceVoice;
  if (typeof sourceVoice !== "object" || sourceVoice === null) return false;
  const source = sourceVoice as Record<string, unknown>;
  return (
    typeof recipe.id === "string" &&
    typeof recipe.name === "string" &&
    typeof recipe.profileId === "string" &&
    /^[0-9a-f]{16}$/.test(recipe.profileId) &&
    typeof recipe.profileName === "string" &&
    typeof recipe.createdAt === "string" &&
    typeof source.id === "string" &&
    typeof source.modelId === "string" &&
    typeof source.name === "string" &&
    (source.speakerId === undefined ||
      (typeof source.speakerId === "number" &&
        Number.isFinite(source.speakerId)))
  );
}

function readVoiceBlendRecipes(): VoiceBlendRecipe[] {
  if (!fs.existsSync(VOICE_BLEND_RECIPES_FILE)) return [];
  const parsed = JSON.parse(
    fs.readFileSync(VOICE_BLEND_RECIPES_FILE, "utf8"),
  ) as unknown;
  if (!Array.isArray(parsed) || !parsed.every(isVoiceBlendRecipe)) {
    throw new Error("Danh sách công thức giọng đọc không hợp lệ.");
  }
  return parsed;
}

function writeVoiceBlendRecipes(recipes: VoiceBlendRecipe[]) {
  fs.mkdirSync(VOICE_BLEND_STORAGE_DIR, { recursive: true });
  const tempFile = `${VOICE_BLEND_RECIPES_FILE}.${randomUUID()}.tmp`;
  fs.writeFileSync(tempFile, JSON.stringify(recipes, null, 2), "utf8");
  fs.renameSync(tempFile, VOICE_BLEND_RECIPES_FILE);
}

// PID file for Windows Stop-App.bat process tracking
const PID_FILE = path.resolve(__dirname, ".server.pid");
try {
  fs.writeFileSync(PID_FILE, process.pid.toString());
} catch {}

function cleanupPidFile() {
  try {
    if (fs.existsSync(PID_FILE)) fs.unlinkSync(PID_FILE);
  } catch {}
}

function shutdownServer() {
  cleanupPidFile();
  void Promise.all([
    stopF5TtsWorker().catch((error) =>
      console.error("[F5-TTS] Không thể dừng worker:", error),
    ),
    stopOpenVoiceApi().catch((error) =>
      console.error("[OpenVoice] Không thể dừng API:", error),
    ),
  ]).finally(() => process.exit(0));
}

process.on("SIGINT", shutdownServer);
process.on("SIGTERM", shutdownServer);
process.on("exit", () => {
  cleanupPidFile();
  terminateF5TtsWorker();
  terminateOpenVoiceApi();
});

// Windows & cross-platform FFmpeg / FFprobe path resolution
function resolveFfmpegPath(): string {
  if (process.env.FFMPEG_PATH && fs.existsSync(process.env.FFMPEG_PATH)) {
    return process.env.FFMPEG_PATH;
  }
  const winCandidates = [
    path.resolve(__dirname, "ffmpeg.exe"),
    path.resolve(__dirname, "bin", "ffmpeg.exe"),
    path.resolve(__dirname, "ffmpeg", "bin", "ffmpeg.exe"),
    path.join(
      process.env.LOCALAPPDATA || "",
      "Microsoft",
      "WinGet",
      "Links",
      "ffmpeg.exe",
    ),
  ];
  for (const c of winCandidates) {
    if (fs.existsSync(c)) return c;
  }
  return "ffmpeg";
}

function resolveFfprobePath(): string {
  if (process.env.FFPROBE_PATH && fs.existsSync(process.env.FFPROBE_PATH)) {
    return process.env.FFPROBE_PATH;
  }
  const winCandidates = [
    path.resolve(__dirname, "ffprobe.exe"),
    path.resolve(__dirname, "bin", "ffprobe.exe"),
    path.resolve(__dirname, "ffmpeg", "bin", "ffprobe.exe"),
    path.join(
      process.env.LOCALAPPDATA || "",
      "Microsoft",
      "WinGet",
      "Links",
      "ffprobe.exe",
    ),
  ];
  for (const c of winCandidates) {
    if (fs.existsSync(c)) return c;
  }
  return "ffprobe";
}

function checkCommandAvailable(
  command: string,
  args: string[],
): Promise<boolean> {
  return new Promise((resolve) => {
    let settled = false;
    let timeout: NodeJS.Timeout | undefined;
    const finish = (available: boolean) => {
      if (settled) return;
      settled = true;
      if (timeout) clearTimeout(timeout);
      resolve(available);
    };

    try {
      const child = spawn(command, args, { stdio: "ignore" });
      timeout = setTimeout(() => {
        child.kill();
        finish(false);
      }, 10_000);
      child.once("error", () => finish(false));
      child.once("close", (code) => finish(code === 0));
    } catch {
      finish(false);
    }
  });
}

function checkFfmpegAvailable(): Promise<boolean> {
  return checkCommandAvailable(resolveFfmpegPath(), ["-version"]);
}

// Windows & cross-platform eSpeak NG resolution (vital for Vietnamese diacritics / tones)
function resolveEspeakPath(): string {
  if (process.env.ESPEAK_PATH && fs.existsSync(process.env.ESPEAK_PATH)) {
    return process.env.ESPEAK_PATH;
  }
  const programFiles = process.env.ProgramFiles || "C:\\Program Files";
  const programFilesX86 =
    process.env["ProgramFiles(x86)"] || "C:\\Program Files (x86)";
  const localAppData = process.env.LOCALAPPDATA || "";

  const winCandidates = [
    path.resolve(__dirname, "espeak-ng.exe"),
    path.resolve(__dirname, "bin", "espeak-ng.exe"),
    path.resolve(__dirname, "espeak-ng", "espeak-ng.exe"),
    path.resolve(__dirname, "espeak-ng", "bin", "espeak-ng.exe"),
    path.join(programFiles, "eSpeak NG", "espeak-ng.exe"),
    path.join(programFilesX86, "eSpeak NG", "espeak-ng.exe"),
    path.join(localAppData, "Programs", "eSpeak NG", "espeak-ng.exe"),
  ];
  for (const c of winCandidates) {
    if (fs.existsSync(c)) return c;
  }
  return "espeak-ng";
}

function setupEspeakEnvironment() {
  const espeakBin = resolveEspeakPath();
  if (espeakBin && espeakBin !== "espeak-ng" && fs.existsSync(espeakBin)) {
    const espeakDir = path.dirname(espeakBin);
    if (!process.env.PATH?.toLowerCase().includes(espeakDir.toLowerCase())) {
      process.env.PATH = `${espeakDir}${path.delimiter}${process.env.PATH || ""}`;
      console.log(
        `[PiperTTS] Đã thêm thư mục eSpeak NG vào PATH: ${espeakDir}`,
      );
    }
  }

  if (
    process.env.ESPEAK_DATA_PATH &&
    fs.existsSync(process.env.ESPEAK_DATA_PATH)
  ) {
    return;
  }
  const programFiles = process.env.ProgramFiles || "C:\\Program Files";
  const programFilesX86 =
    process.env["ProgramFiles(x86)"] || "C:\\Program Files (x86)";
  const localAppData = process.env.LOCALAPPDATA || "";

  const candidates = [
    path.join(programFiles, "eSpeak NG", "espeak-ng-data"),
    path.join(programFilesX86, "eSpeak NG", "espeak-ng-data"),
    path.join(localAppData, "Programs", "eSpeak NG", "espeak-ng-data"),
    path.resolve(__dirname, "espeak-ng-data"),
    path.resolve(__dirname, "espeak-ng", "espeak-ng-data"),
    "/usr/lib/x86_64-linux-gnu/espeak-ng-data",
    "/usr/share/espeak-ng-data",
    "/usr/local/share/espeak-ng-data",
  ];
  for (const c of candidates) {
    if (fs.existsSync(c)) {
      process.env.ESPEAK_DATA_PATH = c;
      console.log(`[PiperTTS] Cấu hình ESPEAK_DATA_PATH: ${c}`);
      break;
    }
  }
}
setupEspeakEnvironment();

function checkEspeakAvailable(): Promise<boolean> {
  return checkCommandAvailable(resolveEspeakPath(), ["--version"]);
}

// Chained atempo filter for FFmpeg (atempo only accepts 0.5 to 2.0 per filter)
function buildAtempoFilter(speed: number): string {
  if (!speed || isNaN(speed) || speed <= 0) return "atempo=1.0";
  const filters: string[] = [];
  let remaining = speed;
  while (remaining > 2.0) {
    filters.push("atempo=2.0");
    remaining /= 2.0;
  }
  while (remaining < 0.5) {
    filters.push("atempo=0.5");
    remaining /= 0.5;
  }
  filters.push(`atempo=${Number(remaining.toFixed(3))}`);
  return filters.join(",");
}

app.use(express.json({ limit: "150mb" }));
app.use(express.urlencoded({ extended: true, limit: "150mb" }));
app.use("/api/free-llm-chat", freeLLMAPIchatRoutes);
app.use("/api/free-llm-translation", freeLLMAPItranlationRoutes);
app.use(
  "/api/voice-blend",
  (req: Request, res: Response, next: () => void) => {
    const usesOpenVoiceCompute = [
      "/tts",
      "/convert",
      "/profiles",
      "/profiles/blend",
    ].includes(req.path);
    if (
      isDatasetBatchModeActive() &&
      req.method === "POST" &&
      usesOpenVoiceCompute
    ) {
      return res.status(409).json({
        detail: "Batch đang sử dụng OpenVoice; hãy thử lại sau khi hoàn tất.",
      });
    }
    next();
  },
  voiceBlend,
);
app.use("/api/hongguo", createHongguoRouter());

app.post("/api/theme", async (req: Request, res: Response) => {
  try {
    const { code } = req.body ?? {};
    if (
      typeof code !== "string" ||
      !code.includes("createTheme(") ||
      !code.includes("export default theme") ||
      code.length > 100_000
    ) {
      return res.status(400).json({ error: "Nội dung theme.js không hợp lệ." });
    }
    const themePath = path.resolve(__dirname, "src", "theme.js");
    await fs.promises.writeFile(themePath, code, "utf8");
    return res.json({ success: true });
  } catch (error: any) {
    console.error("[Theme] Save error:", error);
    return res
      .status(500)
      .json({ error: error?.message || "Không thể lưu src/theme.js." });
  }
});
const MODELS_DIR = path.resolve(__dirname, "models");
if (!fs.existsSync(MODELS_DIR)) {
  fs.mkdirSync(MODELS_DIR, { recursive: true });
}

const JOBS_DIR = path.resolve(__dirname, "jobs_storage");
if (!fs.existsSync(JOBS_DIR)) {
  fs.mkdirSync(JOBS_DIR, { recursive: true });
}

const STORY_SOUND_LIBRARY_DIR = path.resolve(__dirname, "bgm_storage");
const STORY_SOUND_FOLDERS = {
  music: "music",
  sfx: "sfx",
} as const;
const STORY_SOUND_MIME_TYPES: Record<string, string> = {
  ".aac": "audio/aac",
  ".flac": "audio/flac",
  ".m4a": "audio/mp4",
  ".mp3": "audio/mpeg",
  ".oga": "audio/ogg",
  ".ogg": "audio/ogg",
  ".opus": "audio/ogg",
  ".wav": "audio/wav",
};

const STORIES_DIR = path.resolve(__dirname, "stories_storage");
if (!fs.existsSync(STORIES_DIR)) {
  fs.mkdirSync(STORIES_DIR, { recursive: true });
}
const storyEditorExportUploadDirectory = path.join(
  os.tmpdir(),
  "tts-subtitles-story-editor-uploads",
);
fs.mkdirSync(storyEditorExportUploadDirectory, { recursive: true });
const storyEditorExportUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, callback) =>
      callback(null, storyEditorExportUploadDirectory),
    filename: (_req, _file, callback) =>
      callback(null, `${randomUUID()}.webm`),
  }),
  limits: { fileSize: 8 * 1024 * 1024 * 1024, files: 1 },
});

const VIDEO_DUBBING_DIR = path.resolve(__dirname, "video_dubbing_storage");
const joinAudioManager = new JoinAudioManager({
  ffmpegPath: resolveFfmpegPath(),
  ffprobePath: resolveFfprobePath(),
  storageDirectory: path.resolve(__dirname, "join_audio_storage"),
});
app.use("/api/join-audio", createJoinAudioRouter(joinAudioManager));
const joinSplitVideoManager = new JoinSplitVideoManager({
  ffmpegPath: resolveFfmpegPath(),
  ffprobePath: resolveFfprobePath(),
  storageDirectory: path.resolve(__dirname, "join_split_video_storage"),
});
app.use(
  "/api/join-split-video",
  createJoinSplitVideoRouter(joinSplitVideoManager),
);

const videoDubbingManager = new VideoDubbingManager({
  storageDirectory: VIDEO_DUBBING_DIR,
  ffprobePath: resolveFfprobePath(),
});
const videoDubbingProjects = new VideoDubbingProjects(VIDEO_DUBBING_DIR);
const videoDubbingMediaCoordinator = new VideoDubbingMediaCoordinator(
  videoDubbingManager,
  {
    ffmpegPath: resolveFfmpegPath(),
    ffprobePath: resolveFfprobePath(),
  },
);
const videoDubbingSeparationCoordinator = new VideoDubbingSeparationCoordinator(
  videoDubbingManager,
  {
    pythonPath:
      process.env.VIDEO_DUBBING_SEPARATION_PYTHON ||
      process.env.BGM_PYTHON ||
      process.env.PYTHON ||
      "python",
    ffmpegPath: resolveFfmpegPath(),
    ffprobePath: resolveFfprobePath(),
    isMediaBusy: (jobId) => videoDubbingMediaCoordinator.isBusy(jobId),
  },
);
const videoDubbingMasterCoordinator = new VideoDubbingMasterCoordinator(
  videoDubbingManager,
  {
    isVoiceAvailable: (model) => {
      const voice = AVAILABLE_MODELS.find((item) => item.modelId === model);
      if (voice?.engine === "vieneu" || voice?.id.startsWith("vieneu:")) {
        return checkVieNeuModelAvailable().available;
      }
      if (voice?.engine === "supertonic" || model.startsWith("supertonic:")) {
        return isSupertonicVoiceReady(model);
      }
      return (
        Boolean(voice) ||
        scanCustomModelsOnDisk().some((item) => item.modelId === model)
      );
    },
    isMediaBusy: (jobId) =>
      videoDubbingMediaCoordinator.isBusy(jobId) ||
      videoDubbingSeparationCoordinator.isBusy(jobId),
    onMasterUpdated: (jobId) => {
      const current = videoDubbingManager.getJob(jobId);
      if (current?.audioMix?.sizeBytes) {
        videoDubbingManager.setMediaTask(jobId, "audioMix", {
          ...current.audioMix,
          status: "failed",
          error: "TTS Master đã được thay đổi; hãy tạo lại bản phối.",
        });
      }
      if (current?.videoExport?.sizeBytes) {
        videoDubbingManager.setMediaTask(jobId, "videoExport", {
          ...current.videoExport,
          status: "failed",
          error: "TTS Master đã được thay đổi; MP4 này dùng bản phối cũ.",
        });
      }
    },
    createJob: (request, workingDirectory, maxTimelineDuration) =>
      createTimelineJob(
        {
          items: request.items,
          model: request.model,
          speakerId: request.speakerId,
          options: {
            batchSize: 4,
            minSpeed: request.options.minSpeed,
            maxSpeed: request.options.maxSpeed,
            speedPriority: request.options.speedPriority,
            padSilence: true,
            outputFormat: "wav",
            normalizeNumbers: true,
          },
        },
        workingDirectory,
        maxTimelineDuration,
      ),
    processJob: (job) => {
      job.status = "running";
      job.overallProgress.startTimeMs = Date.now();
      return runJobProcessor(job);
    },
    removeJob: (jobId) => {
      jobs.delete(jobId);
      sseClients.delete(jobId);
      timelineJobDirectories.delete(jobId);
    },
    getAudioDuration,
    ffmpegPath: resolveFfmpegPath(),
  },
);
const videoDubbingPipelineCoordinator = new VideoDubbingPipelineCoordinator(
  videoDubbingManager,
  videoDubbingMasterCoordinator,
  videoDubbingSeparationCoordinator,
  videoDubbingMediaCoordinator,
);
const videoDubbingMasterEditCoordinator = new VideoDubbingMasterEditCoordinator(
  videoDubbingManager,
);
app.use(
  "/api/video-dubbing",
  createVideoDubbingRouter(
    videoDubbingManager,
    videoDubbingMasterCoordinator,
    videoDubbingMediaCoordinator,
    videoDubbingSeparationCoordinator,
    videoDubbingPipelineCoordinator,
    videoDubbingProjects,
    videoDubbingMasterEditCoordinator,
  ),
);
app.post(
  "/api/video-dubbing/jobs/:jobId/character-card-ocr",
  (req: Request, res: Response) => {
    const { jobId } = req.params;
    if (!videoDubbingManager.isValidJobId(jobId)) {
      return res.status(400).json({ error: "ID video không hợp lệ." });
    }
    const job = videoDubbingManager.getJob(jobId);
    let videoPath: string | null;
    try {
      videoPath = videoDubbingManager.getSourceVideoPath(jobId);
    } catch (error) {
      console.error(
        "[VideoDubbing] Không thể xác minh video cho OCR card:",
        error,
      );
      return res
        .status(500)
        .json({ error: "Không thể truy cập video nguồn cho OCR." });
    }
    if (!job || !videoPath || !job.metadata) {
      return res.status(404).json({ error: "Video nguồn chưa sẵn sàng." });
    }
    const installStatus = getSubtitleOcrInstallStatus();
    if (!installStatus.runtimeReady || !installStatus.modelsReady) {
      return res.status(409).json({
        error: "Cần cài bộ nhận diện OCR trước khi tạo card tự động.",
      });
    }

    const timeStart = Number(req.body?.timeStart);
    const requestedDuration = Number(req.body?.durationSeconds);
    const region = req.body?.region;
    const coordinates = [
      region?.left,
      region?.top,
      region?.width,
      region?.height,
    ].map(Number);
    if (
      !Number.isFinite(timeStart) ||
      !Number.isFinite(requestedDuration) ||
      requestedDuration < 0.1 ||
      requestedDuration > 60 ||
      timeStart < 0 ||
      timeStart >= job.metadata.durationSeconds ||
      !coordinates.every(Number.isFinite) ||
      coordinates[0] < 0 ||
      coordinates[1] < 0 ||
      coordinates[2] <= 0 ||
      coordinates[3] <= 0 ||
      coordinates[0] + coordinates[2] > 1 ||
      coordinates[1] + coordinates[3] > 1
    ) {
      return res
        .status(400)
        .json({ error: "Khoảng quét hoặc vùng OCR không hợp lệ." });
    }

    const cropX = Math.floor(coordinates[0] * job.metadata.width);
    const cropY = Math.floor(coordinates[1] * job.metadata.height);
    const cropWidth = Math.max(
      1,
      Math.ceil(coordinates[2] * job.metadata.width),
    );
    const cropHeight = Math.max(
      1,
      Math.ceil(coordinates[3] * job.metadata.height),
    );
    const options: OcrJobOptions = {
      timeStart,
      timeEnd: Math.min(
        job.metadata.durationSeconds,
        timeStart + requestedDuration,
      ),
      confidence: 0,
      similarity: 75,
      maxMergeGap: 0.4,
      brightnessThreshold: null,
      ssimThreshold: 92,
      maxImageWidth: 720,
      framesToSkip: 5,
      minimumDuration: 0.1,
      useFullFrame: false,
      useDualZone: false,
      zone1: "lower",
      zone2: "center",
      cropX,
      cropY,
      cropWidth: Math.min(cropWidth, job.metadata.width - cropX),
      cropHeight: Math.min(cropHeight, job.metadata.height - cropY),
      alignment1: "middle-center",
      alignment2: "middle-center",
      angleClassification: false,
      normalizeTraditional: false,
      cpuThreads: 8,
      useGpu: true,
      ocrBatchSize: 4,
    };
    try {
      const workerStatus = getSubtitleOcrWorkerStatus();
      if (workerStatus.status === "starting") {
        return res.status(409).json({
          error:
            "Đang nạp model OCR thường trực; hãy đợi trạng thái sẵn sàng rồi quét.",
        });
      }
      const createJob =
        workerStatus.status === "ready" || workerStatus.status === "busy"
          ? createPersistentSubtitleOcrJob
          : createSubtitleOcrJob;
      return res.status(202).json({
        success: true,
        job: createJob(randomUUID(), videoPath, options),
      });
    } catch (error) {
      console.error(
        "[VideoDubbing] Không thể bắt đầu OCR card nhân vật:",
        error,
      );
      return res.status(503).json({
        error:
          error instanceof Error
            ? error.message
            : "Không thể bắt đầu OCR card nhân vật.",
      });
    }
  },
);

// VieNeu-TTS v3 Turbo Model Directory (48 kHz Neural TTS)
const VIENEU_MODELS_DIR = path.resolve(MODELS_DIR, "vieneu");
if (!fs.existsSync(VIENEU_MODELS_DIR)) {
  fs.mkdirSync(VIENEU_MODELS_DIR, { recursive: true });
}

function checkVieNeuModelAvailable(): {
  available: boolean;
  fileName?: string;
} {
  if (!fs.existsSync(VIENEU_MODELS_DIR)) return { available: false };
  try {
    const files = fs.readdirSync(VIENEU_MODELS_DIR);
    const match = files.find(
      (f) =>
        (f.endsWith(".gguf") ||
          f.endsWith(".onnx") ||
          f.endsWith(".bin") ||
          f.endsWith(".safetensors")) &&
        fs.statSync(path.join(VIENEU_MODELS_DIR, f)).size > 1000,
    );
    if (match) return { available: true, fileName: match };
  } catch {}
  return { available: false };
}

async function synthesizeVieNeuVoice(
  voiceId: string,
  text: string,
  outputWavPath: string,
  speed = 1.0,
): Promise<{ success: boolean; duration: number }> {
  const catalogVoice = AVAILABLE_MODELS.find(
    (voice) => voice.id === voiceId || voice.modelId === voiceId,
  );
  const vieneuVoice = catalogVoice
    ? catalogVoice.name.replace(/\s+\(VieNeu Turbo\)$/, "")
    : voiceId.replace(/^vieneu:/, "").trim();
  try {
    await vieneuWorkerPool.synthesize(text, vieneuVoice, outputWavPath, speed);
  } catch (error) {
    throw new Error(
      `Không thể tạo VieNeu-TTS: ${error instanceof Error ? error.message : String(error)}`,
    );
  }

  if (!fs.existsSync(outputWavPath) || fs.statSync(outputWavPath).size <= 44) {
    throw new Error("VieNeu worker không tạo được WAV đầu ra hợp lệ.");
  }
  return { success: true, duration: getAudioDuration(outputWavPath) || 0 };
}

function runChildProcess(
  command: string,
  args: string[],
  options: { cwd?: string; env?: NodeJS.ProcessEnv },
): Promise<{ exitCode: number | null; stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    const proc = spawn(command, args, {
      ...options,
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    proc.stdout.setEncoding("utf8");
    proc.stderr.setEncoding("utf8");
    proc.stdout.on("data", (chunk: string) => {
      stdout += chunk;
    });
    proc.stderr.on("data", (chunk: string) => {
      stderr += chunk;
    });
    proc.once("error", reject);
    proc.once("close", (exitCode) => resolve({ exitCode, stdout, stderr }));
  });
}

// In-memory cache for Piper Native TTS instances
const modelCache = new Map<string, any>();
const loadingPromises = new Map<string, Promise<any>>();
const modelCacheSources = new Map<string, string>();
const loadingModelSources = new Map<string, string>();

// Resolve 100% local ONNX model path from models/ directory without any internet dependency
function resolveLocalModelPath(modelId: string): string | null {
  if (!modelId) return null;
  if (modelId.startsWith("vieneu:")) {
    const vn = checkVieNeuModelAvailable();
    return vn.fileName ? path.join(VIENEU_MODELS_DIR, vn.fileName) : null;
  }
  if (modelId.startsWith("supertonic:")) {
    return isSupertonicVoiceReady(modelId)
      ? path.join(
          MODELS_DIR,
          "supertonic-3",
          "voice_styles",
          `${modelId.replace(/^supertonic:/i, "")}.json`,
        )
      : null;
  }
  const cleanId = modelId.replace(/^(local:|hub:)/, "").trim();
  const localKey = `local:${cleanId}`;

  // 1. Check mapping in LOCAL_MODEL_FILES
  const mapped = LOCAL_MODEL_FILES[localKey] || LOCAL_MODEL_FILES[modelId];
  if (mapped) {
    const candidates = Array.isArray(mapped) ? mapped : [mapped];
    for (const cand of candidates) {
      const p = path.join(MODELS_DIR, cand);
      if (fs.existsSync(p)) return p;
    }
  }

  // 2. Check direct .onnx file in MODELS_DIR
  const directPath = path.join(MODELS_DIR, `${cleanId}.onnx`);
  if (fs.existsSync(directPath)) return directPath;

  // 3. Scan MODELS_DIR for any .onnx file that matches cleanId or its variants
  try {
    const files = fs.readdirSync(MODELS_DIR);

    // Exact name match case-insensitive
    const exactMatch = files.find(
      (f) => f.toLowerCase() === `${cleanId.toLowerCase()}.onnx`,
    );
    if (exactMatch) return path.join(MODELS_DIR, exactMatch);

    // Starts with cleanId
    const prefixMatch = files.find(
      (f) =>
        f.toLowerCase().startsWith(cleanId.toLowerCase()) &&
        f.endsWith(".onnx"),
    );
    if (prefixMatch) return path.join(MODELS_DIR, prefixMatch);

    // Contains cleanId base keyword
    const baseName = cleanId.split("-")[0];
    if (baseName && baseName.length >= 3) {
      const baseMatch = files.find(
        (f) =>
          f.toLowerCase().includes(baseName.toLowerCase()) &&
          f.endsWith(".onnx"),
      );
      if (baseMatch) return path.join(MODELS_DIR, baseMatch);
    }
  } catch (err) {
    console.error("[PiperTTS] Error scanning MODELS_DIR:", err);
  }

  // 4. Default fallback: check if Hoài My default model is available
  const defaultCandidate = path.join(
    MODELS_DIR,
    "hoaimy-vietnamese-vi-medium-ljkjhi.onnx",
  );
  if (fs.existsSync(defaultCandidate)) {
    console.warn(
      `[PiperTTS] Không tìm thấy file .onnx riêng cho "${modelId}", tự động dùng mô hình Hoài My có sẵn để tiếp tục offline.`,
    );
    return defaultCandidate;
  }

  return null;
}

async function finalizeExternalWavSynthesis(
  tempWav: string,
  outputFormat?: string,
): Promise<{ audio: Buffer; sampleRate: number }> {
  const normalizedWav = tempWav.replace(/\.wav$/, "_22050.wav");
  try {
    normalizeVieNeuAudioForTimeline(
      tempWav,
      normalizedWav,
      resolveFfmpegPath(),
    );
  } catch (error) {
    try {
      fs.rmSync(tempWav, { force: true });
      fs.rmSync(normalizedWav, { force: true });
    } catch {}
    throw error;
  }

  if (outputFormat === "mp3") {
    const tempMp3 = normalizedWav.replace(/\.wav$/, ".mp3");
    const ffmpegBin = resolveFfmpegPath();
    const proc = await runChildProcess(
      ffmpegBin,
      [
        "-y",
        "-i",
        normalizedWav,
        "-codec:a",
        "libmp3lame",
        "-b:a",
        "192k",
        tempMp3,
      ],
      {},
    );
    if (proc.exitCode === 0 && fs.existsSync(tempMp3)) {
      const mp3Buf = fs.readFileSync(tempMp3);
      try {
        fs.unlinkSync(tempWav);
        fs.unlinkSync(normalizedWav);
        fs.unlinkSync(tempMp3);
      } catch {}
      return {
        audio: mp3Buf,
        sampleRate: 22050,
      };
    }
  }

  const audioBuf = fs.readFileSync(normalizedWav);
  try {
    fs.unlinkSync(tempWav);
    fs.unlinkSync(normalizedWav);
  } catch {}
  return {
    audio: audioBuf,
    sampleRate: 22050,
  };
}

async function getOrLoadModel(modelId: string) {
  if (modelId.startsWith("vieneu:")) {
    return {
      isVieNeu: true,
      voiceId: modelId,
      getConfig: () => ({ espeakVoice: "vi" }),
      synthesize: async (text: string, options: any = {}) => {
        const tempWav = path.join(
          JOBS_DIR,
          `vn_${Date.now()}_${Math.random().toString(36).substring(2, 6)}.wav`,
        );
        const speed = options.lengthScale ? 1.0 / options.lengthScale : 1.0;
        await synthesizeVieNeuVoice(modelId, text, tempWav, speed);
        return finalizeExternalWavSynthesis(tempWav, options.outputFormat);
      },
    };
  }

  if (modelId.startsWith("supertonic:")) {
    if (!isSupertonicVoiceReady(modelId)) {
      throw new Error(
        `Mô hình Supertonic 3 cho giọng "${modelId}" chưa được tải. Vui lòng mở Setup -> Voices để tải về.`,
      );
    }
    return {
      isSupertonic: true,
      voiceId: modelId,
      getConfig: () => ({ espeakVoice: "vi" }),
      synthesize: async (text: string, options: any = {}) => {
        const tempWav = path.join(
          JOBS_DIR,
          `st_${Date.now()}_${Math.random().toString(36).substring(2, 6)}.wav`,
        );
        const speed = options.lengthScale ? 1.0 / options.lengthScale : 1.05;
        const { wavBuffer } = await synthesizeSupertonicToWavBuffer(
          modelId,
          text,
          {
            speed,
            lang: options.lang || "vi",
            silenceDuration: options.sentenceSilence ?? 0.3,
          },
        );
        fs.writeFileSync(tempWav, wavBuffer);
        return finalizeExternalWavSynthesis(tempWav, options.outputFormat);
      },
    };
  }

  const cleanId = (modelId || "").replace(/^(local:|hub:)/, "").trim();
  const normalizedModelId = `local:${cleanId}`;
  const localOnnxPath = resolveLocalModelPath(modelId);
  if (!localOnnxPath || !fs.existsSync(localOnnxPath)) {
    throw new Error(
      `Không tìm thấy file mô hình (.onnx) cho "${modelId}" trong thư mục "${MODELS_DIR}". Vui lòng đảm bảo bạn đã lưu file .onnx vào thư mục models/ để sử dụng offline 100%.`,
    );
  }
  const modelStat = fs.statSync(localOnnxPath);
  const modelSource = `${path.resolve(localOnnxPath)}:${modelStat.size}:${modelStat.mtimeMs}`;

  if (modelCache.has(normalizedModelId)) {
    if (modelCacheSources.get(normalizedModelId) === modelSource) {
      return modelCache.get(normalizedModelId);
    }
    modelCache.delete(normalizedModelId);
    modelCache.delete(modelId);
  }
  if (modelCache.has(modelId)) {
    if (modelCacheSources.get(normalizedModelId) === modelSource) {
      return modelCache.get(modelId);
    }
    modelCache.delete(normalizedModelId);
    modelCache.delete(modelId);
  }

  if (
    loadingPromises.has(normalizedModelId) &&
    loadingModelSources.get(normalizedModelId) === modelSource
  ) {
    return await loadingPromises.get(normalizedModelId);
  }
  if (
    loadingPromises.has(modelId) &&
    loadingModelSources.get(normalizedModelId) === modelSource
  ) {
    return await loadingPromises.get(modelId);
  }

  const loadPromise = (async () => {
    console.log(
      `[PiperTTS] Loading local model "${normalizedModelId}" (input: ${modelId})...`,
    );
    const startTime = Date.now();
    const espeakBin = resolveEspeakPath();
    console.log(
      `[PiperTTS] Loading local ONNX file: "${localOnnxPath}" (100% offline, zero internet calls)`,
    );
    const tts = await PiperNativeTTS.load({
      modelPath: localOnnxPath,
      espeakBinary: espeakBin,
    });
    console.log(
      `[PiperTTS] Local model "${normalizedModelId}" loaded successfully in ${Date.now() - startTime}ms (espeakBinary: ${espeakBin}).`,
    );
    if (loadingModelSources.get(normalizedModelId) === modelSource) {
      modelCache.set(normalizedModelId, tts);
      modelCache.set(modelId, tts);
      modelCacheSources.set(normalizedModelId, modelSource);
    }
    return tts;
  })();

  loadingPromises.set(normalizedModelId, loadPromise);
  loadingPromises.set(modelId, loadPromise);
  loadingModelSources.set(normalizedModelId, modelSource);
  return await loadPromise;
}

// Preload the default Hoài My voice at server startup (100% Offline)
(async () => {
  try {
    console.log(
      "[PiperTTS] Preloading default model (100% offline):",
      DEFAULT_MODEL,
    );
    await getOrLoadModel(DEFAULT_MODEL);
    console.log(
      "[PiperTTS] Default model Hoài My is ready for instant offline synthesis!",
    );
  } catch (err) {
    console.error("[PiperTTS] Error preloading default model:", err);
  }
})();

interface TextNormalizationOptions {
  normalizeNumbers?: boolean;
  customReplacements?: { from: string; to: string }[];
}

function normalizeVietnameseText(
  input: string,
  options?: TextNormalizationOptions,
): string {
  if (!input) return "";

  // 1. Chuẩn hóa NFC: Biến đổi toàn bộ ký tự Unicode tổ hợp (NFD) thành Unicode dựng sẵn (NFC).
  // Điều này cực kỳ quan trọng để eSpeak-NG nhận dạng đúng nguyên âm tiếng Việt có dấu thanh điệu.
  let text = input.normalize("NFC");

  // 2. Loại bỏ ký tự BOM nếu file SRT được lưu dưới dạng UTF-8 with BOM
  if (text.charCodeAt(0) === 0xfeff) {
    text = text.slice(1);
  }

  // 3. Áp dụng quy tắc từ điển thay thế tùy chỉnh nếu có
  if (
    options?.customReplacements &&
    Array.isArray(options.customReplacements)
  ) {
    for (const rule of options.customReplacements) {
      if (rule.from && rule.from.trim()) {
        try {
          const escaped = rule.from.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
          text = text.replace(new RegExp(escaped, "gi"), rule.to || "");
        } catch {}
      }
    }
  }

  // 4. Chuẩn hóa số và tiền tệ tiếng Việt (Khắc phục triệt để lỗi "5.000" bị đọc thành "5 không không không")
  if (options?.normalizeNumbers !== false) {
    text = normalizeVietnameseDollars(text);

    // 4.1. Dấu chấm hàng nghìn: 5.000 -> 5000, 1.250.000 -> 1250000, 50.000 -> 50000
    // Khớp khi có đúng 3 chữ số sau dấu chấm và không phải là số thập phân
    text = text.replace(/\b(\d{1,3})(?:\.(\d{3}))+(?!\d)/g, (match) =>
      match.replace(/\./g, ""),
    );

    // 4.2. Dấu phẩy hàng nghìn: 5,000 -> 5000, 1,000,000 -> 1000000
    text = text.replace(/\b(\d{1,3})(?:,(\d{3}))+(?!\d)/g, (match) =>
      match.replace(/,/g, ""),
    );

    // 4.3. Tiền tệ tiếng Việt: 5000đ, 5.000 VNĐ, 50.000 đồng -> 50000 đồng
    text = text.replace(
      /(\d+)\s*(?:đ|vnđ|vnd|đồng)(?=$|[^\p{L}\p{N}])/giu,
      "$1 đồng",
    );

    text = normalizeVietnameseUnits(text);

    // 4.5. Phần trăm: 50% -> 50 phần trăm
    text = text.replace(/(\d+)\s*%/g, "$1 phần trăm");

    // 4.6. Viết tắt nghìn/triệu thông dụng: 50k -> 50 nghìn, 2tr -> 2 triệu
    text = text.replace(/\b(\d+)\s*k(?=$|[^\p{L}\p{N}])/giu, "$1 nghìn");
    text = text.replace(/\b(\d+)\s*tr(?=$|[^\p{L}\p{N}])/giu, "$1 triệu");

    // 4.7. Số thập phân: 3.5 -> 3 phẩy 5, 0.75 -> 0 phẩy 75
    text = text.replace(/\b(\d+)\.(\d{1,2})\b/g, "$1 phẩy $2");
    text = text.replace(/\b(\d+),(\d{1,2})\b/g, "$1 phẩy $2");

    // 4.8. Ngày tháng năm: 20/10/2026 -> ngày 20 tháng 10 năm 2026
    text = text.replace(
      /\b(\d{1,2})\/(\d{1,2})\/(\d{4})\b/g,
      "ngày $1 tháng $2 năm $3",
    );
  }

  // 5. Chuẩn hóa dấu câu và khoảng trắng
  return text
    .replace(/，/g, ", ")
    .replace(/。/g, ". ")
    .replace(/！/g, "! ")
    .replace(/？/g, "? ")
    .replace(/；/g, "; ")
    .replace(/：/g, ": ")
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/[–—]/g, " - ")
    .replace(/([,;:?!])([^\s0-9])/g, "$1 $2")
    .replace(/\.{3,}/g, "...")
    .replace(/[ \t]+/g, " ")
    .trim();
}

function applyVietnameseRPronunciation(
  text: string,
  modelId: string,
  espeakVoice: string,
): string {
  const normalizedModelId = modelId.replace(/^(?:local:|hub:)/i, "");
  if (
    !/^hoaimy-vietnamese-vi-/i.test(normalizedModelId) ||
    !/^vi(?:[-_]|$)/i.test(espeakVoice)
  ) {
    return text;
  }

  return text.replace(/(^|[^\p{L}\p{N}\[])r(?=[\p{L}])/giu, "$1\uE000");
}

function createWavHeader(
  dataLength: number,
  sampleRate = 22050,
  channels = 1,
  bitsPerSample = 16,
): Buffer {
  const byteRate = sampleRate * channels * (bitsPerSample / 8);
  const blockAlign = channels * (bitsPerSample / 8);
  const buffer = Buffer.alloc(44);

  buffer.write("RIFF", 0);
  buffer.writeUInt32LE(36 + dataLength, 4);
  buffer.write("WAVE", 8);
  buffer.write("fmt ", 12);
  buffer.writeUInt32LE(16, 16); // Subchunk1Size
  buffer.writeUInt16LE(1, 20); // AudioFormat (PCM)
  buffer.writeUInt16LE(channels, 22);
  buffer.writeUInt32LE(sampleRate, 24);
  buffer.writeUInt32LE(byteRate, 28);
  buffer.writeUInt16LE(blockAlign, 32);
  buffer.writeUInt16LE(bitsPerSample, 34);
  buffer.write("data", 36);
  buffer.writeUInt32LE(dataLength, 40);

  return buffer;
}

function getWavDuration(filePath: string): number {
  try {
    const buf = fs.readFileSync(filePath);
    if (buf.length >= 44 && buf.toString("ascii", 0, 4) === "RIFF") {
      const byteRate = buf.readUInt32LE(28);
      let pos = 12;
      while (pos + 8 <= buf.length) {
        const chunkId = buf.toString("ascii", pos, pos + 4);
        const chunkSize = buf.readUInt32LE(pos + 4);
        if (chunkId === "data") {
          if (byteRate > 0) {
            return chunkSize / byteRate;
          }
          break;
        }
        pos += 8 + chunkSize;
      }
    }
  } catch {}
  return 0;
}

function getAudioDuration(filePath: string): number {
  if (filePath.toLowerCase().endsWith(".wav")) {
    const wavDur = getWavDuration(filePath);
    if (wavDur > 0) return wavDur;
  }
  try {
    const ffprobeBin = resolveFfprobePath();
    const res = spawnSync(
      ffprobeBin,
      [
        "-v",
        "error",
        "-show_entries",
        "format=duration",
        "-of",
        "default=noprint_wrappers=1:nokey=1",
        filePath,
      ],
      { encoding: "utf8" },
    );
    if (res.status === 0 && res.stdout) {
      return parseFloat(res.stdout.trim()) || 0;
    }
  } catch (e) {
    console.error("Error getting duration for:", filePath, e);
  }
  return 0;
}

// Trims silence or specified milliseconds from beginning and end of audio
function trimAudioFile(
  inputPath: string,
  outputPath: string,
  trimStartMs: number,
  trimEndMs: number,
): { success: boolean; trimmedDuration: number } {
  const rawDur = getAudioDuration(inputPath);
  if (!rawDur || rawDur <= 0.05) {
    if (inputPath !== outputPath) {
      try {
        fs.copyFileSync(inputPath, outputPath);
      } catch {}
    }
    return { success: true, trimmedDuration: rawDur || 0 };
  }

  let startSec = Math.max(0, (trimStartMs || 0) / 1000);
  let endTrimSec = Math.max(0, (trimEndMs || 0) / 1000);

  if (startSec <= 0 && endTrimSec <= 0) {
    if (inputPath !== outputPath) {
      try {
        fs.copyFileSync(inputPath, outputPath);
      } catch {}
    }
    return { success: true, trimmedDuration: rawDur };
  }

  // Ensure we don't trim more than total duration (leave at least 50ms)
  const minKeep = 0.05;
  if (startSec + endTrimSec >= rawDur - minKeep) {
    const available = Math.max(0.01, rawDur - minKeep);
    const ratio = available / (startSec + endTrimSec);
    startSec = Number((startSec * ratio).toFixed(4));
    endTrimSec = Number((endTrimSec * ratio).toFixed(4));
  }

  const durationSec = Math.max(0.05, rawDur - startSec - endTrimSec);

  try {
    const ffmpegBin = resolveFfmpegPath();
    // atrim filter with asetpts resets timestamps cleanly
    const filterStr = `atrim=start=${startSec.toFixed(3)}:duration=${durationSec.toFixed(3)},asetpts=PTS-STARTPTS`;
    const res = spawnSync(ffmpegBin, [
      "-y",
      "-i",
      inputPath,
      "-filter:a",
      filterStr,
      outputPath,
    ]);
    if (
      res.status === 0 &&
      fs.existsSync(outputPath) &&
      fs.statSync(outputPath).size > 44
    ) {
      const trimmedDur = getAudioDuration(outputPath);
      return { success: true, trimmedDuration: trimmedDur || durationSec };
    }
  } catch (err) {
    console.error("[Trim Error]", err);
  }

  // Fallback
  if (inputPath !== outputPath) {
    try {
      fs.copyFileSync(inputPath, outputPath);
    } catch {}
  }
  return { success: false, trimmedDuration: rawDur };
}

// -------------------------------------------------------------
// SUBTITLE TIMELINE JOB MANAGER WITH REAL-TIME SSE
// -------------------------------------------------------------

interface SubtitleItem {
  id: string;
  index: number;
  startTime: number;
  endTime: number;
  text: string;
  targetDuration: number;
  originalDuration?: number;
  finalDuration?: number;
  appliedSpeed?: number;
  status:
    | "pending"
    | "generating"
    | "adjusting"
    | "completed"
    | "failed"
    | "retrying";
  audioUrl?: string;
  error?: string;
  warning?: string;
  retryCount?: number;
}

interface LogEntry {
  id: string;
  timestamp: string;
  level: "INFO" | "SUCCESS" | "WARNING" | "ERROR";
  message: string;
}

interface ProcessingStage {
  id: number;
  name: string;
  status: "pending" | "running" | "completed" | "failed";
  detail?: string;
}

interface TimelineJobOptions {
  batchSize: number;
  maxSpeed: number;
  minSpeed: number;
  speedPriority: "balanced" | "strict" | "natural";
  padSilence: boolean;
  trimStartMs?: number;
  trimEndMs?: number;
  videoDuration?: number;
  maxTimelineDuration?: number;
  outputFormat: "mp3" | "wav";
  normalizeNumbers?: boolean;
  customReplacements?: { from: string; to: string }[];
}

interface TimelineJob {
  id: string;
  model: string;
  speakerId?: number;
  items: SubtitleItem[];
  stages: ProcessingStage[];
  logs: LogEntry[];
  status: "idle" | "running" | "paused" | "cancelled" | "completed";
  overallProgress: {
    total: number;
    completed: number;
    running: number;
    queued: number;
    failed: number;
    percent: number;
    totalBatches: number;
    currentBatch: number;
    batchSize: number;
    speedItemsPerSec?: number;
    startTimeMs?: number;
    elapsedMs: number;
    estimatedRemainingMs?: number;
  };
  options: TimelineJobOptions;
  masterAudio?: {
    url: string;
    duration: number;
    format: "mp3" | "wav";
    sizeBytes: number;
  };
}

const jobs = new Map<string, TimelineJob>();
const sseClients = new Map<string, Set<Response>>();
const timelineJobDirectories = new Map<string, string>();

function getTimelineJobDirectory(jobId: string): string {
  return timelineJobDirectories.get(jobId) || path.join(JOBS_DIR, jobId);
}

// -------------------------------------------------------------
// STORYTELLING TYPES & STATE
// -------------------------------------------------------------
export interface StoryCharacter {
  id: string;
  name: string;
  voiceId: string;
  speakerId?: number;
  speed: number;
  color?: string;
}

export interface StoryParagraph {
  id: string;
  index: number;
  characterId: string;
  text: string;
  pauseBefore?: number;
  speed?: number;
  audioUrl?: string;
  duration?: number;
  voiceEffectPresetId?: string;
  voiceEffectSettings?: Record<string, number>;
  status: "pending" | "generating" | "completed" | "failed";
  error?: string;
}

export interface StoryJob {
  id: string;
  title: string;
  rawContent?: string;
  paragraphs: StoryParagraph[];
  timelineCues?: StoryTimelineCue[];
  musicTracks?: StoryMusicTrack[];
  videoEditorSettings?: StoryVideoEditorSettings;
  characters: StoryCharacter[];
  gapMs: number;
  outputFormat: "mp3" | "wav";
  status: "idle" | "running" | "completed" | "failed";
  progress: {
    total: number;
    completed: number;
    percent: number;
    currentParagraphIndex?: number;
  };
  masterAudio?: {
    url: string;
    downloadUrl: string;
    duration: number;
    format: "mp3" | "wav";
    sizeBytes: number;
  };
  timelineMasterAudio?: StoryMasterAudio;
  logs: LogEntry[];
  error?: string;
  createdAt?: string;
  updatedAt?: string;
}

const storyJobs = new Map<string, StoryJob>();
const storySseClients = new Map<string, Set<Response>>();
const storyStopRequests = new Set<string>();
const activeTimelineMasterAudioRenders = new Set<string>();

function getTimelineMasterAudioPath(storyId: string) {
  return path.join(STORIES_DIR, storyId, "timeline-master.mp3");
}

function clearTimelineMasterAudio(story: StoryJob) {
  story.timelineMasterAudio = undefined;
  fs.rmSync(getTimelineMasterAudioPath(story.id), { force: true });
}

function storyParagraphHasSavedAudio(
  story: StoryJob,
  paragraph: StoryParagraph,
) {
  const paragraphAudioPath = path.join(
    STORIES_DIR,
    story.id,
    "paragraphs",
    `para_${paragraph.index}.wav`,
  );
  return (
    (Boolean(paragraph.audioUrl) ||
      paragraph.status === "completed" ||
      paragraph.status === "generating") &&
    fs.existsSync(paragraphAudioPath)
  );
}

function reconcileStoryParagraphAudio(story: StoryJob) {
  let changed = false;
  let completedCount = 0;
  const total = story.paragraphs.length;
  story.progress ??= { total, completed: 0, percent: 0 };

  for (const paragraph of story.paragraphs) {
    const paragraphAudioPath = path.join(
      STORIES_DIR,
      story.id,
      "paragraphs",
      `para_${paragraph.index}.wav`,
    );
    const hasAudioFile =
      (Boolean(paragraph.audioUrl) ||
        paragraph.status === "completed" ||
        paragraph.status === "generating") &&
      fs.existsSync(paragraphAudioPath);

    if (hasAudioFile) {
      completedCount += 1;
      const stat = fs.statSync(paragraphAudioPath);
      const audioUrl = `/api/stories/${story.id}/paragraph-audio/${paragraph.index}?t=${Math.trunc(stat.mtimeMs)}`;
      const duration =
        paragraph.duration && paragraph.duration > 0
          ? paragraph.duration
          : getAudioDuration(paragraphAudioPath);

      if (paragraph.status !== "completed") {
        paragraph.status = "completed";
        changed = true;
      }
      if (paragraph.audioUrl !== audioUrl) {
        paragraph.audioUrl = audioUrl;
        changed = true;
      }
      if (duration > 0 && paragraph.duration !== Number(duration.toFixed(2))) {
        paragraph.duration = Number(duration.toFixed(2));
        changed = true;
      }
      if (paragraph.error) {
        paragraph.error = undefined;
        changed = true;
      }
    } else {
      if (
        paragraph.status === "completed" ||
        paragraph.status === "generating"
      ) {
        paragraph.status = "pending";
        changed = true;
      }
      if (paragraph.audioUrl) {
        paragraph.audioUrl = undefined;
        changed = true;
      }
      if (paragraph.duration !== undefined) {
        paragraph.duration = undefined;
        changed = true;
      }
      if (paragraph.voiceEffectPresetId !== undefined) {
        paragraph.voiceEffectPresetId = undefined;
        changed = true;
      }
      if (paragraph.voiceEffectSettings !== undefined) {
        paragraph.voiceEffectSettings = undefined;
        changed = true;
      }
      const staleTimelineCues = story.timelineCues?.filter(
        (cue) =>
          cue.paragraphId === paragraph.id &&
          (cue.audioUrl || cue.voiceEffectPresetId || cue.voiceEffectSettings),
      );
      if (staleTimelineCues?.length) {
        story.timelineCues = story.timelineCues?.map((cue) =>
          cue.paragraphId === paragraph.id
            ? {
                ...cue,
                audioUrl: "",
                voiceEffectPresetId: undefined,
                voiceEffectSettings: undefined,
              }
            : cue,
        );
        changed = true;
      }
      const sourceAudioPath = path.join(
        STORIES_DIR,
        story.id,
        "paragraphs",
        `para_${paragraph.index}.source.wav`,
      );
      if (fs.existsSync(sourceAudioPath)) {
        fs.rmSync(sourceAudioPath, { force: true });
      }
    }
  }

  const hasMasterFile = ["master.mp3", "master.wav"].some((filename) =>
    fs.existsSync(path.join(STORIES_DIR, story.id, filename)),
  );
  const nextStatus =
    total > 0 && completedCount === total && hasMasterFile
      ? "completed"
      : "idle";
  if (story.status !== nextStatus) {
    story.status = nextStatus;
    changed = true;
  }

  const nextProgress = {
    total,
    completed: completedCount,
    percent: total ? Math.round((completedCount / total) * 100) : 0,
    currentParagraphIndex: undefined,
  };
  if (
    story.progress.total !== nextProgress.total ||
    story.progress.completed !== nextProgress.completed ||
    story.progress.percent !== nextProgress.percent ||
    story.progress.currentParagraphIndex !== undefined
  ) {
    story.progress = nextProgress;
    changed = true;
  }

  if (!hasMasterFile && story.masterAudio) {
    story.masterAudio = undefined;
    changed = true;
  }
  if (
    story.timelineMasterAudio &&
    !fs.existsSync(getTimelineMasterAudioPath(story.id))
  ) {
    story.timelineMasterAudio = undefined;
    changed = true;
  }

  return changed;
}

function broadcastStoryEvent(jobId: string, eventName: string, data: any) {
  const clients = storySseClients.get(jobId);
  if (!clients || clients.size === 0) return;
  const payload = `event: ${eventName}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const res of clients) {
    try {
      res.write(payload);
    } catch {
      clients.delete(res);
    }
  }
}

function addStoryLog(
  job: StoryJob,
  level: "INFO" | "SUCCESS" | "WARNING" | "ERROR",
  message: string,
) {
  const entry: LogEntry = {
    id: `slog_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
    timestamp: new Date().toLocaleTimeString("vi-VN"),
    level,
    message,
  };
  job.logs.push(entry);
  broadcastStoryEvent(job.id, "log", entry);
}

function saveStoryToDisk(story: StoryJob): boolean {
  try {
    if (!fs.existsSync(STORIES_DIR)) {
      fs.mkdirSync(STORIES_DIR, { recursive: true });
    }
    const filePath = path.join(STORIES_DIR, `${story.id}.json`);
    fs.writeFileSync(filePath, JSON.stringify(story, null, 2), "utf-8");
    return true;
  } catch (err) {
    console.error(`[Story] Lỗi lưu truyện ${story.id}:`, err);
    return false;
  }
}

const DEFAULT_SAMPLE_STORY: StoryJob = {
  id: "story_sample_rua_va_tho",
  title: "Rùa và Thỏ (Truyện Ngụ Ngôn)",
  rawContent: `Ngày xửa ngày xưa, trong một khu rừng xanh tươi, có một chú Thỏ vô cùng kiêu ngạo vì tài chạy nhanh của mình.

Đố ai trong khu rừng này chạy nhanh bằng ta! Bác Gấu, chú Sóc hay anh Rùa chậm chạp đều không phải là đối thủ!

Nghe thấy lời thách thức của Thỏ, chú Rùa chậm rãi ngẩng đầu lên và bình tĩnh đáp lại.

Anh Thỏ đừng vội tự phụ. Nếu anh đồng ý, tôi và anh hãy cùng nhau thi chạy một chặng đường xem ai về đích trước nhé!

Ha ha! Anh Rùa mà cũng đòi thi chạy với ta sao? Được lắm, ta sẽ cho anh thấy ai mới là quán quân của khu rừng này!

Thế là cuộc đua bắt đầu. Thỏ cậy mình chạy nhanh nên vừa đi vừa hái hoa bắt bướm rồi nằm ngủ dưới gốc cây. Trong khi đó, Rùa từng bước kiên trì không hề dừng lại và đã về đích trước sự ngỡ ngàng của tất cả muôn loài.`,
  characters: [
    {
      id: "char_narrator",
      name: "Người kể chuyện",
      voiceId: DEFAULT_MODEL,
      speed: 1.0,
      color: "amber",
    },
    {
      id: "char_tho",
      name: "Chú Thỏ Kiêu Ngạo",
      voiceId: "local:doanhdoanh-vietnamese-vi-congchualong",
      speed: 1.15,
      color: "blue",
    },
    {
      id: "char_rua",
      name: "Chú Rùa Chăm Chỉ",
      voiceId: "local:huyenngoc-vietnamese-vi-medium-ljkjhi",
      speed: 0.95,
      color: "emerald",
    },
  ],
  paragraphs: [
    {
      id: "p_1",
      index: 1,
      characterId: "char_narrator",
      text: "Ngày xửa ngày xưa, trong một khu rừng xanh tươi, có một chú Thỏ vô cùng kiêu ngạo vì tài chạy nhanh của mình.",
      status: "pending",
    },
    {
      id: "p_2",
      index: 2,
      characterId: "char_tho",
      text: "Đố ai trong khu rừng này chạy nhanh bằng ta! Bác Gấu, chú Sóc hay anh Rùa chậm chạp đều không phải là đối thủ!",
      status: "pending",
    },
    {
      id: "p_3",
      index: 3,
      characterId: "char_narrator",
      text: "Nghe thấy lời thách thức của Thỏ, chú Rùa chậm rãi ngẩng đầu lên và bình tĩnh đáp lại.",
      status: "pending",
    },
    {
      id: "p_4",
      index: 4,
      characterId: "char_rua",
      text: "Anh Thỏ đừng vội tự phụ. Nếu anh đồng ý, tôi và anh hãy cùng nhau thi chạy một chặng đường xem ai về đích trước nhé!",
      status: "pending",
    },
    {
      id: "p_5",
      index: 5,
      characterId: "char_tho",
      text: "Ha ha! Anh Rùa mà cũng đòi thi chạy với ta sao? Được lắm, ta sẽ cho anh thấy ai mới là quán quân của khu rừng này!",
      status: "pending",
    },
    {
      id: "p_6",
      index: 6,
      characterId: "char_narrator",
      text: "Thế là cuộc đua bắt đầu. Thỏ cậy mình chạy nhanh nên vừa đi vừa hái hoa bắt bướm rồi nằm ngủ dưới gốc cây. Trong khi đó, Rùa từng bước kiên trì không hề dừng lại và đã về đích trước sự ngỡ ngàng của tất cả muôn loài.",
      status: "pending",
    },
  ],
  gapMs: 300,
  outputFormat: "mp3",
  status: "idle",
  progress: {
    total: 6,
    completed: 0,
    percent: 0,
  },
  logs: [],
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
};

function loadAllStoriesFromDisk() {
  try {
    if (!fs.existsSync(STORIES_DIR)) {
      fs.mkdirSync(STORIES_DIR, { recursive: true });
    }
    const files = fs.readdirSync(STORIES_DIR);
    for (const f of files) {
      if (f.endsWith(".json")) {
        const fullPath = path.join(STORIES_DIR, f);
        try {
          const content = fs.readFileSync(fullPath, "utf-8");
          const story: StoryJob = JSON.parse(content);
          if (story && story.id) {
            const storyDir = path.join(STORIES_DIR, story.id);
            const masterWav = path.join(storyDir, "master.wav");
            const masterMp3 = path.join(storyDir, "master.mp3");
            if (fs.existsSync(masterMp3)) {
              const stat = fs.statSync(masterMp3);
              story.masterAudio = {
                url: `/api/stories/${story.id}/master-audio?format=mp3`,
                downloadUrl: `/api/stories/${story.id}/master-audio?format=mp3&download=1`,
                duration:
                  story.masterAudio?.duration ||
                  getAudioDuration(masterMp3) ||
                  0,
                format: "mp3",
                sizeBytes: stat.size,
              };
            } else if (fs.existsSync(masterWav)) {
              const stat = fs.statSync(masterWav);
              story.masterAudio = {
                url: `/api/stories/${story.id}/master-audio?format=wav`,
                downloadUrl: `/api/stories/${story.id}/master-audio?format=wav&download=1`,
                duration:
                  story.masterAudio?.duration ||
                  getAudioDuration(masterWav) ||
                  0,
                format: "wav",
                sizeBytes: stat.size,
              };
            }
            if (story.status === "running") {
              story.status = "idle";
            }
            if (reconcileStoryParagraphAudio(story)) {
              saveStoryToDisk(story);
            }
            storyJobs.set(story.id, story);
          }
        } catch (e) {
          console.error(`[Story] Lỗi phân tích file truyện ${f}:`, e);
        }
      }
    }
    if (storyJobs.size === 0) {
      storyJobs.set(DEFAULT_SAMPLE_STORY.id, DEFAULT_SAMPLE_STORY);
      saveStoryToDisk(DEFAULT_SAMPLE_STORY);
    }
    console.log(
      `[Story] Đã nạp ${storyJobs.size} truyện từ thư mục lưu trữ stories_storage.`,
    );
  } catch (err) {
    console.error("[Story] Lỗi nạp danh sách truyện:", err);
  }
}

// Synthesize a single paragraph with its character and speed configuration
async function synthesizeSingleStoryParagraph(
  story: StoryJob,
  para: StoryParagraph,
  clean = false,
): Promise<void> {
  const storyDir = path.join(STORIES_DIR, story.id);
  const paraDir = path.join(storyDir, "paragraphs");
  if (!fs.existsSync(paraDir)) {
    fs.mkdirSync(paraDir, { recursive: true });
  }

  const char = story.characters.find((c) => c.id === para.characterId) ||
    story.characters[0] || {
      id: "default",
      name: "Người kể chuyện",
      voiceId: DEFAULT_MODEL,
      speed: 1.0,
    };

  const tts = await getOrLoadModel(char.voiceId);
  const cleaned = normalizeVietnameseText(para.text);
  const espeakVoice = tts.getConfig().espeakVoice || "vi";
  const synthesisText = applyVietnameseRPronunciation(
    cleaned,
    char.voiceId,
    espeakVoice,
  );

  const effectiveSpeed =
    para.speed !== undefined &&
    !isNaN(Number(para.speed)) &&
    Number(para.speed) > 0
      ? Number(para.speed)
      : Number(char.speed) || 1.0;
  const speed = Math.max(0.5, Math.min(2.0, effectiveSpeed));
  const lengthScale = 1.0 / speed;

  const synthRes = await tts.synthesize(synthesisText, {
    outputFormat: "wav",
    lengthScale,
    speakerId: char.speakerId,
  });

  const paraWavPath = path.join(paraDir, `para_${para.index}.wav`);
  let audio = synthRes.audio as Buffer;
  if (clean) {
    const cleanResult = await cleanF5TtsAudio(
      audio,
      cleaned,
      "wav",
      resolveFfmpegPath(),
    );
    const normalizationDir = fs.mkdtempSync(
      path.join(os.tmpdir(), "story-f5-clean-"),
    );
    try {
      const cleanPath = path.join(normalizationDir, "clean.wav");
      const normalizedPath = path.join(normalizationDir, "normalized.wav");
      fs.writeFileSync(cleanPath, cleanResult.audio);
      const normalizeResult = await runChildProcess(
        resolveFfmpegPath(),
        [
          "-hide_banner",
          "-loglevel",
          "error",
          "-y",
          "-i",
          cleanPath,
          "-vn",
          "-ac",
          "1",
          "-ar",
          "22050",
          "-c:a",
          "pcm_s16le",
          normalizedPath,
        ],
        {},
      );
      if (
        normalizeResult.exitCode !== 0 ||
        !fs.existsSync(normalizedPath) ||
        fs.statSync(normalizedPath).size <= 44
      ) {
        throw new Error(
          `Không thể chuẩn hóa audio Clean cho đoạn #${para.index}: ${normalizeResult.stderr.trim().slice(-1000)}`,
        );
      }
      audio = fs.readFileSync(normalizedPath);
    } finally {
      fs.rmSync(normalizationDir, { recursive: true, force: true });
    }
  }
  fs.writeFileSync(paraWavPath, audio);

  const sourceAudioPath = path.join(paraDir, `para_${para.index}.source.wav`);
  if (fs.existsSync(sourceAudioPath))
    fs.rmSync(sourceAudioPath, { force: true });
  para.voiceEffectPresetId = undefined;
  para.voiceEffectSettings = undefined;
  const dur = getAudioDuration(paraWavPath) || 0;
  para.duration = Number(dur.toFixed(2));
  const audioUrl = `/api/stories/${story.id}/paragraph-audio/${para.index}?t=${Date.now()}`;
  para.audioUrl = audioUrl;
  para.status = "completed";
  para.error = undefined;
  story.timelineCues = story.timelineCues?.map((cue) =>
    cue.paragraphId === para.id
      ? {
          ...cue,
          audioUrl,
          voiceEffectPresetId: undefined,
          voiceEffectSettings: undefined,
        }
      : cue,
  );
}

// Fast merge of already-generated paragraph WAVs with custom pauses into master audio
async function mergeStoryParagraphsToMaster(story: StoryJob): Promise<boolean> {
  const storyDir = path.join(STORIES_DIR, story.id);
  const paraDir = path.join(storyDir, "paragraphs");
  if (!fs.existsSync(paraDir)) {
    fs.mkdirSync(paraDir, { recursive: true });
  }

  const sampleRate = 22050;
  const pcmChunks: Buffer[] = [];
  const defaultGapMs = Math.max(0, Math.min(30000, Number(story.gapMs ?? 300)));
  const defaultGapSec = defaultGapMs / 1000;

  for (let i = 0; i < story.paragraphs.length; i++) {
    const para = story.paragraphs[i];
    const hasCustomPause =
      para.pauseBefore !== undefined &&
      para.pauseBefore !== null &&
      (typeof para.pauseBefore === "number" ||
        (typeof para.pauseBefore === "string" &&
          (para.pauseBefore as string).trim() !== "")) &&
      !isNaN(Number(para.pauseBefore));

    const pauseSec = Math.max(
      0,
      (i === 0 ? 0 : defaultGapSec) +
        (hasCustomPause ? Number(para.pauseBefore) : 0),
    );

    if (pauseSec > 0) {
      const pauseSamples = Math.floor(pauseSec * sampleRate);
      if (pauseSamples > 0) {
        const silenceBuffer = Buffer.alloc(pauseSamples * 2, 0);
        pcmChunks.push(silenceBuffer);
      }
    }

    const paraWavPath = path.join(paraDir, `para_${para.index}.wav`);
    // If wav doesn't exist yet, synthesize it!
    if (!fs.existsSync(paraWavPath)) {
      await synthesizeSingleStoryParagraph(story, para);
    }

    if (fs.existsSync(paraWavPath)) {
      const fileBuf = fs.readFileSync(paraWavPath);
      let pcmOffset = 44;
      const dataIdx = fileBuf.indexOf("data");
      if (dataIdx !== -1 && dataIdx + 8 <= fileBuf.length) {
        pcmOffset = dataIdx + 8;
      }
      const pcmData = fileBuf.subarray(pcmOffset);
      pcmChunks.push(pcmData);
    }
  }

  const masterPcm = Buffer.concat(pcmChunks);
  const wavHeader = createWavHeader(masterPcm.length, sampleRate, 1, 16);
  const fullMasterWav = Buffer.concat([wavHeader, masterPcm]);

  const tempMasterWav = path.join(storyDir, "master_temp.wav");
  const tempMasterMp3 = path.join(storyDir, "master_temp.mp3");
  fs.writeFileSync(tempMasterWav, fullMasterWav);

  const finalMasterWav = path.join(storyDir, "master.wav");
  const finalMasterMp3 = path.join(storyDir, "master.mp3");

  let mp3Created = false;
  const ffmpegBin = resolveFfmpegPath();
  try {
    const res = spawnSync(
      ffmpegBin,
      [
        "-y",
        "-i",
        tempMasterWav,
        "-codec:a",
        "libmp3lame",
        "-b:a",
        "192k",
        tempMasterMp3,
      ],
      { stdio: "ignore" },
    );
    mp3Created =
      res.status === 0 &&
      fs.existsSync(tempMasterMp3) &&
      fs.statSync(tempMasterMp3).size > 0;
  } catch (e) {
    console.warn("[FFmpeg] Không thể chuyển master truyện sang MP3:", e);
  }

  if (fs.existsSync(tempMasterWav)) {
    if (fs.existsSync(finalMasterWav))
      fs.rmSync(finalMasterWav, { force: true });
    fs.renameSync(tempMasterWav, finalMasterWav);
  }
  if (mp3Created && fs.existsSync(tempMasterMp3)) {
    if (fs.existsSync(finalMasterMp3))
      fs.rmSync(finalMasterMp3, { force: true });
    fs.renameSync(tempMasterMp3, finalMasterMp3);
  }

  const finalPath = mp3Created ? finalMasterMp3 : finalMasterWav;
  const stat = fs.statSync(finalPath);
  const totalDuration =
    getAudioDuration(finalPath) || masterPcm.length / (sampleRate * 2);

  const vTimestamp = Date.now();
  story.masterAudio = {
    url: `/api/stories/${story.id}/master-audio?format=${mp3Created ? "mp3" : "wav"}&v=${vTimestamp}`,
    downloadUrl: `/api/stories/${story.id}/master-audio?format=${mp3Created ? "mp3" : "wav"}&download=1&v=${vTimestamp}`,
    duration: Number(totalDuration.toFixed(2)),
    format: mp3Created ? "mp3" : "wav",
    sizeBytes: stat.size,
  };
  story.status = "completed";
  saveStoryToDisk(story);
  broadcastStoryEvent(story.id, "story_completed", story);
  return true;
}

async function runStoryProcessor(
  story: StoryJob,
  clean = false,
  selectedParagraphIds?: string[],
) {
  if (story.status === "running") return;
  storyStopRequests.delete(story.id);
  const totalParagraphs = story.paragraphs.length;
  const selectedIds = selectedParagraphIds
    ? new Set(selectedParagraphIds)
    : null;
  const paragraphsToGenerate = selectedIds
    ? story.paragraphs.filter((paragraph) => selectedIds.has(paragraph.id))
    : story.paragraphs.filter(
        (paragraph) => !storyParagraphHasSavedAudio(story, paragraph),
      );
  const progressTotal = selectedIds
    ? paragraphsToGenerate.length
    : totalParagraphs;
  let completedCount = selectedIds
    ? 0
    : story.paragraphs.filter((paragraph) =>
        storyParagraphHasSavedAudio(story, paragraph),
      ).length;

  const total = progressTotal;
  if (!selectedIds && completedCount < totalParagraphs) {
    story.masterAudio = undefined;
    clearTimelineMasterAudio(story);
  }

  story.status = "running";
  story.error = undefined;
  story.progress = {
    total,
    completed: completedCount,
    percent: total ? Math.round((completedCount / total) * 100) : 0,
    currentParagraphIndex: paragraphsToGenerate[0]?.index,
  };
  saveStoryToDisk(story);
  broadcastStoryEvent(story.id, "story_state", story);
  addStoryLog(
    story,
    "INFO",
    `Bắt đầu tạo audio truyện: "${story.title}" (${paragraphsToGenerate.length} đoạn cần tạo)${clean ? " với F5-TTS Clean" : ""}...`,
  );

  const pauseGeneration = () => {
    storyStopRequests.delete(story.id);
    story.status = "idle";
    story.progress.completed = completedCount;
    story.progress.percent = total
      ? Math.round((completedCount / total) * 100)
      : 0;
    story.progress.currentParagraphIndex = undefined;
    addStoryLog(
      story,
      "INFO",
      `Đã tạm dừng tạo audio sau ${completedCount}/${total} đoạn.`,
    );
    saveStoryToDisk(story);
    broadcastStoryEvent(story.id, "story_state", story);
  };

  try {
    if (selectedIds) {
      const storyDir = path.join(STORIES_DIR, story.id);
      for (const filename of [
        "master.wav",
        "master.mp3",
        "master_temp.wav",
        "master_temp.mp3",
      ]) {
        const masterPath = path.join(storyDir, filename);
        if (fs.existsSync(masterPath)) {
          fs.rmSync(masterPath, { force: true });
        }
      }
      story.masterAudio = undefined;
      clearTimelineMasterAudio(story);
      saveStoryToDisk(story);
      broadcastStoryEvent(story.id, "story_state", story);
    }

    for (const para of paragraphsToGenerate) {
      if (storyStopRequests.has(story.id)) {
        pauseGeneration();
        return;
      }

      if (selectedIds) {
        const paragraphDir = path.join(STORIES_DIR, story.id, "paragraphs");
        const paragraphAudioPath = path.join(
          paragraphDir,
          `para_${para.index}.wav`,
        );
        if (fs.existsSync(paragraphAudioPath)) {
          fs.rmSync(paragraphAudioPath, { force: true });
        }
        const sourceAudioPath = path.join(
          paragraphDir,
          `para_${para.index}.source.wav`,
        );
        if (fs.existsSync(sourceAudioPath)) {
          fs.rmSync(sourceAudioPath, { force: true });
        }
        para.audioUrl = undefined;
        para.duration = undefined;
        para.voiceEffectPresetId = undefined;
        para.voiceEffectSettings = undefined;
        para.error = undefined;
        story.timelineCues = story.timelineCues?.map((cue) =>
          cue.paragraphId === para.id
            ? {
                ...cue,
                audioUrl: "",
                voiceEffectPresetId: undefined,
                voiceEffectSettings: undefined,
              }
            : cue,
        );
      }

      story.progress.currentParagraphIndex = para.index;
      para.status = "generating";
      saveStoryToDisk(story);
      broadcastStoryEvent(story.id, "paragraph_start", {
        index: para.index,
        characterId: para.characterId,
        text: para.text,
      });

      const char = story.characters.find((c) => c.id === para.characterId) ||
        story.characters[0] || {
          id: "default",
          name: "Người kể chuyện",
          voiceId: DEFAULT_MODEL,
          speed: 1.0,
        };

      addStoryLog(
        story,
        "INFO",
        `Đoạn #${para.index} (${char.name} - ${char.voiceId.replace(/^local:/, "")}): "${para.text.slice(0, 35)}..."`,
      );

      await synthesizeSingleStoryParagraph(story, para, clean);

      completedCount += 1;
      story.progress.completed = completedCount;
      story.progress.percent = total
        ? Math.round((completedCount / total) * 100)
        : 0;
      story.progress.currentParagraphIndex = undefined;
      saveStoryToDisk(story);

      broadcastStoryEvent(story.id, "paragraph_completed", {
        index: para.index,
        characterId: para.characterId,
        text: para.text,
        duration: para.duration,
        audioUrl: para.audioUrl,
      });
      broadcastStoryEvent(story.id, "story_progress", story.progress);
    }

    if (storyStopRequests.has(story.id)) {
      pauseGeneration();
      return;
    }

    const allParagraphsHaveAudio = story.paragraphs.every((paragraph) =>
      storyParagraphHasSavedAudio(story, paragraph),
    );
    if (!allParagraphsHaveAudio) {
      const completedParagraphs = story.paragraphs.filter((paragraph) =>
        storyParagraphHasSavedAudio(story, paragraph),
      ).length;
      story.status = "idle";
      story.masterAudio = undefined;
      clearTimelineMasterAudio(story);
      story.progress = {
        total: totalParagraphs,
        completed: completedParagraphs,
        percent: totalParagraphs
          ? Math.round((completedParagraphs / totalParagraphs) * 100)
          : 0,
      };
      addStoryLog(
        story,
        "SUCCESS",
        `Đã tạo xong ${paragraphsToGenerate.length} câu được yêu cầu. Chưa ghép Master Audio vì còn câu chưa có audio.`,
      );
      saveStoryToDisk(story);
      broadcastStoryEvent(story.id, "story_state", story);
      return;
    }

    addStoryLog(
      story,
      "INFO",
      `Đang ghép nối toàn bộ ${story.paragraphs.length} đoạn thành master audio với khoảng nghỉ ${story.gapMs ?? 300}ms...`,
    );

    await mergeStoryParagraphsToMaster(story);
    storyStopRequests.delete(story.id);

    addStoryLog(
      story,
      "SUCCESS",
      `Đã tạo xong master audio thành công! Thời lượng: ${story.masterAudio?.duration || 0}s (${story.masterAudio?.sizeBytes ? (story.masterAudio.sizeBytes / (1024 * 1024)).toFixed(2) : 0} MB).`,
    );
  } catch (err: any) {
    storyStopRequests.delete(story.id);
    console.error(`[Story] Lỗi tạo audio truyện ${story.id}:`, err);
    story.status = "failed";
    story.error = err.message || "Lỗi không xác định khi tạo audio truyện.";
    story.paragraphs.forEach((paragraph) => {
      if (paragraph.status === "generating") {
        paragraph.status = "failed";
        paragraph.error = story.error;
      }
    });
    addStoryLog(story, "ERROR", `Lỗi: ${story.error}`);
    try {
      const storyDir = path.join(STORIES_DIR, story.id);
      const tempWav = path.join(storyDir, "master_temp.wav");
      const tempMp3 = path.join(storyDir, "master_temp.mp3");
      if (fs.existsSync(tempWav)) fs.rmSync(tempWav, { force: true });
      if (fs.existsSync(tempMp3)) fs.rmSync(tempMp3, { force: true });
    } catch {}
    saveStoryToDisk(story);
    broadcastStoryEvent(story.id, "story_state", story);
    broadcastStoryEvent(story.id, "story_failed", { error: story.error });
  }
}

function broadcastJobEvent(jobId: string, eventName: string, data: any) {
  const clients = sseClients.get(jobId);
  if (!clients || clients.size === 0) return;
  const payload = `event: ${eventName}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const res of clients) {
    try {
      res.write(payload);
    } catch {
      clients.delete(res);
    }
  }
}

function addJobLog(
  job: TimelineJob,
  level: "INFO" | "SUCCESS" | "WARNING" | "ERROR",
  message: string,
) {
  const now = new Date();
  const timestamp = now.toTimeString().split(" ")[0]; // e.g. "13:58:01"
  const entry: LogEntry = {
    id: `log_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
    timestamp,
    level,
    message,
  };
  job.logs.push(entry);
  broadcastJobEvent(job.id, "log", entry);
}

function updateJobStage(
  job: TimelineJob,
  stageId: number,
  status: "pending" | "running" | "completed" | "failed",
  detail?: string,
) {
  const stage = job.stages.find((s) => s.id === stageId);
  if (stage) {
    stage.status = status;
    if (detail !== undefined) stage.detail = detail;
    broadcastJobEvent(job.id, "stage_change", stage);
  }
}

function updateOverallProgress(job: TimelineJob) {
  const total = job.items.length;
  const completed = job.items.filter((i) => i.status === "completed").length;
  const running = job.items.filter(
    (i) => i.status === "generating" || i.status === "adjusting",
  ).length;
  const failed = job.items.filter((i) => i.status === "failed").length;
  const queued = Math.max(0, total - completed - running - failed);

  const percent = total > 0 ? Math.round((completed / total) * 100) : 0;
  const elapsedMs = job.overallProgress.startTimeMs
    ? Date.now() - job.overallProgress.startTimeMs
    : 0;

  const batchSize = job.options.batchSize || 4;
  const totalBatches = Math.ceil(total / batchSize);

  let estimatedRemainingMs: number | undefined = undefined;
  let speedItemsPerSec: number | undefined = undefined;

  if (completed > 0 && elapsedMs > 500) {
    speedItemsPerSec = Number((completed / (elapsedMs / 1000)).toFixed(2));
    if (total > completed && speedItemsPerSec > 0) {
      estimatedRemainingMs = Math.round(
        ((total - completed) / speedItemsPerSec) * 1000,
      );
    }
  }

  job.overallProgress = {
    total,
    completed,
    running,
    queued,
    failed,
    percent,
    totalBatches,
    currentBatch:
      job.overallProgress.currentBatch ||
      (completed > 0
        ? Math.min(totalBatches, Math.floor(completed / batchSize) + 1)
        : 0),
    batchSize,
    speedItemsPerSec,
    startTimeMs: job.overallProgress.startTimeMs,
    elapsedMs,
    estimatedRemainingMs,
  };

  broadcastJobEvent(job.id, "overall_progress", job.overallProgress);
}

const DEFAULT_STAGES: ProcessingStage[] = [
  { id: 1, name: "Upload và phân tích file phụ đề", status: "completed" },
  {
    id: 2,
    name: "Khởi tạo mô hình giọng đọc",
    status: "pending",
  },
  { id: 3, name: "Tạo audio TTS cho từng câu", status: "pending" },
  { id: 4, name: "Đo thời lượng audio thực tế", status: "pending" },
  { id: 5, name: "Tự động điều chỉnh tốc độ đọc (atempo)", status: "pending" },
  { id: 6, name: "Chuẩn hóa định dạng audio", status: "pending" },
  { id: 7, name: "Ghép audio theo timeline & khoảng lặng", status: "pending" },
  { id: 8, name: "Xuất file hoàn chỉnh cuối cùng", status: "pending" },
  { id: 9, name: "Hoàn tất và cho phép tải xuống", status: "pending" },
];

// Assembles all processed items into master WAV and MP3
async function assembleJobTimeline(
  job: TimelineJob,
): Promise<{ wavPath: string; mp3Path: string; duration: number }> {
  const jobDir = getTimelineJobDirectory(job.id);
  if (!fs.existsSync(jobDir)) {
    fs.mkdirSync(jobDir, { recursive: true });
  }

  updateJobStage(
    job,
    7,
    "running",
    "Đang tính toán timeline và ghép nối PCM...",
  );
  addJobLog(
    job,
    "INFO",
    "Bắt đầu ghép nối timeline âm thanh (PCM sample-accurate assembly)",
  );

  const sampleRate = 22050;
  let maxEndTime = 0;

  for (const item of job.items) {
    const actualEnd =
      item.startTime + (item.finalDuration || item.targetDuration);
    if (actualEnd > maxEndTime) maxEndTime = actualEnd;
    if (item.endTime > maxEndTime) maxEndTime = item.endTime;
  }

  if (job.options.videoDuration && job.options.videoDuration > maxEndTime) {
    maxEndTime = job.options.videoDuration;
  }
  if (
    Number.isFinite(job.options.maxTimelineDuration) &&
    job.options.maxTimelineDuration! > 0
  ) {
    maxEndTime = Math.min(maxEndTime, job.options.maxTimelineDuration!);
  }

  addJobLog(
    job,
    "INFO",
    `Tổng thời lượng timeline dự kiến: ${maxEndTime.toFixed(2)}s cho ${job.items.length} câu`,
  );

  const totalSamples = Math.ceil(maxEndTime * sampleRate);
  const masterPcm = Buffer.alloc(totalSamples * 2, 0); // 16-bit mono zeroes

  // Read each completed item and mix into master PCM
  for (const item of job.items) {
    if (item.status !== "completed") continue;
    const itemWavPath = path.join(jobDir, `item_${item.index}_adjusted.wav`);
    const fallbackWavPath = path.join(jobDir, `item_${item.index}_orig.wav`);
    const wavToUse = fs.existsSync(itemWavPath) ? itemWavPath : fallbackWavPath;

    if (!fs.existsSync(wavToUse)) continue;

    const fileBuf = fs.readFileSync(wavToUse);
    // Find data chunk in WAV (typically 44 bytes header)
    let pcmOffset = 44;
    const dataIdx = fileBuf.indexOf("data");
    if (dataIdx !== -1 && dataIdx + 8 <= fileBuf.length) {
      pcmOffset = dataIdx + 8;
    }

    const itemPcm = fileBuf.subarray(pcmOffset);
    const itemNumSamples = Math.floor(itemPcm.length / 2);
    const startSample = Math.floor(item.startTime * sampleRate);

    for (let s = 0; s < itemNumSamples; s++) {
      const destIndex = startSample + s;
      if (destIndex >= totalSamples) break;

      const currentVal = masterPcm.readInt16LE(destIndex * 2);
      const incomingVal = itemPcm.readInt16LE(s * 2);
      // Soft clamp mix
      const mixed = Math.max(-32768, Math.min(32767, currentVal + incomingVal));
      masterPcm.writeInt16LE(mixed, destIndex * 2);
    }
  }

  const masterWavPath = path.join(jobDir, "master.wav");
  const masterMp3Path = path.join(jobDir, "master.mp3");

  const wavHeader = createWavHeader(masterPcm.length, sampleRate);
  fs.writeFileSync(masterWavPath, Buffer.concat([wavHeader, masterPcm]));

  updateJobStage(job, 7, "completed");
  updateJobStage(
    job,
    8,
    "running",
    "Đang mã hóa chuẩn MP3 (128 kbps) bằng FFmpeg...",
  );
  addJobLog(job, "INFO", "Đang mã hóa file MP3 hoàn chỉnh với FFmpeg...");

  const ffmpegBin = resolveFfmpegPath();
  let mp3Created = false;
  try {
    const res = spawnSync(
      ffmpegBin,
      [
        "-y",
        "-i",
        masterWavPath,
        "-codec:a",
        "libmp3lame",
        "-b:a",
        "128k",
        masterMp3Path,
      ],
      { stdio: "ignore" },
    );
    mp3Created =
      res.status === 0 &&
      fs.existsSync(masterMp3Path) &&
      fs.statSync(masterMp3Path).size > 0;
  } catch (encErr) {
    console.warn(
      "[FFmpeg] Không thể chuyển đổi sang MP3, fallback dùng WAV:",
      encErr,
    );
  }

  const finalFilePath =
    job.options.outputFormat === "mp3" && mp3Created
      ? masterMp3Path
      : masterWavPath;
  const realDuration = getAudioDuration(finalFilePath) || maxEndTime;

  addJobLog(
    job,
    "INFO",
    "Đã giữ audio từng câu và WAV master để phát lại/kiểm tra. Nhấn “Dọn Dẹp & Làm Mới” để xóa dữ liệu dự án.",
  );

  updateJobStage(job, 8, "completed");
  updateJobStage(job, 9, "completed", "File hoàn chỉnh đã sẵn sàng tải xuống!");

  addJobLog(
    job,
    "SUCCESS",
    `File audio hoàn chỉnh đã được tạo thành công! Thời lượng: ${realDuration.toFixed(2)}s`,
  );

  return {
    wavPath: masterWavPath,
    mp3Path: mp3Created ? masterMp3Path : masterWavPath,
    duration: realDuration,
  };
}

// Background Processor for a Timeline Job
async function runJobProcessor(job: TimelineJob) {
  if (job.status !== "running") return;

  const jobDir = getTimelineJobDirectory(job.id);
  if (!fs.existsSync(jobDir)) {
    fs.mkdirSync(jobDir, { recursive: true });
  }

  try {
    // Stage 2: Initialize model
    const engineName = job.model.startsWith("vieneu:")
      ? "VieNeu-TTS v3 Turbo"
      : job.model.startsWith("supertonic:")
        ? "Supertonic 3"
        : "PiperTTS";
    updateJobStage(
      job,
      2,
      "running",
      `Đang kết nối mô hình ${engineName}: ${job.model}...`,
    );
    addJobLog(job, "INFO", `Khởi tạo mô hình ${engineName}: ${job.model}`);
    const tts = await getOrLoadModel(job.model);
    updateJobStage(
      job,
      2,
      "completed",
      `Mô hình ${engineName} (${job.model}) đã sẵn sàng`,
    );
    addJobLog(
      job,
      "SUCCESS",
      `Mô hình ${engineName} (${job.model}) đã sẵn sàng.`,
    );

    // Stage 3 & 4 & 5 & 6: Process items
    updateJobStage(job, 3, "running");
    updateJobStage(job, 4, "running");
    updateJobStage(job, 5, "running");
    updateJobStage(job, 6, "running");

    const batchSize = Math.max(
      1,
      Math.min(32, Number(job.options.batchSize) || 4),
    );
    const itemsToProcess = job.items.filter(
      (item) => item.status !== "completed",
    );
    const batches: SubtitleItem[][] = [];
    for (let i = 0; i < itemsToProcess.length; i += batchSize) {
      batches.push(itemsToProcess.slice(i, i + batchSize));
    }

    const totalBatches = Math.ceil(job.items.length / batchSize);
    job.overallProgress.totalBatches = totalBatches;
    job.overallProgress.batchSize = batchSize;

    addJobLog(job, "INFO", `Bắt đầu xử lý bulk TTS`);
    addJobLog(job, "INFO", `Batch Size: ${batchSize}`);
    addJobLog(
      job,
      "INFO",
      `Tổng số câu: ${job.items.length} (${totalBatches} batch)`,
    );
    addJobLog(
      job,
      "INFO",
      `Mức độ song song tối đa (Maximum Concurrent Tasks): ${batchSize}`,
    );

    for (let b = 0; b < batches.length; b++) {
      if ((job.status as string) === "paused") {
        addJobLog(job, "WARNING", "Tiến trình tạm dừng bởi người dùng.");
        break;
      }
      if ((job.status as string) === "cancelled") {
        addJobLog(job, "WARNING", "Tiến trình đã bị hủy.");
        break;
      }

      const currentBatch = batches[b];
      const batchNumber =
        Math.floor((currentBatch[0].index - 1) / batchSize) + 1;
      job.overallProgress.currentBatch = batchNumber;
      addJobLog(job, "INFO", `Batch ${batchNumber}/${totalBatches} started`);

      // Mark items as generating and broadcast
      for (const item of currentBatch) {
        item.status = "generating";
        broadcastJobEvent(job.id, "sentence_start", {
          index: item.index,
          text: item.text,
          batch: batchNumber,
        });
        addJobLog(job, "INFO", `Sentence ${item.index}: TTS started`);
      }
      updateOverallProgress(job);

      // Execute sentences concurrently in current batch
      await Promise.all(
        currentBatch.map(async (item) => {
          try {
            const cleanedText = normalizeVietnameseText(item.text, {
              normalizeNumbers: job.options.normalizeNumbers,
              customReplacements: job.options.customReplacements,
            });
            const synthesisText = applyVietnameseRPronunciation(
              cleanedText,
              job.model,
              tts.getConfig().espeakVoice,
            );
            const synthRes = await tts.synthesize(synthesisText, {
              outputFormat: "wav",
              speakerId: job.speakerId,
            });

            // 1. Lưu audio gốc TTS
            const rawWavPath = path.join(jobDir, `item_${item.index}_raw.wav`);
            fs.writeFileSync(rawWavPath, synthRes.audio);

            // 2. Cắt khoảng trắng (Trim đầu & đuôi theo cấu hình)
            const origWavPath = path.join(
              jobDir,
              `item_${item.index}_orig.wav`,
            );
            const trimStartMs = Math.max(
              0,
              Number(job.options.trimStartMs) || 0,
            );
            const trimEndMs = Math.max(0, Number(job.options.trimEndMs) || 0);
            const trimResult = trimAudioFile(
              rawWavPath,
              origWavPath,
              trimStartMs,
              trimEndMs,
            );

            // 3. Đo thời lượng thực tế sau trim và co giãn tốc độ (Adjust Speed)
            const origDur =
              trimResult.trimmedDuration || getAudioDuration(origWavPath);
            item.originalDuration = Number(origDur.toFixed(3));
            const targetDur = item.targetDuration;

            item.status = "adjusting";
            broadcastJobEvent(job.id, "sentence_progress", {
              index: item.index,
              status: "adjusting",
            });

            const adjustedWavPath = path.join(
              jobDir,
              `item_${item.index}_adjusted.wav`,
            );
            const maxSpeed = job.options.maxSpeed || 1.5;
            const minSpeed = job.options.minSpeed || 0.8;
            const speedFloor = Math.max(0.5, minSpeed);
            const neededSpeed =
              origDur > 0 && targetDur > 0 ? origDur / targetDur : 1.0;
            let appliedSpeed = Math.max(
              speedFloor,
              Math.min(maxSpeed, neededSpeed),
            );
            let warningText: string | undefined = undefined;

            if (job.options.speedPriority === "natural") {
              const naturalMaxSpeed = Math.max(speedFloor, 1.15);
              appliedSpeed = Math.min(naturalMaxSpeed, appliedSpeed);
              if (neededSpeed > naturalMaxSpeed) {
                warningText = `Cần tăng tốc ${neededSpeed.toFixed(2)}x để khớp timestamp, nhưng giới hạn ${naturalMaxSpeed.toFixed(2)}x để giữ giọng tự nhiên.`;
                addJobLog(
                  job,
                  "WARNING",
                  `Sentence ${item.index}: ${warningText}`,
                );
              }
            } else if (neededSpeed > maxSpeed) {
              warningText = `Câu quá dài so với timestamp (cần ${neededSpeed.toFixed(2)}x), đã giới hạn tốc độ tối đa ${maxSpeed.toFixed(2)}x để tránh méo tiếng.`;
              addJobLog(
                job,
                "WARNING",
                `Sentence ${item.index}: ${warningText}`,
              );
            }

            if (Math.abs(appliedSpeed - 1.0) >= 0.01) {
              try {
                const ffmpegBin = resolveFfmpegPath();
                const filterStr = buildAtempoFilter(appliedSpeed);
                const res = spawnSync(ffmpegBin, [
                  "-y",
                  "-i",
                  origWavPath,
                  "-filter:a",
                  filterStr,
                  adjustedWavPath,
                ]);
                if (res.error) throw res.error;
                if (res.status !== 0 || !fs.existsSync(adjustedWavPath)) {
                  throw new Error(
                    res.stderr?.toString().trim() ||
                      "FFmpeg không thể điều chỉnh tốc độ audio.",
                  );
                }
              } catch (err) {
                throw new Error(
                  `Không thể điều chỉnh tốc độ câu #${item.index} sang ${appliedSpeed.toFixed(2)}x: ${err instanceof Error ? err.message : String(err)}`,
                );
              }
            } else {
              fs.copyFileSync(origWavPath, adjustedWavPath);
            }

            const finalDur = getAudioDuration(adjustedWavPath);
            item.finalDuration = Number(finalDur.toFixed(3));
            item.appliedSpeed = appliedSpeed;
            item.warning = warningText;
            item.status = "completed";
            item.audioUrl = `/api/subtitles/job/${job.id}/item-audio/${item.index}`;

            const completedCount = job.items.filter(
              (it) => it.status === "completed",
            ).length;
            const totalCount = job.items.length;
            addJobLog(
              job,
              "SUCCESS",
              `Sentence ${item.index} completed (${completedCount}/${totalCount})`,
            );
            broadcastJobEvent(job.id, "sentence_complete", item);
          } catch (itemErr: any) {
            console.error(`Error on item ${item.index}:`, itemErr);
            item.status = "failed";
            item.error = itemErr?.message || "Lỗi khi tạo TTS";
            item.retryCount = (item.retryCount || 0) + 1;
            addJobLog(
              job,
              "ERROR",
              `Sentence ${item.index} (Batch ${batchNumber}) failed: ${item.error}`,
            );
            broadcastJobEvent(job.id, "sentence_error", item);
          } finally {
            updateOverallProgress(job);
          }
        }),
      );

      addJobLog(job, "INFO", `Batch ${batchNumber}/${totalBatches} completed`);
    }

    if (job.status === "running") {
      updateJobStage(job, 3, "completed");
      updateJobStage(job, 4, "completed");
      updateJobStage(job, 5, "completed");
      updateJobStage(job, 6, "completed");

      // Assemble master timeline
      const { mp3Path, duration } = await assembleJobTimeline(job);
      const stats = fs.statSync(mp3Path);

      job.masterAudio = {
        url: `/api/subtitles/job/${job.id}/master-audio`,
        duration,
        format: job.options.outputFormat || "mp3",
        sizeBytes: stats.size,
      };

      job.status = "completed";
      updateOverallProgress(job);
      broadcastJobEvent(job.id, "job_finished", {
        success: true,
        masterAudio: job.masterAudio,
      });
    }
  } catch (err: any) {
    console.error("Job processor fatal error:", err);
    job.status = "idle";
    addJobLog(job, "ERROR", `Lỗi xử lý dự án: ${err.message}`);
    broadcastJobEvent(job.id, "job_error", { error: err.message });
  }
}

// -------------------------------------------------------------
// SUBTITLE API ROUTES
// -------------------------------------------------------------

// Create a new timeline job
interface TimelineJobCreationInput {
  items: Array<{
    id?: string;
    index?: number;
    startTime: number;
    endTime: number;
    text: string;
    warning?: string;
  }>;
  options?: Partial<TimelineJobOptions>;
  model?: string;
  speakerId?: number;
}

function createTimelineJob(
  input: TimelineJobCreationInput,
  workingDirectory?: string,
  maxTimelineDuration?: number,
): TimelineJob {
  const { items, options = {}, model = DEFAULT_MODEL, speakerId } = input;
  if (!Array.isArray(items) || items.length === 0) {
    throw new Error("Danh sách phụ đề trống hoặc không hợp lệ.");
  }
  const jobId = `job_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
  const batchSize = Math.max(1, Math.min(32, Number(options.batchSize) || 4));
  const maxSpeed = Math.max(1.1, Math.min(3, Number(options.maxSpeed) || 1.5));
  const minSpeed = Math.max(
    0.5,
    Math.min(maxSpeed, 1.5, Number(options.minSpeed) || 0.8),
  );
  const totalBatches = Math.ceil(items.length / batchSize);

  const job: TimelineJob = {
    id: jobId,
    model,
    speakerId,
    items: items.map((it: any, idx: number) => ({
      id: it.id || `sub_${idx + 1}`,
      index: it.index || idx + 1,
      startTime: Number(it.startTime) || 0,
      endTime: Number(it.endTime) || 0,
      text: String(it.text || ""),
      targetDuration: Number((it.endTime - it.startTime).toFixed(3)),
      status: "pending",
      warning: it.warning,
    })),
    stages: JSON.parse(JSON.stringify(DEFAULT_STAGES)),
    logs: [],
    status: "idle",
    overallProgress: {
      total: items.length,
      completed: 0,
      running: 0,
      queued: items.length,
      failed: 0,
      percent: 0,
      totalBatches,
      currentBatch: 0,
      batchSize,
      elapsedMs: 0,
    },
    options: {
      batchSize,
      maxSpeed,
      minSpeed,
      speedPriority: options.speedPriority || "balanced",
      padSilence: options.padSilence !== false,
      trimStartMs: Math.max(
        0,
        Math.min(2000, Number(options.trimStartMs) || 0),
      ),
      trimEndMs: Math.max(0, Math.min(2000, Number(options.trimEndMs) || 0)),
      videoDuration: options.videoDuration
        ? Number(options.videoDuration)
        : undefined,
      maxTimelineDuration,
      outputFormat: options.outputFormat === "wav" ? "wav" : "mp3",
      normalizeNumbers: options.normalizeNumbers !== false,
      customReplacements: Array.isArray(options.customReplacements)
        ? options.customReplacements
        : [],
    },
  };

  jobs.set(jobId, job);
  if (workingDirectory) timelineJobDirectories.set(jobId, workingDirectory);
  addJobLog(
    job,
    "INFO",
    `Khởi tạo dự án phụ đề: ${job.items.length} câu (${totalBatches} batch, ${batchSize} câu/batch).`,
  );
  if (job.options.trimStartMs || job.options.trimEndMs) {
    addJobLog(
      job,
      "INFO",
      `Cắt khoảng trắng (Trim): Đầu câu ${job.options.trimStartMs || 0}ms, Cuối câu ${job.options.trimEndMs || 0}ms.`,
    );
  }

  return job;
}

app.post("/api/subtitles/job/create", (req: Request, res: Response) => {
  const { items } = req.body || {};
  if (!items || !Array.isArray(items) || items.length === 0) {
    return res
      .status(400)
      .json({ error: "Danh sách phụ đề trống hoặc không hợp lệ." });
  }

  const job = createTimelineJob(req.body as TimelineJobCreationInput);
  res.json({ success: true, jobId: job.id, job });
});

// Get job state
app.get("/api/subtitles/job/:jobId", (req: Request, res: Response) => {
  const job = jobs.get(req.params.jobId);
  if (!job) return res.status(404).json({ error: "Không tìm thấy dự án." });
  res.json(job);
});

// Real-time SSE stream for a job
app.get("/api/subtitles/job/:jobId/events", (req: Request, res: Response) => {
  const jobId = req.params.jobId;
  const job = jobs.get(jobId);

  if (!job) {
    return res.status(404).send("Job not found");
  }

  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders?.();

  if (!sseClients.has(jobId)) {
    sseClients.set(jobId, new Set());
  }
  sseClients.get(jobId)!.add(res);

  // Send current state immediately
  res.write(`event: job_state\ndata: ${JSON.stringify(job)}\n\n`);

  // Keep-alive ping
  const interval = setInterval(() => {
    res.write(": ping\n\n");
  }, 15000);

  req.on("close", () => {
    clearInterval(interval);
    sseClients.get(jobId)?.delete(res);
  });
});

// Start or resume job processing
app.post("/api/subtitles/job/:jobId/start", (req: Request, res: Response) => {
  const job = jobs.get(req.params.jobId);
  if (!job) return res.status(404).json({ error: "Không tìm thấy dự án." });

  if (job.status === "running") {
    return res.json({ message: "Dự án đang trong tiến trình chạy." });
  }

  job.status = "running";
  if (!job.overallProgress.startTimeMs) {
    job.overallProgress.startTimeMs = Date.now();
  }
  addJobLog(job, "INFO", "Bắt đầu xử lý TTS đồng bộ timeline...");

  // Run in background without blocking HTTP response
  runJobProcessor(job);

  res.json({ success: true, status: job.status });
});

// Pause job
app.post("/api/subtitles/job/:jobId/pause", (req: Request, res: Response) => {
  const job = jobs.get(req.params.jobId);
  if (!job) return res.status(404).json({ error: "Không tìm thấy dự án." });

  job.status = "paused";
  addJobLog(job, "WARNING", "Yêu cầu tạm dừng xử lý đã được ghi nhận.");
  broadcastJobEvent(job.id, "job_status", { status: "paused" });

  res.json({ success: true, status: "paused" });
});

// Cancel job
app.post("/api/subtitles/job/:jobId/cancel", (req: Request, res: Response) => {
  const job = jobs.get(req.params.jobId);
  if (!job) return res.status(404).json({ error: "Không tìm thấy dự án." });

  job.status = "cancelled";
  addJobLog(job, "WARNING", "Dự án đã bị hủy bỏ bởi người dùng.");
  broadcastJobEvent(job.id, "job_status", { status: "cancelled" });

  res.json({ success: true, status: "cancelled" });
});

// Retry failed sentences
app.post(
  "/api/subtitles/job/:jobId/retry-failed",
  (req: Request, res: Response) => {
    const job = jobs.get(req.params.jobId);
    if (!job) return res.status(404).json({ error: "Không tìm thấy dự án." });

    let retryCount = 0;
    for (const item of job.items) {
      if (item.status === "failed") {
        item.status = "pending";
        item.error = undefined;
        retryCount++;
      }
    }

    if (retryCount === 0) {
      return res.json({ message: "Không có câu nào bị lỗi để thử lại." });
    }

    addJobLog(job, "INFO", `Chuẩn bị thử lại ${retryCount} câu bị lỗi.`);
    job.status = "running";
    runJobProcessor(job);

    res.json({ success: true, retriedCount: retryCount });
  },
);

// Regenerate single sentence
app.post(
  "/api/subtitles/job/:jobId/single/:index",
  async (req: Request, res: Response) => {
    const job = jobs.get(req.params.jobId);
    if (!job) return res.status(404).json({ error: "Không tìm thấy dự án." });

    const itemIndex = parseInt(req.params.index);
    const item = job.items.find((i) => i.index === itemIndex);
    if (!item)
      return res.status(404).json({ error: "Không tìm thấy câu phụ đề." });

    const jobDir = getTimelineJobDirectory(job.id);
    if (!fs.existsSync(jobDir)) fs.mkdirSync(jobDir, { recursive: true });

    addJobLog(
      job,
      "INFO",
      `Tạo lại riêng câu #${item.index}: "${item.text.slice(0, 30)}..."`,
    );
    item.status = "generating";
    broadcastJobEvent(job.id, "sentence_start", {
      index: item.index,
      text: item.text,
    });

    try {
      const tts = await getOrLoadModel(job.model);
      const cleanedText = normalizeVietnameseText(item.text, {
        normalizeNumbers: job.options.normalizeNumbers,
        customReplacements: job.options.customReplacements,
      });
      const synthesisText = applyVietnameseRPronunciation(
        cleanedText,
        job.model,
        tts.getConfig().espeakVoice,
      );
      const synthRes = await tts.synthesize(synthesisText, {
        outputFormat: "wav",
        speakerId: job.speakerId,
      });
      // 1. Lưu audio gốc TTS
      const rawWavPath = path.join(jobDir, `item_${item.index}_raw.wav`);
      fs.writeFileSync(rawWavPath, synthRes.audio);

      // 2. Cắt khoảng trắng (Trim)
      const origWavPath = path.join(jobDir, `item_${item.index}_orig.wav`);
      const trimStartMs = Math.max(0, Number(job.options.trimStartMs) || 0);
      const trimEndMs = Math.max(0, Number(job.options.trimEndMs) || 0);
      const trimResult = trimAudioFile(
        rawWavPath,
        origWavPath,
        trimStartMs,
        trimEndMs,
      );

      // 3. Đo thời lượng thực tế sau trim và co giãn tốc độ
      const origDur =
        trimResult.trimmedDuration || getAudioDuration(origWavPath);
      item.originalDuration = Number(origDur.toFixed(3));
      const targetDur = item.targetDuration;

      const adjustedWavPath = path.join(
        jobDir,
        `item_${item.index}_adjusted.wav`,
      );
      const maxSpeed = job.options.maxSpeed || 1.5;
      const minSpeed = job.options.minSpeed || 0.8;
      const speedFloor = Math.max(0.5, minSpeed);
      const neededSpeed =
        origDur > 0 && targetDur > 0 ? origDur / targetDur : 1.0;
      const appliedSpeed = Math.max(
        speedFloor,
        Math.min(maxSpeed, neededSpeed),
      );

      if (Math.abs(appliedSpeed - 1.0) >= 0.01) {
        try {
          const ffmpegBin = resolveFfmpegPath();
          const filterStr = buildAtempoFilter(appliedSpeed);
          const res = spawnSync(ffmpegBin, [
            "-y",
            "-i",
            origWavPath,
            "-filter:a",
            filterStr,
            adjustedWavPath,
          ]);
          if (res.error) throw res.error;
          if (res.status !== 0 || !fs.existsSync(adjustedWavPath)) {
            throw new Error(
              res.stderr?.toString().trim() ||
                "FFmpeg không thể điều chỉnh tốc độ audio.",
            );
          }
        } catch (err) {
          throw new Error(
            `Không thể điều chỉnh tốc độ câu #${item.index} sang ${appliedSpeed.toFixed(2)}x: ${err instanceof Error ? err.message : String(err)}`,
          );
        }
      } else {
        fs.copyFileSync(origWavPath, adjustedWavPath);
      }

      item.finalDuration = Number(getAudioDuration(adjustedWavPath).toFixed(3));
      item.appliedSpeed = appliedSpeed;
      item.status = "completed";
      item.audioUrl = `/api/subtitles/job/${job.id}/item-audio/${item.index}?t=${Date.now()}`;

      addJobLog(
        job,
        "SUCCESS",
        `Tạo lại thành công câu #${item.index} (Thời lượng: ${item.finalDuration}s)`,
      );
      broadcastJobEvent(job.id, "sentence_complete", item);
      updateOverallProgress(job);

      res.json({ success: true, item });
    } catch (err: any) {
      item.status = "failed";
      item.error = err.message;
      addJobLog(
        job,
        "ERROR",
        `Lỗi khi tạo lại câu #${item.index}: ${err.message}`,
      );
      broadcastJobEvent(job.id, "sentence_error", item);
      res.status(500).json({ error: err.message });
    }
  },
);

// Force assemble master audio
app.post(
  "/api/subtitles/job/:jobId/assemble",
  async (req: Request, res: Response) => {
    const job = jobs.get(req.params.jobId);
    if (!job) return res.status(404).json({ error: "Không tìm thấy dự án." });

    try {
      const { mp3Path, duration } = await assembleJobTimeline(job);
      const stats = fs.statSync(mp3Path);
      job.masterAudio = {
        url: `/api/subtitles/job/${job.id}/master-audio?t=${Date.now()}`,
        duration,
        format: job.options.outputFormat || "mp3",
        sizeBytes: stats.size,
      };
      broadcastJobEvent(job.id, "job_finished", {
        success: true,
        masterAudio: job.masterAudio,
      });
      res.json({ success: true, masterAudio: job.masterAudio });
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  },
);

// Helper: Stream audio file with full HTTP Range (206 Partial Content) support for browser timeline seeking
function streamAudioWithRange(
  req: Request,
  res: Response,
  filePath: string,
  mimeType: string,
  downloadFilename?: string,
) {
  if (!fs.existsSync(filePath)) {
    return res.status(404).send("Audio file not found");
  }

  const stat = fs.statSync(filePath);
  const fileSize = stat.size;

  if (downloadFilename) {
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="${downloadFilename}"`,
    );
    res.setHeader("Content-Type", mimeType);
    res.setHeader("Content-Length", fileSize);
    return fs.createReadStream(filePath).pipe(res);
  }

  const range = req.headers.range;
  if (range) {
    // Format: "bytes=start-end" or "bytes=start-"
    const parts = range.replace(/bytes=/, "").split("-");
    const start = parseInt(parts[0], 10);
    const end = parts[1] ? parseInt(parts[1], 10) : fileSize - 1;

    if (isNaN(start) || start >= fileSize || (parts[1] && end < start)) {
      res.setHeader("Content-Range", `bytes */${fileSize}`);
      return res.status(416).send("Requested Range Not Satisfiable");
    }

    const chunkSize = end - start + 1;
    const fileStream = fs.createReadStream(filePath, { start, end });

    res.writeHead(206, {
      "Content-Range": `bytes ${start}-${end}/${fileSize}`,
      "Accept-Ranges": "bytes",
      "Content-Length": chunkSize,
      "Content-Type": mimeType,
      "Cache-Control": "no-cache",
    });

    return fileStream.pipe(res);
  } else {
    res.writeHead(200, {
      "Content-Length": fileSize,
      "Accept-Ranges": "bytes",
      "Content-Type": mimeType,
      "Cache-Control": "no-cache",
    });
    return fs.createReadStream(filePath).pipe(res);
  }
}

// Stream or download master audio with full timeline scrubbing/seeking support
app.get(
  "/api/subtitles/job/:jobId/master-audio",
  (req: Request, res: Response) => {
    const jobDir = path.join(JOBS_DIR, req.params.jobId);
    const format = req.query.format === "wav" ? "wav" : "mp3";
    const filePath =
      format === "wav"
        ? path.join(jobDir, "master.wav")
        : path.join(jobDir, "master.mp3");

    if (!fs.existsSync(filePath)) {
      return res.status(404).send("Master audio not yet generated");
    }

    const isDownload = req.query.download === "1";
    const mimeType = format === "wav" ? "audio/wav" : "audio/mpeg";
    const downloadName = isDownload
      ? `hoaimy-timeline-master.${format}`
      : undefined;

    streamAudioWithRange(req, res, filePath, mimeType, downloadName);
  },
);

// Stream single item audio with range support
app.get(
  "/api/subtitles/job/:jobId/item-audio/:index",
  (req: Request, res: Response) => {
    const jobDir = path.join(JOBS_DIR, req.params.jobId);
    const adjustedPath = path.join(
      jobDir,
      `item_${req.params.index}_adjusted.wav`,
    );
    const origPath = path.join(jobDir, `item_${req.params.index}_orig.wav`);

    const fileToServe = fs.existsSync(adjustedPath) ? adjustedPath : origPath;
    if (!fs.existsSync(fileToServe)) {
      return res.status(404).send("Audio not found");
    }

    streamAudioWithRange(req, res, fileToServe, "audio/wav");
  },
);

// Download full execution logs as text file
app.get(
  "/api/subtitles/job/:jobId/logs/download",
  (req: Request, res: Response) => {
    const job = jobs.get(req.params.jobId);
    if (!job) return res.status(404).send("Job not found");

    const logLines = [
      `============================================================`,
      `PIPER TTS STUDIO - NHẬT KÝ ĐỒNG BỘ TIMELINE PHỤ ĐỀ`,
      `Dự án ID: ${job.id}`,
      `Mô hình: ${job.model}`,
      `Tổng số câu: ${job.items.length}`,
      `Ngày xuất log: ${new Date().toLocaleString("vi-VN")}`,
      `============================================================\n`,
      ...job.logs.map((l) => `[${l.timestamp}] [${l.level}] ${l.message}`),
    ].join("\n");

    res.setHeader("Content-Type", "text/plain; charset=utf-8");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="pipertts-logs-${job.id}.txt"`,
    );
    res.send(logLines);
  },
);

// Explicit cleanup endpoint for a specific job (Requirement 2)
app.post("/api/subtitles/job/:jobId/cleanup", (req: Request, res: Response) => {
  const jobId = req.params.jobId;
  const jobDir = path.join(JOBS_DIR, jobId);
  try {
    if (fs.existsSync(jobDir)) {
      fs.rmSync(jobDir, { recursive: true, force: true });
    }
    jobs.delete(jobId);
    sseClients.delete(jobId);
    res.json({
      success: true,
      message: "Đã xóa toàn bộ file tạm và giải phóng bộ nhớ.",
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Explicit cleanup endpoint to reset all temporary jobs
app.post("/api/subtitles/cleanup-all", (req: Request, res: Response) => {
  try {
    if (fs.existsSync(JOBS_DIR)) {
      const files = fs.readdirSync(JOBS_DIR);
      for (const f of files) {
        fs.rmSync(path.join(JOBS_DIR, f), { recursive: true, force: true });
      }
    }
    jobs.clear();
    sseClients.clear();
    res.json({
      success: true,
      message: "Đã dọn dẹp sạch toàn bộ file tạm trong hệ thống.",
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// -------------------------------------------------------------
// AUDIO CLEANUP ENDPOINTS (Requirement: Dọn Dẹp Audio)
// -------------------------------------------------------------

// Calculate temporary audio status
app.get("/api/audio/status", (req: Request, res: Response) => {
  try {
    let subtitleFiles = 0;
    let subtitleBytes = 0;
    if (fs.existsSync(JOBS_DIR)) {
      const subEntries = fs.readdirSync(JOBS_DIR, { withFileTypes: true });
      for (const entry of subEntries) {
        const full = path.join(JOBS_DIR, entry.name);
        if (entry.isDirectory()) {
          const innerFiles = fs.readdirSync(full);
          for (const inf of innerFiles) {
            if (/\.(wav|mp3)$/i.test(inf)) {
              subtitleFiles++;
              subtitleBytes += fs.statSync(path.join(full, inf)).size;
            }
          }
        } else if (/\.(wav|mp3)$/i.test(entry.name)) {
          subtitleFiles++;
          subtitleBytes += fs.statSync(full).size;
        }
      }
    }

    let storyParagraphFiles = 0;
    let storyParagraphBytes = 0;
    let storyMasterFiles = 0;
    let storyMasterBytes = 0;

    if (fs.existsSync(STORIES_DIR)) {
      const entries = fs.readdirSync(STORIES_DIR, { withFileTypes: true });
      for (const entry of entries) {
        if (entry.isDirectory()) {
          const sDir = path.join(STORIES_DIR, entry.name);
          const paraDir = path.join(sDir, "paragraphs");
          if (fs.existsSync(paraDir)) {
            const pFiles = fs.readdirSync(paraDir);
            for (const pf of pFiles) {
              if (/\.(wav|mp3)$/i.test(pf)) {
                storyParagraphFiles++;
                storyParagraphBytes += fs.statSync(path.join(paraDir, pf)).size;
              }
            }
          }
          const masterWav = path.join(sDir, "master.wav");
          const masterMp3 = path.join(sDir, "master.mp3");
          if (fs.existsSync(masterWav)) {
            storyMasterFiles++;
            storyMasterBytes += fs.statSync(masterWav).size;
          }
          if (fs.existsSync(masterMp3)) {
            storyMasterFiles++;
            storyMasterBytes += fs.statSync(masterMp3).size;
          }
        }
      }
    }

    const totalFiles = subtitleFiles + storyParagraphFiles;
    const totalBytes = subtitleBytes + storyParagraphBytes;

    res.json({
      subtitles: {
        files: subtitleFiles,
        bytes: subtitleBytes,
        mb: Number((subtitleBytes / (1024 * 1024)).toFixed(2)),
      },
      storyParagraphs: {
        files: storyParagraphFiles,
        bytes: storyParagraphBytes,
        mb: Number((storyParagraphBytes / (1024 * 1024)).toFixed(2)),
      },
      storyMasters: {
        files: storyMasterFiles,
        bytes: storyMasterBytes,
        mb: Number((storyMasterBytes / (1024 * 1024)).toFixed(2)),
      },
      total: {
        files: totalFiles,
        bytes: totalBytes,
        mb: Number((totalBytes / (1024 * 1024)).toFixed(2)),
      },
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Explicit cleanup endpoint
app.post("/api/audio/cleanup", (req: Request, res: Response) => {
  try {
    const {
      cleanSubtitles = true,
      cleanStoryParagraphs = true,
      cleanStoryMasters = false,
    } = req.body || {};

    let deletedFiles = 0;
    let freedBytes = 0;

    // 1. Clean subtitle intermediate files from JOBS_DIR
    if (cleanSubtitles && fs.existsSync(JOBS_DIR)) {
      const jobDirs = fs.readdirSync(JOBS_DIR, { withFileTypes: true });
      for (const entry of jobDirs) {
        const full = path.join(JOBS_DIR, entry.name);
        if (entry.isDirectory()) {
          const files = fs.readdirSync(full);
          for (const f of files) {
            if (/\.(wav|mp3|txt)$/i.test(f)) {
              const fPath = path.join(full, f);
              try {
                freedBytes += fs.statSync(fPath).size;
                fs.rmSync(fPath, { force: true });
                deletedFiles++;
              } catch {}
            }
          }
          try {
            if (fs.readdirSync(full).length === 0) {
              fs.rmdirSync(full);
            }
          } catch {}
        }
      }
      for (const job of jobs.values()) {
        for (const item of job.items) {
          item.audioUrl = undefined;
          if (item.status === "completed") item.status = "pending";
        }
        job.masterAudio = undefined;
      }
    }

    // 2. Clean story intermediate paragraph audio files from STORIES_DIR
    if (cleanStoryParagraphs && fs.existsSync(STORIES_DIR)) {
      const storyEntries = fs.readdirSync(STORIES_DIR, { withFileTypes: true });
      for (const entry of storyEntries) {
        if (entry.isDirectory()) {
          const paraDir = path.join(STORIES_DIR, entry.name, "paragraphs");
          if (fs.existsSync(paraDir)) {
            const pFiles = fs.readdirSync(paraDir);
            for (const pf of pFiles) {
              if (/\.(wav|mp3)$/i.test(pf)) {
                const pfPath = path.join(paraDir, pf);
                try {
                  freedBytes += fs.statSync(pfPath).size;
                  fs.rmSync(pfPath, { force: true });
                  deletedFiles++;
                } catch {}
              }
            }
          }

          if (cleanStoryMasters) {
            const masterWav = path.join(STORIES_DIR, entry.name, "master.wav");
            const masterMp3 = path.join(STORIES_DIR, entry.name, "master.mp3");
            if (fs.existsSync(masterWav)) {
              try {
                freedBytes += fs.statSync(masterWav).size;
                fs.rmSync(masterWav, { force: true });
                deletedFiles++;
              } catch {}
            }
            if (fs.existsSync(masterMp3)) {
              try {
                freedBytes += fs.statSync(masterMp3).size;
                fs.rmSync(masterMp3, { force: true });
                deletedFiles++;
              } catch {}
            }
          }
        }
      }

      for (const story of storyJobs.values()) {
        for (const p of story.paragraphs) {
          p.audioUrl = undefined;
          p.voiceEffectPresetId = undefined;
          p.voiceEffectSettings = undefined;
          if (p.status === "completed") p.status = "pending";
        }
        story.timelineCues = story.timelineCues?.map((cue) => ({
          ...cue,
          audioUrl: "",
          voiceEffectPresetId: undefined,
          voiceEffectSettings: undefined,
        }));
        if (cleanStoryMasters) {
          story.masterAudio = undefined;
          clearTimelineMasterAudio(story);
        }
        saveStoryToDisk(story);
      }
    }

    const freedMB = (freedBytes / (1024 * 1024)).toFixed(2);
    res.json({
      success: true,
      deletedFiles,
      freedBytes,
      freedMB: Number(freedMB),
      message: `Đã dọn dẹp thành công ${deletedFiles} file audio tạm (${freedMB} MB).`,
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// -------------------------------------------------------------
// STORYTELLING ENDPOINTS (KỂ TRUYỆN ĐA NHÂN VẬT)
// -------------------------------------------------------------

// List all stories
const storyVideoBackgroundContentTypes = new Map([
  ["image/jpeg", "jpg"],
  ["image/png", "png"],
  ["image/webp", "webp"],
  ["image/gif", "gif"],
]);

function isStoryVideoEditorSettings(
  value: unknown,
  storyId: string,
): value is StoryVideoEditorSettings {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const settings = value as Record<string, unknown>;
  if (
    (settings.previewRatio !== "16:9" && settings.previewRatio !== "9:16") ||
    !Array.isArray(settings.layers) ||
    typeof settings.backgroundScale !== "number" ||
    !Number.isFinite(settings.backgroundScale) ||
    settings.backgroundScale < 1 ||
    settings.backgroundScale > 10
  ) {
    return false;
  }

  const validVideoEffects =
    settings.videoEffects === undefined ||
    (Array.isArray(settings.videoEffects) &&
      settings.videoEffects.every((value) => {
        if (!value || typeof value !== "object" || Array.isArray(value)) {
          return false;
        }
        const effect = value as Record<string, unknown>;
        return (
          typeof effect.id === "string" &&
          effect.id.length > 0 &&
          [
            "vhs",
            "flicker",
            "eq",
            "hue",
            "noise",
            "chromashift",
            "scanlines",
            "gblur",
            "unsharp",
            "vignette",
            "grayscale",
            "negate",
            "hflip",
            "vflip",
          ].includes(String(effect.type)) &&
          typeof effect.intensity === "number" &&
          Number.isFinite(effect.intensity) &&
          effect.intensity >= 0 &&
          effect.intensity <= 100
        );
      }));
  if (!validVideoEffects) return false;

  const validLayers = settings.layers.every((value) => {
    if (!value || typeof value !== "object" || Array.isArray(value)) {
      return false;
    }
    const layer = value as Record<string, unknown>;
    if (
      typeof layer.id !== "string" ||
      typeof layer.label !== "string" ||
      typeof layer.text !== "string" ||
      !["text", "subtitle", "wave"].includes(String(layer.type)) ||
      typeof layer.x !== "number" ||
      !Number.isFinite(layer.x) ||
      typeof layer.y !== "number" ||
      !Number.isFinite(layer.y)
    ) {
      return false;
    }
    const validScales = ["scaleX", "scaleY"].every(
      (key) =>
        layer[key] === undefined ||
        (typeof layer[key] === "number" &&
          Number.isFinite(layer[key]) &&
          layer[key] >= 0.5 &&
          layer[key] <= 2),
    );
    const validStyles = [
      "textStyle",
      "subtitleCommonStyle",
      "subtitleContentStyle",
      "subtitleCharacterStyle",
      "waveStyle",
    ].every(
      (key) =>
        layer[key] === undefined ||
        (Boolean(layer[key]) &&
          typeof layer[key] === "object" &&
          !Array.isArray(layer[key])),
    );
    const waveStyle = layer.waveStyle;
    const validWaveStyle =
      waveStyle === undefined ||
      (Boolean(waveStyle) &&
        typeof waveStyle === "object" &&
        !Array.isArray(waveStyle) &&
        (() => {
          const style = waveStyle as Record<string, unknown>;
          return (
            [
              "point",
              "line",
              "p2p",
              "cline",
              "bar",
              "dot",
              "bars",
              "mirror",
              "circle",
            ].includes(
              String(style.display),
            ) &&
            (style.visualization === undefined ||
              ["waveform", "spectrum"].includes(
                String(style.visualization),
              )) &&
            (style.amplitudeScale === undefined ||
              ["linear", "log", "sqrt", "cbrt"].includes(
                String(style.amplitudeScale),
              )) &&
            (style.frequencyScale === undefined ||
              ["linear", "log", "rlog"].includes(
                String(style.frequencyScale),
              )) &&
            (style.drawMode === undefined ||
              ["scale", "full"].includes(String(style.drawMode))) &&
            (style.splitChannels === undefined ||
              typeof style.splitChannels === "boolean") &&
            typeof style.color === "string" &&
            /^#[0-9a-f]{6}$/i.test(style.color) &&
            typeof style.accentColor === "string" &&
            /^#[0-9a-f]{6}$/i.test(style.accentColor) &&
            typeof style.opacity === "number" &&
            Number.isFinite(style.opacity) &&
            style.opacity >= 0 &&
            style.opacity <= 100 &&
            typeof style.barCount === "number" &&
            Number.isInteger(style.barCount) &&
            style.barCount >= 8 &&
            style.barCount <= 128 &&
            typeof style.amplitude === "number" &&
            Number.isFinite(style.amplitude) &&
            style.amplitude >= 0.1 &&
            style.amplitude <= 3 &&
            typeof style.glow === "number" &&
            Number.isFinite(style.glow) &&
            style.glow >= 0 &&
            style.glow <= 30
          );
        })());
    const fx = layer.subtitleFx;
    if (fx !== undefined) {
      if (!fx || typeof fx !== "object" || Array.isArray(fx)) return false;
      const settings = fx as Record<string, unknown>;
      if (
        !["inDuration", "outDuration"].every(
          (key) =>
            typeof settings[key] === "number" &&
            Number.isFinite(settings[key]) &&
            settings[key] >= 0 &&
            settings[key] <= 2,
        ) ||
        !["inEffect", "outEffect"].every((key) =>
          [
            "none",
            "fade",
            "slide-left",
            "slide-right",
            "slide-up",
            "slide-down",
            "zoom-in",
            "zoom-out",
          ].includes(String(settings[key])),
        )
      ) {
        return false;
      }
    }
    return validScales && validStyles && validWaveStyle;
  });
  if (!validLayers) return false;

  const backgroundEffects = settings.backgroundEffects;
  if (backgroundEffects !== undefined) {
    if (
      !backgroundEffects ||
      typeof backgroundEffects !== "object" ||
      Array.isArray(backgroundEffects)
    ) {
      return false;
    }
    const effects = backgroundEffects as Record<string, unknown>;
    const ranges: Record<string, [number, number]> = {
      brightness: [-1, 1],
      contrast: [0, 2],
      saturation: [0, 3],
      gamma: [0.1, 3],
      noise: [0, 100],
      vignette: [0, 1],
    };
    if (
      !Object.entries(ranges).every(([key, [min, max]]) => {
        const effect = effects[key];
        return (
          typeof effect === "number" &&
          Number.isFinite(effect) &&
          effect >= min &&
          effect <= max
        );
      })
    ) {
      return false;
    }
  }

  const background = settings.backgroundImage;
  if (background === null) return true;
  if (!background || typeof background !== "object" || Array.isArray(background)) {
    return false;
  }
  const asset = background as Record<string, unknown>;
  const storageKey =
    typeof asset.storageKey === "string" ? asset.storageKey : "";
  return (
    typeof asset.name === "string" &&
    asset.name.length <= 255 &&
    typeof asset.mimeType === "string" &&
    storyVideoBackgroundContentTypes.has(asset.mimeType) &&
    /^[0-9a-f-]{36}\.(jpg|png|webp|gif)$/i.test(storageKey) &&
    asset.url ===
      `/api/stories/${storyId}/video-background/${storageKey}`
  );
}

app.get(
  "/api/stories/:storyId/video-background/:storageKey",
  (req: Request, res: Response) => {
  const story = storyJobs.get(req.params.storyId);
  const storageKey = req.params.storageKey;
  if (!story || !/^[0-9a-f-]{36}\.(jpg|png|webp|gif)$/i.test(storageKey)) {
    return res.status(404).json({ error: "Không tìm thấy ảnh nền của dự án." });
  }
  const extension = storageKey.slice(storageKey.lastIndexOf(".") + 1);
  const mimeType = [...storyVideoBackgroundContentTypes.entries()].find(
    ([, supportedExtension]) => supportedExtension === extension,
  )?.[0];
  if (!mimeType) {
    return res.status(404).json({ error: "Không tìm thấy ảnh nền của dự án." });
  }
  const filePath = path.join(STORIES_DIR, story.id, storageKey);
  if (!fs.existsSync(filePath)) {
    return res.status(404).json({ error: "Không tìm thấy tệp ảnh nền." });
  }
  res.type(mimeType);
  res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
  return res.sendFile(filePath);
  },
);

app.put(
  "/api/stories/:storyId/video-background",
  express.raw({
    type: [...storyVideoBackgroundContentTypes.keys()],
    limit: "30mb",
  }),
  (req: Request, res: Response) => {
    const story = storyJobs.get(req.params.storyId);
    if (!story) {
      return res.status(404).json({ error: "Không tìm thấy dự án." });
    }
    const mimeType = String(req.headers["content-type"] ?? "").split(";")[0];
    if (!storyVideoBackgroundContentTypes.has(mimeType)) {
      return res.status(415).json({ error: "Định dạng ảnh nền không hỗ trợ." });
    }
    if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
      return res.status(400).json({ error: "Tệp ảnh nền trống hoặc không hợp lệ." });
    }

    const encodedName = req.get("X-File-Name") ?? "";
    let name = "background";
    try {
      name = decodeURIComponent(encodedName) || name;
    } catch {
      return res.status(400).json({ error: "Tên ảnh nền không hợp lệ." });
    }
    name = path.basename(name).slice(0, 255) || "background";

    const extension = storyVideoBackgroundContentTypes.get(mimeType);
    if (!extension) {
      return res.status(415).json({ error: "Định dạng ảnh nền không hỗ trợ." });
    }
    const storageKey = `${randomUUID()}.${extension}`;
    const storyDirectory = path.join(STORIES_DIR, story.id);
    fs.mkdirSync(storyDirectory, { recursive: true });
    const filePath = path.join(storyDirectory, storageKey);
    fs.writeFileSync(filePath, req.body);

    return res.json({
      backgroundImage: {
        name,
        url: `/api/stories/${story.id}/video-background/${storageKey}`,
        mimeType,
        storageKey,
      },
    });
  },
);

app.get("/api/stories", (req: Request, res: Response) => {
  const list = Array.from(storyJobs.values()).map((s) => {
    const backgroundStorageKey =
      s.videoEditorSettings?.backgroundImage?.storageKey;
    return {
      id: s.id,
      title: s.title,
      charactersCount: s.characters.length,
      paragraphsCount: s.paragraphs.length,
      gapMs: s.gapMs,
      status: s.status,
      masterAudio: s.masterAudio,
      backgroundImageUrl: backgroundStorageKey
        ? `/api/stories/${encodeURIComponent(s.id)}/video-background/${encodeURIComponent(backgroundStorageKey)}`
        : null,
      updatedAt: s.updatedAt,
    };
  });
  res.json({ stories: list });
});

// Get story detail
app.get("/api/stories/:storyId", (req: Request, res: Response) => {
  const story = storyJobs.get(req.params.storyId);
  if (!story) return res.status(404).json({ error: "Không tìm thấy truyện." });
  if (story.status !== "running" && reconcileStoryParagraphAudio(story)) {
    saveStoryToDisk(story);
  }
  res.json(story);
});

// Create or save story
app.post("/api/stories", (req: Request, res: Response) => {
  try {
    const {
      id = `story_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      title = "Truyện Mới",
      characters = [],
      paragraphs = [],
      timelineCues,
      gapMs = 300,
      outputFormat = "mp3",
      rawContent = "",
    } = req.body;

    const existing = storyJobs.get(id);
    const story: StoryJob = {
      id,
      title: title || "Truyện Mới",
      rawContent,
      characters:
        characters.length > 0
          ? characters
          : [
              {
                id: "char_narrator",
                name: "Người kể chuyện",
                voiceId: DEFAULT_MODEL,
                speed: 1.0,
                color: "amber",
              },
              {
                id: "char_a",
                name: "Nhân vật A",
                voiceId: "local:doanhdoanh-vietnamese-vi-congchualong",
                speed: 1.0,
                color: "blue",
              },
              {
                id: "char_b",
                name: "Nhân vật B",
                voiceId: "local:huyenngoc-vietnamese-vi-medium-ljkjhi",
                speed: 1.0,
                color: "emerald",
              },
            ],
      paragraphs: paragraphs.map((p: any, idx: number) => ({
        id: p.id || `p_${idx + 1}`,
        index: idx + 1,
        characterId: p.characterId || characters[0]?.id || "char_narrator",
        text: p.text || "",
        pauseBefore:
          p.pauseBefore !== undefined &&
          p.pauseBefore !== null &&
          (typeof p.pauseBefore === "number" ||
            (typeof p.pauseBefore === "string" &&
              (p.pauseBefore as string).trim() !== "")) &&
          !isNaN(Number(p.pauseBefore))
            ? Number(p.pauseBefore)
            : undefined,
        status: p.status || "pending",
        duration: p.duration,
        audioUrl: p.audioUrl,
      })),
      timelineCues: Array.isArray(timelineCues)
        ? timelineCues
        : existing?.timelineCues,
      gapMs: Number.isFinite(Number(gapMs)) ? Number(gapMs) : 300,
      outputFormat: outputFormat === "wav" ? "wav" : "mp3",
      status: existing?.status === "running" ? "running" : "idle",
      progress: existing?.progress || {
        total: paragraphs.length,
        completed: 0,
        percent: 0,
      },
      masterAudio: existing?.masterAudio,
      logs: existing?.logs || [],
      createdAt: existing?.createdAt || new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    storyJobs.set(story.id, story);
    saveStoryToDisk(story);
    res.json(story);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Update story
app.put("/api/stories/:storyId", (req: Request, res: Response) => {
  const story = storyJobs.get(req.params.storyId);
  if (!story) return res.status(404).json({ error: "Không tìm thấy truyện." });
  const previousBackground = story.videoEditorSettings?.backgroundImage;
  const {
    title,
    characters,
    paragraphs,
    timelineCues,
    musicTracks,
    videoEditorSettings,
    gapMs,
    outputFormat,
    rawContent,
  } = req.body;
  if (
    videoEditorSettings !== undefined &&
    !isStoryVideoEditorSettings(videoEditorSettings, story.id)
  ) {
    return res
      .status(400)
      .json({ error: "Cài đặt preview video không hợp lệ." });
  }
  const timelineDataChanged =
    (paragraphs !== undefined &&
      JSON.stringify(paragraphs) !== JSON.stringify(story.paragraphs)) ||
    (timelineCues !== undefined &&
      JSON.stringify(timelineCues) !==
        JSON.stringify(story.timelineCues ?? [])) ||
    (musicTracks !== undefined &&
      JSON.stringify(musicTracks) !== JSON.stringify(story.musicTracks ?? []));
  if (title !== undefined) story.title = title;
  if (rawContent !== undefined) story.rawContent = rawContent;
  if (characters !== undefined) story.characters = characters;
  if (paragraphs !== undefined) {
    story.paragraphs = paragraphs.map((p: any, idx: number) => ({
      ...p,
      index: idx + 1,
      pauseBefore:
        p.pauseBefore !== undefined &&
        p.pauseBefore !== null &&
        (typeof p.pauseBefore === "number" ||
          (typeof p.pauseBefore === "string" &&
            (p.pauseBefore as string).trim() !== "")) &&
        !isNaN(Number(p.pauseBefore))
          ? Number(p.pauseBefore)
          : undefined,
    }));
  }
  if (timelineCues !== undefined) {
    if (!Array.isArray(timelineCues)) {
      return res.status(400).json({ error: "Dữ liệu timeline không hợp lệ." });
    }
    story.timelineCues = timelineCues;
  }
  if (musicTracks !== undefined) {
    if (
      !Array.isArray(musicTracks) ||
      musicTracks.some(
        (track) =>
          !track ||
          typeof track.id !== "string" ||
          typeof track.name !== "string" ||
          !Array.isArray(track.clips) ||
          track.clips.some((clip: unknown) => {
            if (!clip || typeof clip !== "object") return true;
            const soundClip = clip as Record<string, unknown>;
            if (
              typeof soundClip.id !== "string" ||
              typeof soundClip.name !== "string" ||
              typeof soundClip.url !== "string" ||
              !soundClip.url.startsWith("/api/story-sound-library/") ||
              typeof soundClip.sizeBytes !== "number" ||
              typeof soundClip.startTime !== "number" ||
              !Number.isFinite(soundClip.startTime) ||
              typeof soundClip.endTime !== "number" ||
              !Number.isFinite(soundClip.endTime) ||
              soundClip.startTime < 0 ||
              soundClip.endTime <= soundClip.startTime ||
              (soundClip.volume !== undefined &&
                (typeof soundClip.volume !== "number" ||
                  !Number.isFinite(soundClip.volume) ||
                  soundClip.volume < 0 ||
                  soundClip.volume > 2)) ||
              (soundClip.playbackRate !== undefined &&
                (typeof soundClip.playbackRate !== "number" ||
                  !Number.isFinite(soundClip.playbackRate) ||
                  soundClip.playbackRate < 0.5 ||
                  soundClip.playbackRate > 2)) ||
              (soundClip.sourceStartTime !== undefined &&
                (typeof soundClip.sourceStartTime !== "number" ||
                  !Number.isFinite(soundClip.sourceStartTime) ||
                  soundClip.sourceStartTime < 0)) ||
              (soundClip.sourceEndTime !== undefined &&
                (typeof soundClip.sourceEndTime !== "number" ||
                  !Number.isFinite(soundClip.sourceEndTime))) ||
              (soundClip.sourceDuration !== undefined &&
                (typeof soundClip.sourceDuration !== "number" ||
                  !Number.isFinite(soundClip.sourceDuration) ||
                  soundClip.sourceDuration <= 0))
            ) {
              return true;
            }

            const sourceStartTime =
              typeof soundClip.sourceStartTime === "number"
                ? soundClip.sourceStartTime
                : 0;
            const sourceEndTime =
              typeof soundClip.sourceEndTime === "number"
                ? soundClip.sourceEndTime
                : sourceStartTime + (soundClip.endTime - soundClip.startTime);
            const sourceDuration =
              typeof soundClip.sourceDuration === "number"
                ? soundClip.sourceDuration
                : sourceEndTime;
            const hasSourceRange =
              soundClip.sourceStartTime !== undefined ||
              soundClip.sourceEndTime !== undefined ||
              soundClip.sourceDuration !== undefined;
            const playbackRate =
              typeof soundClip.playbackRate === "number"
                ? soundClip.playbackRate
                : 1;

            return (
              hasSourceRange &&
              (sourceEndTime <= sourceStartTime ||
                sourceDuration < sourceEndTime ||
                Math.abs(
                  sourceEndTime -
                    sourceStartTime -
                    (soundClip.endTime - soundClip.startTime) * playbackRate,
                ) > 0.001)
            );
          }),
      )
    ) {
      return res
        .status(400)
        .json({ error: "Dữ liệu music track không hợp lệ." });
    }
    story.musicTracks = musicTracks;
  }
  if (videoEditorSettings !== undefined) {
    story.videoEditorSettings = videoEditorSettings;
  }
  if (gapMs !== undefined) story.gapMs = Number(gapMs);
  if (outputFormat !== undefined) story.outputFormat = outputFormat;
  if (timelineDataChanged) clearTimelineMasterAudio(story);
  story.updatedAt = new Date().toISOString();
  const saved = saveStoryToDisk(story);
  const nextBackground = story.videoEditorSettings?.backgroundImage;
  if (
    saved &&
    previousBackground &&
    previousBackground.storageKey !== nextBackground?.storageKey &&
    /^[0-9a-f-]{36}\.(jpg|png|webp|gif)$/i.test(previousBackground.storageKey)
  ) {
    fs.rmSync(
      path.join(STORIES_DIR, story.id, previousBackground.storageKey),
      { force: true },
    );
  }
  res.json(story);
});

// Delete story
app.delete("/api/stories/:storyId", (req: Request, res: Response) => {
  const storyId = req.params.storyId;
  const story = storyJobs.get(storyId);
  if (!story) return res.status(404).json({ error: "Không tìm thấy truyện." });

  try {
    const jsonPath = path.join(STORIES_DIR, `${storyId}.json`);
    if (fs.existsSync(jsonPath)) fs.rmSync(jsonPath, { force: true });
    const storyDir = path.join(STORIES_DIR, storyId);
    if (fs.existsSync(storyDir))
      fs.rmSync(storyDir, { recursive: true, force: true });
    storyJobs.delete(storyId);
    storySseClients.delete(storyId);
    res.json({ success: true, message: "Đã xóa truyện thành công." });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Start story audio generation
app.post("/api/stories/:storyId/generate", (req: Request, res: Response) => {
  const story = storyJobs.get(req.params.storyId);
  if (!story) return res.status(404).json({ error: "Không tìm thấy truyện." });

  if (story.status === "running") {
    return res.json({ message: "Tiến trình tạo audio truyện đang chạy." });
  }
  const { clean = false, paragraphIds } = req.body || {};
  if (typeof clean !== "boolean") {
    return res
      .status(400)
      .json({ error: "Trường clean phải có kiểu boolean." });
  }
  let selectedParagraphIds: string[] | undefined;
  if (paragraphIds !== undefined) {
    if (
      !Array.isArray(paragraphIds) ||
      paragraphIds.length === 0 ||
      paragraphIds.some((id: unknown) => typeof id !== "string") ||
      new Set(paragraphIds).size !== paragraphIds.length ||
      paragraphIds.some(
        (id: string) =>
          !story.paragraphs.some((paragraph) => paragraph.id === id),
      )
    ) {
      return res.status(400).json({
        error: "Danh sách câu được chọn không hợp lệ.",
      });
    }
    selectedParagraphIds = paragraphIds;
  }
  const needsSynthesis = selectedParagraphIds
    ? selectedParagraphIds.length > 0
    : story.paragraphs.some(
        (paragraph) => !storyParagraphHasSavedAudio(story, paragraph),
      );
  if (clean && needsSynthesis && isDatasetBatchModeActive()) {
    return res.status(409).json({
      error: "Batch đang tự quản lý F5-TTS và OpenVoice; hãy thử lại sau.",
    });
  }
  if (clean && needsSynthesis && getF5TtsState().worker.status !== "running") {
    return res.status(409).json({
      error:
        "F5 TTS worker chưa chạy. Hãy bật F5 TTS trong thanh điều hướng trước.",
    });
  }

  runStoryProcessor(story, clean, selectedParagraphIds);
  res.json({ message: "Đã bắt đầu tạo audio truyện.", storyId: story.id });
});

app.post(
  "/api/stories/:storyId/generate/stop",
  (req: Request, res: Response) => {
    const story = storyJobs.get(req.params.storyId);
    if (!story)
      return res.status(404).json({ error: "Không tìm thấy truyện." });
    if (story.status !== "running") {
      return res
        .status(409)
        .json({ error: "Hiện không có tiến trình tạo audio đang chạy." });
    }

    storyStopRequests.add(story.id);
    res.status(202).json({ success: true, status: "stopping" });
  },
);

app.delete("/api/stories/:storyId/audio", (req: Request, res: Response) => {
  const story = storyJobs.get(req.params.storyId);
  if (!story) return res.status(404).json({ error: "Không tìm thấy truyện." });
  if (story.status === "running") {
    return res
      .status(409)
      .json({ error: "Không thể xóa audio khi tiến trình đang chạy." });
  }

  try {
    const storyDir = path.join(STORIES_DIR, story.id);
    const paragraphAudioDir = path.join(storyDir, "paragraphs");
    if (fs.existsSync(paragraphAudioDir)) {
      fs.rmSync(paragraphAudioDir, { recursive: true, force: true });
    }
    for (const filename of [
      "master.wav",
      "master.mp3",
      "master_temp.wav",
      "master_temp.mp3",
    ]) {
      const filePath = path.join(storyDir, filename);
      if (fs.existsSync(filePath)) fs.rmSync(filePath, { force: true });
    }

    story.paragraphs = story.paragraphs.map((paragraph) => ({
      ...paragraph,
      audioUrl: undefined,
      duration: undefined,
      voiceEffectPresetId: undefined,
      voiceEffectSettings: undefined,
      status: "pending",
      error: undefined,
    }));
    story.timelineCues = story.timelineCues?.map((cue) => ({
      ...cue,
      audioUrl: "",
      voiceEffectPresetId: undefined,
      voiceEffectSettings: undefined,
    }));
    story.masterAudio = undefined;
    clearTimelineMasterAudio(story);
    story.status = "idle";
    story.error = undefined;
    story.progress = {
      total: story.paragraphs.length,
      completed: 0,
      percent: 0,
    };
    story.updatedAt = new Date().toISOString();
    addStoryLog(story, "INFO", "Đã xóa toàn bộ audio của truyện.");
    saveStoryToDisk(story);
    broadcastStoryEvent(story.id, "story_state", story);
    res.json({ success: true, story });
  } catch (error: unknown) {
    const message =
      error instanceof Error ? error.message : "Không thể xóa audio.";
    res.status(500).json({ error: message });
  }
});

// Fast re-merge existing paragraphs without full re-TTS (1-2s instant merge)
app.post(
  "/api/stories/:storyId/remerge",
  async (req: Request, res: Response) => {
    const story = storyJobs.get(req.params.storyId);
    if (!story)
      return res.status(404).json({ error: "Không tìm thấy truyện." });

    if (story.status === "running") {
      return res
        .status(400)
        .json({ error: "Tiến trình tạo audio truyện đang chạy." });
    }

    // Update paragraphs and gapMs if provided in body
    const { paragraphs, gapMs } = req.body || {};
    if (paragraphs !== undefined && Array.isArray(paragraphs)) {
      story.paragraphs = paragraphs.map((p: any, idx: number) => ({
        ...p,
        index: idx + 1,
        pauseBefore:
          p.pauseBefore !== undefined &&
          p.pauseBefore !== null &&
          (typeof p.pauseBefore === "number" ||
            (typeof p.pauseBefore === "string" &&
              (p.pauseBefore as string).trim() !== "")) &&
          !isNaN(Number(p.pauseBefore))
            ? Number(p.pauseBefore)
            : undefined,
        speed:
          p.speed !== undefined &&
          !isNaN(Number(p.speed)) &&
          Number(p.speed) > 0
            ? Number(p.speed)
            : undefined,
      }));
    }
    if (gapMs !== undefined && !isNaN(Number(gapMs))) {
      story.gapMs = Number(gapMs);
    }

    addStoryLog(
      story,
      "INFO",
      `[⚡ Ghép lại Master] Bắt đầu ghép lại nhanh ${story.paragraphs.length} đoạn với khoảng nghỉ/tốc độ mới...`,
    );

    try {
      await mergeStoryParagraphsToMaster(story);
      addStoryLog(
        story,
        "SUCCESS",
        `[⚡ Ghép lại Master] Đã ghép lại thành công trong 1s! Thời lượng: ${story.masterAudio?.duration || 0}s.`,
      );
      res.json({
        success: true,
        message: "Đã ghép lại master audio thành công!",
        masterAudio: story.masterAudio,
        story,
      });
    } catch (err: any) {
      console.error(`[Story] Lỗi ghép lại master truyện ${story.id}:`, err);
      res
        .status(500)
        .json({ error: err.message || "Lỗi khi ghép lại master audio." });
    }
  },
);

// Regenerate single paragraph audio (with new speed or updated text)
app.post(
  "/api/stories/:storyId/paragraphs/:index/regenerate",
  async (req: Request, res: Response) => {
    const story = storyJobs.get(req.params.storyId);
    if (!story)
      return res.status(404).json({ error: "Không tìm thấy truyện." });

    const paraIdx = parseInt(req.params.index, 10);
    const para = story.paragraphs.find((p) => p.index === paraIdx);
    if (!para)
      return res.status(404).json({ error: "Không tìm thấy đoạn văn." });

    const {
      speed,
      text,
      characterId,
      pauseBefore,
      clean = false,
    } = req.body || {};
    if (typeof clean !== "boolean") {
      return res
        .status(400)
        .json({ error: "Trường clean phải có kiểu boolean." });
    }
    if (clean && isDatasetBatchModeActive()) {
      return res.status(409).json({
        error: "Batch đang tự quản lý F5-TTS và OpenVoice; hãy thử lại sau.",
      });
    }
    if (clean && getF5TtsState().worker.status !== "running") {
      return res.status(409).json({
        error:
          "F5 TTS worker chưa chạy. Hãy bật F5 TTS trong thanh điều hướng trước.",
      });
    }
    if (speed !== undefined && !isNaN(Number(speed)) && Number(speed) > 0) {
      para.speed = Number(speed);
    }
    if (text !== undefined && typeof text === "string" && text.trim()) {
      para.text = text;
    }
    if (characterId !== undefined) {
      para.characterId = characterId;
    }
    if (pauseBefore !== undefined) {
      para.pauseBefore = !isNaN(Number(pauseBefore))
        ? Number(pauseBefore)
        : undefined;
    }

    para.status = "generating";
    broadcastStoryEvent(story.id, "paragraph_start", {
      index: para.index,
      characterId: para.characterId,
    });

    try {
      await synthesizeSingleStoryParagraph(story, para, clean);
      saveStoryToDisk(story);

      broadcastStoryEvent(story.id, "paragraph_completed", {
        index: para.index,
        duration: para.duration,
        audioUrl: para.audioUrl,
      });

      addStoryLog(
        story,
        "SUCCESS",
        `[Đoạn #${para.index}] Đã tạo lại audio thành công${clean ? " với F5-TTS Clean" : ""} (tốc độ: ${para.speed || "mặc định"}x, thời lượng: ${para.duration}s).`,
      );

      res.json({
        success: true,
        message: `Đã tạo lại đoạn #${para.index} thành công!`,
        paragraph: para,
      });
    } catch (err: any) {
      para.status = "failed";
      para.error = err.message;
      saveStoryToDisk(story);
      res
        .status(500)
        .json({ error: err.message || "Lỗi khi tạo lại đoạn văn." });
    }
  },
);

// SSE events stream for story
app.get("/api/stories/:storyId/events", (req: Request, res: Response) => {
  const story = storyJobs.get(req.params.storyId);
  if (!story) return res.status(404).send("Story not found");

  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders?.();

  if (!storySseClients.has(story.id)) {
    storySseClients.set(story.id, new Set());
  }
  storySseClients.get(story.id)!.add(res);

  res.write(`event: story_state\ndata: ${JSON.stringify(story)}\n\n`);

  const interval = setInterval(() => {
    res.write(": ping\n\n");
  }, 15000);

  req.on("close", () => {
    clearInterval(interval);
    storySseClients.get(story.id)?.delete(res);
  });
});

// Stream master audio for story with HTTP 206 Range support
app.get("/api/stories/:storyId/master-audio", (req: Request, res: Response) => {
  const storyDir = path.join(STORIES_DIR, req.params.storyId);
  const format = req.query.format === "wav" ? "wav" : "mp3";
  const filePath =
    format === "wav"
      ? path.join(storyDir, "master.wav")
      : path.join(storyDir, "master.mp3");

  const fallbackPath =
    format === "wav"
      ? path.join(storyDir, "master.mp3")
      : path.join(storyDir, "master.wav");

  const fileToServe = fs.existsSync(filePath) ? filePath : fallbackPath;
  if (!fs.existsSync(fileToServe)) {
    return res.status(404).send("Master audio not found");
  }

  const isDownload = req.query.download === "1";
  const finalExt = fileToServe.endsWith(".mp3") ? "mp3" : "wav";
  const mimeType = finalExt === "mp3" ? "audio/mpeg" : "audio/wav";
  const downloadName = isDownload
    ? `story-${req.params.storyId}.${finalExt}`
    : undefined;

  streamAudioWithRange(req, res, fileToServe, mimeType, downloadName);
});

app.post(
  "/api/stories/:storyId/timeline-master-audio",
  async (req: Request, res: Response) => {
    const abortController = new AbortController();
    res.once("close", () => {
      if (!res.writableEnded) abortController.abort();
    });
    const story = storyJobs.get(req.params.storyId);
    if (!story) {
      return res.status(404).json({ error: "Không tìm thấy truyện." });
    }
    if (activeTimelineMasterAudioRenders.has(story.id)) {
      return res.status(409).json({
        error: "Master Audio của dự án đang được tạo.",
      });
    }
    activeTimelineMasterAudioRenders.add(story.id);
    res.once("finish", () =>
      activeTimelineMasterAudioRenders.delete(story.id),
    );
    res.once("close", () =>
      activeTimelineMasterAudioRenders.delete(story.id),
    );

    const timelineCues = story.timelineCues ?? [];
    const musicClips = (story.musicTracks ?? []).flatMap(
      (track) => track.clips,
    );
    if (timelineCues.length === 0 && musicClips.length === 0) {
      return res
        .status(400)
        .json({ error: "Timeline chưa có audio để tạo master." });
    }

    const sources: Parameters<typeof renderTimelineMasterAudio>[1] = [];
    let duration = 0;
    const paragraphsById = new Map(
      story.paragraphs.map((paragraph) => [paragraph.id, paragraph]),
    );

    for (const cue of timelineCues) {
      const paragraph = paragraphsById.get(cue.paragraphId);
      if (
        !paragraph ||
        !Number.isInteger(paragraph.index) ||
        paragraph.index < 1 ||
        typeof paragraph.text !== "string" ||
        typeof cue.startTime !== "number" ||
        !Number.isFinite(cue.startTime) ||
        typeof cue.endTime !== "number" ||
        !Number.isFinite(cue.endTime) ||
        cue.startTime < 0 ||
        cue.endTime <= cue.startTime
      ) {
        return res
          .status(400)
          .json({ error: "Có voice cue không hợp lệ trên timeline." });
      }

      const filePath = path.join(
        STORIES_DIR,
        story.id,
        "paragraphs",
        `para_${paragraph.index}.wav`,
      );
      if (!storyParagraphHasSavedAudio(story, paragraph)) {
        return res.status(400).json({
          error: `Chưa có audio cho câu: ${paragraph.text.slice(0, 60)}.`,
        });
      }

      const sourceDuration = cue.endTime - cue.startTime;
      sources.push({
        filePath,
        startTime: cue.startTime,
        endTime: cue.endTime,
        sourceStartTime: 0,
        sourceEndTime: sourceDuration,
        volume: 1,
        playbackRate: 1,
      });
      duration = Math.max(duration, cue.endTime);
    }

    for (const clip of musicClips) {
      const playbackRate = clip.playbackRate ?? 1;
      const volume = clip.volume ?? 1;
      const sourceStartTime = clip.sourceStartTime ?? 0;
      const sourceEndTime =
        clip.sourceEndTime ??
        sourceStartTime + (clip.endTime - clip.startTime) * playbackRate;
      if (
        typeof clip.url !== "string" ||
        !clip.url.startsWith("/api/story-sound-library/")
      ) {
        return res
          .status(400)
          .json({ error: `Đường dẫn audio không hợp lệ: ${clip.name}.` });
      }

      let safeUrl: URL;
      try {
        safeUrl = new URL(clip.url, "http://localhost");
      } catch {
        return res
          .status(400)
          .json({ error: `Đường dẫn audio không hợp lệ: ${clip.name}.` });
      }
      const pathSegments = safeUrl.pathname.split("/").filter(Boolean);
      let category: string | undefined;
      let filename: string | undefined;
      try {
        category = pathSegments[2]
          ? decodeURIComponent(pathSegments[2])
          : undefined;
        filename = pathSegments[3]
          ? decodeURIComponent(pathSegments[3])
          : undefined;
      } catch {
        return res
          .status(400)
          .json({ error: `Đường dẫn audio không hợp lệ: ${clip.name}.` });
      }

      if (
        typeof clip.startTime !== "number" ||
        !Number.isFinite(clip.startTime) ||
        typeof clip.endTime !== "number" ||
        !Number.isFinite(clip.endTime) ||
        clip.startTime < 0 ||
        clip.endTime <= clip.startTime ||
        !Number.isFinite(volume) ||
        volume < 0 ||
        volume > 2 ||
        !Number.isFinite(playbackRate) ||
        playbackRate < 0.5 ||
        playbackRate > 2 ||
        !Number.isFinite(sourceStartTime) ||
        !Number.isFinite(sourceEndTime) ||
        sourceStartTime < 0 ||
        sourceEndTime <= sourceStartTime ||
        Math.abs(
          sourceEndTime -
            sourceStartTime -
            (clip.endTime - clip.startTime) * playbackRate,
        ) > 0.001 ||
        (category !== "music" && category !== "sfx") ||
        pathSegments.length !== 4 ||
        !filename ||
        path.basename(filename) !== filename
      ) {
        return res
          .status(400)
          .json({ error: `Music cue không hợp lệ: ${clip.name}.` });
      }

      const directoryPath = path.resolve(
        STORY_SOUND_LIBRARY_DIR,
        STORY_SOUND_FOLDERS[category],
      );
      const filePath = path.resolve(directoryPath, filename);
      const relativePath = path.relative(directoryPath, filePath);
      let soundFileIsFile = false;
      try {
        soundFileIsFile = fs.lstatSync(filePath).isFile();
      } catch {
        soundFileIsFile = false;
      }
      if (
        relativePath.startsWith("..") ||
        path.isAbsolute(relativePath) ||
        !STORY_SOUND_MIME_TYPES[path.extname(filename).toLowerCase()] ||
        !soundFileIsFile
      ) {
        return res
          .status(400)
          .json({ error: `Không tìm thấy audio cho cue: ${clip.name}.` });
      }

      sources.push({
        filePath,
        startTime: clip.startTime,
        endTime: clip.endTime,
        sourceStartTime,
        sourceEndTime,
        volume,
        playbackRate,
      });
      duration = Math.max(duration, clip.endTime);
    }

    if (!(await checkFfmpegAvailable())) {
      return res.status(500).json({ error: "Máy chủ chưa cài đặt FFmpeg." });
    }

    try {
      const outputPath = getTimelineMasterAudioPath(story.id);
      const stats = await renderTimelineMasterAudio(
        resolveFfmpegPath(),
        sources,
        duration,
        outputPath,
        abortController.signal,
      );
      const cacheKey = Date.now();
      story.timelineMasterAudio = {
        url: `/api/stories/${story.id}/timeline-master-audio?v=${cacheKey}`,
        downloadUrl: `/api/stories/${story.id}/timeline-master-audio?download=1&v=${cacheKey}`,
        duration: Number(duration.toFixed(2)),
        format: "mp3",
        sizeBytes: stats.size,
      };
      story.updatedAt = new Date().toISOString();
      saveStoryToDisk(story);
      broadcastStoryEvent(story.id, "story_state", story);
      return res.json({
        success: true,
        timelineMasterAudio: story.timelineMasterAudio,
      });
    } catch (error: unknown) {
      if (abortController.signal.aborted) return;
      const message =
        error instanceof Error ? error.message : "Không thể tạo master audio.";
      console.error(
        `[Story] Không thể tạo timeline master cho ${story.id}:`,
        error,
      );
      return res.status(500).json({ error: message });
    } finally {
      activeTimelineMasterAudioRenders.delete(story.id);
    }
  },
);

app.get(
  "/api/stories/:storyId/timeline-master-audio",
  (req: Request, res: Response) => {
    const story = storyJobs.get(req.params.storyId);
    if (!story) return res.status(404).send("Story not found");
    const filePath = getTimelineMasterAudioPath(story.id);
    if (!story.timelineMasterAudio || !fs.existsSync(filePath)) {
      return res.status(404).send("Timeline master audio not found");
    }

    const downloadName =
      req.query.download === "1"
        ? `story-${story.id}-timeline-master.mp3`
        : undefined;
    streamAudioWithRange(req, res, filePath, "audio/mpeg", downloadName);
  },
);

// Stream individual paragraph audio
app.get(
  "/api/stories/:storyId/paragraph-audio/:index",
  (req: Request, res: Response) => {
    const story = storyJobs.get(req.params.storyId);
    if (!story) return res.status(404).send("Story not found");
    const index = Number(req.params.index);
    if (
      !Number.isInteger(index) ||
      index < 1 ||
      !story.paragraphs.some((paragraph) => paragraph.index === index)
    ) {
      return res.status(404).send("Paragraph audio not found");
    }
    const sourcePath = path.join(
      STORIES_DIR,
      story.id,
      "paragraphs",
      `para_${index}.source.wav`,
    );
    const paraPath = path.join(
      STORIES_DIR,
      story.id,
      "paragraphs",
      `para_${index}.wav`,
    );
    const fileToServe =
      req.query.source === "1" && fs.existsSync(sourcePath)
        ? sourcePath
        : paraPath;
    if (!fs.existsSync(fileToServe)) {
      return res.status(404).send("Paragraph audio not found");
    }
    streamAudioWithRange(req, res, fileToServe, "audio/wav");
  },
);

app.post(
  "/api/stories/:storyId/paragraphs/:index/voice-effect",
  express.raw({
    type: ["audio/wav", "application/octet-stream"],
    limit: "25mb",
  }),
  (req: Request, res: Response) => {
    const story = storyJobs.get(req.params.storyId);
    if (!story)
      return res.status(404).json({ error: "Không tìm thấy truyện." });
    if (story.status === "running") {
      return res
        .status(409)
        .json({ error: "Không thể áp dụng FX khi đang tạo audio." });
    }

    const index = Number(req.params.index);
    const paragraph = story.paragraphs.find((item) => item.index === index);
    if (!Number.isInteger(index) || !paragraph) {
      return res.status(404).json({ error: "Không tìm thấy đoạn văn." });
    }
    if (
      !Buffer.isBuffer(req.body) ||
      req.body.length < 44 ||
      req.body.toString("ascii", 0, 4) !== "RIFF" ||
      req.body.toString("ascii", 8, 12) !== "WAVE"
    ) {
      return res.status(400).json({ error: "Dữ liệu audio WAV không hợp lệ." });
    }

    const presetId = req.header("x-voice-effect-preset");
    if (!presetId || presetId.length > 128) {
      return res.status(400).json({ error: "Preset hiệu ứng không hợp lệ." });
    }
    const settingsHeader = req.header("x-voice-effect-settings");
    if (!settingsHeader || settingsHeader.length > 8192) {
      return res
        .status(400)
        .json({ error: "Thông số preset hiệu ứng không hợp lệ." });
    }
    let voiceEffectSettings: Record<string, number>;
    try {
      const parsed: unknown = JSON.parse(settingsHeader);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        return res
          .status(400)
          .json({ error: "Thông số preset hiệu ứng không hợp lệ." });
      }
      const entries = Object.entries(parsed);
      if (entries.length === 0 || entries.length > 64) {
        return res
          .status(400)
          .json({ error: "Thông số preset hiệu ứng không hợp lệ." });
      }
      voiceEffectSettings = {};
      for (const [key, value] of entries) {
        if (!key || typeof value !== "number" || !Number.isFinite(value)) {
          return res
            .status(400)
            .json({ error: "Thông số preset hiệu ứng không hợp lệ." });
        }
        voiceEffectSettings[key] = value;
      }
    } catch {
      return res
        .status(400)
        .json({ error: "Thông số preset hiệu ứng không hợp lệ." });
    }

    const paragraphDir = path.join(STORIES_DIR, story.id, "paragraphs");
    const audioPath = path.join(paragraphDir, `para_${index}.wav`);
    const sourcePath = path.join(paragraphDir, `para_${index}.source.wav`);
    const tempPath = path.join(
      paragraphDir,
      `.para_${index}_${randomUUID()}.wav`,
    );
    try {
      if (!fs.existsSync(audioPath)) {
        return res.status(404).json({ error: "Không tìm thấy audio gốc." });
      }
      if (!fs.existsSync(sourcePath)) fs.copyFileSync(audioPath, sourcePath);
      fs.writeFileSync(tempPath, req.body);
      const duration = getAudioDuration(tempPath);
      if (!Number.isFinite(duration) || duration <= 0) {
        throw new Error("Không xác định được thời lượng audio FX.");
      }
      fs.renameSync(tempPath, audioPath);

      const audioUrl = `/api/stories/${story.id}/paragraph-audio/${index}?t=${Date.now()}`;
      paragraph.audioUrl = audioUrl;
      paragraph.duration = Number(duration.toFixed(2));
      paragraph.voiceEffectPresetId = presetId;
      paragraph.voiceEffectSettings = voiceEffectSettings;
      paragraph.status = "completed";
      paragraph.error = undefined;
      story.timelineCues = story.timelineCues?.map((cue) =>
        cue.paragraphId === paragraph.id
          ? {
              ...cue,
              audioUrl,
              voiceEffectPresetId: presetId,
              voiceEffectSettings,
            }
          : cue,
      );
      story.masterAudio = undefined;
      clearTimelineMasterAudio(story);
      if (story.status === "completed") story.status = "idle";
      const storyDir = path.join(STORIES_DIR, story.id);
      for (const filename of [
        "master.wav",
        "master.mp3",
        "master_temp.wav",
        "master_temp.mp3",
      ]) {
        const masterPath = path.join(storyDir, filename);
        if (fs.existsSync(masterPath)) fs.rmSync(masterPath, { force: true });
      }
      story.updatedAt = new Date().toISOString();
      saveStoryToDisk(story);
      broadcastStoryEvent(story.id, "story_state", story);
      res.json({ success: true, story });
    } catch (error: unknown) {
      if (fs.existsSync(tempPath)) fs.rmSync(tempPath, { force: true });
      const message =
        error instanceof Error ? error.message : "Không thể lưu audio FX.";
      console.error(
        `[Story] Không thể lưu voice FX cho đoạn #${index}:`,
        error,
      );
      res.status(500).json({ error: message });
    }
  },
);

// Fast preview for a single paragraph
app.post(
  "/api/stories/:storyId/preview-paragraph",
  async (req: Request, res: Response) => {
    try {
      const { text, voiceId, speakerId, speed = 1.0 } = req.body;
      if (!text || !text.trim()) {
        return res.status(400).json({ error: "Văn bản không được để trống." });
      }
      const tts = await getOrLoadModel(voiceId || DEFAULT_MODEL);
      const cleaned = normalizeVietnameseText(text);
      const espeakVoice = tts.getConfig().espeakVoice || "vi";
      const synthesisText = applyVietnameseRPronunciation(
        cleaned,
        voiceId || DEFAULT_MODEL,
        espeakVoice,
      );
      const numSpeed = Math.max(0.5, Math.min(2.0, Number(speed) || 1.0));
      const lengthScale = 1.0 / numSpeed;

      const synthRes = await tts.synthesize(synthesisText, {
        outputFormat: "wav",
        lengthScale,
        speakerId,
      });

      res.setHeader("Content-Type", "audio/wav");
      res.setHeader("Cache-Control", "no-cache");
      res.send(synthRes.audio);
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  },
);

// Export or download SRT subtitles for story based on paragraph durations and gap
app.get(
  "/api/stories/:storyId/subtitles.srt",
  (req: Request, res: Response) => {
    const story = storyJobs.get(req.params.storyId);
    if (!story)
      return res.status(404).json({ error: "Không tìm thấy truyện." });

    const withCharacter = req.query.withCharacter === "1";
    const defaultGapSec = (story.gapMs ?? 300) / 1000;
    let currentTime = 0;

    const pad = (n: number, z = 2) => String(n).padStart(z, "0");
    const toSrtTime = (sec: number) => {
      if (isNaN(sec) || sec < 0) sec = 0;
      const h = Math.floor(sec / 3600);
      const m = Math.floor((sec % 3600) / 60);
      const s = Math.floor(sec % 60);
      const ms = Math.floor((sec % 1) * 1000);
      return `${pad(h)}:${pad(m)}:${pad(s)},${pad(ms, 3)}`;
    };

    const srtBlocks: string[] = [];

    story.paragraphs.forEach((p, idx) => {
      const hasCustomPause =
        p.pauseBefore !== undefined &&
        p.pauseBefore !== null &&
        (typeof p.pauseBefore === "number" ||
          (typeof p.pauseBefore === "string" &&
            (p.pauseBefore as string).trim() !== "")) &&
        !isNaN(Number(p.pauseBefore));

      const pauseSec =
        (idx === 0 ? 0 : defaultGapSec) +
        (hasCustomPause ? Number(p.pauseBefore) : 0);

      currentTime = Math.max(0, currentTime + pauseSec);

      const duration =
        p.duration || Math.max(1.0, Number((p.text.length * 0.08).toFixed(2)));
      const startTime = currentTime;
      const endTime = startTime + duration;
      currentTime = endTime;

      const startStr = toSrtTime(startTime);
      const endStr = toSrtTime(endTime);

      let text = p.text;
      if (withCharacter) {
        const char = story.characters.find((c) => c.id === p.characterId);
        if (char) {
          text = `[${char.name}]: ${p.text}`;
        }
      }

      srtBlocks.push(`${idx + 1}\n${startStr} --> ${endStr}\n${text}\n`);
    });

    const srtContent = srtBlocks.join("\n");
    const isDownload = req.query.download === "1";
    const filename = `story-${story.id}.srt`;

    res.setHeader("Content-Type", "text/plain; charset=utf-8");
    if (isDownload) {
      res.setHeader(
        "Content-Disposition",
        `attachment; filename="${filename}"`,
      );
    }
    res.send(srtContent);
  },
);

// -------------------------------------------------------------
// STORY EDITOR MEDIA EXPORT
// -------------------------------------------------------------
function sanitizeStoryEditorExportName(value: unknown) {
  const safeName = String(value ?? "")
    .normalize("NFKC")
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, "_")
    .replace(/[. ]+$/g, "")
    .trim()
    .slice(0, 120);
  return safeName || "story-export";
}

function getPublicStoryEditorExportJob(job: StoryEditorExportJob) {
  return {
    id: job.id,
    kind: job.kind,
    status: job.status,
    progress: job.progress,
    encodedSeconds: job.encodedSeconds,
    message: job.message,
    encoder: job.encoder,
    filename: job.filename,
    error: job.error,
    fileSizeBytes: job.fileSizeBytes,
    createdAt: job.createdAt,
  };
}

app.post(
  "/api/stories/:storyId/editor-export/audio",
  async (req: Request, res: Response) => {
    const story = storyJobs.get(req.params.storyId);
    if (!story) {
      return res.status(404).json({ error: "Không tìm thấy dự án." });
    }
    const format = req.body?.format;
    if (format !== "mp3" && format !== "wav") {
      return res.status(400).json({ error: "Định dạng audio không hợp lệ." });
    }
    const sourcePath = getTimelineMasterAudioPath(story.id);
    if (!story.timelineMasterAudio || !fs.existsSync(sourcePath)) {
      return res.status(409).json({
        error: "Hãy tạo Master Audio cho timeline trước khi xuất.",
      });
    }
    if (format === "wav" && !(await checkFfmpegAvailable())) {
      return res.status(500).json({ error: "Máy chủ chưa cài đặt FFmpeg." });
    }

    const filename = `${sanitizeStoryEditorExportName(req.body?.filename)}.${format}`;
    const exportDirectory = path.join(STORIES_DIR, story.id, "editor_exports");
    fs.mkdirSync(exportDirectory, { recursive: true });
    const jobId = randomUUID();
    const outputPath = path.join(exportDirectory, `${jobId}.${format}`);
    const job = startStoryEditorAudioExport({
      jobId,
      storyId: story.id,
      sourcePath,
      outputPath,
      filename,
      duration: story.timelineMasterAudio.duration,
      format: format as StoryEditorAudioFormat,
      ffmpegPath: resolveFfmpegPath(),
    });

    return res.status(202).json({
      success: true,
      job: getPublicStoryEditorExportJob(job),
    });
  },
);

app.post(
  "/api/stories/:storyId/editor-export/video-frames",
  async (req: Request, res: Response) => {
    const story = storyJobs.get(req.params.storyId);
    if (!story) {
      return res.status(404).json({ error: "Không tìm thấy dự án." });
    }
    const masterAudioPath = getTimelineMasterAudioPath(story.id);
    if (!story.timelineMasterAudio || !fs.existsSync(masterAudioPath)) {
      return res.status(409).json({
        error: "Hãy tạo Master Audio cho timeline trước khi xuất.",
      });
    }
    const resolution = String(req.body?.resolution ?? "");
    const ratio = String(req.body?.ratio ?? "");
    const dimensions: Record<string, [number, number]> = {
      "720p": [1280, 720],
      "1080p": [1920, 1080],
      "2k": [2560, 1440],
      "4k": [3840, 2160],
    };
    const baseDimensions = dimensions[resolution];
    if (!baseDimensions || (ratio !== "16:9" && ratio !== "9:16")) {
      return res.status(400).json({ error: "Chất lượng video không hợp lệ." });
    }
    const duration = story.timelineMasterAudio.duration;
    if (!Number.isFinite(duration) || duration <= 0 || duration > 86400) {
      return res.status(400).json({ error: "Thời lượng video không hợp lệ." });
    }
    const frameFormat = req.body?.frameFormat;
    if (frameFormat !== "ivf" && frameFormat !== "mjpeg") {
      return res.status(400).json({ error: "Định dạng khung hình không hợp lệ." });
    }
    if (!(await checkFfmpegAvailable())) {
      return res.status(500).json({ error: "Máy chủ chưa cài đặt FFmpeg." });
    }
    let useGpu: boolean;
    try {
      useGpu = shouldUseGpu();
    } catch (error) {
      return res.status(500).json({
        error:
          error instanceof Error
            ? error.message
            : "Không đọc được cấu hình GPU.",
      });
    }

    const [baseWidth, baseHeight] = baseDimensions;
    const [width, height] =
      ratio === "16:9"
        ? [baseWidth, baseHeight]
        : [baseHeight, baseWidth];
    const jobId = randomUUID();
    const filename = `${sanitizeStoryEditorExportName(req.body?.filename)}.mp4`;
    const exportDirectory = path.join(STORIES_DIR, story.id, "editor_exports");
    fs.mkdirSync(exportDirectory, { recursive: true });
    const outputPath = path.join(exportDirectory, `${jobId}.mp4`);
    const framePath = path.join(
      exportDirectory,
      `${jobId}.${frameFormat === "ivf" ? "ivf" : "mjpg"}`,
    );
    try {
      const job = await createStoryEditorFrameUpload({
        jobId,
        storyId: story.id,
        sourcePath: framePath,
        audioPath: masterAudioPath,
        frameFormat,
        outputPath,
        filename,
        duration,
        width,
        height,
        frameRate: 30,
        frameCount: Math.ceil(duration * 30),
        useGpu,
        ffmpegPath: resolveFfmpegPath(),
      });
      return res.status(201).json({
        success: true,
        job: getPublicStoryEditorExportJob(job),
      });
    } catch (error) {
      return res.status(500).json({
        error:
          error instanceof Error
            ? error.message
            : "Không thể khởi tạo tác vụ xuất video.",
      });
    }
  },
);

app.post(
  "/api/stories/:storyId/editor-export/video-frames/:jobId/chunk",
  express.raw({ type: "application/octet-stream", limit: "128mb" }),
  async (req: Request, res: Response) => {
    const job = storyEditorExportJobs.get(req.params.jobId);
    if (!job || job.storyId !== req.params.storyId || job.status !== "processing") {
      return res.status(404).json({ error: "Không tìm thấy phiên tải khung hình." });
    }
    if (!Buffer.isBuffer(req.body)) {
      return res.status(400).json({ error: "Dữ liệu khung hình không hợp lệ." });
    }
    try {
      await appendStoryEditorFrameChunk(job.id, req.body);
      return res.status(204).end();
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Không thể ghi khung hình.";
      return res.status(message.includes("8 GB") ? 413 : 400).json({
        error: message,
      });
    }
  },
);

app.post(
  "/api/stories/:storyId/editor-export/video-frames/:jobId/finish",
  async (req: Request, res: Response) => {
    const job = storyEditorExportJobs.get(req.params.jobId);
    if (!job || job.storyId !== req.params.storyId || job.status !== "processing") {
      return res.status(404).json({ error: "Không tìm thấy tác vụ xuất video." });
    }
    try {
      const finishedJob = await finishStoryEditorFrameUpload(job.id);
      return res.status(202).json({
        success: true,
        job: getPublicStoryEditorExportJob(finishedJob),
      });
    } catch (error) {
      return res.status(400).json({
        error:
          error instanceof Error
            ? error.message
            : "Không thể hoàn tất dữ liệu khung hình.",
      });
    }
  },
);

app.post(
  "/api/stories/:storyId/editor-export/cancel/:jobId",
  async (req: Request, res: Response) => {
    const job = storyEditorExportJobs.get(req.params.jobId);
    if (!job || job.storyId !== req.params.storyId) {
      return res.status(404).json({ error: "Không tìm thấy tác vụ xuất." });
    }
    try {
      await cancelStoryEditorExport(job.id);
      return res.status(204).end();
    } catch (error) {
      return res.status(500).json({
        error:
          error instanceof Error
            ? error.message
            : "Không thể dừng tác vụ xuất.",
      });
    }
  },
);

app.delete(
  "/api/stories/:storyId/editor-exports",
  async (req: Request, res: Response) => {
    const story = storyJobs.get(req.params.storyId);
    if (!story) {
      return res.status(404).json({ error: "Không tìm thấy dự án." });
    }
    if (activeTimelineMasterAudioRenders.has(story.id)) {
      return res.status(409).json({
        error: "Hãy đợi Master Audio tạo xong trước khi dọn tệp export.",
      });
    }

    try {
      const exportDirectory = path.join(
        STORIES_DIR,
        story.id,
        "editor_exports",
      );
      const cleared = await clearStoryEditorExports(
        story.id,
        exportDirectory,
      );
      if (!cleared) {
        return res.status(409).json({
          error: "Hãy đợi tác vụ xuất hiện tại hoàn tất trước khi dọn tệp.",
        });
      }

      clearTimelineMasterAudio(story);
      story.updatedAt = new Date().toISOString();
      if (!saveStoryToDisk(story)) {
        return res.status(500).json({
          error: "Đã dọn tệp nhưng không thể lưu trạng thái dự án.",
        });
      }
      broadcastStoryEvent(story.id, "story_state", story);
      return res.json({ success: true });
    } catch (error) {
      return res.status(500).json({
        error:
          error instanceof Error
            ? error.message
            : "Không thể dọn các tệp export.",
      });
    }
  },
);

app.post(
  "/api/stories/:storyId/editor-export/video",
  (req: Request, res: Response, next) => {
    storyEditorExportUpload.single("video")(req, res, (error) => {
      if (!error) {
        next();
        return;
      }
      const isFileTooLarge =
        error instanceof multer.MulterError && error.code === "LIMIT_FILE_SIZE";
      return res.status(isFileTooLarge ? 413 : 400).json({
        error: isFileTooLarge
          ? "Tệp video vượt quá giới hạn 8 GB."
          : error.message || "Không thể nhận tệp video.",
      });
    });
  },
  async (req: Request, res: Response) => {
    const story = storyJobs.get(req.params.storyId);
    const uploadedFile = req.file;
    if (!story) {
      if (uploadedFile) void fs.promises.rm(uploadedFile.path, { force: true });
      return res.status(404).json({ error: "Không tìm thấy dự án." });
    }
    if (!uploadedFile || uploadedFile.size === 0) {
      if (uploadedFile) void fs.promises.rm(uploadedFile.path, { force: true });
      return res.status(400).json({ error: "Tệp video trống hoặc không hợp lệ." });
    }
    const header = Buffer.alloc(4);
    let fileDescriptor: number | null = null;
    let isWebm = false;
    try {
      fileDescriptor = fs.openSync(uploadedFile.path, "r");
      isWebm =
        fs.readSync(fileDescriptor, header, 0, header.length, 0) ===
          header.length &&
        header.equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3]));
    } catch (error) {
      void fs.promises.rm(uploadedFile.path, { force: true });
      return res.status(500).json({
        error:
          error instanceof Error
            ? `Không thể kiểm tra video tải lên: ${error.message}`
            : "Không thể kiểm tra video tải lên.",
      });
    } finally {
      if (fileDescriptor !== null) fs.closeSync(fileDescriptor);
    }
    if (!isWebm) {
      void fs.promises.rm(uploadedFile.path, { force: true });
      return res.status(415).json({
        error: "Dữ liệu video tải lên không phải định dạng WebM hợp lệ.",
      });
    }

    const resolution = String(req.body?.resolution ?? "");
    const ratio = String(req.body?.ratio ?? "");
    const dimensions: Record<string, [number, number]> = {
      "720p": [1280, 720],
      "1080p": [1920, 1080],
      "2k": [2560, 1440],
      "4k": [3840, 2160],
    };
    const baseDimensions = dimensions[resolution];
    if (!baseDimensions || (ratio !== "16:9" && ratio !== "9:16")) {
      void fs.promises.rm(uploadedFile.path, { force: true });
      return res.status(400).json({ error: "Chất lượng video không hợp lệ." });
    }

    const duration = Number(req.body?.duration);
    if (!Number.isFinite(duration) || duration <= 0 || duration > 86400) {
      void fs.promises.rm(uploadedFile.path, { force: true });
      return res.status(400).json({ error: "Thời lượng video không hợp lệ." });
    }
    if (!(await checkFfmpegAvailable())) {
      void fs.promises.rm(uploadedFile.path, { force: true });
      return res.status(500).json({ error: "Máy chủ chưa cài đặt FFmpeg." });
    }
    let useGpu: boolean;
    try {
      useGpu = shouldUseGpu();
    } catch (error) {
      void fs.promises.rm(uploadedFile.path, { force: true });
      return res.status(500).json({
        error:
          error instanceof Error
            ? error.message
            : "Không đọc được cấu hình GPU.",
      });
    }

    const [width, height] =
      ratio === "16:9"
        ? baseDimensions
        : [baseDimensions[1], baseDimensions[0]];
    const filename = `${sanitizeStoryEditorExportName(req.body?.filename)}.mp4`;
    const exportDirectory = path.join(STORIES_DIR, story.id, "editor_exports");
    fs.mkdirSync(exportDirectory, { recursive: true });
    const jobId = randomUUID();
    const outputPath = path.join(exportDirectory, `${jobId}.mp4`);
    const job = startStoryEditorVideoExport({
      jobId,
      storyId: story.id,
      sourcePath: uploadedFile.path,
      outputPath,
      filename,
      duration,
      width,
      height,
      useGpu,
      ffmpegPath: resolveFfmpegPath(),
    });

    return res.status(202).json({
      success: true,
      job: getPublicStoryEditorExportJob(job),
    });
  },
);

app.get(
  "/api/stories/:storyId/editor-export/progress/:jobId",
  (req: Request, res: Response) => {
    const job = storyEditorExportJobs.get(req.params.jobId);
    if (!job || job.storyId !== req.params.storyId) {
      return res.status(404).json({ error: "Không tìm thấy tiến trình xuất." });
    }
    return res.json({
      success: true,
      job: getPublicStoryEditorExportJob(job),
    });
  },
);

app.get(
  "/api/stories/:storyId/editor-export/download/:jobId",
  (req: Request, res: Response) => {
    const job = storyEditorExportJobs.get(req.params.jobId);
    if (
      !job ||
      job.storyId !== req.params.storyId ||
      job.status !== "completed" ||
      !fs.existsSync(job.outputPath)
    ) {
      return res.status(404).send("Tệp xuất chưa sẵn sàng hoặc không tồn tại.");
    }
    return res.download(job.outputPath, job.filename);
  },
);

// -------------------------------------------------------------
// STORY VIDEO EXPORT (MP4 9:16 VERTICAL MOBILE PLAYER)
// -------------------------------------------------------------
app.post(
  "/api/stories/:storyId/export-video",
  async (req: Request, res: Response) => {
    const story = storyJobs.get(req.params.storyId);
    if (!story)
      return res.status(404).json({ error: "Không tìm thấy truyện." });

    if (!checkFfmpegAvailable()) {
      return res.status(500).json({
        error: "Máy chủ chưa cài đặt FFmpeg. Không thể xuất video MP4.",
      });
    }

    try {
      // Ensure master audio exists
      const storyDir = path.join(STORIES_DIR, story.id);
      const masterMp3 = path.join(storyDir, "master.mp3");
      const masterWav = path.join(storyDir, "master.wav");
      if (!fs.existsSync(masterMp3) && !fs.existsSync(masterWav)) {
        await mergeStoryParagraphsToMaster(story);
      }

      const { resolution = "1080p", customBgImage } = req.body || {};
      const validRes = ["720p", "1080p", "2k", "4k"].includes(resolution)
        ? (resolution as "720p" | "1080p" | "2k" | "4k")
        : "1080p";

      const jobId = `export_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
      const job = startStoryVideoExport({
        jobId,
        story,
        resolution: validRes,
        customBgImage,
        ffmpegPath: resolveFfmpegPath(),
        storiesDir: STORIES_DIR,
      });

      res.json({
        success: true,
        jobId: job.id,
        resolution: validRes,
        message: `Đã bắt đầu tiến trình xuất video ${validRes.toUpperCase()} (9:16).`,
      });
    } catch (err: any) {
      console.error("[StoryVideoExport] Lỗi khởi tạo:", err);
      res
        .status(500)
        .json({ error: err.message || "Lỗi khi bắt đầu xuất video." });
    }
  },
);

// Check video export progress
app.get(
  "/api/stories/:storyId/export-video/progress/:jobId",
  (req: Request, res: Response) => {
    const job = videoExportJobs.get(req.params.jobId);
    if (!job) {
      return res
        .status(404)
        .json({ error: "Không tìm thấy tiến trình xuất video." });
    }
    res.json({ success: true, job });
  },
);

// Download exported video MP4
app.get(
  "/api/stories/:storyId/export-video/download/:jobId",
  (req: Request, res: Response) => {
    const job = videoExportJobs.get(req.params.jobId);
    if (!job || !job.outputPath || !fs.existsSync(job.outputPath)) {
      return res
        .status(404)
        .send("Tệp video không tồn tại hoặc chưa kết xuất xong.");
    }

    const defaultFilename = `story-${req.params.storyId}-${job.resolution}.mp4`;
    const filename = (req.query.filename as string) || defaultFilename;
    res.download(job.outputPath, filename);
  },
);

// Download Google Colab 1-Click Voice Cloning Notebook (.ipynb)
app.get("/api/colab/notebook", (_req: Request, res: Response) => {
  const notebookPath = path.resolve(__dirname, "Piper_Voice_Clone_Colab.ipynb");
  if (!fs.existsSync(notebookPath)) {
    return res.status(404).send("File Notebook không tồn tại trên máy chủ.");
  }
  res.setHeader("Content-Type", "application/x-ipynb+json");
  res.setHeader(
    "Content-Disposition",
    `attachment; filename="Piper_Voice_Clone_Colab.ipynb"`,
  );
  fs.createReadStream(notebookPath).pipe(res);
});

// List installed custom voices
app.get("/api/models/custom", (_req: Request, res: Response) => {
  try {
    const list = scanCustomModelsOnDisk();
    res.json({ success: true, customVoices: list });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Upload and register custom Piper model (.onnx and .onnx.json)
app.post("/api/models/upload", async (req: Request, res: Response) => {
  try {
    const {
      voiceId,
      name,
      gender = "female",
      description = "",
      onnxBase64,
      jsonContent,
    } = req.body || {};

    if (!voiceId || !onnxBase64 || !jsonContent) {
      return res.status(400).json({
        error:
          "Thiếu dữ liệu: Vui lòng cung cấp voiceId, file .onnx (base64) và file .onnx.json.",
      });
    }

    const onnxBuffer = Buffer.from(onnxBase64, "base64");
    if (onnxBuffer.length < 100) {
      return res
        .status(400)
        .json({ error: "File .onnx không hợp lệ hoặc quá nhỏ." });
    }

    let jsonStr = "";
    if (typeof jsonContent === "string") {
      jsonStr = jsonContent;
    } else {
      jsonStr = JSON.stringify(jsonContent, null, 2);
    }

    // Verify valid JSON
    try {
      JSON.parse(jsonStr);
    } catch {
      return res
        .status(400)
        .json({ error: "Nội dung file .onnx.json không đúng định dạng JSON." });
    }

    const registered = registerCustomVoice({
      voiceId,
      name: name || voiceId,
      gender: gender === "male" ? "male" : "female",
      description,
      onnxBuffer,
      jsonContent: jsonStr,
    });

    console.log(
      `[CustomVoiceManager] Đã nạp thành công giọng mới: ${registered.name} (${registered.modelId})`,
    );

    res.json({
      success: true,
      voice: registered,
      message: `Đã nạp thành công giọng "${registered.name}" vào hệ thống!`,
    });
  } catch (err: any) {
    console.error("[CustomVoiceManager] Lỗi nạp giọng:", err);
    res.status(500).json({ error: err.message || "Lỗi khi nạp file mô hình." });
  }
});

// Delete custom voice
app.delete("/api/models/custom/:id", (req: Request, res: Response) => {
  try {
    const success = deleteCustomVoice(req.params.id);
    if (!success) {
      return res
        .status(404)
        .json({ error: "Không tìm thấy giọng tùy chỉnh cần xóa." });
    }
    // Also clear from modelCache
    modelCache.delete(`local:${req.params.id}`);
    modelCache.delete(req.params.id);
    modelCacheSources.delete(`local:${req.params.id}`);
    loadingPromises.delete(`local:${req.params.id}`);
    loadingPromises.delete(req.params.id);
    loadingModelSources.delete(`local:${req.params.id}`);

    res.json({ success: true, message: "Đã xóa giọng tùy chỉnh thành công." });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// ==========================================
// SYSTEM OFFLINE TOOLS & MODELS INITIALIZATION
// ==========================================

// Get system tools status (Whisper.cpp compilation & GGML models downloaded)
app.get("/api/system/tools-status", (_req: Request, res: Response) => {
  try {
    const status = getSystemToolsStatus();
    res.json({ success: true, ...status });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Start Whisper.cpp compilation/initialization
app.post("/api/system/init-whisper", async (req: Request, res: Response) => {
  try {
    const forceRebuild =
      req.body?.forceRebuild === true || req.body?.forceRecompile === true;
    await startCompileWhisperCpp(forceRebuild);
    res.json({ success: true, message: "Đã bắt đầu khởi tạo Whisper.cpp." });
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

app.post(
  "/api/system/install-whisper-gpu-prerequisites",
  isLocalSubtitleTranslationRequest,
  (req: Request, res: Response) => {
    if (process.platform !== "win32") {
      return res.status(400).json({
        success: false,
        error: "Trình cài đặt GPU này chỉ hỗ trợ Windows.",
      });
    }
    const installerPath = path.resolve(__dirname, "Install-Whisper-GPU.bat");
    if (!fs.existsSync(installerPath)) {
      return res.status(404).json({
        success: false,
        error: `Không tìm thấy trình cài đặt: ${installerPath}`,
      });
    }
    const escapedInstallerPath = installerPath.replace(/'/g, "''");
    const installer = spawn(
      "powershell.exe",
      [
        "-NoProfile",
        "-NonInteractive",
        "-Command",
        `Start-Process -FilePath '${escapedInstallerPath}' -Verb RunAs`,
      ],
      { detached: true, stdio: "ignore", windowsHide: true },
    );
    installer.once("error", (error) => {
      if (!res.headersSent) {
        res.status(500).json({
          success: false,
          error: `Không thể mở trình cài đặt nâng quyền: ${error.message}`,
        });
      }
    });
    installer.once("spawn", () => {
      installer.unref();
      if (!res.headersSent) {
        res.status(202).json({
          success: true,
          message:
            "Đã mở trình cài đặt. Xác nhận hộp thoại UAC để bắt đầu cài các thành phần GPU.",
        });
      }
    });
  },
);

// Reset system active job
app.post("/api/system/reset-job", (_req: Request, res: Response) => {
  try {
    resetCurrentJob();
    res.json({ success: true, message: "Đã làm mới trạng thái tiến trình." });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Start downloading a specific Whisper GGML model
app.post(
  "/api/system/download-whisper-model",
  async (req: Request, res: Response) => {
    try {
      const { modelId } = req.body || {};
      if (!modelId) {
        return res.status(400).json({ error: "Thiếu modelId cần tải." });
      }
      await startDownloadWhisperModel(modelId);
      res.json({ success: true, message: `Bắt đầu tải mô hình ${modelId}.` });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  },
);

// Delete Whisper GGML model from disk
app.delete(
  "/api/system/whisper-model/:modelId",
  (req: Request, res: Response) => {
    try {
      const ok = deleteWhisperModel(req.params.modelId);
      if (!ok) {
        return res
          .status(404)
          .json({ error: "Không tìm thấy file mô hình để xóa." });
      }
      res.json({
        success: true,
        message: "Đã xóa mô hình khỏi hệ thống thành công.",
      });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  },
);

// ==========================================
// OFFLINE DATASET PREPARATION (WHISPER.CPP)
// ==========================================

interface DatasetUploadSession {
  tempDir: string;
  files: Array<{ path: string; originalFilename: string }>;
  createdAt: number;
}
const datasetUploadSessions = new Map<string, DatasetUploadSession>();
const datasetMergeSessions = new Map<string, DatasetUploadSession>();

function startDatasetPreparation(
  audioSource: Buffer | string | (Buffer | string)[],
  originalFilename: string | string[],
  voiceName: string,
  whisperModel: string,
  minDuration: number,
  maxDuration: number,
  uploadTempDir?: string,
  targetDatasetId?: string,
  concurrency: number = 2,
): DatasetPreparationJob {
  const now = Date.now();
  for (const [id, job] of datasetPreparationJobs) {
    if (job.status !== "processing" && now - job.updatedAt > 30 * 60 * 1000) {
      datasetPreparationJobs.delete(id);
    }
  }

  const job: DatasetPreparationJob = {
    id: `dataset-${now}-${Math.random().toString(36).slice(2, 8)}`,
    status: "processing",
    progressPercent: 0,
    message: "Đang xếp hàng xử lý âm thanh...",
    updatedAt: now,
  };
  datasetPreparationJobs.set(job.id, job);

  void prepareOfflineDataset(
    audioSource,
    originalFilename,
    voiceName,
    whisperModel,
    minDuration,
    maxDuration,
    (progress: DatasetPreparationProgress) => {
      job.progressPercent = progress.progressPercent;
      job.message = progress.message;
      if (typeof progress.totalChunks === "number")
        job.totalChunks = progress.totalChunks;
      if (typeof progress.completedChunks === "number")
        job.completedChunks = progress.completedChunks;
      if (typeof progress.concurrency === "number")
        job.concurrency = progress.concurrency;
      if (progress.chunks) job.chunks = progress.chunks;
      job.updatedAt = Date.now();
    },
    resolveFfmpegPath(),
    targetDatasetId,
    concurrency,
  )
    .then((datasetInfo) => {
      job.status = "completed";
      job.progressPercent = 100;
      job.message = `Hoàn tất: đã tạo ${datasetInfo.totalClips} câu thoại.`;
      job.dataset = datasetInfo;
      if (job.chunks) {
        job.chunks = job.chunks.map((c) => ({
          ...c,
          status: "completed",
          progressPercent: 100,
        }));
        job.completedChunks = job.chunks.length;
      }
      job.updatedAt = Date.now();
      console.log(
        `[OfflineDataset] Đã tạo thành công ${datasetInfo.totalClips} câu (${datasetInfo.totalDurationSec}s) cho "${datasetInfo.voiceName}"!`,
      );
    })
    .catch((err: unknown) => {
      const message =
        err instanceof Error
          ? err.message
          : "Lỗi không xác định khi xử lý âm thanh.";
      job.status = "failed";
      job.message = message;
      job.error = message;
      job.updatedAt = Date.now();
      console.error("[OfflineDataset] Lỗi tạo dataset:", err);
    })
    .finally(() => {
      if (uploadTempDir) {
        fs.rm(uploadTempDir, { recursive: true, force: true }, (err) => {
          if (err)
            console.error(
              "[OfflineDataset] Không thể xóa file upload tạm:",
              err,
            );
        });
      }
    });

  return job;
}

app.post("/api/dataset/prepare-joined-audio", (req: Request, res: Response) => {
  const joinAudioJobId = req.body?.joinAudioJobId;
  const audioPath =
    typeof joinAudioJobId === "string"
      ? joinAudioManager.getOutputPath(joinAudioJobId)
      : undefined;
  if (!audioPath) {
    return res.status(404).json({
      success: false,
      error: "Không tìm thấy tệp ghép đã xác minh để đưa sang Whisper.",
    });
  }

  const minDuration = Number(req.body?.minDuration ?? 3);
  const maxDuration = Number(req.body?.maxDuration ?? 12);
  const concurrency = Number(req.body?.concurrency ?? 2);
  if (
    !Number.isFinite(minDuration) ||
    !Number.isFinite(maxDuration) ||
    !Number.isFinite(concurrency)
  ) {
    return res
      .status(400)
      .json({ success: false, error: "Cài đặt xử lý Whisper không hợp lệ." });
  }

  try {
    const job = startDatasetPreparation(
      audioPath,
      "joined-audio.wav",
      String(req.body?.voiceName || "giong_moi"),
      String(req.body?.whisperModel || "small"),
      minDuration,
      maxDuration,
      undefined,
      typeof req.body?.extendDatasetId === "string"
        ? req.body.extendDatasetId
        : undefined,
      Math.max(1, Math.min(8, Math.floor(concurrency))),
    );
    return res.status(202).json({ success: true, jobId: job.id });
  } catch (error) {
    return res.status(500).json({
      success: false,
      error: error instanceof Error ? error.message : String(error),
    });
  }
});

// Get available Whisper models
app.get("/api/dataset/models", (_req: Request, res: Response) => {
  try {
    const models = getAvailableWhisperModels();
    res.json({ success: true, models });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// List all prepared datasets
app.get("/api/dataset/list", (_req: Request, res: Response) => {
  try {
    const datasets = listDatasets();
    res.json({ success: true, datasets });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

const DATASET_TEXT_STORAGE_DIR = path.resolve(
  __dirname,
  "dataset_text_storage",
);
const DATASET_TEXTS_FILE = path.join(DATASET_TEXT_STORAGE_DIR, "texts.json");

interface SavedDatasetText {
  id: string;
  name: string;
  segments: string[];
  createdAt: string;
}

function readSavedDatasetTexts(): SavedDatasetText[] {
  if (!fs.existsSync(DATASET_TEXTS_FILE)) return [];
  const parsed = JSON.parse(
    fs.readFileSync(DATASET_TEXTS_FILE, "utf8"),
  ) as unknown;
  if (
    !Array.isArray(parsed) ||
    !parsed.every(
      (item) =>
        item &&
        typeof item.id === "string" &&
        typeof item.name === "string" &&
        typeof item.createdAt === "string" &&
        Array.isArray(item.segments) &&
        item.segments.every((segment: unknown) => typeof segment === "string"),
    )
  ) {
    throw new Error("Danh sách dataset text đã lưu không hợp lệ.");
  }
  return parsed as SavedDatasetText[];
}

function writeSavedDatasetTexts(items: SavedDatasetText[]) {
  fs.mkdirSync(DATASET_TEXT_STORAGE_DIR, { recursive: true });
  const tempFile = `${DATASET_TEXTS_FILE}.${randomUUID()}.tmp`;
  fs.writeFileSync(tempFile, JSON.stringify(items, null, 2), "utf8");
  fs.renameSync(tempFile, DATASET_TEXTS_FILE);
}

app.get("/api/dataset-texts", (_req: Request, res: Response) => {
  try {
    res.json({ success: true, texts: readSavedDatasetTexts() });
  } catch (error) {
    console.error("[DatasetText] Failed to read saved text:", error);
    res.status(500).json({ error: "Không thể tải danh sách dataset text." });
  }
});

app.post("/api/dataset-texts", (req: Request, res: Response) => {
  const { name, segments } = req.body ?? {};
  if (
    typeof name !== "string" ||
    !name.trim() ||
    name.trim().length > 100 ||
    !Array.isArray(segments) ||
    segments.length === 0 ||
    segments.length > 5000 ||
    segments.some(
      (segment) =>
        typeof segment !== "string" || !segment.trim() || segment.length > 5000,
    )
  ) {
    return res.status(400).json({
      error: "Tên hoặc danh sách đoạn text không hợp lệ.",
    });
  }
  if (
    segments.reduce((total, segment) => total + segment.length, 0) > 5_000_000
  ) {
    return res
      .status(413)
      .json({ error: "Dataset text vượt quá giới hạn lưu trữ." });
  }

  try {
    const saved: SavedDatasetText = {
      id: randomUUID(),
      name: name.trim(),
      segments,
      createdAt: new Date().toISOString(),
    };
    const items = readSavedDatasetTexts();
    items.unshift(saved);
    writeSavedDatasetTexts(items);
    res.status(201).json({ success: true, text: saved });
  } catch (error) {
    console.error("[DatasetText] Failed to save text:", error);
    res.status(500).json({ error: "Không thể lưu dataset text." });
  }
});

// Stream an audio upload to disk so large files don't need to fit in a JSON request.
app.post("/api/dataset/prepare-upload", async (req: Request, res: Response) => {
  const contentLength = Number(req.headers["content-length"]);
  if (
    Number.isFinite(contentLength) &&
    contentLength > MAX_DATASET_UPLOAD_BYTES
  ) {
    return res
      .status(413)
      .json({ error: "File âm thanh vượt quá giới hạn tải lên 4 GB." });
  }

  const uploadTempDir = fs.mkdtempSync(
    path.join(os.tmpdir(), "tts-dataset-upload-"),
  );
  const uploadPath = path.join(uploadTempDir, "source-audio");
  let bytesReceived = 0;
  const sizeLimiter = new Transform({
    transform(chunk: Buffer, _encoding, callback) {
      bytesReceived += chunk.length;
      if (bytesReceived > MAX_DATASET_UPLOAD_BYTES) {
        callback(new Error("UPLOAD_TOO_LARGE"));
        return;
      }
      callback(null, chunk);
    },
  });

  try {
    await pipeline(
      req,
      sizeLimiter,
      fs.createWriteStream(uploadPath, { flags: "wx" }),
    );
    if (bytesReceived < 1000) {
      fs.rmSync(uploadTempDir, { recursive: true, force: true });
      return res
        .status(400)
        .json({ error: "File âm thanh không hợp lệ hoặc quá nhỏ." });
    }

    const queryString = (key: string, fallback: string) =>
      typeof req.query[key] === "string"
        ? (req.query[key] as string)
        : fallback;
    const originalFilename = path.basename(
      queryString("originalFilename", "audio.wav"),
    );
    const targetDatasetId =
      queryString("extendDatasetId", "") || queryString("targetDatasetId", "");
    const concurrency = Math.max(
      1,
      Math.min(8, Number(queryString("concurrency", "2")) || 2),
    );
    const job = startDatasetPreparation(
      uploadPath,
      originalFilename,
      queryString("voiceName", "giong_moi"),
      queryString("whisperModel", "small"),
      Number(queryString("minDuration", "3")) || 3,
      Number(queryString("maxDuration", "12")) || 12,
      uploadTempDir,
      targetDatasetId || undefined,
      concurrency,
    );

    res.status(202).json({ success: true, jobId: job.id });
  } catch (err) {
    fs.rm(uploadTempDir, { recursive: true, force: true }, (cleanupError) => {
      if (cleanupError)
        console.error(
          "[OfflineDataset] Không thể xóa upload tạm:",
          cleanupError,
        );
    });
    const errorMessage =
      err instanceof Error ? err.message : "Lỗi tải file âm thanh.";
    if (res.destroyed || res.headersSent) return;
    if (errorMessage === "UPLOAD_TOO_LARGE") {
      return res
        .status(413)
        .json({ error: "File âm thanh vượt quá giới hạn tải lên 4 GB." });
    }
    console.error("[OfflineDataset] Lỗi nhận file âm thanh:", err);
    return res
      .status(500)
      .json({ error: "Không thể nhận file âm thanh trên máy chủ." });
  }
});

// Create multi-file batch upload session
app.post("/api/dataset/prepare-session", (_req: Request, res: Response) => {
  try {
    const sessionId = `batch_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const tempDir = fs.mkdtempSync(
      path.join(os.tmpdir(), `tts-batch-${sessionId}-`),
    );
    datasetUploadSessions.set(sessionId, {
      tempDir,
      files: [],
      createdAt: Date.now(),
    });
    res.json({ success: true, sessionId });
  } catch (err: any) {
    res
      .status(500)
      .json({ error: err.message || "Không thể tạo phiên tải tệp." });
  }
});

// Upload a single file into an active batch session
app.post(
  "/api/dataset/prepare-session/:sessionId/upload",
  async (req: Request, res: Response) => {
    const session = datasetUploadSessions.get(req.params.sessionId);
    if (!session) {
      return res
        .status(404)
        .json({ error: "Phiên tải lên không tồn tại hoặc đã hết hạn." });
    }

    const rawFilename =
      typeof req.query.filename === "string"
        ? req.query.filename
        : `audio_${session.files.length + 1}.wav`;
    const originalFilename = path.basename(rawFilename);
    const safeFilename = `file_${session.files.length}_${originalFilename.replace(/[^a-zA-Z0-9_.-]/g, "_")}`;
    const destPath = path.join(session.tempDir, safeFilename);

    let bytesReceived = 0;
    const sizeLimiter = new Transform({
      transform(chunk: Buffer, _encoding, callback) {
        bytesReceived += chunk.length;
        if (bytesReceived > MAX_DATASET_UPLOAD_BYTES) {
          callback(new Error("UPLOAD_TOO_LARGE"));
          return;
        }
        callback(null, chunk);
      },
    });

    try {
      await pipeline(
        req,
        sizeLimiter,
        fs.createWriteStream(destPath, { flags: "wx" }),
      );
      if (bytesReceived < 500) {
        fs.rmSync(destPath, { force: true });
        return res
          .status(400)
          .json({ error: "Tệp âm thanh quá nhỏ hoặc rỗng." });
      }
      session.files.push({ path: destPath, originalFilename });
      res.json({ success: true, fileCount: session.files.length });
    } catch (err: any) {
      fs.rmSync(destPath, { force: true });
      res
        .status(500)
        .json({ error: err.message || "Lỗi lưu tệp âm thanh vào phiên." });
    }
  },
);

// Start processing the batch session
app.post(
  "/api/dataset/prepare-session/:sessionId/start",
  (req: Request, res: Response) => {
    const session = datasetUploadSessions.get(req.params.sessionId);
    if (!session) {
      return res
        .status(404)
        .json({ error: "Phiên tải lên không tồn tại hoặc đã hết hạn." });
    }
    if (session.files.length === 0) {
      return res
        .status(400)
        .json({ error: "Phiên tải lên không có tệp âm thanh nào." });
    }

    datasetUploadSessions.delete(req.params.sessionId);

    const {
      voiceName = "giong_moi",
      whisperModel = "small",
      minDuration = 3.0,
      maxDuration = 12.0,
      concurrency = 2,
      extendDatasetId,
      targetDatasetId,
    } = req.body || {};

    const audioPaths = session.files.map((f) => f.path);
    const originalFilenames = session.files.map((f) => f.originalFilename);

    const job = startDatasetPreparation(
      audioPaths,
      originalFilenames,
      String(voiceName),
      String(whisperModel),
      Number(minDuration) || 3.0,
      Number(maxDuration) || 12.0,
      session.tempDir,
      extendDatasetId || targetDatasetId || undefined,
      Math.max(1, Math.min(8, Number(concurrency) || 2)),
    );

    res.status(202).json({ success: true, jobId: job.id });
  },
);

// Prepare offline dataset from uploaded audio (base64 fallback)
app.post("/api/dataset/prepare", async (req: Request, res: Response) => {
  try {
    const {
      audioBase64,
      originalFilename = "audio.wav",
      voiceName = "giong_moi",
      whisperModel = "small",
      minDuration = 3.0,
      maxDuration = 12.0,
      concurrency = 2,
      extendDatasetId,
      targetDatasetId,
    } = req.body || {};

    if (!audioBase64) {
      return res
        .status(400)
        .json({ error: "Vui lòng chọn hoặc tải lên file âm thanh." });
    }

    const audioBuffer = Buffer.from(audioBase64, "base64");
    if (audioBuffer.length < 1000) {
      return res
        .status(400)
        .json({ error: "File âm thanh không hợp lệ hoặc quá nhỏ." });
    }

    console.log(
      `[OfflineDataset] Bắt đầu cắt và nhận diện bằng Whisper.cpp (${whisperModel}) cho giọng "${voiceName}" (tiến trình đồng thời: ${concurrency})...`,
    );

    const job = startDatasetPreparation(
      audioBuffer,
      originalFilename,
      voiceName,
      whisperModel,
      Number(minDuration) || 3.0,
      Number(maxDuration) || 12.0,
      undefined,
      extendDatasetId || targetDatasetId || undefined,
      Math.max(1, Math.min(8, Number(concurrency) || 2)),
    );

    res.status(202).json({ success: true, jobId: job.id });
  } catch (err: any) {
    console.error("[OfflineDataset] Lỗi tạo dataset:", err);
    res.status(500).json({
      error: err.message || "Lỗi khi xử lý âm thanh bằng Whisper.cpp.",
    });
  }
});

// Get offline dataset preparation progress
app.get("/api/dataset/prepare/:jobId", (req: Request, res: Response) => {
  const job = datasetPreparationJobs.get(req.params.jobId);
  if (!job) {
    return res
      .status(404)
      .json({ error: "Không tìm thấy tác vụ xử lý dataset." });
  }

  const { updatedAt: _updatedAt, ...publicJob } = job;
  res.json({ success: true, job: publicJob });
});

// Get specific dataset
app.get("/api/dataset/:datasetId", (req: Request, res: Response) => {
  try {
    const info = getDataset(req.params.datasetId);
    if (!info) {
      return res.status(404).json({ error: "Không tìm thấy dataset." });
    }
    res.json({ success: true, dataset: info });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Stream clip audio for web preview
app.get(
  "/api/dataset/:datasetId/audio/:filename",
  (req: Request, res: Response) => {
    try {
      const cleanDatasetId = req.params.datasetId.replace(
        /[^a-zA-Z0-9_-]/g,
        "",
      );
      const cleanFilename = req.params.filename.replace(/[^a-zA-Z0-9_.-]/g, "");
      const clipPath = path.resolve(
        __dirname,
        "datasets_storage",
        cleanDatasetId,
        "wav",
        cleanFilename,
      );

      if (!fs.existsSync(clipPath)) {
        return res.status(404).send("File audio clip không tồn tại.");
      }

      res.setHeader("Content-Type", "audio/wav");
      fs.createReadStream(clipPath).pipe(res);
    } catch (err: any) {
      res.status(500).send("Lỗi đọc file clip audio.");
    }
  },
);

// Update clip text or delete clip
app.post("/api/dataset/:datasetId/clip", (req: Request, res: Response) => {
  try {
    const { clipId, text, shouldDelete } = req.body || {};
    if (!clipId) {
      return res.status(400).json({ error: "Thiếu clipId." });
    }

    const updated = updateDatasetClip(
      req.params.datasetId,
      clipId,
      text,
      !!shouldDelete,
    );
    res.json({ success: true, dataset: updated });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.put("/api/dataset/:datasetId/metadata", (req: Request, res: Response) => {
  try {
    const { metadata } = req.body || {};
    const updated = updateDatasetMetadata(req.params.datasetId, metadata);
    res.json({ success: true, dataset: updated });
  } catch (err: unknown) {
    const message =
      err instanceof Error
        ? err.message
        : "Lỗi không xác định khi lưu metadata.";
    const status =
      message.startsWith("Dataset ") && message.endsWith(" không tồn tại.")
        ? 404
        : 400;
    res.status(status).json({ error: message });
  }
});

// Export dataset as ZIP for Google Colab
app.get("/api/dataset/:datasetId/export-zip", (req: Request, res: Response) => {
  try {
    const zipPath = createDatasetZip(req.params.datasetId);
    const filename = `${req.params.datasetId}_dataset.zip`;
    res.setHeader("Content-Type", "application/zip");
    res.download(zipPath, filename, (err) => {
      if (err) {
        console.error("[OfflineDataset] Lỗi tải file ZIP:", err);
        if (!res.headersSent) {
          res.status(500).send(`Lỗi tải file zip: ${err.message}`);
        } else {
          res.destroy(err);
        }
      }
    });
  } catch (err: unknown) {
    const message =
      err instanceof Error
        ? err.message
        : "Lỗi không xác định khi tạo file zip.";
    console.error("[OfflineDataset] Lỗi tạo file ZIP:", err);
    res.status(500).send(`Lỗi tạo file zip: ${message}`);
  }
});

app.put(
  "/api/dataset/:datasetId/source-text",
  (req: Request, res: Response) => {
    if (activeDatasetExtensionJobs.has(req.params.datasetId)) {
      return res.status(409).json({
        error: "Không thể cập nhật dataset text khi đang mở rộng dataset.",
      });
    }
    const { segments } = req.body ?? {};
    if (
      !Array.isArray(segments) ||
      segments.length === 0 ||
      segments.length > 5000 ||
      segments.some(
        (segment) =>
          typeof segment !== "string" ||
          !segment.trim() ||
          segment.length > 5000,
      )
    ) {
      return res.status(400).json({
        error: "Danh sách dataset text không hợp lệ.",
      });
    }
    if (
      segments.reduce((total, segment) => total + segment.length, 0) > 5_000_000
    ) {
      return res
        .status(413)
        .json({ error: "Dataset text vượt quá giới hạn lưu trữ." });
    }
    try {
      const dataset = updateDatasetSourceText(req.params.datasetId, segments);
      res.json({ success: true, dataset });
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Không thể lưu dataset text.";
      const status =
        message.startsWith("Dataset ") && message.endsWith(" không tồn tại.")
          ? 404
          : 400;
      res.status(status).json({ error: message });
    }
  },
);

// Delete dataset
app.delete("/api/dataset/:datasetId", (req: Request, res: Response) => {
  try {
    if (activeDatasetExtensionJobs.has(req.params.datasetId)) {
      return res.status(409).json({
        error: "Không thể xóa dataset khi đang có tác vụ mở rộng.",
      });
    }
    const ok = deleteDataset(req.params.datasetId);
    if (!ok) {
      return res.status(404).json({ error: "Không tìm thấy dataset để xóa." });
    }
    res.json({ success: true, message: "Đã xóa dataset thành công." });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// ── Merge Dataset ZIPs Sessions ──
app.post("/api/dataset/merge-session", (_req: Request, res: Response) => {
  try {
    const sessionId = `merge_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const tempDir = fs.mkdtempSync(
      path.join(os.tmpdir(), "piper_merge_upload_"),
    );
    datasetMergeSessions.set(sessionId, {
      tempDir,
      files: [],
      createdAt: Date.now(),
    });
    res.json({ success: true, sessionId });
  } catch (err: any) {
    res
      .status(500)
      .json({ error: err.message || "Không thể khởi tạo phiên ghép dataset." });
  }
});

app.post(
  "/api/dataset/merge-session/:sessionId/upload",
  async (req: Request, res: Response) => {
    const session = datasetMergeSessions.get(req.params.sessionId);
    if (!session) {
      return res
        .status(404)
        .json({ error: "Phiên ghép dataset không tồn tại hoặc đã hết hạn." });
    }

    const rawFilename =
      typeof req.query.filename === "string"
        ? req.query.filename
        : `dataset_${session.files.length + 1}.zip`;
    const originalFilename = path.basename(rawFilename);
    const safeFilename = `zip_${session.files.length}_${originalFilename.replace(/[^a-zA-Z0-9_.-]/g, "_")}`;
    const destPath = path.join(session.tempDir, safeFilename);

    try {
      await pipeline(req, fs.createWriteStream(destPath, { flags: "wx" }));
      const stat = fs.statSync(destPath);
      if (stat.size < 100) {
        fs.rmSync(destPath, { force: true });
        return res
          .status(400)
          .json({ error: "File ZIP rỗng hoặc không hợp lệ." });
      }
      session.files.push({ path: destPath, originalFilename });
      res.json({
        success: true,
        fileCount: session.files.length,
        filename: originalFilename,
      });
    } catch (err: any) {
      fs.rmSync(destPath, { force: true });
      res
        .status(500)
        .json({ error: err.message || "Lỗi khi lưu file ZIP vào phiên ghép." });
    }
  },
);

app.post(
  "/api/dataset/merge-session/:sessionId/merge",
  (req: Request, res: Response) => {
    const session = datasetMergeSessions.get(req.params.sessionId);
    if (!session) {
      return res
        .status(404)
        .json({ error: "Phiên ghép dataset không tồn tại hoặc đã hết hạn." });
    }
    if (session.files.length === 0) {
      return res
        .status(400)
        .json({ error: "Phiên ghép không có file ZIP nào." });
    }

    const voiceName =
      typeof req.body.voiceName === "string" ? req.body.voiceName.trim() : "";
    const datasetId =
      typeof req.body.datasetId === "string" ? req.body.datasetId.trim() : "";

    try {
      const zipPaths = session.files.map((f) => f.path);
      const result = mergeDatasetZips(datasetId, voiceName, zipPaths);
      res.json({ success: true, ...result });
    } catch (err: any) {
      res.status(500).json({ error: err.message || "Lỗi khi ghép dataset." });
    } finally {
      try {
        fs.rmSync(session.tempDir, { recursive: true, force: true });
      } catch {}
      datasetMergeSessions.delete(req.params.sessionId);
    }
  },
);

app.get("/api/voices", (req: Request, res: Response) => {
  const vnCheck = checkVieNeuModelAvailable();
  const catalogModelIds = new Set(
    AVAILABLE_MODELS.map((voice) => voice.modelId),
  );
  const customList = scanCustomModelsOnDisk().filter(
    (voice) => !catalogModelIds.has(voice.modelId),
  );

  const customOptions = customList.map((cv) => {
    const isLoaded =
      modelCache.has(cv.modelId) || modelCache.has(`local:${cv.id}`);
    const localPath = path.join(MODELS_DIR, cv.onnxFile);
    return {
      id: cv.modelId,
      modelId: cv.modelId,
      name: `${cv.name} ⭐ (Custom)`,
      tag: `${cv.gender === "female" ? "Nữ" : "Nam"} · Tùy chỉnh (Google Colab)`,
      gender: cv.gender,
      description: cv.description || "Giọng AI đã huấn luyện từ Colab",
      sampleText:
        cv.sampleText || "Xin chào! Đây là giọng đọc tùy chỉnh của tôi.",
      recommended: false,
      engine: "piper" as const,
      isCustom: true,
      isLoaded,
      hasLocalFile: fs.existsSync(localPath),
      localFilePath: cv.onnxFile,
      fileSizeBytes: cv.fileSizeBytes,
      createdAt: cv.createdAt,
    };
  });

  const builtinOptions = AVAILABLE_MODELS.map((v) => {
    if (v.id.startsWith("vieneu:")) {
      return {
        ...v,
        isLoaded: vnCheck.available,
        hasLocalFile: vnCheck.available,
        localFilePath: vnCheck.fileName
          ? path.join("models", "vieneu", vnCheck.fileName)
          : "models/vieneu/vieneu-v3-turbo-q8_0.gguf",
        engine: "vieneu",
      };
    }
    const cleanId = v.modelId.replace(/^(local:|hub:)/, "").trim();
    const normalized = `local:${cleanId}`;
    const isLoaded = modelCache.has(normalized) || modelCache.has(v.modelId);
    const localPath = resolveLocalModelPath(v.modelId);
    return {
      ...v,
      isLoaded,
      hasLocalFile: !!(localPath && fs.existsSync(localPath)),
      localFilePath: localPath ? path.basename(localPath) : null,
      engine: "piper",
    };
  });

  const supertonicOptions = getReadySupertonicVoices().map((v) => ({
    ...v,
    isLoaded: isSupertonicEngineLoaded(),
    hasLocalFile: true,
    localFilePath: path.join(
      "models",
      "supertonic-3",
      "voice_styles",
      `${v.voiceKey}.json`,
    ),
    engine: "supertonic" as const,
  }));

  res.json({
    defaultModel: DEFAULT_MODEL,
    espeakAvailable: checkEspeakAvailable(),
    espeakPath: resolveEspeakPath(),
    vieneuAvailable: vnCheck.available,
    vieneuModelFile: vnCheck.fileName || null,
    supertonicAvailable: isSupertonicCoreReady(),
    supertonicVoiceCount: supertonicOptions.length,
    voices: [...customOptions, ...supertonicOptions, ...builtinOptions],
  });
});

interface SpeechSynthesisOptions {
  text: string;
  model?: string;
  speakerId?: number;
  speed?: number;
  sentenceSilence?: number;
  noiseScale?: number;
  noiseWScale?: number;
  format?: string;
  clean?: boolean;
  normalizeNumbers?: boolean;
  customReplacements?: { from: string; to: string }[];
  lang?: string;
}

interface PiperSpeechSynthesisResult {
  audio: Buffer;
  sampleRate: number;
  cleanedText: string;
  outputFormat: "mp3" | "wav";
  startedAt: number;
  textLength: number;
  modelUsed: string;
}

async function synthesizeSpeechWithPiper(
  options: SpeechSynthesisOptions,
): Promise<PiperSpeechSynthesisResult> {
  const {
    text,
    model = DEFAULT_MODEL,
    speakerId,
    speed = 1.0,
    sentenceSilence = 0.2,
    noiseScale = 0.667,
    noiseWScale = 0.8,
    format = "mp3",
    clean = false,
  } = options;
  const cleanedText = normalizeVietnameseText(text, {
    normalizeNumbers: options.normalizeNumbers !== false,
    customReplacements: options.customReplacements,
  });
  const tts = await getOrLoadModel(model);
  const synthesisText = applyVietnameseRPronunciation(
    cleanedText,
    model,
    tts.getConfig().espeakVoice,
  );
  const numSpeed = Math.max(0.5, Math.min(2.0, Number(speed) || 1.0));
  const outputFormat: "wav" | "mp3" = format === "wav" ? "wav" : "mp3";
  const startTime = Date.now();
  const synthResult = await tts.synthesize(synthesisText, {
    lengthScale: 1.0 / numSpeed,
    speakerId,
    sentenceSilence: Math.max(
      0.0,
      Math.min(2.0, Number(sentenceSilence) || 0.2),
    ),
    noiseScale: Math.max(0.1, Math.min(1.5, Number(noiseScale) || 0.667)),
    noiseWScale: Math.max(0.1, Math.min(1.5, Number(noiseWScale) || 0.8)),
    outputFormat: clean ? "wav" : outputFormat,
    lang: options.lang,
  });

  return {
    audio: synthResult.audio as Buffer,
    sampleRate: synthResult.sampleRate || 22050,
    cleanedText,
    outputFormat,
    startedAt: startTime,
    textLength: text.trim().length,
    modelUsed: model,
  };
}

async function finalizeSpeechSynthesis(
  options: SpeechSynthesisOptions,
  piperResult: PiperSpeechSynthesisResult,
) {
  let audio = piperResult.audio;
  let sampleRate = piperResult.sampleRate;
  if (options.clean) {
    const cleanResult = await cleanF5TtsAudio(
      audio,
      piperResult.cleanedText,
      piperResult.outputFormat,
      resolveFfmpegPath(),
    );
    audio = cleanResult.audio;
    sampleRate = cleanResult.sampleRate;
  }
  return {
    audio,
    sampleRate,
    format: piperResult.outputFormat,
    mimeType: piperResult.outputFormat === "mp3" ? "audio/mpeg" : "audio/wav",
    elapsedMs: Date.now() - piperResult.startedAt,
    textLength: piperResult.textLength,
    modelUsed: piperResult.modelUsed,
  };
}

async function synthesizeSpeech(options: SpeechSynthesisOptions) {
  const piperResult = await synthesizeSpeechWithPiper(options);
  return finalizeSpeechSynthesis(options, piperResult);
}

async function convertAudioWithVoiceProfile(
  audio: Buffer,
  profileId: string,
  clipName: string,
): Promise<Buffer> {
  const voiceApi = (
    process.env.VOICE_API_URL ?? "http://127.0.0.1:8000/api"
  ).replace(/\/+$/, "");
  const timeoutMs = Number(process.env.VOICE_TIMEOUT_MS ?? 120_000);
  const form = new FormData();
  form.append(
    "file",
    new Blob([new Uint8Array(audio)], { type: "audio/wav" }),
    `${clipName}.wav`,
  );
  form.append("profile_id", profileId);

  const response = await fetch(`${voiceApi}/convert`, {
    method: "POST",
    body: form,
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!response.ok) {
    const body = await response.text();
    let message = body;
    try {
      const parsed = JSON.parse(body);
      if (typeof parsed.detail === "string") message = parsed.detail;
    } catch {
      // Keep the upstream response text when it is not JSON.
    }
    throw new Error(
      `Không thể chuyển giọng cho ${clipName}: ${message || response.statusText}`,
    );
  }
  return Buffer.from(await response.arrayBuffer());
}

app.post("/api/tts", async (req: Request, res: Response) => {
  try {
    const { text, model = DEFAULT_MODEL, clean = false } = req.body;

    if (typeof clean !== "boolean") {
      return res
        .status(400)
        .json({ error: "Trường clean phải có kiểu boolean." });
    }
    if (clean && isDatasetBatchModeActive()) {
      return res.status(409).json({
        error: "Batch đang tự quản lý F5-TTS và OpenVoice; hãy thử lại sau.",
      });
    }

    if (!text || typeof text !== "string" || text.trim().length === 0) {
      return res.status(400).json({ error: "Vui lòng nhập văn bản cần đọc." });
    }

    if (text.length > 5000) {
      return res.status(400).json({
        error: "Văn bản vượt quá giới hạn 5,000 ký tự cho mỗi lần tạo.",
      });
    }

    const result = await synthesizeSpeech({
      ...req.body,
      text,
      model,
      clean,
      lang: typeof req.body.lang === "string" ? req.body.lang : undefined,
    });
    res.json({
      success: true,
      audioBase64: result.audio.toString("base64"),
      mimeType: result.mimeType,
      sampleRate: result.sampleRate,
      format: result.format,
      sizeBytes: result.audio.length,
      elapsedMs: result.elapsedMs,
      textLength: result.textLength,
      modelUsed: result.modelUsed,
    });
  } catch (error: any) {
    console.error("[PiperTTS] Synthesis error:", error);
    res.status(500).json({
      error: error?.message || "Có lỗi xảy ra khi tạo giọng nói.",
    });
  }
});

function getPublicTextToSpeechDatasetJob(job: TextToSpeechDatasetJob) {
  const { updatedAt: _updatedAt, ...publicJob } = job;
  return publicJob;
}

function setDatasetSegmentStatus(
  job: TextToSpeechDatasetJob,
  index: number,
  status: TextToSpeechDatasetSegmentStatus,
) {
  job.segmentStatuses[index] = status;
  job.updatedAt = Date.now();
}

type TextToSpeechDatasetJobOptions = {
  segments: string[];
  sourceTextSegments: string[];
  model: string;
  speakerId?: number;
  voiceName: string;
  speed: number;
  clean: boolean;
  voiceRecipe?: VoiceBlendRecipe;
  ttsSettings: DatasetTtsSettings;
  replaceDatasetId?: string;
  clipNumberOffset: number;
  batchMode: boolean;
  batchSize: number;
  shutdownOnComplete: boolean;
};

type PreparedDatasetClip = {
  text: string;
  audioPath: string;
  cleanedText: string;
};

const waitForDatasetService = (milliseconds: number) =>
  new Promise((resolve) => setTimeout(resolve, milliseconds));

async function ensureF5WorkerReadyForDataset() {
  let worker = getF5TtsState().worker;
  if (worker.status === "off" || worker.status === "error") {
    startF5TtsWorker();
  }

  const deadline = Date.now() + 5 * 60 * 1000;
  while (Date.now() < deadline) {
    worker = getF5TtsState().worker;
    if (worker.status === "running") return;
    if (worker.status === "error" || worker.status === "off") {
      throw new Error(
        worker.error || worker.message || "F5-TTS worker không khởi động được.",
      );
    }
    await waitForDatasetService(500);
  }
  throw new Error("Quá thời gian chờ F5-TTS sẵn sàng cho dataset.");
}

async function ensureOpenVoiceReadyForDataset() {
  let openVoice = await getOpenVoiceApiState();
  if (openVoice.status === "running" && openVoice.managed === false) {
    throw new Error(
      "OpenVoice đang chạy thủ công bên ngoài ứng dụng. Hãy tắt tiến trình đó để Batch có thể tự quản lý VRAM.",
    );
  }
  if (openVoice.status === "off" || openVoice.status === "error") {
    openVoice = await startOpenVoiceApi();
  }

  const deadline = Date.now() + 5 * 60 * 1000;
  while (Date.now() < deadline) {
    openVoice = await getOpenVoiceApiState();
    if (openVoice.status === "running") {
      if (openVoice.managed === false) {
        throw new Error(
          "OpenVoice đang chạy bên ngoài ứng dụng nên Batch không thể giải phóng VRAM.",
        );
      }
      return;
    }
    if (openVoice.status === "error" || openVoice.status === "off") {
      throw new Error(
        openVoice.error ||
          openVoice.message ||
          "OpenVoice API không khởi động được.",
      );
    }
    await waitForDatasetService(500);
  }
  throw new Error("Quá thời gian chờ OpenVoice API sẵn sàng cho dataset.");
}

async function stopDatasetGpuServices() {
  const errors: string[] = [];
  try {
    const openVoice = await getOpenVoiceApiState();
    if (openVoice.status !== "off") await stopOpenVoiceApi();
  } catch (error) {
    errors.push(
      `OpenVoice: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
  try {
    if (getF5TtsState().worker.status !== "off") await stopF5TtsWorker();
  } catch (error) {
    errors.push(
      `F5-TTS: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
  if (errors.length > 0) {
    throw new Error(
      `Không thể tắt hết các dịch vụ GPU sau Batch. ${errors.join(" ")}`,
    );
  }
}

async function runBatchedTextToSpeechDatasetJob(
  options: TextToSpeechDatasetJobOptions,
  job: TextToSpeechDatasetJob,
  preview: { paths: string[]; clipNumberOffset: number },
  tempDir: string,
): Promise<GeneratedTtsDatasetClip[]> {
  const generatedClips: GeneratedTtsDatasetClip[] = [];
  let checkpointedClipCount = 0;
  const stageCount =
    2 + Number(options.clean) + Number(Boolean(options.voiceRecipe));
  const ffmpegPath = resolveFfmpegPath();
  const totalWork = Math.max(1, options.segments.length * stageCount);
  let primaryError: unknown;
  let completedWork = 0;
  const updateProgress = () => {
    job.progressPercent = Math.min(
      99,
      Math.round((completedWork / totalWork) * 99),
    );
    job.updatedAt = Date.now();
  };
  const normalizeAndTrackClip = async (
    prepared: PreparedDatasetClip,
    segmentIndex: number,
    batchNumber: number,
    totalBatches: number,
  ) => {
    const clipNumber = options.clipNumberOffset + segmentIndex + 1;
    const clipName = `clip_${String(clipNumber).padStart(4, "0")}`;
    const sourcePath = path.join(tempDir, `${clipName}-source.wav`);
    const normalizedPath = path.join(tempDir, `${clipName}.wav`);
    job.message = `Đang chuẩn hóa ${clipName} trong nhóm ${batchNumber}/${totalBatches}...`;
    fs.copyFileSync(prepared.audioPath, sourcePath);
    const ffmpegResult = await runChildProcess(
      ffmpegPath,
      [
        "-hide_banner",
        "-loglevel",
        "error",
        "-y",
        "-i",
        sourcePath,
        "-ar",
        "22050",
        "-ac",
        "1",
        "-c:a",
        "pcm_s16le",
        normalizedPath,
      ],
      {},
    );
    if (ffmpegResult.exitCode !== 0) {
      throw new Error(
        `Không thể chuẩn hóa audio ${clipName}: ${ffmpegResult.stderr.trim().slice(-1000)}`,
      );
    }

    generatedClips.push({
      text: prepared.text,
      wavPath: normalizedPath,
    });
    setDatasetSegmentStatus(job, segmentIndex, "completed");
    preview.paths[segmentIndex] = normalizedPath;
    job.completedClips = generatedClips.length;
    completedWork += 1;
    updateProgress();
  };
  const saveBatchCheckpoint = (batchNumber: number, totalBatches: number) => {
    const newClips = generatedClips.slice(checkpointedClipCount);
    if (newClips.length === 0) return;

    job.message = `Đang lưu ${newClips.length} câu đã hoàn thành sau Batch ${batchNumber}/${totalBatches}...`;
    job.updatedAt = Date.now();
    const previousDatasetId = options.replaceDatasetId;
    const dataset =
      previousDatasetId && checkpointedClipCount === 0
        ? replaceDatasetWithGeneratedTts(
            previousDatasetId,
            options.voiceName,
            newClips,
            options.ttsSettings,
            options.sourceTextSegments,
          )
        : previousDatasetId
          ? appendGeneratedTtsDataset(
              previousDatasetId,
              newClips,
              options.ttsSettings,
              options.sourceTextSegments,
            )
          : saveGeneratedTtsDataset(
              options.voiceName,
              newClips,
              options.ttsSettings,
              options.sourceTextSegments,
            );

    if (
      previousDatasetId &&
      previousDatasetId !== dataset.id &&
      activeDatasetExtensionJobs.get(previousDatasetId) === job.id
    ) {
      activeDatasetExtensionJobs.delete(previousDatasetId);
    }
    options.replaceDatasetId = dataset.id;
    activeDatasetExtensionJobs.set(dataset.id, job.id);
    job.dataset = {
      id: dataset.id,
      voiceName: dataset.voiceName,
      totalClips: dataset.totalClips,
      totalDurationSec: dataset.totalDurationSec,
    };
    checkpointedClipCount = generatedClips.length;
    job.message = `Đã lưu ${dataset.totalClips} câu sau Batch ${batchNumber}/${totalBatches}.`;
    job.updatedAt = Date.now();
  };

  try {
    await stopDatasetGpuServices();
    const totalBatches = Math.ceil(options.segments.length / options.batchSize);

    for (
      let batchStart = 0;
      batchStart < options.segments.length;
      batchStart += options.batchSize
    ) {
      if (job.stopRequested && generatedClips.length > 0) break;

      const batchEnd = Math.min(
        batchStart + options.batchSize,
        options.segments.length,
      );
      const batchNumber = Math.floor(batchStart / options.batchSize) + 1;
      const preparedClips: PreparedDatasetClip[] = [];
      let activeClipCount = 0;
      if (options.voiceRecipe) {
        await ensureOpenVoiceReadyForDataset();
        let convertedCount = 0;
        const startPiperSynthesis = (index: number) => {
          setDatasetSegmentStatus(job, index, "tts");
          job.message = `Đang tổng hợp Piper: câu ${index + 1}/${options.segments.length}...`;
          return synthesizeSpeechWithPiper({
            text: options.segments[index],
            model: options.model,
            speakerId: options.speakerId,
            speed: options.speed,
            format: "wav",
            clean: false,
          })
            .then((result) => {
              completedWork += 1;
              updateProgress();
              return { result };
            })
            .catch((error: unknown) => ({ error }));
        };
        let pendingPiperIndex: number | undefined = batchStart;
        let pendingPiperResult:
          | ReturnType<typeof startPiperSynthesis>
          | undefined = startPiperSynthesis(batchStart);

        try {
          for (
            let index = batchStart;
            index < batchEnd && pendingPiperResult;
            index += 1
          ) {
            const piperResult = await pendingPiperResult;
            pendingPiperResult = undefined;
            pendingPiperIndex = undefined;
            if ("error" in piperResult) throw piperResult.error;

            const clipName = `clip_${String(
              options.clipNumberOffset + index + 1,
            ).padStart(4, "0")}`;
            const audioPath = path.join(tempDir, `${clipName}-piper.wav`);
            fs.writeFileSync(audioPath, piperResult.result.audio);
            preparedClips.push({
              text: options.segments[index],
              audioPath,
              cleanedText: piperResult.result.cleanedText,
            });

            const nextIndex = index + 1;
            if (nextIndex < batchEnd && !job.stopRequested) {
              pendingPiperIndex = nextIndex;
              pendingPiperResult = startPiperSynthesis(nextIndex);
            }

            setDatasetSegmentStatus(job, index, "openvoice");
            job.message =
              pendingPiperIndex !== undefined
                ? `OpenVoice ${clipName}; đồng thời chuẩn bị Piper câu ${pendingPiperIndex + 1}...`
                : `Đang chuyển giọng ${clipName} bằng OpenVoice...`;
            const convertedAudio = await convertAudioWithVoiceProfile(
              fs.readFileSync(audioPath),
              options.voiceRecipe.profileId,
              clipName,
            );
            fs.writeFileSync(audioPath, convertedAudio);
            if (options.clean) {
              setDatasetSegmentStatus(job, index, "clean");
            }
            convertedCount += 1;
            if (pendingPiperResult && job.stopRequested) {
              await pendingPiperResult;
              if (pendingPiperIndex !== undefined) {
                setDatasetSegmentStatus(job, pendingPiperIndex, "waiting");
              }
              pendingPiperResult = undefined;
              pendingPiperIndex = undefined;
            }
            completedWork += 1;
            updateProgress();
            if (job.stopRequested) break;
          }
        } finally {
          if (pendingPiperResult) {
            await pendingPiperResult;
            if (pendingPiperIndex !== undefined) {
              setDatasetSegmentStatus(job, pendingPiperIndex, "waiting");
            }
          }
          await stopOpenVoiceApi();
        }
        activeClipCount = convertedCount;
      } else {
        job.message = `Đang tổng hợp Piper: nhóm ${batchNumber}/${totalBatches}...`;
        job.updatedAt = Date.now();

        for (let index = batchStart; index < batchEnd; index += 1) {
          const clipNumber = options.clipNumberOffset + index + 1;
          const clipName = `clip_${String(clipNumber).padStart(4, "0")}`;
          setDatasetSegmentStatus(job, index, "tts");
          const result = await synthesizeSpeechWithPiper({
            text: options.segments[index],
            model: options.model,
            speakerId: options.speakerId,
            speed: options.speed,
            format: "wav",
            clean: false,
          });
          const audioPath = path.join(tempDir, `${clipName}-piper.wav`);
          fs.writeFileSync(audioPath, result.audio);
          preparedClips.push({
            text: options.segments[index],
            audioPath,
            cleanedText: result.cleanedText,
          });
          completedWork += 1;
          updateProgress();
          if (job.stopRequested) break;
        }
        activeClipCount = preparedClips.length;
      }

      let normalizedInCleanPhase = false;
      if (options.clean && activeClipCount > 0) {
        await ensureF5WorkerReadyForDataset();
        let cleanedCount = 0;
        const stopRequestedAtStart = job.stopRequested;
        try {
          for (let index = 0; index < activeClipCount; index += 1) {
            const prepared = preparedClips[index];
            const segmentIndex = batchStart + index;
            const clipName = `clip_${String(
              options.clipNumberOffset + segmentIndex + 1,
            ).padStart(4, "0")}`;
            setDatasetSegmentStatus(job, segmentIndex, "clean");
            job.message = `Đang Clean ${clipName} bằng F5-TTS...`;
            const cleanResult = await cleanF5TtsAudio(
              fs.readFileSync(prepared.audioPath),
              prepared.cleanedText,
              "wav",
              ffmpegPath,
            );
            fs.writeFileSync(prepared.audioPath, cleanResult.audio);
            cleanedCount += 1;
            completedWork += 1;
            updateProgress();
            await normalizeAndTrackClip(
              prepared,
              segmentIndex,
              batchNumber,
              totalBatches,
            );
            if (!stopRequestedAtStart && job.stopRequested) break;
          }
        } finally {
          await stopF5TtsWorker();
        }
        activeClipCount = cleanedCount;
        normalizedInCleanPhase = true;
      }

      const stopRequestedAtStart = job.stopRequested;
      if (!normalizedInCleanPhase) {
        for (let index = 0; index < activeClipCount; index += 1) {
          await normalizeAndTrackClip(
            preparedClips[index],
            batchStart + index,
            batchNumber,
            totalBatches,
          );
          if (!stopRequestedAtStart && job.stopRequested) break;
        }
      }

      saveBatchCheckpoint(batchNumber, totalBatches);
      if (job.stopRequested) break;
    }
  } catch (error) {
    primaryError = error;
  }

  try {
    await stopDatasetGpuServices();
  } catch (error) {
    const cleanupError = error instanceof Error ? error.message : String(error);
    if (primaryError) {
      const message =
        primaryError instanceof Error
          ? primaryError.message
          : String(primaryError);
      throw new Error(`${message} ${cleanupError}`);
    }
    throw error;
  }
  if (primaryError) throw primaryError;
  return generatedClips;
}

function startTextToSpeechDatasetJob(
  options: TextToSpeechDatasetJobOptions,
): TextToSpeechDatasetJob {
  const now = Date.now();
  for (const [id, job] of textToSpeechDatasetJobs) {
    if (job.status !== "processing" && now - job.updatedAt > 30 * 60 * 1000) {
      textToSpeechDatasetJobs.delete(id);
      textToSpeechDatasetPreviewPaths.delete(id);
    }
  }

  const job: TextToSpeechDatasetJob = {
    id: randomUUID(),
    status: "processing",
    progressPercent: 0,
    completedClips: 0,
    totalClips: options.segments.length,
    message: "Đang chuẩn bị tạo dataset...",
    stopRequested: false,
    batchMode: options.batchMode,
    batchSize: options.batchSize,
    segmentStatuses: options.segments.map(() => "waiting"),
    updatedAt: now,
  };
  textToSpeechDatasetJobs.set(job.id, job);
  const preview = {
    paths: [] as string[],
    clipNumberOffset: options.clipNumberOffset,
  };
  textToSpeechDatasetPreviewPaths.set(job.id, preview);
  if (options.replaceDatasetId) {
    activeDatasetExtensionJobs.set(options.replaceDatasetId, job.id);
  }

  void (async () => {
    let tempDir: string | undefined;
    let pendingPiperResult:
      | Promise<{ result: PiperSpeechSynthesisResult } | { error: unknown }>
      | undefined;
    try {
      tempDir = fs.mkdtempSync(
        path.join(os.tmpdir(), "tts-dataset-generation-"),
      );
      const generatedClips = options.batchMode
        ? await runBatchedTextToSpeechDatasetJob(options, job, preview, tempDir)
        : [];
      if (!options.batchMode) {
        const startPiperSynthesis = (index: number) =>
          synthesizeSpeechWithPiper({
            text: options.segments[index],
            model: options.model,
            speakerId: options.speakerId,
            speed: options.speed,
            format: "wav",
            clean: options.clean,
          })
            .then((result) => ({ result }))
            .catch((error: unknown) => ({ error }));
        pendingPiperResult = options.clean ? startPiperSynthesis(0) : undefined;

        for (let index = 0; index < options.segments.length; index += 1) {
          if (job.stopRequested && generatedClips.length > 0) {
            if (pendingPiperResult) await pendingPiperResult;
            pendingPiperResult = undefined;
            break;
          }
          const clipName = `clip_${String(
            options.clipNumberOffset + index + 1,
          ).padStart(4, "0")}`;
          const tempClipName = `clip_${String(index + 1).padStart(4, "0")}`;
          setDatasetSegmentStatus(job, index, "tts");
          job.message = `Đang tạo ${clipName} (${index + 1}/${options.segments.length})...`;
          job.updatedAt = Date.now();
          let result: Awaited<ReturnType<typeof synthesizeSpeech>>;
          if (options.clean) {
            if (!pendingPiperResult) {
              throw new Error(
                `Không có audio Piper đã chuẩn bị cho ${clipName}.`,
              );
            }
            const piperOutcome = await pendingPiperResult;
            if ("error" in piperOutcome) throw piperOutcome.error;

            const nextIndex = index + 1;
            if (nextIndex < options.segments.length && !job.stopRequested) {
              const nextClipName = `clip_${String(
                options.clipNumberOffset + nextIndex + 1,
              ).padStart(4, "0")}`;
              job.message = `Đang làm sạch ${clipName}; đồng thời chuẩn bị ${nextClipName} bằng Piper...`;
              pendingPiperResult = startPiperSynthesis(nextIndex);
            } else {
              job.message = `Đang làm sạch ${clipName}...`;
              pendingPiperResult = undefined;
            }
            job.updatedAt = Date.now();

            setDatasetSegmentStatus(job, index, "clean");
            result = await finalizeSpeechSynthesis(
              {
                text: options.segments[index],
                model: options.model,
                speakerId: options.speakerId,
                speed: options.speed,
                format: "wav",
                clean: true,
              },
              piperOutcome.result,
            );
          } else {
            result = await synthesizeSpeech({
              text: options.segments[index],
              model: options.model,
              speakerId: options.speakerId,
              speed: options.speed,
              format: "wav",
              clean: false,
            });
          }
          if (options.voiceRecipe) {
            setDatasetSegmentStatus(job, index, "openvoice");
          }
          const clipAudio = options.voiceRecipe
            ? await convertAudioWithVoiceProfile(
                result.audio,
                options.voiceRecipe.profileId,
                clipName,
              )
            : result.audio;
          const sourcePath = path.join(tempDir, `${tempClipName}-source.wav`);
          const normalizedPath = path.join(tempDir, `${tempClipName}.wav`);
          fs.writeFileSync(sourcePath, clipAudio);
          const ffmpegResult = await runChildProcess(
            resolveFfmpegPath(),
            [
              "-hide_banner",
              "-loglevel",
              "error",
              "-y",
              "-i",
              sourcePath,
              "-ar",
              "22050",
              "-ac",
              "1",
              "-c:a",
              "pcm_s16le",
              normalizedPath,
            ],
            {},
          );
          if (ffmpegResult.exitCode !== 0) {
            throw new Error(
              `Không thể chuẩn hóa audio ${clipName}: ${ffmpegResult.stderr.trim().slice(-1000)}`,
            );
          }
          generatedClips.push({
            text: options.segments[index],
            wavPath: normalizedPath,
          });
          setDatasetSegmentStatus(job, index, "completed");
          preview.paths[index] = normalizedPath;
          job.completedClips = index + 1;
          job.progressPercent = Math.min(
            99,
            Math.round((job.completedClips / job.totalClips) * 100),
          );
          job.updatedAt = Date.now();
        }
      }

      job.message = options.replaceDatasetId
        ? "Đang hoàn tất và đóng gói dataset..."
        : "Đang đóng gói dataset ZIP...";
      job.updatedAt = Date.now();
      const dataset = job.dataset
        ? getDataset(job.dataset.id)
        : options.replaceDatasetId
          ? replaceDatasetWithGeneratedTts(
              options.replaceDatasetId,
              options.voiceName,
              generatedClips,
              options.ttsSettings,
              options.sourceTextSegments,
            )
          : saveGeneratedTtsDataset(
              options.voiceName,
              generatedClips,
              options.ttsSettings,
              options.sourceTextSegments,
            );
      if (!dataset) {
        throw new Error("Dataset đã lưu không còn tồn tại để hoàn tất.");
      }
      if (options.batchMode) {
        createDatasetZip(dataset.id);
      }
      job.dataset = {
        id: dataset.id,
        voiceName: dataset.voiceName,
        totalClips: dataset.totalClips,
        totalDurationSec: dataset.totalDurationSec,
      };
      job.stopped = generatedClips.length < job.totalClips;
      job.status = "completed";
      job.progressPercent = job.stopped
        ? Math.round((job.completedClips / job.totalClips) * 100)
        : 100;
      job.message = job.stopped
        ? `Đã dừng và lưu ${job.completedClips}/${job.totalClips} câu.`
        : "Dataset đã tạo xong.";
      if (options.shutdownOnComplete && !job.stopped) {
        try {
          scheduleDatasetShutdown(job);
          job.message = `Dataset đã tạo xong. PC sẽ tắt sau ${SHUTDOWN_DELAY_SECONDS} giây.`;
        } catch (shutdownError) {
          job.shutdownError =
            shutdownError instanceof Error
              ? shutdownError.message
              : String(shutdownError);
          job.message = "Dataset đã tạo xong nhưng không thể lên lịch tắt PC.";
          console.error(
            `[Dataset TTS] Could not schedule shutdown for job ${job.id}:`,
            shutdownError,
          );
        }
      }
    } catch (error) {
      job.status = "failed";
      job.segmentStatuses = job.segmentStatuses.map((status) =>
        status === "completed" || status === "waiting" ? status : "failed",
      );
      job.error = error instanceof Error ? error.message : String(error);
      job.message = "Không thể tạo dataset.";
      console.error(`[Dataset TTS] Job ${job.id} failed:`, error);
    } finally {
      try {
        if (pendingPiperResult) await pendingPiperResult;
        if (tempDir) fs.rmSync(tempDir, { recursive: true, force: true });
      } finally {
        pendingPiperResult = undefined;
        preview.paths.length = 0;
        if (
          options.replaceDatasetId &&
          activeDatasetExtensionJobs.get(options.replaceDatasetId) === job.id
        ) {
          activeDatasetExtensionJobs.delete(options.replaceDatasetId);
        }
        job.updatedAt = Date.now();
      }
    }
  })();

  return job;
}

app.get("/api/voice-blend/recipes", (_req: Request, res: Response) => {
  try {
    res.json({ success: true, recipes: readVoiceBlendRecipes() });
  } catch (error) {
    console.error("[VoiceBlend] Failed to read recipes:", error);
    res.status(500).json({ error: "Không thể tải công thức giọng đọc." });
  }
});

app.post("/api/voice-blend/recipes", (req: Request, res: Response) => {
  const { name, sourceVoice, profileId, profileName } = req.body ?? {};
  if (
    typeof name !== "string" ||
    !name.trim() ||
    name.trim().length > 60 ||
    !sourceVoice ||
    typeof sourceVoice.id !== "string" ||
    typeof sourceVoice.modelId !== "string" ||
    !sourceVoice.modelId.trim() ||
    typeof sourceVoice.name !== "string" ||
    !sourceVoice.name.trim() ||
    (sourceVoice.speakerId !== undefined &&
      (typeof sourceVoice.speakerId !== "number" ||
        !Number.isFinite(sourceVoice.speakerId))) ||
    typeof profileId !== "string" ||
    !/^[0-9a-f]{16}$/.test(profileId) ||
    typeof profileName !== "string" ||
    !profileName.trim()
  ) {
    return res.status(400).json({ error: "Thông tin công thức không hợp lệ." });
  }

  try {
    const recipes = readVoiceBlendRecipes();
    const recipe: VoiceBlendRecipe = {
      id: randomUUID(),
      name: name.trim(),
      sourceVoice: {
        id: sourceVoice.id,
        modelId: sourceVoice.modelId.trim(),
        name: sourceVoice.name.trim(),
        ...(typeof sourceVoice.speakerId === "number"
          ? { speakerId: sourceVoice.speakerId }
          : {}),
      },
      profileId,
      profileName: profileName.trim(),
      createdAt: new Date().toISOString(),
    };
    recipes.unshift(recipe);
    writeVoiceBlendRecipes(recipes);
    res.status(201).json({ success: true, recipe });
  } catch (error) {
    console.error("[VoiceBlend] Failed to save recipe:", error);
    res.status(500).json({ error: "Không thể lưu công thức giọng đọc." });
  }
});

app.post("/api/dataset/tts", (req: Request, res: Response) => {
  const {
    segments,
    sourceTextSegments,
    model,
    speakerId,
    voiceName,
    speed = 1,
    clean = false,
    voiceId,
    recipeId,
    replaceDatasetId,
    batchMode = false,
    batchSize = 5,
    shutdownOnComplete = false,
  } = req.body || {};
  if (typeof shutdownOnComplete !== "boolean") {
    return res.status(400).json({
      error: "Trường shutdownOnComplete phải có kiểu boolean.",
    });
  }
  if (typeof batchMode !== "boolean") {
    return res
      .status(400)
      .json({ error: "Trường batchMode phải có kiểu boolean." });
  }
  if (
    batchMode &&
    (typeof batchSize !== "number" ||
      !Number.isInteger(batchSize) ||
      batchSize < 1 ||
      batchSize > 500)
  ) {
    return res.status(400).json({
      error: "Số câu mỗi batch phải là số nguyên từ 1 đến 500.",
    });
  }
  let voiceRecipe: VoiceBlendRecipe | undefined;
  if (recipeId !== undefined) {
    if (typeof recipeId !== "string") {
      return res
        .status(400)
        .json({ error: "Mã công thức giọng không hợp lệ." });
    }
    try {
      voiceRecipe = readVoiceBlendRecipes().find(
        (recipe) => recipe.id === recipeId,
      );
    } catch (error) {
      console.error("[VoiceBlend] Failed to read recipes:", error);
      return res
        .status(500)
        .json({ error: "Không thể tải công thức giọng đọc." });
    }
    if (!voiceRecipe) {
      return res.status(404).json({ error: "Không tìm thấy công thức giọng." });
    }
  }
  const sourceModel = voiceRecipe?.sourceVoice.modelId ?? model;
  const sourceSpeakerId = voiceRecipe
    ? voiceRecipe.sourceVoice.speakerId
    : speakerId;
  if (
    !Array.isArray(segments) ||
    segments.length === 0 ||
    segments.some(
      (segment) =>
        typeof segment !== "string" ||
        segment.trim().length === 0 ||
        segment.length > 5000,
    )
  ) {
    return res.status(400).json({
      error:
        "Dataset cần có các đoạn văn bản hợp lệ (tối đa 5,000 ký tự mỗi đoạn).",
    });
  }
  const completeSourceTextSegments = sourceTextSegments ?? segments;
  if (
    !Array.isArray(completeSourceTextSegments) ||
    completeSourceTextSegments.length === 0 ||
    completeSourceTextSegments.length > 5000 ||
    completeSourceTextSegments.some(
      (segment) =>
        typeof segment !== "string" ||
        segment.trim().length === 0 ||
        segment.length > 5000,
    )
  ) {
    return res.status(400).json({
      error: "Danh sách dataset text không hợp lệ.",
    });
  }
  if (
    completeSourceTextSegments.reduce(
      (total, segment) => total + segment.length,
      0,
    ) > 5_000_000
  ) {
    return res
      .status(413)
      .json({ error: "Dataset text vượt quá giới hạn lưu trữ." });
  }
  if (typeof sourceModel !== "string" || sourceModel.trim().length === 0) {
    return res.status(400).json({ error: "Vui lòng chọn giọng đọc." });
  }
  if (voiceId !== undefined && typeof voiceId !== "string") {
    return res.status(400).json({ error: "Mã giọng đọc không hợp lệ." });
  }
  if (
    replaceDatasetId !== undefined &&
    (typeof replaceDatasetId !== "string" ||
      !/^[a-zA-Z0-9_-]+$/.test(replaceDatasetId))
  ) {
    return res.status(400).json({ error: "Mã dataset không hợp lệ." });
  }
  if (replaceDatasetId && activeDatasetExtensionJobs.has(replaceDatasetId)) {
    return res.status(409).json({
      error: "Dataset này đang được mở rộng trong một tác vụ khác.",
    });
  }
  let clipNumberOffset = 0;
  if (replaceDatasetId) {
    const existingDataset = getDataset(replaceDatasetId);
    if (!existingDataset) {
      return res
        .status(404)
        .json({ error: "Không tìm thấy dataset cần mở rộng." });
    }
    clipNumberOffset = existingDataset.clips.length;
  }
  if (typeof clean !== "boolean") {
    return res
      .status(400)
      .json({ error: "Trường clean phải có kiểu boolean." });
  }
  if (clean && !batchMode && getF5TtsState().worker.status !== "running") {
    return res.status(409).json({
      error:
        "F5 TTS worker chưa chạy. Hãy bật F5 TTS trong thanh điều hướng trước.",
    });
  }
  if (
    typeof speed !== "number" ||
    !Number.isFinite(speed) ||
    (sourceSpeakerId !== undefined && typeof sourceSpeakerId !== "number")
  ) {
    return res.status(400).json({ error: "Thông tin giọng đọc không hợp lệ." });
  }
  const activeDatasetTtsJobs = [...textToSpeechDatasetJobs.values()].filter(
    (activeJob) => activeJob.status === "processing",
  );
  if (activeDatasetTtsJobs.some((activeJob) => activeJob.batchMode)) {
    return res.status(409).json({
      error:
        "Không thể chạy dataset khác khi chế độ Batch đang tự quản lý GPU.",
    });
  }
  if (batchMode && activeDatasetTtsJobs.length > 0) {
    return res.status(409).json({
      error:
        "Hãy đợi các tác vụ dataset đang chạy kết thúc trước khi bật Batch.",
    });
  }
  if (scheduledDatasetShutdownJobId) {
    try {
      cancelScheduledDatasetShutdown();
    } catch (error) {
      return res.status(409).json({
        error:
          error instanceof Error
            ? `Không thể hủy lịch tắt máy trước khi bắt đầu job mới: ${error.message}`
            : "Không thể hủy lịch tắt máy trước khi bắt đầu job mới.",
      });
    }
  }

  const job = startTextToSpeechDatasetJob({
    segments: segments.map((segment: string) => segment.trim()),
    sourceTextSegments: completeSourceTextSegments.map((segment: string) =>
      segment.trim(),
    ),
    model: sourceModel.trim(),
    speakerId: sourceSpeakerId,
    voiceName:
      voiceRecipe?.name ?? (typeof voiceName === "string" ? voiceName : model),
    speed,
    clean,
    voiceRecipe,
    ttsSettings: {
      ...(voiceId ? { voiceId } : {}),
      model: sourceModel.trim(),
      ...(typeof sourceSpeakerId === "number"
        ? { speakerId: sourceSpeakerId }
        : {}),
      speed,
      clean,
      ...(voiceRecipe
        ? {
            voiceRecipe: {
              id: voiceRecipe.id,
              name: voiceRecipe.name,
              profileId: voiceRecipe.profileId,
              profileName: voiceRecipe.profileName,
            },
          }
        : {}),
    },
    replaceDatasetId,
    clipNumberOffset,
    batchMode,
    batchSize: batchMode ? batchSize : 5,
    shutdownOnComplete,
  });
  res
    .status(202)
    .json({ success: true, job: getPublicTextToSpeechDatasetJob(job) });
});

app.get("/api/dataset/tts/:jobId", (req: Request, res: Response) => {
  const job = textToSpeechDatasetJobs.get(req.params.jobId);
  if (!job) {
    return res
      .status(404)
      .json({ error: "Không tìm thấy tác vụ tạo dataset." });
  }
  res.json({ success: true, job: getPublicTextToSpeechDatasetJob(job) });
});

app.get(
  "/api/dataset/tts/:jobId/audio/:clipIndex",
  (req: Request, res: Response) => {
    const job = textToSpeechDatasetJobs.get(req.params.jobId);
    const preview = textToSpeechDatasetPreviewPaths.get(req.params.jobId);
    const clipIndex = Number(req.params.clipIndex);
    if (!job || !preview || !Number.isInteger(clipIndex) || clipIndex < 0) {
      return res.status(404).send("Audio clip không tồn tại.");
    }

    let clipPath: string | undefined = preview.paths[clipIndex];
    if (job.status === "completed" && job.dataset) {
      const dataset = getDataset(job.dataset.id);
      const clip = dataset?.clips[preview.clipNumberOffset + clipIndex];
      clipPath = clip
        ? path.join(
            __dirname,
            "datasets_storage",
            job.dataset.id,
            "wav",
            clip.filename,
          )
        : undefined;
    }
    if (!clipPath || !fs.existsSync(clipPath)) {
      return res.status(404).send("Audio clip chưa sẵn sàng.");
    }

    res.setHeader("Content-Type", "audio/wav");
    fs.createReadStream(clipPath).pipe(res);
  },
);

app.post("/api/dataset/tts/:jobId/stop", (req: Request, res: Response) => {
  const job = textToSpeechDatasetJobs.get(req.params.jobId);
  if (!job) {
    return res
      .status(404)
      .json({ error: "Không tìm thấy tác vụ tạo dataset." });
  }
  if (job.status !== "processing") {
    if (job.status === "completed") {
      return res.json({
        success: true,
        job: getPublicTextToSpeechDatasetJob(job),
      });
    }
    return res.status(409).json({ error: "Tác vụ đã kết thúc." });
  }

  job.stopRequested = true;
  job.message = "Đang hoàn thành câu hiện tại trước khi lưu dataset...";
  job.updatedAt = Date.now();
  res.status(202).json({
    success: true,
    job: getPublicTextToSpeechDatasetJob(job),
  });
});

app.post(
  "/api/dataset/tts/:jobId/cancel-shutdown",
  (req: Request, res: Response) => {
    const job = textToSpeechDatasetJobs.get(req.params.jobId);
    if (!job) {
      return res
        .status(404)
        .json({ error: "Không tìm thấy tác vụ tạo dataset." });
    }
    if (
      !job.shutdownScheduledAt ||
      scheduledDatasetShutdownJobId !== job.id
    ) {
      return res.status(409).json({
        error: "Tác vụ này không có lịch tắt máy đang chờ.",
      });
    }

    try {
      cancelScheduledDatasetShutdown();
      res.json({ success: true, job: getPublicTextToSpeechDatasetJob(job) });
    } catch (error) {
      res.status(500).json({
        error:
          error instanceof Error
            ? `Không thể hủy lịch tắt máy: ${error.message}`
            : "Không thể hủy lịch tắt máy.",
      });
    }
  },
);

app.post("/api/tts/download", async (req: Request, res: Response) => {
  try {
    const {
      text,
      model = DEFAULT_MODEL,
      speakerId,
      speed = 1.0,
      sentenceSilence = 0.2,
      noiseScale = 0.667,
      noiseWScale = 0.8,
      format = "mp3",
      filename,
    } = req.body;

    if (!text || typeof text !== "string" || text.trim().length === 0) {
      return res.status(400).send("Văn bản không hợp lệ.");
    }

    const tts = await getOrLoadModel(model);
    const numSpeed = Math.max(0.5, Math.min(2.0, Number(speed) || 1.0));
    const lengthScale = 1.0 / numSpeed;
    const outputFormat = format === "wav" ? "wav" : "mp3";

    const cleanedText = normalizeVietnameseText(text, {
      normalizeNumbers: req.body.normalizeNumbers !== false,
      customReplacements: req.body.customReplacements,
    });
    const synthesisText = applyVietnameseRPronunciation(
      cleanedText,
      model,
      tts.getConfig().espeakVoice,
    );
    const synthResult = await tts.synthesize(synthesisText, {
      lengthScale,
      speakerId,
      sentenceSilence: Math.max(
        0.0,
        Math.min(2.0, Number(sentenceSilence) || 0.2),
      ),
      noiseScale: Math.max(0.1, Math.min(1.5, Number(noiseScale) || 0.667)),
      noiseWScale: Math.max(0.1, Math.min(1.5, Number(noiseWScale) || 0.8)),
      outputFormat,
      lang: typeof req.body.lang === "string" ? req.body.lang : undefined,
    });

    const audioBuffer = synthResult.audio as Buffer;
    const mimeType = outputFormat === "mp3" ? "audio/mpeg" : "audio/wav";
    const safeFilename =
      filename || `hoaimy-piper-${Date.now()}.${outputFormat}`;

    res.setHeader("Content-Type", mimeType);
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="${safeFilename}"`,
    );
    res.setHeader("Content-Length", audioBuffer.length);
    res.end(audioBuffer);
  } catch (error: any) {
    console.error("[PiperTTS] Download error:", error);
    res.status(500).send("Lỗi khi tải file audio.");
  }
});

// -------------------------------------------------------------
// BGM (BACKGROUND MUSIC / SOUNDSCAPE) ENDPOINTS (100% OFFLINE)
// -------------------------------------------------------------
app.get("/api/bgm/history", (_req: Request, res: Response) => {
  try {
    const list = getBgmHistory();
    res.json({ success: true, tracks: list });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.post("/api/bgm/generate", (req: Request, res: Response) => {
  try {
    const jobId = startBgmGeneration(req.body);
    res.status(202).json({ success: true, jobId });
  } catch (err: any) {
    console.error("[BGM Generate Error]:", err);
    res.status(500).json({ error: err.message || "Lỗi khi tạo nhạc nền." });
  }
});

app.get("/api/bgm/generate/:jobId", (req: Request, res: Response) => {
  const job = getBgmGenerationJob(req.params.jobId);
  if (!job) {
    return res
      .status(404)
      .json({ error: "Không tìm thấy tiến trình tạo nhạc." });
  }
  res.json({ success: true, job });
});

app.delete("/api/bgm/:id", (req: Request, res: Response) => {
  try {
    const ok = deleteBgmTrack(req.params.id);
    if (!ok)
      return res.status(404).json({ error: "Không tìm thấy đoạn nhạc." });
    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// ===== FREELLM API TRANSLATION ROUTES =====

// Initialize FreeLLM on startup
initializeFreeLLMTranslation();

// Get FreeLLM configuration status
app.get(
  "/api/subtitle-translation/freellm/status",
  isLocalSubtitleTranslationRequest,
  (_req: Request, res: Response) => {
    res.json({ success: true, status: getFreeLLMTranslationStatus() });
  },
);

// Translate using FreeLLMAPI (non-streaming, returns JSON directly)
app.post(
  "/api/subtitle-translation/translate/freellm",
  isLocalSubtitleTranslationRequest,
  async (req: Request, res: Response) => {
    const cancellation = new AbortController();
    res.on("close", () => {
      if (!res.writableEnded) cancellation.abort();
    });

    try {
      const {
        cues,
        sourceLanguage,
        targetLanguage,
        genre,
        tone,
        rules,
        systemPrompt,
      } = req.body as {
        cues: Array<{ id: string; text: string }>;
        sourceLanguage: string;
        targetLanguage: string;
        genre?: string;
        tone?: string;
        rules?: string;
        systemPrompt?: string;
      };

      if (!Array.isArray(cues) || cues.length === 0) {
        return res.status(400).json({
          success: false,
          error: "Cần có ít nhất một câu phụ đề để dịch.",
        });
      }
      if (!sourceLanguage || !targetLanguage) {
        return res.status(400).json({
          success: false,
          error: "Thiếu ngôn ngữ nguồn hoặc ngôn ngữ đích.",
        });
      }

      const translations = await translateWithFreeLLM(cues, {
        sourceLanguage,
        targetLanguage,
        genre,
        tone,
        rules,
        customPrompt: systemPrompt,
        signal: cancellation.signal,
      });

      res.json({ success: true, translations });
    } catch (error) {
      if (cancellation.signal.aborted) return;
      res.status(500).json({
        success: false,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  },
);

app.get("/api/story-sound-library", (_req: Request, res: Response) => {
  try {
    const listSoundFiles = (category: keyof typeof STORY_SOUND_FOLDERS) => {
      const directoryPath = path.join(
        STORY_SOUND_LIBRARY_DIR,
        STORY_SOUND_FOLDERS[category],
      );
      fs.mkdirSync(directoryPath, { recursive: true });

      return fs
        .readdirSync(directoryPath, { withFileTypes: true })
        .filter((entry) => {
          const extension = path.extname(entry.name).toLowerCase();
          return (
            entry.isFile() && Object.hasOwn(STORY_SOUND_MIME_TYPES, extension)
          );
        })
        .map((entry) => ({
          name: entry.name,
          sizeBytes: fs.statSync(path.join(directoryPath, entry.name)).size,
          url: `/api/story-sound-library/${category}/${encodeURIComponent(entry.name)}`,
        }))
        .sort((left, right) =>
          left.name.localeCompare(right.name, undefined, {
            sensitivity: "base",
          }),
        );
    };

    res.json({
      music: listSoundFiles("music"),
      sfx: listSoundFiles("sfx"),
    });
  } catch (error: unknown) {
    console.error("[Story Sound Library] Failed to list audio files:", error);
    res.status(500).json({
      error:
        error instanceof Error
          ? error.message
          : "Không thể đọc thư viện audio.",
    });
  }
});

app.get(
  "/api/story-sound-library/:category/:filename",
  (req: Request, res: Response) => {
    const category = req.params.category;
    if (category !== "music" && category !== "sfx") {
      return res.status(404).send("Không tìm thấy loại audio.");
    }

    const requestedFilename = req.params.filename;
    const safeFilename = path.basename(requestedFilename);
    if (safeFilename !== requestedFilename) {
      return res.status(400).send("Tên file audio không hợp lệ.");
    }

    const extension = path.extname(safeFilename).toLowerCase();
    const mimeType = STORY_SOUND_MIME_TYPES[extension];
    if (!mimeType) {
      return res.status(415).send("Định dạng audio không được hỗ trợ.");
    }

    const directoryPath = path.resolve(
      STORY_SOUND_LIBRARY_DIR,
      STORY_SOUND_FOLDERS[category],
    );
    const filePath = path.resolve(directoryPath, safeFilename);
    const relativePath = path.relative(directoryPath, filePath);
    if (relativePath.startsWith("..") || path.isAbsolute(relativePath)) {
      return res.status(400).send("Đường dẫn audio không hợp lệ.");
    }

    if (!fs.existsSync(filePath) || !fs.lstatSync(filePath).isFile()) {
      return res.status(404).send("Không tìm thấy file audio.");
    }

    res.setHeader("Cache-Control", "no-cache");
    streamAudioWithRange(req, res, filePath, mimeType);
  },
);

app.get("/api/bgm/audio/:filename", (req: Request, res: Response) => {
  const safeFilename = path.basename(req.params.filename);
  const filePath = path.join(path.resolve("./bgm_storage"), safeFilename);
  if (!fs.existsSync(filePath)) {
    return res.status(404).send("Tệp audio không tồn tại.");
  }
  const isMp3 = safeFilename.endsWith(".mp3");
  res.setHeader("Content-Type", isMp3 ? "audio/mpeg" : "audio/wav");
  res.setHeader("Cache-Control", "public, max-age=86400");
  fs.createReadStream(filePath).pipe(res);
});

app.get("/api/bgm/download/:filename", (req: Request, res: Response) => {
  const safeFilename = path.basename(req.params.filename);
  const filePath = path.join(path.resolve("./bgm_storage"), safeFilename);
  if (!fs.existsSync(filePath)) {
    return res.status(404).send("Tệp audio không tồn tại.");
  }
  res.download(filePath, safeFilename);
});

// BGM Model Management (On-Demand Download, RAM Monitoring & Storage)
app.get("/api/subtitle-ocr/install/status", (_req: Request, res: Response) => {
  res.json({ success: true, ...getSubtitleOcrInstallStatus() });
});

app.get("/api/subtitle-ocr/worker/status", (_req: Request, res: Response) => {
  res.json({ success: true, worker: getSubtitleOcrWorkerStatus() });
});

app.post("/api/subtitle-ocr/worker/start", (_req: Request, res: Response) => {
  try {
    res.status(202).json({ success: true, worker: startSubtitleOcrWorker() });
  } catch (error) {
    res.status(503).json({
      error:
        error instanceof Error
          ? error.message
          : "Không thể bật OCR thường trực.",
    });
  }
});

app.post("/api/subtitle-ocr/worker/stop", (_req: Request, res: Response) => {
  res.json({ success: true, worker: stopSubtitleOcrWorker() });
});

app.post("/api/subtitle-ocr/install", async (_req: Request, res: Response) => {
  try {
    res.json(await startSubtitleOcrInstall());
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post("/api/subtitle-ocr/install/cancel", (_req: Request, res: Response) => {
  res.json({
    success: cancelSubtitleOcrInstall(),
    status: getSubtitleOcrInstallStatus(),
  });
});

app.get(
  "/api/file-transfer/status",
  isLocalSubtitleTranslationRequest,
  (_req: Request, res: Response) => {
    try {
      res.json({ success: true, status: getFileTransferStatus() });
    } catch (error) {
      res.status(500).json({
        success: false,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  },
);

app.post(
  "/api/file-transfer/session",
  isLocalSubtitleTranslationRequest,
  async (req: Request, res: Response) => {
    try {
      res.json({
        success: true,
        status: await startFileTransferSession(
          req.body?.requiresApproval === true,
        ),
      });
    } catch (error) {
      res.status(500).json({
        success: false,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  },
);

app.put(
  "/api/file-transfer/directory",
  isLocalSubtitleTranslationRequest,
  (req: Request, res: Response) => {
    try {
      res.json({
        success: true,
        status: setReceivedFilesDirectory(req.body?.directory),
      });
    } catch (error) {
      res.status(400).json({
        success: false,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  },
);

app.put(
  "/api/file-transfer/requests/:id",
  isLocalSubtitleTranslationRequest,
  (req: Request, res: Response) => {
    if (typeof req.body?.approved !== "boolean") {
      return res
        .status(400)
        .json({ success: false, error: "Thiếu trạng thái chấp thuận hợp lệ." });
    }
    try {
      res.json({
        success: true,
        status: respondToFileTransferRequest(req.params.id, req.body.approved),
      });
    } catch (error) {
      res.status(409).json({
        success: false,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  },
);

app.delete(
  "/api/file-transfer/session",
  isLocalSubtitleTranslationRequest,
  async (_req: Request, res: Response) => {
    try {
      res.json({ success: true, status: await stopFileTransferSession() });
    } catch (error) {
      res.status(409).json({
        success: false,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  },
);

app.get(
  "/api/gpu-settings",
  isLocalSubtitleTranslationRequest,
  (_req: Request, res: Response) => {
    try {
      res.json({ success: true, settings: getGpuExecutionSettings() });
    } catch (error) {
      res.status(500).json({
        success: false,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  },
);

app.put(
  "/api/gpu-settings",
  isLocalSubtitleTranslationRequest,
  (req: Request, res: Response) => {
    try {
      res.json({ success: true, settings: saveGpuExecutionSettings(req.body) });
    } catch (error) {
      res.status(400).json({
        success: false,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  },
);

app.get(
  "/api/subtitle-translation/state",
  isLocalSubtitleTranslationRequest,
  (_req: Request, res: Response) => {
    res.json({ success: true, state: getSubtitleTranslationState() });
  },
);

app.get(
  "/api/f5-tts/state",
  isLocalSubtitleTranslationRequest,
  (_req: Request, res: Response) => {
    try {
      res.json({
        success: true,
        state: getF5TtsState(),
        batchLocked: isDatasetBatchModeActive(),
      });
    } catch (error) {
      res.status(500).json({
        success: false,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  },
);

app.post(
  "/api/f5-tts/worker",
  isLocalSubtitleTranslationRequest,
  async (req: Request, res: Response) => {
    if (isDatasetBatchModeActive()) {
      return res.status(409).json({
        success: false,
        error: "Batch đang tự quản lý F5-TTS và OpenVoice.",
      });
    }
    if (typeof req.body?.enabled !== "boolean") {
      return res.status(400).json({
        success: false,
        error: "Trường enabled phải có kiểu boolean.",
      });
    }

    try {
      const state = req.body.enabled
        ? startF5TtsWorker()
        : await stopF5TtsWorker();
      res.json({ success: true, state });
    } catch (error) {
      res.status(400).json({
        success: false,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  },
);

app.get(
  "/api/openvoice/state",
  isLocalSubtitleTranslationRequest,
  async (_req: Request, res: Response) => {
    try {
      res.json({
        success: true,
        state: await getOpenVoiceApiState(),
        batchLocked: isDatasetBatchModeActive(),
      });
    } catch (error) {
      res.status(500).json({
        success: false,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  },
);

app.post(
  "/api/openvoice/worker",
  isLocalSubtitleTranslationRequest,
  async (req: Request, res: Response) => {
    if (isDatasetBatchModeActive()) {
      return res.status(409).json({
        success: false,
        error: "Batch đang tự quản lý F5-TTS và OpenVoice.",
      });
    }
    if (typeof req.body?.enabled !== "boolean") {
      return res.status(400).json({
        success: false,
        error: "Trường enabled phải có kiểu boolean.",
      });
    }

    try {
      const state = req.body.enabled
        ? await startOpenVoiceApi()
        : await stopOpenVoiceApi();
      res.json({ success: true, state });
    } catch (error) {
      res.status(400).json({
        success: false,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  },
);

app.post(
  "/api/f5-tts/download",
  isLocalSubtitleTranslationRequest,
  (req: Request, res: Response) => {
    try {
      res.json({
        success: true,
        state: startF5TtsAssetDownload(req.body?.assetId),
      });
    } catch (error) {
      res.status(400).json({
        success: false,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  },
);

app.post(
  "/api/f5-tts/download/cancel",
  isLocalSubtitleTranslationRequest,
  (_req: Request, res: Response) => {
    res.json({ success: true, state: cancelF5TtsAssetDownload() });
  },
);

app.put(
  "/api/subtitle-translation/config",
  isLocalSubtitleTranslationRequest,
  (req: Request, res: Response) => {
    try {
      res.json({
        success: true,
        config: saveSubtitleTranslationConfig(req.body),
      });
    } catch (error) {
      res.status(400).json({
        success: false,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  },
);

app.post(
  "/api/subtitle-translation/download",
  isLocalSubtitleTranslationRequest,
  (req: Request, res: Response) => {
    try {
      res.json(startSubtitleTranslationDownload(req.body?.target));
    } catch (error) {
      res.status(400).json({
        success: false,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  },
);

app.post(
  "/api/subtitle-translation/download/cancel",
  isLocalSubtitleTranslationRequest,
  (_req: Request, res: Response) => {
    res.json({ success: true, state: cancelSubtitleTranslationDownload() });
  },
);

app.delete(
  "/api/subtitle-translation/models/:id",
  isLocalSubtitleTranslationRequest,
  (req: Request, res: Response) => {
    try {
      res.json({
        success: true,
        state: deleteSubtitleTranslationModel(req.params.id),
      });
    } catch (error) {
      res.status(400).json({
        success: false,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  },
);

app.post(
  "/api/subtitle-translation/engine/start",
  isLocalSubtitleTranslationRequest,
  async (_req: Request, res: Response) => {
    try {
      res.json({
        success: true,
        state: await startSubtitleTranslationEngine(),
      });
    } catch (error) {
      res.status(500).json({
        success: false,
        error: error instanceof Error ? error.message : String(error),
        state: getSubtitleTranslationState(),
      });
    }
  },
);

app.post(
  "/api/subtitle-translation/engine/stop",
  isLocalSubtitleTranslationRequest,
  async (_req: Request, res: Response) => {
    try {
      res.json({ success: true, state: await stopSubtitleTranslationEngine() });
    } catch (error) {
      res.status(500).json({
        success: false,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  },
);

app.get(
  "/api/subtitle-translation/prompt",
  isLocalSubtitleTranslationRequest,
  (_req: Request, res: Response) => {
    res.json({ success: true, prompt: getSubtitleTranslationPrompt() });
  },
);

app.post(
  "/api/subtitle-translation/translate",
  isLocalSubtitleTranslationRequest,
  async (req: Request, res: Response) => {
    const cancellation = new AbortController();
    res.on("close", () => {
      if (!res.writableEnded) cancellation.abort();
    });
    res.status(200).set({
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    });
    res.flushHeaders();
    const sendEvent = (event: object) => {
      if (!cancellation.signal.aborted && !res.destroyed)
        res.write(`data: ${JSON.stringify(event)}\n\n`);
    };
    try {
      const translations = await translateSubtitleCues(
        req.body?.cues,
        req.body?.systemPrompt,
        cancellation.signal,
        (translation) => sendEvent({ type: "translation", ...translation }),
        req.body?.translationStyle,
      );
      sendEvent({ type: "complete", count: translations.length });
      res.end();
    } catch (error) {
      if (cancellation.signal.aborted) return;
      sendEvent({
        type: "error",
        error: error instanceof Error ? error.message : String(error),
      });
      res.end();
    }
  },
);

// ===== GEMINI TRANSLATION API ROUTES =====

// Initialize Gemini on startup
initializeGeminiTranslation();

// Get Gemini configuration status
app.get(
  "/api/subtitle-translation/gemini/status",
  isLocalSubtitleTranslationRequest,
  (_req: Request, res: Response) => {
    res.json({ success: true, status: getGeminiTranslationStatus() });
  },
);

// Translate using Gemini API (non-streaming, returns JSON directly)
app.post(
  "/api/subtitle-translation/translate/gemini",
  isLocalSubtitleTranslationRequest,
  async (req: Request, res: Response) => {
    const cancellation = new AbortController();
    res.on("close", () => {
      if (!res.writableEnded) cancellation.abort();
    });

    try {
      const {
        cues,
        sourceLanguage,
        targetLanguage,
        genre,
        tone,
        rules,
        systemPrompt, // custom prompt override
      } = req.body as {
        cues: Array<{ id: string; text: string }>;
        sourceLanguage: string;
        targetLanguage: string;
        genre?: string;
        tone?: string;
        rules?: string;
        systemPrompt?: string;
      };

      if (!Array.isArray(cues) || cues.length === 0) {
        return res.status(400).json({
          success: false,
          error: "Cần có ít nhất một câu phụ đề để dịch.",
        });
      }
      if (!sourceLanguage || !targetLanguage) {
        return res.status(400).json({
          success: false,
          error: "Thiếu ngôn ngữ nguồn hoặc ngôn ngữ đích.",
        });
      }

      const translations = await translateWithGemini(cues, {
        sourceLanguage,
        targetLanguage,
        genre,
        tone,
        rules,
        customPrompt: systemPrompt,
        signal: cancellation.signal,
      });

      res.json({ success: true, translations });
    } catch (error) {
      if (cancellation.signal.aborted) return;
      res.status(500).json({
        success: false,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  },
);

// Translate using Gemini API with SSE streaming (compatible with existing frontend)
app.post(
  "/api/subtitle-translation/translate/gemini/stream",
  isLocalSubtitleTranslationRequest,
  async (req: Request, res: Response) => {
    const cancellation = new AbortController();
    res.on("close", () => {
      if (!res.writableEnded) cancellation.abort();
    });
    res.status(200).set({
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    });
    res.flushHeaders();
    const sendEvent = (event: object) => {
      if (!cancellation.signal.aborted && !res.destroyed)
        res.write(`data: ${JSON.stringify(event)}\n\n`);
    };

    try {
      const {
        cues,
        sourceLanguage,
        targetLanguage,
        genre,
        tone,
        rules,
        systemPrompt,
      } = req.body as {
        cues: Array<{ id: string; text: string }>;
        sourceLanguage: string;
        targetLanguage: string;
        genre?: string;
        tone?: string;
        rules?: string;
        systemPrompt?: string;
      };

      if (!Array.isArray(cues) || cues.length === 0) {
        sendEvent({
          type: "error",
          error: "Cần có ít nhất một câu phụ đề để dịch.",
        });
        res.end();
        return;
      }
      if (!sourceLanguage || !targetLanguage) {
        sendEvent({
          type: "error",
          error: "Thiếu ngôn ngữ nguồn hoặc ngôn ngữ đích.",
        });
        res.end();
        return;
      }

      // Use the streaming function
      for await (const event of translateWithGeminiStream(cues, {
        sourceLanguage,
        targetLanguage,
        genre,
        tone,
        rules,
        customPrompt: systemPrompt,
        signal: cancellation.signal,
      })) {
        if (cancellation.signal.aborted) break;
        sendEvent(event);
      }
      res.end();
    } catch (error) {
      if (cancellation.signal.aborted) return;
      sendEvent({
        type: "error",
        error: error instanceof Error ? error.message : String(error),
      });
      res.end();
    }
  },
);

app.post("/api/subtitle-ocr/jobs", async (req: Request, res: Response) => {
  const declaredBytes = Number(req.headers["content-length"]);
  const maxBytes = getSubtitleOcrMaxUploadBytes();
  if (Number.isFinite(declaredBytes) && declaredBytes > maxBytes) {
    return res
      .status(413)
      .json({ error: "Video vượt quá giới hạn tải lên 4 GB." });
  }
  const queryText = (key: string, fallback = "") =>
    typeof req.query[key] === "string"
      ? String(req.query[key]).trim()
      : fallback;
  const parseTime = (input: string): number | null => {
    if (!input) return null;
    const parts = input.split(":").map(Number);
    if (
      parts.some((part) => !Number.isFinite(part) || part < 0) ||
      parts.length > 3
    )
      return Number.NaN;
    return parts.length === 3
      ? parts[0] * 3600 + parts[1] * 60 + parts[2]
      : parts[0] * 60 + (parts[1] || 0);
  };
  const timeStart = parseTime(queryText("timeStart", "0:00")) ?? 0;
  const parsedEnd = parseTime(queryText("timeEnd"));
  const timeEnd = parsedEnd;
  if (
    !Number.isFinite(timeStart) ||
    (timeEnd !== null && (!Number.isFinite(timeEnd) || timeEnd <= timeStart))
  ) {
    return res
      .status(400)
      .json({ error: "Thời gian bắt đầu/kết thúc không hợp lệ." });
  }
  const confidenceValue = Number(queryText("confidence", "75"));
  const confidence = Math.max(
    0,
    Math.min(100, Number.isFinite(confidenceValue) ? confidenceValue : 75),
  );
  const zone = (key: string, fallback: string) =>
    ["lower", "center", "upper"].includes(queryText(key))
      ? (queryText(key) as "lower" | "center" | "upper")
      : (fallback as "lower" | "center" | "upper");
  const alignment = (key: string) => {
    const valid = [
      "bottom-left",
      "bottom-center",
      "bottom-right",
      "middle-left",
      "middle-center",
      "middle-right",
      "top-left",
      "top-center",
      "top-right",
    ];
    const value = queryText(key, "bottom-center");
    return valid.includes(value) ? value : "bottom-center";
  };
  const numberOption = (
    key: string,
    fallback: number,
    min: number,
    max: number,
  ) => {
    const value = Number(queryText(key));
    return Math.max(
      min,
      Math.min(max, Number.isFinite(value) ? value : fallback),
    );
  };
  const optionalThreshold = queryText("brightnessThreshold")
    ? numberOption("brightnessThreshold", 0, 0, 255)
    : null;
  const optionalCoordinate = (key: string) =>
    queryText(key) ? numberOption(key, 0, 0, 100000) : null;
  const options = {
    timeStart,
    timeEnd,
    confidence,
    similarity: numberOption("similarity", 80, 0, 100),
    maxMergeGap: numberOption("maxMergeGap", 0.6, 0, 30),
    brightnessThreshold: optionalThreshold,
    ssimThreshold: numberOption("ssimThreshold", 92, 0, 100),
    maxImageWidth: numberOption("maxImageWidth", 720, 0, 7680),
    framesToSkip: numberOption("framesToSkip", 1, 0, 300),
    minimumDuration: numberOption("minimumDuration", 0.2, 0, 60),
    useFullFrame: queryText("useFullFrame") === "true",
    useDualZone: queryText("useDualZone") === "true",
    zone1: zone("zone1", "lower"),
    zone2: zone("zone2", "center"),
    cropX: optionalCoordinate("cropX"),
    cropY: optionalCoordinate("cropY"),
    cropWidth: optionalCoordinate("cropWidth"),
    cropHeight: optionalCoordinate("cropHeight"),
    alignment1: alignment("alignment1"),
    alignment2: alignment("alignment2"),
    angleClassification: queryText("angleClassification") === "true",
    normalizeTraditional: queryText("normalizeTraditional") === "true",
    cpuThreads: numberOption("cpuThreads", 8, 1, 32),
    useGpu: queryText("useGpu") !== "false",
  };
  const jobId = randomUUID();
  const uploadDir = fs.mkdtempSync(path.join(os.tmpdir(), "subtitle-ocr-job-"));
  const requestedName =
    typeof req.query.filename === "string"
      ? path.basename(req.query.filename)
      : "video.mp4";
  const extension =
    path
      .extname(requestedName)
      .replace(/[^.a-zA-Z0-9]/g, "")
      .slice(0, 12) || ".video";
  const videoPath = path.join(uploadDir, `source${extension}`);
  let receivedBytes = 0;
  const sizeLimiter = new Transform({
    transform(chunk: Buffer, _encoding, callback) {
      receivedBytes += chunk.length;
      if (receivedBytes > maxBytes) callback(new Error("UPLOAD_TOO_LARGE"));
      else callback(null, chunk);
    },
  });
  try {
    await pipeline(
      req,
      sizeLimiter,
      fs.createWriteStream(videoPath, { flags: "wx" }),
    );
    if (receivedBytes < 1024)
      throw new Error("Video tải lên không hợp lệ hoặc quá nhỏ.");
    const job = createSubtitleOcrJob(jobId, videoPath, options);
    res.status(202).json({ success: true, job });
  } catch (err: any) {
    try {
      fs.rmSync(uploadDir, { recursive: true, force: true });
    } catch {
      /* best effort */
    }
    const tooLarge = err.message === "UPLOAD_TOO_LARGE";
    res.status(tooLarge ? 413 : 400).json({
      error: tooLarge ? "Video vượt quá giới hạn tải lên 4 GB." : err.message,
    });
  }
});

app.post(
  "/api/video-dubbing/jobs/:jobId/character-card-reference-scan",
  (req: Request, res: Response) => {
    const { jobId } = req.params;
    if (!videoDubbingManager.isValidJobId(jobId)) {
      return res.status(400).json({ error: "ID video không hợp lệ." });
    }
    const job = videoDubbingManager.getJob(jobId);
    let videoPath: string | null;
    try {
      videoPath = videoDubbingManager.getSourceVideoPath(jobId);
    } catch (error) {
      console.error(
        "[VideoDubbing] Không thể xác minh video cho quét ảnh mẫu:",
        error,
      );
      return res
        .status(500)
        .json({ error: "Không thể truy cập video nguồn để quét ảnh mẫu." });
    }
    if (!job || !videoPath || !job.metadata) {
      return res.status(404).json({ error: "Video nguồn chưa sẵn sàng." });
    }

    const region = req.body?.region;
    const coordinates = [
      region?.left,
      region?.top,
      region?.width,
      region?.height,
    ].map(Number);
    const framesToSkip = Number(req.body?.framesToSkip);
    const similarityThreshold = Number(req.body?.similarityThreshold);
    const referenceImage = req.body?.referenceImage;
    if (
      typeof referenceImage !== "string" ||
      referenceImage.length > 12 * 1024 * 1024 ||
      !/^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(
        referenceImage,
      ) ||
      !Number.isSafeInteger(framesToSkip) ||
      framesToSkip < 0 ||
      framesToSkip > 10000 ||
      !Number.isFinite(similarityThreshold) ||
      similarityThreshold < 0.3 ||
      similarityThreshold > 0.99 ||
      !coordinates.every(Number.isFinite) ||
      coordinates[0] < 0 ||
      coordinates[1] < 0 ||
      coordinates[2] <= 0 ||
      coordinates[3] <= 0 ||
      coordinates[0] + coordinates[2] > 1 ||
      coordinates[1] + coordinates[3] > 1
    ) {
      return res.status(400).json({
        error: "Ảnh mẫu, vùng quét hoặc thông số so khớp không hợp lệ.",
      });
    }

    const options: CharacterCardReferenceScanOptions = {
      referenceImage,
      region: {
        left: coordinates[0],
        top: coordinates[1],
        width: coordinates[2],
        height: coordinates[3],
      },
      framesToSkip,
      similarityThreshold,
    };
    try {
      return res.status(202).json({
        success: true,
        job: createCharacterCardReferenceScanJob(
          randomUUID(),
          videoPath,
          options,
        ),
      });
    } catch (error) {
      console.error(
        "[VideoDubbing] Không thể bắt đầu quét ảnh mẫu card:",
        error,
      );
      return res.status(503).json({
        error:
          error instanceof Error
            ? error.message
            : "Không thể bắt đầu quét ảnh mẫu.",
      });
    }
  },
);

app.get(
  "/api/video-dubbing/character-card-reference-scans/:scanId",
  (req: Request, res: Response) => {
    const scan = getCharacterCardReferenceScanJob(req.params.scanId);
    if (!scan)
      return res
        .status(404)
        .json({ error: "Không tìm thấy lần quét ảnh mẫu." });
    res.json({ success: true, job: scan });
  },
);

app.post(
  "/api/video-dubbing/character-card-reference-scans/:scanId/cancel",
  (req: Request, res: Response) => {
    const scan = getCharacterCardReferenceScanJob(req.params.scanId);
    if (!scan)
      return res
        .status(404)
        .json({ error: "Không tìm thấy lần quét ảnh mẫu." });
    res.json({
      success: cancelCharacterCardReferenceScanJob(req.params.scanId),
      job: getCharacterCardReferenceScanJob(req.params.scanId),
    });
  },
);

app.get("/api/subtitle-ocr/jobs/:jobId", (req: Request, res: Response) => {
  const job = getSubtitleOcrJob(req.params.jobId);
  if (!job)
    return res.status(404).json({ error: "Không tìm thấy tác vụ OCR." });
  res.json({ success: true, job });
});

app.post(
  "/api/subtitle-ocr/jobs/:jobId/cancel",
  (req: Request, res: Response) => {
    const job = getSubtitleOcrJob(req.params.jobId);
    if (!job)
      return res.status(404).json({ error: "Không tìm thấy tác vụ OCR." });
    res.json({
      success: cancelSubtitleOcrJob(req.params.jobId),
      job: getSubtitleOcrJob(req.params.jobId),
    });
  },
);

app.get("/api/bgm/models/status", (_req: Request, res: Response) => {
  try {
    const status = getBgmSystemStatus();
    res.json({ success: true, ...status });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.post("/api/bgm/models/:id/download", (req: Request, res: Response) => {
  try {
    const result = startModelDownload(req.params.id);
    res.json(result);
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post("/api/bgm/models/:id/cancel", (req: Request, res: Response) => {
  try {
    const ok = cancelModelDownload(req.params.id);
    res.json({ success: ok });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.delete("/api/bgm/models/:id", (req: Request, res: Response) => {
  try {
    const ok = deleteBgmModel(req.params.id);
    res.json({ success: ok });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// -------------------------------------------------------------
// SUPERTONIC 3 (ONNX MULTILINGUAL TTS) MODEL & VOICE SETUP ENDPOINTS
// -------------------------------------------------------------
app.get("/api/supertonic/status", (_req: Request, res: Response) => {
  try {
    res.json({ success: true, ...getSupertonicStatus() });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post("/api/supertonic/download/core", (_req: Request, res: Response) => {
  try {
    res.json(startSupertonicCoreDownload());
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post("/api/supertonic/download/all", (_req: Request, res: Response) => {
  try {
    res.json(startSupertonicAllDownload());
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post(
  "/api/supertonic/voices/:voiceKey/download",
  (req: Request, res: Response) => {
    try {
      res.json(startSupertonicVoiceDownload(req.params.voiceKey));
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  },
);

app.post("/api/supertonic/download/cancel", (_req: Request, res: Response) => {
  try {
    const ok = cancelSupertonicDownload();
    res.json({ success: ok });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.delete("/api/supertonic/core", (_req: Request, res: Response) => {
  try {
    const ok = deleteSupertonicCore();
    res.json({ success: ok });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.delete(
  "/api/supertonic/voices/:voiceKey",
  (req: Request, res: Response) => {
    try {
      const ok = deleteSupertonicVoice(req.params.voiceKey);
      res.json({ success: ok });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  },
);

async function startServer() {
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, "dist");
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get("*", (req: Request, res: Response) => {
        res.sendFile(path.resolve(distPath, "index.html"));
      });
    } else {
      console.warn(
        "[Server] Thư mục dist chưa tồn tại. Đang fallback phục vụ Vite middleware...",
      );
      const vite = await createViteServer({
        server: { middlewareMode: true },
        appType: "spa",
      });
      app.use(vite.middlewares);
    }
  }

  loadAllStoriesFromDisk();

  const onListening = () => {
    console.log(
      `\n==================================================================`,
    );
    console.log(`  PIPER TTS STUDIO - MÁY CHỦ SẴN SÀNG`);
    console.log(`  Truy cập ứng dụng tại: http://localhost:${PORT}`);
    void Promise.all([checkFfmpegAvailable(), checkEspeakAvailable()]).then(
      ([ffmpegAvailable, espeakAvailable]) => {
        if (ffmpegAvailable) {
          console.log(`  [FFmpeg] FFmpeg đã được kích hoạt thành công.`);
        } else {
          console.log(
            `  [FFmpeg] CẢNH BÁO: Chưa tìm thấy FFmpeg trong PATH hoặc thư mục gốc.`,
          );
          console.log(
            `  (Để nén sang MP3 và tăng tốc đọc atempo, vui lòng cài đặt FFmpeg)`,
          );
        }
        if (espeakAvailable) {
          console.log(
            `  [eSpeak NG] eSpeak NG đã sẵn sàng: Xử lý ngữ âm tiếng Việt đầy đủ thanh điệu và dấu câu.`,
          );
        } else {
          console.log(
            `  [eSpeak NG] CẢNH BÁO: Chưa tìm thấy eSpeak NG trong PATH hoặc Program Files.`,
          );
          console.log(
            `  (Để PiperTTS phát âm chuẩn tiếng Việt có dấu, vui lòng cài eSpeak NG)`,
          );
        }
      },
    );
    console.log(
      `==================================================================\n`,
    );

    if (
      process.env.OPEN_BROWSER === "1" ||
      process.env.AUTO_OPEN_BROWSER === "1"
    ) {
      const url = `http://localhost:${PORT}`;
      console.log(`[AutoBrowser] Đang mở trình duyệt: ${url}`);
      const startCmd =
        process.platform === "win32"
          ? `start "" "${url}"`
          : process.platform === "darwin"
            ? `open "${url}"`
            : `xdg-open "${url}"`;
      exec(startCmd, () => {});
    }
  };
  const host = process.env.HOST;
  const server = host
    ? app.listen(PORT, host, onListening)
    : app.listen(PORT, onListening);
}

startServer().catch((err) => {
  console.error("Failed to start server:", err);
});
