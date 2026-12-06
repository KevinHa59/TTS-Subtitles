export const resolveSrtDownloadHelper = (
  targetJob,
  queueRows,
  subtitleCueOverridesByVideoId,
  job,
  srt,
  activeProject,
  fileStem,
) => {
  const queueRow = queueRows.find(
    ({ video: queuedVideo }) => queuedVideo?.job?.id === targetJob.id,
  );
  const hasTimelineOverride = Object.prototype.hasOwnProperty.call(
    subtitleCueOverridesByVideoId,
    targetJob.id,
  );
  const cues = hasTimelineOverride
    ? subtitleCueOverridesByVideoId[targetJob.id]
    : queueRow?.subtitle?.analysis?.items?.length
      ? queueRow.subtitle.analysis.items
      : job?.id === targetJob.id && srt?.analysis?.items?.length
        ? srt.analysis.items
        : targetJob.overlaySettings?.subtitles || [];
  if (!cues?.some((cue) => typeof cue.text === "string" && cue.text.trim())) {
    return null;
  }
  const matchedProjectSrt = activeProject?.sourceSrts?.find(
    (source) =>
      source.videoId === targetJob.id ||
      (!source.videoId &&
        source.matchByName !== false &&
        fileStem(source.fileName) === fileStem(targetJob.fileName)),
  );
  const originalFileName =
    queueRow?.subtitle?.fileName ||
    matchedProjectSrt?.fileName ||
    (activeProject?.activeJobId === targetJob.id
      ? activeProject.srt?.fileName
      : undefined);
  return {
    fileName:
      originalFileName?.split(/[\\/]/).pop() ||
      `${
        targetJob.fileName
          .split(/[\\/]/)
          .pop()
          ?.replace(/\.[^.]+$/, "") || "subtitles"
      }.srt`,
    cues: [...cues],
  };
};
