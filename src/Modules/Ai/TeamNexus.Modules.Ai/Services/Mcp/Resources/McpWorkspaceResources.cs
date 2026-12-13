using System.ComponentModel;
using Microsoft.Extensions.Logging;
using ModelContextProtocol.Protocol;
using ModelContextProtocol.Server;
using TeamNexus.Modules.Ai.DTOs.Mcp;
using TeamNexus.Modules.Ai.Services.Mcp;

namespace TeamNexus.Modules.Ai.Services.Mcp.Resources;

/// <summary>
/// 5 MCP Resources read-only (Giai đoạn 16.2 §4.3): 4 resource cố định + 1 resource template
/// <c>teamnexus://workspace/tasks/{taskKey}</c>. Tất cả scope <c>read</c>, MIME <c>application/json</c>.
/// <para>
/// <b>Resource là "gương" của tool, không phải bản sao logic.</b> Cùng gọi
/// <see cref="McpWorkspaceReader"/> để resource và tool luôn trả cùng một sự thật — client đọc summary qua
/// resource hay qua <c>list_boards</c> đều thấy một con số.
/// </para>
/// </summary>
[McpServerResourceType]
public static class McpWorkspaceResources
{
    private const string JsonMime = "application/json";

    private const string SummaryUri = "teamnexus://workspace/summary";

    private const string BoardsUri = "teamnexus://workspace/boards";

    private const string KnowledgeDocumentsUri = "teamnexus://workspace/knowledge/documents";

    private const string PendingActionsUri = "teamnexus://workspace/ai-actions/pending";

    /// <summary>Tiền tố của resource template thẻ; URI trả về luôn dựng từ chính <c>taskKey</c> client gửi.</summary>
    private const string TaskUriPrefix = "teamnexus://workspace/tasks/";

    [McpServerResource(UriTemplate = SummaryUri, Name = "workspace_summary", MimeType = JsonMime)]
    [Description(
        "Tóm tắt không gian làm việc: Project Health Score (0-100), số bảng/thẻ mở/thẻ quá hạn, "
        + "danh sách AI Persona đang bật và chế độ Jev hiện hành (Cloud/Cascade/LocalOnly).")]
    public static Task<TextResourceContents> Summary(
        McpInvocationContext context,
        McpWorkspaceReader reader,
        ILoggerFactory loggerFactory,
        CancellationToken cancellationToken)
        => McpToolRunner.RunAsync(context, "resources/read summary", loggerFactory, cancellationToken, async ct =>
        {
            context.EnsureScope(McpScopes.Read);

            var summary = await reader.ReadSummaryAsync(
                context.WorkspaceId!.Value, context.ActorUserId!.Value, ct);

            return Text(summary, SummaryUri);
        });

    [McpServerResource(UriTemplate = BoardsUri, Name = "workspace_boards", MimeType = JsonMime)]
    [Description(
        "Sơ đồ đầy đủ các bảng và cột kèm cờ isDone/isInReview/isClarification — để client biết chính xác "
        + "cột đích trước khi đề xuất chuyển thẻ.")]
    public static Task<TextResourceContents> Boards(
        McpInvocationContext context,
        McpWorkspaceReader reader,
        ILoggerFactory loggerFactory,
        CancellationToken cancellationToken)
        => McpToolRunner.RunAsync(context, "resources/read boards", loggerFactory, cancellationToken, async ct =>
        {
            context.EnsureScope(McpScopes.Read);

            var boards = await reader.ReadBoardsAsync(context.WorkspaceId!.Value, ct);
            return Text(boards, BoardsUri);
        });

    [McpServerResource(UriTemplate = "teamnexus://workspace/tasks/{taskKey}", Name = "workspace_task", MimeType = JsonMime)]
    [Description("Snapshot đầy đủ của một thẻ theo mã TN-123 (mô tả, trạng thái, bình luận sạch PII, liên kết GitHub).")]
    public static Task<TextResourceContents> Task(
        McpInvocationContext context,
        McpWorkspaceReader reader,
        ILoggerFactory loggerFactory,
        CancellationToken cancellationToken,
        [Description("Mã thẻ dạng TN-123 hoặc GUID của thẻ.")] string taskKey)
        => McpToolRunner.RunAsync(context, "resources/read task", loggerFactory, cancellationToken, async ct =>
        {
            context.EnsureScope(McpScopes.Read);

            var detail = await reader.ReadTaskDetailAsync(context.WorkspaceId!.Value, taskKey, ct);
            return Text(detail, $"{TaskUriPrefix}{detail.TaskKey}");
        });

    [McpServerResource(UriTemplate = KnowledgeDocumentsUri, Name = "workspace_knowledge_documents", MimeType = JsonMime)]
    [Description(
        "Danh mục tài liệu trong kho tri thức RAG (title, status Ready/Pending/Failed, chunkCount, updatedAt) "
        + "và cờ cho biết tính năng RAG có đang bật hay không.")]
    public static Task<TextResourceContents> KnowledgeDocuments(
        McpInvocationContext context,
        McpWorkspaceReader reader,
        ILoggerFactory loggerFactory,
        CancellationToken cancellationToken)
        => McpToolRunner.RunAsync(context, "resources/read knowledge documents", loggerFactory, cancellationToken, async ct =>
        {
            context.EnsureScope(McpScopes.Read);

            var documents = await reader.ReadKnowledgeDocumentsAsync(context.WorkspaceId!.Value, ct);
            return Text(documents, KnowledgeDocumentsUri);
        });

    [McpServerResource(UriTemplate = PendingActionsUri, Name = "workspace_pending_actions", MimeType = JsonMime)]
    [Description(
        "Tối đa 20 đề xuất Pending gần nhất đang chờ Quản lý phê duyệt trong Lớp Giải trình — dùng để tránh "
        + "gửi đề xuất trùng lặp.")]
    public static Task<TextResourceContents> PendingActions(
        McpInvocationContext context,
        McpWorkspaceReader reader,
        ILoggerFactory loggerFactory,
        CancellationToken cancellationToken)
        => McpToolRunner.RunAsync(context, "resources/read pending actions", loggerFactory, cancellationToken, async ct =>
        {
            context.EnsureScope(McpScopes.Read);

            var pending = await reader.ReadPendingActionsAsync(context.WorkspaceId!.Value, ct);
            return Text(pending, PendingActionsUri);
        });

    private static TextResourceContents Text<T>(T payload, string uri)
        => new()
        {
            Uri = uri,
            MimeType = JsonMime,
            Text = McpJson.Serialize(payload),
        };
}
