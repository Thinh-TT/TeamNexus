# Kịch bản Lời bình Chính thức — Video Demo TeamNexus (`3m45s` · ITGT 2026)

- **Giọng đọc:** `vi-VN-NamMinhNeural` (Microsoft Edge Neural TTS, chuẩn hóa `-16 LUFS` WAV `44.1 kHz` mono)
- **Âm nhạc:** Không nhạc nền (`music: none`), kết hợp hiệu ứng SFX tinh tế (`whoosh`, `whoosh-short`, `pop`, `click`, `chime`, `ping`, `key-press`, `sparkle`, `notification`).
- **Tổng thời lượng mục tiêu:** `225.0s` (`03:45`), chia 6 phân đoạn khớp [02-kich-ban-video-demo-motion.md](../../project-docs/competition/01-preliminary/02-kich-ban-video-demo-motion.md).

---

## Phân đoạn 1 (`00:00 – 00:30`) · Hook & Bài toán (`91 từ`)

> Đưa AI vào quản trị dự án phần mềm đang vướng phải 4 rào cản lớn: gọi LLM liên tục vừa chậm vừa tốn chi phí, AI tự ghi dữ liệu gây rủi ro ảo giác, thiếu tri thức nội bộ dự án, và đứt gãy hoàn toàn với môi trường lập trình AI IDE. Đó là lý do nhóm phát triển xây dựng TeamNexus — nền tảng điều phối công việc ứng dụng Hybrid AI, Semantic RAG và Stateless MCP Server có giải trình, đã vận hành thực tế trên Cloud.

## Phân đoạn 2 (`00:30 – 01:18`) · Trụ cột 1: Hybrid AI, ONNX Cascade & Bằng chứng Human Gold + Real-World Shift (`128 từ`)

> Trụ cột đầu tiên là Hybrid AI kết hợp ONNX Model Cascading. Từ 4.000 mẫu thẻ tổng hợp đa miền và 1.750 kịch bản Observer, nhóm chưng cất hai mô hình ONNX hiệu chỉnh nhiệt độ chạy thẳng trên CPU .NET 10 ở tốc độ 13,7 mili-giây với chi phí 0 đồng. Nhánh Tầng 1 chỉ chuyển tiếp ca dưới 85% lên Jev 1.13 Cloud và tự lùi về cục bộ nếu mạng lỗi; dưới 50% trả người dùng tự chọn mà không đốt token LLM. Trên 250 mẫu kiểm định tay độc lập, Cascade giữ 98,4% trần Cloud và tiết kiệm tới 66% phí API; còn trên 50 thẻ nhiễu đời thực, cổng 0,85 đạt 100% độ chính xác cho toàn bộ 38/38 ca chốt cục bộ.

## Phân đoạn 3 (`01:18 – 02:02`) · Trụ cột 2: Unified AI Agent Chat (19 Tools), 4 Personas & Semantic RAG (`114 từ`)

> Ở tầng tư duy sâu System-2, TeamNexus tích hợp Bộ nhớ Ngữ nghĩa Semantic RAG bằng pgvector chỉ mục HNSW trên PostgreSQL 18. Toàn bộ đặc tả và quy chuẩn dự án được lập chỉ mục vector để AI trả lời bám sát tri thức nhóm. Từ mọi màn hình, nhấn Alt + A để mở bảng Hỏi AI với 19 công cụ và 4 chuyên gia AI như Trưởng nhóm kỹ thuật hay Bảo mật. Khi hỏi đáp hoặc yêu cầu tách việc, AI vừa phản hồi trực tiếp theo luồng, vừa khóa chặt trần token, lọc sạch mã nội bộ và tạo sẵn thẻ đề xuất chờ duyệt ngay trong khung chat.

## Phân đoạn 4 (`02:02 – 02:45`) · Trụ cột 3: Stateless MCP Server (`POST /mcp`) — Agentic AI Hai chiều (`100 từ`)

> Để xóa bỏ đứt gãy giữa trình duyệt và trình soạn thảo mã, nhóm xây dựng Stateless MCP Server chuẩn Streamable HTTP ngay trong backend .NET 10. Quản trị viên cấp token theo không gian làm việc và dán cấu hình một chạm cho Cursor, VS Code, Claude hay Antigravity. Ngay trong IDE, lập trình viên tra cứu thẻ qua mã TN-3, đọc kho tri thức RAG hoặc gửi đề xuất thay đổi. Mọi lượt gọi đều kiểm tra phân quyền tức thời, lưu Nhật ký kiểm toán MCP và tuyệt đối không được phép tự ghi đè dữ liệu.

## Phân đoạn 5 (`02:45 – 03:20`) · Trụ cột 4: Lớp Giải trình AI (`Zero Direct Write · Undo 100%`) & AI Observer (`99 từ`)

> Toàn bộ sức mạnh AI được khóa chặt bởi Lớp Giải trình — Zero Direct Write cùng hàng rào chống ảo giác định danh. Mọi đề xuất từ Chat, ReAct, GitHub hay AI IDE đều ở trạng thái Chờ duyệt; chỉ khi quản lý bấm Phê duyệt, bảng Kanban mới đồng bộ qua SignalR — và bấm Hoàn tác sẽ khôi phục nguyên trạng 100%. Song song, AI Observer dùng mô hình LightGBM 0,11 mili-giây lọc rủi ro nền, chỉ gọi DeepSeek khi mức Trung bình trở lên và tự lùi về bộ dò C# nếu đám mây gặp sự cố.

## Phân đoạn 6 (`03:20 – 03:45`) · Kết, TCO Minh bạch & Mô hình Thương mại hóa (`76 từ`)

> TeamNexus đang vận hành trực tuyến tại app.teamnexus.cloud với 2.493 bài kiểm thử tự động đạt 100%. Tách bạch hoàn toàn biên phí ONNX 0 đồng với chi phí hạ tầng SME chỉ 45 đến 95 đô-la mỗi tháng, TeamNexus sẵn sàng thương mại hóa cho doanh nghiệp phần mềm với gói Pro 129 nghìn đồng mỗi ghế, đạt biên lợi nhuận gộp 78 đến 85%. Trân trọng cảm ơn Ban Giám khảo đã theo dõi!
