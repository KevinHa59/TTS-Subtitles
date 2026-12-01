import { FFmpeg } from "@ffmpeg/ffmpeg";

export async function remuxTsToMp4(file: File, ffmpeg: FFmpeg): Promise<File> {
  const inputName = `input-${crypto.randomUUID()}.ts`;
  const outputName = `output-${crypto.randomUUID()}.mp4`;

  try {
    await ffmpeg.writeFile(inputName, new Uint8Array(await file.arrayBuffer()));

    await ffmpeg.exec([
      "-i",
      inputName,
      "-c",
      "copy",
      "-movflags",
      "+faststart",
      outputName,
    ]);

    const data = (await ffmpeg.readFile(outputName)) as Uint8Array;

    const bytes = new Uint8Array(data);

    return new File([bytes.buffer], file.name.replace(/\.ts$/i, ".mp4"), {
      type: "video/mp4",
      lastModified: file.lastModified,
    });
  } finally {
    await ffmpeg.deleteFile(inputName).catch(() => {});
    await ffmpeg.deleteFile(outputName).catch(() => {});
  }
}

let ffmpegPromise: Promise<FFmpeg> | null = null;

export async function getFFmpeg() {
  if (!ffmpegPromise) {
    ffmpegPromise = (async () => {
      const ffmpeg = new FFmpeg();
      await ffmpeg.load();
      return ffmpeg;
    })();
  }

  return ffmpegPromise;
}
