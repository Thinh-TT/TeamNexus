import React from 'react'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { BoardView } from '../BoardView'
import { aiActionApi } from '../../../ai/services/aiActionApi'
import { unifiedAgentChatApi } from '../../../ai/services/unifiedAgentChatApi'
import { useAiAssistantStore } from '../../../ai/store/useAiAssistantStore'
import { notificationApi } from '../../../ai/services/notificationApi'
import { observerApi } from '../../../ai/services/observerApi'
import { httpClient } from '../../../../shared/api'
import type { BoardResponse, ColumnResponse, TaskResponse } from '../../types/board.types'

/**
 * Phase 14.5–17 — Unified Board AI Agent Chat entry points, Floating Glass Dock,
 * Windows-style Popup, Side Panel, and legacy FAB removal.
 */

const mockBoard: BoardResponse = {
  id: 'board-1',
  workspaceId: 'ws-1',
  name: 'Sprint 2 Board',
  description: null,
  createdAt: '',
  updatedAt: '',
  columns: [],
}

const mockColumns: ColumnResponse[] = [
  {
    id: 'col-1',
    boardId: 'board-1',
    name: 'Cần làm',
    position: 0,
    isDone: false,
    createdAt: '',
    updatedAt: '',
    tasks: [],
  },
]

const mockTasks: TaskResponse[] = [
  {
    id: 'task-1',
    boardId: 'board-1',
    columnId: 'col-1',
    title: 'Thẻ cần kéo',
    description: null,
    position: 0,
    priority: 'Urgent',
    assigneeName: null,
    labels: [],
    createdAt: '',
    updatedAt: '',
    commentCount: 0,
  },
]

const moveTask = vi.fn()

vi.mock('../../hooks/useBoard', () => ({
  useBoard: () => ({
    board: mockBoard,
    columns: mockColumns,
    tasksByColumn: { 'col-1': mockTasks },
    workspaceLabels: [],
    activeTask: null,
    connectionStatus: 'connected',
    reconnect: vi.fn(),
    isLoading: false,
    refetch: vi.fn(),
    setActiveTask: vi.fn(),
    createColumn: vi.fn(),
    updateColumn: vi.fn(),
    deleteColumn: vi.fn(),
    createTask: vi.fn(),
    updateTask: vi.fn(),
    moveTask,
    deleteTask: vi.fn(),
    createLabel: vi.fn(),
    attachLabel: vi.fn(),
    detachLabel: vi.fn(),
  }),
}))

vi.mock('../../../../shared/api', () => ({
  httpClient: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() },
}))

vi.mock('../../../ai/services/aiActionApi', () => ({
  aiActionApi: { listAiActions: vi.fn() },
}))

vi.mock('../../../ai/services/notificationApi', () => ({
  notificationApi: { listNotifications: vi.fn() },
}))

vi.mock('../../../ai/services/observerApi', () => ({
  observerApi: { listObserverRuns: vi.fn() },
}))

vi.mock('../../../ai/services/unifiedAgentChatApi', () => ({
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

const mockedUnifiedApi = vi.mocked(unifiedAgentChatApi)

beforeEach(() => {
  vi.clearAllMocks()
  useAiAssistantStore.setState({
    isOpen: false,
    surfaceMode: 'side',
    panelMode: 'compact',
    customWidth: null,
    activeConversationByScope: {},
    attachmentsByBoard: {},
    pendingPrompt: null,
  })
  vi.mocked(aiActionApi.listAiActions).mockResolvedValue([])
  vi.mocked(observerApi.listObserverRuns).mockResolvedValue([])
  vi.mocked(notificationApi.listNotifications).mockResolvedValue({ unreadCount: 0, items: [] })
  vi.mocked(httpClient.get).mockImplementation(async (url: string) => {
    if (url === '/workspaces') {
      return { data: [{ id: 'ws-1', name: 'Workspace 1', role: 'Manager' }] }
    }
    return { data: [] }
  })

  mockedUnifiedApi.bootstrap.mockResolvedValue({
    enabled: true,
    model: 'deepseek-chat',
    personas: [{ key: 'general', displayName: 'TeamNexus Agent' }],
    defaultPersona: 'general',
    scopeType: 'Board',
    scopeLabel: 'Sprint 2 Board',
    workspaceId: 'ws-1',
    workspaceName: 'Workspace 1',
    boardId: 'board-1',
    boardName: 'Sprint 2 Board',
    canApproveInScope: true,
    starterPrompts: [],
    recentConversations: [],
  })
  mockedUnifiedApi.listConversations.mockResolvedValue([])
  mockedUnifiedApi.getTurns.mockResolvedValue([])
  mockedUnifiedApi.stream.mockResolvedValue()
})

const renderComponent = () =>
  render(
    <MemoryRouter>
      <BoardView workspaceId="ws-1" boardId="board-1" />
    </MemoryRouter>
  )

describe('BoardView — AI Agent Chat', () => {
  it('AGENTCHAT_FE1_removesLegacyFabAndShowsFloatingDockBarWithKanbanIntact', () => {
    renderComponent()

    expect(screen.queryByTestId('agent-chat-fab')).not.toBeInTheDocument()
    expect(screen.getByTestId('ai-floating-dock-bar')).toBeInTheDocument()
    expect(screen.getByTestId('board-ask-ai-btn')).toBeInTheDocument()
    expect(screen.getByText('Sprint 2 Board')).toBeInTheDocument()
    expect(screen.getByText('Thẻ cần kéo')).toBeInTheDocument()
  })

  it('AGENTCHAT_FE2_opensAndClosesUnifiedSidePanelWithoutMovingAnyCard', async () => {
    renderComponent()

    fireEvent.click(screen.getByTestId('board-ask-ai-btn'))

    await waitFor(() =>
      expect(mockedUnifiedApi.bootstrap).toHaveBeenCalledWith(
        expect.objectContaining({ scopeType: 'Board', workspaceId: 'ws-1', boardId: 'board-1' })
      )
    )

    expect(await screen.findByTestId('unified-agent-chat-panel')).toBeInTheDocument()
    expect(screen.queryByTestId('ai-floating-dock-bar')).not.toBeInTheDocument()
    expect(screen.getByTestId('agent-chat-attach-picker-button')).toBeInTheDocument()
    expect(moveTask).not.toHaveBeenCalled()

    fireEvent.click(screen.getByTestId('board-ask-ai-btn'))

    await waitFor(() => expect(screen.queryByTestId('unified-agent-chat-panel')).not.toBeInTheDocument())
    expect(screen.getByTestId('ai-floating-dock-bar')).toBeInTheDocument()
    expect(moveTask).not.toHaveBeenCalled()
  })

  it('AGENTCHAT_FE3_thePanelClosesThroughItsOwnButton', async () => {
    renderComponent()

    fireEvent.click(screen.getByTestId('board-ask-ai-btn'))
    await screen.findByTestId('unified-agent-chat-panel')

    fireEvent.click(screen.getByTestId('agent-chat-close'))

    await waitFor(() => expect(screen.queryByTestId('unified-agent-chat-panel')).not.toBeInTheDocument())
    expect(screen.getByTestId('ai-floating-dock-bar')).toBeInTheDocument()
  })

  it('AGENTCHAT_FE4_thePendingActionBadgeIsFetchedOncePerBoard', async () => {
    vi.mocked(aiActionApi.listAiActions).mockResolvedValue([])

    renderComponent()

    await waitFor(() => expect(vi.mocked(aiActionApi.listAiActions)).toHaveBeenCalled())
    expect(vi.mocked(aiActionApi.listAiActions)).toHaveBeenCalledTimes(1)
  })

  it('AGENTCHAT_FE5_sends a card to unified chat from its "…" menu, without dragging it', async () => {
    renderComponent()

    expect(screen.queryByTestId('unified-agent-chat-panel')).not.toBeInTheDocument()

    fireEvent.click(screen.getByTestId('task-card-menu-task-1'))
    fireEvent.click(await screen.findByText('Gửi vào AI Chat'))

    expect(await screen.findByTestId('unified-agent-chat-panel')).toBeInTheDocument()
    expect(await screen.findByTestId('agent-chat-attachment-task-1')).toBeInTheDocument()
    expect(moveTask).not.toHaveBeenCalled()
  })

  it('AGENTCHAT_FE6_offers the board picker with unified store attachment', async () => {
    renderComponent()

    fireEvent.click(screen.getByTestId('board-ask-ai-btn'))
    await screen.findByTestId('unified-agent-chat-panel')

    fireEvent.click(screen.getByTestId('agent-chat-attach-picker-button'))
    expect(await screen.findByTestId('agent-chat-picker-option-task-1')).toBeInTheDocument()

    fireEvent.click(screen.getByTestId('agent-chat-picker-option-task-1'))

    expect(await screen.findByTestId('agent-chat-attachment-task-1')).toBeInTheDocument()
    expect(moveTask).not.toHaveBeenCalled()
  })

  it('AGENTCHAT_FE7_submitsFromFloatingDockToOpenPopupAndSwitchesCleanlyToSidePanel', async () => {
    renderComponent()

    const dockInput = screen.getByTestId('ai-floating-dock-input')
    fireEvent.change(dockInput, { target: { value: 'Kiểm tra tiến độ cột Đang làm' } })
    fireEvent.keyDown(dockInput, { key: 'Enter', shiftKey: false })

    expect(await screen.findByTestId('ai-popup-shell')).toBeInTheDocument()
    const panel = await screen.findByTestId('unified-agent-chat-panel')
    expect(panel).toHaveAttribute('data-variant', 'popup')

    await waitFor(() =>
      expect(mockedUnifiedApi.stream).toHaveBeenCalledWith(
        expect.objectContaining({
          scopeType: 'Board',
          boardId: 'board-1',
          message: 'Kiểm tra tiến độ cột Đang làm',
        }),
        expect.anything()
      )
    )

    fireEvent.click(screen.getByTestId('unified-chat-switch-surface'))

    await waitFor(() => expect(screen.queryByTestId('ai-popup-shell')).not.toBeInTheDocument())
    expect(screen.getByTestId('unified-agent-chat-panel')).toHaveAttribute('data-variant', 'side')

    const resizer = screen.getByTestId('agent-chat-resizer')
    expect(resizer.style.flexShrink).toBe('0')
    expect(resizer.style.userSelect).toBe('none')
  })
})
