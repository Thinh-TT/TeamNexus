using Microsoft.Extensions.Logging;
using ModelContextProtocol;
using TeamNexus.Modules.Ai.Services.Knowledge;
using TeamNexus.Modules.Board.Services;
using TeamNexus.Persistence.Data.Entities;

namespace TeamNexus.Modules.Ai.Services.Mcp;

/// <summary>
/// Vỏ bọc duy nhất cho mọi entry point MCP (tool / resource / prompt) — Giai đoạn 16.2 §T16.2.1 bước 4.
/// <para>
/// <b>Ba việc, một nơi:</b>
/// <list type="number">
///   <item>Đổi lỗi miền (<see cref="BoardModuleException"/>, lỗi provider) thành <see cref="McpException"/>
///   với thông điệp tiếng Việt sạch — SDK trả <c>IsError = true</c> chỉ với message, không bao giờ lộ
///   stack trace nội bộ.</item>
///   <item>Đánh dấu trạng thái nghiệp vụ (<see cref="McpInvocationContext.OutcomeStatus"/>) TRƯỚC khi ném,
///   để <c>mcp_audit_logs</c> ghi đúng "Denied"/"InvalidRequest"/"Failed" thay vì "Succeeded" (lỗi tool
///   trong MCP vẫn là HTTP 200).</item>
///   <item>Giữ nguyên <see cref="McpException"/> do tool tự ném (validate tham số) và
///   <see cref="OperationCanceledException"/> (client ngắt kết nối).</item>
/// </list>
/// </para>
/// </summary>
public static class McpToolRunner
{
    /// <summary>Tên logger dùng chung cho mọi entry point MCP (tool name nằm trong message).</summary>
    public const string LoggerCategory = "TeamNexus.Mcp";

    public static async Task<T> RunAsync<T>(
        McpInvocationContext context,
        string entryName,
        ILoggerFactory loggerFactory,
        CancellationToken cancellationToken,
        Func<CancellationToken, Task<T>> body)
    {
        var logger = loggerFactory.CreateLogger(LoggerCategory);

        try
        {
            return await body(cancellationToken);
        }
        catch (McpException)
        {
            // Giai đoạn 16.3: một tool tự ném `McpException` nghĩa là server ĐÃ TỪ CHỐI tham số/ngữ cảnh
            // (tham chiếu không tồn tại, priority sai, vượt quota/cap…). SDK trả HTTP 200 + IsError, nên nếu
            // không đánh dấu ở đây thì nhật ký sẽ ghi "Succeeded" cho một lượt gọi thất bại — bảng Audit
            // Logs trên Web UI sẽ nói dối. `??=` để mã cụ thể do tool đặt (ScopeDenied, AgentQuotaExceeded,
            // ProposalCapReached…) không bị ghi đè.
            context.OutcomeStatus ??= McpAuditStatus.InvalidRequest;
            context.LastErrorCode ??= "InvalidRequest";
            throw;
        }
        catch (OperationCanceledException)
        {
            throw;
        }
        catch (BoardModuleException ex)
        {
            var (status, code) = MapDomainStatus(ex.StatusCode);
            context.Fail(status, context.LastErrorCode ?? code);

            // Thông điệp domain đã là tiếng Việt hướng người dùng — an toàn để chuyển nguyên văn cho client.
            logger.LogInformation(
                "MCP {Entry} bị từ chối: {Status}/{Code} — {Message}",
                entryName,
                status,
                context.LastErrorCode,
                ex.Message);

            throw new McpException(ex.Message);
        }
        catch (EmbeddingProviderException ex)
        {
            context.Fail(McpAuditStatus.Failed, "ProviderError");
            logger.LogWarning(ex, "MCP {Entry}: embedding provider thất bại.", entryName);

            throw new McpException("Dịch vụ nhúng tri thức tạm không khả dụng. Vui lòng thử lại sau.");
        }
        catch (Exception ex)
        {
            context.Fail(McpAuditStatus.Failed, "InternalError");
            logger.LogError(ex, "MCP {Entry} gặp lỗi không xác định.", entryName);

            // Không bao giờ trả message/stack của exception gốc ra ngoài: nó có thể chứa connection
            // string, đường dẫn nội bộ hoặc tên bảng.
            throw new McpException("Đã xảy ra lỗi khi xử lý yêu cầu MCP. Vui lòng thử lại sau.");
        }
    }

    private static (McpAuditStatus Status, string Code) MapDomainStatus(int statusCode) => statusCode switch
    {
        401 => (McpAuditStatus.Denied, "Unauthenticated"),
        403 => (McpAuditStatus.Denied, "Forbidden"),
        404 => (McpAuditStatus.InvalidRequest, "NotFound"),
        429 => (McpAuditStatus.Failed, "QuotaExceeded"),
        502 => (McpAuditStatus.Failed, "ProviderError"),
        503 => (McpAuditStatus.Failed, "FeatureDisabled"),
        >= 500 => (McpAuditStatus.Failed, "ServerError"),
        _ => (McpAuditStatus.InvalidRequest, "InvalidRequest"),
    };
}
