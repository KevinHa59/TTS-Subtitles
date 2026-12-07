import type { Story, StoryTimelineCue } from "../../../types/story";

export type { StoryTimelineCue } from "../../../types/story";

export function createStoryTimelineCues(story: Story): StoryTimelineCue[] {
  const defaultGapSec = (story.gapMs ?? 300) / 1000;
  let currentTime = 0;

  return story.paragraphs.map((paragraph, index) => {
    const pauseValue = paragraph.pauseBefore;
    const hasCustomPause =
      pauseValue !== undefined &&
      pauseValue !== null &&
      String(pauseValue).trim() !== "" &&
      !Number.isNaN(Number(pauseValue));
    const defaultPauseSec = index === 0 ? 0 : defaultGapSec;
    const extraPauseSec = hasCustomPause ? Number(pauseValue) : 0;
    const pauseSec = defaultPauseSec + extraPauseSec;

    currentTime = Math.max(0, currentTime + pauseSec);
    const duration =
      paragraph.duration ||
      Math.max(1, Number((paragraph.text.length * 0.08).toFixed(2)));
    const startTime = currentTime;
    const endTime = startTime + duration;
    currentTime = endTime;

    return {
      id: paragraph.id,
      paragraphId: paragraph.id,
      characterId: paragraph.characterId,
      text: paragraph.text,
      audioUrl: paragraph.audioUrl || "",
      startTime,
      endTime,
      voiceEffectPresetId: paragraph.voiceEffectPresetId,
      voiceEffectSettings: paragraph.voiceEffectSettings,
    };
  });
}
