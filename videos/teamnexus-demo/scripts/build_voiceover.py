#!/usr/bin/env python3
"""
Synthesize Vietnamese voiceover clips per scene using Edge Neural TTS (vi-VN-NamMinhNeural).
Splits each scene into short sentences and sends direct WebSocket SSML with xml:lang='vi-VN'
plus fast retries to avoid Microsoft Bing TTS 1006 connection drops on long payloads.
"""

import argparse
import asyncio
import json
import os
import re
import subprocess
import sys

import aiohttp
from edge_tts import constants, drm, protocol
from edge_tts.config import TTSConfig

if sys.platform == "win32":
    try:
        sys.stdout.reconfigure(encoding="utf-8")
        sys.stderr.reconfigure(encoding="utf-8")
    except Exception:
        pass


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


async def synth_sentence(text: str, voice: str, rate: str, out_mp3: str, max_retries: int = 25):
    tc = TTSConfig(voice, rate, "+0%", "+0Hz", "SentenceBoundary")
    ssml = (
        "<speak version='1.0' xmlns='http://www.w3.org/2001/10/synthesis' xml:lang='vi-VN'>"
        f"<voice name='{tc.voice}'>"
        f"<prosody pitch='{tc.pitch}' rate='{tc.rate}' volume='{tc.volume}'>"
        f"{text}"
        "</prosody></voice></speak>"
    )
    for attempt in range(1, max_retries + 1):
        audio = bytearray()
        try:
            url = (
                f"{constants.WSS_URL}"
                f"&Sec-MS-GEC={drm.DRM.generate_sec_ms_gec()}"
                f"&Sec-MS-GEC-Version={constants.SEC_MS_GEC_VERSION}"
                f"&ConnectionId={protocol.connect_id()}"
            )
            timeout = aiohttp.ClientTimeout(total=22, sock_connect=8, sock_read=15)
            async with aiohttp.ClientSession(timeout=timeout) as session:
                async with session.ws_connect(
                    url,
                    headers=drm.DRM.headers_with_muid(constants.WSS_HEADERS),
                    ssl=True,
                ) as ws:
                    cfg = (
                        f"X-Timestamp:{protocol.date_to_string()}\r\n"
                        "Content-Type:application/json; charset=utf-8\r\n"
                        "Path:speech.config\r\n\r\n"
                        '{"context":{"synthesis":{"audio":{"metadataoptions":{"sentenceBoundaryEnabled":"false","wordBoundaryEnabled":"false"},"outputFormat":"audio-24khz-48kbitrate-mono-mp3"}}}}\r\n'
                    )
                    await ws.send_str(cfg)
                    await ws.send_str(
                        protocol.ssml_headers_plus_data(
                            protocol.connect_id(), protocol.date_to_string(), ssml
                        )
                    )
                    async for msg in ws:
                        if msg.type == aiohttp.WSMsgType.BINARY and len(msg.data) >= 2:
                            hlen = int.from_bytes(msg.data[:2], "big")
                            audio.extend(msg.data[hlen + 2 :])
                        elif msg.type == aiohttp.WSMsgType.TEXT and "Path:turn.end" in msg.data:
                            break
            if len(audio) > 512:
                with open(out_mp3, "wb") as f:
                    f.write(audio)
                return attempt
            raise RuntimeError("0 audio bytes")
        except Exception as exc:
            if attempt == max_retries:
                raise RuntimeError(f"Failed after {max_retries} attempts: {exc}") from exc
            wait_s = 12.0 if attempt % 5 == 0 else min(3.0, 0.8 + attempt * 0.25)
            await asyncio.sleep(wait_s)


async def synthesize_all(
    scenes: list[dict], out_dir: str, voice: str, rate: str, force: bool = False
) -> list[dict]:
    os.makedirs(out_dir, exist_ok=True)
    results = []
    current_start = 0.0

    for item in scenes:
        sid = item["id"]
        text = item["text"].strip()
        target_slot = float(item.get("target_slot_s", 30.0))
        lead_in = float(item.get("lead_in_s", 0.6))
        wav_out = os.path.join(out_dir, f"{sid}.wav")

        if force or not (os.path.exists(wav_out) and os.path.getsize(wav_out) > 10240):
            sents = split_sentences(text)
            seg_wavs = []
            for idx, sent in enumerate(sents):
                seg_mp3 = os.path.join(out_dir, f"{sid}.p{idx}.mp3")
                seg_wav = os.path.join(out_dir, f"{sid}.p{idx}.wav")
                if force or not (os.path.exists(seg_mp3) and os.path.getsize(seg_mp3) > 512):
                    tries = await synth_sentence(sent, voice, rate, seg_mp3)
                    print(f"  [OK] {sid}.p{idx} ({tries} try): {sent[:42]}...", flush=True)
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
                await asyncio.sleep(0.4)

            # Concatenate sentence WAVs with 180ms pause between sentences
            sil_wav = os.path.join(out_dir, "_sil_180ms.wav")
            subprocess.run(
                [
                    "ffmpeg",
                    "-y",
                    "-f",
                    "lavfi",
                    "-i",
                    "anullsrc=r=44100:cl=mono",
                    "-t",
                    "0.18",
                    "-c:a",
                    "pcm_s16le",
                    sil_wav,
                ],
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
                check=True,
            )
            concat_txt = os.path.join(out_dir, f"{sid}.concat.txt")
            with open(concat_txt, "w", encoding="utf-8") as cf:
                for i, sw in enumerate(seg_wavs):
                    cf.write(f"file '{sw}'\n")
                    if i < len(seg_wavs) - 1:
                        cf.write(f"file '{sil_wav}'\n")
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
        min_needed = round(lead_in + dur + 1.0, 2)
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
    parser.add_argument("--rate", default="+2%")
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
