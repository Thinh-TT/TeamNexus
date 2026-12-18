---
workflow: general-video
flow: companion
storyboard: yes
message: "TeamNexus — Agentic AI hai chiều có giải trình: ONNX Cascade 13,7ms cục bộ, Semantic RAG pgvector, Stateless MCP Server và Zero Direct Write hoàn tác 100%."
destination: youtube
aspect: 1920x1080
language: vi
audience: "Ban Giám khảo Hội thi Tìm kiếm Tài năng CNTT HUTECH 2026 — Bảng D (AI & Blockchain)"
length: 225s
angle: product-demo-motion
narration: yes
voice: vi-VN-NamMinhNeural
music: none
---

## Intent

Video demo sản phẩm dài 3 phút 45 giây (`1920×1080`, `60fps`) kết hợp **100% quay màn hình thực tế trên production (`https://app.teamnexus.cloud`)** với **Motion Design hiện đại** theo hệ nhận diện **Luminous Enterprise v4.2** (tách rõ **Electric Violet `#7C3AED`** cho AI và **Royal Indigo/Blue `#4F46E5`** cho CTA nghiệp vụ, 100% thuật ngữ tiếng Việt chuẩn mực).

## Assets

- `assets/brand/teamnexus-logo.svg` — Logo TeamNexus chính thức (SVG vector)
- `assets/fonts/fonts.css` — Font `Be Vietnam Pro` (.woff2 vietnamese+latin, weights 400..800) + `JetBrains Mono` (bundled)
- `assets/images/01-architecture-hybrid-ai-mcp.png` — Sơ đồ kiến trúc tổng thể TeamNexus (`.NET 10.0.15` cập nhật `99c0592`)
- `assets/images/02-benchmark-onnx-cascading.png` — Biểu đồ thực nghiệm ONNX Model Cascading v2, Temperature Scaling & Real-World Shift (`99c0592`)
- `assets/audio/vo/scene-01..06.wav` — Giọng đọc tiếng Việt `vi-VN-NamMinhNeural`
- `assets/audio/sfx/*.mp3` — Hiệu ứng chuyển cảnh, pop số liệu, click, phím tắt và chime phê duyệt/hoàn tác
- `assets/clips/*.mp4` — Các đoạn quay màn hình thực tế từ `https://app.teamnexus.cloud` qua Playwright (`1920×1080 @ 60fps`)

## Customizations

- Quay 100% giao diện thực tế trên `https://app.teamnexus.cloud` (thể hiện dữ liệu ONNX Cascade `Local AI · $0` / `13,7ms` tại phần Motion Data Overlay).
- Quay tự động qua Playwright Chrome ở độ phân giải `1920×1080` (`110%` zoom), chuyển đổi sang `60fps` CFR MP4 bằng FFmpeg.
- Không sử dụng nhạc nền (`music: none`), giữ giọng đọc `vi-VN-NamMinhNeural` rõ nét kết hợp hiệu ứng SFX tinh tế.
- Xuất bản cuối `1920×1080 @ 60fps`.
