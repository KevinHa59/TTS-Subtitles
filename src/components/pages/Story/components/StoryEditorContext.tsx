import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type Dispatch,
  type ReactNode,
  type SetStateAction,
} from "react";
import type {
  Story,
  StoryParagraph,
  StoryProgress,
} from "../../../../types/story";
import type { VoiceOption } from "../storyCharacterUtils";
import {
  reindexStoryParagraphs,
  removeStoryParagraphs,
} from "../storyParagraphUtils";

export type StoryProjectSummary = Pick<Story, "id" | "title"> & {
  paragraphsCount?: number;
  backgroundImageUrl?: string | null;
};

interface StoryEditorContextValue {
  projects: StoryProjectSummary[];
  activeProject: Story | null;
  setActiveProject: Dispatch<SetStateAction<Story | null>>;
  cleanAudio: boolean;
  setCleanAudio: Dispatch<SetStateAction<boolean>>;
  isStoppingAudioGeneration: boolean;
  playingParagraphId: string | null;
  voices: VoiceOption[];
  isLoadingProjects: boolean;
  loadingProjectId: string | null;
  deletingProjectId: string | null;
  isSavingProject: boolean;
  projectListOpen: boolean;
  error: string | null;
  voiceError: string | null;
  setProjectListOpen: Dispatch<SetStateAction<boolean>>;
  loadProjects: () => Promise<void>;
  openProject: (projectId: string) => Promise<void>;
  createChapter: (title: string) => Promise<void>;
  activateChapter: (chapterId: string) => Promise<void>;
  renameChapter: (chapterId: string, title: string) => Promise<void>;
  closeProject: () => void;
  deleteProject: (projectId: string) => Promise<void>;
  updateParagraphText: (paragraphIndex: number, text: string) => void;
  updateParagraphPause: (
    paragraphIndex: number,
    pauseBefore: number | undefined,
  ) => void;
  replaceProjectParagraphs: (paragraphs: StoryParagraph[]) => void;
  updateParagraphCharacter: (
    paragraphIndex: number,
    characterId: string,
  ) => void;
  mergeParagraphWithPrevious: (paragraphId: string) => void;
  deleteParagraph: (paragraphId: string) => void;
  deleteParagraphs: (paragraphIds: string[]) => void;
  canMergeSelectedParagraphs: (paragraphIds: string[]) => boolean;
  mergeSelectedParagraphs: (paragraphIds: string[]) => void;
  startAudioGeneration: (paragraphIds?: string[]) => Promise<void>;
  stopAudioGeneration: () => Promise<void>;
  stopParagraphPlayback: () => void;
  toggleParagraphPlayback: (paragraph: StoryParagraph) => void;
  clearAllAudio: () => Promise<void>;
  saveProject: (project?: Story) => Promise<void>;
  saveProjectWithResult: (project?: Story) => Promise<boolean>;
}

const StoryEditorContext = createContext<StoryEditorContextValue | null>(null);

function getMergeableParagraphGroups(
  paragraphs: StoryParagraph[],
  selectedIds: Set<string>,
  gapMs: number,
) {
  const groups: StoryParagraph[][] = [];
  const defaultGapSec = (gapMs ?? 300) / 1000;
  let index = 0;

  while (index < paragraphs.length) {
    const first = paragraphs[index];
    if (!selectedIds.has(first.id)) {
      index += 1;
      continue;
    }

    const group = [first];
    index += 1;
    while (index < paragraphs.length) {
      const paragraph = paragraphs[index];
      const pauseValue = paragraph.pauseBefore;
      const extraPauseSec =
        pauseValue !== undefined &&
        pauseValue !== null &&
        Number.isFinite(Number(pauseValue))
          ? Number(pauseValue)
          : 0;
      const pauseBeforeSec =
        (index === 0 ? 0 : defaultGapSec) + extraPauseSec;
      if (
        !selectedIds.has(paragraph.id) ||
        Math.abs(pauseBeforeSec) > 0.000001 ||
        paragraph.characterId !== first.characterId
      ) {
        break;
      }
      group.push(paragraph);
      index += 1;
    }

    if (group.length > 1) groups.push(group);
  }

  return groups;
}

function invalidateCompletedMaster(story: Story): Story {
  return {
    ...story,
    ...(story.status === "completed"
      ? { status: "idle" as const, masterAudio: undefined }
      : {}),
    timelineMasterAudio: undefined,
  };
}

export function StoryEditorProvider({
  children,
}: {
  children: ReactNode;
}) {
  const [projects, setProjects] = useState<StoryProjectSummary[]>([]);
  const [activeProject, setActiveProject] = useState<Story | null>(null);
  const [cleanAudio, setCleanAudio] = useState(false);
  const [isStoppingAudioGeneration, setIsStoppingAudioGeneration] =
    useState(false);
  const [playingParagraphId, setPlayingParagraphId] = useState<string | null>(
    null,
  );
  const [voices, setVoices] = useState<VoiceOption[]>([]);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [isLoadingProjects, setIsLoadingProjects] = useState(false);
  const [loadingProjectId, setLoadingProjectId] = useState<string | null>(null);
  const [deletingProjectId, setDeletingProjectId] = useState<string | null>(
    null,
  );
  const [isSavingProject, setIsSavingProject] = useState(false);
  const [projectListOpen, setProjectListOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const loadRequestId = useRef(0);
  const storyEventsRef = useRef<EventSource | null>(null);
  const paragraphAudioRef = useRef<HTMLAudioElement | null>(null);
  const paragraphAudioProjectIdRef = useRef<string | null>(null);
  const paragraphAudioUrlRef = useRef<string | null>(null);

  const stopParagraphPlayback = () => {
    const audio = paragraphAudioRef.current;
    if (audio) {
      audio.onended = null;
      audio.onerror = null;
      audio.pause();
    }
    paragraphAudioRef.current = null;
    paragraphAudioProjectIdRef.current = null;
    paragraphAudioUrlRef.current = null;
    setPlayingParagraphId(null);
  };

  const toggleParagraphPlayback = (paragraph: StoryParagraph) => {
    if (!paragraph.audioUrl || !activeProject) return;
    if (playingParagraphId === paragraph.id) {
      stopParagraphPlayback();
      return;
    }

    stopParagraphPlayback();
    const audio = new Audio(paragraph.audioUrl);
    paragraphAudioRef.current = audio;
    paragraphAudioProjectIdRef.current = activeProject.id;
    paragraphAudioUrlRef.current = paragraph.audioUrl;
    setPlayingParagraphId(paragraph.id);

    const finishPlayback = (playbackError?: string) => {
      if (paragraphAudioRef.current !== audio) return;
      paragraphAudioRef.current = null;
      paragraphAudioProjectIdRef.current = null;
      paragraphAudioUrlRef.current = null;
      setPlayingParagraphId(null);
      if (playbackError) setError(playbackError);
    };

    audio.onended = () => finishPlayback();
    audio.onerror = () =>
      finishPlayback(`Không thể phát audio câu ${paragraph.index}.`);
    void audio.play().catch(() => {
      finishPlayback(`Không thể phát audio câu ${paragraph.index}.`);
    });
  };

  const loadProjects = async () => {
    setIsLoadingProjects(true);
    setError(null);
    try {
      const response = await fetch("/api/stories");
      const data = await response.json();
      if (!response.ok || !Array.isArray(data.stories)) {
        throw new Error(data.error || "Không thể tải danh sách dự án.");
      }
      setProjects(data.stories);
    } catch (loadError: unknown) {
      setError(
        loadError instanceof Error
          ? loadError.message
          : "Không thể tải danh sách dự án.",
      );
    } finally {
      setIsLoadingProjects(false);
    }
  };

  const applyStorySnapshot = (snapshot: Story) => {
    setActiveProject((current) => {
      if (current?.id !== snapshot.id) return current;
      const snapshotParagraphs = new Map(
        snapshot.paragraphs.map((paragraph) => [paragraph.id, paragraph]),
      );
      return {
        ...current,
        status: snapshot.status,
        progress: snapshot.progress,
        masterAudio: snapshot.masterAudio,
        timelineMasterAudio: snapshot.timelineMasterAudio,
        error: snapshot.error,
        paragraphs: current.paragraphs.map((paragraph) => {
          const updated = snapshotParagraphs.get(paragraph.id);
          if (
            !updated ||
            paragraph.text !== updated.text ||
            paragraph.characterId !== updated.characterId
          ) {
            return paragraph;
          }
          return {
            ...paragraph,
            status: updated.status,
            audioUrl: updated.audioUrl,
            duration: updated.duration,
            error: updated.error,
          };
        }),
      };
    });
    if (snapshot.status !== "running") {
      setIsStoppingAudioGeneration(false);
    }
  };

  const connectProjectEvents = (projectId: string) => {
    storyEventsRef.current?.close();
    const eventSource = new EventSource(
      `/api/stories/${projectId}/events`,
    );
    storyEventsRef.current = eventSource;

    const parseEventData = <T,>(event: Event): T | null => {
      try {
        return JSON.parse((event as MessageEvent<string>).data) as T;
      } catch (eventError: unknown) {
        setError(
          eventError instanceof Error
            ? `Không thể đọc cập nhật tiến trình: ${eventError.message}`
            : "Không thể đọc cập nhật tiến trình.",
        );
        return null;
      }
    };

    eventSource.addEventListener("story_state", (event) => {
      const snapshot = parseEventData<Story>(event);
      if (snapshot) applyStorySnapshot(snapshot);
    });
    eventSource.addEventListener("story_progress", (event) => {
      const progress = parseEventData<StoryProgress>(event);
      if (progress) {
        setActiveProject((current) =>
          current?.id === projectId ? { ...current, progress } : current,
        );
      }
    });
    eventSource.addEventListener("paragraph_start", (event) => {
      const data = parseEventData<{
        index: number;
        characterId: string;
        text: string;
      }>(event);
      if (!data) return;
      setActiveProject((current) =>
        current?.id === projectId
          ? {
              ...current,
              paragraphs: current.paragraphs.map((paragraph) =>
                paragraph.index === data.index &&
                paragraph.characterId === data.characterId &&
                paragraph.text === data.text
                  ? {
                      ...paragraph,
                      status: "generating",
                      audioUrl: undefined,
                      duration: undefined,
                      voiceEffectPresetId: undefined,
                      voiceEffectSettings: undefined,
                      error: undefined,
                    }
                  : paragraph,
              ),
            }
          : current,
      );
    });
    eventSource.addEventListener("paragraph_completed", (event) => {
      const data = parseEventData<{
        index: number;
        characterId: string;
        text: string;
        duration?: number;
        audioUrl?: string;
      }>(event);
      if (!data) return;
      setActiveProject((current) =>
        current?.id === projectId
          ? {
              ...current,
              paragraphs: current.paragraphs.map((paragraph) =>
                paragraph.index === data.index &&
                paragraph.characterId === data.characterId &&
                paragraph.text === data.text
                  ? {
                      ...paragraph,
                      status: "completed",
                      duration: data.duration,
                      audioUrl: data.audioUrl,
                      error: undefined,
                    }
                  : paragraph,
              ),
            }
          : current,
      );
    });
    eventSource.addEventListener("story_completed", (event) => {
      const snapshot = parseEventData<Story>(event);
      if (snapshot) applyStorySnapshot(snapshot);
    });
    eventSource.addEventListener("story_failed", (event) => {
      const data = parseEventData<{ error?: string }>(event);
      if (!data) return;
      setActiveProject((current) =>
        current?.id === projectId
          ? { ...current, status: "failed", error: data.error }
          : current,
      );
      setIsStoppingAudioGeneration(false);
    });
  };

  useEffect(() => {
    void loadProjects();
    const projectId = new URLSearchParams(window.location.search).get("id");
    if (projectId) void openProject(projectId);

    const loadVoices = async () => {
      try {
        const response = await fetch("/api/voices");
        const data = await response.json();
        if (!response.ok || !Array.isArray(data.voices)) {
          throw new Error(data.error || "Không thể tải danh sách giọng đọc.");
        }
        setVoices(data.voices);
      } catch (loadError: unknown) {
        setVoiceError(
          loadError instanceof Error
            ? loadError.message
            : "Không thể tải danh sách giọng đọc.",
        );
      }
    };
    void loadVoices();
  }, []);

  useEffect(
    () => () => {
      storyEventsRef.current?.close();
      const audio = paragraphAudioRef.current;
      if (audio) {
        audio.onended = null;
        audio.onerror = null;
        audio.pause();
      }
    },
    [],
  );

  useEffect(() => {
    if (!playingParagraphId) return;
    const paragraph = activeProject?.paragraphs.find(
      (item) => item.id === playingParagraphId,
    );
    if (
      !paragraph ||
      !paragraph.audioUrl ||
      activeProject?.id !== paragraphAudioProjectIdRef.current ||
      paragraph.audioUrl !== paragraphAudioUrlRef.current
    ) {
      stopParagraphPlayback();
    }
  }, [activeProject?.id, activeProject?.paragraphs, playingParagraphId]);

  const openProject = async (projectId: string) => {
    const requestId = ++loadRequestId.current;
    setLoadingProjectId(projectId);
    setError(null);
    try {
      const response = await fetch(`/api/stories/${projectId}`);
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || "Không thể mở dự án.");
      }
      if (requestId !== loadRequestId.current) return;
      setActiveProject(data as Story);
      setIsStoppingAudioGeneration(false);
      connectProjectEvents(projectId);
      setProjectListOpen(false);
    } catch (loadError: unknown) {
      if (requestId === loadRequestId.current) {
        setError(
          loadError instanceof Error
            ? loadError.message
            : "Không thể mở dự án.",
        );
      }
    } finally {
      if (requestId === loadRequestId.current) setLoadingProjectId(null);
    }
  };

  const createChapter = async (title: string) => {
    if (!activeProject) throw new Error("Chưa có truyện đang mở.");
    setError(null);
    try {
      const response = await fetch(
        `/api/stories/${activeProject.id}/chapters`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ title }),
        },
      );
      const data = (await response.json()) as Story & { error?: string };
      if (!response.ok) {
        throw new Error(data.error || "Không thể tạo chương.");
      }
      setActiveProject(data);
    } catch (chapterError: unknown) {
      const message =
        chapterError instanceof Error
          ? chapterError.message
          : "Không thể tạo chương.";
      setError(message);
      throw new Error(message);
    }
  };

  const activateChapter = async (chapterId: string) => {
    if (!activeProject) throw new Error("Chưa có truyện đang mở.");
    setError(null);
    try {
      const response = await fetch(
        `/api/stories/${activeProject.id}/chapters/${chapterId}/activate`,
        { method: "POST" },
      );
      const data = (await response.json()) as Story & { error?: string };
      if (!response.ok) {
        throw new Error(data.error || "Không thể mở chương.");
      }
      setActiveProject(data);
    } catch (chapterError: unknown) {
      const message =
        chapterError instanceof Error
          ? chapterError.message
          : "Không thể mở chương.";
      setError(message);
      throw new Error(message);
    }
  };

  const renameChapter = async (chapterId: string, title: string) => {
    if (!activeProject) throw new Error("Chưa có truyện đang mở.");
    setError(null);
    try {
      const response = await fetch(
        `/api/stories/${activeProject.id}/chapters/${chapterId}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ title }),
        },
      );
      const data = (await response.json()) as Story & { error?: string };
      if (!response.ok) {
        throw new Error(data.error || "Không thể đổi tên chương.");
      }
      setActiveProject(data);
    } catch (chapterError: unknown) {
      const message =
        chapterError instanceof Error
          ? chapterError.message
          : "Không thể đổi tên chương.";
      setError(message);
      throw new Error(message);
    }
  };

  const closeProject = () => {
    loadRequestId.current += 1;
    storyEventsRef.current?.close();
    storyEventsRef.current = null;
    stopParagraphPlayback();
    setActiveProject(null);
    setIsStoppingAudioGeneration(false);
    setLoadingProjectId(null);
    setProjectListOpen(false);
  };

  const deleteProject = async (projectId: string) => {
    const project = projects.find((item) => item.id === projectId);
    if (
      !window.confirm(
        `Bạn có chắc chắn muốn xóa dự án "${project?.title || projectId}" không? Thao tác này không thể hoàn tác.`,
      )
    ) {
      return;
    }

    setDeletingProjectId(projectId);
    setError(null);
    try {
      const response = await fetch(`/api/stories/${projectId}`, {
        method: "DELETE",
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || "Không thể xóa dự án.");
      }
      setProjects((current) =>
        current.filter((item) => item.id !== projectId),
      );
      if (activeProject?.id === projectId) {
        loadRequestId.current += 1;
        storyEventsRef.current?.close();
        storyEventsRef.current = null;
        setActiveProject(null);
        setLoadingProjectId(null);
      }
    } catch (deleteError: unknown) {
      setError(
        deleteError instanceof Error
          ? deleteError.message
          : "Không thể xóa dự án.",
      );
    } finally {
      setDeletingProjectId(null);
    }
  };

  const updateParagraphText = (paragraphIndex: number, text: string) => {
    setActiveProject((current) =>
      current
        ? invalidateCompletedMaster({
            ...current,
            paragraphs: current.paragraphs.map((paragraph) =>
              paragraph.index === paragraphIndex
                ? {
                    ...paragraph,
                    text,
                    status:
                      paragraph.text === text ? paragraph.status : "pending",
                    audioUrl:
                      paragraph.text === text ? paragraph.audioUrl : undefined,
                    duration:
                      paragraph.text === text
                        ? paragraph.duration
                        : undefined,
                  }
                : paragraph,
            ),
          })
        : current,
    );
  };

  const updateParagraphPause = (
    paragraphIndex: number,
    pauseBefore: number | undefined,
  ) => {
    setActiveProject((current) => {
      if (!current) return current;
      const pauseChanged = current.paragraphs.some(
        (paragraph) =>
          paragraph.index === paragraphIndex &&
          paragraph.pauseBefore !== pauseBefore,
      );
      const updated = {
        ...current,
        paragraphs: current.paragraphs.map((paragraph) =>
          paragraph.index === paragraphIndex
            ? { ...paragraph, pauseBefore }
            : paragraph,
        ),
      };
      return pauseChanged ? invalidateCompletedMaster(updated) : updated;
    });
  };

  const replaceProjectParagraphs = (paragraphs: StoryParagraph[]) => {
    setActiveProject((current) => {
      if (!current) return current;
      const paragraphsChanged =
        current.paragraphs.length !== paragraphs.length ||
        current.paragraphs.some((paragraph, index) => {
          const replacement = paragraphs[index];
          return (
            !replacement ||
            paragraph.id !== replacement.id ||
            paragraph.index !== replacement.index ||
            paragraph.text !== replacement.text ||
            paragraph.characterId !== replacement.characterId ||
            paragraph.pauseBefore !== replacement.pauseBefore
          );
        });
      const updated = { ...current, paragraphs };
      return paragraphsChanged ? invalidateCompletedMaster(updated) : updated;
    });
  };

  const updateParagraphCharacter = (
    paragraphIndex: number,
    characterId: string,
  ) => {
    setActiveProject((current) => {
      if (!current) return current;
      const characterChanged = current.paragraphs.some(
        (paragraph) =>
          paragraph.index === paragraphIndex &&
          paragraph.characterId !== characterId,
      );
      const updated = {
        ...current,
        paragraphs: current.paragraphs.map((paragraph) =>
          paragraph.index === paragraphIndex
            ? paragraph.characterId === characterId
              ? paragraph
              : {
                  ...paragraph,
                  characterId,
                  status: "pending" as const,
                  audioUrl: undefined,
                  duration: undefined,
                  voiceEffectPresetId: undefined,
                  voiceEffectSettings: undefined,
                }
            : paragraph,
        ),
      };
      return characterChanged ? invalidateCompletedMaster(updated) : updated;
    });
  };

  const mergeParagraphWithPrevious = (paragraphId: string) => {
    setActiveProject((current) => {
      if (!current) return current;
      const currentIndex = current.paragraphs.findIndex(
        (paragraph) => paragraph.id === paragraphId,
      );
      if (currentIndex <= 0) return current;

      const paragraphs = [...current.paragraphs];
      const previousParagraph = paragraphs[currentIndex - 1];
      const currentParagraph = paragraphs[currentIndex];
      paragraphs[currentIndex - 1] = {
        ...previousParagraph,
        text: [previousParagraph.text.trim(), currentParagraph.text.trim()]
          .filter(Boolean)
          .join(" "),
        status: "pending",
        audioUrl: undefined,
        duration: undefined,
        voiceEffectPresetId: undefined,
        voiceEffectSettings: undefined,
      };
      paragraphs.splice(currentIndex, 1);

      return {
        ...current,
        ...(current.status === "completed"
          ? { status: "idle" as const, masterAudio: undefined }
          : {}),
        paragraphs: reindexStoryParagraphs(paragraphs),
      };
    });
  };

  const deleteParagraph = (paragraphId: string) => {
    setActiveProject((current) => {
      if (!current) return current;
      const paragraphs = removeStoryParagraphs(current.paragraphs, [
        paragraphId,
      ]);
      const remainingIds = new Set(paragraphs.map((paragraph) => paragraph.id));
      const paragraphsById = new Map(
        paragraphs.map((paragraph) => [paragraph.id, paragraph]),
      );
      return invalidateCompletedMaster({
        ...current,
        paragraphs,
        timelineCues: current.timelineCues
          ?.filter((cue) => remainingIds.has(cue.paragraphId))
          .map((cue) => {
            const paragraph = paragraphsById.get(cue.paragraphId);
            return paragraph?.audioUrl
              ? { ...cue, audioUrl: paragraph.audioUrl }
              : cue;
          }),
      });
    });
  };

  const deleteParagraphs = (paragraphIds: string[]) => {
    setActiveProject((current) => {
      if (!current) return current;
      const paragraphs = removeStoryParagraphs(
        current.paragraphs,
        paragraphIds,
      );
      const remainingIds = new Set(paragraphs.map((paragraph) => paragraph.id));
      const paragraphsById = new Map(
        paragraphs.map((paragraph) => [paragraph.id, paragraph]),
      );
      return invalidateCompletedMaster({
        ...current,
        paragraphs,
        timelineCues: current.timelineCues
          ?.filter((cue) => remainingIds.has(cue.paragraphId))
          .map((cue) => {
            const paragraph = paragraphsById.get(cue.paragraphId);
            return paragraph?.audioUrl
              ? { ...cue, audioUrl: paragraph.audioUrl }
              : cue;
          }),
      });
    });
  };

  const canMergeSelectedParagraphs = (paragraphIds: string[]) =>
    activeProject
      ? getMergeableParagraphGroups(
          activeProject.paragraphs,
          new Set(paragraphIds),
          activeProject.gapMs,
        ).length > 0
      : false;

  const mergeSelectedParagraphs = (paragraphIds: string[]) => {
    const selectedIds = new Set(paragraphIds);
    setActiveProject((current) => {
      if (!current) return current;
      const groups = getMergeableParagraphGroups(
        current.paragraphs,
        selectedIds,
        current.gapMs,
      );
      if (!groups.length) return current;

      const mergedByFirstId = new Map<string, StoryParagraph>();
      const consumedIds = new Set<string>();
      groups.forEach(([first, ...rest]) => {
        mergedByFirstId.set(first.id, {
          ...first,
          text: [first, ...rest]
            .map((paragraph) => paragraph.text.trim())
            .filter(Boolean)
            .join(" "),
          status: "pending",
          audioUrl: undefined,
          duration: undefined,
          voiceEffectPresetId: undefined,
          voiceEffectSettings: undefined,
        });
        rest.forEach((paragraph) => consumedIds.add(paragraph.id));
      });

      return {
        ...current,
        ...(current.status === "completed"
          ? { status: "idle" as const, masterAudio: undefined }
          : {}),
        paragraphs: reindexStoryParagraphs(
          current.paragraphs
            .filter((paragraph) => !consumedIds.has(paragraph.id))
            .map(
              (paragraph) =>
                mergedByFirstId.get(paragraph.id) || paragraph,
            ),
        ),
      };
    });
  };

  const saveProjectWithResult = async (
    projectToSave = activeProject,
  ): Promise<boolean> => {
    if (!projectToSave) return false;

    setIsSavingProject(true);
    setError(null);
    try {
      const response = await fetch(`/api/stories/${projectToSave.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(projectToSave),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || "Không thể lưu dự án.");
      }
      setActiveProject((current) =>
        current?.id === projectToSave.id
          ? {
              ...data,
              characters: current.characters,
              paragraphs: current.paragraphs,
              timelineCues: current.timelineCues ?? data.timelineCues,
            }
          : current,
      );
      setProjects((current) =>
        current.map((project) =>
          project.id === projectToSave.id
            ? { ...project, title: data.title, paragraphsCount: data.paragraphs.length }
            : project,
        ),
      );
      return true;
    } catch (saveError: unknown) {
      setError(
        saveError instanceof Error ? saveError.message : "Không thể lưu dự án.",
      );
      return false;
    } finally {
      setIsSavingProject(false);
    }
  };

  const saveProject = async (projectToSave = activeProject) => {
    await saveProjectWithResult(projectToSave);
  };

  const startAudioGeneration = async (paragraphIds?: string[]) => {
    if (!activeProject || !activeProject.paragraphs.length) return;

    setError(null);
    setIsSavingProject(true);
    setIsStoppingAudioGeneration(false);
    try {
      const saveResponse = await fetch(`/api/stories/${activeProject.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(activeProject),
      });
      const savedStory = await saveResponse.json();
      if (!saveResponse.ok) {
        throw new Error(savedStory.error || "Không thể lưu dự án trước khi tạo audio.");
      }

      setActiveProject((current) =>
        current?.id === activeProject.id
          ? {
              ...savedStory,
              characters: current.characters,
              paragraphs: current.paragraphs,
              timelineCues: current.timelineCues ?? savedStory.timelineCues,
            }
          : current,
      );
      setProjects((current) =>
        current.map((project) =>
          project.id === activeProject.id
            ? {
                ...project,
                title: savedStory.title,
                paragraphsCount: savedStory.paragraphs.length,
              }
            : project,
        ),
      );

      const response = await fetch(
        `/api/stories/${activeProject.id}/generate`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            clean: cleanAudio,
            ...(paragraphIds?.length ? { paragraphIds } : {}),
          }),
        },
      );
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || "Không thể bắt đầu tạo audio.");
      }
      setActiveProject((current) =>
        current?.id === activeProject.id
          ? {
              ...current,
              status: "running",
              masterAudio: undefined,
            }
          : current,
      );
    } catch (generationError: unknown) {
      setError(
        generationError instanceof Error
          ? generationError.message
          : "Không thể bắt đầu tạo audio.",
      );
    } finally {
      setIsSavingProject(false);
    }
  };

  const stopAudioGeneration = async () => {
    if (!activeProject || activeProject.status !== "running") return;
    setError(null);
    setIsStoppingAudioGeneration(true);
    try {
      const response = await fetch(
        `/api/stories/${activeProject.id}/generate/stop`,
        { method: "POST" },
      );
      if (!response.ok) {
        const responseText = await response.text();
        let errorMessage = "Không thể dừng tiến trình tạo audio.";
        if (responseText) {
          try {
            const data = JSON.parse(responseText) as { error?: string };
            errorMessage = data.error || errorMessage;
          } catch {
            errorMessage = responseText;
          }
        }
        throw new Error(errorMessage);
      }
    } catch (stopError: unknown) {
      setIsStoppingAudioGeneration(false);
      setError(
        stopError instanceof Error
          ? stopError.message
          : "Không thể dừng tiến trình tạo audio.",
      );
    }
  };

  const clearAllAudio = async () => {
    if (!activeProject) return;
    setError(null);
    try {
      const response = await fetch(
        `/api/stories/${activeProject.id}/audio`,
        { method: "DELETE" },
      );
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || "Không thể xóa audio.");
      }
      setActiveProject(data.story as Story);
      setIsStoppingAudioGeneration(false);
    } catch (clearError: unknown) {
      setError(
        clearError instanceof Error
          ? clearError.message
          : "Không thể xóa audio.",
      );
    }
  };

  return (
    <StoryEditorContext.Provider
      value={{
        projects,
        activeProject,
        setActiveProject,
        cleanAudio,
        setCleanAudio,
        isStoppingAudioGeneration,
        playingParagraphId,
        voices,
        isLoadingProjects,
        loadingProjectId,
        deletingProjectId,
        isSavingProject,
        projectListOpen,
        error,
        voiceError,
        setProjectListOpen,
        loadProjects,
        openProject,
        createChapter,
        activateChapter,
        renameChapter,
        closeProject,
        deleteProject,
        updateParagraphText,
        updateParagraphPause,
        replaceProjectParagraphs,
        updateParagraphCharacter,
        mergeParagraphWithPrevious,
        deleteParagraph,
        deleteParagraphs,
        canMergeSelectedParagraphs,
        mergeSelectedParagraphs,
        startAudioGeneration,
        stopAudioGeneration,
        stopParagraphPlayback,
        toggleParagraphPlayback,
        clearAllAudio,
        saveProject,
        saveProjectWithResult,
      }}
    >
      {children}
    </StoryEditorContext.Provider>
  );
}

export function useStoryEditorContext() {
  const context = useContext(StoryEditorContext);
  if (!context) {
    throw new Error(
      "useStoryEditorContext must be used within StoryEditorProvider",
    );
  }
  return context;
}
