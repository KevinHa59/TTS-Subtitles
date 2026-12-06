import { Suspense, lazy, useEffect, useRef, useState } from "react";
import { Box } from "@mui/material";
import {
  BrowserRouter,
  Navigate,
  Outlet,
  Route,
  Routes,
  useLocation,
  useNavigate,
} from "react-router-dom";
import Navbar from "./components/App/Navbar";
import { NAV_PAGES } from "./components/App/navbarPages.js";
import { useTheme } from "./context/ThemeContext";

const ApiModal = lazy(() => import("./components/App/ApiModal"));
const ThemeModal = lazy(() => import("./components/App/ThemeModal"));
const AudioCleanupModal = lazy(() => import("./components/AudioCleanupModal"));
const SubtitleTranslationSetupModal = lazy(
  () => import("./components/SubtitleTranslationSetupModal"),
);

const FileTransferPage = lazy(
  () => import("./components/pages/FileTransfer/FileTransferPage"),
);
const VoiceEffectsPage = lazy(
  () => import("./components/pages/VoiceEffects/VoiceEffectsPage"),
);
const SrtFromTextPage = lazy(
  () => import("./components/pages/SrtFromText/SrtFromTextPage"),
);
const ThemePlayground = lazy(
  () => import("./components/pages/ThemePlayground/ThemePlayground"),
);
const VoiceBlendPage = lazy(
  () => import("./components/pages/VoiceBlend/VoiceBlend"),
);
const BgmGeneratorPage = lazy(
  () => import("./components/pages/BgmGenerator/BgmGeneratorPage"),
);
const SingleTtsPage = lazy(
  () => import("./components/pages/SingleTts/SingleTtsPage"),
);
const SubtitleOcrPage = lazy(
  () => import("./components/pages/SubtitleOcr/SubtitleOcrPage"),
);
const JoinSplitVideoPage = lazy(
  () => import("./components/pages/JoinSplitVideo/JoinSplitVideoPage"),
);
const VoiceClonePage = lazy(
  () => import("./components/pages/VoiceClone/VoiceClonePage"),
);
const VideoDubbingPage = lazy(
  () => import("./components/pages/VideoDubbing/VideoDubbingPage"),
);
const SubtitleEditorPage = lazy(
  () => import("./components/pages/SubtitleEditor/SubtitleEditorPage"),
);
const StoryPage = lazy(() => import("./components/pages/Story/StoryPage"));
const StoryEditorPage = lazy(
  () => import("./components/pages/Story/StoryEditorPage"),
);
const SubtitleSyncPage = lazy(
  () => import("./components/pages/SubtitleSync/SubtitleSyncPage"),
);

function BlankRoute() {
  return <Box component="main" sx={{ minHeight: "100dvh" }} />;
}

function NewRouteLayout() {
  const location = useLocation();
  const navigate = useNavigate();
  const navRef = useRef(null);
  const [navMenuOpen, setNavMenuOpen] = useState(false);
  const [showApiModal, setShowApiModal] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [showAudioCleanupModal, setShowAudioCleanupModal] = useState(false);
  const [showSetupModal, setShowSetupModal] = useState(false);
  const [showThemeModal, setShowThemeModal] = useState(false);
  const [soundNotificationEnabled, setSoundNotificationEnabled] =
    useState(true);
  const [soundOnlyWhenUnfocused, setSoundOnlyWhenUnfocused] = useState(true);
  const currentPath = location.pathname.replace(/\/+$/, "") || "/";
  const activeTab =
    currentPath === "/story/v1" ? "story" : currentPath.slice(1);
  const { theme, setTheme, themes } = useTheme();
  const showSharedNavbar = currentPath !== "/subtitles";

  useEffect(() => {
    const handlePointerDown = (event) => {
      if (navRef.current && !navRef.current.contains(event.target)) {
        setNavMenuOpen(false);
      }
    };
    const handleKeyDown = (event) => {
      if (event.key === "Escape") setNavMenuOpen(false);
    };
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, []);

  return (
    <Box
      sx={(theme) => {
        return {
          height: "100dvh",
          overflowX: "hidden",
          overflowY: "auto",
          backgroundColor: theme.palette.background.default,
        };
      }}
    >
      <Outlet
        context={{
          setSoundNotificationEnabled,
          setSoundOnlyWhenUnfocused,
          soundNotificationEnabled,
          soundOnlyWhenUnfocused,
        }}
      />
      {showSharedNavbar && (
        <Navbar
          activeTab={activeTab}
          handleNavigateTab={(tab) => navigate(`/${tab}`)}
          navMenuOpen={navMenuOpen}
          navRef={navRef}
          setNavMenuOpen={setNavMenuOpen}
          setShowApiModal={setShowApiModal}
          setShowAudioCleanupModal={setShowAudioCleanupModal}
          setShowSetupModal={setShowSetupModal}
          setShowThemeModal={setShowThemeModal}
          setSoundNotificationEnabled={setSoundNotificationEnabled}
          setSoundOnlyWhenUnfocused={setSoundOnlyWhenUnfocused}
          soundNotificationEnabled={soundNotificationEnabled}
          soundOnlyWhenUnfocused={soundOnlyWhenUnfocused}
          theme={theme}
          themes={themes}
        />
      )}
      {showAudioCleanupModal && (
        <Suspense fallback={null}>
          <AudioCleanupModal
            isOpen
            onClose={() => setShowAudioCleanupModal(false)}
          />
        </Suspense>
      )}
      {showSetupModal && (
        <Suspense fallback={null}>
          <SubtitleTranslationSetupModal
            open
            onClose={() => setShowSetupModal(false)}
          />
        </Suspense>
      )}
      {showApiModal && (
        <Suspense fallback={null}>
          <ApiModal
            copiedCode={copiedCode}
            setCopiedCode={setCopiedCode}
            setShowApiModal={setShowApiModal}
          />
        </Suspense>
      )}
      {showThemeModal && (
        <Suspense fallback={null}>
          <ThemeModal
            setShowThemeModal={setShowThemeModal}
            setTheme={setTheme}
            theme={theme}
            themes={themes}
          />
        </Suspense>
      )}
    </Box>
  );
}

function AppRouter() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/v0/*" element={<Navigate to="/subtitles" replace />} />
        <Route element={<NewRouteLayout />}>
          <Route index element={<BlankRoute />} />
          {NAV_PAGES.map(({ id }) => (
            <Route
              key={id}
              path={id}
              element={
                id === "subtitles" ? (
                  <Suspense fallback={null}>
                    <SubtitleSyncPage />
                  </Suspense>
                ) : id === "file-transfer" ? (
                  <Suspense fallback={null}>
                    <FileTransferPage />
                  </Suspense>
                ) : id === "video-dubbing" ? (
                  <Suspense fallback={null}>
                    <VideoDubbingPage />
                  </Suspense>
                ) : id === "subtitle-editor" ? (
                  <Suspense fallback={null}>
                    <SubtitleEditorPage />
                  </Suspense>
                ) : id === "story" ? (
                  <Suspense fallback={null}>
                    <StoryEditorPage />
                  </Suspense>
                ) : id === "voice-effects" ? (
                  <Suspense fallback={null}>
                    <VoiceEffectsPage />
                  </Suspense>
                ) : id === "srt-from-text" ? (
                  <Suspense fallback={null}>
                    <SrtFromTextPage />
                  </Suspense>
                ) : id === "theme-playground" ? (
                  <Suspense fallback={null}>
                    <ThemePlayground />
                  </Suspense>
                ) : id === "voice-blend" ? (
                  <Suspense fallback={null}>
                    <VoiceBlendPage />
                  </Suspense>
                ) : id === "bgm" ? (
                  <Suspense fallback={null}>
                    <BgmGeneratorPage />
                  </Suspense>
                ) : id === "single" ? (
                  <Suspense fallback={null}>
                    <SingleTtsPage />
                  </Suspense>
                ) : id === "subtitle-ocr" ? (
                  <Suspense fallback={null}>
                    <SubtitleOcrPage />
                  </Suspense>
                ) : id === "join-split-video" ? (
                  <Suspense fallback={null}>
                    <JoinSplitVideoPage />
                  </Suspense>
                ) : id === "voice-clone" ? (
                  <Suspense fallback={null}>
                    <VoiceClonePage />
                  </Suspense>
                ) : (
                  <BlankRoute />
                )
              }
            />
          ))}
          <Route
            path="story/v1"
            element={
              <Suspense fallback={null}>
                <StoryPage />
              </Suspense>
            }
          />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}

export default AppRouter;
