import React from "react";
import { useVideoDubbing } from "../VideoDubbingTab/VideoDubbingContext";

export default function SubtitleAudioTimelineTrack(props) {
  const context = useVideoDubbing();
  const {
    activeTextTrackId,
    endSceneDurationSeconds,
    endSceneEnabled,
    job,
    previewSubtitleCues,
    seekSubtitleTimeline,
    selectedSubtitleCue,
    selectedSubtitleCues,
    selectedTextOverlay,
    setActiveTextTrackId,
    setSelectedSubtitleCue,
    setSelectedSubtitleCues,
    setSelectedTextOverlay,
    startSubtitleTimelineDrag,
    subtitleTimelineCursor,
    subtitleTimelineDuration,
    subtitleTimelineItems,
    subtitleTimelineLaneEnds,
    subtitleTimelineScrollRef,
    subtitleTimelineStep,
    subtitleTimelineTicks,
    subtitleTimelineTrackRef,
    subtitleTimelineWidth,
    textOverlays,
    textTimelineLanes,
    textTracks,
    requestMasterEdit,
    runMasterEditAction,
    showTtsMasterTimeline,
  } = { ...context, ...props };
  return <div></div>;
}
