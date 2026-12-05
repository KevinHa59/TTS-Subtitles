import fs from "fs";
import path from "path";
import { randomBytes } from "crypto";
import { spawnSync } from "child_process";
import { SubtitleItem, TimelineJob } from "../../../src/types/subtitles";
import {
  VideoDubbingJob,
  VideoDubbingMasterGeneration,
  VideoDubbingSubtitleAudioClip,
} from "../../../src/types/videoDubbing";
import { VideoDubbingManager } from "./videoDubbingManager";

export interface VideoDubbingMasterRequest {
  items: SubtitleItem[];
  model: string;
  speakerId?: number;
  options: {
    minSpeed: number;
    maxSpeed: number;
    speedPriority: "balanced" | "strict" | "natural";
  };
}

export interface VideoDubbingSubtitleAudioItem {
  id: string;
  index: number;
  startTime: number;
  endTime: number;
  text: string;
  status: "pending" | "generating" | "completed" | "failed";
  generatedText?: string;
  error?: string;
  audioUrl?: string;
}

interface TimelineAdapter {
  isVoiceAvailable(model: string): boolean;
  isMediaBusy?(jobId: string): boolean;
  onMasterUpdated?(jobId: string): void;
  createJob(
    request: VideoDubbingMasterRequest,
    workingDirectory: string,
    maxTimelineDuration: number,
  ): TimelineJob;
  processJob(job: TimelineJob, workingDirectory: string): Promise<void>;
  removeJob(jobId: string): void;
  getAudioDuration(filePath: string): number;
  ffmpegPath: string;
}

interface ActiveGeneration {
  timelineJob: TimelineJob;
  workingDirectory: string;
  operation: Promise<void>;
  cancelled: boolean;
}

const SAMPLE_RATE = 22050;
const MAX_SUBTITLE_ITEMS = 10_000;
const SUBTITLE_AUDIO_DIRECTORY = "subtitle-audio";
const SUBTITLE_AUDIO_MANIFEST = "subtitle-audio.json";
const SUBTITLE_AUDIO_CLIPS_MANIFEST = "subtitle-audio-clips.json";
const SUBTITLE_AUDIO_ID_PATTERN = /^[A-Za-z0-9_-]{1,100}$/;
const SUBTITLE_AUDIO_CLIP_FILE_PATTERN = /^[A-Za-z0-9_-]{1,120}\.wav$/;
const MIN_SPLIT_CLIP_DURATION_SECONDS = 0.05;

export class VideoDubbingMasterCoordinator {
  private readonly activeJobs = new Map<string, ActiveGeneration>();
  private readonly activeCueJobs = new Set<string>();
  private readonly rebuildingJobs = new Set<string>();

  constructor(
    private readonly manager: VideoDubbingManager,
    private readonly timeline: TimelineAdapter,
  ) {}

  isBusy(jobId: string): boolean {
    return this.activeJobs.has(jobId) ||
      this.activeCueJobs.has(jobId) ||
      this.rebuildingJobs.has(jobId);
  }

  getSubtitleAudioItems(jobId: string): VideoDubbingSubtitleAudioItem[] {
    const directory = this.requireJobDirectory(jobId);
    const items = this.readPersistedSubtitleAudioItems(directory);
    const clips = this.getSubtitleAudioClips(jobId);
    const cueIdsWithClips = new Set(clips.map((clip) => clip.cueId));
    return items.map((item) => {
      const legacyPath = this.subtitleAudioPath(directory, item.id);
      const hasAudio =
        cueIdsWithClips.has(item.id) || fs.existsSync(legacyPath);
      return {
        ...item,
        status:
          item.status === "generating" &&
          !this.activeCueJobs.has(jobId) &&
          !this.activeJobs.has(jobId)
            ? "failed"
            : item.status,
        error:
          item.status === "generating" &&
          !this.activeCueJobs.has(jobId) &&
          !this.activeJobs.has(jobId)
            ? "Tác vụ tạo audio bị gián đoạn; hãy tạo lại câu này."
            : item.error,
        ...(hasAudio
          ? { audioUrl: `/api/video-dubbing/jobs/${jobId}/subtitle-audio/${item.id}` }
          : {}),
      };
    });
  }

  getSubtitleAudioClips(jobId: string): VideoDubbingSubtitleAudioClip[] {
    const directory = this.requireJobDirectory(jobId);
    const manifestPath = path.join(directory, SUBTITLE_AUDIO_CLIPS_MANIFEST);
    let clips: VideoDubbingSubtitleAudioClip[] = [];
    if (!fs.existsSync(manifestPath)) {
      // Hydrate clips once from legacy per-cue WAVs if present
      const items = this.readPersistedSubtitleAudioItems(directory);
      const hydrated: VideoDubbingSubtitleAudioClip[] = [];
      for (const item of items) {
        if (item.status !== "completed") continue;
        const legacyPath = this.subtitleAudioPath(directory, item.id);
        if (!fs.existsSync(legacyPath)) continue;
        try {
          const { durationSeconds, peaks } = this.inspectMonoPcmWav(
            legacyPath,
            item.id,
          );
          if (durationSeconds > 0) {
            hydrated.push({
              id: item.id,
              cueId: item.id,
              fileName: `${item.id}.wav`,
              startTime: item.startTime,
              durationSeconds,
              peaks,
              updatedAt: Date.now(),
            });
          }
        } catch (error) {
          console.warn(
            `[VideoDubbing] Bỏ qua WAV phụ đề cũ ${item.id}:`,
            error,
          );
        }
      }
      if (hydrated.length > 0) {
        this.writeSubtitleAudioClips(jobId, hydrated);
      }
      clips = hydrated;
    } else {
      let parsed: unknown;
      try {
        parsed = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
      } catch (error) {
        throw new Error(
          `Không đọc được danh sách clip audio phụ đề: ${error instanceof Error ? error.message : String(error)}`,
        );
      }
      if (!Array.isArray(parsed)) {
        throw new Error("Danh sách clip audio phụ đề đã lưu không hợp lệ.");
      }
      clips = parsed.filter((clip): clip is VideoDubbingSubtitleAudioClip => {
        if (!this.isValidSubtitleAudioClip(clip)) return false;
        const filePath = this.subtitleAudioClipPath(directory, clip.fileName);
        return fs.existsSync(filePath) && fs.statSync(filePath).isFile();
      });
    }
    return clips.map((clip) => ({
      ...clip,
      audioUrl: `/api/video-dubbing/jobs/${jobId}/subtitle-audio/clips/${clip.id}`,
    }));
  }

  getSubtitleAudioClipPath(jobId: string, clipId: string): string | null {
    if (!SUBTITLE_AUDIO_ID_PATTERN.test(clipId)) return null;
    const directory = this.requireJobDirectory(jobId);
    const clip = this.getSubtitleAudioClips(jobId).find((c) => c.id === clipId);
    if (!clip) return null;
    const filePath = this.subtitleAudioClipPath(directory, clip.fileName);
    return fs.existsSync(filePath) && fs.statSync(filePath).isFile()
      ? filePath
      : null;
  }

  getSubtitleAudioCuePlaybackWav(
    jobId: string,
    cueId: string,
  ): { filePath?: string; buffer?: Buffer } | null {
    if (!SUBTITLE_AUDIO_ID_PATTERN.test(cueId)) return null;
    const directory = this.requireJobDirectory(jobId);
    const cueClips = this.getSubtitleAudioClips(jobId)
      .filter((clip) => clip.cueId === cueId)
      .sort((a, b) => a.startTime - b.startTime);
    if (cueClips.length === 1) {
      const filePath = this.subtitleAudioClipPath(directory, cueClips[0].fileName);
      return fs.existsSync(filePath) ? { filePath } : null;
    }
    if (cueClips.length > 1) {
      const chunks: Buffer[] = [];
      let prevEndTime: number | null = null;
      for (const clip of cueClips) {
        const filePath = this.subtitleAudioClipPath(directory, clip.fileName);
        if (!fs.existsSync(filePath)) continue;
        if (prevEndTime !== null) {
          const gapSeconds = Math.max(0, Math.min(5, clip.startTime - prevEndTime));
          const gapSamples = Math.round(gapSeconds * SAMPLE_RATE);
          if (gapSamples > 0) chunks.push(Buffer.alloc(gapSamples * 2));
        }
        const wav = fs.readFileSync(filePath);
        const pcm = this.readMonoPcmWav(wav, clip.id);
        chunks.push(pcm);
        prevEndTime = clip.startTime + pcm.length / 2 / SAMPLE_RATE;
      }
      if (!chunks.length) return null;
      const combined = Buffer.concat(chunks);
      return {
        buffer: Buffer.concat([this.createWavHeader(combined.length), combined]),
      };
    }
    const legacyPath = this.getSubtitleAudioPath(jobId, cueId);
    return legacyPath ? { filePath: legacyPath } : null;
  }

  syncSubtitleAudioItems(
    jobId: string,
    input: unknown,
  ): VideoDubbingSubtitleAudioItem[] {
    if (this.isBusy(jobId)) {
      throw new Error("Hãy đợi tác vụ TTS hiện tại hoàn tất trước khi sửa danh sách phụ đề.");
    }
    const directory = this.requireJobDirectory(jobId);
    if (!Array.isArray(input) || input.length > MAX_SUBTITLE_ITEMS) {
      throw new Error("Danh sách phụ đề không hợp lệ hoặc vượt quá giới hạn.");
    }
    const existing = new Map(this.getSubtitleAudioItems(jobId).map((item) => [item.id, item]));
    const next = input.map((raw, position) => {
      if (!raw || typeof raw !== "object") {
        throw new Error(`Câu phụ đề #${position + 1} không hợp lệ.`);
      }
      const item = raw as Partial<VideoDubbingSubtitleAudioItem>;
      if (
        typeof item.id !== "string" ||
        !SUBTITLE_AUDIO_ID_PATTERN.test(item.id) ||
        !Number.isFinite(item.startTime) ||
        !Number.isFinite(item.endTime) ||
        item.startTime! < 0 ||
        item.endTime! <= item.startTime! ||
        typeof item.text !== "string" ||
        !item.text.trim() ||
        item.text.length > 1800
      ) {
        throw new Error(`Dữ liệu câu phụ đề #${position + 1} không hợp lệ.`);
      }
      const previous = existing.get(item.id);
      return {
        id: item.id,
        index: position + 1,
        startTime: item.startTime!,
        endTime: item.endTime!,
        text: item.text.trim(),
        status: previous?.status === "generating" ? "generating" : previous?.status || "pending",
        generatedText: previous?.generatedText,
        error: previous?.error,
      } satisfies VideoDubbingSubtitleAudioItem;
    });
    if (new Set(next.map((item) => item.id)).size !== next.length) {
      throw new Error("ID câu phụ đề bị trùng.");
    }
    const nextIds = new Set(next.map((item) => item.id));
    for (const previous of existing.values()) {
      if (!nextIds.has(previous.id)) {
        fs.rmSync(this.subtitleAudioPath(directory, previous.id), { force: true });
      }
    }
    // Remove clips whose linked subtitle cue was deleted, preserving remaining clips' split/drag positions
    const existingClips = this.getSubtitleAudioClips(jobId);
    const keptClips = existingClips.filter((clip) => nextIds.has(clip.cueId));
    if (keptClips.length !== existingClips.length) {
      const keepFiles = new Set(keptClips.map((clip) => clip.fileName));
      this.writeSubtitleAudioClips(jobId, keptClips);
      for (const removed of existingClips) {
        if (!nextIds.has(removed.cueId) && !keepFiles.has(removed.fileName)) {
          fs.rmSync(this.subtitleAudioClipPath(directory, removed.fileName), {
            force: true,
          });
        }
      }
    }
    this.writeSubtitleAudioItems(jobId, next);
    return this.getSubtitleAudioItems(jobId);
  }

  getSubtitleAudioPath(jobId: string, cueId: string): string | null {
    if (!SUBTITLE_AUDIO_ID_PATTERN.test(cueId)) return null;
    const directory = this.requireJobDirectory(jobId);
    const filePath = this.subtitleAudioPath(directory, cueId);
    return fs.existsSync(filePath) && fs.statSync(filePath).isFile()
      ? filePath
      : null;
  }

  async regenerateSubtitleAudioItem(
    jobId: string,
    input: unknown,
  ): Promise<{
    items: VideoDubbingSubtitleAudioItem[];
    clips: VideoDubbingSubtitleAudioClip[];
  }> {
    if (this.isBusy(jobId)) {
      throw new Error("Hãy đợi tác vụ TTS hiện tại hoàn tất.");
    }
    const job = this.manager.getJob(jobId);
    if (!job || job.status !== "completed" || !job.metadata) {
      throw new Error("Video chưa sẵn sàng để tạo audio phụ đề.");
    }
    const request = this.validateRequest(input);
    if (request.items.length !== 1) {
      throw new Error("Chỉ có thể tạo lại audio cho một câu mỗi lần.");
    }
    if (!this.timeline.isVoiceAvailable(request.model)) {
      throw new Error("Giọng đọc đã chọn không khả dụng.");
    }
    const item = request.items[0];
    if (!SUBTITLE_AUDIO_ID_PATTERN.test(item.id)) {
      throw new Error("ID câu phụ đề không hợp lệ.");
    }
    const directory = this.requireJobDirectory(jobId);
    const currentItems = this.getSubtitleAudioItems(jobId);
    const position = currentItems.findIndex((entry) => entry.id === item.id);
    if (position < 0) {
      throw new Error("Không tìm thấy câu phụ đề cần tạo audio.");
    }
    const updatedItems = currentItems.map((entry, index) => index === position
      ? { ...entry, ...item, status: "generating" as const, error: undefined }
      : entry);
    this.writeSubtitleAudioItems(jobId, updatedItems);
    this.activeCueJobs.add(jobId);
    const workingDirectory = path.join(
      directory,
      `.subtitle-audio-work-${randomBytes(8).toString("hex")}`,
    );
    let timelineJob: TimelineJob | undefined;
    try {
      fs.mkdirSync(workingDirectory);
      timelineJob = this.timeline.createJob(
        request,
        workingDirectory,
        job.metadata.durationSeconds,
      );
      await this.timeline.processJob(timelineJob, workingDirectory);
      const generatedItem = timelineJob.items[0];
      const generatedPath = path.join(
        workingDirectory,
        `item_${generatedItem.index}_adjusted.wav`,
      );
      if (generatedItem.status !== "completed" || !fs.existsSync(generatedPath)) {
        throw new Error(generatedItem.error || `Không tạo được audio cho câu #${item.index} (ID ${item.id}).`);
      }
      // Save new clip WAV and replace ALL old audio clips linked to this subtitle cue
      const clipId = `clip_${randomBytes(10).toString("hex")}`;
      const fileName = `${clipId}.wav`;
      const destination = this.subtitleAudioClipPath(directory, fileName);
      fs.mkdirSync(path.join(directory, SUBTITLE_AUDIO_DIRECTORY), {
        recursive: true,
      });
      const temporaryPath = `${destination}.${randomBytes(6).toString("hex")}.tmp`;
      fs.copyFileSync(generatedPath, temporaryPath);
      fs.renameSync(temporaryPath, destination);

      const { durationSeconds, peaks } = this.inspectMonoPcmWav(
        destination,
        clipId,
      );
      const existingClips = this.getSubtitleAudioClips(jobId);
      const removedClips = existingClips.filter((c) => c.cueId === item.id);
      const remainingClips = existingClips.filter((c) => c.cueId !== item.id);
      const newClip: VideoDubbingSubtitleAudioClip = {
        id: clipId,
        cueId: item.id,
        fileName,
        startTime: item.startTime,
        durationSeconds,
        peaks,
        updatedAt: Date.now(),
      };
      const nextClips = [...remainingClips, newClip];
      this.writeSubtitleAudioClips(jobId, nextClips);

      const keepFiles = new Set(nextClips.map((c) => c.fileName));
      for (const oldClip of removedClips) {
        if (!keepFiles.has(oldClip.fileName)) {
          fs.rmSync(this.subtitleAudioClipPath(directory, oldClip.fileName), {
            force: true,
          });
        }
      }
      if (!keepFiles.has(`${item.id}.wav`)) {
        fs.rmSync(this.subtitleAudioPath(directory, item.id), { force: true });
      }

      const completedItems = this.getSubtitleAudioItems(jobId).map((entry) =>
        entry.id === item.id
          ? {
            ...entry,
            ...item,
            status: "completed" as const,
            generatedText: item.text,
            error: undefined,
          }
          : entry,
      );
      this.writeSubtitleAudioItems(jobId, completedItems);
      return {
        items: this.getSubtitleAudioItems(jobId),
        clips: this.getSubtitleAudioClips(jobId),
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      const failedItems = this.getSubtitleAudioItems(jobId).map((entry) =>
        entry.id === item.id
          ? {
            ...entry,
            ...item,
            status: "failed" as const,
            generatedText: entry.generatedText,
            error: message,
          }
          : entry,
      );
      this.writeSubtitleAudioItems(jobId, failedItems);
      return {
        items: this.getSubtitleAudioItems(jobId),
        clips: this.getSubtitleAudioClips(jobId),
      };
    } finally {
      if (timelineJob) this.timeline.removeJob(timelineJob.id);
      fs.rmSync(workingDirectory, { recursive: true, force: true });
      this.activeCueJobs.delete(jobId);
    }
  }

  splitSubtitleAudioClip(
    jobId: string,
    clipId: string,
    splitTime: number,
  ): {
    items: VideoDubbingSubtitleAudioItem[];
    clips: VideoDubbingSubtitleAudioClip[];
    leftClip: VideoDubbingSubtitleAudioClip;
    rightClip: VideoDubbingSubtitleAudioClip;
  } {
    if (this.isBusy(jobId)) {
      throw new Error("Hãy đợi tác vụ TTS hiện tại hoàn tất.");
    }
    if (!SUBTITLE_AUDIO_ID_PATTERN.test(clipId)) {
      throw new Error("ID clip audio không hợp lệ.");
    }
    if (!Number.isFinite(splitTime)) {
      throw new Error("Thời điểm cắt clip audio không hợp lệ.");
    }
    const directory = this.requireJobDirectory(jobId);
    const clips = this.getSubtitleAudioClips(jobId);
    const clipIndex = clips.findIndex((c) => c.id === clipId);
    if (clipIndex < 0) {
      throw new Error("Không tìm thấy audio clip cần cắt.");
    }
    const target = clips[clipIndex];
    const sourcePath = this.subtitleAudioClipPath(directory, target.fileName);
    const { data, durationSeconds } = this.inspectMonoPcmWav(
      sourcePath,
      target.id,
    );
    const offset = splitTime - target.startTime;
    if (
      offset < MIN_SPLIT_CLIP_DURATION_SECONDS ||
      durationSeconds - offset < MIN_SPLIT_CLIP_DURATION_SECONDS
    ) {
      throw new Error("Vị trí cắt quá gần đầu hoặc cuối audio clip.");
    }

    const totalSamples = Math.floor(data.length / 2);
    const splitSample = Math.max(
      1,
      Math.min(totalSamples - 1, Math.round(offset * SAMPLE_RATE)),
    );
    const leftData = data.subarray(0, splitSample * 2);
    const rightData = data.subarray(splitSample * 2);
    const leftDuration = leftData.length / 2 / SAMPLE_RATE;
    const rightDuration = rightData.length / 2 / SAMPLE_RATE;

    const now = Date.now();
    const leftId = `clip_${randomBytes(10).toString("hex")}`;
    const rightId = `clip_${randomBytes(10).toString("hex")}`;
    const leftFileName = `${leftId}.wav`;
    const rightFileName = `${rightId}.wav`;
    const leftPath = this.subtitleAudioClipPath(directory, leftFileName);
    const rightPath = this.subtitleAudioClipPath(directory, rightFileName);

    fs.mkdirSync(path.join(directory, SUBTITLE_AUDIO_DIRECTORY), {
      recursive: true,
    });
    const leftTemp = `${leftPath}.${randomBytes(6).toString("hex")}.tmp`;
    const rightTemp = `${rightPath}.${randomBytes(6).toString("hex")}.tmp`;
    try {
      fs.writeFileSync(
        leftTemp,
        Buffer.concat([this.createWavHeader(leftData.length), leftData]),
      );
      fs.writeFileSync(
        rightTemp,
        Buffer.concat([this.createWavHeader(rightData.length), rightData]),
      );
      fs.renameSync(leftTemp, leftPath);
      fs.renameSync(rightTemp, rightPath);
    } catch (error) {
      fs.rmSync(leftTemp, { force: true });
      fs.rmSync(rightTemp, { force: true });
      fs.rmSync(leftPath, { force: true });
      fs.rmSync(rightPath, { force: true });
      throw error;
    }

    const leftClip: VideoDubbingSubtitleAudioClip = {
      id: leftId,
      cueId: target.cueId,
      fileName: leftFileName,
      startTime: target.startTime,
      durationSeconds: leftDuration,
      peaks: this.computePcmPeaks(leftData),
      updatedAt: now,
    };
    const rightClip: VideoDubbingSubtitleAudioClip = {
      id: rightId,
      cueId: target.cueId,
      fileName: rightFileName,
      startTime: Number((target.startTime + leftDuration).toFixed(4)),
      durationSeconds: rightDuration,
      peaks: this.computePcmPeaks(rightData),
      updatedAt: now,
    };

    const nextClips = [
      ...clips.slice(0, clipIndex),
      leftClip,
      rightClip,
      ...clips.slice(clipIndex + 1),
    ];
    this.writeSubtitleAudioClips(jobId, nextClips);

    if (!nextClips.some((c) => c.fileName === target.fileName)) {
      fs.rmSync(sourcePath, { force: true });
    }

    return {
      items: this.getSubtitleAudioItems(jobId),
      clips: this.getSubtitleAudioClips(jobId),
      leftClip: {
        ...leftClip,
        audioUrl: `/api/video-dubbing/jobs/${jobId}/subtitle-audio/clips/${leftClip.id}`,
      },
      rightClip: {
        ...rightClip,
        audioUrl: `/api/video-dubbing/jobs/${jobId}/subtitle-audio/clips/${rightClip.id}`,
      },
    };
  }

  trimSilenceFromSubtitleAudioClips(
    jobId: string,
    cueId?: string,
  ): {
    items: VideoDubbingSubtitleAudioItem[];
    clips: VideoDubbingSubtitleAudioClip[];
    processedCount: number;
    changedCount: number;
    removedSilenceSeconds: number;
  } {
    if (this.isBusy(jobId)) {
      throw new Error("Hãy đợi tác vụ TTS hiện tại hoàn tất.");
    }
    if (cueId !== undefined && !SUBTITLE_AUDIO_ID_PATTERN.test(cueId)) {
      throw new Error("ID câu phụ đề không hợp lệ.");
    }
    const directory = this.requireJobDirectory(jobId);
    const clips = this.getSubtitleAudioClips(jobId);
    if (clips.length === 0) {
      throw new Error("Chưa có audio clip nào trên timeline để cắt silence.");
    }

    const targets = cueId ? clips.filter((c) => c.cueId === cueId) : clips;
    if (cueId && targets.length === 0) {
      throw new Error("Câu phụ đề này chưa có audio clip để cắt silence.");
    }

    const now = Date.now();
    const nextClips: VideoDubbingSubtitleAudioClip[] = [];
    const oldFileNamesToMaybeDelete: string[] = [];
    const writtenNewPaths: string[] = [];
    let changedCount = 0;
    let removedSilenceSeconds = 0;

    try {
      for (const clip of clips) {
        if (cueId && clip.cueId !== cueId) {
          nextClips.push(clip);
          continue;
        }
        const trimmed = this.trimSilenceFromSingleClip(directory, clip, now);
        if (!trimmed.changed) {
          nextClips.push(clip);
          continue;
        }
        changedCount += 1;
        removedSilenceSeconds += trimmed.removedSeconds;
        oldFileNamesToMaybeDelete.push(clip.fileName);
        for (const newClip of trimmed.clips) {
          writtenNewPaths.push(
            this.subtitleAudioClipPath(directory, newClip.fileName),
          );
          nextClips.push(newClip);
        }
      }

      if (changedCount > 0) {
        this.writeSubtitleAudioClips(jobId, nextClips);
        const keepFiles = new Set(nextClips.map((c) => c.fileName));
        for (const oldFile of oldFileNamesToMaybeDelete) {
          if (!keepFiles.has(oldFile)) {
            fs.rmSync(this.subtitleAudioClipPath(directory, oldFile), {
              force: true,
            });
          }
        }
      }
    } catch (error) {
      for (const createdPath of writtenNewPaths) {
        fs.rmSync(createdPath, { force: true });
      }
      throw error;
    }

    return {
      items: this.getSubtitleAudioItems(jobId),
      clips: this.getSubtitleAudioClips(jobId),
      processedCount: targets.length,
      changedCount,
      removedSilenceSeconds: Number(removedSilenceSeconds.toFixed(3)),
    };
  }

  private trimSilenceFromSingleClip(
    directory: string,
    clip: VideoDubbingSubtitleAudioClip,
    timestamp: number,
  ): {
    changed: boolean;
    clips: VideoDubbingSubtitleAudioClip[];
    removedSeconds: number;
  } {
    const sourcePath = this.subtitleAudioClipPath(directory, clip.fileName);
    const { data, durationSeconds } = this.inspectMonoPcmWav(
      sourcePath,
      clip.id,
    );
    const totalSamples = Math.floor(data.length / 2);
    const frameSamples = Math.max(1, Math.round(SAMPLE_RATE * 0.01)); // 10ms analysis window
    const totalFrames = Math.ceil(totalSamples / frameSamples);
    if (totalFrames <= 0) {
      return { changed: false, clips: [clip], removedSeconds: 0 };
    }

    const threshold = 350;
    const minSilenceFrames = 20; // >= 200ms internal gap splits into separate voiced parts
    const minIslandFrames = 3; // >= 30ms voiced island
    const paddingFrames = 4; // 40ms safety padding around voiced speech

    const voicedRuns: Array<{ startFrame: number; endFrame: number }> = [];
    let currentStart = -1;
    for (let f = 0; f < totalFrames; f += 1) {
      const sampleStart = f * frameSamples;
      const sampleEnd = Math.min(totalSamples, sampleStart + frameSamples);
      let peak = 0;
      for (let s = sampleStart; s < sampleEnd; s += 1) {
        const amp = Math.abs(data.readInt16LE(s * 2));
        if (amp > peak) peak = amp;
      }
      if (peak >= threshold) {
        if (currentStart < 0) currentStart = f;
      } else if (currentStart >= 0) {
        voicedRuns.push({ startFrame: currentStart, endFrame: f - 1 });
        currentStart = -1;
      }
    }
    if (currentStart >= 0) {
      voicedRuns.push({ startFrame: currentStart, endFrame: totalFrames - 1 });
    }

    if (voicedRuns.length === 0) {
      // Keep completely quiet clips intact rather than accidentally wiping audio
      return { changed: false, clips: [clip], removedSeconds: 0 };
    }

    const nonClickRuns = voicedRuns.filter(
      (run) => run.endFrame - run.startFrame + 1 >= minIslandFrames,
    );
    const baseRuns = nonClickRuns.length > 0 ? nonClickRuns : voicedRuns;

    // Merge runs separated by less than minSilenceFrames
    const mergedRuns: Array<{ startFrame: number; endFrame: number }> = [
      { ...baseRuns[0] },
    ];
    for (let i = 1; i < baseRuns.length; i += 1) {
      const prev = mergedRuns[mergedRuns.length - 1];
      const next = baseRuns[i];
      if (next.startFrame - prev.endFrame - 1 < minSilenceFrames) {
        prev.endFrame = next.endFrame;
      } else {
        mergedRuns.push({ ...next });
      }
    }

    // Apply safety padding and merge overlapping padded intervals
    const paddedSegments: Array<{ startFrame: number; endFrame: number }> = [];
    for (const run of mergedRuns) {
      const startFrame = Math.max(0, run.startFrame - paddingFrames);
      const endFrame = Math.min(totalFrames - 1, run.endFrame + paddingFrames);
      const prev = paddedSegments[paddedSegments.length - 1];
      if (prev && startFrame <= prev.endFrame + 1) {
        prev.endFrame = Math.max(prev.endFrame, endFrame);
      } else {
        paddedSegments.push({ startFrame, endFrame });
      }
    }

    // Skip trivial leading/trailing trims <= 20ms when there is no middle split
    if (
      paddedSegments.length === 1 &&
      paddedSegments[0].startFrame <= 2 &&
      paddedSegments[0].endFrame >= totalFrames - 3
    ) {
      return { changed: false, clips: [clip], removedSeconds: 0 };
    }

    const fadeSamples = Math.round(SAMPLE_RATE * 0.003); // 3ms edge fade
    const resultClips: VideoDubbingSubtitleAudioClip[] = [];
    let keptDuration = 0;

    fs.mkdirSync(path.join(directory, SUBTITLE_AUDIO_DIRECTORY), {
      recursive: true,
    });

    for (const seg of paddedSegments) {
      const startSample = seg.startFrame * frameSamples;
      const endSample = Math.min(totalSamples, (seg.endFrame + 1) * frameSamples);
      const segSampleCount = endSample - startSample;
      if (segSampleCount <= Math.round(SAMPLE_RATE * MIN_SPLIT_CLIP_DURATION_SECONDS)) {
        continue;
      }
      const segBuffer = Buffer.from(
        data.subarray(startSample * 2, endSample * 2),
      );
      const actualFade = Math.min(fadeSamples, Math.floor(segSampleCount / 4));
      if (startSample > 0 && actualFade > 0) {
        for (let i = 0; i < actualFade; i += 1) {
          const scaled = Math.round(
            segBuffer.readInt16LE(i * 2) * (i / actualFade),
          );
          segBuffer.writeInt16LE(scaled, i * 2);
        }
      }
      if (endSample < totalSamples && actualFade > 0) {
        for (let i = 0; i < actualFade; i += 1) {
          const sampleIndex = segSampleCount - 1 - i;
          const scaled = Math.round(
            segBuffer.readInt16LE(sampleIndex * 2) * (i / actualFade),
          );
          segBuffer.writeInt16LE(scaled, sampleIndex * 2);
        }
      }

      const newClipId = `clip_${randomBytes(10).toString("hex")}`;
      const newFileName = `${newClipId}.wav`;
      const newPath = this.subtitleAudioClipPath(directory, newFileName);
      const tempPath = `${newPath}.${randomBytes(6).toString("hex")}.tmp`;
      fs.writeFileSync(
        tempPath,
        Buffer.concat([this.createWavHeader(segBuffer.length), segBuffer]),
      );
      fs.renameSync(tempPath, newPath);

      const segDuration = segSampleCount / SAMPLE_RATE;
      keptDuration += segDuration;
      resultClips.push({
        id: newClipId,
        cueId: clip.cueId,
        fileName: newFileName,
        startTime: Number((clip.startTime + startSample / SAMPLE_RATE).toFixed(4)),
        durationSeconds: segDuration,
        peaks: this.computePcmPeaks(segBuffer),
        updatedAt: timestamp,
      });
    }

    if (resultClips.length === 0) {
      return { changed: false, clips: [clip], removedSeconds: 0 };
    }

    return {
      changed: true,
      clips: resultClips,
      removedSeconds: Math.max(0, durationSeconds - keptDuration),
    };
  }

  updateSubtitleAudioClips(
    jobId: string,
    input: unknown,
  ): {
    items: VideoDubbingSubtitleAudioItem[];
    clips: VideoDubbingSubtitleAudioClip[];
  } {
    if (this.isBusy(jobId)) {
      throw new Error("Hãy đợi tác vụ TTS hiện tại hoàn tất.");
    }
    const job = this.manager.getJob(jobId);
    if (!job) throw new Error("Không tìm thấy job Video Dubbing.");
    if (!Array.isArray(input) || input.length === 0) {
      throw new Error("Danh sách cập nhật vị trí audio clip không hợp lệ.");
    }
    const maxDuration = job.metadata?.durationSeconds;
    const updates = new Map<string, number>();
    for (const raw of input) {
      if (!raw || typeof raw !== "object") {
        throw new Error("Dữ liệu clip audio không hợp lệ.");
      }
      const entry = raw as { id?: unknown; startTime?: unknown };
      if (
        typeof entry.id !== "string" ||
        !SUBTITLE_AUDIO_ID_PATTERN.test(entry.id) ||
        typeof entry.startTime !== "number" ||
        !Number.isFinite(entry.startTime) ||
        entry.startTime < 0 ||
        (maxDuration && entry.startTime > maxDuration + 0.05)
      ) {
        throw new Error("Vị trí bắt đầu của audio clip không hợp lệ.");
      }
      updates.set(entry.id, Number(entry.startTime.toFixed(4)));
    }
    const clips = this.getSubtitleAudioClips(jobId);
    const now = Date.now();
    let changed = false;
    const nextClips = clips.map((clip) => {
      const nextStart = updates.get(clip.id);
      if (nextStart === undefined) return clip;
      changed = true;
      return {
        ...clip,
        startTime: nextStart,
        updatedAt: now,
      };
    });
    if (!changed) {
      throw new Error("Không tìm thấy audio clip cần cập nhật.");
    }
    this.writeSubtitleAudioClips(jobId, nextClips);
    return {
      items: this.getSubtitleAudioItems(jobId),
      clips: this.getSubtitleAudioClips(jobId),
    };
  }

  deleteSubtitleAudioClip(
    jobId: string,
    clipId: string,
  ): {
    items: VideoDubbingSubtitleAudioItem[];
    clips: VideoDubbingSubtitleAudioClip[];
  } {
    if (this.isBusy(jobId)) {
      throw new Error("Hãy đợi tác vụ TTS hiện tại hoàn tất.");
    }
    if (!SUBTITLE_AUDIO_ID_PATTERN.test(clipId)) {
      throw new Error("ID clip audio không hợp lệ.");
    }
    const directory = this.requireJobDirectory(jobId);
    const clips = this.getSubtitleAudioClips(jobId);
    const target = clips.find((c) => c.id === clipId);
    if (!target) {
      throw new Error("Không tìm thấy audio clip cần xóa.");
    }
    const nextClips = clips.filter((c) => c.id !== clipId);
    this.writeSubtitleAudioClips(jobId, nextClips);
    if (!nextClips.some((c) => c.fileName === target.fileName)) {
      fs.rmSync(this.subtitleAudioClipPath(directory, target.fileName), {
        force: true,
      });
    }
    // If no clips remain linked to target.cueId, reset that cue item status to pending
    const hasRemainingForCue = nextClips.some((c) => c.cueId === target.cueId);
    if (!hasRemainingForCue) {
      fs.rmSync(this.subtitleAudioPath(directory, target.cueId), {
        force: true,
      });
      const updatedItems = this.readPersistedSubtitleAudioItems(directory).map(
        (item) =>
          item.id === target.cueId
            ? {
                ...item,
                status: "pending" as const,
                generatedText: undefined,
                error: undefined,
              }
            : item,
      );
      this.writeSubtitleAudioItems(jobId, updatedItems);
    }
    return {
      items: this.getSubtitleAudioItems(jobId),
      clips: this.getSubtitleAudioClips(jobId),
    };
  }

  rebuildMasterFromSubtitleAudio(
    jobId: string,
    input: unknown,
  ): VideoDubbingMasterGeneration {
    if (this.isBusy(jobId)) {
      throw new Error("Hãy đợi tác vụ TTS hoặc media hiện tại hoàn tất.");
    }
    const job = this.manager.getJob(jobId);
    if (!job || job.status !== "completed" || !job.metadata) {
      throw new Error("Video chưa sẵn sàng để tạo TTS Master.");
    }
    if (Array.isArray(input) && input.length > 0) {
      this.syncSubtitleAudioItems(jobId, input);
    }
    const items = this.getSubtitleAudioItems(jobId);
    const itemById = new Map(items.map((item) => [item.id, item]));
    const clips = this.getSubtitleAudioClips(jobId);
    if (clips.length === 0) {
      throw new Error("Chưa có audio TTS câu nào để tạo TTS Master.");
    }
    const directory = this.requireJobDirectory(jobId);
    this.rebuildingJobs.add(jobId);
    let temporaryMasterPath: string | undefined;
    try {
      this.manager.setMasterGeneration(jobId, {
        status: "generating",
        progressPercent: 0,
        completedSentences: clips.length,
        totalSentences: clips.length,
      });
      const sampleCount = Math.ceil(job.metadata.durationSeconds * SAMPLE_RATE);
      const masterPcm = Buffer.alloc(sampleCount * 2);
      for (const clip of clips) {
        const wav = fs.readFileSync(
          this.subtitleAudioClipPath(directory, clip.fileName),
        );
        const data = this.readMonoPcmWav(wav, clip.id);
        const startSample = Math.floor(clip.startTime * SAMPLE_RATE);
        for (let sample = 0; sample < data.length; sample += 2) {
          const destination = startSample + sample / 2;
          if (destination >= sampleCount) break;
          const mixed =
            masterPcm.readInt16LE(destination * 2) + data.readInt16LE(sample);
          masterPcm.writeInt16LE(
            Math.max(-32768, Math.min(32767, mixed)),
            destination * 2,
          );
        }
      }
      const header = this.createWavHeader(masterPcm.length);
      temporaryMasterPath = path.join(
        directory,
        `.tts-master-${randomBytes(8).toString("hex")}.tmp.wav`,
      );
      fs.writeFileSync(temporaryMasterPath, Buffer.concat([header, masterPcm]));
      const generation = this.manager.completeMasterGeneration(
        jobId,
        temporaryMasterPath,
        job.metadata.durationSeconds,
        clips.map((clip) => ({
          startTime: clip.startTime,
          durationSeconds: clip.durationSeconds,
          text: itemById.get(clip.cueId)?.text || "",
        })),
      );
      temporaryMasterPath = undefined;
      this.timeline.onMasterUpdated?.(jobId);
      return generation;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.manager.setMasterGeneration(jobId, {
        status: "failed",
        progressPercent: 0,
        completedSentences: clips.length,
        totalSentences: clips.length,
        error: message,
      });
      throw error;
    } finally {
      if (temporaryMasterPath) fs.rmSync(temporaryMasterPath, { force: true });
      this.rebuildingJobs.delete(jobId);
    }
  }

  private requireJobDirectory(jobId: string): string {
    const directory = this.manager.getJobDirectory(jobId);
    if (!directory) throw new Error("Không tìm thấy thư mục job Video Dubbing.");
    return directory;
  }

  private subtitleAudioPath(directory: string, cueId: string): string {
    return path.join(directory, SUBTITLE_AUDIO_DIRECTORY, `${cueId}.wav`);
  }

  private subtitleAudioClipPath(directory: string, fileName: string): string {
    if (!SUBTITLE_AUDIO_CLIP_FILE_PATTERN.test(fileName)) {
      throw new Error("Tên tệp audio clip không hợp lệ.");
    }
    return path.join(directory, SUBTITLE_AUDIO_DIRECTORY, fileName);
  }

  private readPersistedSubtitleAudioItems(
    directory: string,
  ): VideoDubbingSubtitleAudioItem[] {
    const manifestPath = path.join(directory, SUBTITLE_AUDIO_MANIFEST);
    let parsed: unknown;
    try {
      parsed = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
      throw new Error(
        `Không đọc được danh sách audio phụ đề: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
    if (!Array.isArray(parsed)) {
      throw new Error("Danh sách audio phụ đề đã lưu không hợp lệ.");
    }
    return parsed.map((item, index) => {
      if (!this.isValidSubtitleAudioItem(item)) {
        throw new Error(
          `Dữ liệu audio phụ đề #${index + 1} đã lưu không hợp lệ.`,
        );
      }
      return item;
    });
  }

  private isValidSubtitleAudioClip(
    clip: unknown,
  ): clip is VideoDubbingSubtitleAudioClip {
    if (!clip || typeof clip !== "object") return false;
    const value = clip as Partial<VideoDubbingSubtitleAudioClip>;
    return (
      typeof value.id === "string" &&
      SUBTITLE_AUDIO_ID_PATTERN.test(value.id) &&
      typeof value.cueId === "string" &&
      SUBTITLE_AUDIO_ID_PATTERN.test(value.cueId) &&
      typeof value.fileName === "string" &&
      SUBTITLE_AUDIO_CLIP_FILE_PATTERN.test(value.fileName) &&
      typeof value.startTime === "number" &&
      Number.isFinite(value.startTime) &&
      value.startTime >= 0 &&
      typeof value.durationSeconds === "number" &&
      Number.isFinite(value.durationSeconds) &&
      value.durationSeconds > 0
    );
  }

  private writeSubtitleAudioClips(
    jobId: string,
    clips: VideoDubbingSubtitleAudioClip[],
  ): void {
    const directory = this.requireJobDirectory(jobId);
    fs.mkdirSync(path.join(directory, SUBTITLE_AUDIO_DIRECTORY), {
      recursive: true,
    });
    const manifestPath = path.join(directory, SUBTITLE_AUDIO_CLIPS_MANIFEST);
    const temporaryPath = `${manifestPath}.${randomBytes(6).toString("hex")}.tmp`;
    const persistedClips = clips.map(({ audioUrl: _audioUrl, ...clip }) => clip);
    fs.writeFileSync(
      temporaryPath,
      JSON.stringify(persistedClips, null, 2),
      "utf8",
    );
    fs.renameSync(temporaryPath, manifestPath);
  }

  private inspectMonoPcmWav(
    filePath: string,
    label: string,
  ): { data: Buffer; durationSeconds: number; peaks: number[] } {
    const wav = fs.readFileSync(filePath);
    const data = this.readMonoPcmWav(wav, label);
    const durationSeconds = data.length / 2 / SAMPLE_RATE;
    return {
      data,
      durationSeconds,
      peaks: this.computePcmPeaks(data),
    };
  }

  private computePcmPeaks(data: Buffer, maxBuckets = 64): number[] {
    const totalSamples = Math.floor(data.length / 2);
    if (totalSamples <= 0) return [];
    const bucketCount = Math.min(maxBuckets, Math.max(1, totalSamples));
    const peaks = new Array<number>(bucketCount);
    for (let i = 0; i < bucketCount; i += 1) {
      const start = Math.floor((i * totalSamples) / bucketCount);
      const end = Math.max(
        start + 1,
        Math.floor(((i + 1) * totalSamples) / bucketCount),
      );
      let maxAbs = 0;
      for (let s = start; s < end; s += 1) {
        const v = Math.abs(data.readInt16LE(s * 2));
        if (v > maxAbs) maxAbs = v;
      }
      peaks[i] = Math.min(100, Math.round((maxAbs / 32768) * 100));
    }
    return peaks;
  }

  private isValidSubtitleAudioItem(item: unknown): item is VideoDubbingSubtitleAudioItem {
    if (!item || typeof item !== "object") return false;
    const value = item as Partial<VideoDubbingSubtitleAudioItem>;
    return typeof value.id === "string" &&
      SUBTITLE_AUDIO_ID_PATTERN.test(value.id) &&
      Number.isSafeInteger(value.index) &&
      Number.isFinite(value.startTime) &&
      Number.isFinite(value.endTime) &&
      value.startTime! >= 0 &&
      value.endTime! > value.startTime! &&
      typeof value.text === "string" &&
      typeof value.status === "string" &&
      ["pending", "generating", "completed", "failed"].includes(value.status);
  }

  private writeSubtitleAudioItems(
    jobId: string,
    items: VideoDubbingSubtitleAudioItem[],
  ): void {
    const directory = this.requireJobDirectory(jobId);
    fs.mkdirSync(path.join(directory, SUBTITLE_AUDIO_DIRECTORY), { recursive: true });
    const manifestPath = path.join(directory, SUBTITLE_AUDIO_MANIFEST);
    const temporaryPath = `${manifestPath}.${randomBytes(6).toString("hex")}.tmp`;
    const persistedItems = items.map(({ audioUrl: _audioUrl, ...item }) => item);
    fs.writeFileSync(temporaryPath, JSON.stringify(persistedItems, null, 2), "utf8");
    fs.renameSync(temporaryPath, manifestPath);
  }

  private createWavHeader(dataLength: number): Buffer {
    const header = Buffer.alloc(44);
    header.write("RIFF", 0);
    header.writeUInt32LE(36 + dataLength, 4);
    header.write("WAVEfmt ", 8);
    header.writeUInt32LE(16, 16);
    header.writeUInt16LE(1, 20);
    header.writeUInt16LE(1, 22);
    header.writeUInt32LE(SAMPLE_RATE, 24);
    header.writeUInt32LE(SAMPLE_RATE * 2, 28);
    header.writeUInt16LE(2, 32);
    header.writeUInt16LE(16, 34);
    header.write("data", 36);
    header.writeUInt32LE(dataLength, 40);
    return header;
  }

  private readMonoPcmWav(wav: Buffer, cueId: string): Buffer {
    if (wav.length < 44 || wav.toString("ascii", 0, 4) !== "RIFF" || wav.toString("ascii", 8, 12) !== "WAVE") {
      throw new Error(`Audio của câu ${cueId} không phải WAV hợp lệ.`);
    }
    let offset = 12;
    let channels = 0;
    let sampleRate = 0;
    let bitsPerSample = 0;
    let format = 0;
    while (offset + 8 <= wav.length) {
      const chunkId = wav.toString("ascii", offset, offset + 4);
      const chunkSize = wav.readUInt32LE(offset + 4);
      const chunkStart = offset + 8;
      const chunkEnd = chunkStart + chunkSize;
      if (chunkEnd > wav.length) break;
      if (chunkId === "fmt " && chunkSize >= 16) {
        format = wav.readUInt16LE(chunkStart);
        channels = wav.readUInt16LE(chunkStart + 2);
        sampleRate = wav.readUInt32LE(chunkStart + 4);
        bitsPerSample = wav.readUInt16LE(chunkStart + 14);
      } else if (chunkId === "data") {
        if (format !== 1 || channels !== 1 || sampleRate !== SAMPLE_RATE || bitsPerSample !== 16) {
          throw new Error(`Audio của câu ${cueId} không đúng định dạng PCM mono ${SAMPLE_RATE} Hz.`);
        }
        return wav.subarray(chunkStart, chunkEnd);
      }
      offset = chunkEnd + (chunkSize % 2);
    }
    throw new Error(`Không tìm thấy dữ liệu PCM cho câu ${cueId}.`);
  }

  isVoiceAvailable(model: string): boolean {
    return this.timeline.isVoiceAvailable(model);
  }

  start(jobId: string, input: unknown): VideoDubbingMasterGeneration {
    const videoJob = this.manager.getJob(jobId);
    if (!videoJob) throw new Error("Không tìm thấy job Video Dubbing.");
    if (videoJob.status !== "completed" || !videoJob.metadata) {
      throw new Error("Hãy chờ video được kiểm tra thành công trước khi tạo Master.");
    }
    if (this.isBusy(jobId)) {
      throw new Error("TTS Master của job này đang được tạo.");
    }
    if (this.timeline.isMediaBusy?.(jobId)) {
      throw new Error("Job đang trộn hoặc xuất media; hãy chờ tác vụ hoàn tất.");
    }

    const request = this.validateRequest(input);
    if (!this.timeline.isVoiceAvailable(request.model)) {
      throw new Error("Giọng đọc đã chọn không khả dụng.");
    }
    const jobDirectory = this.manager.getJobDirectory(jobId);
    if (!jobDirectory) throw new Error("Không tìm thấy thư mục job Video Dubbing.");
    const workingDirectory = path.join(jobDirectory, "tts_work");
    fs.rmSync(workingDirectory, { recursive: true, force: true });
    fs.mkdirSync(workingDirectory, { recursive: false });

    let timelineJob: TimelineJob;
    try {
      timelineJob = this.timeline.createJob(
        request,
        workingDirectory,
        videoJob.metadata.durationSeconds,
      );
    } catch (error) {
      fs.rmSync(workingDirectory, { recursive: true, force: true });
      throw error;
    }
    const audioItems = this.syncSubtitleAudioItems(
      jobId,
      request.items.map(({ id, index, startTime, endTime, text }) => ({
        id, index, startTime, endTime, text,
      })),
    ).map((item) => ({ ...item, status: "generating" as const, error: undefined }));
    this.writeSubtitleAudioItems(jobId, audioItems);

    const generation: VideoDubbingMasterGeneration = {
      status: "generating",
      progressPercent: 0,
      completedSentences: 0,
      totalSentences: request.items.length,
      durationSeconds: videoJob.masterGeneration?.durationSeconds,
      sizeBytes: videoJob.masterGeneration?.sizeBytes,
    };
    this.manager.setMasterGeneration(jobId, generation);

    const active: ActiveGeneration = {
      timelineJob,
      workingDirectory,
      operation: Promise.resolve(),
      cancelled: false,
    };
    this.activeJobs.set(jobId, active);
    active.operation = this.runGeneration(jobId, videoJob, active);
    return { ...generation };
  }

  refresh(jobId: string): void {
    const active = this.activeJobs.get(jobId);
    if (!active) return;
    const progress = active.timelineJob.overallProgress;
    const previous = this.manager.getJob(jobId)?.masterGeneration;
    this.manager.setMasterGeneration(jobId, {
      status: active.cancelled ? "cancelled" : "generating",
      progressPercent: Math.min(99, Math.max(0, progress.percent || 0)),
      completedSentences: progress.completed,
      totalSentences: progress.total,
      durationSeconds: previous?.durationSeconds,
      sizeBytes: previous?.sizeBytes,
    });
  }

  async cancel(jobId: string): Promise<void> {
    const active = this.activeJobs.get(jobId);
    if (!active) return;
    active.cancelled = true;
    active.timelineJob.status = "cancelled";
    const previous = this.manager.getJob(jobId)?.masterGeneration;
    this.manager.setMasterGeneration(jobId, {
      status: "cancelled",
      progressPercent: active.timelineJob.overallProgress.percent || 0,
      completedSentences: active.timelineJob.overallProgress.completed,
      totalSentences: active.timelineJob.overallProgress.total,
      durationSeconds: previous?.durationSeconds,
      sizeBytes: previous?.sizeBytes,
    });
    await active.operation;
  }

  validateRequest(input: unknown): VideoDubbingMasterRequest {
    if (!input || typeof input !== "object") {
      throw new Error("Thiếu cấu hình tạo TTS Master.");
    }
    const data = input as Record<string, unknown>;
    if (typeof data.model !== "string" || !data.model.trim()) {
      throw new Error("Hãy chọn một giọng đọc.");
    }
    if (!Array.isArray(data.items) || data.items.length === 0) {
      throw new Error("Không có câu phụ đề hợp lệ để tạo TTS Master.");
    }
    if (data.items.length > MAX_SUBTITLE_ITEMS) {
      throw new Error(`SRT vượt quá giới hạn ${MAX_SUBTITLE_ITEMS} câu.`);
    }

    const items: SubtitleItem[] = data.items.map((raw, index) => {
      if (!raw || typeof raw !== "object") {
        throw new Error(`Dữ liệu câu phụ đề #${index + 1} không hợp lệ.`);
      }
      const item = raw as Record<string, unknown>;
      const id = typeof item.id === "string" ? item.id : `video_dubbing_sub_${index + 1}`;
      const startTime = Number(item.startTime);
      const endTime = Number(item.endTime);
      const text = typeof item.text === "string" ? item.text : "";
      const warning =
        typeof item.warning === "string" ? item.warning : undefined;
      if (
        !Number.isFinite(startTime) ||
        !Number.isFinite(endTime) ||
        !SUBTITLE_AUDIO_ID_PATTERN.test(id) ||
        startTime < 0 ||
        endTime <= startTime ||
        !text.trim()
      ) {
        throw new Error(`Timestamp hoặc nội dung câu #${index + 1} không hợp lệ.`);
      }
      return {
        id,
        index: Number.isSafeInteger(item.index) && Number(item.index) > 0
          ? Number(item.index)
          : index + 1,
        startTime,
        endTime,
        targetDuration: Number((endTime - startTime).toFixed(3)),
        text,
        status: "pending",
        warning,
      };
    });

    const options = data.options && typeof data.options === "object"
      ? (data.options as Record<string, unknown>)
      : {};
    const speedPriority =
      options.speedPriority === "strict" || options.speedPriority === "natural"
        ? options.speedPriority
        : "balanced";
    const minSpeed = Number(options.minSpeed);
    const maxSpeed = Number(options.maxSpeed);
    const speakerId =
      data.speakerId === undefined ? undefined : Number(data.speakerId);
    if (
      speakerId !== undefined &&
      (!Number.isInteger(speakerId) || speakerId < 0)
    ) {
      throw new Error("Speaker ID không hợp lệ.");
    }

    return {
      items,
      model: data.model.trim(),
      speakerId,
      options: {
        minSpeed: Number.isFinite(minSpeed) ? minSpeed : 0.8,
        maxSpeed: Number.isFinite(maxSpeed) ? maxSpeed : 1.5,
        speedPriority,
      },
    };
  }

  private persistGeneratedAudioItems(
    jobId: string,
    timelineItems: SubtitleItem[],
    workingDirectory: string,
  ): VideoDubbingSubtitleAudioItem[] {
    const directory = this.requireJobDirectory(jobId);
    const existing = new Map(this.getSubtitleAudioItems(jobId).map((item) => [item.id, item]));
    const existingClips = this.getSubtitleAudioClips(jobId);
    const replacedCueIds = new Set<string>();
    const newClips: VideoDubbingSubtitleAudioClip[] = [];
    const now = Date.now();
    fs.mkdirSync(path.join(directory, SUBTITLE_AUDIO_DIRECTORY), {
      recursive: true,
    });

    const next = timelineItems.map((item) => {
      const previous = existing.get(item.id);
      if (item.status === "completed") {
        const source = path.join(workingDirectory, `item_${item.index}_adjusted.wav`);
        if (fs.existsSync(source)) {
          const clipId = `clip_${randomBytes(10).toString("hex")}`;
          const fileName = `${clipId}.wav`;
          const destination = this.subtitleAudioClipPath(directory, fileName);
          const temporaryPath = `${destination}.${randomBytes(6).toString("hex")}.tmp`;
          fs.copyFileSync(source, temporaryPath);
          fs.renameSync(temporaryPath, destination);
          const { durationSeconds, peaks } = this.inspectMonoPcmWav(
            destination,
            clipId,
          );
          replacedCueIds.add(item.id);
          newClips.push({
            id: clipId,
            cueId: item.id,
            fileName,
            startTime: item.startTime,
            durationSeconds,
            peaks,
            updatedAt: now,
          });
          return {
            id: item.id,
            index: item.index,
            startTime: item.startTime,
            endTime: item.endTime,
            text: item.text,
            status: "completed" as const,
            generatedText: item.text,
          };
        }
      }
      return {
        id: item.id,
        index: item.index,
        startTime: item.startTime,
        endTime: item.endTime,
        text: item.text,
        status: "failed" as const,
        generatedText: previous?.generatedText,
        error: item.error || (item.status === "completed"
          ? "Không tìm thấy audio TTS đã tạo."
          : previous?.error || "Không tạo được audio TTS."),
      };
    });

    if (replacedCueIds.size > 0) {
      const preservedClips = existingClips.filter(
        (clip) => !replacedCueIds.has(clip.cueId),
      );
      const nextClips = [...preservedClips, ...newClips];
      this.writeSubtitleAudioClips(jobId, nextClips);
      const keepFiles = new Set(nextClips.map((c) => c.fileName));
      for (const oldClip of existingClips) {
        if (replacedCueIds.has(oldClip.cueId) && !keepFiles.has(oldClip.fileName)) {
          fs.rmSync(this.subtitleAudioClipPath(directory, oldClip.fileName), {
            force: true,
          });
        }
      }
      for (const cueId of replacedCueIds) {
        if (!keepFiles.has(`${cueId}.wav`)) {
          fs.rmSync(this.subtitleAudioPath(directory, cueId), { force: true });
        }
      }
    }

    this.writeSubtitleAudioItems(jobId, next);
    return next.filter((item) => item.status !== "completed");
  }

  private async runGeneration(
    videoJobId: string,
    videoJob: VideoDubbingJob,
    active: ActiveGeneration,
  ): Promise<void> {
    let temporaryMasterPath: string | undefined;
    try {
      await this.timeline.processJob(
        active.timelineJob,
        active.workingDirectory,
      );
      const failedItems = this.persistGeneratedAudioItems(
        videoJobId,
        active.timelineJob.items,
        active.workingDirectory,
      );
      if (active.cancelled || active.timelineJob.status === "cancelled") {
        this.setTerminalStatus(videoJobId, active, "cancelled");
        return;
      }
      if (active.timelineJob.status !== "completed") {
        throw new Error(
          active.timelineJob.items.find((item) => item.status === "failed")
            ?.error || "Không thể tạo TTS Master bằng pipeline Đồng Bộ Phụ Đề.",
        );
      }
      if (failedItems.length) {
        const failedItem = failedItems[0];
        throw new Error(
          `Không thể tạo TTS cho ${failedItems.length} câu: ${failedItems
            .map((item) => `#${item.index} (ID ${item.id})`)
            .join(", ")}. Lỗi đầu tiên: ${failedItem.error || "pipeline không hoàn tất câu này"}`,
        );
      }

      const sourceWavPath = path.join(active.workingDirectory, "master.wav");
      if (!fs.existsSync(sourceWavPath)) {
        throw new Error("Pipeline Đồng Bộ Phụ Đề không tạo được Master WAV.");
      }

      const videoDuration = videoJob.metadata?.durationSeconds;
      if (!videoDuration || !Number.isFinite(videoDuration)) {
        throw new Error("Không xác định được thời lượng video nguồn.");
      }
      const predictedTimelineEnd = active.timelineJob.items.reduce(
        (maximum, item) =>
          Math.max(
            maximum,
            item.endTime,
            item.startTime + (item.finalDuration || item.targetDuration),
          ),
        0,
      );
      const shouldTrim = predictedTimelineEnd > videoDuration;
      const jobDirectory = this.manager.getJobDirectory(videoJobId);
      if (!jobDirectory) throw new Error("Không tìm thấy thư mục job Video Dubbing.");
      temporaryMasterPath = path.join(
        jobDirectory,
        `.tts-master-${randomBytes(8).toString("hex")}.tmp.wav`,
      );

      if (shouldTrim) {
        this.trimWav(sourceWavPath, temporaryMasterPath, videoDuration);
      } else {
        fs.copyFileSync(sourceWavPath, temporaryMasterPath);
      }

      let duration = this.timeline.getAudioDuration(temporaryMasterPath);
      if (!Number.isFinite(duration) || duration <= 0) {
        throw new Error("Không đọc được thời lượng TTS Master sau xử lý.");
      }
      const sampleTolerance = 1 / SAMPLE_RATE + 0.001;
      if (!shouldTrim && duration > videoDuration + sampleTolerance) {
        const correctedPath = path.join(
          active.workingDirectory,
          "master-duration-limited.wav",
        );
        this.trimWav(temporaryMasterPath, correctedPath, videoDuration);
        fs.copyFileSync(correctedPath, temporaryMasterPath);
        fs.rmSync(correctedPath, { force: true });
        duration = this.timeline.getAudioDuration(temporaryMasterPath);
      }
      if (duration > videoDuration + sampleTolerance) {
        throw new Error(
          `TTS Master dài hơn video (${duration.toFixed(3)}s > ${videoDuration.toFixed(3)}s) sau khi trim.`,
        );
      }
      if (active.cancelled) {
        this.setTerminalStatus(videoJobId, active, "cancelled");
        return;
      }

      this.manager.completeMasterGeneration(
        videoJobId,
        temporaryMasterPath,
        duration,
        active.timelineJob.items
          .filter(
            (item) =>
              item.status === "completed" &&
              Number.isFinite(item.startTime) &&
              Number.isFinite(item.finalDuration || item.targetDuration) &&
              (item.finalDuration || item.targetDuration) > 0,
          )
          .map((item) => ({
            startTime: item.startTime,
            durationSeconds: item.finalDuration || item.targetDuration,
            text: item.text,
          })),
      );
      temporaryMasterPath = undefined;
      this.timeline.onMasterUpdated?.(videoJobId);
    } catch (error) {
      if (active.cancelled) {
        this.setTerminalStatus(videoJobId, active, "cancelled");
      } else {
        const message =
          error instanceof Error ? error.message : "Không thể tạo TTS Master.";
        const subtitleAudioItems = this.getSubtitleAudioItems(videoJobId).map((item) =>
          item.status === "generating"
            ? { ...item, status: "failed" as const, error: message }
            : item,
        );
        this.writeSubtitleAudioItems(videoJobId, subtitleAudioItems);
        const previous = this.manager.getJob(videoJobId)?.masterGeneration;
        this.manager.setMasterGeneration(videoJobId, {
          status: "failed",
          progressPercent: previous?.progressPercent || 0,
          completedSentences: previous?.completedSentences || 0,
          totalSentences: previous?.totalSentences || 0,
          durationSeconds: previous?.durationSeconds,
          sizeBytes: previous?.sizeBytes,
          error: message,
        });
      }
    } finally {
      const cleanupErrors: string[] = [];
      if (temporaryMasterPath) {
        try {
          fs.rmSync(temporaryMasterPath, { force: true });
        } catch (error) {
          const message =
            error instanceof Error ? error.message : String(error);
          cleanupErrors.push(message);
          console.error("[VideoDubbing] Không thể dọn WAV Master tạm:", error);
        }
      }
      try {
        fs.rmSync(active.workingDirectory, { recursive: true, force: true });
      } catch (error) {
        const message =
          error instanceof Error ? error.message : String(error);
        cleanupErrors.push(message);
        console.error("[VideoDubbing] Không thể dọn thư mục TTS tạm:", error);
      }
      try {
        this.timeline.removeJob(active.timelineJob.id);
      } catch (error) {
        const message =
          error instanceof Error ? error.message : String(error);
        cleanupErrors.push(message);
        console.error("[VideoDubbing] Không thể dọn trạng thái timeline:", error);
      } finally {
        this.activeJobs.delete(videoJobId);
      }
      if (cleanupErrors.length > 0) {
        const previous = this.manager.getJob(videoJobId)?.masterGeneration;
        if (previous) {
          this.manager.setMasterGeneration(videoJobId, {
            ...previous,
            status: "failed",
            error: `Không thể dọn dữ liệu tạm của TTS Master: ${cleanupErrors.join("; ")}`,
          });
        }
      }
    }
  }

  private setTerminalStatus(
    videoJobId: string,
    active: ActiveGeneration,
    status: "cancelled",
  ): void {
    const previous = this.manager.getJob(videoJobId)?.masterGeneration;
    this.manager.setMasterGeneration(videoJobId, {
      status,
      progressPercent: previous?.progressPercent || 0,
      completedSentences: previous?.completedSentences || 0,
      totalSentences: previous?.totalSentences || active.timelineJob.items.length,
      durationSeconds: previous?.durationSeconds,
      sizeBytes: previous?.sizeBytes,
    });
  }

  private trimWav(
    inputPath: string,
    outputPath: string,
    durationSeconds: number,
  ): void {
    const result = spawnSync(
      this.timeline.ffmpegPath,
      [
        "-nostdin",
        "-hide_banner",
        "-loglevel",
        "error",
        "-y",
        "-i",
        inputPath,
        "-t",
        String(durationSeconds),
        "-map",
        "0:a:0",
        "-c:a",
        "pcm_s16le",
        "-ar",
        String(SAMPLE_RATE),
        "-ac",
        "1",
        outputPath,
      ],
      { encoding: "utf8", windowsHide: true, timeout: 120_000 },
    );
    if (result.error || result.status !== 0) {
      throw new Error(
        `Không thể trim TTS Master theo thời lượng video: ${
          result.error?.message ||
          result.stderr?.trim() ||
          `FFmpeg exit ${result.status}`
        }`,
      );
    }
  }
}
