using System.Security.Cryptography;
using System.Text;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.Logging;
using TeamNexus.Modules.Ai.DTOs;
using TeamNexus.Modules.Ai.Services.Jev;
using TeamNexus.Modules.Board.DTOs;
using TeamNexus.Modules.Board.Services;
using TeamNexus.Persistence.Data;
using TeamNexus.Persistence.Data.Entities;
using BoardEntity = TeamNexus.Persistence.Data.Entities.Board;

namespace TeamNexus.Modules.Ai.Services;

/// <summary>
/// Jev-backed task triage and smart assignee dispatching (Giai đoạn 14.7 §A3/§A4).
/// <para>
/// This is the seam that turns a workspace's stored configuration into the typed <c>state</c> and
/// <c>questions</c> Jev needs. It owns the two things the decision service deliberately does not: reading
/// the database, and mapping Jev's opaque labels back onto real rows.
/// </para>
/// <para>
/// <b>Nothing here writes.</b> Both operations are pure suggestions; applying one is an ordinary task edit
/// by the user. That is why neither of them enters the Accountability Layer: there is no business write for
/// it to account for.
/// </para>
/// </summary>
public interface ITaskTriageService
{
    /// <summary>
    /// Suggests domain, work type, priority and a security-review flag for a task that does not exist yet.
    /// Member+; unknown board ⇒ 404; <c>Jev:Enabled = false</c> ⇒ 503.
    /// </summary>
    Task<TaskTriageResponse> TriageAsync(
        Guid boardId, TaskTriageRequest request, Guid userId, CancellationToken ct = default);

    /// <summary>
    /// Ranks workspace members for an existing task. Member+; the task must live on
    /// <paramref name="boardId"/>.
    /// </summary>
    Task<AssigneeSuggestionResponse> SuggestAssigneesAsync(
        Guid boardId, Guid taskId, Guid userId, CancellationToken ct = default);

    /// <summary>
    /// System-level task triage for automated workflows (e.g. GitHub issue webhooks).
    /// Does not require an interactive workspace member user id. Returns null on failure or if Jev is disabled.
    /// </summary>
    Task<TaskTriageResponse?> TriageForSystemAsync(
        Guid boardId, string title, string? description, CancellationToken ct = default);

    /// <summary>
    /// Atomically applies selected Jev triage suggestions (taxonomy-validated domain/workType labels and/or
    /// priority) onto an existing task for any workspace member.
    /// </summary>
    Task<ApplyTaskTriageResponse> ApplyTriageAsync(
        Guid boardId, Guid taskId, ApplyTaskTriageRequest request, Guid userId, CancellationToken ct = default);
}

public sealed class TaskTriageService : ITaskTriageService
{
    /// <summary>Matches the <c>tasks.title</c> column limit enforced by <c>TaskService</c>.</summary>
    public const int MaxTitleLength = 200;

    /// <summary>Matches <c>tasks.description</c>'s validation in <c>TaskService</c>.</summary>
    public const int MaxDescriptionLength = 4_000;

    private readonly TeamNexusDbContext _db;
    private readonly IWorkspaceAccess _access;
    private readonly ITaxonomyService _taxonomies;
    private readonly IJevDecisionService _jev;
    private readonly IMemberWorkloadReader _workloads;
    private readonly ITaskService _tasks;
    private readonly IMemoryCache _cache;
    private readonly Jev.JevOptions _options;
    private readonly ILogger<TaskTriageService> _logger;

    public TaskTriageService(
        TeamNexusDbContext db,
        IWorkspaceAccess access,
        ITaxonomyService taxonomies,
        IJevDecisionService jev,
        IMemberWorkloadReader workloads,
        ITaskService tasks,
        IMemoryCache cache,
        Microsoft.Extensions.Options.IOptions<Jev.JevOptions> options,
        ILogger<TaskTriageService> logger)
    {
        _db = db;
        _access = access;
        _taxonomies = taxonomies;
        _jev = jev;
        _workloads = workloads;
        _tasks = tasks;
        _cache = cache;
        _options = options.Value;
        _logger = logger;
    }

    // ---- §A3 triage ---------------------------------------------------------------------------

    public async Task<TaskTriageResponse> TriageAsync(
        Guid boardId, TaskTriageRequest request, Guid userId, CancellationToken ct = default)
    {
        ArgumentNullException.ThrowIfNull(request);

        // 503 before any read: a disabled feature must not reveal which board exists.
        if (!_options.Enabled)
        {
            throw new JevDisabledException();
        }

        var board = await _db.Boards
            .AsNoTracking()
            .FirstOrDefaultAsync(b => b.Id == boardId, ct)
            ?? throw new NotFoundException("Board not found.");

        await _access.RequireMemberAsync(board.WorkspaceId, userId, ct);

        var title = request.Title?.Trim();
        if (string.IsNullOrEmpty(title) || title.Length > MaxTitleLength)
        {
            throw new BadRequestException($"Tiêu đề phải có 1–{MaxTitleLength} ký tự.");
        }

        if (request.Description is { Length: > MaxDescriptionLength })
        {
            throw new BadRequestException($"Mô tả tối đa {MaxDescriptionLength} ký tự.");
        }

        // The vocabulary comes from the workspace, not from a constant: a workspace that curated its own
        // dictionary must get ITS options, otherwise the answer would name a domain nobody uses.
        var domains = await _taxonomies.GetSeedsAsync(board.WorkspaceId, TaxonomyKind.Domain, ct);
        var workTypes = await _taxonomies.GetSeedsAsync(board.WorkspaceId, TaxonomyKind.WorkType, ct);

        var cacheKey = BuildTriageCacheKey(board.WorkspaceId, title, request.Description, domains, workTypes);
        if (!request.ForceRefresh && _cache.TryGetValue(cacheKey, out TaskTriageResponse? cached) && cached is not null)
        {
            _logger.LogDebug("Triage cache hit for board {BoardId}.", boardId);
            return cached with { LatencyMs = 0 };
        }

        var context = new TaskTriageContext(
            title,
            request.Description,
            domains.Select(seed => new Jev.TaxonomyEntry(seed.Key, seed.Label)).ToList(),
            workTypes.Select(seed => new Jev.TaxonomyEntry(seed.Key, seed.Label)).ToList());

        var result = await _jev.TriageTaskAsync(context, ct);

        var response = CreateTriageResponse(result);

        if (!response.Degraded)
        {
            _cache.Set(cacheKey, response, new MemoryCacheEntryOptions
            {
                SlidingExpiration = TimeSpan.FromMinutes(30),
                AbsoluteExpirationRelativeToNow = TimeSpan.FromHours(2),
            });
        }

        _logger.LogDebug(
            "Triage for board {BoardId}: advice={Advice}, confidence={Confidence}, degraded={Degraded}.",
            boardId, result.RoutingAdvice, result.ConfidenceScore, response.Degraded);

        return response;
    }

    public async Task<ApplyTaskTriageResponse> ApplyTriageAsync(
        Guid boardId, Guid taskId, ApplyTaskTriageRequest request, Guid userId, CancellationToken ct = default)
    {
        ArgumentNullException.ThrowIfNull(request);

        var board = await _db.Boards
            .AsNoTracking()
            .FirstOrDefaultAsync(b => b.Id == boardId, ct)
            ?? throw new NotFoundException("Board not found.");

        await _access.RequireMemberAsync(board.WorkspaceId, userId, ct);

        var hasDomain = !string.IsNullOrWhiteSpace(request.Domain);
        var hasWorkType = !string.IsNullOrWhiteSpace(request.WorkType);
        var hasPriority = !string.IsNullOrWhiteSpace(request.Priority);

        if (!hasDomain && !hasWorkType && !hasPriority)
        {
            throw new BadRequestException("Cần chọn ít nhất một đề xuất để áp dụng.");
        }

        var labelsToAttach = new List<TaxonomyLabelSpec>(2);

        if (hasDomain)
        {
            var requestedDomain = request.Domain!.Trim();
            var domains = await _taxonomies.GetSeedsAsync(board.WorkspaceId, TaxonomyKind.Domain, ct);
            var matched = domains.FirstOrDefault(seed =>
                string.Equals(seed.Key, requestedDomain, StringComparison.OrdinalIgnoreCase)
                || string.Equals(seed.Label, requestedDomain, StringComparison.OrdinalIgnoreCase))
                ?? throw new BadRequestException(
                    $"Miền kỹ thuật '{requestedDomain}' không thuộc từ điển phân loại của workspace.");

            labelsToAttach.Add(new TaxonomyLabelSpec(matched.Key, matched.Label, matched.ColorHex));
        }

        if (hasWorkType)
        {
            var requestedWorkType = request.WorkType!.Trim();
            var workTypes = await _taxonomies.GetSeedsAsync(board.WorkspaceId, TaxonomyKind.WorkType, ct);
            var matched = workTypes.FirstOrDefault(seed =>
                string.Equals(seed.Key, requestedWorkType, StringComparison.OrdinalIgnoreCase)
                || string.Equals(seed.Label, requestedWorkType, StringComparison.OrdinalIgnoreCase))
                ?? throw new BadRequestException(
                    $"Loại hình '{requestedWorkType}' không thuộc từ điển phân loại của workspace.");

            labelsToAttach.Add(new TaxonomyLabelSpec(matched.Key, matched.Label, matched.ColorHex));
        }

        var result = await _tasks.ApplyTaxonomyTriageAsync(
            boardId,
            taskId,
            userId,
            hasPriority ? request.Priority!.Trim() : null,
            labelsToAttach,
            ct);

        return new ApplyTaskTriageResponse(result.Task, result.CreatedLabels);
    }

    private static string BuildTriageCacheKey(
        Guid workspaceId,
        string title,
        string? description,
        IReadOnlyList<TaxonomySeed> domains,
        IReadOnlyList<TaxonomySeed> workTypes)
    {
        var domainSig = string.Join("|", domains.Select(d => $"{d.Key}:{d.Label}"));
        var workTypeSig = string.Join("|", workTypes.Select(w => $"{w.Key}:{w.Label}"));
        var raw = $"{workspaceId:N}\n{domainSig}\n{workTypeSig}\n{title.Trim()}\n{description?.Trim() ?? string.Empty}";
        var hash = Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(raw)));
        return $"jev:triage:{hash}";
    }

    public async Task<TaskTriageResponse?> TriageForSystemAsync(
        Guid boardId, string title, string? description, CancellationToken ct = default)
    {
        if (!_options.Enabled)
        {
            return null;
        }

        var board = await _db.Boards
            .AsNoTracking()
            .FirstOrDefaultAsync(b => b.Id == boardId, ct);

        if (board is null)
        {
            return null;
        }

        var trimmedTitle = title?.Trim();
        if (string.IsNullOrEmpty(trimmedTitle))
        {
            return null;
        }

        if (trimmedTitle.Length > MaxTitleLength)
        {
            trimmedTitle = trimmedTitle[..MaxTitleLength];
        }

        var trimmedDescription = description?.Trim();
        if (trimmedDescription is { Length: > MaxDescriptionLength })
        {
            trimmedDescription = trimmedDescription[..MaxDescriptionLength];
        }

        try
        {
            var domains = await _taxonomies.GetSeedsAsync(board.WorkspaceId, TaxonomyKind.Domain, ct);
            var workTypes = await _taxonomies.GetSeedsAsync(board.WorkspaceId, TaxonomyKind.WorkType, ct);

            var context = new TaskTriageContext(
                trimmedTitle,
                trimmedDescription,
                domains.Select(seed => new Jev.TaxonomyEntry(seed.Key, seed.Label)).ToList(),
                workTypes.Select(seed => new Jev.TaxonomyEntry(seed.Key, seed.Label)).ToList());

            var result = await _jev.TriageTaskAsync(context, ct);

            var response = CreateTriageResponse(result);

            _logger.LogDebug(
                "System triage for board {BoardId}: advice={Advice}, confidence={Confidence}, degraded={Degraded}.",
                boardId, result.RoutingAdvice, result.ConfidenceScore, response.Degraded);

            return response;
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "System triage for board {BoardId} failed; proceeding without AI suggestions.", boardId);
            return null;
        }
    }

    /// <summary>
    /// Maps one Jev triage result onto the HTTP contract.
    /// <para>
    /// <b>Why this is one helper for both entry points:</b> the interactive and the system path must agree
    /// on what "degraded" means. They did not once — <c>TriageAsync</c> marked every
    /// <see cref="Jev.ConfidenceRouting.ManualRequired"/> answer as degraded while the other paths checked
    /// the provider usage, so a perfectly healthy Jev that simply was not confident enough (confidence
    /// &lt; 0.50) made the UI claim "Dịch vụ AI tạm không khả dụng". Those are very different messages to a
    /// user, and only one of them is true.
    /// </para>
    /// </summary>
    private TaskTriageResponse CreateTriageResponse(Jev.TaskTriageResult result)
        => new(
            result.SuggestedDomain,
            result.SuggestedWorkType,
            result.SuggestedPriority,
            result.NeedsSecurityReview,
            result.ConfidenceScore,
            result.RoutingAdvice,
            result.Options.Select(option => new TriageOptionResponse(option.Field, option.Value, option.Probability)).ToList(),
            Degraded: IsProviderDegraded(result.Usage),
            Model: ResolveEffectiveModelName(result),
            LatencyMs: result.LatencyMs,
            DecisionSource: result.DecisionSource);

    private string ResolveEffectiveModelName(Jev.TaskTriageResult result)
    {
        if (!string.IsNullOrWhiteSpace(result.ProviderModel)
            && (string.Equals(result.DecisionSource, Jev.Local.JevDecisionSources.Local, StringComparison.OrdinalIgnoreCase)
                || string.Equals(result.DecisionSource, Jev.Local.JevDecisionSources.CascadeLocal, StringComparison.OrdinalIgnoreCase)
                || string.Equals(result.DecisionSource, Jev.Local.JevDecisionSources.CascadeLocalFallback, StringComparison.OrdinalIgnoreCase)))
        {
            return result.ProviderModel;
        }

        return _options.EffectiveModel;
    }

    /// <summary>
    /// <c>true</c> only when the call never produced a decision (provider exception/timeout ⇒
    /// <c>Usage is null</c>). A successful low-confidence answer is <b>not</b> degraded: Jev did its job,
    /// it just recommended a human decision.
    /// </summary>
    private static bool IsProviderDegraded(Jev.JevDecisionUsage? usage) => usage is null;

    // ---- §A4 assignee dispatch ----------------------------------------------------------------

    public async Task<AssigneeSuggestionResponse> SuggestAssigneesAsync(
        Guid boardId, Guid taskId, Guid userId, CancellationToken ct = default)
    {
        if (!_options.Enabled)
        {
            throw new JevDisabledException();
        }

        var board = await _db.Boards
            .AsNoTracking()
            .FirstOrDefaultAsync(b => b.Id == boardId, ct)
            ?? throw new NotFoundException("Board not found.");

        await _access.RequireMemberAsync(board.WorkspaceId, userId, ct);

        // The Tasks query filter makes a soft-deleted task a 404, and the board check keeps a proposal
        // inside the board the caller is actually looking at (the RequestTaskScopedAsync precedent).
        var task = await _db.Tasks
            .AsNoTracking()
            .FirstOrDefaultAsync(t => t.Id == taskId, ct)
            ?? throw new NotFoundException("Task not found.");

        if (task.BoardId != boardId)
        {
            throw new BadRequestException("Thẻ không thuộc bảng này.");
        }

        var candidates = await LoadCandidatesAsync(board.WorkspaceId, ct);

        if (candidates.Count == 0)
        {
            // No candidates means no `Choice` options, and a question with no options is unanswerable. Report
            // it honestly instead of spending a call the provider can only fail.
            return new AssigneeSuggestionResponse(null, 0d, Jev.ConfidenceRouting.ManualRequired, [], false, _options.EffectiveModel, 0);
        }

        var context = new AssigneeDispatchContext(
            task.Title,
            task.Description,
            candidates.Select(c => new MemberWorkloadContext(
                c.Label, c.UserId, c.DisplayName, c.PrimaryRole, c.Skills,
                c.CapacityWeight, c.MaxWipLimit, c.OpenTaskCount, c.OverdueCount, c.InProgressCount)).ToList());

        var result = await _jev.RecommendAssigneeAsync(context, ct);

        var response = new AssigneeSuggestionResponse(
            result.RecommendedUserId,
            result.ConfidenceScore,
            result.RoutingAdvice,
            result.CandidateRankings
                .Select(rank => new CandidateSuggestionResponse(
                    rank.UserId, rank.DisplayName, rank.Probability, rank.Reason))
                .ToList(),
            // Same rule as triage: only a call that never produced a decision is degraded. A low-confidence
            // answer (ManualRequired) is a valid outcome and the UI must say "chưa có ứng viên phù hợp",
            // not "dịch vụ AI tạm không khả dụng" — the two used to be shown together (Phase 15.4 §T15.4.1).
            Degraded: IsProviderDegraded(result.Usage),
            Model: _options.EffectiveModel,
            LatencyMs: result.LatencyMs);

        _logger.LogDebug(
            "Assignee suggestion for task {TaskId}: advice={Advice}, confidence={Confidence}, candidates={CandidateCount}.",
            taskId, result.RoutingAdvice, result.ConfidenceScore, candidates.Count);

        return response;
    }

    /// <summary>
    /// Builds one candidate row per actionable workspace member, with a server-issued opaque label.
    /// <para>
    /// <b>The label is the anti-leak device.</b> Jev only ever sees <c>cand-1</c>, <c>cand-2</c>, … so the
    /// <c>Guid</c> it "chooses" is really a label we map back in-process. That is why this feature can claim
    /// 0 % identifier leakage structurally rather than by filtering afterwards.
    /// </para>
    /// <para>
    /// The workspace's own AI Agent rows are legitimate candidates — dispatching work to an agent is the point
    /// of Phase 7 — and they are identified by <c>MemberType</c>, never by name.
    /// </para>
    /// <para>
    /// <b>Giai đoạn 14.7 Track B §B2:</b> the load figures come from <see cref="IMemberWorkloadReader"/>, the
    /// same query the <c>InspectMemberWorkload</c> agent tool reads. A private copy of this query here would
    /// let the tool and the dispatcher disagree about how many cards a person is holding, and neither answer
    /// would look wrong.
    /// </para>
    /// </summary>
    private async Task<List<Candidate>> LoadCandidatesAsync(Guid workspaceId, CancellationToken ct)
    {
        var workloads = await _workloads.LoadAsync(
            workspaceId, _options.Effective.MaxCandidates, ct);

        var candidates = new List<Candidate>(workloads.Count);

        for (var index = 0; index < workloads.Count; index++)
        {
            var workload = workloads[index];

            candidates.Add(new Candidate(
                // 1-based so the label reads as "candidate #1" in a log or a prompt.
                Label: $"cand-{index + 1}",
                UserId: workload.UserId,
                DisplayName: workload.DisplayName,
                PrimaryRole: workload.PrimaryRole ?? "Member",
                Skills: [.. workload.Skills],
                CapacityWeight: workload.CapacityWeight,
                MaxWipLimit: workload.MaxWipLimit,
                OpenTaskCount: workload.OpenTaskCount,
                OverdueCount: workload.OverdueCount,
                InProgressCount: workload.InProgressCount));
        }

        return candidates;
    }

    /// <summary>Internal row: a member plus their measured load, before it becomes a Jev context record.</summary>
    private sealed record Candidate(
        string Label,
        Guid UserId,
        string DisplayName,
        string PrimaryRole,
        List<string> Skills,
        double CapacityWeight,
        int MaxWipLimit,
        int OpenTaskCount,
        int OverdueCount,
        int InProgressCount);
}
