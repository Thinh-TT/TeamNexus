using System.Text.Json.Nodes;
using Microsoft.Extensions.DependencyInjection;
using ModelContextProtocol.Protocol;
using ModelContextProtocol.Server;

namespace TeamNexus.Modules.Ai.Services.Mcp;

/// <summary>
/// Cross-cutting instrumentation cho host MCP (Giai đoạn 16.2 §T16.2.1 bước 3).
/// <para>
/// <b>Vì sao là message filter của SDK chứ không phải từng tool tự ghi nhật ký:</b> một lượt gọi
/// <c>tools/call</c> cần được ghi <c>rpc_method</c> + <c>target_name</c> chính xác như nhau dù đi vào tool
/// nào, và một tool mới ở Sub-phase 16.3 không được phép "quên" ghi vết. Filter đọc JSON-RPC message
/// trước khi handler chạy, nạp vào <see cref="McpInvocationContext"/> (scoped theo HTTP request), rồi
/// <c>McpBearerAuthMiddleware</c> — nơi DUY NHẤT ghi <c>mcp_audit_logs</c> — đọc lại các giá trị đó.
/// </para>
/// <para>
/// <b>Không ném bao giờ.</b> Đây là instrumentation: một <c>params</c> lạ (client khác phiên bản, field
/// không phải string) chỉ làm <c>target_name</c> thành null, tuyệt đối không được biến một lượt gọi hợp lệ
/// thành lỗi.
/// </para>
/// </summary>
public static class McpServerInstrumentation
{
    /// <summary>
    /// Filter cho mọi JSON-RPC message đi vào server. Đăng ký ở
    /// <c>McpServerOptions.Filters.Message.IncomingFilters</c>.
    /// </summary>
    public static McpMessageHandler AuditMessageFilter(McpMessageHandler next)
        => async (context, cancellationToken) =>
        {
            var invocation = context.Services?.GetService<McpInvocationContext>();

            if (invocation is not null && context.JsonRpcMessage is JsonRpcRequest request)
            {
                invocation.RpcMethod = string.IsNullOrWhiteSpace(request.Method) ? "http" : request.Method;
                invocation.TargetName = ExtractTarget(request.Method, request.Params);
            }

            await next(context, cancellationToken);
        };

    /// <summary>
    /// Tên đích của lượt gọi: tool name, resource URI hoặc prompt name. Chỉ những method có khái niệm
    /// "đích" mới trả giá trị; <c>tools/list</c>/<c>initialize</c> trả <c>null</c>.
    /// </summary>
    internal static string? ExtractTarget(string? method, JsonNode? parameters)
    {
        try
        {
            return method switch
            {
                "tools/call" => parameters?["name"]?.GetValue<string>(),
                "prompts/get" => parameters?["name"]?.GetValue<string>(),
                "resources/read" or "resources/subscribe" or "resources/unsubscribe"
                    => parameters?["uri"]?.GetValue<string>(),
                _ => null,
            };
        }
        catch (Exception)
        {
            // `params` là dữ liệu từ client: sai kiểu/không phải object là chuyện bình thường ở một
            // endpoint công khai. Ghi vết mất target còn hơn làm hỏng lượt gọi.
            return null;
        }
    }
}
