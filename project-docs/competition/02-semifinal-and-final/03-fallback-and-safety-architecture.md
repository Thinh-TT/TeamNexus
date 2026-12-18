# Kiến trúc Escalation & Fallback 2 Tầng và Cơ chế Kiểm duyệt An toàn

> **Tài liệu Bán kết & Chung kết #03 — HUTECH IT Got Talent 2026 (Bảng D)**
> **Giải trình trực tiếp góp ý GVHD Lê Trung Hiếu (`18/12/2026`):** *Khi mô hình ONNX nhỏ không đủ tự tin hoặc gặp sự cố, hệ thống chuyển tiếp (escalate) và suy giảm (fallback) theo đúng đường nào, tác động thế nào đến độ trễ/ngân sách, và làm sao chứng minh LLM đám mây không thể gây ảo giác hoặc phá hỏng dữ liệu?*
> **Mã nguồn kiểm chứng:** [`CascadingJevDecisionProvider.cs`](../../../src/Modules/Ai/TeamNexus.Modules.Ai/Services/Jev/Local/CascadingJevDecisionProvider.cs) · [`ObserverService.cs`](../../../src/Modules/Ai/TeamNexus.Modules.Ai/Services/ObserverService.cs) · [`TaskTriageService.cs`](../../../src/Modules/Ai/TeamNexus.Modules.Ai/Services/TaskTriageService.cs) · [`ConfidenceRouting.cs`](../../../src/Modules/Ai/TeamNexus.Modules.Ai/Services/Jev/ConfidenceRouting.cs) · [`ObserverFindingValidator.cs`](../../../src/Modules/Ai/TeamNexus.Modules.Ai/Services/ObserverFindingValidator.cs) · [`AiActionService.cs`](../../../src/Modules/Ai/TeamNexus.Modules.Ai/Services/AiActionService.cs)

---

## 1. Kiến trúc Escalation & Fallback 2 Tầng Tách bạch

Một điểm then chốt trong thiết kế của TeamNexus là **tách biệt rạch ròi 2 tầng leo thang (*2-Tier Escalation*)**, tuyệt đối không trộn lẫn tầng phân loại có cấu trúc (System-1) với tầng sinh văn bản tự do (System-2):

```mermaid
flowchart TD
    REQ["Yêu cầu AI đầu vào (Triage / Observer / Chat / ReAct / MCP)"]

    subgraph TIER1["TẦNG 1: Nội bộ System-1 (CascadingJevDecisionProvider.cs)"]
        direction TB
        EG{"1. Eligibility Gate: Closed-set 7x6 / Observer?"}
        ONNX["ONNX Student CPU (.NET 10) - P50 13.7ms (Triage) / 0.11ms (Observer) - $0"]
        CG{"2. Confidence >= 0.85? (Single hoặc Multi-Head min)"}
        LOC_OK["Chốt kết quả Local (cascade-local) - $0"]
        JEV_CLD["Jev 1.13 Cloud (OpenRouter /api/alpha/decisions) - Timeout 20s"]
        JEV_OK["Trả kết quả Cloud (cascade-cloud / cloud)"]
        LOC_FB["Fallback ngược về Local (cascade-local-fallback)"]
        JEV_VAL["JevDecisionValidator + ConfidenceRouting (>=0.85 / 0.50..0.85 / <0.50)"]

        EG -->|Không| JEV_CLD
        EG -->|Có| ONNX
        ONNX -->|"Lỗi cục bộ"| JEV_CLD
        ONNX --> CG
        CG -->|Có| LOC_OK --> JEV_VAL
        CG -->|Không| JEV_CLD
        JEV_CLD -->|Thành công| JEV_OK --> JEV_VAL
        JEV_CLD -->|"Lỗi/Timeout + Fallback=true"| LOC_FB --> JEV_VAL
    end

    subgraph TIER2["TẦNG 2: Rẽ nhánh lên System-2 Cloud LLM (DeepSeek deepseek-chat)"]
        direction TB
        ROUTE{"Loại nghiệp vụ?"}
        TRIAGE_STOP["TaskTriageService: KHÔNG gọi DeepSeek - Trả OfferChoices hoặc ManualRequired cho người chọn"]
        OBS_GATE{"ObserverService: DirectAssign và Severity < Medium?"}
        OBS_SKIP["Bỏ qua DeepSeek (JevBelowThreshold) - 0 token LLM"]
        DS_OBS["DeepSeek Observer Giải thích (Max 12k chars / 1.500 out tokens / 60s)"]
        OBS_VAL["ObserverFindingValidator (Giao tập ID thật với C# Detector)"]
        DET_FB["Fallback ngược về BuildDetectorFindings (không mất cảnh báo)"]
        DS_CHAT["Unified Agent Chat / ReAct / MCP (Hard-caps trong appsettings.json)"]
        SAN["AiChatAnswerSanitizer + McpPayloadSanitizer + redactIdentifiers.ts"]
        ACC["LỚP GIẢI TRÌNH: AiActionService (Pending -> Approve CAS -> Undo 100%)"]

        ROUTE -->|"Auto-Triage / Assignee"| TRIAGE_STOP
        ROUTE -->|"AI Observer"| OBS_GATE
        OBS_GATE -->|Có| OBS_SKIP
        OBS_GATE -->|"Không (Medium+ hoặc ManualRequired)"| DS_OBS
        DS_OBS -->|Thành công| OBS_VAL
        DS_OBS -->|"Timeout / 502 / JSON lỗi"| DET_FB
        ROUTE -->|"Chat / ReAct / MCP Propose"| DS_CHAT --> SAN --> ACC
    end

    REQ --> EG
    JEV_VAL --> ROUTE
```

---

## 2. Cơ chế Chi tiết Tầng 1 — Nội bộ System-1 (`Local ONNX` ⇄ `Jev 1.13 Cloud`)

Cài đặt trọn vẹn trong [`CascadingJevDecisionProvider.cs`](../../../src/Modules/Ai/TeamNexus.Modules.Ai/Services/Jev/Local/CascadingJevDecisionProvider.cs) theo mẫu **Decorator Pattern** trên cổng duy nhất `IJevDecisionProvider`:

### 2.1. Ba Điều kiện Kích hoạt Chuyển tiếp (*Cloud Escalation*)
1. **Hàng rào Phạm vi Năng lực (`Eligibility Gate` = `false`):**
   - `LocalStudentDecisionProvider.CanHandle(request)` kiểm tra nghiêm ngặt: chỉ nhận **Auto-Triage dùng tập nhãn mặc định** (`7 Domains × 6 WorkTypes × 4 Priorities × Security`) và **Observer Risk** (`3` câu hỏi chuẩn).
   - Mọi tác vụ tập ứng viên động (**Smart Assignee Dispatching**, **Recovery Plan Routing**, **Validate Acceptance Criteria**) hoặc workspace tự thêm nhãn tùy biến (*custom taxonomy*) đều đi thẳng lên Jev Cloud (`DecisionSource = "cloud"`).
2. **Lỗi suy luận cục bộ (`JevDecisionException`):**
   - Nếu nạp tệp `.onnx` hoặc chạy tokenizer cục bộ ném ngoại lệ, Decorator tự động ghi cảnh báo và chuyển tiếp ngay sang Jev Cloud (`DecisionSource = "cascade-cloud"`).
3. **Độ tự tin hiệu chỉnh dưới ngưỡng (`localConfidence < CascadeConfidenceThreshold`, mặc định `0,85`):**
   - **Chế độ Single-Head (`CascadeUseMultiHeadGate = false`):** Xét `conf(domain)` (Triage) hoặc `conf(severity)` (Observer). Trên `.NET 10.0.15` ở `τ = 0,85`, tỷ lệ chuyển tiếp là **`48,8%`** (tiết kiệm **`51,2%`** chi phí Cloud, đạt `0,9435` Domain F1 trên Human Gold — `98,2%` trần Cloud; ở `τ = 0,75` tiết kiệm **`66,0%`**).
   - **Chế độ Multi-Head (`CascadeUseMultiHeadGate = true`):** Xét ngưỡng bảo thủ **`min(conf(domain), conf(workType))`** để chuyển tiếp ngay cả khi `domain` rõ nhưng `workType` mơ hồ. Ở `τ = 0,85`, tỷ lệ chuyển tiếp là **`66,8%`** (`Domain F1 = 0,9456`, **`WorkType F1 = 0,9736`** — `98,7%` trần Cloud trên Human Gold, tiết kiệm **`33,2%`**; còn ở `τ = 0,75` tiết kiệm `48,4%` với `WorkType F1 = 0,9525`).

### 2.2. Tác động Độ trễ, Chi phí & Cơ chế Fallback Ngược An toàn
- **Trường hợp chốt tại Local (`cascade-local`):** Độ trễ thực đo trong `.NET 10.0.15` đạt P50 **`13,7 ms`** (`P95: 21,5 ms`) cho Auto-Triage INT8 và **`0,107 ms`** (`P95: 0,128 ms`) cho Observer LightGBM (`$0`).
- **Trường hợp phải Escalate (`cascade-cloud`):** Cộng thêm một lượt gọi OpenRouter Jev Cloud (P50 **`+621,6 ms`**, timeout cứng **`20 giây`** cấu hình qua `Jev:TimeoutSeconds`, **không retry** để không treo giao diện người dùng), chi phí tương đương **`$3,05 / 100.000`** lượt chuyển tiếp. Tính chung toàn phân phối trên `.NET 10` ở `Cascade Single-Head (τ = 0,85)`, P50 tổng thể chỉ còn **`23,2 ms`** (vì `51,2%` mẫu chốt cục bộ ở `13,7 ms` nên trung vị rơi ngay vào nhánh Local; P95 là `713,0 ms`).
- **Fallback ngược khi Cloud gặp sự cố (`cascade-local-fallback`):** Khi `Jev:FallbackToLocalOnCloudError = true` (mặc định) và Jev Cloud trả HTTP `429/5xx` hoặc timeout sau `20s`, `CascadingJevDecisionProvider` **không ném HTTP 502** mà trả lại kết quả cục bộ đã tính sẵn trước đó kèm gắn nhãn minh bạch `DecisionSource = "cascade-local-fallback"`. Giao diện `JevTriagePanel.tsx` hiển thị rõ badge `Local Fallback` để người dùng biết nguồn gốc dự đoán.
- **Phân biệt `ManualRequired` vs `Degraded`:** Trong `TaskTriageService.cs`, cờ `Degraded` chỉ đặt `true` khi `Usage is null` (provider thực sự sập/timeout). Nếu Jev trả về hợp lệ nhưng `confidence < 0,50`, hệ thống đánh dấu `RoutingAdvice = "ManualRequired"`, xóa trắng giá trị gợi ý và **`Degraded = false`** — thông báo trung thực *"chưa đủ cơ sở phân loại, mời người dùng tự chọn"* thay vì báo giả *"dịch vụ AI bị lỗi"*.

---

## 3. Cơ chế Chi tiết Tầng 2 — Escalation sang System-2 Cloud LLM (`DeepSeek`) & Hard-Caps

Hệ thống **không** mặc định đẩy mọi ca khó của System-1 lên DeepSeek; từng luồng nghiệp vụ có quy tắc riêng nhằm bảo vệ cả UX lẫn ngân sách token:

### 3.1. Luồng AI Observer (`ObserverService.cs`) — Tách Miền Lỗi & Fallback Không Mất Cảnh báo
- **Bước 1 (Detector tất định C#, `$0`):** `ObserverSignalDetector.Analyze()` tìm các tín hiệu có bằng chứng thật trong DB (`OverdueTask`, `StalledTask`, `AtRiskDeadline`, `Overload`, `Bottleneck`). Nếu `0` tín hiệu → dừng ngay (`SkippedReason = "NoSignals"`, `0` token).
- **Bước 2 (Sàng lọc System-1):** Khi `Jev:ObserverSeverityRouting = true`, gọi `AssessObserverSignalsAsync` (chạy trên LightGBM ONNX `$0` ở chế độ Cascade/LocalOnly).
  - Nếu System-1 tự tin cao (`DirectAssign`) rằng `Severity < MinSeverityToNotify` (mặc định `"Medium"` → tức mức `Low`) ⇒ **bỏ qua hoàn toàn DeepSeek** (`SkippedReason = "JevBelowThreshold"`), tiết kiệm `100%` chi phí LLM.
- **Bước 3 (Escalate lên System-2 DeepSeek):** Chỉ kích hoạt khi: *(a)* `ObserverSeverityRouting = false`, *(b)* System-1 lỗi hoặc `ManualRequired`, hoặc *(c)* `Severity >= Medium`.
  - **Độ trễ & Trần cứng:** P50 `1,5–4 giây`, timeout `60 giây` (`DeepSeek:TimeoutSeconds`), **không retry**; trần ngữ cảnh cứng **`MaxPromptCharacters = 12.000`**, **`MaxOutputTokens = 1.500`**, **`Temperature = 0,0`**.
- **Bước 4 (Fallback ngược về Detector C# — `ISSUE-01`):** Bước giải thích bằng DeepSeek được cô lập thành miền lỗi riêng (*isolated failure domain*). Nếu DeepSeek timeout, lỗi `502` hoặc trả JSON không thể parse (`JsonException`), `ObserverService` bắt ngoại lệ, ghi `detailError` để kiểm toán và tự động sinh cảnh báo bằng **`BuildDetectorFindings(signals.Signals, jevRisk)`** (`usedDetectorFallback = true`). **Quản lý vẫn nhận đủ cảnh báo có bằng chứng thật**, không bao giờ bị mất cảnh báo vì LLM đám mây gặp sự cố.

### 3.2. Luồng Auto-Triage (`TaskTriageService.cs`) — Cố ý KHÔNG Escalate lên DeepSeek
- Khi độ tự tin Triage `< 0,50` (`ManualRequired`) sau khi qua cả ONNX và Jev Cloud, `TaskTriageService` **cố ý không tự động gọi DeepSeek**:
  1. **Bảo vệ độ trễ UX:** Thao tác gõ tiêu đề thẻ trên Kanban cần phản hồi dưới 1 giây; gọi thêm LLM `2–4s` chỉ để đoán 1 thẻ thiếu thông tin (ví dụ tiêu đề 2 từ *"Sửa lỗi"*) sẽ gây giật giao diện vô ích.
  2. **Bảo vệ ngân sách:** Một thẻ đã mơ hồ ngay cả với Jev 1.13 thì người tạo thẻ bấm chọn trực tiếp nhanh và chính xác hơn đốt thêm token LLM.

### 3.3. Bảng Tổng hợp Các Trần Cứng (*Hard-Caps*) cho Mọi Luồng System-2 & MCP (`appsettings.json`)

| Luồng System-2 / External | Section cấu hình | Giới hạn Ngữ cảnh & Đầu ra | Giới hạn Thực thi / Băng thông |
| :--- | :--- | :--- | :--- |
| **Observer Giải thích** | `Observer` + `DeepSeek` | `MaxPromptCharacters = 12.000` · `MaxOutputTokens = 1.500` · `MaxSignalsPerWorkspace = 20` | `TimeoutSeconds = 60` · `MaxWorkspacesPerRun = 10` · khóa chống chạy chồng `pg_try_advisory_lock` |
| **AI Task Chat (SSE)** | `AiChat` | `MaxHistoryMessages = 12` · `MaxHistoryChars = 8.000` · `MaxTaskContextChars = 6.000` · `MaxOutputTokens = 1.200` · `MaxAnswerChars = 2.000` | Vượt trần lịch sử trả `400 Bad Request` **trước khi gọi provider** |
| **Unified Agent Chat (SSE)** | `AgentChat` | `MaxHistoryMessages = 24` · `MaxHistoryChars = 24.000` · `MaxTotalContextChars = 24.000` · `MaxOutputTokens = 2.400` · `MaxAttachedTasks = 8` | `MaxProposalsPerAnswer = 1` · `MaxMessageChars = 16.000` · `MaxAnswerChars = 2.000` |
| **ReAct Agent Executor** | `Agent` | `MaxToolResultChars = 4.000` · `MaxTotalToolResultChars = 40.000` · `MaxAttachmentBytes = 512 KB` | **`MaxToolCalls = 15` · `MaxRunLlmCalls = 20` · `RunTimeoutSeconds = 300s` · `MaxRunTokens = 50.000`** |
| **Stateless MCP Server** | `Mcp` | `MaxRequestBodyBytes = 128 KB` (`131.072` bytes → `413`) · `DescriptionMax = 4.000` · `ChunkMax = 1.500` | **`RateLimitPerMinute = 60` / token (`429`) · `AgentTriggerPerHour = 10` · `MaxPendingProposalsPerWorkspace = 25`** |

---

## 4. Bốn Lớp Phòng thủ An toàn Không thể Vượt qua (Kể cả Khi Escalate lên LLM)

Dù yêu cầu được xử lý bởi ONNX cục bộ, Jev 1.13 Cloud, DeepSeek System-2 hay AI IDE bên ngoài qua `POST /mcp`, đầu ra luôn phải vượt qua **4 lớp kiểm duyệt tất định bằng mã nguồn C#**:

### Lớp 1 — Kiểm định Schema & Rẽ nhánh Độ tin cậy System-1 (`JevDecisionValidator` & `ConfidenceRouting`)
- **Kiểm định thuần tất định (`JevDecisionValidator.IsUsable`):** Loại bỏ ngay mọi câu trả lời nếu nhãn không nằm trong tập `ChoiceCriteria` / `ScoreCriteria` máy chủ gửi đi, tổng xác suất lệch khỏi `1,0` vượt quá sai số `0,1`, xuất hiện `NaN`/`Infinity`, hoặc chứa bất kỳ chuỗi định dạng GUID 36 ký tự nào (`GuidPattern`).
- **Cưỡng chế ngưỡng trong C# (`ConfidenceRouting.For`):** Mọi giá trị `>= 0,85` → `DirectAssign`, `0,50..0,85` → `OfferChoices` (xóa trắng đề xuất đơn, ép hiển thị Top 2–3 lựa chọn có xác suất `>= 5%`), `< 0,50` → `ManualRequired` (xóa trắng toàn bộ gợi ý).

### Lớp 2 — Hàng rào Chống Ảo giác Định danh Observer (`ObserverFindingValidator`)
- Mọi kết quả JSON từ DeepSeek ở bước Observer đều đi qua `ObserverFindingValidator.Validate(output, signals.Signals, _options)`:
  - **Cắt trần số lượng:** Số `findings` không bao giờ vượt quá số `signals` thực tế detector tìm được.
  - **Giao tập bằng chứng (*Set Intersection*):** Danh sách `TaskIds` và `UserIds` mà LLM trả về bị **lấy giao (intersect)** với tập ID có thật của đúng tín hiệu cùng loại do C# detector tìm ra. Mọi ID do LLM bịa ra biến mất 100%.
  - **Chuẩn hóa loại & độ dài:** Loại bỏ `type` lạ, lọc mức dưới `MinSeverityToNotify` và cắt giới hạn `MaxTitleLength = 200`, `MaxMessageLength = 2.000`.

### Lớp 3 — Lọc Định danh & PII Hai Đầu (*Zero GUID / Zero Email / Zero Secret*)
- **Không gửi ra ngoài ngay từ đầu (*Structural Non-Leakage*):** `JevDecisionService` và `TaskTriageService` ánh xạ ứng viên thành nhãn ẩn danh `cand-1`, `cand-2`...; `ObserverService.BuildRiskContext` chỉ truyền `WorkspaceName`, không truyền `WorkspaceId` hay `TaskId`.
- **Lọc đầu ra Chat hai tầng:**
  - *Backend:* `AiChatAnswerSanitizer.RedactIdentifiers()` thay mọi mẫu UUID `8-4-4-4-12` xuất hiện trong văn bản giải thích thành `[mã nội bộ]` (giữ nguyên khối JSON đề xuất để Applier vận hành).
  - *Frontend:* `frontend/src/features/ai/utils/redactIdentifiers.ts` quét dự phòng lần hai trước khi hiển thị.
- **Lọc đầu ra MCP:** `McpPayloadSanitizer` dùng regex biên dịch tĩnh xóa sạch địa chỉ email (`***@***`), token MCP (`tnx_mcp_***`) và chuỗi `Bearer ***` trên mọi trường văn bản trước khi rời khỏi `POST /mcp`.

### Lớp 4 — Bất biến Kiến trúc DI: **`Zero Direct Write`** qua `AiActionService`
Đây là bằng chứng kiến trúc mạnh nhất trước Hội đồng BGK: **sự an toàn không phụ thuộc vào lời nhắc (prompt), mà được cưỡng chế bởi đồ thị Dependency Injection (DI) của `.NET 10`**:

1. **Không một AI Provider nào nắm quyền ghi CSDL:** Kiểm tra trực tiếp constructor của [`DeepSeekAiProvider`](../../../src/Modules/Ai/TeamNexus.Modules.Ai/Services/DeepSeekAiProvider.cs), [`JevDecisionHttpProvider`](../../../src/Modules/Ai/TeamNexus.Modules.Ai/Services/Jev/JevDecisionHttpProvider.cs), [`LocalStudentDecisionProvider`](../../../src/Modules/Ai/TeamNexus.Modules.Ai/Services/Jev/Local/LocalStudentDecisionProvider.cs) và [`CascadingJevDecisionProvider`](../../../src/Modules/Ai/TeamNexus.Modules.Ai/Services/Jev/Local/CascadingJevDecisionProvider.cs): chúng **chỉ nhận `IHttpClientFactory` / `ILocalStudentInferenceEngine`, `IOptions<...>` và `ILogger`** — hoàn toàn **không có tham chiếu tới `TeamNexusDbContext` hay `ITaskService`**.
2. **Mọi công cụ ghi đều đi qua cổng duy nhất `AiActionService`:**
   - Từ Smart Setup, Board Template, Unified Agent Chat (`propose_*`), ReAct Agent Executor (`PostComment`/`PostAttachment`), AI Observer (`RecoveryPlan`) cho tới **5 MCP Propose Tools** (`propose_create_subtasks`, `propose_update_task`, `propose_move_task`, `propose_task_comment`, `propose_knowledge_document`): tất cả **chỉ ghi duy nhất 1 dòng `Pending` vào bảng `ai_action_logs`**, không đụng tới bất kỳ bảng nghiệp vụ (`tasks`, `boards`, `comments`, `workspace_knowledge_documents`) nào.
   - **Phê duyệt chống tranh chấp (`ApproveAsync` — CAS):** Sử dụng `WHERE id = @id AND status = 'Pending'` trong `ExecuteUpdateAsync` bên trong giao dịch duy nhất của `AiActionService` — hai quản lý bấm duyệt cùng lúc chắc chắn 1 người nhận `409 Conflict`, không bao giờ áp dụng trùng.
   - **Hoàn tác nguyên trạng (`UndoAsync` — 100% Reversible):** Mọi `IAiActionApplier` (kể cả tự động hóa GitHub Webhook) đều lưu `before_snapshot` / `applied_snapshot` giúp Quản lý khôi phục trạng thái trước khi AI tác động chỉ bằng 1 cú nhấp chuột (và MCP token tuyệt đối không có tool `approve` hay `undo`).
