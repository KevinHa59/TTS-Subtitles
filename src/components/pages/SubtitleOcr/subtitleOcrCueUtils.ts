export type EditableSubtitleCue = {
  startTime: number;
  endTime: number;
  text: string;
  translatedText?: string;
};

export type CueGroupAction = "merge" | "join" | "delete";

export function applyCueGroupAction<T extends EditableSubtitleCue>(
  cues: T[],
  selectedIndices: number[],
  action: CueGroupAction,
  preferredIndex?: number,
): T[] {
  const indices = [...new Set(selectedIndices)]
    .filter((index) => Number.isInteger(index) && index >= 0 && index < cues.length)
    .sort((left, right) => left - right);

  if (!indices.length) return cues;
  if (action !== "delete" && indices.length < 2) return cues;

  const selected = new Set(indices);
  if (action === "delete") {
    return cues.filter((_cue, index) => !selected.has(index));
  }

  const firstIndex = indices[0];
  const firstCue = cues[
    action === "merge" && preferredIndex !== undefined && selected.has(preferredIndex)
      ? preferredIndex
      : firstIndex
  ];
  const lastCue = cues[indices[indices.length - 1]];
  const joinedTranslations = indices
    .map((index) => cues[index].translatedText?.trim() || "")
    .filter(Boolean)
    .join(" ");
  const mergedCue = action === "merge"
    ? { ...firstCue, startTime: cues[firstIndex].startTime, endTime: lastCue.endTime }
    : {
      ...firstCue,
      endTime: lastCue.endTime,
      text: indices.map((index) => cues[index].text.trim()).filter(Boolean).join(" "),
      translatedText: joinedTranslations || undefined,
    };

  return cues.flatMap((cue, index) => {
    if (index === firstIndex) return [mergedCue];
    if (selected.has(index)) return [];
    return [cue];
  });
}
