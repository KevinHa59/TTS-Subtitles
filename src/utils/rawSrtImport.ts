export interface RawSrtBlock {
  fileName: string;
  content: string;
}

export interface RawSrtVideo {
  id?: string;
  name: string;
  job?: { id?: string };
}

export interface MatchedRawSrtBlock extends RawSrtBlock {
  videoId: string;
}

export function parseRawSrtBlocks(rawText: string): RawSrtBlock[] {
  const lines = rawText.replace(/^\uFEFF/, "").split(/\r?\n/);
  const headers: Array<{ lineIndex: number; contentStartIndex: number; fileName: string }> = [];
  const timestampPattern =
    /^\d{2,}:\d{2}:\d{2}[,.]\d{1,3}\s+-->\s+\d{2,}:\d{2}:\d{2}[,.]\d{1,3}$/;

  for (let lineIndex = 0; lineIndex < lines.length; lineIndex++) {
    const fileName = lines[lineIndex].trim();
    if (!/^.+\.srt$/i.test(fileName)) continue;

    let contentStartIndex = lineIndex + 1;
    while (contentStartIndex < lines.length && !lines[contentStartIndex].trim()) {
      contentStartIndex++;
    }

    if ((lines[contentStartIndex] || "").replace(/^\uFEFF/, "").trim() !== "1") continue;
    if (!timestampPattern.test((lines[contentStartIndex + 1] || "").trim())) continue;

    headers.push({ lineIndex, contentStartIndex, fileName });
  }

  return headers.flatMap((header, index) => {
    const endIndex = headers[index + 1]?.lineIndex ?? lines.length;
    const content = lines.slice(header.contentStartIndex, endIndex).join("\n").trim();
    return content ? [{ fileName: header.fileName, content }] : [];
  });
}

export function matchRawSrtBlocksToVideos(
  blocks: readonly RawSrtBlock[],
  videos: readonly RawSrtVideo[],
): { matched: MatchedRawSrtBlock[]; skipped: string[] } {
  const matched: MatchedRawSrtBlock[] = [];
  const skipped: string[] = [];
  const assignedVideoIds = new Set<string>();

  for (const block of blocks) {
    const candidates = new Map<string, RawSrtVideo>();
    for (const video of videos) {
      if (normalizeFileStem(video.name) !== normalizeFileStem(block.fileName)) continue;
      const videoId = video.job?.id || video.id;
      if (videoId) candidates.set(videoId, video);
    }

    if (candidates.size !== 1) {
      skipped.push(block.fileName);
      continue;
    }

    const videoId = candidates.keys().next().value;
    if (!videoId || assignedVideoIds.has(videoId)) {
      skipped.push(block.fileName);
      continue;
    }

    assignedVideoIds.add(videoId);
    matched.push({ ...block, videoId });
  }

  return { matched, skipped };
}

function normalizeFileStem(fileName: string): string {
  const name = fileName.split(/[\\/]/).pop() || fileName;
  return name.replace(/\.[^.]+$/, "").trim().toLocaleLowerCase();
}
