import type { StoryParagraph } from "../../../types/story";

function updateParagraphAudioUrl(
  audioUrl: string,
  paragraphId: string,
  index: number,
) {
  const isAbsoluteUrl = /^[a-z][a-z\d+.-]*:/i.test(audioUrl);
  const url = new URL(audioUrl, "http://story.local");
  const nextPath = url.pathname.replace(
    /(\/paragraph-audio\/)\d+$/,
    (_match, prefix: string) => `${prefix}${index}`,
  );
  if (nextPath === url.pathname && url.searchParams.get("paragraphId") === paragraphId) {
    return audioUrl;
  }

  url.pathname = nextPath;
  url.searchParams.set("paragraphId", paragraphId);
  return isAbsoluteUrl
    ? url.toString()
    : `${url.pathname}${url.search}${url.hash}`;
}

export function reindexStoryParagraphs(
  paragraphs: StoryParagraph[],
) {
  return paragraphs.map((paragraph, index) => {
    const nextIndex = index + 1;
    const audioUrl = paragraph.audioUrl
      ? updateParagraphAudioUrl(
          paragraph.audioUrl,
          paragraph.id,
          nextIndex,
        )
      : undefined;
    if (paragraph.index === nextIndex && paragraph.audioUrl === audioUrl) {
      return paragraph;
    }
    return {
      ...paragraph,
      index: nextIndex,
      audioUrl,
    };
  });
}

export function removeStoryParagraphs(
  paragraphs: StoryParagraph[],
  paragraphIds: string[],
) {
  const deletedIds = new Set(paragraphIds);
  if (!paragraphs.some((paragraph) => deletedIds.has(paragraph.id))) {
    return paragraphs;
  }
  return reindexStoryParagraphs(
    paragraphs.filter((paragraph) => !deletedIds.has(paragraph.id)),
  );
}
