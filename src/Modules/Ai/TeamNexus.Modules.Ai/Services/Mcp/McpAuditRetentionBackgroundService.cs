using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using TeamNexus.Modules.Ai.Options;

namespace TeamNexus.Modules.Ai.Services.Mcp;

/// <summary>
/// <see cref="BackgroundService"/> mỏng chỉ quyết định KHI NÀO gọi <see cref="McpAuditRetentionRunner"/>
/// (Giai đoạn 16.1 §3.4). Toàn bộ quy tắc dọn nằm trong runner scoped để test gọi trực tiếp được.
/// <para>
/// Mọi exception đều bị nuốt + log warning: một exception không bắt trong <see cref="BackgroundService"/>
/// sẽ làm dừng cả host (bài học <c>ObserverBackgroundService</c>).
/// </para>
/// </summary>
public sealed class McpAuditRetentionBackgroundService : BackgroundService
{
    private readonly IServiceScopeFactory _scopeFactory;
    private readonly McpOptions _options;
    private readonly ILogger<McpAuditRetentionBackgroundService> _logger;

    public McpAuditRetentionBackgroundService(
        IServiceScopeFactory scopeFactory,
        IOptions<McpOptions> options,
        ILogger<McpAuditRetentionBackgroundService> logger)
    {
        _scopeFactory = scopeFactory;
        _options = options.Value;
        _logger = logger;
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        var effective = _options.Effective;

        // Delay khởi động: test host ghim giá trị rất lớn để sweep không đua với assertion, và trên
        // production nó tránh tranh tài nguyên với migration/first requests.
        if (effective.AuditRetentionStartupDelay > TimeSpan.Zero)
        {
            try
            {
                await Task.Delay(effective.AuditRetentionStartupDelay, stoppingToken);
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
            {
                return;
            }
        }

        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                using var scope = _scopeFactory.CreateScope();
                var runner = scope.ServiceProvider.GetRequiredService<McpAuditRetentionRunner>();
                await runner.PurgeExpiredAsync(ct: stoppingToken);
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
            {
                break;
            }
            catch (Exception ex)
            {
                _logger.LogWarning(ex, "McpAuditRetentionBackgroundService gặp lỗi khi dọn nhật ký MCP.");
            }

            try
            {
                await Task.Delay(effective.AuditRetentionInterval, stoppingToken);
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
            {
                break;
            }
        }
    }
}
