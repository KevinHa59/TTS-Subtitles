import VideoDubbingAudioTimeline from "../VideoDubbingAudioTimeline";
import SubtitleTimelineSection from "./SubtitleTimelineSection";

import { useVideoDubbing } from "./VideoDubbingContext";

export default function TimelineWorkspace(props) {
  const context = useVideoDubbing();
  const {
    activeSubtitleAudioFilterCount,
    activeTextTrackId,
    addTextOverlayToTrack,
    adjustSubtitleAudioCueTiming,
    applySelectedTextOverlayToTrack,
    changeSubtitleTimelineZoom,
    combineSubtitleAudioCueAbove,
    commitSubtitleAudioCueText,
    deleteActiveTextTrack,
    deleteSubtitleAudioCue,
    endSceneDurationSeconds,
    endSceneEnabled,
    filteredSubtitleAudioInput,
    fitSubtitleTimelineToPanel,
    isMasterGenerating,
    isMediaProcessing,
    job,
    mixerSettings,
    playSubtitleAudio,
    previewSubtitleCues,
    rebuildMasterFromSubtitleAudio,
    regenerateSubtitleAudioWithDraft,
    renderSubtitleTimingAdjustment,
    requestMasterEdit,
    saveEndSceneForCurrentVideo,
    seekSubtitleTimeline,
    selectedSubtitleCue,
    selectedTextOverlay,
    selectedVoice,
    setActiveTextTrackId,
    setSelectedSubtitleCue,
    setSelectedTextOverlay,
    setSubtitleAudioDrafts,
    setSubtitleAudioFilterOpen,
    setSubtitleAudioMaxCharacterCount,
    setSubtitleAudioShortFilterEnabled,
    setSubtitleAudioSimilarFilterEnabled,
    setSubtitleAudioSpecialCharactersFilterEnabled,
    setSubtitleAudioTimingStepMs,
    setSubtitlesEnabled,
    setTextOverlays,
    setTextTracks,
    setTimelineWorkspaceTab,
    startSubtitleTimelineDrag,
    subtitleAudioDrafts,
    subtitleAudioError,
    subtitleAudioFilterOpen,
    subtitleAudioInput,
    subtitleAudioItems,
    subtitleAudioMasterBusy,
    subtitleAudioMaxCharacterCount,
    subtitleAudioPlayingId,
    subtitleAudioRegeneratingId,
    subtitleAudioShortFilterEnabled,
    subtitleAudioSimilarFilterEnabled,
    subtitleAudioSpecialCharactersFilterEnabled,
    subtitleAudioSyncing,
    subtitleAudioTimingStepMs,
    subtitleFontOptions,
    subtitleTimelineDuration,
    subtitleTimelineItems,
    subtitleTimelineLaneEnds,
    subtitleTimelineMinZoom,
    subtitleTimelineScrollRef,
    subtitleTimelineTicks,
    subtitleTimelineTrackRef,
    subtitleTimelineWidth,
    subtitleTimelineZoom,
    textOverlays,
    textTimelineLanes,
    textTracks,
    timelineWorkspaceTab,
    updateMixerSetting,
    updatePreviewSubtitleCues,
    updateSelectedTextOverlay,
    video,
  } = { ...context, ...props };
  return (
    <div className="space-y-3">
      {timelineWorkspaceTab === "subtitle" && <SubtitleTimelineSection />}
      {timelineWorkspaceTab === "audio" && job && (
        <VideoDubbingAudioTimeline
          jobId={job.id}
          duration={job.metadata?.durationSeconds || 1}
          zoom={subtitleTimelineZoom}
          onZoomChange={changeSubtitleTimelineZoom}
          onSeek={seekSubtitleTimeline}
          vocalsAvailable={Boolean(job.separation?.vocalsSizeBytes)}
          instrumentalAvailable={Boolean(job.separation?.instrumentalSizeBytes)}
          ttsMasterAvailable={Boolean(
            job.masterGeneration?.sizeBytes &&
            job.masterGeneration.durationSeconds !== undefined,
          )}
          ttsMasterVersion={
            job.masterGeneration?.audioVersion ||
            job.masterGeneration?.sizeBytes ||
            0
          }
          masterEdit={job.masterEdit}
          onSplitMaster={() => requestMasterEdit(job.id, "split")}
          onMergeMaster={() => requestMasterEdit(job.id, "merge")}
          onMoveMasterClip={(clips) =>
            requestMasterEdit(job.id, "clips", clips)
          }
          mixerSettings={mixerSettings}
          onToggleMute={(track) =>
            updateMixerSetting(track, {
              muted: !mixerSettings[track].muted,
            })
          }
        />
      )}
    </div>
  );
}
