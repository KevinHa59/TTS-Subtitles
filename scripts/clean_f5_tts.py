#!/usr/bin/env python3
# -*- coding: utf-8 -*-

import argparse
import json
import re
import sys
from pathlib import Path


def reference_text_for_audio(text, audio_duration, max_reference_seconds=10.0):
    text = text.strip()
    text_bytes = len(text.encode("utf-8"))
    if not text or audio_duration <= max_reference_seconds:
        return text

    max_prefix_bytes = max(
        1, int(text_bytes * max_reference_seconds / audio_duration)
    )
    sentence_ends = [
        match.end()
        for match in re.finditer(r"[.!?。！？;；:：]+(?:\s+|$)", text)
        if len(text[: match.end()].strip().encode("utf-8")) <= max_prefix_bytes
    ]
    if sentence_ends:
        end = sentence_ends[-1]
    else:
        word_ends = [
            match.end()
            for match in re.finditer(r"\S+", text)
            if len(text[: match.end()].encode("utf-8")) <= max_prefix_bytes
        ]
        if word_ends:
            end = word_ends[-1]
        else:
            end = 0
            prefix_bytes = 0
            for index, character in enumerate(text):
                character_bytes = len(character.encode("utf-8"))
                if prefix_bytes + character_bytes > max_prefix_bytes:
                    break
                prefix_bytes += character_bytes
                end = index + 1

    return text[:end].strip() or text[:1]


def prepare_reference_audio(reference_path, output_path, text, soundfile):
    audio_info = soundfile.info(str(reference_path))
    audio_duration = audio_info.frames / audio_info.samplerate
    reference_text = reference_text_for_audio(text, audio_duration)
    if audio_duration <= 10.0:
        return reference_path, reference_text

    text_bytes = len(text.encode("utf-8"))
    reference_duration = min(
        10.0,
        audio_duration
        * len(reference_text.encode("utf-8"))
        / max(1, text_bytes),
    )
    reference_samples, sample_rate = soundfile.read(
        str(reference_path),
        dtype="float32",
        always_2d=True,
    )
    sample_count = min(
        len(reference_samples),
        max(1, round(reference_duration * sample_rate)),
    )
    clipped_reference_path = output_path.with_name("reference-short.wav")
    soundfile.write(
        str(clipped_reference_path),
        reference_samples[:sample_count],
        sample_rate,
    )
    return clipped_reference_path, reference_text


def main():
    sys.stdin.reconfigure(encoding="utf-8", errors="strict")
    sys.stdout.reconfigure(errors="backslashreplace")
    sys.stderr.reconfigure(errors="backslashreplace")

    parser = argparse.ArgumentParser(description="Clean synthesized audio with F5-TTS Vietnamese ViVoice")
    parser.add_argument("--worker", action="store_true", required=True)
    parser.add_argument("--checkpoint", required=True)
    parser.add_argument("--vocab", required=True)
    args = parser.parse_args()

    try:
        from f5_tts.api import F5TTS

        import soundfile
        import torch
        import torchaudio

        def load_reference_wav(file_path, **_kwargs):
            samples, sample_rate = soundfile.read(file_path, dtype="float32", always_2d=True)
            waveform = torch.from_numpy(samples.T.copy())
            return waveform, sample_rate

        # The generated Piper reference is WAV; decode it without torchaudio's TorchCodec backend.
        torchaudio.load = load_reference_wav
        xpu_available = hasattr(torch, "xpu") and torch.xpu.is_available()
        device = "xpu" if xpu_available else None
        model = F5TTS(
            model="F5TTS_Base",
            ckpt_file=args.checkpoint,
            vocab_file=args.vocab,
            device=device,
        )
        if xpu_available and str(model.device) != "xpu":
            raise RuntimeError(f"Intel XPU khả dụng nhưng F5-TTS chọn thiết bị {model.device}.")
        print(
            "F5_WORKER_READY=" + json.dumps({"device": str(model.device)}),
            flush=True,
        )

        for line in sys.stdin:
            request_id = None
            try:
                payload = json.loads(line)
                if payload.get("command") == "shutdown":
                    break

                request_id = payload.get("id")
                text = payload.get("text")
                reference_value = payload.get("reference")
                output_value = payload.get("output")
                if not isinstance(text, str) or not text.strip():
                    raise ValueError("Transcript phải là chuỗi văn bản không rỗng.")
                if not isinstance(reference_value, str) or not reference_value:
                    raise ValueError("Không tìm thấy audio tham chiếu WAV.")
                if not isinstance(output_value, str) or not output_value:
                    raise ValueError("Không tìm thấy đường dẫn audio đầu ra.")

                reference_path = Path(reference_value)
                output_path = Path(output_value)
                if not reference_path.is_file():
                    raise ValueError("Không tìm thấy audio tham chiếu WAV.")

                text = "".join(
                    character for character in text
                    if not 0xD800 <= ord(character) <= 0xDFFF
                )
                text = text.lower().strip()
                if not text:
                    raise ValueError(
                        "Transcript không còn ký tự hợp lệ sau khi loại bỏ Unicode surrogate."
                    )

                output_path.parent.mkdir(parents=True, exist_ok=True)
                reference_path, reference_text = prepare_reference_audio(
                    reference_path,
                    output_path,
                    text,
                    soundfile,
                )

                _, sample_rate, _ = model.infer(
                    ref_file=str(reference_path),
                    ref_text=reference_text,
                    gen_text=text,
                    nfe_step=16 if str(model.device) in ("cpu", "xpu") else 32,
                    file_wave=str(output_path),
                )
                if not output_path.is_file() or output_path.stat().st_size == 0:
                    raise RuntimeError("F5-TTS không tạo được audio đầu ra.")
                print(
                    "F5_RESULT=" + json.dumps(
                        {"id": request_id, "sampleRate": int(sample_rate)}
                    ),
                    flush=True,
                )
            except Exception as error:
                print(
                    "F5_ERROR=" + json.dumps(
                        {"id": request_id, "error": str(error)},
                        ensure_ascii=True,
                    ),
                    flush=True,
                )
                print(f"F5-TTS inference error: {error!r}", file=sys.stderr, flush=True)
    except Exception as error:
        print(f"F5-TTS worker startup error: {error!r}", file=sys.stderr, flush=True)
        sys.exit(1)


if __name__ == "__main__":
    main()
