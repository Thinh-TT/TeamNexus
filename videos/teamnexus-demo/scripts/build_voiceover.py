#!/usr/bin/env python3
"""
Synthesize Vietnamese voiceover clips per scene using Edge Neural TTS (vi-VN-NamMinhNeural).
Uses edge_tts.Communicate (with SSL_CTX, ClientWSTimeout, and compress=15) while patching
mkssml() to emit xml:lang='vi-VN' so Vietnamese neural voices return complete audio reliably.
"""

import argparse
import asyncio
import json
import os
import re
import subprocess
import sys

import edge_tts
import edge_tts.communicate

if sys.platform == "win32":
    try:
        sys.stdout.reconfigure(encoding="utf-8")
        sys.stderr.reconfigure(encoding="utf-8")
    except Exception:
        pass


def _mkssml_vi(tc, escaped_text):
    if isinstance(escaped_text, bytes):
        escaped_text = escaped_text.decode("utf-8")
    return (
        "<speak version='1.0' xmlns='http://www.w3.org/2001/10/synthesis' xml:lang='vi-VN'>"
        f"<voice name='{tc.voice}'>"
        f"<prosody pitch='{tc.pitch}' rate='{tc.rate}' volume='{tc.volume}'>"
        f"{escaped_text}"
        "</prosody></voice></speak>"
    )


edge_tts.communicate.mkssml = _mkssml_vi


def probe_duration(path: str) -> float:
    res = subprocess.run(
        [
            "ffprobe",
            "-v",
            "error",
            "-show_entries",
            "format=duration",
            "-of",
            "default=noprint_wrappers=1:nokey=1",
            path,
        ],
        capture_output=True,
        text=True,
        check=True,
    )
    return float(res.stdout.strip())


def split_sentences(text: str) -> list[str]:
    clean = text.replace("—", ", ").replace("–", "-").strip()
    parts = [p.strip() for p in re.split(r"(?<=[.!?;])\s+", clean) if p.strip()]
    return parts


async def synth_sentence(text: str, voice: str, rate: str, out_mp3: str, max_retries: int = 12) -> int:
    for attempt in range(1, max_retries + 1):
        try:
            comm = edge_tts.Communicate(
                text,
                voice,
                rate=rate,
                connect_timeout=10,
                receive_timeout=15,
                max_retries=1,
                retry_delay=0.5,
            )
            await comm.save(out_mp3)
            if os.path.exists(out_mp3) and os.path.getsize(out_mp3) > 512:
                return attempt
            raise RuntimeError("Empty audio file")
        except Exception as exc:
            if os.path.exists(out_mp3):
                try:
                    os.remove(out_mp3)
                except OSError:
                    pass
            print(f"    [RETRY {attempt}/{max_retries}] {type(exc).__name__}: {exc}", flush=True)
            if attempt == max_retries:
                raise
            await asyncio.sleep(min(4.0, 0.7 + attempt * 0.35))
    raise RuntimeError("Unreachable")


async def synthesize_all(
    scenes: list[dict], out_dir: str, voice: str, rate: str, force: bool = False
) -> list[dict]:
    os.makedirs(out_dir, exist_ok=True)
    results = []
    current_start = 0.0

    sil_wav = os.path.join(out_dir, "_sil_160ms.wav")
    subprocess.run(
        [
            "ffmpeg",
            "-y",
            "-f",
            "lavfi",
            "-i",
            "anullsrc=r=44100:cl=mono",
            "-t",
            "0.16",
            "-c:a",
            "pcm_s16le",
            sil_wav,
        ],
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
        check=True,
    )

    for item in scenes:
        sid = item["id"]
        text = item["text"].strip()
        target_slot = float(item.get("target_slot_s", 30.0))
        lead_in = float(item.get("lead_in_s", 0.5))
        wav_out = os.path.join(out_dir, f"{sid}.wav")

        if force or not (os.path.exists(wav_out) and os.path.getsize(wav_out) > 10240):
            sents = split_sentences(text)
            seg_wavs = []
            for idx, sent in enumerate(sents):
                seg_mp3 = os.path.join(out_dir, f"{sid}.p{idx}.mp3")
                seg_wav = os.path.join(out_dir, f"{sid}.p{idx}.wav")
                if force or not (os.path.exists(seg_mp3) and os.path.getsize(seg_mp3) > 512):
                    tries = await synth_sentence(sent, voice, rate, seg_mp3)
                    print(f"  [OK] {sid}.p{idx} ({tries} try): {sent[:48]}...", flush=True)
                subprocess.run(
                    [
                        "ffmpeg",
                        "-y",
                        "-i",
                        seg_mp3,
                        "-ar",
                        "44100",
                        "-ac",
                        "1",
                        "-c:a",
                        "pcm_s16le",
                        seg_wav,
                    ],
                    stdout=subprocess.DEVNULL,
                    stderr=subprocess.DEVNULL,
                    check=True,
                )
                seg_wavs.append(seg_wav)
                await asyncio.sleep(0.25)

            concat_txt = os.path.join(out_dir, f"{sid}.concat.txt")
            with open(concat_txt, "w", encoding="utf-8") as cf:
                for i, sw in enumerate(seg_wavs):
                    cf.write(f"file '{os.path.abspath(sw)}'\n")
                    if i < len(seg_wavs) - 1:
                        cf.write(f"file '{os.path.abspath(sil_wav)}'\n")

            merged_wav = os.path.join(out_dir, f"{sid}.merged.wav")
            subprocess.run(
                [
                    "ffmpeg",
                    "-y",
                    "-f",
                    "concat",
                    "-safe",
                    "0",
                    "-i",
                    concat_txt,
                    "-c:a",
                    "pcm_s16le",
                    merged_wav,
                ],
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
                check=True,
            )
            subprocess.run(
                [
                    "ffmpeg",
                    "-y",
                    "-i",
                    merged_wav,
                    "-af",
                    "loudnorm=I=-16:TP=-1.5:LRA=11",
                    "-ar",
                    "44100",
                    "-ac",
                    "1",
                    "-c:a",
                    "pcm_s16le",
                    wav_out,
                ],
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
                check=True,
            )
        else:
            print(f"  [CACHE] {sid}.wav", flush=True)

        dur = probe_duration(wav_out)
        min_needed = round(lead_in + dur + 0.8, 2)
        slot_dur = max(target_slot, min_needed)
        results.append(
            {
                "id": sid,
                "title": item.get("title", sid),
                "wav": f"assets/audio/vo/{sid}.wav",
                "scene_start": round(current_start, 2),
                "scene_duration": round(slot_dur, 2),
                "audio_start": round(current_start + lead_in, 2),
                "audio_local_start": round(lead_in, 2),
                "audio_duration": round(dur, 3),
                "tail_gap": round(slot_dur - lead_in - dur, 2),
                "target_slot_s": target_slot,
            }
        )
        print(
            f"  [VO] {sid}: speech={dur:.2f}s | slot={slot_dur:.2f}s | tail={slot_dur - lead_in - dur:.2f}s",
            flush=True,
        )
        current_start += slot_dur

    return results


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--scenes", required=True)
    parser.add_argument("--out-dir", required=True)
    parser.add_argument("--voice", default="vi-VN-NamMinhNeural")
    parser.add_argument("--rate", default="+4%")
    parser.add_argument("--force", action="store_true")
    args = parser.parse_args()

    with open(args.scenes, "r", encoding="utf-8") as f:
        scenes = json.load(f)

    rows = asyncio.run(synthesize_all(scenes, args.out_dir, args.voice, args.rate, args.force))
    total_duration = round(sum(r["scene_duration"] for r in rows), 2)
    timeline = {
        "voice": args.voice,
        "rate": args.rate,
        "total_duration": total_duration,
        "scenes": rows,
    }
    timeline_path = os.path.join(args.out_dir, "timeline.json")
    with open(timeline_path, "w", encoding="utf-8") as f:
        json.dump(timeline, f, indent=2, ensure_ascii=False)
    print(f"\n[VO] Total duration: {total_duration:.2f}s -> {timeline_path}", flush=True)


if __name__ == "__main__":
    main()
