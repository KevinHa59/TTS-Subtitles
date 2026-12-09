import { Button, Divider, Paper, Stack } from "@mui/material";
import { Download, LoaderCircle } from "lucide-react";
import React from "react";

export const renderVideoActionsHelper = (
  targetJob,

  job,
  isAutoPipelineRunning,
  finalMix,
  videoExport,

  allVideosRunning,
  allVideosActionDisabled,

  canStartAutoPipeline,
  canRenderFinalMix,
  canExportVideo,

  logoUploading,
  separationAvailability,

  audioUpdateErrors,

  resolveSrtDownload,
  downloadSrtForJob,
  updateRenderedAudio,

  startAutoPipeline,
  cancelAutoPipeline,

  startFinalMix,
  cancelFinalMix,

  startVideoExport,
  cancelMediaTask,

  runAllVideosAction,
) => {
  const isCurrentJob = job?.id === targetJob.id;
  const autoPipelineRunning = isCurrentJob && isAutoPipelineRunning;
  const finalMixRunning = isCurrentJob && finalMix?.status === "running";
  const exportRunning = isCurrentJob && videoExport?.status === "running";
  const hasSrtToDownload = Boolean(resolveSrtDownload(targetJob));
  const hasVideoToDownload = Boolean(
    targetJob.exportedVideoFileName && targetJob.videoExport?.sizeBytes,
  );
  const audioUpdateRunning =
    targetJob.videoExport?.status === "running" &&
    targetJob.videoExport.detail?.toLowerCase().includes("audio");
  return (
    <Paper
      sx={(theme) => ({
        display: "flex",
        flexDirection: "column",
        // gap: 1.5,
        width: "100%",
        background: theme.palette.background.default,
        overflow: "hidden",
        gap: "1px",
      })}
    >
      <Stack direction="row" spacing="1px">
        <Button
          fullWidth
          variant="contained"
          size="small"
          onClick={() =>
            void (autoPipelineRunning
              ? cancelAutoPipeline()
              : startAutoPipeline())
          }
          disabled={
            allVideosRunning ||
            !isCurrentJob ||
            (!autoPipelineRunning && !canStartAutoPipeline)
          }
          title={
            autoPipelineRunning
              ? "Hủy Auto Pipeline"
              : "Tạo TTS Master cho video này"
          }
          sx={{ fontSize: "12px", borderRadius: 0 }}
          aria-label={
            autoPipelineRunning
              ? "Hủy Auto Pipeline"
              : `TTS ${targetJob.fileName}`
          }
        >
          {autoPipelineRunning ? "Hủy TTS" : "TTS"}
        </Button>
        <Divider orientation="vertical" flexItem />
        <Button
          fullWidth
          variant="contained"
          size="small"
          onClick={(event) => {
            event.stopPropagation();
            void runAllVideosAction("demucs", [targetJob]);
          }}
          disabled={
            allVideosActionDisabled ||
            !targetJob.metadata?.audioCodec ||
            targetJob.separation?.status === "processing" ||
            separationAvailability?.status !== "ready"
          }
          title={
            targetJob.separation?.status === "processing"
              ? "Demucs đang chạy"
              : separationAvailability?.status === "ready"
                ? "Tách vocals và instrumental cho video này"
                : separationAvailability?.message || "Demucs chưa sẵn sàng"
          }
          sx={{ fontSize: "12px", borderRadius: 0 }}
          aria-label={`Demucs ${targetJob.fileName}`}
        >
          {targetJob.separation?.status === "processing"
            ? "Đang tách"
            : "Demucs"}
        </Button>
        <Divider orientation="vertical" flexItem />
        <Button
          fullWidth
          variant="contained"
          size="small"
          onClick={() =>
            void (exportRunning
              ? cancelMediaTask("export")
              : startVideoExport())
          }
          disabled={
            allVideosRunning ||
            !isCurrentJob ||
            (!exportRunning && (!canExportVideo || logoUploading))
          }
          title={exportRunning ? "Hủy export" : "Export video"}
          sx={{ fontSize: "12px", borderRadius: 0 }}
          aria-label={
            exportRunning ? "Hủy export" : `Render ${targetJob.fileName}`
          }
        >
          {exportRunning ? "Hủy" : "Render"}
        </Button>
        <Divider orientation="vertical" flexItem />
        <Button
          fullWidth
          variant="contained"
          size="small"
          onClick={(event) => {
            event.stopPropagation();
            downloadSrtForJob(targetJob);
          }}
          disabled={!hasSrtToDownload}
          title={
            hasSrtToDownload
              ? "Tải phụ đề SRT đã chỉnh sửa"
              : "Video này chưa có phụ đề"
          }
          sx={{ fontSize: "12px", borderRadius: 0 }}
          aria-label={`Tải SRT ${targetJob.fileName}`}
        >
          <Download className="h-3.5 w-3.5" />
          <span>SRT</span>
        </Button>
        <Divider orientation="vertical" flexItem />
        {hasVideoToDownload ? (
          <a
            href={`/api/video-dubbing/jobs/${targetJob.id}/download`}
            download={
              targetJob.exportedVideoFileName ||
              `${targetJob.fileName.replace(/\.[^.]+$/, "")}_merged.mp4`
            }
            onClick={(event) => event.stopPropagation()}
            title={
              targetJob.videoExport?.status === "stale"
                ? "Tải MP4 đã render trước đó (cài đặt hiện tại đã thay đổi)"
                : "Tải video đã render"
            }
            aria-label={`Tải Video ${targetJob.fileName}`}
            className="inline-flex items-center justify-center gap-1 rounded-none border border-emerald-500/35 bg-emerald-950/20 px-1.5 py-1 text-xs font-semibold text-emerald-100 hover:bg-emerald-950/40"
          >
            <Download className="h-3.5 w-3.5" />
            <span>MP4</span>
          </a>
        ) : (
          <Button
            fullWidth
            variant="contained"
            size="small"
            disabled
            title="Render video trước khi tải"
            aria-label={`Tải Video ${targetJob.fileName} (chưa sẵn sàng)`}
            sx={{ fontSize: "12px", borderRadius: 0 }}
          >
            <Download className="h-3.5 w-3.5" />
            <span>MP4</span>
          </Button>
        )}
      </Stack>
      <Divider />
      <Stack direction="row" spacing="1px" sx={{ width: "100%" }}>
        <Button
          size="small"
          variant="contained"
          fullWidth
          onClick={() =>
            void (finalMixRunning ? cancelFinalMix() : startFinalMix())
          }
          disabled={
            allVideosRunning ||
            !isCurrentJob ||
            (!finalMixRunning && !canRenderFinalMix)
          }
          title={finalMixRunning ? "Hủy render final mix" : "Render final mix"}
          sx={{ fontSize: "12px", borderRadius: 0 }}
          aria-label={
            finalMixRunning
              ? "Hủy render final mix"
              : `Mix Audio ${targetJob.fileName}`
          }
        >
          {finalMixRunning ? "Hủy Mix" : "Mix Audio"}
        </Button>
        <Divider orientation="vertical" flexItem />
        <Button
          size="small"
          variant="contained"
          fullWidth
          onClick={(event) => {
            event.stopPropagation();
            void updateRenderedAudio(targetJob);
          }}
          disabled={
            !hasVideoToDownload ||
            targetJob.videoExport?.status === "running" ||
            targetJob.finalMix?.status === "running" ||
            allVideosRunning
          }
          title={
            !hasVideoToDownload
              ? "Hãy render video trước"
              : "Thay audio MP4 bằng Final Mix mới, không mã hóa lại hình ảnh"
          }
          sx={{ fontSize: "12px", borderRadius: 0 }}
          aria-label={`Cập nhật Audio MP4 ${targetJob.fileName}`}
        >
          {audioUpdateRunning && (
            <LoaderCircle className="h-3.5 w-3.5 animate-spin" />
          )}
          {audioUpdateRunning
            ? "Đang cập nhật Audio MP4…"
            : "⚡ Cập nhật Audio MP4"}
        </Button>
      </Stack>
      {audioUpdateErrors[targetJob.id] && (
        <p className="text-[10px] leading-snug text-rose-300" role="alert">
          {audioUpdateErrors[targetJob.id]}
        </p>
      )}
    </Paper>
  );
};
