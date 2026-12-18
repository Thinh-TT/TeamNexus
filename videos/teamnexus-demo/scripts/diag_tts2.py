import asyncio
import aiohttp
from edge_tts import constants, drm, protocol
from edge_tts.config import TTSConfig

async def probe(voice: str, lang: str, text: str, fmt: str = "audio-24khz-48kbitrate-mono-mp3", out_file: str = None):
    tc = TTSConfig(voice, "+0%", "+0%", "+0Hz", "SentenceBoundary")
    ssml = (
        f"<speak version='1.0' xmlns='http://www.w3.org/2001/10/synthesis' xml:lang='{lang}'>"
        f"<voice name='{tc.voice}'>"
        f"<prosody pitch='{tc.pitch}' rate='{tc.rate}' volume='{tc.volume}'>"
        f"{text}</prosody></voice></speak>"
    )
    url = f"{constants.WSS_URL}&Sec-MS-GEC={drm.DRM.generate_sec_ms_gec()}&Sec-MS-GEC-Version={constants.SEC_MS_GEC_VERSION}&ConnectionId={protocol.connect_id()}"
    audio = bytearray()
    try:
        async with aiohttp.ClientSession(timeout=aiohttp.ClientTimeout(total=15)) as session:
            async with session.ws_connect(url, headers=drm.DRM.headers_with_muid(constants.WSS_HEADERS), ssl=True) as ws:
                cfg = (
                    f"X-Timestamp:{protocol.date_to_string()}\r\n"
                    "Content-Type:application/json; charset=utf-8\r\n"
                    "Path:speech.config\r\n\r\n"
                    f'{{"context":{{"synthesis":{{"audio":{{"metadataoptions":{{"sentenceBoundaryEnabled":"true","wordBoundaryEnabled":"false"}},"outputFormat":"{fmt}"}}}}}}}}\r\n'
                )
                await ws.send_str(cfg)
                await ws.send_str(protocol.ssml_headers_plus_data(protocol.connect_id(), protocol.date_to_string(), ssml))
                async for msg in ws:
                    if msg.type == aiohttp.WSMsgType.BINARY and len(msg.data) >= 2:
                        hlen = int.from_bytes(msg.data[:2], "big")
                        audio.extend(msg.data[hlen + 2 :])
                    elif msg.type == aiohttp.WSMsgType.TEXT and "Path:turn.end" in msg.data:
                        break
        print(f"OK   {voice} | fmt={fmt} | bytes={len(audio)}")
        if out_file and len(audio) > 0:
            with open(out_file, "wb") as f:
                f.write(audio)
    except Exception as e:
        print(f"FAIL {voice} | fmt={fmt} | err={e}")

async def main():
    text = "Team Nexus kết hợp trí tuệ nhân tạo lai và máy chủ giao thức MCP có giải trình."
    await probe("vi-VN-NamMinhNeural", "en-US", text, "audio-24khz-96kbitrate-mono-mp3")
    await probe("vi-VN-NamMinhNeural", "en-US", text, "webm-24khz-16bit-mono-opus")
    await probe("en-US-AndrewMultilingualNeural", "en-US", text, "audio-24khz-48kbitrate-mono-mp3", r"e:\TeamNexus\videos\teamnexus-demo\assets\audio\vo\test_andrew_vi.mp3")
    await probe("en-US-BrianMultilingualNeural", "en-US", text, "audio-24khz-48kbitrate-mono-mp3", r"e:\TeamNexus\videos\teamnexus-demo\assets\audio\vo\test_brian_vi.mp3")

asyncio.run(main())
