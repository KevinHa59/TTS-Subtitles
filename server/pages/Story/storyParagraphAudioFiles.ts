import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import type { StoryParagraph } from "../../../src/types/story";

interface AudioFileMove {
  source: string;
  destination: string;
  temporary: string;
}

export function remapStoryParagraphAudioFiles(
  audioDirectory: string,
  previousParagraphs: StoryParagraph[],
  nextParagraphs: StoryParagraph[],
) {
  const nextParagraphsById = new Map(
    nextParagraphs.map((paragraph) => [paragraph.id, paragraph]),
  );
  const moves: AudioFileMove[] = [];

  for (const previousParagraph of previousParagraphs) {
    const nextParagraph = nextParagraphsById.get(previousParagraph.id);
    if (
      !nextParagraph ||
      previousParagraph.index === nextParagraph.index ||
      previousParagraph.status !== "completed" ||
      !previousParagraph.audioUrl ||
      nextParagraph.status !== "completed" ||
      !nextParagraph.audioUrl
    ) {
      continue;
    }

    const previousAudioPath = path.join(
      audioDirectory,
      `para_${previousParagraph.index}.wav`,
    );
    if (!fs.existsSync(previousAudioPath)) continue;

    for (const suffix of [".wav", ".source.wav"]) {
      const source = path.join(
        audioDirectory,
        `para_${previousParagraph.index}${suffix}`,
      );
      if (!fs.existsSync(source)) continue;
      moves.push({
        source,
        destination: path.join(
          audioDirectory,
          `para_${nextParagraph.index}${suffix}`,
        ),
        temporary: path.join(audioDirectory, `.reindex-${randomUUID()}.tmp`),
      });
    }
  }

  if (!moves.length) return;

  const stagedMoves: AudioFileMove[] = [];
  const backedUpDestinations: Array<{
    destination: string;
    backup: string;
  }> = [];
  const finalizedMoves: AudioFileMove[] = [];

  try {
    for (const move of moves) {
      fs.renameSync(move.source, move.temporary);
      stagedMoves.push(move);
    }
    for (const move of moves) {
      if (!fs.existsSync(move.destination)) continue;
      const backup = path.join(
        audioDirectory,
        `.reindex-backup-${randomUUID()}.tmp`,
      );
      fs.renameSync(move.destination, backup);
      backedUpDestinations.push({ destination: move.destination, backup });
    }
    for (const move of moves) {
      fs.renameSync(move.temporary, move.destination);
      finalizedMoves.push(move);
    }
  } catch (error) {
    for (const move of [...finalizedMoves].reverse()) {
      if (fs.existsSync(move.destination)) {
        fs.renameSync(move.destination, move.temporary);
      }
    }
    for (const { destination, backup } of backedUpDestinations.reverse()) {
      if (fs.existsSync(backup)) fs.renameSync(backup, destination);
    }
    for (const move of [...stagedMoves].reverse()) {
      if (fs.existsSync(move.temporary)) {
        fs.renameSync(move.temporary, move.source);
      }
    }
    throw error;
  }

  for (const { backup } of backedUpDestinations) {
    fs.rmSync(backup, { force: true });
  }
}

export function resolveStoryParagraphAudioIndex(
  paragraphs: StoryParagraph[],
  requestedIndex: number,
  paragraphId?: string,
) {
  const paragraph = paragraphId
    ? paragraphs.find((item) => item.id === paragraphId)
    : paragraphs.find((item) => item.index === requestedIndex);
  return paragraph && Number.isInteger(paragraph.index) && paragraph.index > 0
    ? paragraph.index
    : undefined;
}
