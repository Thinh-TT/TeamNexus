// The key before each label matches an endpoint handler, not its display order.
export const groups = [
  ['Xác thực & phân quyền', 'OAuth, phiên đăng nhập, CSRF và hai lớp quyền.'],
  ['Kanban thời gian thực', 'Tổ chức bảng, di chuyển thẻ và đồng bộ nhiều người dùng.'],
  ['Khởi tạo thông minh', 'Từ yêu cầu tự nhiên đến bản nháp công việc hoặc bảng mới.'],
  ['Giải trình AI', 'Theo dõi ai đề xuất, ai phê duyệt và dữ liệu nào có thể hoàn tác.'],
  ['Giám sát & rủi ro', 'Theo dõi sức khỏe dự án, dự báo trễ hạn và đề xuất phục hồi.'],
  ['Báo cáo tiến độ', 'So sánh tiến độ theo thời gian và xuất báo cáo.'],
  ['Tác nhân AI', 'Giao việc, thực thi công cụ, theo dõi và nhận kết quả.'],
  ['Không gian làm việc', 'Thành viên, hồ sơ, lời mời và cấu hình dùng chung.'],
  ['Tổng quan & thông báo', 'Tìm việc, xem lịch, theo dõi thay đổi và nhận bản tin.'],
  ['Hội thoại AI', 'Trao đổi ở cấp thẻ, bảng hoặc nhiều không gian làm việc.'],
  ['Hybrid AI & RAG', 'Phân loại, đề xuất người làm và tìm ngữ cảnh từ tài liệu nội bộ.'],
  ['Tích hợp bên ngoài', 'Chuyển cảnh báo đến Slack, Discord và nhận sự kiện từ GitHub.'],
  ['Mô hình cục bộ & MCP', 'Điều phối mô hình và cấp quyền cho ứng dụng AI bên ngoài.'],
]
export const catalog = {}
function section(group, topic, client, tables, test, guard, rows) {
  for (const row of rows.trim().split('\n')) {
    const [key, method, title, detail, error] = row.split('|')
    const [api, fn] = method.includes('.') ? method.split('.') : [client, method]
    catalog[group + '-' + key] = {
      topic,
      api,
      fn,
      title,
      detail,
      error: error || guard,
      tables: tables.split(' '),
      test,
    }
  }
}
section(
  'Auth',
  1,
  'useAuthStore',
  'users refresh_tokens',
  'AuthApi',
  'Phiên không còn hợp lệ, người dùng cần xác thực lại.',
  `
Login|login|Đăng nhập Google hoặc GitHub|Chuyển trình duyệt sang nhà cung cấp đã cấu hình. Callback trả danh tính về máy chủ.|Tên nhà cung cấp lạ trả 404. Cấu hình thiếu trả 400.
ExternalLogin|-|Nhận kết quả OAuth|Đọc danh tính bên ngoài, đối chiếu tài khoản rồi cấp cặp token và đặt cookie.|Tài khoản hệ thống không được đăng nhập tương tác.
Me|checkAuth|Kiểm tra phiên hiện tại|Đọc người dùng và vai trò toàn hệ thống để ứng dụng quyết định màn hình đầu tiên.|Không có phiên hợp lệ thì API trả 401.
Refresh|httpClient./auth/refresh|Làm mới phiên|Đổi refresh token còn hiệu lực lấy cặp mới trước khi thử lại yêu cầu gốc.|Token bị thu hồi hoặc hết hạn không thể dùng lại.
Logout|logout|Đăng xuất|Thu hồi refresh token và dọn cookie của trình duyệt.|Khi mất kết nối cần kiểm tra lại phiên phía máy chủ.
Antiforgery|httpClient./auth/antiforgery|Lấy mã chống CSRF|Cấp token cho các yêu cầu thay đổi dữ liệu dùng cookie. Máy khách gửi lại qua tiêu đề.|Thiếu token hợp lệ khiến yêu cầu được bảo vệ bị từ chối.
Ping|-|Kiểm tra quyền quản trị|Chính sách SystemAdminPolicy kiểm tra quyền toàn hệ thống độc lập với vai trò ở từng workspace.|Quản trị một workspace không tự cấp quyền quản trị hệ thống.`,
)
section(
  'Boards',
  2,
  'boardApi',
  'boards workspaces',
  'KanbanApi',
  'Bảng khác workspace hoặc không còn khả dụng sẽ không được trả về.',
  `
GetBoards|getBoards|Liệt kê bảng|Lọc các bảng mà người dùng có thể mở trong workspace hiện tại.
GetBoard|getBoard|Mở chi tiết bảng|Đối chiếu mã bảng và workspace trước khi trả dữ liệu.
CreateBoard|createBoard|Tạo bảng Kanban|Gắn bảng mới với workspace và người tạo.|Tên không hợp lệ hoặc quyền không đủ sẽ chặn thao tác.
UpdateBoard|updateBoard|Sửa thông tin bảng|Lưu thông tin mới sau khi kiểm tra quyền trên workspace.
DeleteBoard|deleteBoard|Xóa bảng|Kiểm tra bảng thuộc đúng workspace trước khi yêu cầu xóa.`,
)
section(
  'Columns',
  2,
  'boardApi',
  'board_columns boards tasks',
  'KanbanApi',
  'Cột hoặc bảng không tồn tại trong phạm vi truy cập.',
  `
GetColumns|getColumns|Đọc các cột|Nạp thứ tự các cột để dựng đúng bố cục bảng.
CreateColumn|createColumn|Thêm cột|Tạo cột và báo cho các máy cùng xem bảng.|Không thể gán hai cột cùng làm cột chờ duyệt.
ReorderColumns|reorderColumns|Sắp xếp các cột|Gửi toàn bộ thứ tự và phát danh sách vị trí mới.|Thiếu cột, trùng mã hay vị trí âm đều bị từ chối.
UpdateColumn|updateColumn|Đổi thuộc tính cột|Cập nhật tên và quy tắc trạng thái của cột.|Tên cột phải dài từ 1 đến 120 ký tự.
DeleteColumn|deleteColumn|Xóa cột|Đối chiếu cột với bảng và kiểm tra các ràng buộc trước khi xóa.|Cột còn chứa công việc có thể gây xung đột.`,
)
section(
  'Tasks',
  2,
  'boardApi',
  'tasks board_columns task_numbers',
  'KanbanApi',
  'Công việc đã xóa hoặc nằm ngoài phạm vi bảng không được hiển thị.',
  `
GetTasks|getTasks|Lọc thẻ theo bảng hoặc cột|Tải danh sách công việc trên bảng, có thể thu hẹp theo cột.
GetTask|getTask|Xem chi tiết công việc|Đọc một thẻ và đối chiếu BoardId với đường dẫn trước khi hiển thị.
CreateTask|createTask|Tạo công việc|Xác thực cột, tạo thẻ và phát TaskCreated để các máy khác cập nhật.|Cột không thuộc bảng hoặc người nhận không hợp lệ sẽ làm yêu cầu thất bại.
UpdateTask|updateTask|Cập nhật công việc|Lưu thay đổi nội dung, hạn, mức ưu tiên hoặc người phụ trách. Phát TaskUpdated sau khi lưu.|Kiểm tra thành viên được giao và dữ liệu đầu vào trước khi ghi.
MoveTask|moveTask|Di chuyển thẻ Kanban|Kéo thẻ sang cột khác, lưu thứ tự mới rồi đồng bộ qua SignalR.|Nếu yêu cầu báo lỗi, giao diện phục hồi vị trí cũ. Điều này không chứng minh máy chủ đã hủy giao dịch.
DeleteTask|deleteTask|Xóa công việc|Xác minh thẻ thuộc bảng, đánh dấu xóa mềm và phát TaskDeleted.`,
)
section(
  'Labels',
  2,
  'boardApi',
  'labels task_labels tasks',
  'KanbanApi',
  'Kiểm tra quyền trong workspace và quan hệ giữa nhãn với thẻ.',
  `
GetLabels|getLabels|Xem bộ nhãn|Đọc bộ nhãn dùng chung để lọc và phân loại công việc.
CreateLabel|createLabel|Tạo nhãn|Lưu tên và màu nhãn ở phạm vi workspace.
DeleteLabel|deleteLabel|Xóa nhãn|Xử lý nhãn ở cấp workspace, khác với gỡ khỏi một thẻ.
AttachLabel|attachLabel|Gắn nhãn vào thẻ|Tạo liên kết giữa công việc và một nhãn cùng workspace.
DetachLabel|detachLabel|Gỡ nhãn khỏi thẻ|Bỏ liên kết của cặp thẻ và nhãn, giữ nhãn cho các công việc khác.`,
)
section(
  'Comments',
  2,
  'boardApi',
  'task_comments tasks notifications',
  'CommentMentionApi',
  'Thẻ không khả dụng hoặc người dùng thiếu quyền trên bình luận.',
  `
GetComments|getComments|Đọc bình luận|Truy vấn thảo luận theo công việc hiện tại.
CreateComment|createComment|Bình luận và nhắc tên|Ghi bình luận, xử lý thành viên được nhắc và phát sự kiện CommentAdded.
UpdateComment|updateComment|Sửa bình luận|Kiểm tra quyền sửa, cập nhật nội dung rồi phát CommentUpdated.
DeleteComment|deleteComment|Xóa bình luận|Loại bình luận khỏi danh sách và thông báo cho các máy đang xem.`,
)
section(
  'Workspaces',
  8,
  'workspaceApi',
  'workspaces workspace_members',
  'WorkspaceApi',
  'Người ngoài workspace nhận 404. Thành viên thiếu quyền nhận 403.',
  `
GetWorkspaces|list|Danh sách workspace|Chỉ liệt kê các không gian người dùng tham gia.
CreateWorkspace|create|Tạo không gian làm việc|Tạo không gian và thiết lập quyền cho chủ sở hữu.|Tên hoặc thông tin khởi tạo không hợp lệ bị từ chối.
GetWorkspace|get|Mở workspace|Nạp thông tin và ngữ cảnh thành viên cho khung làm việc.
UpdateWorkspace|update|Cài đặt workspace|Kiểm tra quyền quản lý trước khi thay đổi thuộc tính chung.
TransferOwnership|transferOwnership|Chuyển quyền sở hữu|Xác định chủ sở hữu và thành viên nhận quyền trong cùng workspace.|Không thể chuyển cho người ngoài workspace.
DeleteWorkspace|deleteWorkspace|Xóa workspace|Kiểm tra quyền người yêu cầu và xử lý trạng thái xóa của không gian.
GetActivity|getActivity|Xem nhật ký hoạt động|Đọc nhật ký thao tác để tái hiện diễn biến trong workspace.`,
)
section(
  'Members',
  8,
  'memberApi',
  'workspace_members users',
  'WorkspaceMemberApi',
  'Thành viên không thuộc workspace hoặc người gọi thiếu quyền quản lý.',
  `
GetMembers|listMembers|Danh sách thành viên|Lấy người dùng và vai trò theo workspace hiện tại.
UpdateMemberRole|updateMemberRole|Thay đổi vai trò|Cập nhật quyền trong workspace, giữ nguyên vai trò Identity toàn hệ thống.
UpdateMemberProfile|jevApi.updateMemberProfile|Cập nhật kỹ năng thành viên|Lưu hồ sơ chuyên môn dùng làm ngữ cảnh gợi ý người phụ trách.
RemoveMember|removeMember|Xóa thành viên|Chấm dứt quan hệ thành viên trong workspace, giữ tài khoản đăng nhập.
SendQuickEmail|sendQuickEmail|Gửi thư nhanh|Chuyển thư tới cổng email được đăng ký cho workspace.|Khi dùng trình gửi giả lập, kết quả không xác nhận thư đến hộp thư thật.`,
)
section(
  'Invitations',
  8,
  'memberApi',
  'workspace_invitations workspace_members',
  'InvitationApi',
  'Lời mời hết hạn, bị hủy hoặc không còn hiệu lực không thể dùng để gia nhập.',
  `
Preview|invitationApi.previewInvitation|Xem trước lời mời|Đọc thông tin cần thiết trước khi quyết định tham gia.
Accept|invitationApi.acceptInvitation|Chấp nhận lời mời|Đối chiếu lời mời và danh tính rồi cập nhật thành viên.
List|listInvitations|Theo dõi lời mời|Liệt kê các lời mời thuộc workspace để người quản lý kiểm tra.
Create|createInvitation|Mời thành viên|Khởi tạo lời mời để người nhận có thể xem và chấp nhận.
Cancel|cancelInvitation|Thu hồi lời mời|Vô hiệu hóa lời mời trong đúng workspace.`,
)
section(
  'Profile',
  8,
  'profileApi',
  'users workspace_members',
  'ProfileApi',
  'Cần phiên hợp lệ để đọc hoặc thay đổi hồ sơ cá nhân.',
  `
Get|getProfile|Hồ sơ cá nhân|Đọc hồ sơ đầy đủ từ API người dùng hiện tại.
Update|updateProfile|Chỉnh sửa hồ sơ|Ghi các trường hồ sơ được phép thay đổi.
ListWorkspaces|listMyWorkspaces|Workspace của tôi|Hiện quan hệ thành viên từ góc nhìn tài khoản.
Leave|leaveWorkspace|Rời workspace|Gỡ tư cách thành viên sau khi kiểm tra trách nhiệm sở hữu.|Chủ sở hữu cần chuyển quyền trước khi rời.`,
)
section(
  'Taxonomies',
  8,
  'jevApi',
  'workspace_taxonomies',
  'Phase147TaxonomyApi',
  'Từ điển phải thuộc đúng workspace và thỏa điều kiện hợp lệ.',
  `
Get|getTaxonomies|Đọc danh mục chuyên môn|Tải bộ giá trị dùng khi phân loại và khai báo kỹ năng.
Replace|replaceTaxonomies|Thay danh mục chuyên môn|Thay thế bộ từ điển dùng chung, ảnh hưởng lựa chọn khi phân loại.`,
)
section(
  'Dashboard',
  9,
  'dashboardApi',
  'tasks boards',
  'DashboardApi',
  'Không tổng hợp dữ liệu của workspace ngoài quyền truy cập.',
  `
GetDashboard|get|Tổng quan workspace|Gom dữ liệu công việc trong workspace thành các chỉ số và danh sách trên dashboard.`,
)
section(
  'TaskSearch',
  9,
  'searchApi',
  'tasks boards',
  'TaskSearchApi',
  'Khoảng lọc hoặc con trỏ không hợp lệ cần được kiểm tra trước khi tải trang tiếp.',
  `
SearchTasks|searchTasks|Tìm kiếm xuyên bảng|Lọc công việc trong một workspace và dùng con trỏ để tải tiếp thay vì bỏ qua hàng loạt bản ghi.`,
)
section(
  'Notification',
  9,
  'notificationApi',
  'notifications',
  'NotificationTriggerApi',
  'Người nhận chỉ được thao tác trên thông báo của mình.',
  `
List|listNotifications|Mở trung tâm thông báo|Đọc các thông báo của người dùng hiện tại.
MarkRead|markNotificationRead|Đánh dấu đã đọc|Thay đổi trạng thái đọc của một thông báo.
MarkAllRead|markAllNotificationsRead|Đọc tất cả thông báo|Cập nhật nhóm thông báo chưa đọc của chính người nhận.`,
)
section(
  'Reporting',
  6,
  'reportingApi',
  'tasks boards board_columns',
  'AgentAndReportingApi',
  'Kiểm tra quyền và phạm vi bảng trước khi tính báo cáo.',
  `
GetSummary|getReportSummary|Tổng hợp tiến độ|Tính số liệu báo cáo theo workspace và bộ lọc được yêu cầu.
Export|downloadReport|Xuất PDF hoặc Excel|Chuẩn bị dữ liệu, chọn bộ xuất tài liệu và trả tệp về trình duyệt.|Định dạng xuất không hỗ trợ sẽ bị từ chối.
ListBoards|listReportBoards|Chọn bảng báo cáo|Lấy danh sách bảng khả dụng cho bộ lọc.
GetProgressSeries|getProgressSeries|Biểu đồ tiến độ|Dựng chuỗi số liệu theo thời gian cho biểu đồ công việc còn lại và tốc độ hoàn thành.`,
)
catalog['Workspaces-GetActivity'].tables.push('activity_logs')
Object.assign(catalog['Members-SendQuickEmail'], {
  topic: 9,
  tables: ['email_messages', 'workspace_members'],
  test: 'QuickEmailApi',
})
catalog['Reporting-GetProgressSeries'].test = 'ReportProgressSeriesApi'
catalog['Auth-Login'].fn = 'loginWithProvider'
section(
  'SmartSetup',
  3,
  'smartSetupApi',
  'boards workspace_members',
  'AccountabilityApi',
  'Đầu ra AI không đọc được trả 502, chưa có công việc nào được tạo.',
  `
Generate|generateSmartSetup|Phác thảo công việc bằng AI|Đưa mục tiêu và ngữ cảnh bảng cho AI, đối chiếu người phụ trách đề xuất rồi trả bản nháp để chỉnh sửa.`,
)
section(
  'BoardTemplate',
  3,
  'boardTemplateApi',
  'workspaces boards ai_action_logs',
  'BoardTemplateApi',
  'Bản mẫu không hợp lệ không được chuyển thành bảng.',
  `
Generate|generateTemplate|Đề xuất mẫu bảng|Sinh cấu trúc cột và nhiệm vụ để người dùng xem trước.
Confirm|confirmTemplate|Xác nhận mẫu bảng|Ghi đề xuất vào nhật ký workspace để người có quyền duyệt trước khi tạo bảng.`,
)
section(
  'AiAction',
  4,
  'aiActionApi',
  'ai_action_logs tasks',
  'AccountabilityApi',
  'Cần quyền với tài nguyên đích và trạng thái nhật ký phù hợp.',
  `
Confirm|confirmSmartSetup|Xác nhận đề xuất Smart Setup|Ghi yêu cầu tạo công việc ở trạng thái Pending. Xác nhận chỉ tạo bản ghi chờ quyết định.|Danh sách công việc rỗng bị từ chối với 400.
List|listAiActions|Lịch sử AI trên bảng|Lọc các hành động theo phạm vi bảng và điều kiện yêu cầu.
ListForWorkspace|listWorkspaceAiActions|Hàng đợi duyệt của workspace|Gom cả đề xuất tạo bảng chưa có BoardId để người duyệt tìm thấy.
Get|getAiAction|Xem bằng chứng thay đổi|Đọc chi tiết đề xuất và ảnh chụp dữ liệu trước, sau khi áp dụng.
Approve|approveAiAction|Phê duyệt hành động AI|Chọn bộ xử lý theo loại hành động. Ghi dữ liệu nghiệp vụ và kết quả áp dụng trong cùng giao dịch.|Duyệt lại một hành động đã duyệt trả 409 để tránh tạo trùng.
Reject|rejectAiAction|Từ chối đề xuất|Ghi nhận quyết định từ chối và giữ nguyên dữ liệu nghiệp vụ.|Không thể từ chối đề xuất đã được duyệt.
Undo|undoAiAction|Hoàn tác hành động AI|Bộ xử lý dùng ảnh chụp của lần áp dụng để xác định dữ liệu cần phục hồi.|Chưa duyệt hoặc đã hoàn tác thì yêu cầu bị từ chối với 409.`,
)
section(
  'Observer',
  5,
  'observerApi',
  'ai_observer_runs tasks notifications',
  'Phase147ObserverDegrade',
  'Kiểm tra quyền và lần quét thuộc workspace. Phân biệt thiếu dữ liệu với lỗi nhà cung cấp.',
  `
Scan|triggerObserverScan|Quét rủi ro thủ công|Chạy đánh giá trên dữ liệu công việc và ghi kết quả cho lần kiểm tra này.
ListRuns|listObserverRuns|Lịch sử quét|Đọc các lần chạy trước theo phạm vi workspace.
GetRun|getObserverRun|Giải thích cảnh báo|Mở một lần chạy cụ thể để đối chiếu cảnh báo và dữ liệu quan sát.`,
)
section(
  'AgentRun',
  7,
  'agentApi',
  'agent_runs tasks ai_action_logs',
  'AgentAndReportingApi',
  'Kiểm tra quyền và trạng thái lượt chạy trước khi thao tác.',
  `
Start|startRun|Giao việc cho tác nhân|Khởi tạo lượt chạy cho một thẻ, theo dõi trạng thái và chuyển sang xử lý nền.|Xung đột khi công việc đang được tác nhân xử lý cần được giải quyết trước khi chạy lại.
Rerun|rerun|Chạy lại tác nhân|Khởi tạo lượt mới có tham chiếu lượt trước để đối chiếu kết quả.
List|listRuns|Lịch sử tác nhân|Liệt kê các lượt chạy gắn với cùng công việc.
Get|getRunDetail|Xem kết quả thực thi|Đọc tiến độ và chi tiết của lượt chạy được chọn.
Cancel|cancelRun|Hủy lượt chạy|Chuyển yêu cầu hủy tới bộ điều phối để dừng công việc còn đang xử lý.`,
)
section(
  'Attachment',
  7,
  'agentApi',
  'task_attachments tasks',
  'AgentAndReportingApi',
  'Tệp phải thuộc đúng công việc và người dùng có quyền đọc.',
  `
List|listAttachments|Liệt kê tệp đính kèm|Đọc siêu dữ liệu của các tệp gắn với thẻ.
Download|downloadAttachment|Tải tệp kết quả|Kiểm tra quyền và trả nội dung theo mã tệp và công việc.`,
)
section(
  'AgentChat',
  10,
  'agentChatApi',
  'agent_chat_messages boards',
  'AgentChatApi',
  'API chat cấp bảng được giữ lại. Cần đối chiếu màn hình sử dụng trước khi truy vết.',
  `
GetSession|getSession|Mở phiên chat theo bảng|Tải ngữ cảnh phiên và tin nhắn của bảng.
List|listMessages|Đọc hội thoại trên bảng|Trả lịch sử trao đổi trong phạm vi bảng được chọn.
Stream|stream|Nhận câu trả lời theo bảng|Chuẩn bị dữ liệu hội thoại, sau đó gửi từng phần qua SSE.|Luồng gián đoạn có thể chỉ chứa một phần câu trả lời.
Save|saveAnswer|Ghi câu trả lời từ bảng|Chuyển phần trả lời đã chọn cho dịch vụ lưu kết quả.
ConfirmProposal|submitProposal|Gửi đề xuất từ chat|Chuyển đề xuất có cấu trúc sang quy trình xét duyệt.`,
)
section(
  'AiChat',
  10,
  'useAiChat',
  'agent_chat_messages tasks',
  'AiTaskChatApi',
  'Không được lấy nội dung thẻ ngoài workspace đang có quyền.',
  `
Stream|aiChatStream./ai-chat/stream|Hỏi AI về công việc|Tập hợp ngữ cảnh thẻ, gửi yêu cầu và đọc phản hồi dạng luồng.|Kiểm tra trạng thái HTTP trước khi đọc luồng để không nhầm lỗi với nội dung.
Save|/ai-chat/message|Đề xuất lưu câu trả lời|Chuyển nội dung trả lời thành hành động được kiểm soát trên công việc.
ListMessages|/agent-chat/messages|Xem chat của thẻ|Tải các tin nhắn đã lưu theo mã công việc.`,
)
section(
  'UnifiedAgentChat',
  10,
  'unifiedAgentChatApi',
  'agent_chat_conversations agent_chat_turns',
  'Phase17UnifiedAgentChat',
  'Phải xác minh chủ sở hữu cuộc hội thoại và phạm vi dữ liệu của từng công cụ.',
  `
Bootstrap|bootstrap|Mở trợ lý toàn cục|Nạp ngữ cảnh ban đầu cho khung Hỏi AI.
ListConversations|listConversations|Tìm hội thoại cũ|Đọc danh sách cuộc trao đổi thuộc tài khoản hiện tại.
CreateConversation|createConversation|Bắt đầu hội thoại|Tạo phiên lưu trữ độc lập cho các lượt hỏi đáp.
GetTurns|getTurns|Xem các lượt hỏi đáp|Nạp nội dung và kết quả theo mã hội thoại.
RenameConversation|renameConversation|Đổi tên hội thoại|Cập nhật tiêu đề để tìm lại chủ đề dễ hơn.
DeleteConversation|deleteConversation|Xóa hội thoại|Loại phiên khỏi lịch sử của người dùng.
Stream|stream|Hỏi AI trên nhiều workspace|Chuẩn bị phiên và công cụ, gửi kết quả từng phần cho khung chat thống nhất.|Lỗi có thể xuất hiện trước khi bắt đầu SSE hoặc trong quá trình đọc luồng.
SaveComment|saveComment|Chuyển trả lời thành bình luận|Xác định thẻ nhận nội dung từ một lượt trả lời và chuyển yêu cầu lưu bình luận.`,
)
section(
  'TaskTriage',
  11,
  'jevApi',
  'tasks workspace_members workspace_taxonomies',
  'Phase147TriageApi',
  'Độ tin cậy thấp yêu cầu quyết định thủ công, không đồng nghĩa nhà cung cấp gặp lỗi.',
  `
Triage|triageTask|Phân loại công việc với Jev|Đánh giá bản nháp và chuyển độ tin cậy thành cách trình bày gợi ý cho người dùng.
SuggestAssignees|suggestAssignees|Gợi ý người phụ trách|Đối chiếu thành viên và kỹ năng với yêu cầu công việc qua mã ứng viên ẩn danh.
ApplyTriage|applyTriage|Áp dụng kết quả phân loại|Kiểm tra lựa chọn được người dùng gửi lên trước khi cập nhật thẻ.|Giá trị ngoài danh mục được phép phải được kiểm tra lại.`,
)
section(
  'Knowledge',
  11,
  'knowledgeApi',
  'workspace_knowledge_documents workspace_knowledge_chunks',
  'Phase147Knowledge',
  'Nội dung được giới hạn theo workspace. Chưa tạo vector xong thì tài liệu chưa sẵn sàng cho mọi truy vấn.',
  `
List|getDocuments|Tra cứu kho tài liệu|Đọc danh sách tài liệu và trạng thái xử lý của từng mục.
Create|createDocument|Thêm tài liệu vào kho|Ghi đề xuất Pending. Khi được duyệt, tài liệu mới có thể được chia đoạn và tạo embedding.
Delete|deleteDocument|Xóa tài liệu tri thức|Ghi đề xuất xóa chờ duyệt. Khi áp dụng, bộ lọc ẩn tài liệu và các đoạn văn liên quan.`,
)
section(
  'WorkspaceWebhooks',
  12,
  'integrationApi',
  'workspace_webhook_endpoints webhook_delivery_outbox',
  'WorkspaceWebhooksApi',
  'Chỉ dùng đích HTTPS đã được phép. Không hiển thị URL bí mật trong nhật ký.',
  `
List|listWebhooks|Đích nhận cảnh báo|Đọc cấu hình Slack và Discord của workspace.
Create|createWebhook|Kết nối Slack hoặc Discord|Xác thực URL và lưu cấu hình để nhận cảnh báo.
Update|updateWebhook|Điều chỉnh cảnh báo|Cập nhật lựa chọn và trạng thái của đích nhận.
Delete|deleteWebhook|Gỡ kênh nhận cảnh báo|Loại cấu hình gửi tới kênh bên ngoài đã chọn.
SendTest|testWebhook|Thử kết nối webhook|Gửi thông điệp kiểm tra tới một đích đã cấu hình.|Đích từ chối hoặc hết thời gian chờ cần được phân biệt với lỗi dữ liệu.
GetDeliveries|getWebhookDeliveries|Lịch sử gửi cảnh báo|Xem tình trạng giao nhận và các lần thử của kênh.`,
)
section(
  'WorkspaceGitHubIntegration',
  12,
  'integrationApi',
  'workspace_github_integrations github_webhook_deliveries',
  'GitHubWebhookPr',
  'Chỉ người có quyền mới quản lý tích hợp. Bí mật không được trả lại khi đọc cấu hình.',
  `
Get|getGitHubIntegration|Xem cấu hình GitHub|Trả thông tin cấu hình và dấu hiệu nhận biết bí mật.
Upsert|upsertGitHubIntegration|Kết nối kho GitHub|Thiết lập hoặc cập nhật liên kết giữa kho mã và workspace.
RotateSecret|rotateGitHubSecret|Đổi bí mật webhook|Cấp giá trị mới để quản trị viên cập nhật ở GitHub.|Sau khi xoay bí mật cần đồng bộ cấu hình phía GitHub.
Delete|deleteGitHubIntegration|Ngắt kết nối GitHub|Gỡ cấu hình liên kết của workspace.
GetDeliveries|getGitHubDeliveries|Nhật ký nhận GitHub|Xem các lần gửi đến và kết quả xử lý sự kiện.`,
)
section(
  'GitHubWebhook',
  12,
  '',
  'github_webhook_deliveries task_external_links ai_action_logs',
  'GitHubWebhookPr',
  'Chữ ký sai bị từ chối. Mã giao nhận giúp tránh xử lý lặp.',
  `
HandleWebhook|-|Nhận sự kiện GitHub|Xác thực trên dữ liệu gốc rồi phân nhánh theo sự kiện PR, Issue hoặc bình luận. Thay đổi tự động có nhật ký của GitHub Bot.`,
)
section(
  'McpToken',
  13,
  'mcpApi',
  'workspace_mcp_tokens mcp_audit_logs',
  'WorkspaceMcpTokensApi',
  'Kiểm tra quyền quản lý. Token bị thu hồi không còn quyền gọi MCP.',
  `
List|listTokens|Xem token MCP|Liệt kê metadata đã che thông tin bí mật.
Create|createToken|Cấp token MCP|Ấn định phạm vi quyền và trả bí mật một lần khi tạo.
Revoke|revokeToken|Thu hồi token MCP|Chặn quyền truy cập tiếp theo nhưng vẫn tra được lịch sử.
Delete|deleteToken|Xóa token MCP|Xử lý yêu cầu xóa theo chính sách vòng đời token.
ListAuditLogs|listAuditLogs|Tra cứu hoạt động MCP|Xem nhật ký gọi giao thức trong workspace hiện tại.`,
)
