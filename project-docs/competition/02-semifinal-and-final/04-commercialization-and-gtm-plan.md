# Kế hoạch Thương mại hóa, Định giá & Lộ trình Chuyển đổi Free → Paid

> **Tài liệu Bán kết & Chung kết #04 — HUTECH IT Got Talent 2026 (Bảng D)**
> **Giải trình trực tiếp góp ý GVHD Lê Trung Hiếu (`18/12/2026`):** *Xác định rõ khách hàng trả tiền mục tiêu (ICP), định vị cạnh tranh thực tế, bảng giá & biên lợi nhuận gộp (Unit Economics) dựa trên TCO thật, và cơ chế chuyển đổi tự nhiên từ người dùng miễn phí sang trả phí.*
> **Liên kết chi phí nền:** [`02-tco-and-infrastructure-economics.md`](02-tco-and-infrastructure-economics.md)

---

## 1. Phân khúc Khách hàng Mục tiêu (ICP) & Chiến lược Hai Vòng Tròn

Một sai lầm phổ biến của sản phẩm SaaS sinh viên là kỳ vọng **nhóm sinh viên làm đồ án** sẽ trả tiền hằng tháng. TeamNexus tách bạch rõ vai trò của hai tệp người dùng:

| Vai trò Chiến lược | Phân khúc Khách hàng | Quy mô | Đau điểm thực tế (*Pain Points*) | Vai trò trong Doanh thu |
| :--- | :--- | :---: | :--- | :--- |
| **Beachhead ICP Ưu tiên #1 (Trả tiền trực tiếp)** | **SME phần mềm, công ty outsourcing & Startup công nghệ tại Việt Nam & ĐNÁ** | `10 – 50` nhân sự kỹ thuật (`2–6` đội dự án) | • Chi phí *Jira + Atlassian Rovo* hoặc *Linear + Notion AI* (`$16–$28/ghế/tháng`) quá đắt so với biên lợi nhuận outsourcing.<br>• Lập trình viên dùng Cursor / VS Code Copilot / Antigravity hằng ngày nhưng ngại mở trình duyệt cập nhật Jira/Kanban.<br>• Quản lý (PM/Tech Lead) lo ngại AI tự ý sửa thẻ hoặc làm lộ dữ liệu khách hàng. | **Nguồn doanh thu chính (B2B SaaS Pro & Enterprise)** — có ngân sách công cụ rõ ràng và quyết định mua nhanh. |
| **Kênh Lan tỏa PLG (*Product-Led Growth*)** | **Sinh viên CNTT, câu lạc bộ học thuật & phòng lab nghiên cứu** | `≤ 5` thành viên / nhóm | • Cần công cụ quản lý đồ án có tiếng Việt chuẩn, tích hợp GitHub PR/Issue và AI gợi ý phân việc miễn phí. | **Không ép thu phí trực tiếp** — phục vụ bằng gói `Free` chi phí biên gần `$0` nhờ ONNX cục bộ; đóng vai trò tạo độ phủ thương hiệu và đưa TeamNexus vào doanh nghiệp khi sinh viên đi thực tập/đi làm. |

---

## 2. Định vị Giá Cạnh tranh trên Thị trường Quốc tế & Việt Nam

| Tiêu chí So sánh | **TeamNexus Pro** *(Giả định)* | **Jira Standard + Atlassian Rovo** | **Linear Business** | **Notion Business + Notion AI** |
| :--- | :---: | :---: | :---: | :---: |
| **Giá tham chiếu / ghế / tháng** | **`129.000 VNĐ` (`~$5`)**<br>*(Gói năm: `99.000 VNĐ` ≈ `$3,9`)* | `~$8,15 – $16+` *(cộng thêm giới hạn AI credits / gói Premium)* | `$14 – $16` *(chưa có RAG tài liệu & Accountability Undo)* | `$20` *(đã bao gồm AI, nhưng Kanban/DevOps yếu)* |
| **Tiếng Việt gốc & Hỗ trợ địa phương** | **Tối ưu 100%** (UI, Jev/ONNX song ngữ Việt-Anh, hóa đơn VN) | Bản dịch máy, hỗ trợ khu vực chậm | Chỉ tiếng Anh | Chỉ tiếng Anh / dịch hạn chế |
| **Chủ quyền Chi phí AI (Local ONNX + Cascade)** | **Có** (ONNX INT8 + LightGBM `$0`, hỗ trợ BYOK / LocalOnly) | Không (100% Cloud đóng) | Không (100% Cloud) | Không (100% Cloud) |
| **Lớp Giải trình `Zero Direct Write` + `Undo 100%`** | **Cưỡng chế toàn cục** (Web + Chat + Observer + GitHub + MCP) | Một phần, không có Undo nguyên trạng chuẩn hóa | Không | Không |
| **Stateless MCP Server hai chiều + Audit UI** | **Tích hợp sẵn 14 Tools / 5 Resources / 3 Prompts + 1-Click 4 IDE** | Phức tạp (cần Atlassian Remote MCP / cấu hình Enterprise) | MCP cơ bản | MCP chủ yếu cho trang tài liệu |

> **Lợi thế định vị:** TeamNexus bán ở mức giá **`~1/3` so với Jira Rovo / Linear / Notion AI** (`$5/ghế/tháng` thay vì `$15–$20`), nhưng giải quyết trúng 2 nhu cầu nóng nhất của nhóm lập trình 2026: **kết nối trực tiếp AI IDE qua MCP** và **AI có kiểm duyệt/hoàn tác an toàn**.

---

## 3. Bảng giá Giả định 3 Tầng & Ma trận Tính năng / Hạn mức (*Quota*)

> *Ghi chú minh bạch: Đây là khung định giá mục tiêu giai đoạn thương mại hóa hậu cuộc thi (chưa mở cổng thanh toán thực tế ở phiên bản dự thi `app.teamnexus.cloud`).*

| Hạng mục / Hạn mức | **Gói Free** *(Sinh viên · Nhóm nhỏ)* | **Gói Pro** *(SME · Startup phần mềm)* | **Gói Enterprise / Self-Hosted** *(Doanh nghiệp lớn / Bảo mật cao)* |
| :--- | :---: | :---: | :---: |
| **Đơn giá dự kiến** | **`0 VNĐ`** *(Miễn phí trọn đời)* | **`129.000 VNĐ (~$5)` / ghế / tháng**<br>*(Gói năm: `99.000 VNĐ` · Dùng thử 14 ngày không cần thẻ)* | **`299.000 VNĐ (~$12)` / ghế / tháng**<br>*hoặc License On-Premise **`5–10 triệu VNĐ / tháng`** trọn gói* |
| **Số thành viên / Workspace** | Tối đa **`5` người** | **Không giới hạn** | **Không giới hạn** + Multi-Workspace |
| **Số Bảng Kanban** | Tối đa **`3` bảng** | **Không giới hạn** | **Không giới hạn** |
| **Auto-Triage & AI Observer** | **100% ONNX Cục bộ (`LocalOnly` · `$0` biến phí)** | **Full Hybrid Cascade (ONNX + Jev Cloud)** + Smart Assignee + RecoveryPlan | **Cascade / `LocalOnly` nội bộ / BYOK** + Custom Taxonomy Distillation |
| **Unified AI Agent Chat & Personas** | Persona `general` · Giới hạn `30` lượt/tháng | **Đủ 4 AI Personas** (`general`, `scrum_master`, `tech_lead`, `qa_security`) · `500` lượt/ghế/tháng | **Không giới hạn** (theo quota BYOK) + Tùy chỉnh Persona doanh nghiệp |
| **ReAct Agent Executor (7 Tools)** | Dùng thử `5` lượt/workspace/tháng | **`100` lượt/workspace/tháng** (guardrail `50k` tokens/lượt) | Tùy chỉnh trần ngân sách & Web Search nội bộ |
| **Kho Tri thức RAG (`pgvector`)** | Tối đa **`2` tài liệu** (`<= 100` chunks) | Tối đa **`50` tài liệu** (`<= 5.000` chunks/workspace) | **Không giới hạn** + đồng bộ tự động Git repo |
| **Stateless MCP Server (`POST /mcp`)** | Chỉ đọc (`read` scope, `1` token, `15` rpm) | **Đủ 4 Scopes (`read`, `triage`, `propose`, `execute_agent`)**, `10` tokens, `60` rpm + Audit 90 ngày | **Không giới hạn token**, Audit 365 ngày, SSO/OAuth 2.1 |
| **Tích hợp & Báo cáo** | Slack/Discord cơ bản · Dashboard | **Full GitHub PR/Issue Automation** · **Xuất PDF/Excel** · Daily Email Digest | GitHub Enterprise / GitLab · Backup riêng & SLA `99,9%` |

---

## 4. Phân tích Kinh tế Đơn vị (*Unit Economics*) cho 1 Nhóm SME Chuẩn (`15` Ghế Pro)

Áp dụng trực tiếp số liệu TCO 4 tầng từ [`02-tco-and-infrastructure-economics.md`](02-tco-and-infrastructure-economics.md) cho một khách hàng SME điển hình gồm **`15` nhân sự kỹ thuật** đăng ký gói Pro (`$5/ghế/tháng`):

| Chỉ tiêu Tài chính (Hàng tháng / 1 Nhóm SME `15` Ghế) | Giá trị Ước tính | Cơ sở Tính toán Minh bạch |
| :--- | :---: | :--- |
| **1. Doanh thu (MRR / 1 nhóm Pro)** | **`$75,00`** *(`~1,93 triệu VNĐ`)* | `15 ghế × $5,00 / ghế / tháng` |
| **2. Biến phí API AI (Tầng 2 TCO)** | **`$5,50 – $9,50`** | • System-1 Auto-Triage (`~3.000` calls Cascade): **`~$0,04`**<br>• AI Observer (`~1.440` lần quét/tháng bằng LightGBM Local): **`$0,00`** + giải thích DeepSeek khi có cảnh báo Medium+ (`~150` lần): **`~$0,45`**<br>• Unified Agent Chat + Smart Setup (`~2.500` lượt DeepSeek `deepseek-chat`, bình quân `~$0,0018/lượt`): **`~$4,50`**<br>• ReAct Agent Runs (`~40` lượt × `~$0,04`) + Embeddings/Tavily: **`~$1,80–$3,50`** |
| **3. Chi phí Hạ tầng Chia sẻ (Tầng 3 TCO)** | **`$3,50 – $5,00`** | Chia đều hạ tầng Production Quy mô 2 (`~$75/tháng`) trên `15–20` nhóm hoạt động cùng lúc (`~$4/nhóm`, gồm Container `2 GB` ONNX, Neon Postgres `pgvector`, Email & Monitoring) |
| **4. Phí Cổng thanh toán & Dự phòng (~3%)** | **`~$2,25`** | Stripe / PayOS / chuyển khoản doanh nghiệp |
| **Tổng Giá vốn Hàng bán (COGS / 1 nhóm)** | **`~$11,25 – $16,75`** | Chiếm khoảng `15% – 22%` doanh thu |
| **Lợi nhuận Gộp (Gross Profit / 1 nhóm)** | **`~$58,25 – $63,75`** | — |
| **Biên Lợi nhuận Gộp (*Gross Margin*)** | **`~78% – 85%`** | Đạt chuẩn biên lợi nhuận khỏe của B2B SaaS (`>= 75%`), ngay cả khi đã tính đủ chi phí DeepSeek System-2 và hạ tầng! |

### Điểm Hòa vốn Hạ tầng (*Infrastructure Break-Even*)
- Tổng chi phí cố định để vận hành bản Production Quy mô 2 (không cold-start, Container `2 GB` bật ONNX Cascade, Neon Postgres `pgvector` HNSW): **`~$75 / tháng`**.
- Với lợi nhuận gộp **`~$60 / nhóm SME 15 ghế`**, chỉ cần **`2` nhóm SME trả phí Pro** (tương đương `~30` ghế trả phí) là **hòa vốn 100% hạ tầng đám mây** và đủ sức nuôi miễn phí song song **`30–50` nhóm sinh viên ở gói Free** nhờ ONNX cục bộ tiêu tốn `$0` biến phí AI!

---

## 5. Phễu Chuyển đổi Free → Pro: *Aha! Moment* & 4 Điểm Kích hoạt Nâng cấp Tự nhiên

Thay vì khóa chặt các tính năng cơ bản gây ức chế, TeamNexus thiết kế phễu **Product-Led Growth (PLG)** với 4 điểm kích hoạt nâng cấp (*Natural Upgrade Triggers*) phát sinh tự nhiên khi nhóm phát triển mở rộng:

### 5.1. *Aha! Moment* Trong 5 Phút Đầu Trên Gói Free
1. **Phút 0–2:** Đăng nhập 1 chạm bằng Google/GitHub → Tạo Workspace → Dùng **Smart Setup / AI Board Template** sinh sẵn bảng Kanban và bấm `Phê duyệt` → thử bấm `Hoàn tác` thấy khôi phục 100%.
2. **Phút 2–4:** Gõ tiêu đề thẻ mới → thấy **Auto-Triage (`Local AI · $0`)** phân loại tức thì dưới `100ms` và hiển thị độ tự tin minh bạch.
3. **Phút 4–5:** Mở **Cài đặt → MCP Server**, copy JSON dán vào Cursor / VS Code / Antigravity, gọi thử `get_task_detail("TN-1")` ngay trong IDE → **Aha! Moment bùng nổ** khi lập trình viên thấy AI IDE đọc trực tiếp bảng Kanban của nhóm trong `~84ms` mà không cần rời trình soạn thảo code.

### 5.2. Bốn Điểm Kích hoạt Nâng cấp Tự nhiên (*4 Natural Upgrade Triggers*)

| # | Điểm kích hoạt (*Upgrade Trigger*) | Nỗi đau tại thời điểm chạm trần | Giá trị mở khóa ở gói Pro / Enterprise |
| :-: | :--- | :--- | :--- |
| **1** | **Ủy quyền hai chiều qua Stateless MCP từ AI IDE *(Đòn bẩy chuyển đổi #1)*** | Ở gói Free, dev đã quen đọc `TN-123` từ Cursor/VS Code (`read` scope), nhưng khi muốn IDE **tự đề xuất tách việc, chuyển cột, cập nhật bình luận kỹ thuật (`propose`) hoặc kích hoạt ReAct Agent (`execute_agent`)** thì gặp giới hạn Scope. | Mở đủ **14 Tools / 4 Scopes**, `10` workspace tokens, `60` rpm và Audit Logs 90 ngày — chuyển đổi trực tiếp từ nhu cầu hằng ngày của lập trình viên. |
| **2** | **Tăng trưởng quy mô nhóm (`> 5` thành viên hoặc `> 3` bảng)** | Nhóm từ giai đoạn thử nghiệm (1 team nhỏ) mở rộng sang chạy thật nhiều sprint/dự án (Backend, Frontend, Mobile, QA) và chạm trần `5` ghế / `3` bảng. | Không giới hạn thành viên, bảng Kanban và phân quyền đa vai trò (`Admin / Manager / Member`). |
| **3** | **Tích lũy Tri thức Dự án (`pgvector` RAG) + 4 AI Personas + GitHub Automation** | Dự án chạy qua Sprint 2–3 phát sinh hàng chục tài liệu đặc tả/ADR vượt trần `2` tài liệu; Tech Lead cần `QA/Security Persona`, `Tech Lead Persona` và tự động hóa đồng bộ GitHub PR/Issue hai chiều. | Mở tới `50` tài liệu RAG (`5.000` chunks), đủ `4` AI Personas, `RecoveryPlan` và GitHub PR/Issue Automation có `Undo 100%`. |
| **4** | **Báo cáo Quản trị (PDF/Excel) & Yêu cầu Bảo mật Doanh nghiệp (BYOK / Self-Hosted)** | Cuối tháng PM/Giám đốc cần xuất báo cáo tiến độ PDF/Excel gửi khách hàng; khách hàng lớn yêu cầu dữ liệu không đi qua API chia sẻ hoặc dùng khóa API riêng. | Mở xuất báo cáo PDF (QuestPDF) / Excel (ClosedXML) trong RAM ở gói Pro, và **BYOK / Self-Hosted `LocalOnly` ONNX** ở gói Enterprise. |

---

## 6. KPI Mục tiêu & Lộ trình Go-To-Market (GTM) 12 Tháng

| Giai đoạn | Mốc thời gian | Trọng tâm Thực thi | Kênh Tiếp cận | KPI Mục tiêu (Giả định thực tế) |
| :--- | :---: | :--- | :--- | :--- |
| **Chặng 1: Pilot & Kiểm chứng Thực chiến** | **Tháng 1 – 3** | • Hoàn tất Giai đoạn 18 (Ứng dụng Flutter duyệt AI 1 chạm).<br>• Chạy chương trình *Design Partner* miễn phí 3 tháng cho các đội dev SME quen biết & phòng lab HUTECH.<br>• Thu thập feedback ẩn danh (opt-in) để tái chưng cất ONNX **v3** khớp tiếng Việt thực tế. | Mạng lưới cựu sinh viên/doanh nghiệp đối tác HUTECH, cộng đồng .NET / React / AI IDE Việt Nam. | • **`10 – 15`** nhóm Pilot hoạt động hằng tuần (`WAU >= 60%`).<br>• **`>= 30%`** lượt tạo thẻ sử dụng Auto-Triage.<br>• Ghi nhận ít nhất **`3`** case study tiết kiệm thời gian điều phối sprint. |
| **Chặng 2: Thương mại hóa Gói Pro** | **Tháng 4 – 6** | • Ra mắt hệ thống Billing (PayOS/VNPay cho VN + Stripe quốc tế) & gói dùng thử Pro 14 ngày.<br>• Đẩy mạnh chiến dịch **“Kanban + MCP Server cho đội dùng Cursor / Antigravity / VS Code”**.<br>• Nâng cấp hạ tầng sang Quy mô 2 (`~$75/tháng`, bật `ProviderMode=Cascade`). | Technical blog & video demo MCP thực chiến, cộng đồng Founder/CTO SME Việt Nam, Product Hunt / GitHub Showcase. | • **`100 – 150`** workspace đăng ký mới.<br>• Tỷ lệ chuyển đổi Free → Pro: **`5% – 8%`** (**`5 – 12` đội Pro trả phí**).<br>• Đạt điểm hòa vốn hạ tầng (`MRR >= $350 – $750/tháng`). |
| **Chặng 3: Mở rộng SME & Enterprise** | **Tháng 7 – 12** | • Bổ sung gói **Self-Hosted Docker Compose** (BYOK + ONNX `LocalOnly`) và tích hợp GitLab/Jira.<br>• Triển khai **Workspace-Adaptive Distillation** cho khách hàng có từ điển nhãn riêng.<br>• Xây dựng chương trình *Campus Ambassador* cho sinh viên làm đồ án tốt nghiệp. | Bán hàng B2B trực tiếp (*Founder-led Sales*) cho công ty outsourcing `20–100` nhân sự + kênh đối tác triển khai. | • **`25 – 40`** đội Pro + **`2 – 3`** hợp đồng Enterprise/Self-Hosted.<br>• MRR mục tiêu: **`$2.500 – $4.000 / tháng`** (`Gross Margin >= 78%`).<br>• Tỷ lệ rời bỏ (*Monthly Logo Churn*): **`< 5%`**. |
