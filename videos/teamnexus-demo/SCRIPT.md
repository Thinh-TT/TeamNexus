# Kịch bản Lời bình Chính thức — Video Demo TeamNexus (ITGT 2026)

- **Giọng đọc:** `vi-VN-NamMinhNeural` (Microsoft Edge Neural TTS, tốc độ `+2%`, chuẩn hóa `-16 LUFS` WAV `44.1 kHz` mono)
- **Âm nhạc:** Không nhạc nền (`music: none`), kết hợp hiệu ứng SFX nhẹ tại các điểm chuyển cảnh & số liệu (`whoosh`, `pop`, `ping`, `click`, `key-press`, `chime`, `sparkle`).
- **Tổng thời lượng:** `220.48 giây` (`3 phút 40 giây`).

---

## Phân đoạn 1 — Hook & 4 Rào cản lớn (`00:00 – 00:30` | Speech: `0.60s – 26.24s`)

> Đưa trí tuệ nhân tạo vào quản trị dự án phần mềm đang vướng bốn rào cản lớn: gọi mô hình ngôn ngữ lớn liên tục vừa chậm vừa tốn chi phí, AI tự ghi dữ liệu gây rủi ro ảo giác, thiếu tri thức nội bộ dự án, và đứt gãy hoàn toàn với môi trường lập trình. Vì vậy, nhóm phát triển xây dựng Team Nếch-xớt *(hiển thị: **TeamNexus**)* — nền tảng điều phối công việc ứng dụng trí tuệ nhân tạo lai, kho tri thức ngữ nghĩa và máy chủ giao thức MCP có giải trình, đã vận hành thực tế trên đám mây.

## Phân đoạn 2 — Trụ cột 1: Hybrid AI & Phân tầng ONNX (`00:30 – 01:15` | Speech: `30.60s – 73.14s`)

> Trụ cột đầu tiên là kiến trúc nhận thức kép kết hợp phân tầng mô hình. Thay vì ép mô hình ngôn ngữ lớn sinh văn bản chậm chạp cho mọi tác vụ, tầng phản xạ nhanh tự động phân loại đồng thời miền kỹ thuật, loại công việc, mức ưu tiên và cảnh báo bảo mật ngay trên thẻ. Điểm đột phá nằm ở hai mô hình ONNX mà nhóm tự chưng cất tri thức và hiệu chỉnh xác suất, chạy trực tiếp trên vi xử lý máy chủ với chi phí không đồng. Những ca rõ ràng được chốt tức thì tại cục bộ; chỉ ca mơ hồ mới chuyển tiếp lên mô hình suy luận trên đám mây *(hiển thị: **Jev Cloud Fallback**)*. Kết quả đo trên tập kiểm thử vàng đạt 0,980 điểm F1 theo lĩnh vực, nhanh gấp 6,3 lần và cắt giảm tới 67,6% chi phí API.

## Phân đoạn 3 — Trụ cột 2: Trợ lý AI hợp nhất & Kho tri thức ngữ nghĩa (`01:15 – 02:00` | Speech: `75.60s – 110.44s`)

> Ở tầng tư duy sâu, Team Nếch-xớt tích hợp kho tri thức ngữ nghĩa trên cơ sở dữ liệu Pốt-grét 18 *(hiển thị: **PostgreSQL 18 + pgvector HNSW**)* cùng chỉ mục tìm kiếm véc-tơ tốc độ cao. Toàn bộ tài liệu đặc tả và quy chuẩn dự án được nhúng véc-tơ để mọi tác nhân AI đều nắm rõ ngữ cảnh riêng của nhóm. Từ bất kỳ màn hình nào, người dùng chỉ cần nhấn tổ hợp phím tắt *(hiển thị: **`Alt + A`**)* để mở bảng Hỏi AI với 19 công cụ và 4 vai trò chuyên gia như trưởng nhóm kỹ thuật hay chuyên gia bảo mật. Khi đặt câu hỏi hoặc yêu cầu tách việc, trợ lý AI vừa phản hồi theo thời gian thực, vừa tra cứu tài liệu nội bộ và tạo sẵn đề xuất hành động có cấu trúc ngay trong khung hội thoại.

## Phân đoạn 4 — Trụ cột 3: Máy chủ MCP không trạng thái (`02:00 – 02:45` | Speech: `120.60s – 155.20s`)

> Để xóa bỏ đứt gãy giữa trình duyệt và môi trường lập trình, nhóm triển khai máy chủ MCP không trạng thái ngay trong hệ thống chấm nét 10. Quản trị viên có thể cấp mã truy cập theo từng không gian làm việc và sao chép nhanh cấu hình cho các trình soạn thảo lập trình phổ biến *(hiển thị: **Cursor · VS Code · Claude Desktop · Antigravity IDE**)*. Ngay trong môi trường lập trình, kỹ sư đọc trực tiếp dữ liệu bảng công việc qua mã thân thiện như TN gạch ngang 3, tra cứu kho tri thức hoặc gửi đề xuất thay đổi. Mọi lượt truy cập đều được kiểm tra quyền theo thời gian thực, ghi vết đầy đủ trong nhật ký kiểm toán MCP, và AI bên ngoài không bao giờ được phép tự ý ghi đè dữ liệu.

## Phân đoạn 5 — Trụ cột 4: Lớp giải trình AI & Bộ giám sát tự động (`02:45 – 03:20.5` | Speech: `165.60s – 199.48s`)

> Toàn bộ sức mạnh AI trong Team Nếch-xớt được bảo vệ bởi lớp giải trình nghiêm ngặt: không cho phép ghi trực tiếp. Mọi thay đổi từ khung trò chuyện, tác nhân tự chủ, hệ thống Gít-hắp hay trình soạn thảo qua giao thức MCP đều ở trạng thái chờ duyệt. Chỉ khi quản lý bấm phê duyệt, bảng công việc mới đồng bộ tức thì theo thời gian thực *(hiển thị: **SignalR Live Sync**)* — và chỉ cần một cú nhấp hoàn tác, hệ thống khôi phục nguyên trạng 100%. Song song đó, bộ giám sát AI chạy nền bằng mô hình gọn nhẹ với chi phí không đồng liên tục chấm điểm sức khỏe dự án và đề xuất kế hoạch phục hồi sớm trước khi trễ hạn.

## Phân đoạn 6 — Kết & Bằng chứng triển khai thực tế (`03:20.5 – 03:40.5` | Speech: `201.08s – 218.78s`)

> Team Nếch-xớt đã vận hành trực tuyến trên nền tảng đám mây với 2.493 bài kiểm thử tự động đạt 100%, sẵn sàng mở rộng theo mô hình phần mềm dịch vụ cho doanh nghiệp với chi phí biên AI gần như bằng không nhờ mô hình cục bộ. Trân trọng cảm ơn Ban Giám khảo đã theo dõi phần trình diễn của Team Nếch-xớt!
