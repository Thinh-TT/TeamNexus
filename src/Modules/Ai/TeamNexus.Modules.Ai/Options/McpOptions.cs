namespace TeamNexus.Modules.Ai.Options;

/// <summary>
/// Cấu hình Stateless MCP Server (section <c>"Mcp"</c> trong appsettings / biến môi trường), theo đúng
/// pattern <c>IntegrationsOptions</c>/<c>AiChatOptions</c>: POCO thuần, bind từ cấu hình, không validate
/// cứng lúc khởi động (thiếu section ⇒ dùng giá trị mặc định đã tài liệu hoá) và mọi giá trị đọc qua bộ
/// <c>Effective*</c> đã clamp.
/// <para>
/// <b>Vì sao cần <see cref="AuditRetentionIntervalMinutes"/> và
/// <see cref="AuditRetentionStartupDelaySeconds"/> ngoài đặc tả §7.1:</b> tiến trình dọn dẹp
/// <c>McpAuditRetentionBackgroundService</c> cần một lịch chạy, và test host phải ghim được độ trễ khởi
/// động để không đua với assertion (đúng tiền lệ <c>Digest:StartupDelaySeconds</c> /
/// <c>Integrations:Outbox:StartupDelaySeconds</c>).
/// </para>
/// </summary>
public sealed class McpOptions
{
    public const string SectionName = "Mcp";

    /// <summary>
    /// Công tắc toàn cục của <c>/mcp</c>. <c>false</c> ⇒ mọi request trả <b>503</b> trước khi chạm DB
    /// (cùng khuôn mẫu với <c>Agent:Enabled</c>, <c>AiChat:Enabled</c>).
    /// </summary>
    public bool Enabled { get; set; } = true;

    /// <summary>URL hiển thị trên Web UI và trong JSON config 1-click cho các AI IDE.</summary>
    public string PublicEndpointUrl { get; set; } = "https://api.teamnexus.cloud/mcp";

    /// <summary>Giới hạn body đầu vào của <c>POST /mcp</c>; vượt ngưỡng ⇒ <c>413</c>. Clamp 1 KiB..1 MiB.</summary>
    public int MaxRequestBodyBytes { get; set; } = 131_072;

    /// <summary>Số lượt gọi tối đa mỗi phút trên mỗi <c>token_id</c>; vượt ⇒ <c>429</c>. Clamp 1..600.</summary>
    public int RateLimitPerMinute { get; set; } = 60;

    /// <summary>
    /// Số lượt <c>trigger_agent_run</c> tối đa mỗi giờ trên mỗi workspace (Guardrail của Sub-phase 16.3).
    /// Clamp 1..120.
    /// </summary>
    public int AgentTriggerPerHour { get; set; } = 10;

    /// <summary>
    /// Số đề xuất <c>Pending</c> nguồn MCP tối đa tồn tại đồng thời trong một workspace (Sub-phase 16.3).
    /// Clamp 1..200.
    /// </summary>
    public int MaxPendingProposalsPerWorkspace { get; set; } = 25;

    /// <summary>Cửa sổ lưu <c>mcp_audit_logs</c> (ngày). Clamp 1..3650.</summary>
    public int AuditRetentionDays { get; set; } = 90;

    /// <summary>
    /// Ngưỡng throttle cho <c>last_used_at</c>: chỉ ghi tối đa 1 lần mỗi ngần này giây, tránh khóa dòng
    /// DB khi client gọi nhiều tool liên tiếp. Clamp 0..3600.
    /// </summary>
    public int LastUsedThrottleSeconds { get; set; } = 60;

    /// <summary>Chu kỳ chạy của tiến trình dọn nhật ký MCP. Clamp 1..10080 phút (tối đa 7 ngày).</summary>
    public int AuditRetentionIntervalMinutes { get; set; } = 1440;

    /// <summary>Độ trễ trước lượt dọn đầu tiên; test host ghim 3600 để không đua với assertion.</summary>
    public int AuditRetentionStartupDelaySeconds { get; set; } = 300;

    public McpEffectiveOptions Effective => new(
        MaxRequestBodyBytes: Math.Clamp(MaxRequestBodyBytes, 1024, 1_048_576),
        RateLimitPerMinute: Math.Clamp(RateLimitPerMinute, 1, 600),
        AgentTriggerPerHour: Math.Clamp(AgentTriggerPerHour, 1, 120),
        MaxPendingProposalsPerWorkspace: Math.Clamp(MaxPendingProposalsPerWorkspace, 1, 200),
        AuditRetentionDays: Math.Clamp(AuditRetentionDays, 1, 3650),
        LastUsedThrottleSeconds: Math.Clamp(LastUsedThrottleSeconds, 0, 3600),
        AuditRetentionInterval: TimeSpan.FromMinutes(Math.Clamp(AuditRetentionIntervalMinutes, 1, 10_080)),
        AuditRetentionStartupDelay: TimeSpan.FromSeconds(
            Math.Clamp(AuditRetentionStartupDelaySeconds, 0, 86_400)));
}

/// <summary>Giá trị đã clamp mà middleware/service thực sự dùng (một record để test dựng inline được).</summary>
public sealed record McpEffectiveOptions(
    int MaxRequestBodyBytes,
    int RateLimitPerMinute,
    int AgentTriggerPerHour,
    int MaxPendingProposalsPerWorkspace,
    int AuditRetentionDays,
    int LastUsedThrottleSeconds,
    TimeSpan AuditRetentionInterval,
    TimeSpan AuditRetentionStartupDelay);
