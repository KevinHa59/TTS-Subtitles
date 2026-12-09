import express, { type Request, type Response, type Router } from "express";
import multer, { type Multer } from "multer";
import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { DEFAULT_MODEL } from "../utils/voice-catalog";
import { getF5TtsState } from "../utils/f5TtsManager";
import {
  appendStoryEditorFrameChunk,
  cancelStoryEditorExport,
  clearStoryEditorExports,
  createStoryEditorFrameUpload,
  finishStoryEditorFrameUpload,
  startStoryEditorAudioExport,
  startStoryEditorVideoExport,
  storyEditorExportJobs,
  type StoryEditorAudioFormat,
  type StoryEditorExportJob,
} from "../server/pages/Story/storyEditorExporter";
import { renderTimelineMasterAudio } from "../server/pages/Story/timelineAudioMixer";
import {
  startStoryVideoExport,
  videoExportJobs,
} from "../server/pages/Story/storyVideoExporter";
import {
  remapStoryParagraphAudioFiles,
  resolveStoryParagraphAudioIndex,
} from "../server/pages/Story/storyParagraphAudioFiles";
import { cloneStoryVideoEditorSettings } from "../server/pages/Story/storyChapterSettings";
import {
  cloneStoryVideoEditorProfiles,
  createStoryVideoEditorTemplate,
  createTemplateStoryVideoEditorProfile,
  getStoryChapterVideoEditorSettings,
} from "../server/pages/Story/storyVideoEditorTemplates";
import type {
  Story,
  StoryChapter,
  StoryLogEntry,
  StoryParagraph,
  StoryProgress,
  StoryVideoEditorProfile,
  StoryVideoEditorProfiles,
  StoryVideoEditorRatio,
  StoryVideoEditorSettings,
} from "../src/types/story";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const STORY_SOUND_LIBRARY_DIR = path.resolve(__dirname, "..", "bgm_storage");
const STORY_SOUND_FOLDERS = {
  music: "music",
  sfx: "sfx",
  soundtrack: "soundtrack",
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

export interface StoryJob extends Omit<Story, "progress" | "logs"> {
  progress: StoryProgress;
  logs: Array<StoryLogEntry & { id: string }>;
}

function isStoryVideoEditorRatio(value: string): value is StoryVideoEditorRatio {
  return value === "16:9" || value === "9:16";
}

function isStoryVideoEditorProfile(
  value: unknown,
  ratio: StoryVideoEditorRatio,
  storyId: string,
  isSettings: (value: unknown, storyId: string) => value is StoryVideoEditorSettings,
): value is StoryVideoEditorProfile {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const profile = value as Record<string, unknown>;
  if (profile.mode === "local") {
    return (
      isSettings(profile.settings, storyId) &&
      profile.settings.previewRatio === ratio
    );
  }
  if (profile.mode !== "template") return false;
  const textContent = profile.textContent;
  if (
    !textContent ||
    typeof textContent !== "object" ||
    Array.isArray(textContent)
  ) {
    return false;
  }
  return Object.entries(textContent as Record<string, unknown>).every(
    ([layerId, text]) =>
      layerId.length > 0 && typeof text === "string" && text.length <= 10000,
  );
}

function isStoryVideoEditorProfiles(
  value: unknown,
  storyId: string,
  isSettings: (value: unknown, storyId: string) => value is StoryVideoEditorSettings,
): value is StoryVideoEditorProfiles {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  return Object.entries(value).every(
    ([ratio, profile]) =>
      isStoryVideoEditorRatio(ratio) &&
      isStoryVideoEditorProfile(profile, ratio, storyId, isSettings),
  );
}

function isStoryVideoEditorTemplates(
  value: unknown,
  storyId: string,
  isSettings: (value: unknown, storyId: string) => value is StoryVideoEditorSettings,
): value is Partial<Record<StoryVideoEditorRatio, StoryVideoEditorSettings>> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  return Object.entries(value).every(
    ([ratio, settings]) =>
      isStoryVideoEditorRatio(ratio) &&
      isSettings(settings, storyId) &&
      settings.previewRatio === ratio,
  );
}

interface StoryTtsModel {
  getConfig(): { espeakVoice?: string };
  synthesize(
    text: string,
    options?: {
      outputFormat?: "wav";
      lengthScale?: number;
      speakerId?: number;
    },
  ): Promise<{ audio: Buffer }>;
}

export interface StoryRouteDependencies {
  activeTimelineMasterAudioRenders: Set<string>;
  addStoryLog: (
    story: StoryJob,
    level: "INFO" | "SUCCESS" | "WARNING" | "ERROR",
    message: string,
  ) => void;
  applyStoryChapter: (story: StoryJob, chapter: StoryChapter) => void;
  applyVietnameseRPronunciation: (
    text: string,
    modelId: string,
    espeakVoice: string,
  ) => string;
  broadcastStoryEvent: (
    jobId: string,
    eventName: string,
    data: unknown,
  ) => void;
  checkFfmpegAvailable: () => Promise<boolean>;
  clearStoryMasterFiles: (story: StoryJob) => void;
  clearTimelineMasterAudio: (story: StoryJob) => void;
  ensureStoryChapters: (story: StoryJob) => boolean;
  getAudioDuration: (filePath: string) => number;
  getOrLoadModel: (modelId: string) => Promise<StoryTtsModel>;
  getStoryChapter: (
    story: StoryJob,
    chapterId?: string,
  ) => StoryChapter | undefined;
  getStoryChapterAudioDirectory: (
    story: StoryJob,
    chapterId?: string,
  ) => string;
  getTimelineMasterAudioPath: (storyId: string, chapterId?: string) => string;
  isDatasetBatchModeActive: () => boolean;
  isStoryVideoEditorSettings: (
    value: unknown,
    storyId: string,
  ) => value is StoryVideoEditorSettings;
  mergeStoryParagraphsToMaster: (story: StoryJob) => Promise<boolean>;
  normalizeVietnameseText: (
    input: string,
    options?: {
      normalizeNumbers?: boolean;
      customReplacements?: { from: string; to: string }[];
    },
  ) => string;
  reconcileStoryParagraphAudio: (story: StoryJob) => boolean;
  resolveFfmpegPath: () => string;
  runStoryProcessor: (
    story: StoryJob,
    clean?: boolean,
    selectedParagraphIds?: string[],
  ) => Promise<void>;
  saveStoryToDisk: (story: StoryJob) => boolean;
  shouldUseGpu: () => boolean;
  storyEditorExportUpload: Multer;
  storyHasActiveAudioWork: (story: StoryJob) => boolean;
  storyJobs: Map<string, StoryJob>;
  storyParagraphHasSavedAudio: (
    story: StoryJob,
    paragraph: StoryParagraph,
  ) => boolean;
  storySseClients: Map<string, Set<Response>>;
  storyStopRequests: Set<string>;
  storyVideoBackgroundContentTypes: Map<string, string>;
  storiesDirectory: string;
  streamAudioWithRange: (
    req: Request,
    res: Response,
    filePath: string,
    mimeType: string,
    downloadFilename?: string,
  ) => void;
  syncActiveStoryChapter: (story: StoryJob) => void;
  synthesizeSingleStoryParagraph: (
    story: StoryJob,
    paragraph: StoryParagraph,
    clean?: boolean,
  ) => Promise<void>;
}

export function createStoryRouter(
  dependencies: StoryRouteDependencies,
): Router {
  const {
    activeTimelineMasterAudioRenders,
    addStoryLog,
    applyStoryChapter,
    applyVietnameseRPronunciation,
    broadcastStoryEvent,
    checkFfmpegAvailable,
    clearStoryMasterFiles,
    clearTimelineMasterAudio,
    ensureStoryChapters,
    getAudioDuration,
    getOrLoadModel,
    getStoryChapter,
    getStoryChapterAudioDirectory,
    getTimelineMasterAudioPath,
    isDatasetBatchModeActive,
    isStoryVideoEditorSettings,
    mergeStoryParagraphsToMaster,
    normalizeVietnameseText,
    reconcileStoryParagraphAudio,
    resolveFfmpegPath,
    runStoryProcessor,
    saveStoryToDisk,
    shouldUseGpu,
    storyEditorExportUpload,
    storyHasActiveAudioWork,
    storyJobs,
    storyParagraphHasSavedAudio,
    storySseClients,
    storyStopRequests,
    storyVideoBackgroundContentTypes,
    storiesDirectory: STORIES_DIR,
    streamAudioWithRange,
    syncActiveStoryChapter,
    synthesizeSingleStoryParagraph,
  } = dependencies;
  const router = express.Router();

  router.get(
    "/stories/:storyId/video-background/:storageKey",
    (req: Request, res: Response) => {
      const story = storyJobs.get(req.params.storyId);
      const storageKey = req.params.storageKey;
      if (!story || !/^[0-9a-f-]{36}\.(jpg|png|webp|gif)$/i.test(storageKey)) {
        return res
          .status(404)
          .json({ error: "Không tìm thấy ảnh nền của dự án." });
      }
      const extension = storageKey.slice(storageKey.lastIndexOf(".") + 1);
      const mimeType = [...storyVideoBackgroundContentTypes.entries()].find(
        ([, supportedExtension]) => supportedExtension === extension,
      )?.[0];
      if (!mimeType) {
        return res
          .status(404)
          .json({ error: "Không tìm thấy ảnh nền của dự án." });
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

  router.put(
    "/stories/:storyId/video-background",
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
        return res
          .status(415)
          .json({ error: "Định dạng ảnh nền không hỗ trợ." });
      }
      if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
        return res
          .status(400)
          .json({ error: "Tệp ảnh nền trống hoặc không hợp lệ." });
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
        return res
          .status(415)
          .json({ error: "Định dạng ảnh nền không hỗ trợ." });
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

  router.get("/stories", (req: Request, res: Response) => {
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
  router.get("/stories/:storyId", (req: Request, res: Response) => {
    const story = storyJobs.get(req.params.storyId);
    if (!story)
      return res.status(404).json({ error: "Không tìm thấy truyện." });
    const chaptersChanged = ensureStoryChapters(story);
    const audioChanged =
      story.status !== "running" && reconcileStoryParagraphAudio(story);
    if (chaptersChanged || audioChanged) {
      saveStoryToDisk(story);
    }
    res.json(story);
  });

  router.post("/stories/:storyId/chapters", (req: Request, res: Response) => {
    const story = storyJobs.get(req.params.storyId);
    if (!story)
      return res.status(404).json({ error: "Không tìm thấy truyện." });
    if (storyHasActiveAudioWork(story)) {
      return res.status(409).json({
        error:
          "Hãy đợi các tác vụ audio hiện tại hoàn tất trước khi tạo chương.",
      });
    }

    const title =
      typeof req.body?.title === "string" ? req.body.title.trim() : "";
    if (!title || title.length > 255) {
      return res.status(400).json({ error: "Tên chương không hợp lệ." });
    }

    ensureStoryChapters(story);
    syncActiveStoryChapter(story);
    const number =
      Math.max(0, ...(story.chapters ?? []).map((chapter) => chapter.number)) +
      1;
    const chapter: StoryChapter = {
      id: randomUUID(),
      number,
      title,
      rawContent: "",
      paragraphs: [],
      timelineCues: [],
      musicTracks: [],
      videoEditorSettings: cloneStoryVideoEditorSettings(
        story.videoEditorSettings,
      ),
      videoEditorProfiles: cloneStoryVideoEditorProfiles(
        story.videoEditorProfiles,
      ),
    };
    story.chapters!.push(chapter);
    applyStoryChapter(story, chapter);
    clearStoryMasterFiles(story);
    story.updatedAt = new Date().toISOString();
    saveStoryToDisk(story);
    broadcastStoryEvent(story.id, "story_state", story);
    res.json(story);
  });

  router.post(
    "/stories/:storyId/video-editor-template/:ratio/:action",
    (req: Request, res: Response) => {
      const story = storyJobs.get(req.params.storyId);
      if (!story) {
        return res.status(404).json({ error: "Không tìm thấy truyện." });
      }
      const ratio = req.params.ratio;
      const action = req.params.action;
      if (
        !isStoryVideoEditorRatio(ratio) ||
        !["save", "sync", "sync-all"].includes(action)
      ) {
        return res.status(404).json({ error: "Thao tác template không hợp lệ." });
      }
      ensureStoryChapters(story);
      const template = story.videoEditorTemplates?.[ratio];
      if (action === "save") {
        const settings = req.body?.settings;
        if (
          !isStoryVideoEditorSettings(settings, story.id) ||
          settings.previewRatio !== ratio
        ) {
          return res
            .status(400)
            .json({ error: "Cài đặt template không hợp lệ." });
        }
        story.videoEditorTemplates = {
          ...story.videoEditorTemplates,
          [ratio]: createStoryVideoEditorTemplate(settings),
        };
      } else {
        if (!template) {
          return res
            .status(409)
            .json({ error: `Chưa có template ${ratio} để đồng bộ.` });
        }
        const activeChapter = getStoryChapter(story);
        if (!activeChapter) {
          return res.status(409).json({ error: "Chưa chọn chương." });
        }

        const getSettings = (chapter: StoryChapter) =>
          getStoryChapterVideoEditorSettings(
            chapter,
            ratio,
            story.videoEditorTemplates ?? {},
            chapter.id === story.activeChapterId &&
              story.videoEditorSettings?.previewRatio === ratio
              ? story.videoEditorSettings
              : undefined,
          );
        const chapters =
          action === "sync-all" ? story.chapters ?? [] : [activeChapter];
        for (const chapter of chapters) {
          const settings = getSettings(chapter);
          if (!settings) continue;
          chapter.videoEditorProfiles = cloneStoryVideoEditorProfiles(
            chapter.videoEditorProfiles,
          ) ?? {};
          chapter.videoEditorProfiles[ratio] =
            createTemplateStoryVideoEditorProfile(settings);
        }
        applyStoryChapter(story, activeChapter);
      }

      story.updatedAt = new Date().toISOString();
      saveStoryToDisk(story);
      broadcastStoryEvent(story.id, "story_state", story);
      return res.json(story);
    },
  );

  router.post(
    "/stories/:storyId/chapters/:chapterId/activate",
    (req: Request, res: Response) => {
      const story = storyJobs.get(req.params.storyId);
      if (!story) {
        return res.status(404).json({ error: "Không tìm thấy truyện." });
      }
      if (storyHasActiveAudioWork(story)) {
        return res.status(409).json({
          error:
            "Hãy đợi các tác vụ audio hiện tại hoàn tất trước khi đổi chương.",
        });
      }

      ensureStoryChapters(story);
      const chapter = getStoryChapter(story, req.params.chapterId);
      if (!chapter) {
        return res.status(404).json({ error: "Không tìm thấy chương." });
      }
      if (chapter.id === story.activeChapterId) return res.json(story);

      syncActiveStoryChapter(story);
      applyStoryChapter(story, chapter);
      clearStoryMasterFiles(story);
      story.updatedAt = new Date().toISOString();
      saveStoryToDisk(story);
      broadcastStoryEvent(story.id, "story_state", story);
      return res.json(story);
    },
  );

  router.patch(
    "/stories/:storyId/chapters/:chapterId",
    (req: Request, res: Response) => {
      const story = storyJobs.get(req.params.storyId);
      if (!story) {
        return res.status(404).json({ error: "Không tìm thấy truyện." });
      }
      ensureStoryChapters(story);
      const chapter = getStoryChapter(story, req.params.chapterId);
      if (!chapter) {
        return res.status(404).json({ error: "Không tìm thấy chương." });
      }
      const title =
        typeof req.body?.title === "string" ? req.body.title.trim() : "";
      if (!title || title.length > 255) {
        return res.status(400).json({ error: "Tên chương không hợp lệ." });
      }
      chapter.title = title;
      story.updatedAt = new Date().toISOString();
      saveStoryToDisk(story);
      broadcastStoryEvent(story.id, "story_state", story);
      return res.json(story);
    },
  );

  // Create or save story
  router.post("/stories", (req: Request, res: Response) => {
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
        chapters: existing?.chapters,
        activeChapterId: existing?.activeChapterId,
        videoEditorSettings: existing?.videoEditorSettings,
        videoEditorProfiles: existing?.videoEditorProfiles,
        videoEditorTemplates: existing?.videoEditorTemplates,
        masterAudio: existing?.masterAudio,
        logs: existing?.logs || [],
        createdAt: existing?.createdAt || new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };

      ensureStoryChapters(story);
      storyJobs.set(story.id, story);
      saveStoryToDisk(story);
      res.json(story);
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  // Update story
  router.put("/stories/:storyId", (req: Request, res: Response) => {
    const story = storyJobs.get(req.params.storyId);
    if (!story)
      return res.status(404).json({ error: "Không tìm thấy truyện." });
    const previousBackground = story.videoEditorSettings?.backgroundImage;
    const {
      title,
      characters,
      paragraphs,
      timelineCues,
      musicTracks,
      videoEditorSettings,
      videoEditorProfiles,
      videoEditorTemplates,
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
    if (
      videoEditorProfiles !== undefined &&
      !isStoryVideoEditorProfiles(
        videoEditorProfiles,
        story.id,
        isStoryVideoEditorSettings,
      )
    ) {
      return res
        .status(400)
        .json({ error: "Cấu hình đồng bộ preview không hợp lệ." });
    }
    if (
      videoEditorTemplates !== undefined &&
      !isStoryVideoEditorTemplates(
        videoEditorTemplates,
        story.id,
        isStoryVideoEditorSettings,
      )
    ) {
      return res
        .status(400)
        .json({ error: "Template preview video không hợp lệ." });
    }
    const timelineDataChanged =
      (paragraphs !== undefined &&
        JSON.stringify(paragraphs) !== JSON.stringify(story.paragraphs)) ||
      (timelineCues !== undefined &&
        JSON.stringify(timelineCues) !==
          JSON.stringify(story.timelineCues ?? [])) ||
      (musicTracks !== undefined &&
        JSON.stringify(musicTracks) !==
          JSON.stringify(story.musicTracks ?? []));
    if (title !== undefined) story.title = title;
    if (rawContent !== undefined) story.rawContent = rawContent;
    if (characters !== undefined) story.characters = characters;
    if (paragraphs !== undefined) {
      const nextParagraphs = paragraphs.map((p: any, idx: number) => ({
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
      try {
        remapStoryParagraphAudioFiles(
          getStoryChapterAudioDirectory(story),
          story.paragraphs,
          nextParagraphs,
        );
      } catch (error) {
        const message =
          error instanceof Error ? error.message : "Lỗi không xác định.";
        return res.status(500).json({
          error: `Không thể sắp xếp lại audio các câu: ${message}`,
        });
      }
      story.paragraphs = nextParagraphs;
    }
    if (timelineCues !== undefined) {
      if (!Array.isArray(timelineCues)) {
        return res
          .status(400)
          .json({ error: "Dữ liệu timeline không hợp lệ." });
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
    if (videoEditorProfiles !== undefined) {
      story.videoEditorProfiles = videoEditorProfiles;
    }
    if (videoEditorTemplates !== undefined) {
      story.videoEditorTemplates = videoEditorTemplates;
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
      !story.chapters?.some(
        (chapter) =>
          chapter.videoEditorSettings?.backgroundImage?.storageKey ===
            previousBackground.storageKey ||
          Object.values(chapter.videoEditorProfiles ?? {}).some(
            (profile) =>
              profile.mode === "local" &&
              profile.settings.backgroundImage?.storageKey ===
                previousBackground.storageKey,
          ),
      ) &&
      !Object.values(story.videoEditorTemplates ?? {}).some(
        (settings) =>
          settings.backgroundImage?.storageKey === previousBackground.storageKey,
      ) &&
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
  router.delete("/stories/:storyId", (req: Request, res: Response) => {
    const storyId = req.params.storyId;
    const story = storyJobs.get(storyId);
    if (!story)
      return res.status(404).json({ error: "Không tìm thấy truyện." });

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
  router.post("/stories/:storyId/generate", (req: Request, res: Response) => {
    const story = storyJobs.get(req.params.storyId);
    if (!story)
      return res.status(404).json({ error: "Không tìm thấy truyện." });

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
    if (
      clean &&
      needsSynthesis &&
      getF5TtsState().worker.status !== "running"
    ) {
      return res.status(409).json({
        error:
          "F5 TTS worker chưa chạy. Hãy bật F5 TTS trong thanh điều hướng trước.",
      });
    }

    runStoryProcessor(story, clean, selectedParagraphIds);
    res.json({ message: "Đã bắt đầu tạo audio truyện.", storyId: story.id });
  });

  router.post(
    "/stories/:storyId/generate/stop",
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

  router.delete("/stories/:storyId/audio", (req: Request, res: Response) => {
    const story = storyJobs.get(req.params.storyId);
    if (!story)
      return res.status(404).json({ error: "Không tìm thấy truyện." });
    if (story.status === "running") {
      return res
        .status(409)
        .json({ error: "Không thể xóa audio khi tiến trình đang chạy." });
    }

    try {
      const storyDir = path.join(STORIES_DIR, story.id);
      const paragraphAudioDir = getStoryChapterAudioDirectory(story);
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
  router.post(
    "/stories/:storyId/remerge",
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
  router.post(
    "/stories/:storyId/paragraphs/:index/regenerate",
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
  router.get("/stories/:storyId/events", (req: Request, res: Response) => {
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
  router.get(
    "/stories/:storyId/master-audio",
    (req: Request, res: Response) => {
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
    },
  );

  router.post(
    "/stories/:storyId/timeline-master-audio",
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
          getStoryChapterAudioDirectory(story),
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
          (category !== "music" &&
            category !== "sfx" &&
            category !== "soundtrack") ||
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
        const chapterId = story.activeChapterId;
        if (!chapterId) {
          return res.status(409).json({ error: "Chưa chọn chương." });
        }
        const outputPath = getTimelineMasterAudioPath(story.id, chapterId);
        fs.mkdirSync(path.dirname(outputPath), { recursive: true });
        const stats = await renderTimelineMasterAudio(
          resolveFfmpegPath(),
          sources,
          duration,
          outputPath,
          abortController.signal,
        );
        const cacheKey = Date.now();
        story.timelineMasterAudio = {
          url: `/api/stories/${story.id}/timeline-master-audio?chapterId=${encodeURIComponent(chapterId)}&v=${cacheKey}`,
          downloadUrl: `/api/stories/${story.id}/timeline-master-audio?chapterId=${encodeURIComponent(chapterId)}&download=1&v=${cacheKey}`,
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
          error instanceof Error
            ? error.message
            : "Không thể tạo master audio.";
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

  router.get(
    "/stories/:storyId/timeline-master-audio",
    (req: Request, res: Response) => {
      const story = storyJobs.get(req.params.storyId);
      if (!story) return res.status(404).send("Story not found");
      const requestedChapterId =
        typeof req.query.chapterId === "string"
          ? req.query.chapterId
          : story.activeChapterId;
      const chapter = getStoryChapter(story, requestedChapterId);
      if (!chapter) return res.status(404).send("Story chapter not found");
      const timelineMasterAudio =
        chapter.id === story.activeChapterId
          ? story.timelineMasterAudio ?? chapter.timelineMasterAudio
          : chapter.timelineMasterAudio;
      const filePath = getTimelineMasterAudioPath(story.id, chapter.id);
      if (!timelineMasterAudio || !fs.existsSync(filePath)) {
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
  router.get(
    "/stories/:storyId/paragraph-audio/:index",
    (req: Request, res: Response) => {
      const story = storyJobs.get(req.params.storyId);
      if (!story) return res.status(404).send("Story not found");
      const requestedIndex = Number(req.params.index);
      const paragraphId =
        typeof req.query.paragraphId === "string"
          ? req.query.paragraphId
          : undefined;
      const chapterId =
        typeof req.query.chapterId === "string"
          ? req.query.chapterId
          : story.activeChapterId;
      const chapter = getStoryChapter(story, chapterId);
      const index = chapter
        ? resolveStoryParagraphAudioIndex(
            chapter.paragraphs,
            requestedIndex,
            paragraphId,
          )
        : undefined;
      if (index === undefined) {
        return res.status(404).send("Paragraph audio not found");
      }
      const paragraphAudioDirectory = getStoryChapterAudioDirectory(
        story,
        chapterId,
      );
      const sourcePath = path.join(
        paragraphAudioDirectory,
        `para_${index}.source.wav`,
      );
      const paraPath = path.join(paragraphAudioDirectory, `para_${index}.wav`);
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

  router.post(
    "/stories/:storyId/paragraphs/:index/voice-effect",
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
        return res
          .status(400)
          .json({ error: "Dữ liệu audio WAV không hợp lệ." });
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

      const paragraphDir = getStoryChapterAudioDirectory(story);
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

        const chapterId = story.activeChapterId;
        const chapterQuery = chapterId
          ? `chapterId=${encodeURIComponent(chapterId)}&`
          : "";
        const paragraphQuery = `paragraphId=${encodeURIComponent(paragraph.id)}&`;
        const audioUrl = `/api/stories/${story.id}/paragraph-audio/${index}?${chapterQuery}${paragraphQuery}t=${Date.now()}`;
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
  router.post(
    "/stories/:storyId/preview-paragraph",
    async (req: Request, res: Response) => {
      try {
        const { text, voiceId, speakerId, speed = 1.0 } = req.body;
        if (!text || !text.trim()) {
          return res
            .status(400)
            .json({ error: "Văn bản không được để trống." });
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
  router.get(
    "/stories/:storyId/subtitles.srt",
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
          p.duration ||
          Math.max(1.0, Number((p.text.length * 0.08).toFixed(2)));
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

  router.post(
    "/stories/:storyId/editor-export/audio",
    async (req: Request, res: Response) => {
      const story = storyJobs.get(req.params.storyId);
      if (!story) {
        return res.status(404).json({ error: "Không tìm thấy dự án." });
      }
      const format = req.body?.format;
      if (format !== "mp3" && format !== "wav") {
        return res.status(400).json({ error: "Định dạng audio không hợp lệ." });
      }
      const sourcePath = getTimelineMasterAudioPath(
        story.id,
        story.activeChapterId,
      );
      if (!story.timelineMasterAudio || !fs.existsSync(sourcePath)) {
        return res.status(409).json({
          error: "Hãy tạo Master Audio cho timeline trước khi xuất.",
        });
      }
      if (format === "wav" && !(await checkFfmpegAvailable())) {
        return res.status(500).json({ error: "Máy chủ chưa cài đặt FFmpeg." });
      }

      const filename = `${sanitizeStoryEditorExportName(req.body?.filename)}.${format}`;
      const exportDirectory = path.join(
        STORIES_DIR,
        story.id,
        "editor_exports",
      );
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

  router.post(
    "/stories/:storyId/editor-export/video-frames",
    async (req: Request, res: Response) => {
      const story = storyJobs.get(req.params.storyId);
      if (!story) {
        return res.status(404).json({ error: "Không tìm thấy dự án." });
      }
      const masterAudioPath = getTimelineMasterAudioPath(
        story.id,
        story.activeChapterId,
      );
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
        return res
          .status(400)
          .json({ error: "Chất lượng video không hợp lệ." });
      }
      const duration = story.timelineMasterAudio.duration;
      if (!Number.isFinite(duration) || duration <= 0 || duration > 86400) {
        return res
          .status(400)
          .json({ error: "Thời lượng video không hợp lệ." });
      }
      const frameFormat = req.body?.frameFormat;
      if (frameFormat !== "ivf" && frameFormat !== "mjpeg") {
        return res
          .status(400)
          .json({ error: "Định dạng khung hình không hợp lệ." });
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
        ratio === "16:9" ? [baseWidth, baseHeight] : [baseHeight, baseWidth];
      const jobId = randomUUID();
      const filename = `${sanitizeStoryEditorExportName(req.body?.filename)}.mp4`;
      const exportDirectory = path.join(
        STORIES_DIR,
        story.id,
        "editor_exports",
      );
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

  router.post(
    "/stories/:storyId/editor-export/video-frames/:jobId/chunk",
    express.raw({ type: "application/octet-stream", limit: "128mb" }),
    async (req: Request, res: Response) => {
      const job = storyEditorExportJobs.get(req.params.jobId);
      if (
        !job ||
        job.storyId !== req.params.storyId ||
        job.status !== "processing"
      ) {
        return res
          .status(404)
          .json({ error: "Không tìm thấy phiên tải khung hình." });
      }
      if (!Buffer.isBuffer(req.body)) {
        return res
          .status(400)
          .json({ error: "Dữ liệu khung hình không hợp lệ." });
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

  router.post(
    "/stories/:storyId/editor-export/video-frames/:jobId/finish",
    async (req: Request, res: Response) => {
      const job = storyEditorExportJobs.get(req.params.jobId);
      if (
        !job ||
        job.storyId !== req.params.storyId ||
        job.status !== "processing"
      ) {
        return res
          .status(404)
          .json({ error: "Không tìm thấy tác vụ xuất video." });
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

  router.post(
    "/stories/:storyId/editor-export/cancel/:jobId",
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

  router.delete(
    "/stories/:storyId/editor-exports",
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

  router.post(
    "/stories/:storyId/editor-export/video",
    (req: Request, res: Response, next) => {
      storyEditorExportUpload.single("video")(req, res, (error) => {
        if (!error) {
          next();
          return;
        }
        const isFileTooLarge =
          error instanceof multer.MulterError &&
          error.code === "LIMIT_FILE_SIZE";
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
        if (uploadedFile)
          void fs.promises.rm(uploadedFile.path, { force: true });
        return res.status(404).json({ error: "Không tìm thấy dự án." });
      }
      if (!uploadedFile || uploadedFile.size === 0) {
        if (uploadedFile)
          void fs.promises.rm(uploadedFile.path, { force: true });
        return res
          .status(400)
          .json({ error: "Tệp video trống hoặc không hợp lệ." });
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
        return res
          .status(400)
          .json({ error: "Chất lượng video không hợp lệ." });
      }

      const duration = Number(req.body?.duration);
      if (!Number.isFinite(duration) || duration <= 0 || duration > 86400) {
        void fs.promises.rm(uploadedFile.path, { force: true });
        return res
          .status(400)
          .json({ error: "Thời lượng video không hợp lệ." });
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
      const exportDirectory = path.join(
        STORIES_DIR,
        story.id,
        "editor_exports",
      );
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

  router.get(
    "/stories/:storyId/editor-export/progress/:jobId",
    (req: Request, res: Response) => {
      const job = storyEditorExportJobs.get(req.params.jobId);
      if (!job || job.storyId !== req.params.storyId) {
        return res
          .status(404)
          .json({ error: "Không tìm thấy tiến trình xuất." });
      }
      return res.json({
        success: true,
        job: getPublicStoryEditorExportJob(job),
      });
    },
  );

  router.get(
    "/stories/:storyId/editor-export/download/:jobId",
    (req: Request, res: Response) => {
      const job = storyEditorExportJobs.get(req.params.jobId);
      if (
        !job ||
        job.storyId !== req.params.storyId ||
        job.status !== "completed" ||
        !fs.existsSync(job.outputPath)
      ) {
        return res
          .status(404)
          .send("Tệp xuất chưa sẵn sàng hoặc không tồn tại.");
      }
      return res.download(job.outputPath, job.filename);
    },
  );

  // -------------------------------------------------------------
  // STORY VIDEO EXPORT (MP4 9:16 VERTICAL MOBILE PLAYER)
  // -------------------------------------------------------------
  router.post(
    "/stories/:storyId/export-video",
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
  router.get(
    "/stories/:storyId/export-video/progress/:jobId",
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
  router.get(
    "/stories/:storyId/export-video/download/:jobId",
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

  router.get("/story-sound-library", (_req: Request, res: Response) => {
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
        soundtrack: listSoundFiles("soundtrack"),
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

  router.get(
    "/story-sound-library/:category/:filename",
    (req: Request, res: Response) => {
      const category = req.params.category;
      if (
        category !== "music" &&
        category !== "sfx" &&
        category !== "soundtrack"
      ) {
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

  return router;
}
