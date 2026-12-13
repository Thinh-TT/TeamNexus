import { act, renderHook, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { aiActionApi } from '../../services/aiActionApi'
import { unifiedAgentChatApi } from '../../services/unifiedAgentChatApi'
import { useAiAssistantStore } from '../../store/useAiAssistantStore'
import { useUnifiedAgentChat } from '../useUnifiedAgentChat'

vi.mock('../../services/unifiedAgentChatApi', () => ({
  unifiedAgentChatApi: {
    bootstrap: vi.fn(),
    listConversations: vi.fn(),
    createConversation: vi.fn(),
    getTurns: vi.fn(),
    renameConversation: vi.fn(),
    deleteConversation: vi.fn(),
    saveComment: vi.fn(),
    stream: vi.fn(),
  },
}))

vi.mock('../../services/aiActionApi', () => ({
  aiActionApi: {
    approveAiAction: vi.fn(),
    rejectAiAction: vi.fn(),
    undoAiAction: vi.fn(),
  },
}))

const mockedChatApi = vi.mocked(unifiedAgentChatApi)
const mockedActionApi = vi.mocked(aiActionApi)

describe('useUnifiedAgentChat', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    useAiAssistantStore.setState({
      isOpen: true,
      panelMode: 'compact',
      customWidth: null,
      activeConversationByScope: {},
      boardAttachRequest: null,
    })

    mockedChatApi.bootstrap.mockResolvedValue({
      enabled: true,
      model: 'deepseek-chat',
      personas: [{ key: 'general', displayName: 'TeamNexus Agent' }],
      defaultPersona: 'general',
      scopeType: 'Board',
      scopeLabel: 'Sprint 1',
      workspaceId: 'ws-1',
      workspaceName: 'WS',
      boardId: 'board-1',
      boardName: 'Sprint 1',
      canApproveInScope: true,
      starterPrompts: [],
      recentConversations: [],
    })
    mockedChatApi.listConversations.mockResolvedValue([])
  })

  it('does not fetch bootstrap when disabled', () => {
    renderHook(() =>
      useUnifiedAgentChat({
        scopeType: 'Global',
        enabled: false,
      })
    )
    expect(mockedChatApi.bootstrap).not.toHaveBeenCalled()
  })

  it('streams action_card and updates its status inline when approved', async () => {
    mockedChatApi.stream.mockImplementation(async (_req, opts) => {
      opts.onEvent({ event: 'meta', data: { conversationId: 'conv-b1' } })
      opts.onEvent({
        event: 'action_card',
        data: {
          actionLogId: 'act-99',
          action: 'MoveTaskToColumn',
          status: 'Pending',
          entityType: 'Task',
          workspaceId: 'ws-1',
          taskKey: 'TN-10',
          boardName: 'Sprint 1',
          summary: 'Chuyển TN-10 sang Done',
          canApprove: true,
        },
      })
      opts.onEvent({ event: 'delta', data: { text: 'Đã tạo đề xuất.' } })
      opts.onEvent({
        event: 'done',
        data: {
          conversationId: 'conv-b1',
          turnId: 't-1',
          answer: 'Đã tạo đề xuất.',
          toolTrace: [],
          actionCards: [
            {
              actionLogId: 'act-99',
              action: 'MoveTaskToColumn',
              status: 'Pending',
              entityType: 'Task',
              workspaceId: 'ws-1',
              taskKey: 'TN-10',
              boardName: 'Sprint 1',
              summary: 'Chuyển TN-10 sang Done',
              canApprove: true,
            },
          ],
        },
      })
    })

    mockedActionApi.approveAiAction.mockResolvedValue({
      id: 'act-99',
      action: 'MoveTaskToColumn',
      entityType: 'Task',
      entityId: 'task-10',
      status: 'Approved',
      requestedByUserId: 'u1',
      requestedByName: 'Manager',
      decidedByUserId: 'u1',
      decidedByName: 'Manager',
      decidedAt: '2026-12-13T10:00:00Z',
      decisionNote: null,
      taskCount: 0,
      createdAt: '2026-12-13T09:59:00Z',
      updatedAt: '2026-12-13T10:00:00Z',
      basis: null,
      beforeSnapshot: null,
      afterSnapshot: null,
      appliedSnapshot: null,
      createdTaskIds: [],
    })

    const { result } = renderHook(() =>
      useUnifiedAgentChat({
        scopeType: 'Board',
        workspaceId: 'ws-1',
        boardId: 'board-1',
        enabled: true,
      })
    )

    await waitFor(() => expect(result.current.model).toBe('deepseek-chat'))

    await act(async () => {
      await result.current.ask('Chuyển TN-10 sang Done')
    })

    expect(result.current.turns).toHaveLength(2)
    expect(result.current.turns[1].actionCards[0].status).toBe('Pending')

    await act(async () => {
      await result.current.approveAction('act-99')
    })

    expect(mockedActionApi.approveAiAction).toHaveBeenCalledWith('act-99')
    expect(result.current.turns[1].actionCards[0].status).toBe('Approved')
  })
})
