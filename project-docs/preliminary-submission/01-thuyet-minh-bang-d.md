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

- **Lý thuyết Nhận thức Kép (Dual-Process Theory — System-1 & System-2):** Áp dụng cơ chế tư duy phản xạ nhanh và tư duy phân tích sâu vào kiến trúc AI. *System-1* dùng mô hình quyết định phi tự hồi quy (**TypeSafe Jev 1.13**) đánh giá trạng thái trong một lượt suy luận duy nhất, trả về kiểu dữ liệu tĩnh (*Choice, Score, Noul*) kèm phân phối xác suất, triệt tiêu hoàn toàn lỗi vỡ cú pháp JSON và giảm mạnh ảo giác. *System-2* dùng **DeepSeek LLM** chuyên trách hội thoại streaming, phân rã yêu cầu và suy luận đa bước.
- **Chưng cất Tri thức (Response-Based Knowledge Distillation):** Khai thác phân phối xác suất mềm (*soft targets*) từ Jev 1.13 để huấn luyện 2 mô hình học trò (Student Models) chạy cục bộ bằng hàm mất mát hỗn hợp giữa **Kullback–Leibler Divergence** (học cấu trúc tương quan giữa các lớp từ Teacher) và **Cross-Entropy** (neo chặt độ chính xác nhãn đúng).
- **Hiệu chỉnh Xác suất (Probability Calibration — Temperature Scaling):** Khắc phục hiện tượng tự tin thái quá của mạng nơ-ron sau lượng tử hóa bằng tham số nhiệt độ tối ưu hậu kiểm trên tập Validation, chuẩn hóa chỉ số **Expected Calibration Error (ECE)** xuống còn **0,0287** (tập Gold Test đạt **0,0429**, thấp hơn gần 3 lần so với mô hình đám mây).
- **Định tuyến Phân tầng theo Độ tự tin (Model Cascading & Confidence Routing):** Áp dụng hàng rào phạm vi năng lực (*Eligibility Gate*) kết hợp ngưỡng tin cậy 3 tầng (**>= 0,85:** đề xuất trực tiếp; **0,50–0,85:** gợi ý đa phương án kèm tỷ lệ %; **< 0,50:** yêu cầu con người xử lý hoặc chuyển tiếp lên đám mây), kèm cổng đa đầu ra (*Multi-Head Gate*) bảo vệ đồng thời cả lĩnh vực lẫn loại công việc.
- **Truy xuất Tăng cường Ngữ nghĩa (Semantic RAG) & Tác nhân ReAct:** Tài liệu nội bộ dự án được tách đoạn, nhúng vector **1.536 chiều** và lập chỉ mục **HNSW (Cosine Similarity)** trên PostgreSQL pgvector; tác nhân AI thực thi vòng lặp *Reasoning + Acting* có giới hạn ngân sách nghiêm ngặt (tối đa 15 lượt gọi công cụ, 5 phút và 50.000 token).

**2. Công nghệ khó và Giải pháp kỹ thuật mới đã triển khai**

- **Suy luận ONNX trực tiếp trong ứng dụng doanh nghiệp (.NET 10):** Tích hợp Microsoft.ML.OnnxRuntime và Microsoft.ML.Tokenizers chạy trực tiếp trên CPU container mà không cần máy chủ GPU rời, gồm 2 mô hình v2: **Auto-Triage Multilingual Transformer lượng tử hóa INT8 (113,1 MB)** và **Observer Risk LightGBM 3 đầu ra hợp nhất (2,0 MB)**.
- **Stateless MCP Server chuẩn Streamable HTTP:** Xây dựng trên SDK chính thức ModelContextProtocol.AspNetCore (Stateless = true, điểm cuối POST /mcp), không giữ trạng thái phiên trong RAM, chịu được cơ chế *cold-start* trên hạ tầng Cloud, xác thực bằng Workspace Bearer Token băm **SHA-256**, kiểm tra phân quyền thực tế theo thời gian gọi, giới hạn băng thông và kích thước gói tin 128 KB.
- **Kiến trúc Modular Monolith & Bảo mật đa lớp:** Backend **.NET 10 + EF Core 10** tổ chức chặt chẽ thành 4 phân hệ nghiệp vụ (Auth, Board, Ai, Reporting) với chiều phụ thuộc một chiều, **18 bản di trú CSDL (39 bảng vật lý)**. Frontend **React 19, TypeScript 6, Vite 8, Ant Design v6** đồng bộ thời gian thực qua **SignalR**. Toàn hệ thống bảo vệ bởi OAuth 2.0 (Google/GitHub), JWT trong HttpOnly Cookie, chống CSRF, chữ ký HMAC-SHA256, chặn SSRF, mã hóa khóa bí mật và bộ lọc hai đầu chống rò rỉ GUID/PII.
- **Hạ tầng Cloud thực tế & Kỷ luật Kiểm thử:** Vận hành live trên **Vercel**, **Render Docker**, **Neon Serverless PostgreSQL (pgvector)** và **Cloudflare**; đạt **2.493 bài kiểm thử tự động thành công 100%** (1.600 xUnit Backend + 893 Vitest Frontend, 0 cảnh báo, 0 lỗi).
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
**1. Tính sáng tạo và Khác biệt so với các sản phẩm trên thị trường**

Trên thị trường hiện nay đã có các nền tảng quản trị công việc tích hợp AI như *Jira (Atlassian Rovo)*, *Linear* hay *Notion AI*. Tuy nhiên, các giải pháp này chủ yếu phụ thuộc 100% vào Cloud LLM chi phí cao, hoạt động theo cơ chế hộp đen khó hoàn tác khi AI thao tác sai, và thường đóng kín hoặc phức tạp khi kết nối tác nhân AI từ môi trường lập trình của doanh nghiệp vừa và nhỏ. **TeamNexus tạo ra 4 khác biệt đột phá đã được kiểm chứng bằng số đo thực nghiệm:**

1. **Làm chủ vòng đời mô hình lai (ONNX Knowledge Distillation + Model Cascading) thay vì lệ thuộc API bên thứ 3:**
   - Qua thực nghiệm đối chứng vòng v2 trên tập kiểm thử vàng (250 mẫu song ngữ Việt/Anh), mô hình tự host **Auto-Triage INT8** đạt độ chính xác **0,980 Domain Macro-F1** khi kết hợp Cascade (ngưỡng 0,85), rút ngắn độ trễ P50 từ **621,6 ms xuống còn 98,2 ms (nhanh gấp 6,3 lần)** và cắt giảm **53,6% đến 67,6% chi phí API** so với gọi đám mây thuần túy.
   - Mô hình **Observer Risk LightGBM ONNX (2,0 MB)** đạt **0,9953 Severity Macro-F1 (ECE = 0,0026)**, cho phép quét giám sát rủi ro liên tục ở chi phí **0 USD** ngay trên CPU ứng dụng mà không cần thuê máy chủ GPU.
2. **Accountable Agentic AI — Cưỡng chế Zero Direct Write xuyên suốt từ Web đến MCP:** Khác với các công cụ để AI tự sửa dữ liệu gây lo ngại cho doanh nghiệp, TeamNexus biến **Lớp Giải trình AI** thành cổng duy nhất không thể vượt qua: mọi tác động từ Chat nội bộ, ReAct Executor, GitHub Bot cho tới AI IDE bên ngoài qua MCP đều phải qua duyệt bởi con người và hoàn tác được 100%.
3. **Stateless MCP Server chuẩn Cloud-Native sẵn sàng cho hệ sinh thái lập trình:** Triển khai đầy đủ bộ 14 Tools, 5 Resources và 3 Prompts không lưu phiên trên RAM, tích hợp sẵn bộ lọc chống lộ email/UUID và kiểm tra phân quyền theo thời gian thực.
4. **Độ chín kỹ thuật cao, triển khai thực tế ngay:** Sản phẩm không dừng ở bản thử nghiệm nội bộ mà đã vận hành trực tuyến tại **https://app.teamnexus.cloud** với giao diện tiếng Việt chuyên nghiệp và **2.493 bài kiểm thử tự động đạt 100%**.

**2. Khả năng ứng dụng thực tiễn và Định hướng Thương mại hóa**

- **Đối tượng ứng dụng ngay:** Phù hợp trực tiếp cho các đội ngũ phát triển phần mềm SME, startup công nghệ, phòng thí nghiệm và nhóm sinh viên làm đồ án CNTT — những nơi cần sức mạnh điều phối AI, kết nối GitHub/Slack/AI IDE nhưng bị rào cản bởi chi phí bản quyền đắt đỏ của các giải pháp quốc tế.
- **Lợi thế kinh tế sẵn sàng khởi nghiệp:** Rào cản lớn nhất khi khởi nghiệp sản phẩm SaaS tích hợp AI là biên lợi nhuận bị bào mòn bởi hóa đơn token của người dùng miễn phí. Nhờ kiến trúc **ONNX cục bộ và Model Cascading**, TeamNexus đưa chi phí biên của các tác vụ AI tần suất cao về gần 0, giúp mô hình kinh doanh bền vững ngay từ quy mô nhỏ.
- **Mô hình Thương mại hóa B2B SaaS 3 tầng:**
  - *Gói Free (Sinh viên, đồ án, nhóm tối đa 5 thành viên):* Sử dụng miễn phí Kanban thời gian thực, tích hợp cơ bản cùng **Auto-Triage & AI Observer chạy hoàn toàn bằng ONNX cục bộ (chi phí API bằng 0)**.
  - *Gói Pro (Đội ngũ phần mềm SME & Startup — thu phí theo thành viên/tháng):* Mở khóa trọn vẹn Hybrid AI Cascade, Semantic RAG pgvector, 4 AI Personas, Unified Agent Chat không giới hạn và **Stateless MCP Server** kết nối Cursor/VS Code/Claude.
  - *Gói Enterprise / Self-Hosted (Doanh nghiệp yêu cầu bảo mật cao):* Hỗ trợ tự mang khóa API riêng (**BYOK**) hoặc triển khai chế độ **LocalOnly ONNX nội bộ**, đáp ứng yêu cầu kiểm toán dữ liệu chặt chẽ, bảo mật mã nguồn và cam kết SLA.
<!-- END:2.5 -->

---

<!-- SECTION:2.6 -->
Nhằm đưa **TeamNexus** từ một nền tảng Web + AI hoàn chỉnh trở thành hệ sinh thái điều phối công việc thông minh đa nền tảng sẵn sàng mở rộng thương mại, nhóm phát triển định hướng lộ trình nâng cấp theo 3 giai đoạn rõ ràng:

**1. Giai đoạn Ngắn hạn (0–3 tháng — Giai đoạn 18 của lộ trình dự án)**

- **Phát triển Ứng dụng Di động Đa nền tảng (Flutter cho iOS & Android):** Tái sử dụng trọn vẹn hệ thống REST API (đã thiết kế theo nguyên tắc tương thích ngược Append-Only DTO) và kênh thời gian thực SignalR BoardHub. Trọng tâm trải nghiệm di động là giúp Quản lý dự án nhận cảnh báo tức thời từ AI Observer và thực hiện **Phê duyệt / Từ chối / Hoàn tác đề xuất AI chỉ bằng một chạm** ngay trên điện thoại.
- **Mở rộng Đánh giá Học thuật độc lập:** Hoàn tất rà soát chéo tập kiểm thử vàng (Gold Test Set) với chuyên gia kỹ thuật độc lập để đo lường thêm độ lệch giữa mô hình đám mây, mô hình ONNX v2 và quyết định thực tế của con người, làm cơ sở công bố khoa học.

**2. Giai đoạn Trung hạn (3–12 tháng)**

- **Chưng cất Tri thức Thích nghi theo Doanh nghiệp (Workspace-Adaptive Distillation):** Nâng cấp đường ống huấn luyện ONNX cho phép từng tổ chức tự động tinh chỉnh gọn nhẹ (LoRA/Adapter) đối với danh mục nhãn tùy biến riêng của doanh nghiệp, mở rộng tỷ lệ xử lý cục bộ chi phí 0 USD cho cả các tác vụ đặc thù ngành.
- **Nâng cấp Semantic RAG sang Hybrid Retrieval & Reranking:** Kết hợp tìm kiếm từ khóa chính xác (BM25 / Full-Text Search) với tìm kiếm ngữ nghĩa pgvector và tầng sắp xếp lại (*Cross-Encoder Reranking*), đồng thời hỗ trợ nạp đa định dạng tài liệu (PDF, DOCX, Markdown đồng bộ tự động từ kho mã nguồn).
- **Mở rộng Hệ sinh thái Tích hợp & Cổng MCP:** Bổ sung tích hợp hai chiều với GitLab, Jira, Microsoft Teams; nâng cấp MCP Server hỗ trợ xác thực doanh nghiệp OAuth 2.1 và mẫu quy trình làm việc chia sẻ giữa nhiều nhóm.

**3. Giai đoạn Dài hạn (12–24 tháng)**

- **Điều phối Đa Tác nhân Tự chủ Liên bảng (Cross-Board Multi-Agent Orchestration):** Cho phép các AI Persona phối hợp thực hiện các chuỗi quy trình phức tạp xuyên nhiều dự án (tự động phân tích tác động phụ thuộc giữa Backend, Frontend và QA, lên kịch bản điều phối nguồn lực liên nhóm) nhưng vẫn giữ nguyên kỷ luật kiểm duyệt con người và khả năng hoàn tác.
- **Giám sát Chất lượng AI Trực tuyến (Online Evaluation & Drift Monitoring):** Xây dựng bảng điều khiển tự động theo dõi độ trôi xác suất (ECE Drift), tỷ lệ chấp nhận đề xuất của người dùng và chi phí tiết kiệm theo thời gian thực để tự kích hoạt vòng tái huấn luyện chưng cất khi dữ liệu thay đổi.
- **Chuẩn hóa Bảo mật Doanh nghiệp & On-Premise AI:** Đóng gói giải pháp triển khai độc lập không kết nối mạng ngoài (*Air-Gapped Local AI*) kết hợp các mô hình ngôn ngữ mở tinh gọn cho các tổ chức tài chính, giáo dục và doanh nghiệp lớn tại Việt Nam.
<!-- END:2.6 -->
