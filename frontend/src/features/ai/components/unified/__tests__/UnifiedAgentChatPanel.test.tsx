import { DndContext } from '@dnd-kit/core'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { unifiedAgentChatApi } from '../../../services/unifiedAgentChatApi'
import { useAiAssistantStore } from '../../../store/useAiAssistantStore'
import { UnifiedAgentChatPanel } from '../UnifiedAgentChatPanel'

vi.mock('../../../services/unifiedAgentChatApi', () => ({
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

const mockedApi = vi.mocked(unifiedAgentChatApi)

describe('UnifiedAgentChatPanel', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    useAiAssistantStore.setState({
      isOpen: true,
      surfaceMode: 'side',
      panelMode: 'compact',
      customWidth: null,
      activeConversationByScope: {},
      attachmentsByBoard: {},
      pendingPrompt: null,
    })

    mockedApi.bootstrap.mockResolvedValue({
      enabled: true,
      model: 'deepseek-chat',
      personas: [
        { key: 'general', displayName: 'TeamNexus Agent' },
        { key: 'tech_lead', displayName: 'AI Tech Lead' },
      ],
      defaultPersona: 'general',
      scopeType: 'Global',
      scopeLabel: 'Toàn bộ không gian',
      workspaceId: null,
      workspaceName: null,
      boardId: null,
      boardName: null,
      canApproveInScope: true,
      starterPrompts: [
        {
          id: 'global-workspaces-summary',
          title: 'Tóm tắt các workspace của tôi',
          description: 'Tổng hợp tiến độ và điểm sức khỏe.',
          prompt: 'Hãy tóm tắt các workspace của tôi',
          category: 'Tổng quan',
          requiresInput: false,
          placeholder: null,
        },
        {
          id: 'global-drilldown-workspace',
          title: 'Hỏi sâu về một workspace',
          description: 'Tra cứu bảng/thẻ.',
          prompt: 'Kiểm tra workspace: ',
          category: 'Tra cứu',
          requiresInput: true,
          placeholder: 'Nhập tên workspace...',
        },
      ],
      recentConversations: [],
    })
    mockedApi.listConversations.mockResolvedValue([])
  })

  it('loads bootstrap starter prompts and streams response when clicking a starter prompt', async () => {
    mockedApi.stream.mockImplementation(async (_req, opts) => {
      opts.onEvent({ event: 'meta', data: { conversationId: 'conv-1', scopeType: 'Global' } })
      opts.onEvent({ event: 'tool_start', data: { callId: 'c1', name: 'list_my_workspaces', label: 'Tổng hợp danh sách Workspace' } })
      opts.onEvent({ event: 'tool_result', data: { callId: 'c1', name: 'list_my_workspaces', label: 'Tổng hợp danh sách Workspace', status: 'completed', summary: 'Tìm thấy 2 workspace', durationMs: 32, isError: false } })
      opts.onEvent({ event: 'delta', data: { text: 'Bạn đang tham gia 2 workspace.' } })
      opts.onEvent({
        event: 'done',
        data: {
          conversationId: 'conv-1',
          turnId: 'turn-1',
          answer: 'Bạn đang tham gia 2 workspace.',
          toolTrace: [
            {
              callId: 'c1',
              name: 'list_my_workspaces',
              label: 'Tổng hợp danh sách Workspace',
              status: 'completed',
              summary: 'Tìm thấy 2 workspace',
              durationMs: 32,
              isError: false,
            },
          ],
          actionCards: [],
        },
      })
    })

    render(
      <DndContext>
        <UnifiedAgentChatPanel scopeType="Global" width={400} onClose={vi.fn()} />
      </DndContext>
    )

    const starter = await screen.findByTestId('starter-prompt-global-workspaces-summary')
    fireEvent.click(starter)

    await waitFor(() => {
      expect(screen.getByText('Bạn đang tham gia 2 workspace.')).toBeInTheDocument()
    })
    expect(screen.getByText(/Đã sử dụng 1 công cụ/)).toBeInTheDocument()
  })

  it('opens slash prompt menu when typing / and toggles compact/wide mode', async () => {
    render(
      <DndContext>
        <UnifiedAgentChatPanel scopeType="Global" width={400} onClose={vi.fn()} />
      </DndContext>
    )

    await screen.findByTestId('starter-prompts-grid')
    const input = screen.getByTestId('unified-chat-input')
    fireEvent.change(input, { target: { value: '/' } })

    expect(screen.getByTestId('slash-prompt-menu')).toBeInTheDocument()

    expect(useAiAssistantStore.getState().panelMode).toBe('compact')
    fireEvent.click(screen.getByTestId('unified-chat-resize-mode-btn'))
    expect(useAiAssistantStore.getState().panelMode).toBe('wide')
  })
})
