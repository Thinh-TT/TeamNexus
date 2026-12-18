# Storyboard Chính Thức — TeamNexus Demo ITGT 2026 (Luminous Enterprise v4.2)

- **Format:** `1920 × 1080` (16:9) · `60 fps` · MP4 (H.264 High / AAC 44.1 kHz)
- **Tổng thời lượng chuẩn:** `225.00s` (`03:45.00`) — khớp chính xác `assets/audio/vo/timeline.json`
- **Audio:** `vi-VN-NamMinhNeural` (`+4%`, `-16 LUFS`) + subtle UI/transition SFX (`no BGM`)
- **Màu chủ đạo:** Luminous Enterprise v4.2 (`#f8fafc` canvas, `#ffffff` surface, `#0f172a` ink, `#4338ca`/`#4f46e5` indigo, `#6d28d9`/`#7c3aed` violet, `#047857`/`#10b981` emerald)
- **Môi trường quay Live Cloud 100%:** `https://app.teamnexus.cloud` (workspace `TeamNexus Demo ITGT 2026`, board `Sprint Demo · Agentic Delivery`, `1920×912` native viewport, `.NET 10.0.15`)

---

| Phân cảnh | Khung giờ | Thời lượng | Sub-composition (`data-composition-id`) | Media & Clip Live sử dụng | Voiceover (`audio_local_start = 0.5s`) |
| --- | --- | --- | --- | --- | --- |
| **1. Hook & Bài toán** | `00:00.0 – 00:30.0` | `30.0s` | `frame-01-hook` (`01-hook.html`) | Brand SVG reveal -> 4 Pain Cards (`2×2`) -> Live `clip-01-board-hero.mp4` (`20.0–28.0s`) + 3 Solution Pillars | `scene-01.wav` (`28.02s`, tail `1.48s`) |
| **2. Hybrid AI & ONNX Cascade** | `00:30.0 – 01:18.0` | `48.0s` | `frame-02-hybrid-ai` (`02-hybrid-ai.html`) | Distillation (`4.000`/`1.750` -> `13.7ms`/`23.2ms` bar race + routing flow) -> `02-benchmark-onnx-cascading.png` (`0.946 F1`, `33–66%`, `38/38 = 100%`) -> Live `clip-02-triage.mp4` (`29.5–45.9s`, `TN-3 · 85%`) | `scene-02.wav` (`46.52s`, tail `0.98s`) |
| **3. Unified Agent & Semantic RAG** | `01:18.0 – 02:00.0` | `42.0s` | `frame-03-agent-rag` (`03-agent-rag.html`) | `pgvector HNSW 1.536-dim` + `Alt+A` + `19 Tools` + 4 Persona chips -> Live `clip-03a-rag.mp4` (`8.5–17.0s`, Kho tri thức) -> Live `clip-03b-agent-chat.mp4` (`17.0–39.8s`, `AI QA & Security`, 5 tools, Inline Card) | `scene-03.wav` (`34.20s`, tail `7.30s`) |
| **4. Stateless MCP Server** | `02:00.0 – 02:41.5` | `41.5s` | `frame-04-stateless-mcp` (`04-stateless-mcp.html`) | `POST /mcp` (`14 Tools · 5 Resources · 3 Prompts`) -> Live `clip-04a-mcp-settings.mp4` (`8.5–18.5s`, masked token `tnx_mcp_e485990d••••`) -> Animated Antigravity IDE tool call (`18.5–26.0s`) -> Live `clip-04b-mcp-audit-live.mp4` (`26.0–33.4s`) -> 4 Security Guards (`33.5–41.5s`) | `scene-04.wav` (`32.95s`, tail `8.05s`) |
| **5. Giải trình & AI Observer** | `02:41.5 – 03:16.5` | `35.0s` | `frame-05-accountability-observer` (`05-accountability-observer.html`) | Live `clip-05a-approve-undo.mp4` (`1.8–21.2s`: Approve `7→9` SignalR -> Undo `9→7`) -> Live `clip-05b-dashboard.mp4` (`21.2–25.4s`: Dashboard `Sức khỏe dự án: Tốt`) -> Split Live `clip-05c-observer.mp4` + LightGBM (`0.990 F1 · 0.11ms`) Escalation Pipeline (`25.4–35.0s`) | `scene-05.wav` (`31.92s`, tail `2.58s`) |
| **6. Kết, TCO & Thương mại hóa** | `03:16.5 – 03:45.0` | `28.5s` | `frame-06-closing` (`06-closing.html`) | `01-architecture-hybrid-ai-mcp.png` + `2.493/2.493 tests PASS` + Live `clip-01-board-hero.mp4` -> TCO & B2B Pro Cards (`$0 ONNX` · `~$45–$95/tháng` · `129k VNĐ/ghế` · `78–85% margin`) -> Closing Brand Reveal | `scene-06.wav` (`26.36s`, tail `1.64s`) |

## Nhịp SFX tinh tế (Volume `0.16 – 0.24`, không lấn giọng đọc `-16 LUFS`)
- `0.2s`: `chime.mp3` (Hook brand reveal)
- `3.0s`, `15.5s`: `pop.mp3` / `whoosh.mp3` (Pain cards & Hero transition)
- `30.0s`, `78.0s`, `120.0s`, `161.5s`, `196.5s`: `whoosh-short.mp3` (Chuyển phân cảnh sắc nét)
- `44.5s`, `172.0s`, `210.0s`: `ping.mp3` / `sparkle.mp3` (Benchmark `100% 38/38`, Approve SignalR, CTA Kết)
