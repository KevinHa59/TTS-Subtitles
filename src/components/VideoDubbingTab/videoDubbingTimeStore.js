import { useSyncExternalStore } from "react";

let previewCurrentTime = 0;
let subtitleTimelineCursor = 0;

const previewListeners = new Set();
const cursorListeners = new Set();

const subscribePreviewCurrentTime = (listener) => {
  previewListeners.add(listener);
  return () => previewListeners.delete(listener);
};

const subscribeSubtitleTimelineCursor = (listener) => {
  cursorListeners.add(listener);
  return () => cursorListeners.delete(listener);
};

export function getPreviewCurrentTime() {
  return previewCurrentTime;
}

export function getSubtitleTimelineCursor() {
  return subtitleTimelineCursor;
}

export function setVideoDubbingPreviewTimes(previewTime, cursorTime = previewTime) {
  const previewChanged = previewCurrentTime !== previewTime;
  const cursorChanged = subtitleTimelineCursor !== cursorTime;
  if (!previewChanged && !cursorChanged) return;

  previewCurrentTime = previewTime;
  subtitleTimelineCursor = cursorTime;

  if (previewChanged) {
    previewListeners.forEach((listener) => listener());
  }
  if (cursorChanged) {
    cursorListeners.forEach((listener) => listener());
  }
}

export function usePreviewCurrentTime() {
  return useSyncExternalStore(
    subscribePreviewCurrentTime,
    getPreviewCurrentTime,
    getPreviewCurrentTime,
  );
}

export function usePreviewTimeSelector(selector) {
  return useSyncExternalStore(
    subscribePreviewCurrentTime,
    () => selector(previewCurrentTime),
    () => selector(previewCurrentTime),
  );
}

export function useSubtitleTimelineCursor() {
  return useSyncExternalStore(
    subscribeSubtitleTimelineCursor,
    getSubtitleTimelineCursor,
    getSubtitleTimelineCursor,
  );
}

export function useSubtitleTimelineCursorSelector(selector) {
  return useSyncExternalStore(
    subscribeSubtitleTimelineCursor,
    () => selector(subtitleTimelineCursor),
    () => selector(subtitleTimelineCursor),
  );
}
