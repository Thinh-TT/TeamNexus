using TeamNexus.Modules.Ai.DTOs;

namespace TeamNexus.Modules.Ai.DTOs.Mcp;

/// <summary>
/// Hợp đồng đầu ra của các MCP Tool/Resource (Giai đoạn 16.2 §4.1/§4.2).
/// <para>
/// <b>Quy ước:</b> mã thẻ thân thiện <c>TaskKey = "TN-123"</c> luôn đứng đầu; <b>không</b> record nào có
/// <c>Email</c>, <c>TokenHash</c>, <c>SecretCiphertext</c>, <c>WebhookUrl</c> hay GUID của thực thể nghiệp
/// vụ (chỉ đề xuất AI cần <c>Id</c> để client tham chiếu lại — đó là khoá duy nhất của một bản ghi chưa
/// được áp dụng nên không có mã thân thiện thay thế).
/// </para>
/// </summary>
public sealed record McpColumnDto(
    string Name,
    bool IsDone,
    bool IsInReview,
    bool IsClarification,
    int TaskCount);

public sealed record McpBoardDto(
    string Name,
    int ColumnCount,
    int TaskCount,
    int OpenTaskCount,
    IReadOnlyList<McpColumnDto> Columns);

public sealed record McpBoardsDto(IReadOnlyList<McpBoardDto> Boards);

/// <summary>Một thẻ tóm gọn — đủ để client quyết định gọi tiếp hay không.</summary>
public sealed record McpTaskSummaryDto(
    string TaskKey,
    string Title,
    string Board,
    string Column,
    bool IsInDoneColumn,
    string? Priority,
    DateTimeOffset? DueDate,
    string? Assignee,
    bool IsOverdue,
    DateTimeOffset UpdatedAt);

public sealed record McpBoardOverviewDto(
    string Board,
    IReadOnlyList<McpColumnDto> Columns,
    int TotalTasks,
    int OpenTasks,
    int OverdueTasks,
    int UrgentTasks,
    int HighTasks,
    IReadOnlyList<McpTaskSummaryDto> Tasks,
    bool Truncated);

public sealed record McpLabelDto(string Name, string Color);

public sealed record McpCommentDto(string Author, string Content, DateTimeOffset CreatedAt);

public sealed record McpExternalLinkDto(
    string Provider,
    string LinkType,
    string ExternalId,
    string ExternalUrl,
    string Title,
    string State);

public sealed record McpTaskDetailDto(
    string TaskKey,
    string Title,
    string? Description,
    string Board,
    string Column,
    bool IsInDoneColumn,
    string? Priority,
    DateTimeOffset? DueDate,
    string? Assignee,
    string? AssigneeRole,
    bool AssigneeIsAiAgent,
    IReadOnlyList<McpLabelDto> Labels,
    int CommentCount,
    IReadOnlyList<McpCommentDto> RecentComments,
    IReadOnlyList<McpExternalLinkDto> ExternalLinks,
    bool IsOverdue,
    DateTimeOffset CreatedAt,
    DateTimeOffset UpdatedAt,
    DateTimeOffset? CompletedAt);

public sealed record McpTaskSearchResultDto(
    int Count,
    bool HasMore,
    IReadOnlyList<McpTaskSummaryDto> Tasks);

public sealed record McpKnowledgeChunkDto(string Document, string Content);

public sealed record McpKnowledgeResultDto(
    string Query,
    int Count,
    IReadOnlyList<McpKnowledgeChunkDto> Chunks,
    string? Notice);

/// <summary>Sức khỏe dự án — cùng nghĩa với <c>DashboardProjectHealth</c> nhưng độc lập khỏi contract REST.</summary>
public sealed record McpHealthDto(
    int Score,
    string Band,
    IReadOnlyDictionary<string, double> Components,
    IReadOnlyList<string> Reasons);

public sealed record McpPersonaDto(string Key, string DisplayName, IReadOnlyList<string> Skills);

public sealed record McpWorkspaceSummaryResource(
    string Workspace,
    McpHealthDto Health,
    int Boards,
    int TotalTasks,
    int DoneTasks,
    int OpenTasks,
    int OverdueTasks,
    IReadOnlyList<McpPersonaDto> ActivePersonas,
    string JevMode,
    DateTimeOffset UtcNow);

public sealed record McpKnowledgeDocumentDto(
    string Title,
    string Status,
    int ChunkCount,
    DateTimeOffset UpdatedAt);

public sealed record McpKnowledgeDocumentsDto(
    bool RagEnabled,
    IReadOnlyList<McpKnowledgeDocumentDto> Documents);

/// <summary>Một đề xuất <c>Pending</c> — giúp External Agent tránh gửi trùng.</summary>
public sealed record McpPendingActionDto(
    Guid Id,
    string Action,
    string EntityType,
    string? TaskKey,
    string RequestedByName,
    DateTimeOffset CreatedAt);

public sealed record McpPendingActionsDto(int Count, IReadOnlyList<McpPendingActionDto> Items);

public sealed record McpTriageOptionDto(string Field, string Value, double Probability);

public sealed record McpTriageResultDto(
    string Board,
    string Title,
    string? Domain,
    string? WorkType,
    string? Priority,
    bool NeedsSecurityReview,
    double Confidence,
    string RoutingAdvice,
    IReadOnlyList<McpTriageOptionDto> Options,
    bool Degraded,
    string Model,
    string? DecisionSource,
    long LatencyMs)
{
    /// <summary>Chiếu 1-1 từ contract REST của triage (không đưa GUID/latency nội bộ khác vào MCP).</summary>
    public static McpTriageResultDto From(string boardName, string title, TaskTriageResponse response)
        => new(
            boardName,
            title,
            response.SuggestedDomain,
            response.SuggestedWorkType,
            response.SuggestedPriority,
            response.NeedsSecurityReview,
            response.ConfidenceScore,
            response.RoutingAdvice,
            response.Options.Select(option => new McpTriageOptionDto(option.Field, option.Value, option.Probability)).ToList(),
            response.Degraded,
            response.Model,
            response.DecisionSource,
            response.LatencyMs);
}

public sealed record McpAssigneeCandidateDto(
    string DisplayName,
    string? PrimaryRole,
    string MemberType,
    double Probability,
    string? Reason);

public sealed record McpAssigneeSuggestionDto(
    string TaskKey,
    string? Recommended,
    double Confidence,
    string RoutingAdvice,
    IReadOnlyList<McpAssigneeCandidateDto> Candidates,
    bool Degraded,
    string Model,
    long LatencyMs);

// ==== Giai đoạn 16.3 — Accountability proposals & async agent runs ============================

/// <summary>
/// Đầu ra của một `propose_*` tool. <see cref="Status"/> luôn là <c>"Pending"</c> ở 16.3 (MCP không có
/// đường nào tự duyệt); <see cref="ReviewHint"/> nhắc client rằng Quản lý phải phê duyệt trên Web UI.
/// </summary>
public sealed record McpProposalResult(
    Guid ActionLogId,
    string Status,
    string Action,
    string? TaskKey,
    string? Board,
    string Summary,
    string ReviewHint);

/// <summary>Một thẻ con trong đề xuất <c>propose_create_subtasks</c> (khớp schema Smart Setup).</summary>
public sealed record McpSubtaskProposalInput(
    string Title,
    string? Description = null,
    string? Priority = null,
    IReadOnlyList<string>? Labels = null,
    string? ColumnRef = null);

/// <summary>Guardrail thực tế của ReAct loop (đọc từ <c>Agent:*</c>, không phải hằng số quảng cáo).</summary>
public sealed record McpAgentGuardrailsDto(
    int MaxToolCalls,
    int TimeoutSeconds,
    int MaxTokens);

/// <summary>Kết quả tức thời của <c>trigger_agent_run</c> — <c>Running</c>, KHÔNG chờ vòng ReAct.</summary>
public sealed record McpAgentRunStartedDto(
    Guid RunId,
    string TaskKey,
    string? PersonaKey,
    string Status,
    McpAgentGuardrailsDto Guardrails);

/// <summary>Một dòng tool trace của agent, đã cắt gọn và sanitize PII/secret.</summary>
public sealed record McpAgentToolTraceDto(
    string Tool,
    string? ResultSummary,
    bool IsError,
    int DurationMs);

/// <summary>Trạng thái một lượt chạy Agent. <see cref="Status"/>/<see cref="StopReason"/> là giá trị server thật.</summary>
public sealed record McpAgentRunStatusDto(
    Guid RunId,
    string TaskKey,
    string Status,
    string? StopReason,
    int ToolCallCount,
    int LlmCallCount,
    int TotalTokens,
    IReadOnlyList<McpAgentToolTraceDto> ToolTrace,
    string? ClarificationQuestion,
    string? Error,
    Guid? AiActionLogId,
    IReadOnlyList<Guid> PendingActionLogIds,
    bool TraceTruncated,
    DateTimeOffset StartedAt,
    DateTimeOffset? FinishedAt);
