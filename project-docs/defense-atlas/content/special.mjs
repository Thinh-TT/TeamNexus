const tools = {
  list_my_workspaces: 'Liệt kê workspace của tôi',
  get_my_cross_workspace_tasks: 'Tìm việc cá nhân xuyên workspace',
  get_my_pending_approvals: 'Xem yêu cầu cần tôi duyệt',
  get_workspace_summary: 'Đọc tổng quan workspace',
  list_boards: 'Liệt kê bảng',
  get_board_overview: 'Đọc cấu trúc bảng',
  search_tasks: 'Tìm công việc',
  get_task_detail: 'Đọc chi tiết thẻ',
  search_workspace_knowledge: 'Tìm tri thức nội bộ',
  list_pending_actions: 'Liệt kê hành động chờ duyệt',
  triage_task_draft: 'Phân loại bản nháp',
  suggest_task_assignees: 'Đề xuất người làm',
  propose_create_subtasks: 'Đề xuất tạo thẻ con',
  propose_update_task: 'Đề xuất sửa thẻ',
  propose_move_task: 'Đề xuất di chuyển thẻ',
  propose_task_comment: 'Đề xuất bình luận',
  propose_knowledge_document: 'Đề xuất thêm tài liệu',
  trigger_agent_run: 'Kích hoạt tác nhân',
  get_agent_run_status: 'Đọc trạng thái tác nhân',
}
const extra = {
  Summary: 'Tổng hợp workspace',
  Boards: 'Các bảng hiện có',
  Task: 'Công việc theo mã',
  KnowledgeDocuments: 'Danh sách tài liệu',
  PendingActions: 'Danh sách chờ duyệt',
  SprintHealthAudit: 'Đánh giá sức khỏe sprint',
  TriageAndPlanTask: 'Phân loại và lập kế hoạch',
  InvestigateTaskWithRag: 'Điều tra công việc bằng RAG',
}
const jobs = [
  [
    9,
    'DailyDigestBackgroundService',
    'DailyDigestRunner',
    'RunOnceAsync',
    'Bản tin công việc hằng ngày',
    'Kiểm tra lịch theo ngày địa phương trước khi tổng hợp thư. Phân biệt trình gửi thật với giả lập.',
    'email_messages tasks',
    'DailyDigest',
  ],
  [
    5,
    'ObserverBackgroundService',
    'ObserverService',
    'ScanAsync',
    'Giám sát định kỳ',
    'Quét rủi ro của workspace, lưu kết quả để người quản lý xem lại.',
    'ai_observer_runs tasks',
    'Phase147ObserverDegrade',
  ],
  [
    7,
    'AgentRunReaper',
    'AgentRunReaperRunner',
    'RunOnceAsync',
    'Dọn lượt chạy bị treo',
    'Tìm lượt chạy quá hạn hoặc có công việc đã bị xóa để kết thúc trạng thái chờ.',
    'agent_runs tasks',
    'AgentAndReportingApi',
  ],
  [
    11,
    'KnowledgeEmbeddingBackgroundService',
    'KnowledgeEmbeddingRunner',
    'RunOnceAsync',
    'Tạo vector cho tài liệu',
    'Xử lý tài liệu đã duyệt, lưu embedding theo đoạn để tìm kiếm ngữ nghĩa.',
    'workspace_knowledge_chunks workspace_knowledge_documents',
    'Phase147Knowledge',
  ],
  [
    12,
    'WebhookOutboxDispatcher',
    'WebhookOutboxRunner',
    'ProcessBatchAsync',
    'Gửi cảnh báo từ hàng đợi',
    'Lấy các bản ghi đến hạn và chuyển từng bản tới kênh đã cấu hình. Khi lỗi, xem lịch thử lại.',
    'webhook_delivery_outbox',
    'WorkspaceWebhooksApi',
  ],
  [
    13,
    'McpAuditRetentionBackgroundService',
    'McpAuditRetentionRunner',
    'PurgeExpiredAsync',
    'Dọn nhật ký MCP hết hạn',
    'Tính mốc lưu trữ và loại các bản ghi kiểm toán hết hạn.',
    'mcp_audit_logs',
    'McpAuthAndGuardrails',
  ],
]
const actions = {
  CreateSubtasks: ['Tạo công việc con', 'tasks', 'AccountabilityApi'],
  GitHubPrMoveTask: ['Di chuyển thẻ theo PR', 'tasks', 'GitHubWebhookPr'],
  GitHubIssueCreateTask: ['Tạo thẻ từ Issue', 'tasks', 'GitHubWebhookIssueAndComment'],
  RecoveryPlan: ['Áp dụng kế hoạch phục hồi', 'tasks', 'Phase147RecoveryPlanApi'],
  CreateBoardFromTemplate: ['Dựng bảng từ bản mẫu', 'boards', 'BoardTemplateApi'],
  UpdateTaskFields: ['Sửa thuộc tính công việc', 'tasks', 'Phase17UnifiedAgentChat'],
  MoveTaskToColumn: ['Chuyển công việc sang cột', 'tasks', 'Phase17UnifiedAgentChat'],
  PostComment: ['Đăng bình luận', 'task_comments', 'AiTaskChatApi'],
  PostAttachment: ['Đăng tệp đính kèm', 'task_attachments', 'AgentAndReportingApi'],
  CreateKnowledgeDocument: ['Thay đổi kho tri thức', 'workspace_knowledge_documents', 'Phase147Knowledge'],
}
export function addSpecial({ add, step, method, read, receive }) {
  const m = (file, fn, info, kind) => method(file + '.cs', fn, info, kind)
  const core = read('AiModule.cs')
  for (const [, name] of core.matchAll(/AddScoped<IAiActionApplier, (\w+)Applier>/g)) {
    const [title, t, test] = actions[name]
    const file = name + 'Applier',
      bot = name.startsWith('GitHub')
    const note = bot
      ? 'GitHub Bot ghi nhận tự động hóa đã áp dụng. Khi hoàn tác, hệ thống sử dụng nhật ký của chính sự kiện đó.'
      : 'Duyệt hành động sẽ chọn ' +
        file +
        ' theo loại đã ghi trong nhật ký. Hoàn tác là yêu cầu riêng sau khi áp dụng.'
    add(
      'Apply-' + name,
      4,
      title,
      note,
      'Chỉ hoàn tác được hành động đã duyệt khi dữ liệu còn đáp ứng điều kiện của bộ xử lý.',
      [t, 'ai_action_logs'],
      test,
      [
        bot
          ? m('GitHubWebhookService', 'RecordAiActionLogAsync', note, 'GitHub Bot')
          : m('AiActionService', 'ApproveAsync', note, 'Phê duyệt'),
        ...(bot
          ? []
          : [
              m(
                file,
                'ApplyAsync',
                title + '. Trả dữ liệu đã áp dụng để lưu cùng bản ghi quyết định.',
                'Áp dụng',
              ),
            ]),
        m(
          'AiActionService',
          'UndoAsync',
          'Khi có yêu cầu hoàn tác riêng, kiểm tra trạng thái và chọn đúng bộ xử lý.',
          'Hoàn tác',
        ),
        m(
          file,
          'UndoAsync',
          'Đối chiếu trạng thái đã lưu để xử lý phần dữ liệu của hành động này.',
          'Phục hồi',
        ),
      ],
      file,
      [],
      ['AiAction-Undo'],
    )
  }
  for (const [topic, host, runner, fn, title, note, data, test] of jobs) {
    const file = host === 'KnowledgeEmbeddingBackgroundService' ? runner : host
    add(
      'Job-' + host,
      topic,
      title,
      note,
      'Kiểm tra cấu hình, điều kiện đến hạn và tín hiệu dừng của tiến trình. Khi lỗi cần đối chiếu nhật ký riêng của lần chạy.',
      data,
      test,
      [
        step(
          'AiModule.cs',
          'AddHostedService<' + host + '>',
          host,
          'Đăng ký dịch vụ nền khi máy chủ khởi động.',
          'Khởi động',
          1,
        ),
        m(
          file,
          'ExecuteAsync',
          'Dịch vụ điều khiển thời điểm chạy, tạo phạm vi làm việc rồi chuyển xử lý cho dịch vụ nghiệp vụ.',
          'Theo lịch',
        ),
        m(runner, fn, note, 'Xử lý nền'),
      ],
      host,
    )
  }
  for (const name of ['JoinBoard', 'LeaveBoard']) {
    const title = name === 'JoinBoard' ? 'Tham gia kênh thời gian thực' : 'Rời kênh thời gian thực'
    add(
      'Hub-' + name,
      2,
      title,
      'Gắn hoặc bỏ kết nối với nhóm theo mã bảng.',
      'Không được tham gia kênh ngoài quyền truy cập.',
      'boards workspace_members',
      'KanbanApi',
      [
        step('useBoardHub.ts', name, name, 'Trình duyệt điều khiển kết nối của bảng đang xem.', 'React'),
        m('BoardHub', name, title, 'SignalR'),
      ],
      '/hubs/board · ' + name,
    )
  }
  const eventTitles = [
    'Tạo thẻ',
    'Cập nhật thẻ',
    'Di chuyển thẻ',
    'Xóa thẻ',
    'Tạo cột',
    'Đổi cột',
    'Sắp xếp cột',
    'Xóa cột',
    'Thêm bình luận',
    'Sửa bình luận',
    'Xóa bình luận',
    'Tiến độ tác nhân',
  ]
  let i = 0
  for (const [, e] of read('BoardHub.cs').matchAll(/public const string (\w+) = nameof/g)) {
    const title = eventTitles[i++]
    add(
      'Hub-' + e,
      2,
      'Đồng bộ · ' + title,
      'Máy chủ thông báo thay đổi đến nhóm đang xem bảng. Máy nhận xử lý ' +
        e +
        ' riêng với phản hồi của yêu cầu gốc.',
      'Nếu mất kết nối, cần tham gia lại nhóm và đối chiếu trạng thái mới nhất.',
      e.startsWith('Comment')
        ? 'task_comments'
        : e.startsWith('Column')
          ? 'board_columns'
          : e.startsWith('Agent')
            ? 'agent_runs'
            : 'tasks',
      'KanbanApi',
      receive(e),
      '/hubs/board · ' + e,
    )
  }
  const mcpAuth = m(
    'McpBearerAuthMiddleware',
    'InvokeAsync',
    'Kiểm tra Bearer token riêng, quyền thành viên còn hiệu lực và giới hạn yêu cầu.',
    'Xác thực',
  )
  const mcpRoute = step(
    'McpProtocolEndpoints.cs',
    '.MapMcp("/mcp")',
    'MapMcp',
    'SDK chuyển yêu cầu tới đúng công cụ, tài nguyên hoặc mẫu lệnh.',
    'MCP',
    4,
  )
  for (const file of [
    'McpWorkspaceReadTools',
    'McpAccountabilityTools',
    'McpAgentExecutionTools',
    'McpWorkspaceResources',
    'McpWorkflowPrompts',
  ]) {
    for (const [, kind, attr, fn] of read(file + '.cs').matchAll(
      /\[McpServer(Tool|Resource|Prompt)\(([^\n]+)\)\][\s\S]*?public static [^\n]+? (\w+)\(/g,
    )) {
      const key = attr.match(/Name = "([^"]+)"/)?.[1] ?? (fn === 'TriggerAgentRun' ? 'trigger_agent_run' : fn)
      const label = { Tool: 'Công cụ', Resource: 'Tài nguyên', Prompt: 'Mẫu lệnh' }[kind]
      const title = tools[key] ?? extra[fn]
      const proposed = key.startsWith('propose_')
      const note = proposed
        ? 'Tạo yêu cầu Pending để con người xét duyệt, chưa áp dụng thay đổi.'
        : kind === 'Prompt'
          ? 'Trả mẫu hướng dẫn để ứng dụng khách điều phối các bước. Mẫu không tự thực thi công cụ.'
          : title + ' trong phạm vi phiên MCP có quyền truy cập.'
      const test =
        proposed || file === 'McpAgentExecutionTools'
          ? 'McpAccountabilityAndAgent'
          : 'McpReadRagTriageIntegration'
      add(
        'Mcp-' + fn,
        13,
        'MCP · ' + title,
        note,
        'Token sai hoặc bị thu hồi trả 401. Kiểm tra phạm vi, vai trò và giới hạn gọi nếu bị từ chối.',
        proposed ? 'workspace_mcp_tokens ai_action_logs' : 'workspace_mcp_tokens mcp_audit_logs',
        test,
        [mcpAuth, mcpRoute, step(file + '.cs', ' ' + fn + '(', fn, note, label, 9)],
        'POST /mcp · ' + key,
        [],
        proposed ? ['AiAction-Approve'] : [],
      )
    }
  }
  for (const [, key, fn] of read('UnifiedChatToolExecutor.cs').matchAll(/"(\w+)" => await (Exec\w+)\(/g)) {
    const title = tools[key],
      note = key.startsWith('propose_')
        ? 'Ghi đề xuất chờ duyệt, chưa tự thay đổi dữ liệu.'
        : title + ' theo ngữ cảnh đã xác thực của cuộc hội thoại.'
    add(
      'Chat-' + key,
      10,
      'Trợ lý · ' + title,
      note,
      'Giới hạn dữ liệu theo danh tính và phạm vi công cụ. Không dùng mã do mô hình đưa ra để thay thế kiểm tra quyền.',
      key.startsWith('propose_') ? 'agent_chat_turns ai_action_logs' : 'agent_chat_turns',
      'Phase17UnifiedAgentChat',
      [
        step(
          'UnifiedChatToolExecutor.cs',
          '"' + key + '" =>',
          key,
          'Bộ điều phối chọn nhánh theo tên công cụ được yêu cầu.',
          'Công cụ',
          1,
        ),
        m('UnifiedChatToolExecutor', fn, note, 'Thực thi'),
      ],
      key,
      [],
      key.startsWith('propose_') ? ['AiAction-Approve'] : [],
    )
  }
  for (const [tool, title] of Object.entries({
    SearchSystemData: 'Tra cứu dữ liệu hệ thống',
    WebSearch: 'Tìm kiếm trên web',
    DraftOutput: 'Soạn kết quả',
    RequestClarification: 'Yêu cầu làm rõ',
    InspectMemberWorkload: 'Xem tải công việc',
    MatchSkills: 'Đối chiếu kỹ năng',
    ValidateAcceptanceCriteria: 'Kiểm tra tiêu chí nghiệm thu',
  })) {
    const name = tool + 'Tool'
    add(
      'Agent-' + tool,
      7,
      'Công cụ · ' + title,
      title + ' trong lượt tác nhân. Kết quả được trả về vòng xử lý để quyết định bước tiếp theo.',
      'Giới hạn số lần gọi, thời gian và dữ liệu mà tác nhân có thể sử dụng.',
      'agent_runs',
      'AgentAndReportingApi',
      [
        step(
          'AiModule.cs',
          'AddScoped<IAgentTool, ' + name + '>',
          name,
          'Đăng ký công cụ cho tác nhân qua IAgentTool.',
          'Đăng ký',
          1,
        ),
        m(name, 'ExecuteAsync', title + ' với tham số và ngữ cảnh lượt chạy.', 'Công cụ'),
      ],
      name,
    )
  }
  for (const [key, name, fn] of [
    ['PR', 'Xử lý pull request', 'HandlePullRequestEventAsync'],
    ['Issue', 'Tạo thẻ từ GitHub Issue', 'HandleIssuesEventAsync'],
    ['Comment', 'Đồng bộ bình luận Issue', 'HandleIssueCommentEventAsync'],
    ['Ping', 'Kiểm tra kết nối GitHub', 'HandlePingEventAsync'],
  ]) {
    add(
      'Github-' + key,
      12,
      name,
      'Chuyển sự kiện đã xác minh tới nhánh chuyên biệt trong GitHubWebhookService.',
      'Kiểm tra kho liên kết, chữ ký và mã giao nhận trùng.',
      'github_webhook_deliveries task_external_links',
      key === 'PR' ? 'GitHubWebhookPr' : 'GitHubWebhookIssueAndComment',
      [
        m('GitHubWebhookService', 'ProcessWebhookAsync', 'Xác định cấu hình và loại sự kiện.', 'Webhook'),
        m('GitHubWebhookService', fn, name, 'GitHub'),
      ],
      fn,
    )
  }
  const cases = [
    [
      'Persona',
      11,
      'Chọn chuyên gia AI',
      'Tra cứu vai trò chuyên gia và bộ kỹ năng tương ứng từ danh mục. Tên vai trò được chuẩn hóa trước khi sử dụng.',
      'Persona ngoài danh mục cần được kiểm tra trước khi tạo tài khoản tác nhân.',
      'workspace_members users',
      'Phase147Persona',
      'PersonaCatalog.Canonical PersonaCatalog.Find',
    ],
    [
      'Guardrails',
      7,
      'Giới hạn vòng lặp tác nhân',
      'Kiểm tra ngân sách, thời gian và số lượt gọi trước khi tiếp tục thực thi.',
      'Ghi lại lý do dừng để phân biệt hết ngân sách với lỗi mô hình.',
      'agent_runs',
      'AgentAndReportingApi',
      'AgentGuardrails.Evaluate',
    ],
    [
      'Jev',
      11,
      'Gọi Jev Decisions API',
      'Gửi câu hỏi có cấu trúc và tập phương án tới dịch vụ ra quyết định. Kiểm tra câu trả lời trước khi định tuyến.',
      'Khi thiếu cấu hình, kiểm tra dịch vụ thật hay giả lập đang được đăng ký.',
      '',
      'AiProviderWiringGuard',
      'JevDecisionHttpProvider.DecideAsync',
    ],
    [
      'DeepSeek',
      11,
      'Nhận phản hồi từ DeepSeek',
      'Trình cung cấp đọc từng phần của phản hồi và phát dữ liệu cho tầng hội thoại.',
      'Kiểm tra phản hồi lỗi và hủy đọc khi người dùng ngắt phiên.',
      '',
      'AiProviderWiringGuard',
      'DeepSeekAiProvider.StreamAsync',
    ],
    [
      'Redact',
      10,
      'Ẩn mã định danh trong câu trả lời',
      'Thay thế mã định danh kỹ thuật trong phần văn bản hiển thị để không để lộ GUID.',
      'Cần giữ nguyên dữ liệu có cấu trúc dùng cho đề xuất nghiệp vụ.',
      '',
      'Phase145Hardening',
      'AiChatAnswerSanitizer.RedactIdentifiers',
    ],
    [
      'Risk',
      5,
      'Phát hiện nguy cơ trễ hạn',
      'Đánh giá thời gian còn lại và dấu hiệu rủi ro theo quy tắc.',
      'Kiểm tra hạn và trạng thái hoàn thành trước khi cảnh báo.',
      'tasks',
      'Phase147ObserverDegrade',
      'ObserverRisk.Detect ObserverRisk.BuildSignal',
    ],
    [
      'Health',
      5,
      'Tính điểm sức khỏe dự án',
      'Kết hợp các chỉ số của dự án thành điểm và mức sức khỏe có thể giải thích.',
      'Dữ liệu đầu vào thiếu hoặc phạm vi trống cần được đọc cùng quy tắc tính điểm.',
      'tasks',
      'DashboardApi',
      'ProjectHealth.Compute ProjectHealth.BandFor',
    ],
    [
      'RAG',
      11,
      'Truy xuất tri thức với RAG',
      'Tìm các đoạn liên quan trong workspace bằng khoảng cách cosine để bổ sung ngữ cảnh trả lời.',
      'Chưa có vector hoặc không có đoạn phù hợp thì cần phân biệt với tài liệu không tồn tại.',
      'workspace_knowledge_chunks workspace_knowledge_documents',
      'Phase147KnowledgeTool',
      'WorkspaceKnowledgeStore.GetTopChunksAsync',
    ],
    [
      'Split',
      11,
      'Chia đoạn tài liệu',
      'Chia văn bản thành các đoạn đủ nhỏ để tạo embedding.',
      'Theo dõi số đoạn bị bỏ khi vượt giới hạn.',
      'workspace_knowledge_chunks',
      'Phase147Knowledge',
      'KnowledgeChunking.Plan',
    ],
    [
      'Confidence',
      11,
      'Định tuyến theo độ tin cậy',
      'Ngưỡng mặc định 0,85 cho phép điền trực tiếp. Từ 0,50 có thể đưa lựa chọn, thấp hơn cần người dùng quyết định.',
      'Kiểm tra riêng tình trạng nhà cung cấp khi thiếu thông tin sử dụng.',
      'tasks',
      'Phase147TriageApi',
      'ConfidenceRouting.For',
    ],
    [
      'Cascade',
      13,
      'Điều phối ONNX và Jev',
      'Với yêu cầu đủ điều kiện, thử mô hình cục bộ và chuyển tiếp theo chính sách. Gợi ý người làm dùng đám mây.',
      'Khả năng chạy phụ thuộc cấu hình, tệp trọng số và trạng thái nhà cung cấp.',
      'tasks',
      'AiProviderWiringGuard',
      'CascadingJevDecisionProvider.DecideAsync LocalStudentDecisionProvider.DecideAsync',
    ],
    [
      'Onnx',
      13,
      'Suy luận phân loại cục bộ',
      'Mã hóa tiêu đề và mô tả rồi dự đoán bằng mô hình đã đóng gói.',
      'Không thể suy ra máy triển khai có đủ trọng số chỉ từ mã nguồn.',
      'tasks',
      'AiProviderWiringGuard',
      'OnnxLocalStudentInferenceEngine.PredictTriage',
    ],
    [
      'OnnxRisk',
      13,
      'Suy luận rủi ro cục bộ',
      'Mô hình dùng các đặc trưng số để dự đoán rủi ro cho Observer.',
      'Khi không có dự đoán, cần xem lại cấu hình chuyển tiếp.',
      'tasks',
      'AiProviderWiringGuard',
      'OnnxLocalStudentInferenceEngine.PredictObserver',
    ],
    [
      'Retention',
      10,
      'Dọn lịch sử hội thoại',
      'Dịch vụ có thể được gọi để dọn lịch sử theo thời gian lưu trữ.',
      'Đăng ký dịch vụ trong DI chưa chứng minh nó chạy định kỳ.',
      'agent_chat_messages',
      'AgentChatApi',
      'AgentChatRetentionRunner.RunOnceAsync',
    ],
  ]
  for (const [id, topic, title, note, error, data, test, handlers] of cases) {
    const steps = handlers.split(' ').map((x) => {
      const [file, fn] = x.split('.')
      return m(file, fn, note, 'Nghiệp vụ')
    })
    if (id === 'RAG')
      steps.push(
        step(
          'WorkspaceKnowledgeStore.cs',
          'CosineDistance(vector)',
          'CosineDistance',
          'So sánh vector truy vấn với embedding của các đoạn phù hợp.',
          'pgvector',
        ),
      )
    add(id, topic, title, note, error, data, test, steps, handlers)
  }
  const ui = [
    [
      'Home',
      8,
      'Mở trang chủ',
      'RootHomePage.tsx',
      'RootHomePage',
      'Xác định trải nghiệm ban đầu theo trạng thái đăng nhập.',
      'Auth-Me',
    ],
    [
      'Guard',
      1,
      'Bảo vệ trang riêng tư',
      'ProtectedRoute.tsx',
      'ProtectedRoute',
      'Kiểm tra phiên trước khi cho phép mở nội dung yêu cầu đăng nhập.',
      'Auth-Me',
    ],
    [
      'Shell',
      8,
      'Chuyển ngữ cảnh workspace',
      'WorkspaceShell.tsx',
      'WorkspaceShell',
      'Đặt các trang con trong khung làm việc chung của workspace.',
      'Workspaces-GetWorkspace',
    ],
    [
      'Calendar',
      9,
      'Xem lịch công việc',
      'boardCalendar.ts',
      'function groupTasksByDueDate',
      'Nhóm công việc theo ngày đến hạn để hiển thị trên lịch.',
      'Tasks-GetTasks',
    ],
    [
      'Global',
      10,
      'Gọi trợ lý từ trang hiện tại',
      'GlobalAiAssistantHost.tsx',
      'const GlobalAiAssistantHost',
      'Chọn ngữ cảnh trợ lý theo vị trí người dùng và workspace đang mở.',
      'UnifiedAgentChat-Bootstrap',
    ],
    [
      'HealthCheck',
      1,
      'Kiểm tra API hoạt động',
      'TeamNexus.Api/Program.cs',
      'api.MapGet("/health"',
      'Trả thông tin trạng thái máy chủ. Đây là điểm kiểm tra hạ tầng.',
      'Auth-Me',
    ],
  ]
  for (const [id, topic, title, file, anchor, note, next] of ui)
    add(
      id,
      topic,
      title,
      note,
      'Kiểm tra trạng thái tải, quyền hoặc dữ liệu trống trước khi sử dụng kết quả.',
      '',
      '',
      [step(file, anchor, title, note, 'Điểm vào', 8)],
      file,
      [],
      [next],
    )
}
