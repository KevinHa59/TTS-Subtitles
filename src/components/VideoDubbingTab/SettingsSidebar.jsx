import {
  ChevronDown,
  Divide,
  ListVideo,
  ListVideoIcon,
  Settings2Icon,
  SettingsIcon,
  VideoIcon,
} from "lucide-react";
import AutoPipelineSection from "./AutoPipelineSection";
import TtsMasterGenerateSection from "./TtsMasterGenerateSection";
import VideoQueueSection from "./VideoQueueSection";
import VoiceSeparationSection from "./VoiceSeparationSection";
import CustomTabMenu from "../customs/CustomTabMenu";
import { Button, Divider, IconButton, Stack } from "@mui/material";

export default function SettingsSidebar({
  activeProject,
  allSrtDownloadTargets,
  allVideosAction,
  allVideosActionDisabled,
  allVideosJobs,
  allVideosRunning,
  allVideosTtsReady,
  autoPipelineConfig,
  autoPipelineDemucsEnabled,
  autoPipelineExpanded,
  autoPipelineSaving,
  canGenerateMaster,
  canStartSeparation,
  cancelMaster,
  cancelSeparation,
  createMaster,
  downloadAllSrts,
  finalMix,
  handleQueueDrop,
  handleSrtChange,
  handleVideoChange,
  hasFinalMix,
  hasMasterAudio,
  isAutoPipelineRunning,
  isFinalMixCurrent,
  isMasterGenerating,
  isSeparationProcessing,
  job,
  leftPanelTab,
  masterError,
  masterGeneration,
  masterPanelExpanded,
  maxSpeed,
  minSpeed,
  mixerError,
  mixerSettings,
  mixerSettingsSaved,
  mixerTouchedRef,
  mixerTrackAvailability,
  mixerVolumeDrafts,
  openSrtBrowser,
  onImportRawSrts,
  originalAudioVolumePercent,
  previewError,
  previewSourceVideo,
  previewVideoRow,
  projectJobItems,
  queueRowCount,
  queueRows,
  queueRunning,
  queueStates,
  removeQueuedSource,
  renderCoverEditorButton,
  renderJobProcessingBar,
  renderVideoActions,
  runAllVideosAction,
  saveAutoPipelineConfig,
  selectedVoiceId,
  separation,
  separationAvailability,
  separationBackendLabel,
  separationElapsedSeconds,
  separationError,
  separationHeartbeatFresh,
  separationPanelExpanded,
  setAutoPipelineDemucsEnabled,
  setAutoPipelineExpanded,
  setDetailRowIndex,
  setFileDetailsOpen,
  setLeftPanelTab,
  setMasterPanelExpanded,
  setMaxSpeed,
  setMinSpeed,
  setMixerVolumeDrafts,
  setOriginalAudioVolumePercent,
  setQueueStates,
  setSelectedVoiceId,
  setSeparationPanelExpanded,
  setSettingsCollapsed,
  setSpeedPriority,
  settingsCollapsed,
  settingsSyncMessage,
  settingsSyncRunning,
  speedPriority,
  srtDownloadMessage,
  srtInputRef,
  startSeparation,
  subtitleFiles,
  syncSettingsToAllVideos,
  updateMixerSetting,
  videoFiles,
  videoInputRef,
  videoWorkspaceTab,
  voices,
  voicesError,
}) {
  const settingsTabs = [
    { id: "setting", icon: <Settings2Icon />, title: "Cài đặt chung" },
    { id: "videos", icon: <ListVideoIcon />, title: "Danh sách video" },
  ];

  return (
    <div
      className={`h-full min-h-0 overflow-y-auto border-r border-slate-800 bg-slate-900/40 flex flex-col divide-y divide-slate-800 rounded-none scrollbar-thin xl:col-start-1 xl:row-start-3 ${settingsCollapsed ? "min-w-0" : ""}`}
    >
      <CustomTabMenu
        items={settingsTabs}
        iconOnly={true}
        header={
          <Stack>
            <IconButton
              sx={{ borderRadius: 0, p: 1, color: "text.secondary" }}
              onClick={() => setSettingsCollapsed((value) => !value)}
            >
              <ChevronDown
                className={`h-4 w-4 transition-transform ${settingsCollapsed ? "-rotate-90" : "rotate-90"}`}
              />
            </IconButton>
            <Divider />
          </Stack>
        }
      >
        <CustomTabMenu.Panel value="setting">
          {(job?.status === "completed" || queueRowCount > 0) && (
            <AutoPipelineSection
              autoPipelineConfig={autoPipelineConfig}
              autoPipelineDemucsEnabled={autoPipelineDemucsEnabled}
              autoPipelineExpanded={autoPipelineExpanded}
              autoPipelineSaving={autoPipelineSaving}
              finalMix={finalMix}
              hasFinalMix={hasFinalMix}
              hasMasterAudio={hasMasterAudio}
              isAutoPipelineRunning={isAutoPipelineRunning}
              isFinalMixCurrent={isFinalMixCurrent}
              job={job}
              maxSpeed={maxSpeed}
              minSpeed={minSpeed}
              mixerError={mixerError}
              mixerSettings={mixerSettings}
              mixerSettingsSaved={mixerSettingsSaved}
              mixerTouchedRef={mixerTouchedRef}
              mixerTrackAvailability={mixerTrackAvailability}
              mixerVolumeDrafts={mixerVolumeDrafts}
              originalAudioVolumePercent={originalAudioVolumePercent}
              previewError={previewError}
              queueRunning={queueRunning}
              saveAutoPipelineConfig={saveAutoPipelineConfig}
              selectedVoiceId={selectedVoiceId}
              separationAvailability={separationAvailability}
              setAutoPipelineDemucsEnabled={setAutoPipelineDemucsEnabled}
              setAutoPipelineExpanded={setAutoPipelineExpanded}
              setMaxSpeed={setMaxSpeed}
              setMinSpeed={setMinSpeed}
              setMixerVolumeDrafts={setMixerVolumeDrafts}
              setOriginalAudioVolumePercent={setOriginalAudioVolumePercent}
              setSelectedVoiceId={setSelectedVoiceId}
              setSpeedPriority={setSpeedPriority}
              speedPriority={speedPriority}
              updateMixerSetting={updateMixerSetting}
              videoFiles={videoFiles}
              videoWorkspaceTab={videoWorkspaceTab}
              voices={voices}
              voicesError={voicesError}
            />
          )}

          <TtsMasterGenerateSection
            canGenerateMaster={canGenerateMaster}
            cancelMaster={cancelMaster}
            createMaster={createMaster}
            hasMasterAudio={hasMasterAudio}
            isAutoPipelineRunning={isAutoPipelineRunning}
            isMasterGenerating={isMasterGenerating}
            job={job}
            masterError={masterError}
            masterGeneration={masterGeneration}
            masterPanelExpanded={masterPanelExpanded}
            setMasterPanelExpanded={setMasterPanelExpanded}
          />

          {job &&
            (job.status === "completed" ||
              Boolean(
                separation?.vocalsSizeBytes ||
                separation?.instrumentalSizeBytes,
              )) && (
              <VoiceSeparationSection
                canStartSeparation={canStartSeparation}
                cancelSeparation={cancelSeparation}
                isAutoPipelineRunning={isAutoPipelineRunning}
                isSeparationProcessing={isSeparationProcessing}
                job={job}
                separation={separation}
                separationAvailability={separationAvailability}
                separationBackendLabel={separationBackendLabel}
                separationElapsedSeconds={separationElapsedSeconds}
                separationError={separationError}
                separationHeartbeatFresh={separationHeartbeatFresh}
                separationPanelExpanded={separationPanelExpanded}
                setSeparationPanelExpanded={setSeparationPanelExpanded}
                startSeparation={startSeparation}
              />
            )}
        </CustomTabMenu.Panel>
        <CustomTabMenu.Panel value="videos">
          <VideoQueueSection
            activeProject={activeProject}
            allSrtDownloadTargets={allSrtDownloadTargets}
            allVideosAction={allVideosAction}
            allVideosActionDisabled={allVideosActionDisabled}
            allVideosJobs={allVideosJobs}
            allVideosRunning={allVideosRunning}
            allVideosTtsReady={allVideosTtsReady}
            downloadAllSrts={downloadAllSrts}
            onImportRawSrts={onImportRawSrts}
            handleQueueDrop={handleQueueDrop}
            handleSrtChange={handleSrtChange}
            handleVideoChange={handleVideoChange}
            job={job}
            openSrtBrowser={openSrtBrowser}
            previewSourceVideo={previewSourceVideo}
            previewVideoRow={previewVideoRow}
            projectJobItems={projectJobItems}
            queueRowCount={queueRowCount}
            queueRows={queueRows}
            queueRunning={queueRunning}
            queueStates={queueStates}
            removeQueuedSource={removeQueuedSource}
            renderCoverEditorButton={renderCoverEditorButton}
            renderJobProcessingBar={renderJobProcessingBar}
            renderVideoActions={renderVideoActions}
            runAllVideosAction={runAllVideosAction}
            separationAvailability={separationAvailability}
            setDetailRowIndex={setDetailRowIndex}
            setFileDetailsOpen={setFileDetailsOpen}
            setQueueStates={setQueueStates}
            settingsSyncMessage={settingsSyncMessage}
            settingsSyncRunning={settingsSyncRunning}
            srtDownloadMessage={srtDownloadMessage}
            srtInputRef={srtInputRef}
            subtitleFiles={subtitleFiles}
            syncSettingsToAllVideos={syncSettingsToAllVideos}
            videoFiles={videoFiles}
            videoInputRef={videoInputRef}
          />
        </CustomTabMenu.Panel>
      </CustomTabMenu>
    </div>
  );
}
