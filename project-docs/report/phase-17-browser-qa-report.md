# Báo cáo QA trình duyệt Pha 17

**Ngày kiểm thử:** 15/12/2026 (giờ Việt Nam)

**Phạm vi:** Auth, RBAC & Cold-start · Kanban Core & Real-time · Accountability & Observer

**Phiên bản local:** `66161c8` (`develop`). **Production:** `app.teamnexus.cloud` và `api.teamnexus.cloud`. Phiên bản triển khai: `92e5020f6dc7669bb7ae80bc36348c280deb6b59`

Local dùng Chrome thường và ẩn danh để tách phiên, Vite và Kestrel loopback trên PostgreSQL 18 pgvector. Fixture dùng cookie thật của ứng dụng, provider AI giả tất định và workspace Observer riêng cho từng bộ dữ liệu. Lượt bổ sung production dùng phiên Chrome đã đăng nhập do người dùng chỉ định. Thao tác ghi diễn ra trong workspace riêng `QA Pha 17 - Cold-start` với một thẻ mẫu. Bằng chứng gồm trạng thái UI và log Network đã bỏ giá trị cookie.

## Kết quả trên trình duyệt

| Mã ca | Môi trường và vai trò | Kết quả | Quan sát và bằng chứng |
| --- | --- | --- | --- |
| AUTH-01 | Production · Chrome ẩn danh và trình duyệt tích hợp · khách | **Fail** | Hai nút đưa tới đúng trang đăng nhập Google và GitHub trong Chrome ẩn danh. Callback không có phiên OAuth tạm chuyển về trang chủ và mất thông báo lỗi (BUG-17-QA-01). Khi chuẩn bị bàn giao, Google SSO trong trình duyệt tích hợp tự chọn tài khoản sẵn có ngoài bộ QA. Đã đăng xuất phiên TeamNexus đó trước khi thao tác dữ liệu. Còn thiếu bằng chứng đăng nhập mới và hủy đồng ý độc lập tại từng nhà cung cấp. |
| AUTH-02a | Local · Chrome ẩn danh · khách và Member | **Pass** | Khách mở URL bảng QA trực tiếp được đưa về `/login` với hai nút Google/GitHub. Sau khi fixture cấp phiên qua cookie, giao diện hiển thị đúng “QA Member” và workspace QA. Đăng xuất trở lại `/login`. Mở lại URL bảng vẫn yêu cầu đăng nhập. |
| AUTH-02b | Local · Chrome ẩn danh · Member | Not run | Còn thiếu bằng chứng browser cho refresh khi access token hết hạn và thao tác ghi có header CSRF. Hồi quy backend đã kiểm tra access token hết hạn, xoay refresh token, đăng xuất thu hồi refresh token và các trường hợp thiếu/sai CSRF. |
| RBAC-01 | Local · Chrome · Admin, Manager, Member và outsider | **Fail** | Admin thấy bộ chọn vai trò. Manager tạo cột thành công (2 → 3), đồng thời không thấy bộ chọn vai trò. Member đọc danh sách thành viên, không có nút mời hay quản lý vai trò, nhưng vẫn mở được form “Thêm cột”. Gửi form bị từ chối và bảng giữ 2 cột. Outsider không thấy workspace trong danh sách và mở đường dẫn riêng cũng không nhận dữ liệu. Giao diện lộ thao tác không có quyền và báo lỗi bằng tiếng Anh (UX-17-QA-01, UX-17-QA-02). Mã HTTP và quyền quản trị nền tảng được kiểm chứng bằng hồi quy backend. |
| AUTH-03 | Production · Chrome · phiên sẵn có | **Pass** | Sau cửa sổ rỗi, `GET /api/auth/me` trả `401`, lấy antiforgery trả `200`, `POST /api/auth/refresh` trả `204`, lần đọc `me` tiếp theo trả `200`. Cả `access_token` và `refresh_token` mang `HttpOnly`, `Secure`, `SameSite=None`. Chrome vẫn mở được bảng khi tải lại. |
| COLD-01 | Production · Chrome · bảng QA | **Pass sau cửa sổ rỗi** | Dừng truy cập từ các tab QA từ 13:36:08, mở thẳng bảng lúc 13:56:52, sau khoảng 20 phút 44 giây rỗi. Lần đầu quan sát đồng thời thẻ TN-1 và “Đã kết nối” ở mốc **71,6 giây**, trong ngưỡng 90 giây. Phiên tự làm mới, không cần F5 hoặc đăng nhập lại. Thẻ đổi cột và đồng bộ sang tab thứ hai, sau đó được đưa về cột ban đầu. Chưa xác minh trực tiếp sự kiện spin-down ở Render và chưa xác nhận kéo-thả bằng chuột. |
| KAN-01 | Local · Chrome · Manager và Member | **Fail** | Chrome báo “Đã kết nối”. Kéo tiêu đề Todo sang Done làm chọn văn bản, thứ tự vẫn giữ nguyên (BUG-17-QA-03). Member tạo, sửa tên và xóa thẻ TN-1. Đổi cột bằng menu chi tiết sang Done hiển thị dấu hoàn tất, chuyển về Todo bỏ dấu và giữ dữ liệu sau tải lại. Kéo-thả thẻ, hủy kéo, khôi phục khi ghi thất bại và các nhánh CRUD chưa liệt kê ở đây còn cần bằng chứng trên Chrome. |
| KAN-02 | Local · Chrome thường và ẩn danh · Manager và Member | **Fail** | Tạo và chuyển thẻ TN-1 từ Member được phản ánh ở Manager. Bảng B giữ nguyên khi thẻ ở A thay đổi. Ngắt riêng đường truyền Member trong khoảng 16 giây, từ 13:14:28 đến 13:14:44. Sau khi nối lại, tab giữ bộ lọc, tự lấy thẻ TN-2 được tạo khi offline và nhận tiếp thay đổi tiêu đề, không cần F5. Tuy vậy, khi Manager thêm bình luận, bộ đếm trên thẻ của Member tăng 0 → 1 nhưng chi tiết đang mở vẫn báo 0 (BUG-17-QA-04). |
| KAN-03 | Local · Chrome · Member | **Fail** | Calendar hiển thị bốn thẻ ở đúng ngày Việt Nam 17/12 (ba thẻ và “+1 thẻ khác”), đồng thời mở được chi tiết thẻ. Bấm số “17” chuyển đúng bộ lọc bảng và ngày, nhưng trang tìm kiếm không hiện bốn thẻ đang thấy trên Calendar (BUG-17-QA-02). |
| ACC-01a | Local · Chrome · Manager | **Pass** | Bảng bắt đầu với 2 cột và 0 thẻ. Smart Setup đề xuất 3 thẻ. Xác nhận đề xuất chuyển sang “Chờ duyệt”, bảng vẫn có 0 thẻ. Duyệt tạo đúng 3 thẻ. Hoàn tác báo thành công và bảng trở lại 0 thẻ. |
| ACC-01b | Local · Manager, Admin và Member | Not run | Còn kiểm tra trên Chrome nhánh từ chối kèm lý do, duyệt đồng thời từ hai hồ sơ, quyền Member và trạng thái sau tải lại. Hồi quy backend đã kiểm tra Reject, Approve lặp trả `409` và Undo. |
| OBS-01a | Local · Chrome · Manager | **Pass** | Dashboard hiện 78 điểm (“Cần chú ý”). Lúc 12:31:39 ngày 15/12, quét thủ công bảng chỉ có TN-41 báo hoàn tất, phát hiện `AtRiskDeadline` mức `CRITICAL`. |
| OBS-01b | Local · Chrome · Manager và Member | **Pass** | Sau bình luận mới, lượt quét 13:08:42 có 0 tín hiệu và 0 cảnh báo. Dashboard vẫn ở dải “Cần chú ý”. Sau khi sửa tiêu đề thẻ, Dashboard hiển thị 98/Tốt. Workspace trống đạt 100/Tốt. Member thấy điểm 98, không có cảnh báo quản lý và menu bảng không có mục AI Observer. Ghi nhận thêm cách Dashboard hiển thị cảnh báo từ workspace khác (UX-17-QA-04). |
| OBS-02 | Local · Chrome · Manager | **Fail** | Cờ tắt ở cổng 5178, lượt quét 12:37:01 hoàn tất và lịch sử AI trống. Cờ bật ở cổng 5177, lượt 13:05:04 tạo một đề xuất chờ duyệt. Quét lại lúc 13:05:37 với cùng thẻ tạo đề xuất thứ hai (BUG-17-QA-05). Duyệt một đề xuất gỡ người được giao. Từ chối bản còn lại lưu lý do. Hoàn tác bản đã duyệt đưa QA Member trở lại thẻ TN-41. |

**Tiêu chí OBS-01 đã hiệu chỉnh.** Với một thẻ đang mở, chưa gán, tạo cách 5 ngày và còn 4 giờ tới hạn, điểm khởi đầu kỳ vọng là 78. Observer tính hoạt động từ cả bình luận mới; Dashboard tính rủi ro theo mốc cập nhật thẻ. Sau khi chỉ thêm bình luận, đợt quét mới cần bỏ cảnh báo cho thẻ này và Dashboard có thể vẫn ở 78. Sửa tiêu đề hoặc mô tả thẻ để kiểm chứng mốc 98. Workspace trống hoặc toàn bộ thẻ hoàn thành vẫn kỳ vọng 100. [ObserverService](../../src/Modules/Ai/TeamNexus.Modules.Ai/Services/ObserverService.cs) · [DashboardService](../../src/Modules/Board/TeamNexus.Modules.Board/Services/DashboardService.cs)

### Bằng chứng production sau cửa sổ rỗi

- DevTools ghi nhận request `me` đầu tiên mất **53,16 giây**. Request refresh chính mất **3,07 giây** và lần đọc lại `me` mất **386 ms**. UI hiển thị “Đang kiểm tra đăng nhập...” trong lúc chờ và giữ đường dẫn bảng. Mốc **71,6 giây** là lần lấy mẫu đầu tiên thấy đủ thẻ và SignalR, nên hai mốc này có cùng giới hạn quan sát. Phiên QA không truy cập API trong cửa sổ rỗi. Chưa có nhật ký Render hoặc bằng chứng loại trừ lưu lượng khác trong khoảng đó.
- Hai tab cùng hiện “Đã kết nối”. Từ `QA Cần làm`, chuyển TN-1 sang `QA Kiểm tra` bằng menu trạng thái. Tab quan sát đã hiện đúng cột ở lần kiểm tra sau **6,5 giây**, không tải lại. Chuyển thẻ về vị trí ban đầu và tải lại tab xác nhận dữ liệu được lưu. Thao tác kéo bằng công cụ trình duyệt có hiện bản xem trước nhưng chưa xác nhận được lần thả thành công. Dashboard gốc đã được mở lại và tab fixture QA được giữ riêng. [Ngưỡng nghiệm thu Pha 8](../tasks/old-tasks/phase-8-completion-test-deploy.md#65-tiêu-chí-nghiệm-thu-cold-start-đo-được-ghi-vào-báo-cáo)

## Lỗi và điểm UX đã xác nhận

| Mã | Ưu tiên | Vấn đề | Bằng chứng và hướng sửa |
| --- | --- | --- | --- |
| BUG-17-QA-01 | P2 | Người dùng trở về trang chủ mà không thấy thông báo khi bước hoàn tất OAuth thiếu phiên tạm. | Trong Chrome ẩn danh, mở bước hoàn tất OAuth của TeamNexus khi chưa có phiên tạm. Địa chỉ sau chuyển hướng là `/?auth=error` và cây trợ năng hiển thị trang giới thiệu, không có cảnh báo. Trang đối chứng `/login?auth=error` hiện cảnh báo “Đăng nhập không thành công hoặc bị hủy. Vui lòng thử lại.” Đưa đường lỗi về trang có xử lý trạng thái lỗi và bảo đảm người dùng có thể thử lại. Phạm vi đã xác nhận là nhánh thiếu phiên tạm. [AuthEndpoints](../../src/Modules/Auth/TeamNexus.Modules.Auth/Endpoints/AuthEndpoints.cs) · [LoginPage](../../frontend/src/features/auth/pages/LoginPage.tsx) |
| BUG-17-QA-02 | P2 | Mở ngày từ Calendar không trả về các thẻ của ngày đang xem. | Bảng QA có bốn thẻ với giờ hạn sang ngày hôm sau tại Việt Nam. Calendar gom đúng vào 17/12. Bấm “17” mở tìm kiếm với `dueFrom=2026-12-17&dueTo=2026-12-17`, nhưng màn hình báo “Nhập từ khoá hoặc điều chỉnh bộ lọc để bắt đầu tìm kiếm thẻ”. Hỗ trợ tìm kiếm theo bộ lọc ngày và dùng cả khoảng ngày theo múi giờ người dùng. [calendarNavigation](../../frontend/src/features/board/utils/calendarNavigation.ts) · [TaskSearchPage](../../frontend/src/features/search/pages/TaskSearchPage.tsx) |
| BUG-17-QA-03 | P2 | Manager không đổi được thứ tự cột bằng kéo-thả. | Trên bảng QA đang kết nối, kéo tiêu đề Todo qua Done. Chrome chọn văn bản tiêu đề và thứ tự vẫn giữ nguyên. Ca API `Column_Reorder_PersistsTheNewOrder` đã đạt. Nối thao tác đổi thứ tự trên UI với API hiện có và kiểm chứng bằng hai phiên. [BoardView](../../frontend/src/features/board/components/BoardView.tsx) |
| BUG-17-QA-04 | P2 | Chi tiết thẻ đang mở giữ danh sách bình luận cũ dù thẻ đã nhận cập nhật thời gian thực. | Hai hồ sơ Chrome mở TN-45 ở cùng bảng. Manager gửi bình luận và thấy thông báo “Đã gửi bình luận”. Phiên Member nhận bộ đếm 1 trên thẻ mà không tải lại trang, còn chi tiết vẫn hiện “Bình luận (0)” và “Chưa có bình luận nào...”. Đóng rồi mở lại chi tiết hiện bộ đếm 1 và đúng nội dung của Manager. Đồng bộ danh sách chi tiết theo sự kiện của thẻ, đồng thời bổ sung ca sửa và xóa giữa hai phiên. [TaskDetailModal](../../frontend/src/features/board/components/TaskDetailModal.tsx) · [useBoardHub](../../frontend/src/features/board/hooks/useBoardHub.ts) |
| BUG-17-QA-05 | P2 | Observer tạo nhiều RecoveryPlan chờ duyệt cho cùng một rủi ro chưa thay đổi. | Trong workspace có duy nhất một thẻ quá hạn 30 ngày, bật RecoveryPlan và quét hai lần liên tiếp mà không thay đổi thẻ. Lịch sử cấp workspace tăng từ “Chờ duyệt 1” lên “Chờ duyệt 2” trong 33 giây. Hai mục cùng loại “Kế hoạch phục hồi (AI Observer)” đều cho phép duyệt. Nên nhận diện đề xuất đang mở cho cùng thẻ và loại hành động trước khi tạo thêm. [ObserverService](../../src/Modules/Ai/TeamNexus.Modules.Ai/Services/ObserverService.cs) |
| UX-17-QA-01 | P3 | Member được mời thực hiện thao tác quản lý cột mà máy chủ chặn. | Đăng nhập Member, mở QA Auth Board, bấm “Thêm cột” và gửi form. Máy chủ từ chối, bảng vẫn có 2 cột. Giao diện cũng hiện nút tạo bảng với Member. Đồng bộ trạng thái các nút với vai trò hiện tại và bổ sung kiểm tra UI. [BoardView](../../frontend/src/features/board/components/BoardView.tsx) |
| UX-17-QA-02 | P3 | Màn hình tiếng Việt hiển thị lỗi phân quyền bằng tiếng Anh. | Member nhận “Requires Manager or Admin role in this workspace.” khi gửi form thêm cột. Outsider mở liên kết riêng thấy “Workspace not found or you are not a member.” và không thấy nội dung bảng. Dùng thông báo tiếng Việt theo ngữ cảnh và giữ thông báo chung cho trường hợp không thể truy cập workspace. |
| UX-17-QA-03 | P3 | Hộp xác nhận hoàn tác mô tả sai tác động của kế hoạch gán lại thẻ. | Khi hoàn tác RecoveryPlan đã gỡ người được giao, giao diện báo các thẻ tạo ra sẽ bị xóa mềm. Thực tế TN-41 vẫn tồn tại và được gán lại cho QA Member. Nên hiển thị nội dung xác nhận theo loại hành động. |
| UX-17-QA-04 | P3 | Widget Observer trên Dashboard workspace hiển thị cảnh báo từ workspace khác của cùng người dùng. | QA Manager quét ở hai workspace có thẻ. Mở Dashboard của workspace QA trống ở điểm 100, widget vẫn liệt kê cả `OverdueTask` và `AtRiskDeadline` từ hai workspace kia. Lọc theo workspace hoặc ghi rõ đây là cảnh báo cấp tài khoản. [ObserverAlertsPanel](../../frontend/src/features/dashboard/components/ObserverAlertsPanel.tsx) |

## Điểm cần kiểm tra hoặc cải thiện

| Ưu tiên sơ bộ | Vấn đề cần đối chiếu | Ca liên quan |
| --- | --- | --- |
| P1 nếu tái hiện | Kiểm tra riêng trường hợp API trả lỗi mạng hoặc `5xx` khi đang mở bảng. Lượt chờ phản hồi sau 20 phút rỗi đã giữ phiên và tự khôi phục. | COLD-01 |
| P2 | Xác minh riêng hành vi khi sửa bình luận giữa hai phiên. Mã hiện chỉ phát sự kiện thêm và xóa bình luận. | KAN-02 |
| P3 | Kiểm tra các mục AI hiện với Member trong khi thao tác tương ứng yêu cầu Manager. Kiểm tra hướng dẫn xóa cột khi cột từng có thẻ xóa mềm. | RBAC-01, KAN-01, ACC-01 |
| P3 | Rà soát cuộn và khả năng nhìn thấy nút “Xác nhận đề xuất” sau khi Smart Setup trả nhiều thẻ. Trong cửa sổ kiểm thử 1815 × 1022, điểm kích hoạt nằm ngoài vùng hiển thị ở mức zoom mặc định. Thu nhỏ trang hai nấc để tiếp tục ca, rồi khôi phục mức zoom. | ACC-01a |

## Hồi quy tự động và cổng kỹ thuật

| Kiểm tra | Kết quả quan sát |
| --- | --- |
| Build backend Release với gói đã phục hồi | Thành công, 0 lỗi và 9 cảnh báo NuGet `NU1900/NU1902/NU1903`. Lượt build có restore ban đầu không đọc được cấu hình NuGet của người dùng. Gate 0 cảnh báo chưa đạt. |
| EF Core model drift | `has-pending-model-changes` thoát mã 0 và xác nhận không có thay đổi model kể từ migration cuối. EF CLI 10.0.8 cảnh báo lệch bản runtime 10.0.10. |
| Backend theo phạm vi trên PostgreSQL 18 pgvector | **248 đạt, 0 lỗi, 0 bỏ qua** trong 3 phút 24 giây. Gồm Auth/CSRF, WorkspaceMember, Kanban, Accountability, Dashboard, Observer degrade, RecoveryPlan và các ca Pure liên quan. Lượt đầu có 134 ca bỏ qua do fixture chưa mở được DB trong môi trường kiểm thử. Lượt chạy lại sau khi tắt EventLog riêng cho tiến trình QA đã thực thi đủ. |
| Toàn bộ backend Pure | **831 đạt, 0 lỗi, 0 bỏ qua** khi tắt EventLog cho tiến trình QA. Lượt đầu có một ca kiểm tra lỗi cấu hình Embeddings bị lỗi ghi EventLog che thông báo mong đợi. Hồi quy theo phạm vi ở dòng trên có chứa một phần các ca Pure. |
| Lint, TypeScript và build frontend | Lint và `tsc -b` đều thoát mã 0. Build Vite thành công trong 6,30 giây, có cảnh báo chunk lớn và import động của Unified Agent Chat. |
| Frontend riêng cho Kanban | 52 đạt, 0 lỗi, 4 tệp. |
| Frontend riêng cho Accountability/Observer | 59 đạt, 0 lỗi, 10 tệp. |
| Frontend phạm vi Auth/RBAC và thành phần dùng chung | 51 đạt, 1 lỗi trên 52 ca. Ca trường người nhận của `QuickEmailModal` chạy riêng đạt 1/1. |
| Toàn bộ frontend | Lượt đầu **868 đạt, 3 lỗi** trên 139 tệp trong 11 phút 01 giây. Hai ca `ProfilePage` vượt 30 giây và một ca `KnowledgeBasePage` không thấy thông báo bắt buộc nhập tiêu đề. Chạy riêng các tệp liên quan với một worker đạt **29/29**. Chạy lại toàn bộ với ba worker đạt **871/871**, 0 lỗi. Hai lượt cho thấy kết quả nhạy với cách chạy song song. |

## Kết luận phiên

- **Auth/RBAC & Cold-start:** Quyền local, đăng xuất, refresh và cookie production đã có bằng chứng browser. Sau cửa sổ rỗi, bảng phục hồi trong ngưỡng 90 giây và nhận cập nhật giữa hai tab. Còn mở lượt đăng nhập mới và hủy đồng ý ở từng nhà cung cấp, xác minh sự kiện spin-down của Render và kéo-thả bằng chuột.
- **Kanban:** Đã có bằng chứng luồng thẻ thời gian thực và tự phục hồi sau mất kết nối cục bộ. Ba lỗi mở ảnh hưởng đến lọc theo ngày, đổi thứ tự cột và bình luận trực tiếp.
- **Accountability & Observer:** Đã chạy các nhánh duyệt, từ chối và hoàn tác trên đề xuất QA. Điểm và tín hiệu Observer khớp với hành vi hiện hành. RecoveryPlan trùng còn mở. Duyệt đồng thời từ hai hồ sơ cần một lượt browser riêng.

Phiên ghi nhận **5 lỗi chức năng và 4 điểm UX đã xác nhận trên Chrome**. Nghiệm thu Pha 17 tiếp tục mở. PostgreSQL và các tiến trình kiểm thử được tạo riêng cho phiên QA.

## Phiên 17.8 — Tái kiểm thử trình duyệt ngày 15/12/2026

Kiểm thử `704106d` bằng Chrome 159 headless, múi giờ `Asia/Ho_Chi_Minh`, Vite, Kestrel Release, PostgreSQL 18 pgvector riêng và các provider AI giả tất định. Hồ sơ Chrome độc lập theo vai trò. Phiên production dùng hồ sơ khách mới để kiểm tra chuyển hướng OAuth công khai.

| Ca | Kết quả và bằng chứng |
| --- | --- |
| AUTH-01 · BUG-17-QA-01 | Local, bước OAuth thiếu phiên tạm, URL lỗi cũ và callback Google/GitHub giả lập đều về `/login?auth=error` và hiện cảnh báo. Production ở `92e5020` về `/?auth=error` và mất cảnh báo sau khi trang giới thiệu tải xong. Đăng nhập mới và hủy đồng ý trên hai nhà cung cấp còn mở. |
| AUTH-02a/b · RBAC-01 · UX-17-QA-01/02 | Khách được đưa về trang đăng nhập. Phiên hết access token phục hồi theo chuỗi `me 401 → antiforgery 200 → refresh 204 → me 200`. Gửi bình luận `201` có CSRF, đăng xuất `204`, mở lại bảng cần đăng nhập. Chức năng tạo/quản lý bảng, cột và menu quản trị AI được ẩn với Member. Outsider nhận `404` và thông báo tiếng Việt. |
| KAN-01 · BUG-17-QA-03 | Kéo cột bằng chuột trả `204`, thứ tự mới đồng bộ sang phiên thứ hai và tồn tại sau tải lại. Kéo thẻ trả `200`, hủy kéo không ghi, chèn `503` đưa thẻ trở về vị trí cũ. Đã tạo, đổi tên và xóa bảng, thêm/sửa cột và thêm/sửa/xóa thẻ. Cột còn tham chiếu tới thẻ xóa mềm hiện hướng dẫn và được giữ khi API trả `409`. |
| KAN-02 · BUG-17-QA-04 | Hai phiên cùng mở chi tiết nhận thêm/sửa/xóa bình luận trực tiếp với `201/200/204`. Khi ngắt mạng một phiên, thẻ đến sau khi nối lại ở mốc khoảng 15,4 giây tính từ lúc ngắt. Bảng khác không nhận thay đổi. |
| KAN-03 · BUG-17-QA-02 | Calendar → Search trả bốn thẻ ngày 17/12 theo giờ Việt Nam. Khoảng API từ `2026-12-16T17:00:00.000Z` đến `2026-12-17T16:59:59.999Z` loại thẻ có hạn đúng lúc 00:00 ngày 18/12. |
| ACC-01a/b | Ở 1366 × 768 và zoom 100%, danh sách ba thẻ cuộn được và nút xác nhận nằm trong vùng hiển thị. Lý do từ chối còn sau khi tải lại. Hai phiên duyệt cùng đề xuất nhận đúng một `200` và một `409`. Member không có menu phê duyệt trên bảng. |
| OBS-02 · BUG-17-QA-05 · UX-17-QA-03/04 | Hai lượt quét khi bật cờ chỉ tạo một RecoveryPlan chờ duyệt. Khi tắt cờ và quét lại, không có mục chờ duyệt mới. Dashboard của workspace trống không hiện cảnh báo của workspace nguồn. Hoàn tác trả `200` và khôi phục người phụ trách cũ. Hộp xác nhận chỉ có mô tả đúng loại kế hoạch khi đã mở Chi tiết. |
| COLD-01 | Bảng đã mở giữ phiên khi refresh gặp `503` hoặc lỗi mạng, rồi phục hồi ở lần kiểm tra phiên tiếp theo. Khi lỗi nằm ở yêu cầu đọc bảng, nút **Thử lại** tải lại dữ liệu và giữ phiên. |
| BUG-17-QA-06 · P1 sơ bộ | Lần mở thẳng bảng với access token hết hạn, refresh `503` đưa trình duyệt về `/login`. Sau khi API phục hồi, trình duyệt vẫn ở trang đăng nhập. Mở lại URL bằng tay giúp refresh trả `204` với cookie cũ. |

Lượt này chưa xác minh lại phiên OAuth thực tế, cookie production hoặc sự kiện Render spin-down. Mốc 71,6 giây của Phiên 17.6 là số đo từ cửa sổ QA rỗi. Build Release dùng gói có sẵn có 0 lỗi và 9 cảnh báo NuGet. Ảnh Chrome cục bộ lưu trong `TestResults/phase17-*.png`.

## Phiên 17.9 — Xác minh bản sửa ngày 15/12/2026

**Bản mã kiểm thử local** `96fd4c9`, gồm bản sửa OAuth `704106d`. Chrome 159 chạy với hồ sơ QA riêng trên PostgreSQL 18 pgvector. Các lỗi tạm thời được mô phỏng tại Network của Chrome. Thời gian dưới đây tính từ lần mở URL trong trình duyệt.

| Ca | Kết quả trên Chrome local |
| --- | --- |
| BUG-17-QA-06 · Refresh `503` | Thẻ và “Đã kết nối” xuất hiện tại URL ban đầu sau **6,3 giây**. Network ghi lần refresh đầu `503`, lần sau `204`, tiếp theo `me 200`. |
| BUG-17-QA-06 · Refresh mất kết nối | Khi lần refresh đầu gặp `ERR_CONNECTION_RESET`, bảng tự phục hồi sau **5,7 giây**. |
| BUG-17-QA-06 · Lỗi kéo dài | Nút **Thử lại** xuất hiện ở lần quan sát **77,4 giây** sau mở URL, gồm thời gian khởi tạo trang trước khi cửa sổ retry 75 giây bắt đầu. Chrome ghi 9 lượt refresh `503`. Bỏ lỗi và bấm nút giúp refresh trả `204`, rồi bảng mở tại URL ban đầu. |
| AUTH-02b · Phiên hết hạn và CSRF | Refresh `401` chuyển về `/login`. Lỗi cấp CSRF `503` giữ trạng thái chờ. Khi API cấp CSRF hoạt động trở lại và lần refresh đầu trả lỗi CSRF `403`, client lấy token mới rồi gửi đúng một lần nữa và nhận `204`. |
| COLD-01 · Bảng đã mở | Refresh `503` giữ thẻ trên bảng và trạng thái đăng nhập. Sau khi bỏ lỗi giả lập, lần kiểm tra phiên tiếp theo nhận refresh `204`. |
| UX-17-QA-03 · Hoàn tác | Với mục thu gọn, chèn `503` vào yêu cầu tải chi tiết hiển thị báo lỗi và khóa nút xác nhận. Bấm **Thử lại** tải chi tiết `200` và hiện đúng thông báo khôi phục người phụ trách, giữ lại thẻ. Mục đã mở Chi tiết cũng hiện thông báo này. Xác nhận hoàn tác trả `200`. |

**K11.** Giữ URL được bảo vệ trong lúc thiếu kết quả xác thực. Các lần kiểm tra phiên đồng thời chia sẻ một yêu cầu đang chạy. **K12.** Tải chi tiết cho xác nhận hoàn tác RecoveryPlan qua API hiện có và dùng lại chi tiết đã tải. Bản ghi cũ thiếu loại kế hoạch tiếp tục dùng mô tả chung.

**Bằng chứng cục bộ.** `TestResults/phase17-fix-network.png` là ảnh dựng từ trích xuất Network đã che cookie, token và ID hành động. `phase17-fix-cold-persistent-retry.png`, `phase17-fix-undo-detail-error.png` và `phase17-fix-undo-collapsed.png` ghi trạng thái màn hình của các ca tương ứng.

**Cổng kỹ thuật local.** Lint, TypeScript, build frontend và EF model drift đã đạt. Vitest đạt **890/890** trên 141 tệp với ba worker. Hồi quy Auth, Landing và Undo trên mã đưa lên PR đạt **30/30**. Build backend có 0 lỗi và 3 cảnh báo NuGet `NU1900/NU1902/NU1903`. Bộ backend đầy đủ trên PostgreSQL 18 pgvector có **1.595 đạt, 1 lỗi, 0 bỏ qua**. Ca `AgentRun_CancelStopsTheRunAndRecordsCancelled` nhận `409` thay vì `200` ở lượt đầy đủ, sau đó chạy riêng đạt **1/1**.

**Production chờ nghiệm thu.** Bản sửa nằm trong PR nháp [#75](https://github.com/Thinh-TT/TeamNexus/pull/75). GitHub ghi nhận bản triển khai Production gần nhất ở `92e5020` và PR phát hành [#74](https://github.com/Thinh-TT/TeamNexus/pull/74) đang mở. API trên Render và web trên Vercel cần được đối chiếu lại sau phát hành. Hai lần đăng nhập mới, hai lần hủy đồng ý tại Google/GitHub và phép đo Render spin-down tối đa 90 giây vẫn mở.

## Phiên 17.10 — Nghiệm thu production sau phát hành ngày 15/12/2026

PR [#75](https://github.com/Thinh-TT/TeamNexus/pull/75) đã merge vào `develop`. PR [#76](https://github.com/Thinh-TT/TeamNexus/pull/76) đã đưa bản sửa lên `main` tại `bf2cfaf63b206c4ee9295bcd698b389b78707184`. CI frontend và backend của PR phát hành đều đạt. Vercel Production hiển thị `Ready` cho `app.teamnexus.cloud` với cùng SHA. Render báo deploy API `Live` cho `bf2cfaf` lúc 16:21 giờ Việt Nam. [Vercel Production](https://vercel.com/thinh-tt/team-nexus/GdmoFsQ7Ps1wpNjc2QN5HNYKPPJ7) · [Render Deploy](https://dashboard.render.com/web/srv-dak39pu1egvs739d54cg/deploys/dep-dcggbhuq1p3s73d08qf0)

| Ca | Kết quả trên production |
| --- | --- |
| BUG-17-QA-01 · Không có phiên OAuth tạm | **Đạt.** Chrome trống mở `/api/auth/external-login`. Lượt sau khi Render báo Live đến `/login?auth=error` và hiện cảnh báo tiếng Việt sau **1,5 giây**. |
| AUTH-01 · Từ chối ở callback Google và GitHub | **Đạt với callback giả lập sau khi deploy Live.** API tạo OAuth challenge đến đúng host của từng nhà cung cấp. Khi Chrome gọi callback với `access_denied` và phiên challenge hợp lệ, cả hai nhánh đến `/login?auth=error` và hiện cảnh báo. Lượt Google lúc 16:20:59 trả `500` và Render ghi lỗi xác thực từ chối truy cập ngay trước mốc Live 16:21. Lượt kiểm tra lại khoảng 16:24 đã đạt trên cả hai nhà cung cấp. |
| AUTH-01 · Đăng nhập mới và hủy đồng ý tại nhà cung cấp | **Chờ xác minh.** Người dùng xác nhận chưa có phiên QA. Phiên này dùng hồ sơ Chrome trống và kiểm tra callback của TeamNexus. |
| COLD-01 · BUG-17-QA-06 · Mở bảng sau spin-down | **Chờ xác minh.** Đã xem được Render Events và Logs. Chưa có lượt mở bảng sau spin-down với phiên QA nên chưa đo tiêu chí **≤90 giây** trên bản phát hành này. Kết quả mô phỏng Chrome local vẫn ở Phiên 17.9. |

**K13.** Đối chiếu SHA trực tiếp trên Vercel Production và Render Deploys, sau đó kiểm tra lại các callback công khai khi Render đã báo Live. Ba ảnh cục bộ trong `TestResults/` gồm `phase17-prod-179-oauth-missing-session.png`, `phase17-prod-179-oauth-google-simulated-denial.png` và `phase17-prod-179-oauth-github-simulated-denial.png`. Bằng chứng lưu trong báo cáo không chứa giá trị trạng thái OAuth hoặc cookie.

### Bổ sung nghiệm thu OAuth trực tiếp

| Ca | Kết quả quan sát |
| --- | --- |
| AUTH-01 · Đăng nhập Google | **Đạt đăng nhập thực tế.** Người dùng bắt đầu từ trang đăng nhập TeamNexus. Google tự đăng nhập và đưa trình duyệt về `/`. Đã xác minh trang chủ hiển thị danh sách không gian làm việc, gồm `QA Pha 17 - Cold-start`. |
| AUTH-01 · Hủy đồng ý Google | **Đạt trên production.** Người dùng chọn một tài khoản Google QA khác chưa từng cấp quyền TeamNexus và hủy ở phía Google. Sau bàn giao, Chrome hiển thị `/login?auth=error` và cảnh báo “Đăng nhập không thành công hoặc bị hủy”. |
| AUTH-01 · GitHub trực tiếp | **Hoãn theo quyết định của người dùng.** Chỉ có một tài khoản GitHub. Giữ bằng chứng callback từ chối giả lập đã đạt và kết quả Google trực tiếp. Chưa xác minh đăng nhập hoặc hủy cấp quyền trực tiếp tại GitHub. |

### Bổ sung phép đo cold-start trên bảng production

| Mốc ngày 15/12/2026 (giờ Việt Nam) | Quan sát |
| --- | --- |
| 17:02:08 | Bảng `QA Cold-start Render` hiện thẻ TN-1 và “Đã kết nối”. Điều hướng tab QA về trang trống để ngắt truy cập, giữ phiên đăng nhập. |
| 17:22:18 | Mở thẳng URL bảng sau **20 phút 10,4 giây** không truy cập từ tab QA. Trong lúc chờ, trình duyệt giữ URL bảng và hiển thị “Đang kiểm tra đăng nhập...”. |
| 17:23:03 | Render Application Logs ghi `Application started` trên instance `2njc4`, khoảng 45 giây sau khi mở bảng. Deploy mới nhất vẫn là `bf2cfaf`, Live từ 16:21. |
| 17:23:23 | Lần lấy mẫu đầu tiên thấy đồng thời thẻ TN-1 và “Đã kết nối” ở **65,1 giây**. Bảng mở vào đúng URL, không tải lại hoặc đăng nhập lại. |

**COLD-01 đạt ngưỡng 90 giây** trong lượt đo này. Log Render xác nhận tiến trình API khởi động trong cửa sổ đo, không có deploy mới. Chưa thấy sự kiện spin-down riêng trong Events. Render Request Logs bị vô hiệu hóa cho dịch vụ này và trình duyệt tích hợp không cung cấp HTTP status của lượt đo. Bằng chứng trên xác nhận người dùng giữ được phiên và vào bảng, còn chuỗi mã `me`/`refresh` của riêng lượt này chưa được quan sát trực tiếp.

**Kiểm tra sau cold-start.** Lịch sử AI ở bảng và cấp workspace QA đều trống, nên chưa mở được hộp xác nhận hoàn tác cho một RecoveryPlan đã duyệt trên production. Sau khi xem lịch sử, mở lại bảng xác nhận thẻ TN-1 vẫn hiện và SignalR đã kết nối. Ca hoàn tác và ca chủ động chèn lỗi refresh `503` có bằng chứng Chrome local ở Phiên 17.9.

## Phiên 17.11 — Báo cáo, Email & Tìm kiếm

**Ngày 16/12/2026.** Local dùng nhánh `develop` tại `4be26a7` cùng bản sửa trong phiên, PostgreSQL 18 `pgvector` với DB kiểm thử tách khỏi DB trình duyệt, và hai phiên MS Edge cho Admin workspace và Member. Các ca người ngoài dùng tài khoản QA riêng. Production dùng workspace **QA Pha 17 - Cold-start** với thao tác chỉ đọc. Vercel và Render cùng chạy `acf9277919dedf2d2f66450a59951f9f987a0864`. [Vercel](https://vercel.com/thinh-tt/team-nexus/Lafi11ADuFj7x4warTwJiX6UDFsS) · [Render](https://dashboard.render.com/web/srv-dak39pu1egvs739d54cg/deploys/dep-dch2h76k1f9s73bdbnd0)

| Ca | Môi trường, vai trò và bằng chứng |
| --- | --- |
| **DASH-01** | **Edge local · Admin/Member.** Workspace QA có 34 thẻ, 2 hoàn thành, 32 đang mở và 1 quá hạn. Ba nhóm riêng của Admin là 0/2/2, của Member là 1/2/3 theo thứ tự quá hạn, sắp đến hạn, mới giao. API trả 0 thẻ và điểm 100 cho workspace trống, `404` cho người ngoài. Hồi quy kiểm tra giới hạn hiển thị, tổng thực, hoạt động và cô lập cảnh báo theo workspace. |
| **SRCH-01** | **Edge local · Admin/Member.** `Ctrl+K` mở trang tìm kiếm. Truy vấn *Xếp hạng QA* hiện 25 thẻ ở lượt đầu và đủ 27 sau khi bấm tải thêm. Thẻ chỉ khớp mô tả `TN-46` đứng sau các thẻ khớp tiêu đề dù cập nhật mới hơn. API kết hợp bảng, người phụ trách, hai nhãn AND, ưu tiên cao, ngày hạn và trạng thái mở chỉ trả `TN-7`. Edge hiện đúng tên người phụ trách và hai nhãn. Hồi quy kiểm tra cursor cũ, chưa gán và mã chính xác. API trả `400` với cursor lỗi và `404` cho người ngoài. |
| **SRCH-02** | **Edge local · Member.** Lịch đặt hai thẻ thử ở hai ô 16 và 17/12 giờ Việt Nam. Bấm ngày 16 chuyển đúng bộ lọc bảng và ngày, trả thẻ hạn lúc 23:59:59 ngày 16 cùng thẻ QA hạn trong ngày, loại thẻ hạn lúc 00:00 ngày 17. |
| **MENT-01** | **Hai phiên Edge local · Admin → Member.** Chọn `@QA Thành viên` trên thẻ `TN-7` đã giao cho người đó. Trung tâm thông báo của Member hiện đúng một mục *Bình luận mới*. Sau bản sửa, nút *Mở thẻ liên quan* mở modal của đúng thẻ và hiển thị bình luận QA. API hồi quy kiểm tra người được nhắc khác người phụ trách, tự nhắc, chỉnh sửa, trùng ID, người ngoài và AI Agent. |
| **REP-01** | **Edge và API local · Admin.** Burndown và Velocity hiển thị, API trả 32 thẻ còn mở cuối kỳ, 1 hoàn thành có thời điểm, tốc độ 0,2 thẻ/tuần. Một thẻ hoàn thành kiểu cũ nằm trong tổng đã xong và nằm ngoài số hoàn thành trong kỳ. Hồi quy thuần/API bao phủ mốc 60/61 ngày lịch, tuần bắt đầu Thứ Hai, UTC+7, bộ lọc bảng và kỳ trống. |
| **EXP-01** | **Edge và API local · Admin/Manager/Member/người ngoài.** Edge nhận PDF và XLSX mang tên workspace QA. Trình xem Edge mở PDF 2 trang có tiếng Việt và số liệu 34/2/32/1. Workbook đọc được đủ 5 sheet, có tên bảng tiếng Việt và các giá trị 34/2/32/1 ở Tổng quan. Manager ở workspace thứ hai tải cả hai định dạng với `200`. API trả `400` với định dạng lạ, `403` cho Member, `404` cho người ngoài. |
| **DIG-01** | **Edge local · Member và API với trình gửi giả lập.** Tắt Digest trong Hồ sơ, tải lại vẫn tắt, sau đó khôi phục bật. Ca đồng hồ cố định xác nhận 07:59:59 chưa chạy và 08:00 UTC+7 đến hạn. Hồi quy kiểm tra gộp workspace, liên kết Dashboard và `/profile#notifications`, opt-out, không có việc mở, lỗi transport, lượt chạy trùng và lượt chạy sau khi khởi động lại. Sau bản sửa, hai host chồng lượt và một host khởi động lại tạo đúng một lần gọi trình gửi và một audit `Failed`. **Gửi email thật chưa xác minh.** |
| **PROD-01** | **Edge production · Admin workspace QA.** Dashboard hiển thị bảng `QA Cold-start Render`. Truy vấn `TN-1` trả đúng thẻ kiểm tra Render. Edge mở PDF 2 trang đúng phạm vi bảng QA, gồm 4 thẻ đang mở, và lưu XLSX 15.485 byte có đủ 5 sheet. Hai tệp dùng tên dự phòng `teamnexus-report.pdf` và `teamnexus-report.xlsx`. [Hợp đồng xuất tệp Phase 6](../tasks/old-tasks/phase-6-reporting-export.md#61-types-api-utils) |

### Lỗi xác nhận và bản sửa

| Mã | Tái hiện và kết quả |
| --- | --- |
| **BUG-17-QA-07 · P2** | Keyset xét thời gian và ID trong khi truy vấn còn xếp theo mức khớp. Ca `take=1` báo hết trang sớm dù bản lấy đủ có bốn thẻ. Cursor có từ khóa mang thêm hạng khớp nội bộ và theo đúng thứ tự của truy vấn. Cursor cũ vẫn dùng được khi thẻ mốc còn trong tập kết quả. |
| **BUG-17-QA-08 · P2** | Tạm dừng lượt Digest đầu sau khi đọc audit, rồi chạy host thứ hai. Bản gốc gọi trình gửi hai lần. Khoá phiên PostgreSQL điều phối các host trước bước đọc audit và chỉ giữ trong lượt chạy. Audit đã có tiếp tục quyết định hành vi các lượt sau và qua khởi động lại. |
| **BUG-17-QA-09 · P2** | Thanh Hỏi AI che nút *Tải thêm kết quả* khi cuộn xuống cuối trang. Chừa khoảng cuộn dưới danh sách. Tái kiểm Edge bấm nút được và hiện đủ 27 thẻ. |
| **BUG-17-QA-10 · P2** | Thông báo bình luận đã có ID workspace/bảng/thẻ nhưng từ Hồ sơ thiếu hành động mở thẻ. Dùng workspace trên thông báo để mở đúng chi tiết trong bảng và đóng ngăn thông báo. Cả `CommentMention` và `CommentOnTask` có hồi quy frontend. |
| **BUG-17-QA-11 · P2** | Thẻ `TN-7` đã giao Member nhưng Search gắn nhãn *Chưa gán*. Truy vấn nạp người phụ trách để hợp đồng `assigneeName` hiện có được điền đúng. Ca API lọc theo thành viên đối chiếu cả ID và tên. |

**Quyết định.** `K14` dùng PostgreSQL và tài khoản QA cô lập cho các ca ghi. `K15` giữ nguyên API công khai, DTO và schema, dùng phần mở rộng nội bộ của cursor và khoá PostgreSQL cho luồng Digest. `K16` dùng dữ liệu trên thông báo để điều hướng tới thẻ; luồng mở bảng cũ vẫn áp dụng khi payload thiếu ID thẻ.

**Giới hạn.** `L5` Daily Digest dùng trình gửi giả lập theo phạm vi đã chốt. `L6` smoke production chạy trên bản đã phát hành `acf9277`. Các bản sửa của phiên có bằng chứng local. `L7` Edge dùng trình xem PDF để đọc nội dung. XLSX được mở dưới dạng workbook OOXML để đối chiếu sheet và dữ liệu, gồm cả tệp production đã lưu bằng Edge.

### Cổng kỹ thuật

- **Backend.** Build toàn solution đạt **0 cảnh báo, 0 lỗi**. EF xác nhận không có thay đổi model. Bộ theo phạm vi đạt **161/161**. Toàn bộ backend đạt **1.600/1.600**, 0 lỗi, 0 bỏ qua, trong **5 phút 24 giây** trên PostgreSQL 18 `pgvector`. Tăng 3 ca so với mốc hạng mục 5.
- **Frontend.** Lint và `tsc -b` thành công. Hai tệp hồi quy đã sửa đạt **28/28**. Vitest đầy đủ đạt **893/893** trên **141 tệp**, tăng 3 ca. Vite build thành công, vẫn có hai cảnh báo đã quan sát ở bản gốc về dynamic import của `UnifiedAgentChatPanel` và kích thước chunk. Công cụ EF cũng ghi cảnh báo phiên bản CLI `10.0.8` cũ hơn runtime `10.0.16`.
