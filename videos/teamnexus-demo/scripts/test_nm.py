import asyncio
import edge_tts

async def main():
    text = "Trụ cột đầu tiên là kiến trúc nhận thức kép kết hợp phân tầng mô hình."
    c = edge_tts.Communicate(text, "vi-VN-NamMinhNeural", rate="+0%")
    await c.save(r"e:\TeamNexus\videos\teamnexus-demo\assets\audio\vo\test_nm_clean.mp3")
    print("Saved test_nm_clean.mp3")

asyncio.run(main())
