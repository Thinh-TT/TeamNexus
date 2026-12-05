using TeamNexus.Modules.Board.Services;
using TeamNexus.Persistence.Data.Entities;
using Xunit;

namespace TeamNexus.Api.Tests.Pure;

public sealed class TaskReadHelpersTests
{
    private sealed class StubAiAgentResolver(HashSet<Guid> agentIds) : IAiAgentResolver
    {
        public int QueryCount { get; private set; }

        public Task<Guid> EnsureAgentAsync(Guid workspaceId, CancellationToken ct = default)
            => throw new NotSupportedException();

        public Task<Guid> EnsurePersonaAgentAsync(Guid workspaceId, string personaKey, CancellationToken ct = default)
            => throw new NotSupportedException();

        public Task<bool> IsAiAgentAsync(Guid workspaceId, Guid userId, CancellationToken ct = default)
        {
            QueryCount++;
            return Task.FromResult(agentIds.Contains(userId));
        }

        public Task<Guid> EnsureClarificationColumnAsync(Guid boardId, CancellationToken ct = default)
            => throw new NotSupportedException();
    }

    [Fact]
    public async Task ResolveAiAgentAssigneeIds_ResolvesPerTaskWithoutLeakingToHumanOrUnassignedTasks()
    {
        var workspaceId = Guid.NewGuid();
        var generalAgentId = Guid.NewGuid();
        var techLeadAgentId = Guid.NewGuid();
        var humanUserId = Guid.NewGuid();

        var agentTask = new BoardTask { Id = Guid.NewGuid(), Title = "Agent task", AssigneeId = generalAgentId };
        var secondAgentTask = new BoardTask { Id = Guid.NewGuid(), Title = "TechLead task", AssigneeId = techLeadAgentId };
        var duplicateAgentTask = new BoardTask { Id = Guid.NewGuid(), Title = "Agent task 2", AssigneeId = generalAgentId };
        var humanTask = new BoardTask { Id = Guid.NewGuid(), Title = "Human task", AssigneeId = humanUserId };
        var unassignedTask = new BoardTask { Id = Guid.NewGuid(), Title = "Unassigned task", AssigneeId = null };

        var resolver = new StubAiAgentResolver([generalAgentId, techLeadAgentId]);
        var aiAgentIds = await TaskReadHelpers.ResolveAiAgentAssigneeIdsAsync(
            resolver,
            workspaceId,
            [agentTask, secondAgentTask, duplicateAgentTask, humanTask, unassignedTask]);

        Assert.True(TaskReadHelpers.IsTaskAssignedToAiAgent(agentTask, aiAgentIds));
        Assert.True(TaskReadHelpers.IsTaskAssignedToAiAgent(secondAgentTask, aiAgentIds));
        Assert.True(TaskReadHelpers.IsTaskAssignedToAiAgent(duplicateAgentTask, aiAgentIds));
        Assert.False(TaskReadHelpers.IsTaskAssignedToAiAgent(humanTask, aiAgentIds));
        Assert.False(TaskReadHelpers.IsTaskAssignedToAiAgent(unassignedTask, aiAgentIds));

        // Queries once per distinct non-null assignee (3 distinct users, not 5 tasks).
        Assert.Equal(3, resolver.QueryCount);
    }

    [Fact]
    public async Task ResolveAiAgentAssigneeIds_EmptyOrUnassignedTasks_ReturnsEmptySetWithoutQuerying()
    {
        var workspaceId = Guid.NewGuid();
        var unassignedTask = new BoardTask { Id = Guid.NewGuid(), Title = "Unassigned", AssigneeId = null };
        var resolver = new StubAiAgentResolver([]);

        var aiAgentIds = await TaskReadHelpers.ResolveAiAgentAssigneeIdsAsync(
            resolver,
            workspaceId,
            [unassignedTask]);

        Assert.Empty(aiAgentIds);
        Assert.False(TaskReadHelpers.IsTaskAssignedToAiAgent(unassignedTask, aiAgentIds));
        Assert.Equal(0, resolver.QueryCount);
    }
}
