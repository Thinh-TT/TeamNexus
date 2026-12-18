# Hồ sơ Thuyết minh Vòng Sơ loại — Bảng D (AI & Blockchain)

> **Hội thi:** Tìm kiếm Tài năng CNTT HUTECH 2026 (Lần thứ 11) — **Bảng D: Trí tuệ nhân tạo & Công nghệ Chuỗi khối**
> **Tên đề tài:** *TeamNexus - Hệ thống điều phối công việc ứng dụng Hybrid AI, Semantic RAG và Stateless MCP Server có giải trình*
> **Hướng dẫn sử dụng:** Copy nguyên nội dung giữa 2 đường kẻ của từng mục `2.2` → `2.6` và dán trực tiếp vào trình soạn thảo Rich Text trên cổng `itgottalent.hutech.edu.vn`. Nội dung chỉ sử dụng **In đậm**, *In nghiêng* và Danh sách đánh số / gạch đầu dòng (không dùng bảng Markdown hay LaTeX) để bảo đảm hiển thị sạch 100% trên web.

---

<!-- SECTION:2.2 -->
**1. Bối cảnh và 4 điểm nghẽn của quản trị công việc ứng dụng AI hiện nay**

Trong vận hành các đội ngũ phát triển phần mềm và doanh nghiệp hiện đại, việc tích hợp Trí tuệ Nhân tạo tạo sinh (LLM) vào công cụ quản trị công việc đang gặp phải 4 rào cản cốt lõi:
- **Chi phí API tăng tuyến tính và độ trễ cao:** Việc ép LLM sinh văn bản tuần tự cho mọi tác vụ tần suất cao (phân loại thẻ công việc, đánh giá mức độ ưu tiên, quét rủi ro định kỳ) gây độ trễ 1,5–4 giây mỗi lượt và làm bùng nổ chi phí API khi mở rộng quy mô người dùng.
- **Rủi ro ảo giác và thiếu khả năng kiểm soát ("hộp đen"):** Khi AI tự ý chỉnh sửa dữ liệu, gán nhầm người hoặc rò rỉ định danh nội bộ mà không có cơ chế giải trình, doanh nghiệp không dám giao quyền điều phối thực sự cho tác nhân AI.
- **AI rời rạc, thiếu tri thức dự án nội bộ:** Các trợ lý AI thông thường không nắm được tài liệu đặc tả, quy chuẩn kỹ thuật riêng của từng dự án và không biết tải trọng công việc thực tế của từng thành viên.
- **Đứt gãy ngữ cảnh giữa trình duyệt Web và AI IDE:** Lập trình viên dành phần lớn thời gian làm việc trong Cursor, VS Code Copilot hay Claude Desktop, nhưng dữ liệu Kanban lại bị đóng kín trên trình duyệt, gây thao tác thủ công lặp lại.

**2. Ý tưởng cốt lõi của TeamNexus**

**TeamNexus** được xây dựng như một **nền tảng điều phối công việc ứng dụng Agentic AI hai chiều có giải trình**, kết hợp hài hòa giữa tốc độ, chi phí tối ưu và độ tin cậy cấp doanh nghiệp thông qua 4 trụ cột ý tưởng:
1. **Kiến trúc Nhận thức Kép (Hybrid AI System-1 & System-2):** Tách bạch nhiệm vụ ra quyết định có cấu trúc siêu tốc (System-1) khỏi nhiệm vụ suy luận ngôn ngữ sâu (System-2). Tầng System-1 sử dụng **Model Cascading** kết hợp 2 mô hình ONNX tự huấn luyện chạy cục bộ trên CPU (chi phí bằng 0) với mô hình quyết định không sinh văn bản **TypeSafe Jev 1.13**, chỉ gọi đám mây khi độ tự tin hiệu chỉnh dưới ngưỡng an toàn.
2. **Trợ lý AI thống nhất gắn liền Bộ nhớ Ngữ nghĩa (Semantic RAG):** Xây dựng kho tri thức vector (pgvector) cấp không gian làm việc, kết hợp đội ngũ 4 nhân cách chuyên gia AI và vòng lặp ReAct để AI trả lời, phân rã công việc và đề xuất giải pháp bám sát đúng tài liệu dự án.
3. **Lớp Giải trình AI bất biến (Human-in-the-Loop Accountability — Zero Direct Write):** Mọi hành động thay đổi dữ liệu của AI từ mọi nguồn (Chat, Observer, GitHub Webhook hay AI IDE bên ngoài) đều tuyệt đối không được ghi thẳng vào cơ sở dữ liệu nghiệp vụ, mà bắt buộc đi qua chu trình **Chờ duyệt → Phê duyệt hoặc Từ chối → Hoàn tác 100%** dựa trên ảnh chụp trạng thái trước và sau.
4. **Mở cửa hai chiều chuẩn công nghiệp qua Stateless MCP Server:** Biến TeamNexus thành nền tảng *AI-Native & Agent-Ready*, cho phép các AI IDE bên ngoài đọc trực tiếp ngữ cảnh Kanban, tra cứu tri thức RAG, gọi phân loại Hybrid AI và gửi đề xuất hành động có giải trình ngay trong môi trường lập trình.

**3. Mục tiêu hướng tới**

Nhóm phát triển hướng tới một sản phẩm AI **đã triển khai chạy thực tế**, không dừng ở mô phỏng hay gọi API đơn thuần, mà chứng minh năng lực làm chủ toàn diện vòng đời AI ứng dụng — từ chưng cất mô hình cục bộ, hiệu chỉnh xác suất, kiểm soát ảo giác đến mở rộng hệ sinh thái Agentic qua giao thức MCP.
<!-- END:2.2 -->

---

<!-- SECTION:2.3 -->
**1. Cơ sở lý thuyết Trí tuệ Nhân tạo cốt lõi**

- **Lý thuyết Nhận thức Kép (Dual-Process Theory — System-1 & System-2):** Tách biệt tư duy phản xạ nhanh và tư duy phân tích sâu. *System-1* dùng mô hình quyết định phi tự hồi quy (**TypeSafe Jev 1.13**) trả về kiểu dữ liệu tĩnh (*Choice, Score, Noul*) kèm phân phối xác suất trong một lượt suy luận, loại bỏ lỗi vỡ cú pháp JSON và giảm ảo giác. *System-2* dùng **DeepSeek LLM** chuyên trách hội thoại streaming, phân rã yêu cầu và suy luận đa bước.
- **Chưng cất Tri thức & Hiệu chỉnh Xác suất (Knowledge Distillation + Temperature Scaling):** Khai thác phân phối xác suất mềm (*soft targets*) từ Jev 1.13 để huấn luyện 2 mô hình ONNX cục bộ bằng hàm mất mát hỗn hợp **Kullback–Leibler Divergence + Cross-Entropy**, sau đó tối ưu nhiệt độ hậu lượng tử hóa trên tập Validation (giảm Val ECE từ **0,0551 xuống 0,0287**; Gold Test đạt **0,0373** theo nhãn người thật, hiệu chỉnh tốt hơn **2,3 lần** so với Cloud).
- **Truy xuất Tăng cường Ngữ nghĩa (Semantic RAG) & Tác nhân ReAct:** Tài liệu nội bộ dự án được tách đoạn, nhúng vector **1.536 chiều** và lập chỉ mục **HNSW (Cosine Similarity)** trên PostgreSQL pgvector; tác nhân ReAct chạy vòng lặp *Reasoning + Acting* có giới hạn ngân sách cứng (tối đa 15 lượt gọi công cụ, 5 phút và 50.000 token).

**2. Tập dữ liệu chưng cất, quy trình làm sạch và kiểm chứng độ lệch**

- **Nguồn dữ liệu tổng hợp có kiểm soát:** Tầng **Auto-Triage** gồm **4.000 mẫu** thẻ song ngữ Việt/Anh sinh trên **14 bối cảnh miền phần mềm thực tế** (tách phân tầng **3.038 train / 712 val / 250 gold_test**, giữ chủ động **19,3% thẻ ngắn không có mô tả** và 13% ca mơ hồ liên miền). Tầng **Observer Risk** gồm **1.750 kịch bản** workspace (1.200 / 300 / 250) mô phỏng chuẩn 1-1 từ bộ dò tín hiệu C# production trên đủ 5 họ rủi ro. Toàn bộ nhãn mềm thu trực tiếp từ Jev 1.13 với tổng chi phí **0,185 USD** và **0 lỗi**.
- **Làm sạch & kiểm định độc lập chống lệch phân phối:** Áp dụng lọc trùng tuyệt đối kết hợp lọc gần trùng **Jaccard >= 0,74**, cân bằng lớp thiểu số theo nhãn thực của Teacher (*UI/UX* từ 5,9% lên 12,5%; *DevOps* từ 8,1% lên 11,3%) và khử *Train–Serve Skew* giữa Python và SentencePieceTokenizer của .NET 10. Nhóm đã **rà soát thủ công độc lập Human Ground Truth** (phát hiện và hiệu chỉnh **25/250 = 10% ca Teacher sai lệch**, chủ yếu ở rà soát bảo mật và ranh giới UI/UX–Frontend–Mobile) cùng bộ **50 thẻ Real-World Holdout** (không dấu, viết tắt, stacktrace) để đo trực tiếp khả năng bù lệch của mô hình.

**3. Cơ chế Escalation & Fallback 2 tầng có kiểm duyệt an toàn**

- **Tầng 1 (Nội bộ System-1):** Mọi yêu cầu đi qua *Eligibility Gate* (chỉ xử lý cục bộ nhãn chuẩn); chạy **ONNX CPU (.NET 10, P50 13,7 ms)** và tự động chuyển tiếp lên **Jev 1.13 Cloud (621,6 ms)** khi ngoài phạm vi, lỗi cục bộ hoặc độ tự tin hiệu chỉnh **< 0,85** (hỗ trợ cả Single-Head và Multi-Head). Khi Cloud lỗi hoặc quá giờ 20 giây, hệ thống tự **fallback ngược về kết quả cục bộ (cascade-local-fallback)** mà không báo lỗi 502.
- **Tầng 2 (Rẽ nhánh lên System-2 Cloud LLM DeepSeek):** Chỉ tự động kích hoạt trong **AI Observer** khi Jev lỗi, *ManualRequired* hoặc mức rủi ro **>= Medium** (bỏ qua hoàn toàn DeepSeek khi mức *Low* để tiết kiệm 100% token, đồng thời cô lập miền lỗi để fallback về bộ dò C# nếu LLM hỏng). Riêng **Auto-Triage khi < 0,50** cố ý trả **ManualRequired** cho người chọn, tuyệt đối không gọi DeepSeek nhằm bảo vệ độ trễ 1,5–4 giây và ngân sách.
- **Ba lớp kiểm duyệt an toàn bắt buộc cho mọi đầu ra LLM:** (1) Chặn trần ngữ cảnh và token cứng trong cấu hình; (2) Đối chiếu tập ID thật qua **ObserverFindingValidator** chống ảo giác định danh kết hợp bộ lọc hai đầu **chống rò rỉ GUID/PII** trên cả Chat và MCP; (3) Bất biến kiến trúc **Zero Direct Write** thông qua cổng duy nhất **AiActionService** (**Chờ duyệt → Phê duyệt CAS chống duyệt trùng → Hoàn tác 100%**).

**4. Nền tảng kỹ thuật cốt lõi đã triển khai**

- **Suy luận ONNX in-process (.NET 10):** Tích hợp Microsoft.ML.OnnxRuntime chạy trực tiếp trên CPU container với **Auto-Triage INT8 (113,1 MB)** và **Observer LightGBM 3 đầu ra (2,0 MB)**.
- **Stateless MCP Server (POST /mcp):** Xây dựng trên ModelContextProtocol.AspNetCore (*Stateless = true*), chịu được *cold-start* Cloud, xác thực Workspace Bearer Token băm **SHA-256**, kiểm tra Live RBAC, giới hạn 128 KB và 60 lượt/phút.
- **Modular Monolith & Kiểm thử:** Backend **.NET 10 + EF Core 10** (4 phân hệ, 18 migrations, 39 bảng PostgreSQL 18 pgvector), Frontend **React 19 + TypeScript 6 + Ant Design v6 + SignalR**, bảo mật OAuth 2.0, HttpOnly JWT, CSRF, HMAC-SHA256 và chống SSRF; vận hành live trên Vercel, Render, Neon, Cloudflare với **2.493 bài kiểm thử tự động PASS 100%** (1.600 BE + 893 FE, 0 cảnh báo, 0 lỗi).
<!-- END:2.3 -->

---

<!-- SECTION:2.4 -->
**1. Phân loại và Điều phối thông minh bằng Hybrid AI + ONNX Cascade**

- **Auto-Triage đa đầu ra siêu tốc:** Khi tạo thẻ hoặc nhận GitHub Issue, hệ thống phân loại đồng thời 4 chiều (*Miền kỹ thuật, Loại công việc, Mức độ ưu tiên, Rà soát bảo mật*), hiển thị rõ nguồn suy luận (**Local AI · $0**, **Jev Cloud** hoặc **Local Fallback**), độ trễ mili-giây và độ tự tin % theo 3 tầng rẽ nhánh an toàn.
- **Smart Assignee Dispatching:** Đối chiếu mô tả công việc với hồ sơ kỹ năng, vai trò và tải trọng WIP của từng thành viên (người thật và AI Agent) để gợi ý người nhận việc phù hợp mà không rò rỉ email hay UUID ra ngoài.

**2. Trợ lý Unified AI Agent Chat toàn ứng dụng, Đa nhân cách và Semantic RAG**

- **Panel "Hỏi AI" thống nhất toàn app (phím tắt Alt+A):** Chạy trên **3 tầng ngữ cảnh** (*Toàn tài khoản, Không gian làm việc, Bảng Kanban* kèm đính kèm tối đa 8 thẻ), sở hữu **19 công cụ tương đương MCP**, phản hồi SSE Streaming kèm theo dõi công cụ trực tiếp và cho phép **phê duyệt hoặc hoàn tác đề xuất AI ngay trong khung hội thoại**.
- **4 AI Chuyên gia (Multi-Agent Personas) & ReAct Executor:** Hỗ trợ 4 vai trò (*Tổng hợp, Scrum Master, Tech Lead, QA/Security*). Thành viên ảo nhận thẻ trực tiếp trên Kanban, chạy vòng lặp **7 công cụ ReAct** (tra cứu dữ liệu, tìm kiếm web, đo tải trọng, khớp kỹ năng, kiểm định tiêu chí nghiệm thu, soạn kết quả, hỏi làm rõ) rồi đưa đầu ra qua hàng chờ duyệt.
- **Kho Tri thức Ngữ nghĩa (Workspace RAG pgvector):** Nạp tài liệu đặc tả, quy chuẩn dự án (có kiểm duyệt qua Lớp Giải trình), tự động chia đoạn và lập chỉ mục vector nền để AI trả lời bám sát tri thức nội bộ.

**3. Lớp Giải trình AI (Accountability Layer) và AI Observer Tự phục hồi**

- **Nguyên tắc Zero Direct Write:** Mọi hành động ghi từ AI (Smart Setup tạo bảng/thẻ, đề xuất từ Chat, ReAct Executor, MCP hay GitHub) đều lưu ảnh chụp trước/sau, hỗ trợ **Phê duyệt (chống duyệt trùng CAS)**, **Từ chối kèm lý do** và **Hoàn tác (Undo) nguyên trạng 100%**.
- **AI Observer & Kế hoạch Phục hồi (RecoveryPlan):** Tiến trình nền phát hiện 5 loại rủi ro (*Điểm nghẽn, Quá tải, Quá hạn, Đình trệ, Nguy cơ trễ hạn sớm*), tính **Điểm Sức khỏe Dự án** thang 100 và đề xuất 4 kịch bản phục hồi (gán lại việc, tách thẻ, gia hạn, báo cáo quản lý) chờ duyệt.

**4. Stateless MCP Server hai chiều cho AI IDE (POST /mcp)**

- Cung cấp trọn bộ **14 Tools** (đọc bảng/thẻ theo mã TN-123, tìm RAG, Auto-Triage, 5 công cụ đề xuất có giải trình, kích hoạt ReAct Agent bất đồng bộ), **5 Resources** và **3 Workflow Prompts** cho Cursor, Claude Desktop, VS Code Copilot và Antigravity.
- Trang quản trị MCP hỗ trợ tạo/thu hồi token theo Scope, sao chép JSON cấu hình 4 IDE chỉ với 1 nhấp, xem **MCP Audit Logs** và nhận diện đề xuất từ IDE qua huy hiệu **[MCP]**.

**5. Nền tảng Cộng tác Thời gian thực và Tích hợp DevOps hoàn chỉnh**

- Bảng Kanban kéo-thả đồng bộ SignalR, Lịch biểu, Dashboard, tìm kiếm xuyên bảng theo mã TN-123, nhắc tên @mention, bản tin email mỗi sáng, biểu đồ Burndown/Velocity và xuất báo cáo PDF/Excel trong RAM.
- Tích hợp **Slack / Discord** (Outbox bền vững) và **GitHub Webhook** (tự chuyển trạng thái PR, tự tạo thẻ từ Issue kèm Jev Triage và hoàn tác 100%).
<!-- END:2.4 -->

---

<!-- SECTION:2.5 -->
**1. Tính sáng tạo và Bằng chứng Thực nghiệm Toàn diện (3 Tầng Đánh giá trên .NET 10)**

So với *Jira (Atlassian Rovo)*, *Linear* hay *Notion AI* vốn phụ thuộc 100% Cloud LLM chi phí cao, khó hoàn tác khi AI thao tác sai và phức tạp khi nối tác nhân từ IDE, **TeamNexus** tạo ra lợi thế công nghệ đã được đo đạc minh bạch trên 3 tầng đánh giá độc lập trong tiến trình **.NET 10**:

1. **Thực nghiệm Human Ground Truth & Real-World Shift (ONNX Model Cascading v2):**
   - Trên **250 mẫu Gold Test đã duyệt tay độc lập** (hiệu chỉnh 10% ca Teacher sai lệch), Jev Cloud đạt trần **0,961 Domain F1**, trong khi **Cascade ở ngưỡng 0,85** bảo toàn **0,944–0,946 Domain F1 (98,2%–98,4% trần Cloud)** và **0,974 WorkType F1 (98,7% trần Cloud)**. Độ trễ P50 trên .NET 10 rút từ **621,6 ms xuống 23,2 ms** (nhánh cục bộ chỉ **13,7 ms**, ECE đạt **0,037** — hiệu chỉnh tốt hơn **2,3 lần** Cloud), đồng thời cắt giảm **33,2%–51,2% chi phí API** (lên tới **66% ở ngưỡng 0,75**).
   - Trên **50 thẻ nhiễu đời thực (Real-World Holdout: 48% không dấu, 36% không mô tả, 22% stacktrace)**, dù nhánh LocalOnly ghi nhận độ lệch ở độ ưu tiên và rà soát bảo mật, cổng **Cascade ngưỡng 0,85 đạt 100% độ chính xác miền cho toàn bộ ca chốt cục bộ** (38/38 Single-Head và 25/25 Multi-Head), đồng thời tự đẩy chính xác 5/5 lỗi miền lên Cloud.
   - Mô hình **Observer Risk LightGBM (2,0 MB)** đạt **0,990 Severity F1 (ECE 0,007)** trong **0,11 ms** ở chi phí **0 USD**.
2. **Accountable Agentic AI & Stateless MCP Server sẵn sàng triển khai:** Cưỡng chế **Zero Direct Write** xuyên suốt từ Web Chat, ReAct Executor, GitHub Bot đến **14 MCP Tools / 5 Resources / 3 Prompts** (hoàn tác nguyên trạng 100%). Hệ thống đã chạy thật tại **https://app.teamnexus.cloud** với **2.493 bài kiểm thử tự động PASS 100%**.

**2. Bài toán Chi phí Triển khai & Vận hành Minh bạch (TCO 4 Tầng)**

Nhóm tách rạch ròi biên phí suy luận ONNX (**0 USD/lượt**) với chi phí hạ tầng vận hành dài hạn dựa trên số đo RAM thực tế trong .NET 10:
- **Hồ sơ RAM thực tế & Hạ tầng đám mây:** Mô hình Observer LightGBM chỉ tăng **+42,9 MB Working Set** (chạy dư dả ngay trên Render Free 512 MB), còn nạp đồng thời Auto-Triage INT8 (113,1 MB) và bộ tách từ (17,1 MB) tăng **+280,5 MB** (đỉnh **395 MB**, không rò rỉ bộ nhớ sau 550 lượt gọi). Vì vậy, bản Demo công khai cố ý chạy chế độ Cloud trên gói miễn phí 512 MB, còn **bản Production thương mại** chạy trên Container **1–2 GB RAM (khoảng 15–25 USD/tháng)**, cộng PostgreSQL pgvector HNSW (khoảng 15–20 KB/chunk) và CDN/Email chỉ tốn tổng **45–95 USD/tháng cho 10–50 nhóm SME** — rẻ hơn **6–10 lần** so với thuê máy chủ GPU rời.
- **Kiểm soát chi phí dài hạn:** Cài đặt sẵn 4 tiến trình tự động dọn nhật ký sau **30/90 ngày** chống phình cơ sở dữ liệu, gắn trần token cứng cho mọi luồng DeepSeek System-2 và quy trình tái chưng cất mô hình ONNX định kỳ dưới **5 USD mỗi đợt**.

**3. Kế hoạch Thương mại hóa B2B SaaS & Lộ trình Chuyển đổi**

- **Khách hàng mục tiêu ưu tiên số 1 (Beachhead ICP):** **Doanh nghiệp phần mềm SME, công ty outsourcing và startup quy mô 10–50 lập trình viên tại Việt Nam**, nơi giá Jira Rovo / Linear / Notion AI (15–20 USD/ghế/tháng) vượt quá ngân sách nhưng nhu cầu nối AI IDE và kiểm soát an toàn dữ liệu rất cao. Nhóm sinh viên và đồ án (<= 5 thành viên) được định vị riêng làm **phễu lan tỏa miễn phí** nhờ biên phí ONNX gần như bằng 0.
- **Khung giá giả định 3 tầng & Kinh tế đơn vị:**
  - *Gói Free (0 VNĐ):* Tối đa 5 thành viên, 3 bảng Kanban, Auto-Triage & Observer chạy hoàn toàn bằng ONNX cục bộ (biên phí **< 0,10 USD/người/tháng**), MCP chế độ chỉ đọc.
  - *Gói Pro (129.000 VNĐ ~ 5 USD/thành viên/tháng; gói năm 99.000 VNĐ, 14 ngày dùng thử):* Rẻ hơn khoảng 3 lần đối thủ quốc tế; mở đầy đủ Cascade, 4 Personas, 50 tài liệu RAG, GitHub Automation và MCP hai chiều. Với 1 nhóm chuẩn **15 ghế** (doanh thu 75 USD/tháng, tổng giá vốn API + hạ tầng khoảng 11–17 USD), **biên lợi nhuận gộp đạt 78%–85%** và chỉ cần **2 nhóm Pro để hòa vốn hạ tầng cố định**.
  - *Gói Enterprise / Self-Hosted (299.000 VNĐ/thành viên/tháng hoặc bản quyền nội bộ 5–10 triệu VNĐ/tháng):* Hỗ trợ mang khóa API riêng (**BYOK**) hoặc triển khai **Air-Gapped LocalOnly ONNX**.
- **Phễu chuyển đổi Free → Pro qua 4 điểm chạm tự nhiên:** (1) Đòn bẩy mạnh nhất là nâng cấp **Stateless MCP** từ chỉ đọc sang ủy quyền đề xuất và chạy ReAct từ Cursor/VS Code/Antigravity; (2) Vượt ngưỡng 5 thành viên hoặc 3 bảng; (3) Nhu cầu kho tri thức RAG quy mô lớn kèm 4 AI Personas; (4) Xuất báo cáo PDF/Excel và kiểm toán doanh nghiệp — đặt mục tiêu **tỷ lệ chuyển đổi 5%–8% trong 6 tháng đầu thương mại hóa**.
<!-- END:2.5 -->

---

<!-- SECTION:2.6 -->
Nhằm đưa **TeamNexus** từ một nền tảng Web + AI hoàn chỉnh trở thành hệ sinh thái điều phối công việc thông minh đa nền tảng sẵn sàng mở rộng thương mại, nhóm phát triển định hướng lộ trình nâng cấp theo 3 giai đoạn rõ ràng:

**1. Giai đoạn Ngắn hạn (0–3 tháng — Giai đoạn 18 của lộ trình dự án)**

- **Phát triển Ứng dụng Di động Đa nền tảng (Flutter cho iOS & Android):** Tái sử dụng trọn vẹn hệ thống REST API (đã thiết kế theo nguyên tắc tương thích ngược Append-Only DTO) và kênh thời gian thực SignalR BoardHub. Trọng tâm trải nghiệm di động là giúp Quản lý dự án nhận cảnh báo tức thời từ AI Observer và thực hiện **Phê duyệt / Từ chối / Hoàn tác đề xuất AI chỉ bằng một chạm** ngay trên điện thoại.
- **Mở rộng Đánh giá Học thuật & Dữ liệu Thực chiến:** Sau khi đã hoàn tất kiểm định độc lập Human Ground Truth trên 250 mẫu Gold Test (hiệu chỉnh 10% nhãn Teacher) và thực nghiệm độ lệch phân phối trên 50 thẻ Real-World Holdout, nhóm sẽ triển khai thí điểm cho 10–15 nhóm SME để thu thập telemetry ẩn danh đa tổ chức (opt-in), phục vụ tái chưng cất ONNX v3 và chuẩn bị bài báo công bố khoa học.

**2. Giai đoạn Trung hạn (3–12 tháng)**

- **Chưng cất Tri thức Thích nghi theo Doanh nghiệp (Workspace-Adaptive Distillation):** Nâng cấp đường ống huấn luyện ONNX cho phép từng tổ chức tự động tinh chỉnh gọn nhẹ (LoRA/Adapter) đối với danh mục nhãn tùy biến riêng của doanh nghiệp, mở rộng tỷ lệ xử lý cục bộ chi phí 0 USD cho cả các tác vụ đặc thù ngành.
- **Nâng cấp Semantic RAG sang Hybrid Retrieval & Reranking:** Kết hợp tìm kiếm từ khóa chính xác (BM25 / Full-Text Search) với tìm kiếm ngữ nghĩa pgvector và tầng sắp xếp lại (*Cross-Encoder Reranking*), đồng thời hỗ trợ nạp đa định dạng tài liệu (PDF, DOCX, Markdown đồng bộ tự động từ kho mã nguồn).
- **Mở rộng Hệ sinh thái Tích hợp & Cổng MCP:** Bổ sung tích hợp hai chiều với GitLab, Jira, Microsoft Teams; nâng cấp MCP Server hỗ trợ xác thực doanh nghiệp OAuth 2.1 và mẫu quy trình làm việc chia sẻ giữa nhiều nhóm.

**3. Giai đoạn Dài hạn (12–24 tháng)**

- **Điều phối Đa Tác nhân Tự chủ Liên bảng (Cross-Board Multi-Agent Orchestration):** Cho phép các AI Persona phối hợp thực hiện các chuỗi quy trình phức tạp xuyên nhiều dự án (tự động phân tích tác động phụ thuộc giữa Backend, Frontend và QA, lên kịch bản điều phối nguồn lực liên nhóm) nhưng vẫn giữ nguyên kỷ luật kiểm duyệt con người và khả năng hoàn tác.
- **Giám sát Chất lượng AI Trực tuyến (Online Evaluation & Drift Monitoring):** Xây dựng bảng điều khiển tự động theo dõi độ trôi xác suất (ECE Drift), tỷ lệ chấp nhận đề xuất của người dùng và chi phí tiết kiệm theo thời gian thực để tự kích hoạt vòng tái huấn luyện chưng cất khi dữ liệu thay đổi.
- **Chuẩn hóa Bảo mật Doanh nghiệp & On-Premise AI:** Đóng gói giải pháp triển khai độc lập không kết nối mạng ngoài (*Air-Gapped Local AI*) kết hợp các mô hình ngôn ngữ mở tinh gọn cho các tổ chức tài chính, giáo dục và doanh nghiệp lớn tại Việt Nam.
<!-- END:2.6 -->
