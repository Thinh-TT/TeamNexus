import asyncio
import aiohttp
from edge_tts import constants, drm, protocol
from edge_tts.config import TTSConfig

async def test_ws(voice: str, lang: str, text: str):
    tc = TTSConfig(voice, "+0%", "+0%", "+0Hz", "SentenceBoundary")
    ssml = (
        f"<speak version='1.0' xmlns='http://www.w3.org/2001/10/synthesis' xml:lang='{lang}'>"
        f"<voice name='{tc.voice}'>"
        f"<prosody pitch='{tc.pitch}' rate='{tc.rate}' volume='{tc.volume}'>"
        f"{text}</prosody></voice></speak>"
    )
    url = f"{constants.WSS_URL}&Sec-MS-GEC={drm.DRM.generate_sec_ms_gec()}&Sec-MS-GEC-Version={constants.SEC_MS_GEC_VERSION}&ConnectionId={protocol.connect_id()}"
    print(f"Testing {voice} ({lang})...")
    async with aiohttp.ClientSession() as session:
        async with session.ws_connect(url, headers=drm.DRM.headers_with_muid(constants.WSS_HEADERS), ssl=True) as ws:
            await ws.send_str(protocol.get_headers_and_data) if False else None
            cfg = (
                f"X-Timestamp:{protocol.date_to_string()}\r\n"
                "Content-Type:application/json; charset=utf-8\r\n"
                "Path:speech.config\r\n\r\n"
                '{"context":{"synthesis":{"audio":{"metadataoptions":{"sentenceBoundaryEnabled":"true","wordBoundaryEnabled":"false"},"outputFormat":"audio-24khz-48kbitrate-mono-mp3"}}}}\r\n'
            )
            await ws.send_str(cfg)
            await ws.send_str(protocol.ssml_headers_plus_data(protocol.connect_id(), protocol.date_to_string(), ssml))
            audio_bytes = 0
            async for msg in ws:
                if msg.type == aiohttp.WSMsgType.TEXT:
                    print("  TEXT:", msg.data[:140].replace("\r\n", " | "))
                elif msg.type == aiohttp.WSMsgType.BINARY:
                    audio_bytes += len(msg.data)
                elif msg.type in (aiohttp.WSMsgType.CLOSED, aiohttp.WSMsgType.CLOSE, aiohttp.WSMsgType.ERROR):
                    print("  CLOSE:", msg.type, ws.close_code, msg.extra)
            print(f"  Audio bytes: {audio_bytes}, close_code={ws.close_code}")

async def main():
    await test_ws("vi-VN-NamMinhNeural", "vi-VN", "Xin chào Team Nexus.")
    await asyncio.sleep(1)
    await test_ws("vi-VN-NamMinhNeural", "en-US", "Xin chào Team Nexus.")
    await asyncio.sleep(1)
    await test_ws("en-US-AndrewMultilingualNeural", "en-US", "Xin chào Team Nexus.")

asyncio.run(main())
