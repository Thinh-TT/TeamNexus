import asyncio
import aiohttp
from edge_tts import constants, drm, protocol
from edge_tts.config import TTSConfig

async def synth_raw(voice: str, ssml: str, out_file: str):
    url = f"{constants.WSS_URL}&Sec-MS-GEC={drm.DRM.generate_sec_ms_gec()}&Sec-MS-GEC-Version={constants.SEC_MS_GEC_VERSION}&ConnectionId={protocol.connect_id()}"
    audio = bytearray()
    async with aiohttp.ClientSession(timeout=aiohttp.ClientTimeout(total=15)) as session:
        async with session.ws_connect(url, headers=drm.DRM.headers_with_muid(constants.WSS_HEADERS), ssl=True) as ws:
            cfg = (
                f"X-Timestamp:{protocol.date_to_string()}\r\n"
                "Content-Type:application/json; charset=utf-8\r\n"
                "Path:speech.config\r\n\r\n"
                '{"context":{"synthesis":{"audio":{"metadataoptions":{"sentenceBoundaryEnabled":"true","wordBoundaryEnabled":"false"},"outputFormat":"audio-24khz-48kbitrate-mono-mp3"}}}}\r\n'
            )
            await ws.send_str(cfg)
            await ws.send_str(protocol.ssml_headers_plus_data(protocol.connect_id(), protocol.date_to_string(), ssml))
            async for msg in ws:
                if msg.type == aiohttp.WSMsgType.BINARY and len(msg.data) >= 2:
                    hlen = int.from_bytes(msg.data[:2], "big")
                    audio.extend(msg.data[hlen + 2 :])
                elif msg.type == aiohttp.WSMsgType.TEXT and "Path:turn.end" in msg.data:
                    break
    print(f"{out_file}: {len(audio)} bytes")
    if audio:
        with open(out_file, "wb") as f:
            f.write(audio)

async def main():
    text = "Trụ cột đầu tiên là kiến trúc nhận thức kép kết hợp phân tầng mô hình."
    ssml1 = (
        "<speak version='1.0' xmlns='http://www.w3.org/2001/10/synthesis' xml:lang='vi-VN'>"
        "<voice name='Microsoft Server Speech Text to Speech Voice (en-US, AndrewMultilingualNeural)'>"
        f"<lang xml:lang='vi-VN'>{text}</lang>"
        "</voice></speak>"
    )
    await synth_raw("en-US-AndrewMultilingualNeural", ssml1, r"e:\TeamNexus\videos\teamnexus-demo\assets\audio\vo\test_andrew_lang_vi.mp3")

    # Also test vi-VN-NamMinhNeural with Chromium 130 / 131 / 146 or Edge browser headers
    ssml2 = (
        "<speak version='1.0' xmlns='http://www.w3.org/2001/10/synthesis' xml:lang='vi-VN'>"
        "<voice name='Microsoft Server Speech Text to Speech Voice (vi-VN, NamMinhNeural)'>"
        f"{text}"
        "</voice></speak>"
    )
    await synth_raw("vi-VN-NamMinhNeural", ssml2, r"e:\TeamNexus\videos\teamnexus-demo\assets\audio\vo\test_nm_lang_vi.mp3")

asyncio.run(main())
