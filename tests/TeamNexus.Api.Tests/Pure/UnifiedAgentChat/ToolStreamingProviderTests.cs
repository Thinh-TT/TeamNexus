using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;
using TeamNexus.Modules.Ai.Options;
using TeamNexus.Modules.Ai.Services;
using TeamNexus.Modules.Ai.Services.AgentChat;
using TeamNexus.Persistence.Data.Entities;

namespace TeamNexus.Api.Tests.Pure.UnifiedAgentChat;

/// <summary>
/// Track 17.1 Pure tests: verifies DeepSeek streaming tool-call delta assembly and
/// <see cref="FakeAiProvider.StreamChatAsync"/> deterministic branches without DB or HTTP.
/// </summary>
public sealed class ToolStreamingProviderTests
{
    [Fact]
    public void ParseToolStreamLine_AndAccumulator_AssemblesSplitToolCallsAndTextDeltas()
    {
        var lines = new[]
        {
            ": keepalive",
            "data: {\"choices\":[{\"delta\":{\"content\":\"Đang tra cứu \"}}]}",
            "data: {\"choices\":[{\"delta\":{\"tool_calls\":[{\"index\":0,\"id\":\"call_abc\",\"type\":\"function\",\"function\":{\"name\":\"get_board\",\"arguments\":\"{\\\"boardRef\\\"\"}}]}}]}",
            "data: {\"choices\":[{\"delta\":{\"tool_calls\":[{\"index\":0,\"function\":{\"name\":\"_overview\",\"arguments\":\":\\\"Sprint 1\\\"}\"}}]}}]}",
            "data: {\"choices\":[{\"delta\":{},\"finish_reason\":\"tool_calls\"}],\"usage\":{\"prompt_tokens\":120,\"completion_tokens\":25}}",
            "data: [DONE]"
        };

        var accumulator = new DeepSeekAiProvider.ToolCallStreamAccumulator();
        var texts = new List<string>();
        var sawTerminator = false;

        foreach (var line in lines)
        {
            var evt = DeepSeekAiProvider.ParseToolStreamLine(line);
            if (evt is null)
            {
                continue;
            }

            if (evt.IsTerminator)
            {
                sawTerminator = true;
                break;
            }

            if (evt.TextDelta is { Length: > 0 } delta)
            {
                texts.Add(delta);
            }

            if (evt.PromptTokens.HasValue) accumulator.PromptTokens = evt.PromptTokens;
            if (evt.CompletionTokens.HasValue) accumulator.CompletionTokens = evt.CompletionTokens;
            if (!string.IsNullOrWhiteSpace(evt.FinishReason)) accumulator.FinishReason = evt.FinishReason;

            foreach (var tc in evt.ToolCalls ?? [])
            {
                accumulator.AddDelta(tc);
            }
        }

        Assert.True(sawTerminator);
        Assert.Equal(["Đang tra cứu "], texts);

        var finalChunk = accumulator.BuildFinalChunk();
        Assert.True(finalChunk.Done);
        Assert.Equal("tool_calls", finalChunk.FinishReason);
        Assert.Equal(120, finalChunk.PromptTokens);
        Assert.Equal(25, finalChunk.CompletionTokens);
        var call = Assert.Single(finalChunk.CompletedToolCalls!);
        Assert.Equal("call_abc", call.Id);
        Assert.Equal("get_board_overview", call.Name);
        Assert.Equal("{\"boardRef\":\"Sprint 1\"}", call.ArgumentsJson);
    }

    [Fact]
    public async Task FakeAiProvider_StreamChatAsync_EmitsScopeSpecificToolThenStreamsAnswer()
    {
        var provider = new FakeAiProvider(
            Microsoft.Extensions.Options.Options.Create(new DeepSeekOptions()),
            NullLogger<FakeAiProvider>.Instance);

        var systemPrompt = UnifiedAgentChatPrompts.BuildSystemPrompt(
            AgentChatScopeType.Global, "general");

        var tools = new[]
        {
            new AiToolDefinition("list_my_workspaces", "List workspaces", "{}"),
        };

        // Round 0: model requests list_my_workspaces
        var round0Chunks = new List<AiToolStreamChunk>();
        await foreach (var chunk in provider.StreamChatAsync(new AiChatRequest(
            systemPrompt,
            [new AiChatMessage("user", "Tóm tắt các workspace của tôi")],
            tools,
            0.3,
            1000)))
        {
            round0Chunks.Add(chunk);
        }

        var toolCallChunk = Assert.Single(round0Chunks);
        Assert.True(toolCallChunk.Done);
        Assert.Equal("tool_calls", toolCallChunk.FinishReason);
        var invocation = Assert.Single(toolCallChunk.CompletedToolCalls!);
        Assert.Equal("list_my_workspaces", invocation.Name);

        // Round 1: after tool response, model streams prose
        var round1Chunks = new List<AiToolStreamChunk>();
        await foreach (var chunk in provider.StreamChatAsync(new AiChatRequest(
            systemPrompt,
            [
                new AiChatMessage("user", "Tóm tắt các workspace của tôi"),
                new AiChatMessage("assistant", null, ToolCalls: [invocation]),
                new AiChatMessage("tool", "{\"workspaces\":[]}", ToolCallId: invocation.Id, Name: invocation.Name),
            ],
            tools,
            0.3,
            1000)))
        {
            round1Chunks.Add(chunk);
        }

        Assert.True(round1Chunks.Count > 1);
        Assert.True(round1Chunks[^1].Done);
        Assert.Equal("stop", round1Chunks[^1].FinishReason);
        var combined = string.Concat(round1Chunks.Select(c => c.TextDelta));
        Assert.Contains("list_my_workspaces", combined, StringComparison.Ordinal);
    }

    [Fact]
    public async Task FakeAiProvider_StreamChatAsync_MissingMarker_ThrowsAiProviderException()
    {
        var provider = new FakeAiProvider(
            Microsoft.Extensions.Options.Options.Create(new DeepSeekOptions()),
            NullLogger<FakeAiProvider>.Instance);

        await Assert.ThrowsAsync<AiProviderException>(async () =>
        {
            await foreach (var _ in provider.StreamChatAsync(new AiChatRequest(
                "Prompt thiếu marker",
                [new AiChatMessage("user", "Hello")],
                [],
                0.3,
                500)))
            {
            }
        });
    }
}
