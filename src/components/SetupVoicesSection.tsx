import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Download,
  LoaderCircle,
  RefreshCw,
  Trash2,
  Volume2,
  X,
} from "lucide-react";

type DownloadState = "not_downloaded" | "downloading" | "ready" | "error";

interface SupertonicEngineStatus {
  id: string;
  name: string;
  description: string;
  status: DownloadState;
  sizeBytes: number;
  downloadedBytes: number;
  totalBytes: number;
  downloadProgress: number;
  downloadSpeedMb: number;
  currentFile?: string;
  error?: string;
}

interface SupertonicVoiceStatus {
  id: string;
  voiceKey: string;
  name: string;
  gender: "female" | "male" | "neutral";
  tag: string;
  description: string;
  sizeBytes: number;
  status: DownloadState;
  downloadedBytes: number;
  totalBytes: number;
  downloadProgress: number;
  isReadyForUse: boolean;
  error?: string;
}

interface SupertonicStatusResponse {
  success: boolean;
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

function formatSize(bytes: number): string {
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }
  return `${Math.round(bytes / 1024)} KB`;
}

async function readJson(response: Response) {
  if (!response.headers.get("content-type")?.includes("application/json")) {
    throw new Error(`Máy chủ không trả về JSON (HTTP ${response.status}).`);
  }
  const body = await response.json();
  if (!response.ok || body.success === false) {
    throw new Error(body.error || body.message || "Yêu cầu không thành công.");
  }
  return body;
}

export default function SetupVoicesSection({
  onVoicesChanged,
}: {
  onVoicesChanged?: () => void;
}) {
  const [status, setStatus] = useState<SupertonicStatusResponse | null>(null);
  const [error, setError] = useState("");
  const [busyAction, setBusyAction] = useState("");
  const lastReadyCountRef = useRef<number | null>(null);

  const refreshStatus = useCallback(async () => {
    try {
      const body = (await readJson(
        await fetch("/api/supertonic/status"),
      )) as SupertonicStatusResponse;
      setStatus(body);
      setError("");
      if (
        lastReadyCountRef.current !== null &&
        lastReadyCountRef.current !== body.readyVoiceCount
      ) {
        onVoicesChanged?.();
      }
      lastReadyCountRef.current = body.readyVoiceCount;
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    }
  }, [onVoicesChanged]);

  useEffect(() => {
    void refreshStatus();
    const timer = window.setInterval(() => {
      void refreshStatus();
    }, 1200);
    return () => window.clearInterval(timer);
  }, [refreshStatus]);

  const runAction = async (
    actionId: string,
    endpoint: string,
    method: "POST" | "DELETE" = "POST",
  ) => {
    setBusyAction(actionId);
    setError("");
    try {
      await readJson(await fetch(endpoint, { method }));
      await refreshStatus();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setBusyAction("");
    }
  };

  const handleDeleteCore = () => {
    if (
      !window.confirm(
        "Xóa bộ lõi ONNX Supertonic 3 (~380 MB) khỏi máy? Các giọng Supertonic sẽ tạm không sử dụng được cho đến khi tải lại.",
      )
    ) {
      return;
    }
    void runAction("delete-core", "/api/supertonic/core", "DELETE");
  };

  const handleDeleteVoice = (voice: SupertonicVoiceStatus) => {
    if (!window.confirm(`Xóa giọng "${voice.name}" khỏi máy?`)) return;
    void runAction(
      `delete-voice:${voice.voiceKey}`,
      `/api/supertonic/voices/${encodeURIComponent(voice.voiceKey)}`,
      "DELETE",
    );
  };

  const engine = status?.engine;
  const activeDownload = status?.activeDownload;
  const allVoicesReady =
    Boolean(status) &&
    status!.readyVoiceCount === status!.totalVoiceCount &&
    status!.totalVoiceCount > 0;

  return (
    <section className="overflow-hidden rounded-2xl border border-slate-800 bg-slate-950/35">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 px-4 py-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="flex items-center gap-1.5 text-sm font-bold text-white">
              <Volume2 className="h-4 w-4 text-emerald-400" />
              Voices · Supertone Supertonic 3
            </h3>
            {status && (
              <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                {status.readyVoiceCount}/{status.totalVoiceCount} giọng sẵn sàng
              </span>
            )}
          </div>
          <p className="mt-1 text-[11px] text-slate-500">
            Tải bộ lõi ONNX (~380 MB) và danh sách Voices từ{" "}
            <span className="font-mono text-slate-400">
              Supertone/supertonic-3
            </span>{" "}
            (31 ngôn ngữ, có Tiếng Việt). Tải xong có thể dùng ngay như các
            model khác.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {!allVoicesReady && !activeDownload?.active && (
            <button
              type="button"
              disabled={Boolean(busyAction)}
              onClick={() =>
                void runAction("download-all", "/api/supertonic/download/all")
              }
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500/15 px-3 py-1.5 text-[11px] font-semibold text-emerald-200 hover:bg-emerald-500/25 disabled:opacity-40"
            >
              {busyAction === "download-all" ? (
                <LoaderCircle className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Download className="h-3.5 w-3.5" />
              )}
              Tải tất cả
            </button>
          )}
          <button
            type="button"
            onClick={() => void refreshStatus()}
            className="rounded-lg p-2 text-slate-400 hover:bg-slate-800 hover:text-white"
            aria-label="Làm mới danh sách Voices"
          >
            <RefreshCw className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <div className="space-y-3 p-4">
        {error && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-lg border border-rose-500/30 bg-rose-950/30 p-2.5 text-[11px] text-rose-200"
          >
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {activeDownload?.active && (
          <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-3">
            <div className="mb-1.5 flex items-center justify-between gap-3 text-[11px] text-slate-300">
              <span className="truncate font-mono">
                Đang tải: {activeDownload.currentFile || "Đang chuẩn bị..."}
              </span>
              <span className="shrink-0 font-mono text-emerald-300">
                {formatSize(activeDownload.downloadedBytes)} /{" "}
                {formatSize(activeDownload.totalBytes)}
                {activeDownload.speedMb > 0
                  ? ` · ${activeDownload.speedMb} MB/s`
                  : ""}{" "}
                · {activeDownload.progressPercent}%
              </span>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-slate-800">
              <div
                className="h-full bg-emerald-400 transition-all"
                style={{ width: `${activeDownload.progressPercent}%` }}
              />
            </div>
            <button
              type="button"
              disabled={Boolean(busyAction)}
              onClick={() =>
                void runAction("cancel", "/api/supertonic/download/cancel")
              }
              className="mt-2 inline-flex items-center gap-1 text-[10px] text-rose-300 hover:text-rose-200 disabled:opacity-40"
            >
              <X className="h-3 w-3" />
              Hủy tải xuống
            </button>
          </div>
        )}

        {/* Core ONNX Engine Card */}
        {engine && (
          <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-3">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-white">
                  <span>{engine.name}</span>
                  {engine.status === "ready" ? (
                    <span className="inline-flex items-center gap-1 text-[10px] text-emerald-300">
                      <CheckCircle2 className="h-3 w-3" />
                      Đã tải · {formatSize(engine.sizeBytes)}
                    </span>
                  ) : engine.status === "downloading" ? (
                    <span className="inline-flex items-center gap-1 text-[10px] text-emerald-300">
                      <LoaderCircle className="h-3 w-3 animate-spin" />
                      Đang tải {engine.downloadProgress}%
                    </span>
                  ) : engine.status === "error" ? (
                    <span className="text-[10px] text-rose-300">Tải lỗi</span>
                  ) : (
                    <span className="text-[10px] text-slate-500">
                      Chưa tải · ~{formatSize(engine.sizeBytes)}
                    </span>
                  )}
                </div>
                <p className="mt-1 text-[10px] leading-relaxed text-slate-500">
                  {engine.description}
                </p>
                {engine.status === "error" && engine.error && (
                  <p className="mt-1 break-words text-[10px] text-rose-300">
                    {engine.error}
                  </p>
                )}
              </div>

              {engine.status === "ready" ? (
                <button
                  type="button"
                  disabled={Boolean(busyAction) || Boolean(activeDownload?.active)}
                  onClick={handleDeleteCore}
                  className="inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-1 text-[10px] text-rose-300 hover:bg-rose-500/10 disabled:opacity-40"
                >
                  <Trash2 className="h-3 w-3" />
                  Xóa core
                </button>
              ) : engine.status === "downloading" ? (
                <button
                  type="button"
                  disabled={Boolean(busyAction)}
                  onClick={() =>
                    void runAction("cancel", "/api/supertonic/download/cancel")
                  }
                  className="inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-1 text-[10px] text-amber-200 hover:bg-amber-500/10 disabled:opacity-40"
                >
                  <X className="h-3 w-3" />
                  Hủy
                </button>
              ) : (
                <button
                  type="button"
                  disabled={Boolean(busyAction)}
                  onClick={() =>
                    void runAction("core", "/api/supertonic/download/core")
                  }
                  className="inline-flex shrink-0 items-center gap-1 rounded-md bg-emerald-500/15 px-2.5 py-1 text-[10px] font-semibold text-emerald-200 hover:bg-emerald-500/25 disabled:opacity-40"
                >
                  {busyAction === "core" ? (
                    <LoaderCircle className="h-3 w-3 animate-spin" />
                  ) : (
                    <Download className="h-3 w-3" />
                  )}
                  Tải Core
                </button>
              )}
            </div>
          </div>
        )}

        {/* Voices List */}
        <div>
          <div className="mb-2 flex items-center justify-between text-[11px] font-semibold text-slate-300">
            <span>Danh sách Voices (Supertonic 3)</span>
            <span className="text-[10px] font-normal text-slate-500">
              Tự động tải kèm Core ONNX nếu máy chưa có
            </span>
          </div>

          <div className="grid gap-2 sm:grid-cols-2">
            {status?.voices.map((voice) => {
              const isBusy = busyAction === `voice:${voice.voiceKey}`;
              const isFemale = voice.gender === "female";
              return (
                <div
                  key={voice.id}
                  className="rounded-xl border border-slate-800 bg-slate-900/60 p-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5 text-xs font-semibold text-white">
                        <span>{voice.name}</span>
                        <span
                          className={`rounded px-1.5 py-0.5 text-[9px] font-semibold ${
                            isFemale
                              ? "border border-rose-500/30 bg-rose-500/15 text-rose-300"
                              : "border border-sky-500/30 bg-sky-500/15 text-sky-300"
                          }`}
                        >
                          {isFemale ? "Nữ" : "Nam"}
                        </span>
                        {voice.isReadyForUse ? (
                          <span className="inline-flex items-center gap-1 text-[10px] text-emerald-300">
                            <CheckCircle2 className="h-3 w-3" />
                            Sẵn sàng
                          </span>
                        ) : voice.status === "ready" ? (
                          <span className="text-[10px] text-amber-300">
                            Đã tải style · cần Core
                          </span>
                        ) : voice.status === "downloading" ? (
                          <span className="inline-flex items-center gap-1 text-[10px] text-emerald-300">
                            <LoaderCircle className="h-3 w-3 animate-spin" />
                            Đang tải {voice.downloadProgress}%
                          </span>
                        ) : voice.status === "error" ? (
                          <span className="text-[10px] text-rose-300">
                            Tải lỗi
                          </span>
                        ) : (
                          <span className="text-[10px] text-slate-500">
                            Chưa tải · {formatSize(voice.sizeBytes)}
                          </span>
                        )}
                      </div>
                      <p className="mt-1 text-[10px] leading-relaxed text-slate-500">
                        {voice.description}
                      </p>
                      {voice.status === "error" && voice.error && (
                        <p className="mt-1 break-words text-[10px] text-rose-300">
                          {voice.error}
                        </p>
                      )}
                    </div>

                    {voice.status === "ready" ? (
                      <button
                        type="button"
                        disabled={Boolean(busyAction)}
                        onClick={() => handleDeleteVoice(voice)}
                        className="inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-1 text-[10px] text-rose-300 hover:bg-rose-500/10 disabled:opacity-40"
                      >
                        <Trash2 className="h-3 w-3" />
                        Xóa
                      </button>
                    ) : voice.status === "downloading" ? (
                      <button
                        type="button"
                        disabled={Boolean(busyAction)}
                        onClick={() =>
                          void runAction(
                            "cancel",
                            "/api/supertonic/download/cancel",
                          )
                        }
                        className="inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-1 text-[10px] text-amber-200 hover:bg-amber-500/10 disabled:opacity-40"
                      >
                        <X className="h-3 w-3" />
                        Hủy
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={Boolean(busyAction)}
                        onClick={() =>
                          void runAction(
                            `voice:${voice.voiceKey}`,
                            `/api/supertonic/voices/${encodeURIComponent(voice.voiceKey)}/download`,
                          )
                        }
                        className="inline-flex shrink-0 items-center gap-1 rounded-md bg-emerald-500/15 px-2.5 py-1 text-[10px] font-semibold text-emerald-200 hover:bg-emerald-500/25 disabled:opacity-40"
                      >
                        {isBusy ? (
                          <LoaderCircle className="h-3 w-3 animate-spin" />
                        ) : (
                          <Download className="h-3 w-3" />
                        )}
                        Tải
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
            {!status && !error && (
              <p className="text-[11px] text-slate-500">
                Đang lấy danh sách Voices Supertonic 3…
              </p>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
