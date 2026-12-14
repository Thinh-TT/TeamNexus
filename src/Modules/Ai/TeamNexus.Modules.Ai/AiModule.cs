using System.Globalization;
using System.Net.Http;
using System.Threading.RateLimiting;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.AspNetCore.Routing;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using ModelContextProtocol.Protocol;
using TeamNexus.Modules.Ai.Endpoints;
using TeamNexus.Modules.Ai.Options;
using TeamNexus.Modules.Ai.Services;
using TeamNexus.Modules.Ai.Services.Agent;
using TeamNexus.Modules.Ai.Services.Agent.Agents;
using TeamNexus.Modules.Ai.Services.AgentChat;
using TeamNexus.Modules.Ai.Services.Appliers;
using TeamNexus.Modules.Ai.Services.Email;
using TeamNexus.Modules.Ai.Services.Integrations;
using TeamNexus.Modules.Ai.Services.Jev;
using TeamNexus.Modules.Ai.Services.Jev.Local;
using TeamNexus.Modules.Ai.Services.Knowledge;
using TeamNexus.Modules.Ai.Services.Mcp;
using TeamNexus.Modules.Board.Endpoints;
using TeamNexus.Modules.Board.Services;
using TeamNexus.Shared.Endpoints;

namespace TeamNexus.Modules.Ai;

/// <summary>
/// DI registration entry point for the Ai module (modular monolith pattern, Phase 3).
/// <para>
/// §1: <see cref="DeepSeekOptions"/>, the named <see cref="HttpClientName"/> HttpClient and the
/// endpoint filters reused from Board/Shared. §2: <see cref="IAiProvider"/> + its two
/// implementations (DeepSeek / Fake). The Smart Setup service and endpoint follow in §4;
/// <see cref="MapAiModuleEndpoints"/> already exists as the extension point they hook into,
/// so Program.cs never has to change again.
/// </para>
/// </summary>
public static class AiModule
{
    /// <summary>Name of the <see cref="IHttpClientFactory"/> client used for DeepSeek calls.</summary>
    public const string HttpClientName = "DeepSeek";

    /// <summary>Name of the <see cref="IHttpClientFactory"/> client used for Tavily web search (Phase 7 §4.3).</summary>
    public const string TavilyHttpClientName = "Tavily";

    /// <summary>Name of the <see cref="IHttpClientFactory"/> client used for Resend email (Phase 11 §2).</summary>
    public const string EmailHttpClientName = "Resend";

    /// <summary>
    /// Name of the <see cref="IHttpClientFactory"/> client used for Jev decisions (Giai đoạn 14.7 §A1).
    /// Separate from <see cref="HttpClientName"/> on purpose: Jev has its own host, its own (much shorter)
    /// timeout and a different route, so sharing the DeepSeek client would couple two unrelated budgets.
    /// </summary>
    public const string JevHttpClientName = "Jev";

    /// <summary>Name of the <see cref="IHttpClientFactory"/> client used for outbound Slack/Discord webhooks (Phase 15.2).</summary>
    public const string ExternalWebhookHttpClientName = "ExternalWebhookClient";

    public static IServiceCollection AddAiModule(
        this IServiceCollection services,
        IConfiguration configuration)
    {
        // ---- Options (Phase 3 §1.1) -----------------------------------------
        // Không ValidateOnStart: cho phép dev chạy khi chưa có DeepSeek:ApiKey.
        services.AddOptions<DeepSeekOptions>()
            .Bind(configuration.GetSection(DeepSeekOptions.SectionName));

        // ---- HTTP client (Phase 3 §1.2) -------------------------------------
        // Named client (không phải typed client) vì IAiProvider được đăng ký theo
        // cấu hình ở §2 (Fake vs DeepSeek) — tránh lệch lifetime giữa typed client
        // (transient) và đăng ký tường minh. Timeout lấy từ cấu hình ngay tại đây
        // để §2 chỉ việc IHttpClientFactory.CreateClient(AiModule.HttpClientName).
        services.AddHttpClient(HttpClientName, (provider, client) =>
        {
            var options = provider.GetRequiredService<IOptions<DeepSeekOptions>>().Value;
            client.Timeout = options.Timeout;
        });

        // ---- AI provider (Phase 3 §2) ---------------------------------------
        // Chọn theo cấu hình: chưa có key → FakeAiProvider (dev offline, không tốn phí);
        // có key → DeepSeekAiProvider. Provider là stateless transport nên dùng singleton;
        // §4 SmartSetupService (scoped) phụ thuộc singleton là hợp lệ.
        services.AddSingleton<IAiProvider>(provider =>
        {
            var options = provider.GetRequiredService<IOptions<DeepSeekOptions>>().Value;

            return options.HasApiKey
                ? ActivatorUtilities.CreateInstance<DeepSeekAiProvider>(provider)
                : ActivatorUtilities.CreateInstance<FakeAiProvider>(provider);
        });

        // ---- Jev decision client (Giai đoạn 14.7 §A1) ---------------------------
        // Jev is TypeSafe's System One model, reached through OpenRouter's Decisions API. It is NOT reachable
        // over /chat/completions, so it gets its own options section, its own named HttpClient and its own
        // port — see the remarks on IJevDecisionProvider for why it is not a fourth method on IAiProvider.
        //
        // The same HasApiKey switch as every other provider: no key ⇒ FakeJevDecisionProvider, so a fresh
        // clone, a dev machine and the CI run all exercise the whole Jev pipeline offline at zero cost.
        services.AddOptions<JevOptions>()
            .Bind(configuration.GetSection(JevOptions.SectionName));

        services.AddHttpClient(JevHttpClientName, (provider, client) =>
        {
            var options = provider.GetRequiredService<IOptions<JevOptions>>().Value;
            client.Timeout = options.Timeout;
        });

        // Giai đoạn 15.6: self-hosted ONNX student inference engine & Model Cascading decorator.
        // Default mode remains `Cloud` so existing deployments and tests keep 100% identical behaviour until
        // operators explicitly switch `Jev:ProviderMode` to `Cascade` or `LocalOnly`.
        services.AddSingleton<ILocalStudentInferenceEngine, OnnxLocalStudentInferenceEngine>();
        services.AddSingleton<LocalStudentDecisionProvider>();

        services.AddSingleton<IJevDecisionProvider>(provider =>
        {
            var options = provider.GetRequiredService<IOptions<JevOptions>>().Value;

            IJevDecisionProvider remoteProvider = options.HasApiKey
                ? ActivatorUtilities.CreateInstance<JevDecisionHttpProvider>(provider)
                : ActivatorUtilities.CreateInstance<FakeJevDecisionProvider>(provider);

            return options.EffectiveProviderMode switch
            {
                JevProviderModes.LocalOnly => provider.GetRequiredService<LocalStudentDecisionProvider>(),
                JevProviderModes.Cascade => new CascadingJevDecisionProvider(
                    provider.GetRequiredService<LocalStudentDecisionProvider>(),
                    remoteProvider,
                    provider.GetRequiredService<IOptions<JevOptions>>(),
                    provider.GetRequiredService<ILogger<CascadingJevDecisionProvider>>()),
                _ => remoteProvider,
            };
        });

        // Singleton for the same reason the providers are: it holds only configuration, a stateless
        // transport and the clock (TimeProvider is registered by AddBoardModule, which runs first).
        services.AddSingleton<IJevDecisionService, JevDecisionService>();

        // Giai đoạn 14.7 §A3/§A4: the seam that turns a workspace's stored taxonomy, skills and load into the
        // typed state/questions Jev needs, and maps its opaque labels back onto real rows. Scoped because it
        // reads the database.
        services.AddMemoryCache();
        services.AddScoped<ITaskTriageService, TaskTriageService>();

        // ---- Smart Setup service (Phase 3 §3.2/§4) ---------------------------
        // Registered here so the endpoint (and its filters) can resolve it; the generation
        // logic lands in §4.3.
        services.AddScoped<ISmartSetupService, SmartSetupService>();

        // ---- Accountability Layer (Phase 4 §2) -------------------------------
        // AiActionService is the single gateway for AI write actions; every action type plugs in
        // through its own IAiActionApplier (adding one = one class + one registration line).
        services.AddScoped<IAiActionService, AiActionService>();
        services.AddScoped<IAiActionApplier, CreateSubtasksApplier>();

        // ---- Activity log (Phase 5 §2) ---------------------------------------
        // Real adapter for the port declared by the Board module (which registers a no-op
        // default). This line must stay AFTER AddBoardModule in Program.cs to win the resolve.
        services.AddScoped<IActivityLogWriter, ActivityLogWriter>();
        // ---- AI Observer (Phase 5 §5.4) --------------------------------------
        // Options are bound here (the POCO itself lives in §3); the notification writer and the
        // scan service are scoped, and the periodic driver is a hosted service so it starts with
        // the host. ObserverBackgroundService only needs IServiceScopeFactory, so scoped services
        // resolve inside its own scope (no captive dependency).
        services.AddOptions<ObserverOptions>()
            .Bind(configuration.GetSection(ObserverOptions.SectionName));
        services.AddScoped<INotificationService, NotificationService>();

        // Outbound alert seam (Phase 14.5 A1.2). Registered BEFORE any transport exists on purpose: the
        // three notification write paths (Observer · agent · member) now already funnel through it, so
        // Phase 15 adds one implementation here and edits no producer. NoOp is the intended production
        // default — with no transport configured, the in-app notification is the whole feature.
        // Phase 15.2: the real transport replaces the NoOp default — a transactional outbox that stays silent
        // (zero DB writes) for workspaces with no active webhook endpoint.
        services.AddOptions<IntegrationsOptions>()
            .Bind(configuration.GetSection(IntegrationsOptions.SectionName));

        // No redirects (an SSRF vector) and a short timeout; the URL is also re-validated before every send.
        services.AddHttpClient(ExternalWebhookHttpClientName, (provider, client) =>
        {
            var options = provider.GetRequiredService<IOptions<IntegrationsOptions>>().Value;
            client.Timeout = options.Outbox.EffectiveTimeout;
        }).ConfigurePrimaryHttpMessageHandler(() => new HttpClientHandler { AllowAutoRedirect = false });

        services.AddSingleton<IExternalAlertSink, WebhookOutboxExternalAlertSink>();
        services.AddScoped<WebhookOutboxRunner>();
        services.AddHostedService<WebhookOutboxDispatcher>();
        services.AddScoped<IWorkspaceWebhookService, WorkspaceWebhookService>();

        // ---- GitHub Webhook & PR automation (Phase 15.3) -----------------------
        services.AddSingleton<IGitHubSecretProtector, GitHubSecretProtector>();
        services.AddSingleton<IGitHubSignatureValidator, GitHubSignatureValidator>();
        services.AddSingleton<TaskKeyParser>();
        services.AddScoped<IWorkspaceGitHubIntegrationService, WorkspaceGitHubIntegrationService>();
        services.AddScoped<IGitHubWebhookService, GitHubWebhookService>();
        services.AddScoped<IAiActionApplier, GitHubPrMoveTaskApplier>();
        services.AddScoped<IAiActionApplier, GitHubIssueCreateTaskApplier>();

        // User-facing alerts (Phase 11 §6.4): Board declares the port + a no-op default, this line
        // overrides it — the same ordering rule as IEmailGateway/IActivityLogWriter above.
        services.AddScoped<INotificationWriter, NotificationWriter>();
        services.AddScoped<IObserverService, ObserverService>();
        services.AddHostedService<ObserverBackgroundService>();

        // Giai đoạn 14.7 §A5 Phần B: the Observer's proactive recovery plan. Registered next to every other
        // applier so AiActionService stays the single gateway — one class + one line is the whole cost.
        // It depends on CreateSubtasksApplier to delegate the SplitSubtasks kind, so that registration must
        // already be present (it is, from Phase 4 at the top of this method).
        services.AddScoped<CreateSubtasksApplier>();
        services.AddScoped<IAiActionApplier, RecoveryPlanApplier>();

        // ---- Transactional email (Phase 11 §2) --------------------------------
        // Same switch shape as DeepSeek/Tavily: no key ⇒ the offline NullEmailSender, so invitations
        // and quick emails stay fully exercisable in dev and CI can never send real mail.
        services.AddOptions<EmailOptions>()
            .Bind(configuration.GetSection(EmailOptions.SectionName));

        services.AddHttpClient(EmailHttpClientName, (provider, client) =>
        {
            var options = provider.GetRequiredService<IOptions<EmailOptions>>().Value;
            client.Timeout = options.Timeout;
        });

        services.AddScoped<IEmailSender>(provider =>
        {
            var options = provider.GetRequiredService<IOptions<EmailOptions>>().Value;

            return options.HasApiKey
                ? ActivatorUtilities.CreateInstance<ResendEmailSender>(provider)
                : ActivatorUtilities.CreateInstance<NullEmailSender>(provider);
        });

        // The one gateway every transactional email goes through (audit row + per-workspace quota).
        services.AddScoped<IEmailDispatcher, EmailDispatcher>();

        // ---- Daily digest (Phase 13 §3.3) --------------------------------------
        // The digest is the only feature here that mails people unprompted, so it ships switched OFF
        // (DigestOptions.Enabled defaults to false): turning it on is one explicit setting in production,
        // and a fresh clone / a test run / CI can never send mail by accident.
        services.AddOptions<DigestOptions>()
            .Bind(configuration.GetSection(DigestOptions.SectionName));

        // Renders the digest and hands it to the one dispatcher that owns the email_messages audit row.
        services.AddScoped<IDigestGateway, DigestGateway>();

        // The pass itself is a scoped service so a test can run it directly — no timer, no waiting.
        services.AddScoped<IDailyDigestRunner, DailyDigestRunner>();

        // ... and the hosted service only decides WHEN to ask for it.
        services.AddHostedService<DailyDigestBackgroundService>();

        // Board's email port (Phase 11 §2, decision D9): Board declares + registers NullEmailGateway,
        // and this line — which MUST stay after AddBoardModule in Program.cs — overrides it, exactly
        // like IActivityLogWriter and IAiAgentResolver above.
        services.AddScoped<IEmailGateway, EmailGateway>();

        // Board's invitation settings (accept-link base URL + lifetime) are owned by the Email
        // section, so Ai supplies them too — same override rule.
        services.AddScoped(provider =>
        {
            var email = provider.GetRequiredService<IOptions<EmailOptions>>().Value;

            return new WorkspaceEmailOptions
            {
                MaxRecipientsPerQuickEmail = email.MaxRecipientsPerQuickEmail,
                MaxEmailsPerHourPerWorkspace = email.MaxEmailsPerHourPerWorkspace,
            };
        });

        services.AddScoped(provider =>
        {
            var email = provider.GetRequiredService<IOptions<EmailOptions>>().Value;
            var frontend = provider.GetRequiredService<IConfiguration>().GetSection("Frontend:BaseUrl").Value;

            return new InvitationSettings
            {
                FrontendBaseUrl = string.IsNullOrWhiteSpace(frontend)
                    ? "http://localhost:5173"
                    : frontend,
                InvitationExpiryDays = email.InvitationExpiryDays,
            };
        });

        // ---- AI Agent Executor (Phase 7 §4.11) -------------------------------
        // §4.11 registers the agent's options, transports, tools, orchestrator and reaper here so
        // Program.cs never changes again (it already calls AddAiModule + MapAiModuleEndpoints).
        services.AddOptions<AgentOptions>()
            .Bind(configuration.GetSection(AgentOptions.SectionName));
        services.AddOptions<TavilyOptions>()
            .Bind(configuration.GetSection(TavilyOptions.SectionName));

        // Separate named client: Tavily has its own host, timeout and (optional) auth header.
        services.AddHttpClient(TavilyHttpClientName, (provider, client) =>
        {
            var options = provider.GetRequiredService<IOptions<TavilyOptions>>().Value;
            client.Timeout = options.Timeout;
        });

        // Function-calling port: the same HasApiKey switch as IAiProvider. Registered separately, so
        // the two interfaces get two instances — acceptable because both providers are stateless
        // transports (the FakeAiProvider scenario is derived from the message history, not from state).
        services.AddSingleton<IAiToolCallingProvider>(provider =>
        {
            var options = provider.GetRequiredService<IOptions<DeepSeekOptions>>().Value;

            return options.HasApiKey
                ? ActivatorUtilities.CreateInstance<DeepSeekAiProvider>(provider)
                : ActivatorUtilities.CreateInstance<FakeAiProvider>(provider);
        });

        // Web search: real Tavily when a key is configured, offline sample results otherwise.
        services.AddSingleton<IWebSearchProvider>(provider =>
        {
            var options = provider.GetRequiredService<IOptions<TavilyOptions>>().Value;

            return options.HasApiKey
                ? ActivatorUtilities.CreateInstance<TavilyWebSearchProvider>(provider)
                : ActivatorUtilities.CreateInstance<FakeWebSearchProvider>(provider);
        });

        // ---- AI Task Chat (Phase 14 §2.1) ---------------------------------------
        // The chat is the only feature in this module that spends tokens on a user's free-form question,
        // so its budget lives in its own section (`AiChat`) instead of borrowing `DeepSeek:MaxTokens`
        // from Smart Setup. `Enabled` defaults to true (unlike the digest): the feature is user-initiated
        // and cannot mail anyone, so "off by default" would only make it look broken.
        services.AddOptions<AiChatOptions>()
            .Bind(configuration.GetSection(AiChatOptions.SectionName));

        // Third port over the same switch as IAiProvider/IAiToolCallingProvider. Registered separately
        // for the same reason those two are: the three shapes genuinely differ, and adding a member to
        // IAiProvider would force every implementation and test double to change at once.
        services.AddSingleton<IAiStreamingProvider>(provider =>
        {
            var options = provider.GetRequiredService<IOptions<DeepSeekOptions>>().Value;

            return options.HasApiKey
                ? ActivatorUtilities.CreateInstance<DeepSeekAiProvider>(provider)
                : ActivatorUtilities.CreateInstance<FakeAiProvider>(provider);
        });

        // Fourth port (Phase 17): streaming + OpenAI-compatible tool calling for Unified Agent Chat.
        services.AddSingleton<IAiToolStreamingProvider>(provider =>
        {
            var options = provider.GetRequiredService<IOptions<DeepSeekOptions>>().Value;

            return options.HasApiKey
                ? ActivatorUtilities.CreateInstance<DeepSeekAiProvider>(provider)
                : ActivatorUtilities.CreateInstance<FakeAiProvider>(provider);
        });

        services.AddScoped<IAiChatService, AiChatService>();

        // ---- AI Board Template (Phase 14 §4, decision D12) ----------------------
        // A third shape of "AI proposes, a human approves": one board + its columns + its starter tasks.
        // The applier is registered next to the others so AiActionService stays the single gateway (one
        // class + one line is the whole cost of a new AI write action).
        services.AddScoped<IBoardTemplateService, BoardTemplateService>();
        services.AddScoped<IAiActionApplier, CreateBoardFromTemplateApplier>();

        // ---- AI Agent Chat (Phase 14.5 §B) --------------------------------------
        // The board-scoped chat reuses the Phase 14 streaming port and SSE frame writer, but keeps its
        // OWN budget section: it deliberately carries 2-3x the context (up to AgentChat:MaxAttachedTasks
        // tasks plus a longer conversation), and widening `AiChat` would silently loosen the task chat's
        // ceiling too. `Enabled` follows the chat precedent (default true, 503 when false).
        services.AddOptions<AgentChatOptions>()
            .Bind(configuration.GetSection(AgentChatOptions.SectionName));

        services.AddScoped<IAgentChatService, AgentChatService>();

        // Phase 17: Unified Multi-Scope Rovo-Style AI Agent Chat (Global / Workspace / Board)
        services.AddScoped<GlobalPortfolioReader>();
        services.AddScoped<UnifiedChatToolExecutor>();
        services.AddScoped<IUnifiedAgentChatService, UnifiedAgentChatService>();

        // The two new AI write actions of this phase. Registered next to every other applier so
        // AiActionService stays the single gateway — one class + one line is the whole cost (D-per-phase
        // rule since Phase 4).
        services.AddScoped<IAiActionApplier, UpdateTaskFieldsApplier>();
        services.AddScoped<IAiActionApplier, MoveTaskToColumnApplier>();

        // Transcript retention. Scoped + directly callable from a test (the DailyDigestRunner precedent)
        // rather than a second hosted service: the sweep is idempotent and batch-bounded, so hooking it
        // onto an existing tick is enough and one fewer background timer cannot misfire.
        services.AddScoped<AgentChatRetentionRunner>();

        // Agent identity port (Phase 7 D7): Board declares it + registers NullAiAgentResolver, and this
        // line — which MUST stay after AddBoardModule in Program.cs — overrides it, exactly like
        // IActivityLogWriter above.
        services.AddScoped<IAiAgentResolver, WorkspaceAiAgentResolver>();

        // Tool whitelist: one registration per tool + the dispatcher.
        services.AddScoped<IAgentTool, SearchSystemDataTool>();
        services.AddScoped<IAgentTool, WebSearchTool>();
        services.AddScoped<IAgentTool, DraftOutputTool>();
        services.AddScoped<IAgentTool, RequestClarificationTool>();

        // Giai đoạn 14.7 Track B §B2: three more tools on the SAME budget. The registry counts calls against
        // Agent:MaxToolCalls/RunTimeoutSeconds/MaxRunTokens/MaxRunLlmCalls, none of which this widens — there is
        // a test asserting exactly that, because "one more tool" is how a cost ceiling quietly moves.
        services.AddScoped<IAgentTool, InspectMemberWorkloadTool>();
        services.AddScoped<IAgentTool, MatchSkillsTool>();
        services.AddScoped<IAgentTool, ValidateAcceptanceCriteriaTool>();

        services.AddScoped<IAgentToolRegistry, AgentToolRegistry>();

        // The single "how loaded is each member" query shared by §A4 dispatching and the
        // InspectMemberWorkload tool. Scoped because it reads the database.
        services.AddScoped<IMemberWorkloadReader, MemberWorkloadReader>();

        // Agent output → Accountability Layer, and the two appliers that apply it once approved.
        services.AddScoped<IAgentOutputService, AgentOutputService>();
        services.AddScoped<IAiActionApplier, PostCommentApplier>();
        services.AddScoped<IAiActionApplier, PostAttachmentApplier>();

        // Orchestrator: registered as the concrete type too, because the background scope resolves it
        // directly to acquire the per-task advisory lock on that scope's own connection.
        services.AddScoped<AgentRunOrchestrator>();
        services.AddScoped<IAgentRunService>(provider => provider.GetRequiredService<AgentRunOrchestrator>());
        services.AddScoped<IAgentAttachmentService, AgentAttachmentService>();

        // Singleton: the cancellation/reservation table must be shared by every request scope, and the
        // reaper must run even when Agent:Enabled is false.
        services.AddSingleton<AgentRunCancellationRegistry>();

        // Phase 14.5: the sweep is a scoped type and the hosted service only triggers it, so the reaping
        // rules can be exercised directly by a test instead of by waiting for a BackgroundService to wake up.
        services.AddScoped<AgentRunReaperRunner>();
        services.AddHostedService<AgentRunReaper>();

        // ---- Workspace RAG / semantic knowledge base (Giai đoạn 14.7 Track B §B3) ------------------
        // Embeddings live in their OWN section, deliberately separate from `Jev`: a different endpoint
        // (/api/v1/embeddings vs the Decisions surface) and a provider that need not be OpenRouter at all.
        // `Enabled` defaults to false, so a fresh clone, CI and a dev machine never spend money on embedding.
        //
        // Dimensions is validated because the schema pins the column at vector(1536): a mismatch would fail on
        // every insert with a provider-side error, so failing fast at boot is the only useful behaviour.
        services.AddOptions<EmbeddingOptions>()
            .Bind(configuration.GetSection(EmbeddingOptions.SectionName))
            .Validate(
                options => options.Dimensions == EmbeddingOptions.SchemaDimension,
                $"Embeddings:Dimensions phải bằng {EmbeddingOptions.SchemaDimension} (số chiều của cột vector "
                + "trong schema). Đổi model embedding sang số chiều khác cần migration ALTER COLUMN + re-embed "
                + "toàn bộ.")
            .ValidateOnStart();

        services.AddHttpClient(KnowledgeBaseService.HttpClientName, (provider, client) =>
        {
            var options = provider.GetRequiredService<IOptions<EmbeddingOptions>>().Value;
            client.Timeout = options.Timeout;
        });

        // The same three-tier switch as DeepSeek/Jev/Tavily: no key ⇒ the deterministic offline provider, so the
        // whole RAG path is exercisable with zero network and zero cost.
        services.AddSingleton<IEmbeddingProvider>(provider =>
        {
            var options = provider.GetRequiredService<IOptions<EmbeddingOptions>>().Value;

            return options.HasApiKey
                ? ActivatorUtilities.CreateInstance<OpenRouterEmbeddingProvider>(provider)
                : ActivatorUtilities.CreateInstance<FakeEmbeddingProvider>(provider);
        });

        services.AddScoped<IKnowledgeBaseService, KnowledgeBaseService>();

        // The embedding pass is scoped and directly callable from a test (the DailyDigestRunner precedent); the
        // hosted service only decides WHEN to ask for it.
        services.AddScoped<IKnowledgeEmbeddingRunner, KnowledgeEmbeddingRunner>();
        services.AddHostedService<KnowledgeEmbeddingBackgroundService>();

        // Giai đoạn 14.7 Track B §B3 (the write path): registered next to every other applier so
        // AiActionService stays the single gateway — one class + one line is the whole cost of a new action.
        services.AddScoped<IAiActionApplier, CreateKnowledgeDocumentApplier>();

        // Board's knowledge port (declared + defaulted to "no knowledge" there). This line MUST stay after
        // AddBoardModule in Program.cs to win the resolve, exactly like IActivityLogWriter / IAiAgentResolver.
        services.AddScoped<IWorkspaceKnowledgeStore, WorkspaceKnowledgeStore>();

        // ---- Stateless MCP Server (Giai đoạn 16.1) ------------------------------
        // Endpoint `/mcp` có biên xác thực RIÊNG: Bearer tnx_mcp_... (hash SHA-256 trong DB), không bao
        // giờ fallback cookie, kèm Live Membership/Role check ở mỗi request. Nhánh quản trị token vẫn là
        // REST cookie + CSRF + Manager+ như mọi endpoint workspace khác.
        services.AddOptions<McpOptions>()
            .Bind(configuration.GetSection(McpOptions.SectionName));

        // ---- MCP host: Streamable HTTP stateless (Giai đoạn 16.2 §T16.2.1) -----------------------
        // Dispatcher JSON-RPC của SDK + 7 tool / 5 resource / 3 prompt của 16.2 (16.3 thêm 7 tool nữa).
        // `Stateless = true` là bất biến của phase: mỗi POST là một request độc lập dùng
        // HttpContext.RequestServices, không có Mcp-Session-Id và không có state trong RAM. Đây cũng là lý
        // do `McpInvocationContext` (scoped) nhìn thấy đúng workspace/token của request hiện tại.
        services.AddMcpServer(options =>
            {
                options.ServerInfo = new Implementation
                {
                    Name = "TeamNexus MCP Server",
                    Version = "1.0.0",
                };

                // Định hướng cho mọi AI client: định danh thân thiện TN-123 và bất biến "đề xuất phải được
                // Quản lý duyệt". Đặt ở initialize thay vì lặp lại trong từng tool description.
                options.ServerInstructions =
                    "TeamNexus là nền tảng quản lý công việc Kanban. Dùng mã thẻ dạng TN-123 (không phải UUID) "
                    + "khi tham chiếu công việc. Mọi thay đổi dữ liệu phải gửi qua các tool propose_* và sẽ ở "
                    + "trạng thái Pending cho tới khi Quản lý phê duyệt trên Web UI; token MCP không bao giờ tự "
                    + "duyệt hoặc tự hoàn tác. Không yêu cầu hay sử dụng email thành viên.";

                // Cross-cutting audit: filter này nạp rpc_method/target_name vào bối cảnh của request;
                // McpBearerAuthMiddleware ghi một dòng mcp_audit_logs cho mỗi lượt gọi HTTP.
                options.Filters.Message.IncomingFilters.Add(McpServerInstrumentation.AuditMessageFilter);
            })
            .WithHttpTransport(transport => transport.Stateless = true)
            .WithToolsFromAssembly(typeof(AiModule).Assembly)
            .WithResourcesFromAssembly(typeof(AiModule).Assembly)
            .WithPromptsFromAssembly(typeof(AiModule).Assembly);

        // Scoped per request: middleware nạp bối cảnh, các tool 16.2/16.3 đọc lại để kiểm tra scope/role.
        services.AddScoped<McpInvocationContext>();
        // Tầng đọc dùng chung cho tool + resource, và bộ phân giải TN-123/tên Bảng/Cột (scoped vì đọc DB).
        services.AddScoped<McpEntityResolver>();
        services.AddScoped<McpWorkspaceReader>();
        services.AddScoped<McpAuthValidator>();
        services.AddScoped<McpAuditWriter>();
        services.AddScoped<IWorkspaceMcpTokenService, WorkspaceMcpTokenService>();

        // The sweep itself is scoped and directly callable from a test; the hosted service only decides WHEN.
        services.AddScoped<McpAuditRetentionRunner>();
        services.AddHostedService<McpAuditRetentionBackgroundService>();

        // RateLimiter per-token (Giai đoạn 16.1 §3.3). Partition key is the token id the middleware just
        // validated, so every workspace token gets its own budget and an unauthenticated request can never
        // consume (or observe) somebody else's. Attribution for 429 is written to mcp_audit_logs by the
        // middleware after UseRateLimiter rejects; OnRejected below exists ONLY to guarantee `Retry-After`.
        services.AddRateLimiter(options =>
        {
            options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
            options.AddPolicy(McpProtocolEndpoints.RateLimitPolicyName, httpContext =>
            {
                var invocation = httpContext.RequestServices.GetService<McpInvocationContext>();
                if (invocation?.TokenId is not { } tokenId)
                {
                    // Still a real policy (not an exception path): a rejected/absent token proceeds without
                    // a partition instead of borrowing another token's budget.
                    return RateLimitPartition.GetNoLimiter("mcp-unauthenticated");
                }

                var effective = httpContext.RequestServices
                    .GetRequiredService<IOptions<McpOptions>>().Value.Effective;

                return RateLimitPartition.GetFixedWindowLimiter(
                    tokenId.ToString("N"),
                    _ => new FixedWindowRateLimiterOptions
                    {
                        PermitLimit = effective.RateLimitPerMinute,
                        Window = McpProtocolEndpoints.RateLimitWindow,
                        QueueLimit = 0,
                        AutoReplenishment = true,
                    });
            });

            // `Retry-After` là một phần của hợp đồng 429: thiếu nó, một AI client chỉ biết "bị chặn" mà
            // không biết chờ bao lâu rồi quay lại ngay và bị chặn tiếp. Middleware mặc định chỉ gắn header
            // khi lease cung cấp metadata; ở đây header được bảo đảm, với fallback = đúng một cửa sổ.
            options.OnRejected = (context, _) =>
            {
                if (context.Lease.TryGetMetadata(MetadataName.RetryAfter, out var retryAfter)
                    && retryAfter > TimeSpan.Zero)
                {
                    context.HttpContext.Response.Headers.RetryAfter =
                        ((int)Math.Ceiling(retryAfter.TotalSeconds)).ToString(CultureInfo.InvariantCulture);
                }
                else
                {
                    context.HttpContext.Response.Headers.RetryAfter =
                        ((int)McpProtocolEndpoints.RateLimitWindow.TotalSeconds)
                        .ToString(CultureInfo.InvariantCulture);
                }

                context.HttpContext.Response.StatusCode = StatusCodes.Status429TooManyRequests;
                return ValueTask.CompletedTask;
            };
        });

        // ---- Endpoint filters (resolved from DI) -----------------------------
        // DomainExceptionFilter (Board) maps BoardModuleException → { error, status }
        // (bao gồm AiProviderException 502); AntiforgeryValidationEndpointFilter (Shared)
        // enforces X-XSRF-TOKEN on POST.
        services.AddTransient<DomainExceptionFilter>();
        services.AddTransient<AntiforgeryValidationEndpointFilter>();

        LogResolvedConfiguration(services, configuration);

        return services;
    }

    /// <summary>
    /// Maps Ai module endpoint groups: the Smart Setup proposal endpoint (Phase 3 §3.2), the
    /// Accountability Layer endpoints (Phase 4 §3) and the AI Observer + notification endpoints
    /// (Phase 5 §5).
    /// </summary>
    public static IEndpointRouteBuilder MapAiModuleEndpoints(this IEndpointRouteBuilder endpoints)
    {
        endpoints.MapSmartSetupEndpoints();
        endpoints.MapAiActionEndpoints();
        endpoints.MapObserverEndpoints();
        endpoints.MapNotificationEndpoints();
        endpoints.MapAgentRunEndpoints();
        endpoints.MapAttachmentEndpoints();
        // Phase 14 §2.2: the AI Task Chat (streaming SSE + "save answer" through the Phase 4 layer).
        endpoints.MapAiChatEndpoints();
        // Phase 14 §4: the AI Board Template (workspace-scoped proposal + confirmation).
        endpoints.MapBoardTemplateEndpoints();
        // Phase 14.5 §B: the board-scoped AI Agent Chat (own budget, stored transcript, proposals).
        endpoints.MapAgentChatEndpoints();
        // Phase 17: Unified Multi-Scope Rovo-style AI Agent Chat.
        endpoints.MapUnifiedAgentChatEndpoints();
        // Giai đoạn 14.7 §A3/§A4: Jev-backed triage (no writes) and assignee dispatching (no writes).
        endpoints.MapTaskTriageEndpoints();
        // Giai đoạn 14.7 Track B §B3: the workspace knowledge base (writes go through Pending actions).
        endpoints.MapKnowledgeEndpoints();
        // Phase 15.2: outbound Slack/Discord webhook management (Manager+).
        endpoints.MapWorkspaceWebhooksEndpoints();
        // Phase 15.3: inbound GitHub webhooks, secret rotation and PR automation.
        endpoints.MapWorkspaceGitHubIntegrationEndpoints();
        endpoints.MapGitHubWebhookEndpoints();
        // Giai đoạn 16.1: quản trị MCP Token/Nhật ký + nhánh giao thức `POST /mcp` (host thật ở 16.2).
        endpoints.MapMcpTokenEndpoints();
        endpoints.MapMcpProtocolEndpoints();

        return endpoints;
    }

    /// <summary>
    /// Logs which provider configuration is active so a missing key is obvious in the
    /// console without ever touching the key value itself (Phase 3 §1.1/§2.2/§7).
    /// </summary>
    private static void LogResolvedConfiguration(
        IServiceCollection services,
        IConfiguration configuration)
    {
        var options = configuration.GetSection(DeepSeekOptions.SectionName).Get<DeepSeekOptions>()
                      ?? new DeepSeekOptions();

        // Temporary logger factory: Program.cs does not configure logging until Build(),
        // which happens after module registration. Used once, for startup diagnostics.
        using var loggerFactory = LoggerFactory.Create(logging => logging.AddConsole());
        var logger = loggerFactory.CreateLogger("TeamNexus.Modules.Ai");

        if (!options.HasApiKey)
        {
            logger.LogWarning(
                "Ai module: DeepSeek:ApiKey chưa được cấu hình — đăng ký FakeAiProvider (proposal mẫu, không gọi API). "
                + "Đặt key bằng: dotnet user-secrets set --project src/TeamNexus.Api \"DeepSeek:ApiKey\" \"sk-...\"");
        }
        else
        {
            logger.LogInformation(
                "Ai module: DeepSeek đã cấu hình (provider=DeepSeekAiProvider, model={Model}, baseUrl={BaseUrl}, timeout={TimeoutSeconds}s).",
                options.Model,
                options.NormalizedBaseUrl,
                options.TimeoutSeconds);
        }

        // Observer configuration (Phase 5 §5.4): one line so it is obvious at a glance whether the
        // periodic scan is on and how aggressive it is. Contains no secrets.
        var observer = configuration.GetSection(ObserverOptions.SectionName).Get<ObserverOptions>()
                       ?? new ObserverOptions();

        logger.LogInformation(
            "Ai module: Observer enabled={Enabled}, interval={Interval}, lookback={LookbackHours}h, "
            + "dedupe={DeduplicationWindowHours}h, minSeverity={MinSeverityToNotify}.",
            observer.Enabled,
            observer.Interval,
            observer.LookbackHours,
            observer.DeduplicationWindowHours,
            observer.MinSeverityToNotify);

        // AI Agent Executor (Phase 7 §4.11): exactly ONE line, so it is obvious at a glance whether
        // the agent is on and how aggressive its guardrails are. Contains no secret.
        var agent = configuration.GetSection(AgentOptions.SectionName).Get<AgentOptions>()
                    ?? new AgentOptions();
        var tavily = configuration.GetSection(TavilyOptions.SectionName).Get<TavilyOptions>()
                     ?? new TavilyOptions();
        var effectiveAgent = agent.Effective;

        logger.LogInformation(
            "Ai module: Agent enabled={Enabled}, provider={Provider}, webSearch={WebSearch}, "
            + "maxToolCalls={MaxToolCalls}, timeout={TimeoutSeconds}s, tokenBudget={MaxRunTokens}, "
            + "llmCalls={MaxRunLlmCalls}, maxAttachmentKB={MaxAttachmentKB}, tavilyAuth={TavilyAuthMode}.",
            agent.Enabled,
            options.HasApiKey ? nameof(DeepSeekAiProvider) : nameof(FakeAiProvider),
            tavily.HasApiKey ? nameof(TavilyWebSearchProvider) : nameof(FakeWebSearchProvider),
            effectiveAgent.MaxToolCalls,
            effectiveAgent.RunTimeoutSeconds,
            effectiveAgent.MaxRunTokens,
            effectiveAgent.MaxRunLlmCalls,
            effectiveAgent.MaxAttachmentBytes / 1024,
            tavily.UseBearerAuth ? TavilyOptions.AuthModeBearer : TavilyOptions.AuthModeBody);

        // Transactional email (Phase 11 §2): whether real mail can leave the process, and the
        // quota guardrail that protects the free tier. Contains no secret.
        var email = configuration.GetSection(EmailOptions.SectionName).Get<EmailOptions>()
                    ?? new EmailOptions();

        logger.LogInformation(
            "Ai module: Email provider={Provider}, from={FromAddress}, invitationExpiryDays={ExpiryDays}, "
            + "quickEmailMaxRecipients={MaxRecipients}, hourlyCap={HourlyCap}.",
            email.HasApiKey ? nameof(ResendEmailSender) : nameof(NullEmailSender),
            email.FromAddress,
            email.InvitationExpiryDays,
            email.MaxRecipientsPerQuickEmail,
            email.MaxEmailsPerHourPerWorkspace);

        // Daily digest (Phase 13 §3): exactly ONE line so it is obvious at a glance whether the only
        // unprompted-email feature in the codebase is on and when it fires. Contains no secret.
        var digest = configuration.GetSection(DigestOptions.SectionName).Get<DigestOptions>()
                     ?? new DigestOptions();

        logger.LogInformation(
            "Ai module: Digest enabled={Enabled}, sendAt={Hour:00}:{Minute:00} (UTC+{OffsetMinutes}), "
            + "pollInterval={PollInterval}, maxUsersPerRun={MaxUsers}, maxDailyEmails={MaxEmails}.",
            digest.Enabled,
            digest.EffectiveSendAtLocalHour,
            digest.EffectiveSendAtLocalMinute,
            digest.EffectiveTimeZoneOffsetMinutes,
            digest.PollInterval,
            digest.EffectiveMaxUsersPerRun,
            digest.EffectiveMaxDailyEmails);

        // AI Task Chat (Phase 14 §2): exactly ONE line, so the guardrails that bound prompt cost are
        // visible at startup without reading the code. Contains no secret.
        var chat = configuration.GetSection(AiChatOptions.SectionName).Get<AiChatOptions>()
                   ?? new AiChatOptions();
        var effectiveChat = chat.Effective;

        logger.LogInformation(
            "Ai module: AiChat enabled={Enabled}, maxHistoryMessages={MaxMessages}, "
            + "maxHistoryChars={MaxChars}, maxOutputTokens={MaxOutputTokens}, temperature={Temperature}, "
            + "maxCommentsInContext={MaxComments}, maxAnswerChars={MaxAnswerChars}.",
            chat.Enabled,
            effectiveChat.MaxHistoryMessages,
            effectiveChat.MaxHistoryChars,
            effectiveChat.MaxOutputTokens,
            effectiveChat.Temperature,
            effectiveChat.MaxCommentsInContext,
            effectiveChat.MaxAnswerChars);

        // AI Agent Chat (Phase 14.5 §B): exactly ONE line, and it is a SEPARATE line from AiChat on
        // purpose — the two budgets are independent, and an operator turning one down must be able to see
        // that the other did not move. Contains no secret.
        var agentChat = configuration.GetSection(AgentChatOptions.SectionName).Get<AgentChatOptions>()
                        ?? new AgentChatOptions();
        var effectiveAgentChat = agentChat.Effective;

        logger.LogInformation(
            "Ai module: AgentChat enabled={Enabled}, maxHistoryMessages={MaxMessages}, "
            + "maxHistoryChars={MaxChars}, maxOutputTokens={MaxOutputTokens}, maxAttachedTasks={MaxTasks}, "
            + "maxTotalContextChars={MaxContext}, retentionDays={RetentionDays}, defaultPersona={Persona}.",
            agentChat.Enabled,
            effectiveAgentChat.MaxHistoryMessages,
            effectiveAgentChat.MaxHistoryChars,
            effectiveAgentChat.MaxOutputTokens,
            effectiveAgentChat.MaxAttachedTasks,
            effectiveAgentChat.MaxTotalContextChars,
            effectiveAgentChat.RetentionDays,
            effectiveAgentChat.DefaultPersona);

        // Jev / System One (Giai đoạn 14.7 §A1). Exactly ONE line, and it deliberately reports the HOST and
        // PATH rather than the key: the Decisions route is an alpha surface, so an operator must be able to
        // see at a glance which URL the deployment is actually calling without ever exposing the secret.
        var jev = configuration.GetSection(JevOptions.SectionName).Get<JevOptions>()
                  ?? new JevOptions();
        var effectiveJev = jev.Effective;

        logger.LogInformation(
            "Ai module: Jev enabled={Enabled}, mode={Mode}, provider={Provider}, model={Model}, url={Url}, "
            + "timeout={TimeoutSeconds}s, highConfidence={High}, mediumConfidence={Medium}, "
            + "cascadeThreshold={CascadeThreshold}, localModelsDir={LocalModelsDir}, prototypeLocal={PrototypeLocal}, "
            + "observerSeverityRouting={ObserverRouting}, autoRecoveryPlan={RecoveryPlan}, rag={Rag} "
            + "(dimension={Dimension}).",
            jev.Enabled,
            jev.EffectiveProviderMode,
            jev.EffectiveProviderMode switch
            {
                JevProviderModes.LocalOnly => nameof(LocalStudentDecisionProvider),
                JevProviderModes.Cascade => nameof(CascadingJevDecisionProvider),
                _ => jev.HasApiKey ? nameof(JevDecisionHttpProvider) : nameof(FakeJevDecisionProvider),
            },
            jev.EffectiveModel,
            jev.DecisionsUri,
            effectiveJev.TimeoutSeconds,
            effectiveJev.HighConfidenceThreshold,
            effectiveJev.MediumConfidenceThreshold,
            effectiveJev.CascadeConfidenceThreshold,
            jev.LocalModelsDir,
            jev.AllowPrototypeHeuristicModel,
            jev.ObserverSeverityRouting,
            jev.AutoRecoveryPlanEnabled,
            jev.RagEnabled,
            effectiveJev.RagEmbeddingDimension);

        // Workspace RAG / embeddings (Giai đoạn 14.7 Track B §B3). ONE line, reporting the MODEL and the
        // DIMENSION but never the key: the dimension is the value that has to match the schema, so an operator
        // must be able to confirm it from the startup log without reading appsettings. Contains no secret.
        var embeddings = configuration.GetSection(EmbeddingOptions.SectionName).Get<EmbeddingOptions>()
                         ?? new EmbeddingOptions();

        logger.LogInformation(
            "Ai module: Embeddings enabled={Enabled}, provider={Provider}, model={Model}, dimensions={Dimensions}, "
            + "timeout={TimeoutSeconds}s.",
            embeddings.Enabled,
            embeddings.HasApiKey ? nameof(OpenRouterEmbeddingProvider) : nameof(FakeEmbeddingProvider),
            embeddings.EffectiveModel,
            embeddings.Dimensions,
            embeddings.TimeoutSeconds);

        // Stateless MCP Server (Giai đoạn 16.1). ONE line: the three values an operator must be able to
        // confirm at a glance are "is /mcp on", "which URL do AI clients paste into their JSON config" and
        // "how hard is it capped". Contains no secret (tokens live only as SHA-256 in the database).
        var mcp = configuration.GetSection(McpOptions.SectionName).Get<McpOptions>()
                  ?? new McpOptions();
        var effectiveMcp = mcp.Effective;

        logger.LogInformation(
            "Ai module: MCP enabled={Enabled}, url={Url}, maxBodyKB={MaxBodyKB}, rateLimit={RateLimit}/min/token, "
            + "auditRetentionDays={RetentionDays}, retentionInterval={Interval}, lastUsedThrottle={Throttle}s.",
            mcp.Enabled,
            mcp.PublicEndpointUrl,
            effectiveMcp.MaxRequestBodyBytes / 1024,
            effectiveMcp.RateLimitPerMinute,
            effectiveMcp.AuditRetentionDays,
            effectiveMcp.AuditRetentionInterval,
            effectiveMcp.LastUsedThrottleSeconds);
    }
}
