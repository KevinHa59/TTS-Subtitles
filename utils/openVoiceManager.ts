import { spawn, type ChildProcess } from "child_process";
import fs from "fs";
import path from "path";
import { PROJECT_ROOT } from "./projectPaths";

type OpenVoiceStatus = "off" | "starting" | "running" | "stopping" | "error";

export type OpenVoiceState = {
  status: OpenVoiceStatus;
  message: string;
  managed?: boolean;
  error?: string;
};

const OPENVOICE_DIR = path.join(PROJECT_ROOT, "voice-server", "OpenVoice");
const API_URL = "http://127.0.0.1:8000/api/health";
const STARTUP_TIMEOUT_MS = 5 * 60 * 1000;

let apiProcess: ChildProcess | null = null;
let startPending = false;
let stopRequested = false;
let startupTimer: NodeJS.Timeout | null = null;
let processOutput = "";
let state: OpenVoiceState = {
  status: "off",
  message: "OpenVoice API đang tắt.",
};

function getOpenVoiceRoot(): string {
  const candidates = [
    OPENVOICE_DIR,
    path.join(OPENVOICE_DIR, "voice-server"),
    path.join(OPENVOICE_DIR, "OpenVoice"),
  ];
  const root = candidates.find((candidate) =>
    fs.existsSync(path.join(candidate, "openvoice", "api.py")),
  );
  if (!root) {
    throw new Error(`Không tìm thấy mã nguồn OpenVoice trong "${OPENVOICE_DIR}".`);
  }
  return root;
}

function findCondaEnvironment(): string {
  const condaRoots = [
    "C:\\miniconda3",
    "C:\\anaconda3",
    process.env.USERPROFILE && path.join(process.env.USERPROFILE, "miniconda3"),
    process.env.USERPROFILE && path.join(process.env.USERPROFILE, "anaconda3"),
    process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, "miniconda3"),
    process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, "anaconda3"),
    process.env.ProgramData && path.join(process.env.ProgramData, "miniconda3"),
    process.env.ProgramData && path.join(process.env.ProgramData, "anaconda3"),
    process.env.USERPROFILE && path.join(process.env.USERPROFILE, ".conda"),
  ].filter((candidate): candidate is string => Boolean(candidate));

  const environment = condaRoots
    .map((root) => path.join(root, "envs", "openvoice"))
    .find((candidate) => fs.existsSync(path.join(candidate, "python.exe")));
  if (!environment) {
    throw new Error(
      'Không tìm thấy môi trường Conda "openvoice". Hãy chạy setup_and_run.bat trước.',
    );
  }
  return environment;
}

function syncNewerFile(root: string, fileName: string) {
  const source = path.join(OPENVOICE_DIR, fileName);
  const destination = path.join(root, fileName);
  if (!fs.existsSync(source) || path.resolve(source) === path.resolve(destination)) {
    return;
  }
  if (
    !fs.existsSync(destination) ||
    fs.statSync(source).mtimeMs > fs.statSync(destination).mtimeMs
  ) {
    fs.copyFileSync(source, destination);
  }
}

async function isApiHealthy(timeoutMs = 700): Promise<boolean> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(API_URL, { signal: controller.signal });
    if (!response.ok) return false;
    const body = (await response.json()) as { status?: string };
    return body.status === "ok";
  } catch {
    return false;
  } finally {
    clearTimeout(timeout);
  }
}

function appendOutput(chunk: Buffer | string) {
  processOutput = `${processOutput}${chunk.toString()}`.slice(-8000);
}

function setFailure(message: string) {
  state = {
    status: "error",
    message: "Không thể khởi chạy OpenVoice API.",
    managed: true,
    error: processOutput.trim()
      ? `${message}\n${processOutput.trim().slice(-3000)}`
      : message,
  };
}

function monitorStartup(child: ChildProcess) {
  const check = async () => {
    while (
      apiProcess === child &&
      state.status === "starting"
    ) {
      if (await isApiHealthy(1000)) {
        if (apiProcess === child && state.status === "starting") {
          state = {
            status: "running",
            message: "OpenVoice API đã sẵn sàng tại 127.0.0.1:8000.",
            managed: true,
          };
        }
        return;
      }
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }
  };
  void check();
}

export async function getOpenVoiceApiState(): Promise<OpenVoiceState> {
  if (!apiProcess && state.status !== "starting" && state.status !== "stopping") {
    if (await isApiHealthy()) {
      state = {
        status: "running",
        message: "OpenVoice API đang chạy ngoài ứng dụng.",
        managed: false,
      };
    } else if (state.status === "running" && state.managed === false) {
      state = { status: "off", message: "OpenVoice API đang tắt." };
    }
  }
  return { ...state };
}

export async function startOpenVoiceApi(): Promise<OpenVoiceState> {
  if (apiProcess && ["starting", "running"].includes(state.status)) {
    return { ...state };
  }
  if (startPending) return { ...state };

  startPending = true;
  state = {
    status: "starting",
    message: "Đang kiểm tra và khởi chạy OpenVoice API…",
    managed: true,
  };
  try {
    if (await isApiHealthy()) {
      state = {
        status: "running",
        message: "OpenVoice API đang chạy ngoài ứng dụng.",
        managed: false,
      };
      return { ...state };
    }
    if (process.platform !== "win32") {
      throw new Error("Tự khởi chạy OpenVoice API hiện chỉ hỗ trợ Windows.");
    }

    const root = getOpenVoiceRoot();
    const environment = findCondaEnvironment();
    syncNewerFile(root, "app_vi.py");
    syncNewerFile(root, "api_server.py");

    const apiServer = path.join(root, "api_server.py");
    if (!fs.existsSync(apiServer)) {
      throw new Error(
        `Không tìm thấy "${apiServer}". Hãy đặt api_server.py cạnh run_api.bat.`,
      );
    }
    const checkpoint = path.join(
      root,
      "checkpoints_v2",
      "converter",
      "checkpoint.pth",
    );
    if (!fs.existsSync(checkpoint)) {
      throw new Error(
        "Thiếu checkpoint OpenVoice V2. Hãy chạy setup_and_run.bat để tải checkpoint.",
      );
    }

    processOutput = "";
    stopRequested = false;
    const python = path.join(environment, "python.exe");
    const child = spawn(
      python,
      ["-m", "uvicorn", "api_server:app", "--host", "127.0.0.1", "--port", "8000"],
      {
        cwd: root,
        windowsHide: true,
        stdio: ["ignore", "pipe", "pipe"],
        env: {
          ...process.env,
          PATH: [
            environment,
            path.join(environment, "Library", "mingw-w64", "bin"),
            path.join(environment, "Library", "usr", "bin"),
            path.join(environment, "Library", "bin"),
            path.join(environment, "Scripts"),
            process.env.PATH || "",
          ].join(path.delimiter),
          CONDA_PREFIX: environment,
          CONDA_DEFAULT_ENV: "openvoice",
          PYTHONUTF8: "1",
        },
      },
    );
    apiProcess = child;
    child.stdout?.on("data", appendOutput);
    child.stderr?.on("data", appendOutput);
    child.once("error", (error) => {
      if (apiProcess !== child) return;
      setFailure(`Không thể chạy OpenVoice bằng "${python}": ${error.message}`);
    });
    child.once("close", (code, signal) => {
      if (startupTimer) clearTimeout(startupTimer);
      startupTimer = null;
      if (apiProcess === child) apiProcess = null;
      if (stopRequested) {
        state = { status: "off", message: "OpenVoice API đã tắt." };
      } else if (state.status !== "error") {
        setFailure(
          `OpenVoice API đã dừng (mã ${code ?? "không rõ"}${
            signal ? `, tín hiệu ${signal}` : ""
          }).`,
        );
      }
      stopRequested = false;
    });
    startupTimer = setTimeout(() => {
      if (apiProcess !== child || state.status !== "starting") return;
      setFailure("Quá thời gian chờ OpenVoice API khởi động (5 phút).");
      child.kill();
    }, STARTUP_TIMEOUT_MS);
    monitorStartup(child);
    return { ...state };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    setFailure(message);
    throw error;
  } finally {
    startPending = false;
  }
}

export async function stopOpenVoiceApi(): Promise<OpenVoiceState> {
  const child = apiProcess;
  if (!child) {
    if (state.status === "running" && state.managed === false) {
      throw new Error(
        "OpenVoice API đang chạy thủ công bên ngoài ứng dụng; hãy dừng tiến trình đó trực tiếp.",
      );
    }
    state = { status: "off", message: "OpenVoice API đang tắt." };
    return { ...state };
  }

  stopRequested = true;
  state = {
    status: "stopping",
    message: "Đang dừng OpenVoice API…",
    managed: true,
  };
  child.kill();

  const waitForClose = () =>
    new Promise<void>((resolve) => {
      if (child.exitCode !== null || child.signalCode !== null) {
        resolve();
      } else {
        child.once("close", () => resolve());
      }
    });
  let closed = false;
  await Promise.race([
    waitForClose().then(() => {
      closed = true;
    }),
    new Promise((resolve) => setTimeout(resolve, 5000)),
  ]);
  if (!closed && apiProcess === child) {
    child.kill();
    await Promise.race([
      waitForClose().then(() => {
        closed = true;
      }),
      new Promise((resolve) => setTimeout(resolve, 2000)),
    ]);
  }
  if (!closed && apiProcess === child) {
    stopRequested = false;
    state = {
      status: "error",
      message: "Không thể dừng OpenVoice API.",
      managed: true,
      error: "Tiến trình OpenVoice vẫn chưa thoát sau khi gửi yêu cầu dừng.",
    };
    throw new Error(state.error);
  }
  return { ...state };
}

export function terminateOpenVoiceApi() {
  stopRequested = true;
  apiProcess?.kill();
}
