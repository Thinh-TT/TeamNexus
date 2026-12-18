# Chú thích cho 5 Ảnh Minh họa — Mục 2.7A (Bảng D)

> **Hướng dẫn:** Tải lần lượt 5 file PNG trong thư mục `assets/` lên mục **2.7A. Hình ảnh / Ảnh chụp màn hình sản phẩm** trên cổng `itgottalent.hutech.edu.vn` (mỗi ảnh `1920×1080`, dung lượng `417–613 KB ≤ 2 MB`) và dán chú thích tương ứng bên dưới.

1. **`assets/01-architecture-hybrid-ai-mcp.png`** (`613,1 KB`)
   - **Chú thích:** `Sơ đồ kiến trúc tổng thể TeamNexus — Nền tảng Agentic AI hai chiều có giải trình: Escalation & Fallback 2 tầng (ONNX CPU 13,7ms ⇄ Jev 1.13 Cloud và AI Observer → DeepSeek → ObserverFindingValidator), Semantic RAG pgvector, Stateless MCP Server và Zero Direct Write.`

2. **`assets/02-benchmark-onnx-cascading.png`** (`485,8 KB`)
   - **Chú thích:** `Kết quả thực nghiệm ONNX Knowledge Distillation & Model Cascading trên .NET 10.0.15: Human Ground Truth (250 mẫu duyệt tay độc lập — Cascade đạt 0,944–0,946 F1 giữ 98,2%–98,4% trần Cloud, P50 13,7ms cục bộ / 23,2ms Cascade, ECE 0,037 tốt hơn 2,3x Cloud), Real-World Holdout Shift (50 thẻ nhiễu — SH@0,85 đạt 100% chính xác miền cục bộ 38/38), Observer LightGBM (0,990 F1 · 0,11ms · $0) và thực đo RAM (+42,9MB Observer / +280,5MB Full).`

3. **`assets/03-ui-kanban-unified-agent-chat.png`** (`417,7 KB`)
   - **Chú thích:** `Giao diện thực tế trên production (app.teamnexus.cloud): Bảng Kanban thời gian thực SignalR đồng bộ tiếng Việt (Cần làm / Đang thực hiện / Đang duyệt PR / Hoàn thành), hệ màu phân cấp rõ CTA nghiệp vụ (#0075DE) với nhóm nút Công cụ AI / Hỏi AI Electric Violet (#7C3AED) và Panel Trợ lý AI toàn ứng dụng (19 công cụ MCP-parity, 4 AI Personas).`

4. **`assets/04-ui-hybrid-triage-and-rag.png`** (`423,2 KB`)
   - **Chú thích:** `Giao diện thực tế Auto-Triage Hybrid AI trên thẻ TN-3 (Jev System-1 tự tin 85%, cảnh báo bảo mật đỏ, phân loại Backend / Security / Trung bình với nút AI màu tím tách biệt nút Gửi bình luận màu xanh) cùng Kho Tri thức Ngữ nghĩa Workspace RAG trên PostgreSQL pgvector (giao diện thẻ KPI nổi bật & cơ chế Kiểm duyệt con người).`

5. **`assets/05-ui-stateless-mcp-and-accountability.png`** (`472,9 KB`)
   - **Chú thích:** `Quản trị Stateless MCP Server (POST /mcp) kèm Nhật ký Kiểm toán thực tế từ Antigravity IDE (propose_create_subtasks 311ms & chặn sai quyền ScopeDenied 9ms), Lớp Giải trình AI đầy đủ 3 trạng thái (Chờ duyệt [AI Chat] · Đã duyệt RAG · Đã hoàn tác [MCP]) và Tổng quan Sức khỏe Dự án (Thẻ của tôi & AI Observer).`
