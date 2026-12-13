using TeamNexus.Modules.Board.Services;
using TeamNexus.Persistence.Data.Entities;

namespace TeamNexus.Modules.Ai.Services.Mcp;

/// <summary>
/// Bộ 4 scope của MCP Token (Giai đoạn 16.1 §3.2) và các quy tắc phân quyền suy ra từ đó.
/// <para>
/// <b>Vì sao scope là chuỗi chứ không phải enum:</b> giá trị đi thẳng vào cột <c>jsonb</c>
/// (<c>allowed_scopes</c>) và ra ngoài qua API/JSON config của AI IDE; một chuỗi canonical
/// (<c>"execute_agent"</c>) là hợp đồng ổn định, còn enum chỉ thêm một lớp map hai chiều phải giữ đồng bộ
/// với cả database lẫn client.
/// </para>
/// <para>
/// <b>Ma trận Scope × Role:</b> mỗi scope có một vai trò workspace tối thiểu. Token cấp nhiều scope cùng
/// lúc sẽ phải thoả vai trò cao nhất trong số đó — đây là "live effective role check" ở cấp token, bổ
/// sung cho kiểm tra cấp tool (propose <c>CreateSubtasks</c>/<c>CreateKnowledgeDocument</c> đòi Manager+
/// ở Sub-phase 16.3).
/// </para>
/// </summary>
public static class McpScopes
{
    /// <summary>Đọc bảng/thẻ, 5 Resources và 3 Prompts. Không ghi dữ liệu.</summary>
    public const string Read = "read";

    /// <summary>Gọi <c>triage_task_draft</c> / <c>suggest_task_assignees</c> (suy luận read-only).</summary>
    public const string Triage = "triage";

    /// <summary>Tạo đề xuất <c>Pending</c> trong Lớp Giải trình (không bao giờ ghi trực tiếp).</summary>
    public const string Propose = "propose";

    /// <summary>Kích hoạt / theo dõi lượt chạy ReAct Agent (đòi <c>Manager+</c>).</summary>
    public const string ExecuteAgent = "execute_agent";

    /// <summary>Toàn bộ scope hợp lệ, theo thứ tự tăng dần quyền.</summary>
    public static readonly IReadOnlyList<string> All = [Read, Triage, Propose, ExecuteAgent];

    /// <summary>True khi <paramref name="scope"/> là một trong 4 scope canonical.</summary>
    public static bool IsValid(string? scope)
        => scope is not null && All.Contains(scope, StringComparer.Ordinal);

    /// <summary>
    /// Chuẩn hoá danh sách scope do client gửi lên: trim, lowercase, bỏ trùng (giữ thứ tự xuất hiện) và
    /// từ chối nếu rỗng hoặc chứa scope lạ. Ném <see cref="BadRequestException"/> (→ 400) với thông điệp
    /// tiếng Việt nêu rõ giá trị hợp lệ.
    /// </summary>
    public static IReadOnlyList<string> NormalizeAndValidate(IEnumerable<string>? scopes)
    {
        if (scopes is null)
        {
            throw new BadRequestException(
                "Phải chọn ít nhất một quyền (scope) cho token MCP: read, triage, propose, execute_agent.");
        }

        var normalized = new List<string>();
        var seen = new HashSet<string>(StringComparer.Ordinal);

        foreach (var raw in scopes)
        {
            var scope = raw?.Trim().ToLowerInvariant();
            if (string.IsNullOrEmpty(scope))
            {
                continue;
            }

            if (!IsValid(scope))
            {
                throw new BadRequestException(
                    $"Quyền (scope) '{raw}' không hợp lệ. Giá trị hợp lệ: read, triage, propose, execute_agent.");
            }

            if (seen.Add(scope))
            {
                normalized.Add(scope);
            }
        }

        if (normalized.Count == 0)
        {
            throw new BadRequestException(
                "Phải chọn ít nhất một quyền (scope) cho token MCP: read, triage, propose, execute_agent.");
        }

        return normalized;
    }

    /// <summary>Vai trò workspace tối thiểu mà một scope yêu cầu (đặc tả §3.2).</summary>
    public static WorkspaceRole MinimumWorkspaceRole(string scope) => scope switch
    {
        ExecuteAgent => WorkspaceRole.Manager,
        _ => WorkspaceRole.Member,
    };

    /// <summary>
    /// Vai trò tối thiểu để dùng trọn bộ scope của một token: mức cao nhất trong các scope được cấp.
    /// Một token rỗng/không hợp lệ rơi về <see cref="WorkspaceRole.Member"/> — không bao giờ "nâng" quyền.
    /// </summary>
    public static WorkspaceRole RequiredWorkspaceRole(IEnumerable<string>? scopes)
    {
        var required = WorkspaceRole.Member;

        if (scopes is null)
        {
            return required;
        }

        foreach (var scope in scopes)
        {
            var scopeRole = MinimumWorkspaceRole(scope);
            if (scopeRole == WorkspaceRole.Manager)
            {
                return WorkspaceRole.Manager;
            }
        }

        return required;
    }

    /// <summary>True khi vai trò thực tế đã đủ cho mọi scope được cấp.</summary>
    public static bool IsSatisfiedBy(WorkspaceRole actualRole, IEnumerable<string>? scopes)
        => IWorkspaceAccess.IsAtLeast(actualRole, RequiredWorkspaceRole(scopes));
}
