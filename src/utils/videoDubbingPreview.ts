import type { VideoDubbingSubtitleAudioClip } from "../types/videoDubbing";

export interface PreviewMediaElement {
  currentTime: number;
  duration: number;
  paused: boolean;
  ended: boolean;
  play(): Promise<void>;
  pause(): void;
  dispose?: () => void;
}

const END_TOLERANCE_SECONDS = 0.04;
const DRIFT_TOLERANCE_SECONDS = 0.12;

export class VideoDubbingPreviewController {
  private playing = false;
  private interval: ReturnType<typeof setInterval> | null = null;
  private disposed = false;

  constructor(
    private readonly video: PreviewMediaElement,
    private readonly tracks: PreviewMediaElement[],
    private readonly durationSeconds: number,
    private readonly onTimeUpdate: (timeSeconds: number) => void,
    private readonly onError: (error: unknown) => void,
  ) {}

  async play(): Promise<void> {
    if (this.disposed) throw new Error("Video preview đã được đóng.");
    if (this.video.currentTime >= this.durationSeconds - END_TOLERANCE_SECONDS) {
      this.seek(0);
    }

    this.syncTrackPositions(this.video.currentTime);
    const playPromises: Promise<void>[] = [this.video.play()];
    for (const track of this.tracks) {
      if (this.trackHasAudioAt(track, this.video.currentTime)) {
        playPromises.push(track.play());
      } else {
        track.pause();
      }
    }
    this.playing = true;
    this.startClock();
    try {
      await Promise.all(playPromises);
    } catch (error) {
      this.pause();
      throw error;
    }
  }

  pause(): void {
    this.playing = false;
    this.stopClock();
    this.video.pause();
    for (const track of this.tracks) track.pause();
    this.onTimeUpdate(this.clampTime(this.video.currentTime));
  }

  seek(timeSeconds: number): void {
    const seekTo = this.clampTime(timeSeconds);
    this.video.currentTime = seekTo;
    this.syncTrackPositions(seekTo);
    if (seekTo >= this.durationSeconds - END_TOLERANCE_SECONDS) {
      this.pause();
    }
    this.onTimeUpdate(seekTo);
  }

  async restart(): Promise<void> {
    this.seek(0);
    await this.play();
  }

  sync(): void {
    if (!this.playing || this.disposed) return;
    const videoTime = this.clampTime(this.video.currentTime);
    if (
      this.video.ended ||
      videoTime >= this.durationSeconds - END_TOLERANCE_SECONDS
    ) {
      this.video.pause();
      for (const track of this.tracks) track.pause();
      this.playing = false;
      this.stopClock();
      this.onTimeUpdate(this.durationSeconds);
      return;
    }

    for (const track of this.tracks) {
      if (!this.trackHasAudioAt(track, videoTime)) {
        track.pause();
        continue;
      }
      if (Math.abs(track.currentTime - videoTime) > DRIFT_TOLERANCE_SECONDS) {
        track.currentTime = videoTime;
      }
      if (track.paused) {
        void track.play().catch((error: unknown) => this.onError(error));
      }
    }
    this.onTimeUpdate(videoTime);
  }

  dispose(): void {
    if (this.disposed) return;
    this.playing = false;
    this.stopClock();
    this.video.pause();
    for (const track of this.tracks) track.pause();
    this.disposed = true;
  }

  private syncTrackPositions(timeSeconds: number): void {
    for (const track of this.tracks) {
      const duration = Number.isFinite(track.duration)
        ? Math.max(0, track.duration)
        : this.durationSeconds;
      const position = Math.min(timeSeconds, duration);
      track.currentTime = position;
      if (timeSeconds >= duration - END_TOLERANCE_SECONDS) {
        track.pause();
      }
    }
  }

  private trackHasAudioAt(
    track: PreviewMediaElement,
    timeSeconds: number,
  ): boolean {
    return (
      (!Number.isFinite(track.duration) ||
        timeSeconds < track.duration - END_TOLERANCE_SECONDS)
    );
  }

  private clampTime(timeSeconds: number): number {
    if (!Number.isFinite(timeSeconds)) return 0;
    return Math.max(0, Math.min(this.durationSeconds, timeSeconds));
  }

  private startClock(): void {
    this.stopClock();
    this.interval = setInterval(() => this.sync(), 100);
  }

  private stopClock(): void {
    if (this.interval === null) return;
    clearInterval(this.interval);
    this.interval = null;
  }
}

const CUE_PREVIEW_LOOKAHEAD_SECONDS = 10;
const CUE_PREVIEW_PRELOAD_CONCURRENCY = 4;

/**
 * Virtual PreviewMediaElement that plays individual subtitle cue TTS audio clips
 * directly through Web Audio so timeline edits (drag/split/re-TTS) can be
 * previewed immediately without rebuilding TTS Master first.
 */
export class SubtitleAudioClipsPreviewTrack implements PreviewMediaElement {
  private clips: VideoDubbingSubtitleAudioClip[];
  private readonly bufferCache = new Map<string, AudioBuffer>();
  private readonly inflightLoads = new Map<string, Promise<AudioBuffer | null>>();
  private readonly activeSources = new Map<
    string,
    { source: AudioBufferSourceNode; startTime: number }
  >();
  private _paused = true;
  private basePosition = 0;
  private baseContextTime = 0;
  private disposed = false;
  private playGeneration = 0;
  private preloadGeneration = 0;

  constructor(
    private readonly context: AudioContext,
    private readonly destination: AudioNode,
    public readonly duration: number,
    initialClips: VideoDubbingSubtitleAudioClip[],
    private readonly onError?: (error: unknown) => void,
  ) {
    this.clips = [...initialClips];
    this.preloadNearby(0);
  }

  get paused(): boolean {
    return this._paused;
  }

  get ended(): boolean {
    return !this._paused && this.currentTime >= this.duration - END_TOLERANCE_SECONDS;
  }

  get currentTime(): number {
    if (this._paused) return this.basePosition;
    const elapsed = Math.max(0, this.context.currentTime - this.baseContextTime);
    const now = Math.min(this.duration, this.basePosition + elapsed);
    this.scheduleWindow(now);
    return now;
  }

  set currentTime(timeSeconds: number) {
    const clamped = Math.max(
      0,
      Math.min(this.duration, Number.isFinite(timeSeconds) ? timeSeconds : 0),
    );
    this.basePosition = clamped;
    this.baseContextTime = this.context.currentTime;
    this.stopAllSources();
    this.preloadNearby(clamped);
    if (!this._paused && !this.disposed) {
      this.scheduleWindow(clamped);
    }
  }

  async play(): Promise<void> {
    if (this.disposed) return;
    const generation = ++this.playGeneration;
    const now = this.basePosition;
    // Ensure any clip covering or immediately following the playhead is decoded before starting
    const immediateClips = this.clips.filter((clip) => {
      const end = clip.startTime + clip.durationSeconds;
      return end > now + 0.005 && clip.startTime <= now + 1.5;
    });
    if (immediateClips.length > 0) {
      await Promise.all(immediateClips.map((clip) => this.loadClipBuffer(clip)));
    }
    if (this.disposed || generation !== this.playGeneration) return;
    this._paused = false;
    this.basePosition = now;
    this.baseContextTime = this.context.currentTime;
    this.scheduleWindow(now);
    this.preloadNearby(now);
  }

  pause(): void {
    this.playGeneration += 1;
    if (!this._paused) {
      const elapsed = Math.max(0, this.context.currentTime - this.baseContextTime);
      this.basePosition = Math.min(this.duration, this.basePosition + elapsed);
      this._paused = true;
    }
    this.stopAllSources();
  }

  updateClips(nextClips: VideoDubbingSubtitleAudioClip[]): void {
    if (this.disposed) return;
    this.clips = [...nextClips];
    const validIds = new Set(nextClips.map((clip) => clip.id));
    for (const cachedId of [...this.bufferCache.keys()]) {
      if (!validIds.has(cachedId)) this.bufferCache.delete(cachedId);
    }
    const now = this.currentTime;
    this.stopAllSources();
    this.preloadNearby(now);
    if (!this._paused) {
      this.scheduleWindow(now);
    }
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.playGeneration += 1;
    this.preloadGeneration += 1;
    this._paused = true;
    this.stopAllSources();
    this.bufferCache.clear();
    this.inflightLoads.clear();
  }

  private stopAllSources(): void {
    for (const { source } of this.activeSources.values()) {
      try {
        source.onended = null;
        source.stop();
        source.disconnect();
      } catch {
        // Source may already be stopped
      }
    }
    this.activeSources.clear();
  }

  private scheduleWindow(now: number): void {
    if (this._paused || this.disposed) return;
    const horizon = now + CUE_PREVIEW_LOOKAHEAD_SECONDS;
    for (const clip of this.clips) {
      const clipStart = clip.startTime;
      const clipEnd = clipStart + clip.durationSeconds;
      if (clipEnd <= now + 0.005 || clipStart > horizon) {
        const existing = this.activeSources.get(clip.id);
        if (existing && clipStart > horizon) {
          try {
            existing.source.onended = null;
            existing.source.stop();
            existing.source.disconnect();
          } catch {
            // ignore
          }
          this.activeSources.delete(clip.id);
        }
        continue;
      }
      const existing = this.activeSources.get(clip.id);
      if (existing && existing.startTime === clipStart) continue;
      if (existing) {
        try {
          existing.source.onended = null;
          existing.source.stop();
          existing.source.disconnect();
        } catch {
          // ignore
        }
        this.activeSources.delete(clip.id);
      }
      const buffer = this.bufferCache.get(clip.id);
      if (!buffer) {
        void this.loadClipBuffer(clip);
        continue;
      }
      const source = this.context.createBufferSource();
      source.buffer = buffer;
      source.connect(this.destination);
      if (clipStart <= now) {
        const offset = now - clipStart;
        const remaining = Math.min(
          buffer.duration - offset,
          clip.durationSeconds - offset,
        );
        if (remaining <= 0.005) continue;
        source.start(this.context.currentTime, offset, remaining);
      } else {
        const delay = clipStart - now;
        const playDuration = Math.min(buffer.duration, clip.durationSeconds);
        if (playDuration <= 0.005) continue;
        source.start(this.context.currentTime + delay, 0, playDuration);
      }
      this.activeSources.set(clip.id, { source, startTime: clipStart });
      source.onended = () => {
        const current = this.activeSources.get(clip.id);
        if (current?.source === source) {
          this.activeSources.delete(clip.id);
        }
      };
    }
  }

  private loadClipBuffer(
    clip: VideoDubbingSubtitleAudioClip,
  ): Promise<AudioBuffer | null> {
    if (this.disposed || !clip.audioUrl) return Promise.resolve(null);
    const cached = this.bufferCache.get(clip.id);
    if (cached) return Promise.resolve(cached);
    const existing = this.inflightLoads.get(clip.id);
    if (existing) return existing;
    const url = `${clip.audioUrl}?v=${encodeURIComponent(String(clip.updatedAt || clip.id))}`;
    const promise = fetch(url, { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) {
          throw new Error(`Tải audio clip thất bại (${response.status}).`);
        }
        const arrayBuffer = await response.arrayBuffer();
        if (this.disposed) return null;
        const audioBuffer = await this.context.decodeAudioData(arrayBuffer);
        if (this.disposed) return null;
        this.bufferCache.set(clip.id, audioBuffer);
        if (!this._paused) {
          this.scheduleWindow(this.currentTime);
        }
        return audioBuffer;
      })
      .catch((error) => {
        if (!this.disposed) this.onError?.(error);
        return null;
      })
      .finally(() => {
        this.inflightLoads.delete(clip.id);
      });
    this.inflightLoads.set(clip.id, promise);
    return promise;
  }

  private preloadNearby(centerTime: number): void {
    const generation = ++this.preloadGeneration;
    const pending = this.clips
      .filter(
        (clip) =>
          clip.audioUrl &&
          !this.bufferCache.has(clip.id) &&
          !this.inflightLoads.has(clip.id),
      )
      .sort((a, b) => {
        const aFuture = a.startTime + a.durationSeconds >= centerTime ? 0 : 1;
        const bFuture = b.startTime + b.durationSeconds >= centerTime ? 0 : 1;
        if (aFuture !== bFuture) return aFuture - bFuture;
        return (
          Math.abs(a.startTime - centerTime) - Math.abs(b.startTime - centerTime)
        );
      });
    if (pending.length === 0) return;

    let cursor = 0;
    const runWorker = async () => {
      while (cursor < pending.length) {
        if (this.disposed || generation !== this.preloadGeneration) return;
        const clip = pending[cursor++];
        if (clip) await this.loadClipBuffer(clip);
      }
    };
    const workerCount = Math.min(CUE_PREVIEW_PRELOAD_CONCURRENCY, pending.length);
    for (let i = 0; i < workerCount; i += 1) {
      void runWorker();
    }
  }
}
