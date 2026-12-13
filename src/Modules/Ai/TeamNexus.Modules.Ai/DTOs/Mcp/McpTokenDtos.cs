namespace TeamNexus.Modules.Ai.DTOs.Mcp;

/// <summary>
/// Yêu cầu tạo một MCP API Token (Giai đoạn 16.1 §6.2). <c>Name</c> 2..100 ký tự,
/// <c>AllowedScopes</c> thuộc 4 scope canonical, <c>ExpiresInDays</c> (nếu có) nằm trong 1..365.
/// </summary>
public sealed record CreateMcpTokenRequest(
    string Name,
    IReadOnlyList<string> AllowedScopes,
    int? ExpiresInDays = null);

/// <summary>
/// Một token MCP trong danh sách quản trị. <b>Không bao giờ</b> chứa plaintext hay <c>token_hash</c> —
/// chỉ <c>tokenPrefix</c> đủ để nhận diện (<c>tnx_mcp_7f3a9c12</c>).
/// </summary>
public sealed record McpTokenResponse(
    Guid Id,
    string Name,
    string TokenPrefix,
    IReadOnlyList<string> AllowedScopes,
    Guid CreatedByUserId,
    string CreatedByName,
    DateTimeOffset? ExpiresAt,
    DateTimeOffset? LastUsedAt,
    DateTimeOffset? RevokedAt,
    string Status,
    DateTimeOffset CreatedAt);

/// <summary>
/// Phản hồi <c>201 Created</c> khi tạo token — <b>nơi duy nhất</b> trong toàn bộ API trả về
/// <see cref="PlainToken"/>. Cùng kèm <see cref="EndpointUrl"/> để Web UI dựng JSON config 1-click.
/// </summary>
public sealed record CreateMcpTokenResponse(
    McpTokenResponse Token,
    string PlainToken,
    string EndpointUrl);

/// <summary>Danh sách token của workspace kèm địa chỉ endpoint công khai và cờ bật/tắt toàn cục.</summary>
public sealed record McpTokenListResponse(
    string EndpointUrl,
    bool Enabled,
    IReadOnlyList<McpTokenResponse> Tokens);
