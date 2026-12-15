import React from 'react'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { TaskDetailModal } from '../TaskDetailModal'
import { boardApi } from '../../services/boardApi'
import { jevApi } from '../../../ai/services/jevApi'
import { useBoardStore } from '../../stores/boardStore'
import { useTriageCacheStore } from '../../../ai/store/useTriageCacheStore'
import type { ColumnResponse, TaskResponse } from '../../types/board.types'

// Mock useAuth
vi.mock('../../../auth', () => ({
  useAuth: () => ({
    user: { id: 'u-1', email: 'test@example.com', displayName: 'Test User' },
  }),
}))

// Mock useAgentRuns
vi.mock('../../ai', () => ({
  useAgentRuns: () => ({
    currentRun: null,
    runDetail: null,
    loading: false,
    actionLoading: false,
    fetchRuns: vi.fn(),
    startRun: vi.fn(),
    rerun: vi.fn(),
    cancelRun: vi.fn(),
  }),
  AgentRunPanel: () => <div data-testid="agent-run-panel" />,
  AttachmentList: () => <div data-testid="attachment-list" />,
}))

vi.mock('../../ai/components/AiChatPanel', () => ({
  AiChatPanel: ({ taskId }: { taskId: string }) => (
    <div data-testid="ai-chat-panel" data-task-id={taskId}>
      AiChatPanel Mock
    </div>
  ),
}))

// Mock jevApi so TaskDetailModal tests stay deterministic and never make real HTTP calls
vi.mock('../../../ai/services/jevApi', () => ({
  jevApi: {
    triageTask: vi.fn(),
    applyTriage: vi.fn(),
    getTaxonomies: vi.fn().mockResolvedValue({
      workspaceId: 'ws-1',
      domains: [
        { id: 'd-1', kind: 'domain', key: 'Frontend', label: 'Frontend', colorHex: '#722ed1', position: 0 },
        { id: 'd-2', kind: 'domain', key: 'DevOps', label: 'DevOps / Infra', colorHex: '#13c2c2', position: 1 },
        { id: 'd-3', kind: 'domain', key: 'UI/UX', label: 'UI/UX', colorHex: '#a0d911', position: 2 },
      ],
      workTypes: [
        { id: 'w-1', kind: 'work_type', key: 'Bug', label: 'Bug', colorHex: '#ff4d4f', position: 0 },
        { id: 'w-2', kind: 'work_type', key: 'Documentation', label: 'Documentation', colorHex: '#8c8c8c', position: 1 },
      ],
      seeded: false,
    }),
    suggestAssignees: vi.fn(),
  },
}))

// Mock boardApi
vi.mock('../../services/boardApi', () => ({
  boardApi: {
    getComments: vi.fn().mockResolvedValue([]),
    createComment: vi.fn(),
    updateComment: vi.fn(),
    deleteComment: vi.fn(),
  },
}))

describe('TaskDetailModal', () => {
  const mockTask: TaskResponse = {
    id: 'task-100',
    boardId: 'board-1',
    columnId: 'col-1',
    title: 'Nhiệm vụ kiểm thử',
    description: 'Nội dung **quan trọng** cần xem',
    position: 0,
    priority: 'Low',
    dueDate: '2026-09-20T00:00:00.000Z',
    assigneeId: 'u-1',
    assigneeName: 'Alex Tran',
    createdAt: '2026-09-09T00:00:00Z',
    updatedAt: '2026-09-09T00:00:00Z',
    completedAt: null,
    labels: [],
    commentCount: 0,
    assigneeIsAiAgent: false,
    activeAgentRunId: null,
  }

  const mockColumns: ColumnResponse[] = [
    { id: 'col-1', boardId: 'board-1', name: 'Cần làm', position: 0, isDone: false, isClarification: false, createdAt: '', updatedAt: '', tasks: [] },
    { id: 'col-2', boardId: 'board-1', name: 'Đang làm', position: 1, isDone: false, isClarification: false, createdAt: '', updatedAt: '', tasks: [] },
    { id: 'col-3', boardId: 'board-1', name: 'Hoàn thành', position: 2, isDone: true, isClarification: false, createdAt: '', updatedAt: '', tasks: [] },
  ]

  const mockMembers = [
    { userId: 'u-1', displayName: 'Alex Tran', email: 'alex@example.com', role: 'Admin', memberType: 'human' as const },
    { userId: 'u-2', displayName: 'Bob Agent', email: 'bob@agent.internal', role: 'Member', memberType: 'ai_agent' as const },
  ]

  const onUpdateTask = vi.fn().mockResolvedValue({})
  const onMoveTask = vi.fn().mockResolvedValue({})
  const onDeleteTask = vi.fn().mockResolvedValue({})
  const onCreateLabel = vi.fn().mockResolvedValue(undefined)
  const onAttachLabel = vi.fn().mockResolvedValue({})
  const onDetachLabel = vi.fn().mockResolvedValue({})
  const onApplyTriage = vi.fn().mockResolvedValue(mockTask)
  const onClose = vi.fn()

  beforeEach(() => {
    vi.clearAllMocks()
    vi.useRealTimers()
    useTriageCacheStore.getState().clearAll()
    vi.mocked(jevApi.triageTask).mockResolvedValue({
      suggestedDomain: null,
      suggestedWorkType: null,
      suggestedPriority: null,
      needsSecurityReview: false,
      confidenceScore: 0.3,
      routingAdvice: 'ManualRequired',
      options: [],
      degraded: false,
      model: 'fake-jev',
      latencyMs: 10,
    })
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  const renderModal = (
    taskProp: TaskResponse | null = mockTask,
    open = true,
    withApplyTriage = true
  ) => {
    return render(
      <TaskDetailModal
        task={taskProp}
        columns={mockColumns}
        workspaceLabels={[]}
        workspaceId="ws-1"
        workspaceMembers={mockMembers}
        isManagerOrAdmin={true}
        open={open}
        onClose={onClose}
        onUpdateTask={onUpdateTask}
        onMoveTask={onMoveTask}
        onDeleteTask={onDeleteTask}
        onCreateLabel={onCreateLabel}
        onAttachLabel={onAttachLabel}
        onDetachLabel={onDetachLabel}
        onApplyTriage={withApplyTriage ? onApplyTriage : undefined}
      />
    )
  }

  it('renders modal with task title and description', () => {
    renderModal()
    expect(screen.getByDisplayValue('Nhiệm vụ kiểm thử')).toBeInTheDocument()
    expect(screen.getByDisplayValue('Nội dung **quan trọng** cần xem')).toBeInTheDocument()
  })

  it('renders preview description with strong tag when switched to preview mode', async () => {
    renderModal()

    // Click "Xem trước" tab
    const previewTab = screen.getByRole('radio', { name: 'Xem trước' }) || screen.getByText('Xem trước')
    fireEvent.click(previewTab)

    await waitFor(() => {
      const strongEl = screen.getByText('quan trọng')
      expect(strongEl.tagName).toBe('STRONG')
    })
  })

  it('toggles between Soạn and Xem trước modes via Segmented', async () => {
    renderModal()

    const previewTab = screen.getByText('Xem trước')
    fireEvent.click(previewTab)
    await waitFor(() => {
      expect(screen.getByText('quan trọng')).toBeInTheDocument()
    })

    const writeTab = document.querySelectorAll('.ant-segmented-item')[0] || screen.getByText('Soạn')
    fireEvent.click(writeTab)
    await waitFor(() => {
      expect(screen.getByPlaceholderText('Thêm mô tả chi tiết cho thẻ này...')).toBeInTheDocument()
      expect(screen.queryByTestId('description-preview')).toBeNull()
    })
  })

  it('renders placeholder "Chưa có mô tả" when description is empty in preview mode', async () => {
    const emptyTask = { ...mockTask, description: null }
    renderModal(emptyTask)

    const previewTab = screen.getByText('Xem trước')
    fireEvent.click(previewTab)

    await waitFor(() => {
      expect(screen.getByText('Chưa có mô tả')).toBeInTheDocument()
    })
  })

  it('changes Priority: onUpdateTask receives the NEW priority value (Item H test)', async () => {
    renderModal()

    // Find priority select and change value to "Urgent"
    const prioritySelect = screen.getByText('Thấp') // Current priority label for "Low"
    fireEvent.mouseDown(prioritySelect)

    // Select "Khẩn cấp" (Urgent) from dropdown
    await waitFor(() => {
      expect(screen.getByText('Khẩn cấp')).toBeInTheDocument()
    })
    fireEvent.click(screen.getByText('Khẩn cấp'))

    await waitFor(() => {
      expect(onUpdateTask).toHaveBeenCalledWith(
        mockTask.id,
        expect.objectContaining({ priority: 'Urgent' })
      )
    })
  })

  it('clears priority: calls onUpdateTask with priority null when priority is cleared', async () => {
    renderModal()

    // Ant Design select clear button
    const clearBtn = document.querySelector('.ant-select-clear')
    if (clearBtn) {
      fireEvent.click(clearBtn)
      await waitFor(() => {
        expect(onUpdateTask).toHaveBeenCalledWith(
          mockTask.id,
          expect.objectContaining({ priority: null })
        )
      })
    }
  })

  it('changes due date: calls onUpdateTask with ISO string when DatePicker changes', async () => {
    renderModal()

    const dateInput = screen.getByPlaceholderText('Chọn ngày hạn chót')
    fireEvent.mouseDown(dateInput)
    fireEvent.change(dateInput, { target: { value: '25/12/2026' } })
    fireEvent.keyDown(dateInput, { key: 'Enter', code: 'Enter' })

    await waitFor(() => {
      expect(onUpdateTask).toHaveBeenCalledWith(
        mockTask.id,
        expect.objectContaining({
          dueDate: expect.any(String),
        })
      )
    })
  })

  it('calls onUpdateTask with updated description on blur', async () => {
    renderModal()

    const descInput = screen.getByPlaceholderText('Thêm mô tả chi tiết cho thẻ này...')
    fireEvent.change(descInput, { target: { value: 'Mô tả mới đã cập nhật' } })
    fireEvent.blur(descInput)

    await waitFor(() => {
      expect(onUpdateTask).toHaveBeenCalledWith(
        mockTask.id,
        expect.objectContaining({ description: 'Mô tả mới đã cập nhật' })
      )
    })
  })

  it('moves task to new column: calls onMoveTask when column Select changes', async () => {
    renderModal()

    const colSelect = screen.getByText('Cần làm')
    fireEvent.mouseDown(colSelect)

    await waitFor(() => {
      expect(screen.getByText('Đang làm')).toBeInTheDocument()
    })
    fireEvent.click(screen.getByText('Đang làm'))

    await waitFor(() => {
      expect(onMoveTask).toHaveBeenCalledWith(mockTask.id, 'col-1', 'col-2', 0)
    })
  })

  it('renders assignee select with data-testid="assignee-select"', () => {
    renderModal()
    expect(screen.getByTestId('assignee-select')).toBeInTheDocument()
  })

  it('renders "Hỏi AI" tab with data-testid="ai-chat-tab"', () => {
    renderModal()
    expect(screen.getByTestId('ai-chat-tab')).toBeInTheDocument()
    // Phase 14.5 §B clarified the label: the board has its own "AI Agent Chat" panel, so this tab names
    // WHICH chat it opens. The `data-testid` is unchanged, so nothing that located the tab by id broke.
    expect(screen.getByText('Hỏi AI về thẻ này')).toBeInTheDocument()
  })

  it('switches to "Hỏi AI" tab and renders AiChatPanel while keeping modal open', async () => {
    renderModal()
    const aiTab = screen.getByTestId('ai-chat-tab')
    fireEvent.click(aiTab)

    await waitFor(() => {
      expect(screen.getByTestId('ai-chat-panel')).toBeInTheDocument()
      expect(screen.getByTestId('ai-chat-panel')).toHaveAttribute('data-task-id', mockTask.id)
    })
  })

  it('displays TN-42 and copies task code to clipboard; falls back to #XXXXXXXX when taskNumber is missing', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    })

    const { unmount } = renderModal({ ...mockTask, taskNumber: 42 })

    expect(screen.getByTestId('task-detail-number')).toHaveTextContent('TN-42')
    fireEvent.click(screen.getByTestId('copy-task-number-btn'))

    await waitFor(() => {
      expect(writeText).toHaveBeenCalledWith('TN-42')
    })

    unmount()

    renderModal({ ...mockTask, taskNumber: undefined })
    expect(screen.getByTestId('task-detail-number')).toHaveTextContent('#TASK-100')
    expect(screen.queryByTestId('copy-task-number-btn')).not.toBeInTheDocument()
  })

  it('does not claim copy success when the clipboard API is unavailable', async () => {
    // Review 15.5 F2: `await navigator.clipboard?.writeText(...)` resolved as a no-op.
    Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true })

    renderModal({ ...mockTask, taskNumber: 42 })
    fireEvent.click(screen.getByTestId('copy-task-number-btn'))

    expect(
      await screen.findByText(
        'Trình duyệt không cho phép sao chép — hãy bôi đen mã và sao chép thủ công.'
      )
    ).toBeInTheDocument()
  })

  it('renders GitHub external links section with state badge and target=_blank anchor', () => {
    renderModal({
      ...mockTask,
      taskNumber: 42,
      externalLinks: [
        {
          id: 'lnk-1',
          provider: 'github',
          linkType: 'pull_request',
          externalId: 'octocat/TeamNexus#88',
          externalUrl: 'https://github.com/octocat/TeamNexus/pull/88',
          title: 'Add webhook support',
          state: 'merged',
          updatedAt: '2026-11-10T10:00:00Z',
        },
        {
          id: 'lnk-2',
          provider: 'github',
          linkType: 'issue',
          externalId: 'octocat/TeamNexus#12',
          externalUrl: 'https://github.com/octocat/TeamNexus/issues/12',
          title: 'Bug report',
          state: 'open',
          updatedAt: '2026-11-10T10:00:00Z',
        },
      ],
    })

    const section = screen.getByTestId('task-external-links')
    expect(section).toBeInTheDocument()
    expect(screen.getByText('Liên kết GitHub (2)')).toBeInTheDocument()
    expect(screen.getByText('PR · octocat/TeamNexus#88')).toBeInTheDocument()
    expect(screen.getByText('Merged')).toBeInTheDocument()
    expect(screen.getByText('Issue · octocat/TeamNexus#12')).toBeInTheDocument()
    expect(screen.getByText('Open')).toBeInTheDocument()

    const links = screen.getAllByRole('link', { name: /Mở GitHub/i })
    expect(links[0]).toHaveAttribute('href', 'https://github.com/octocat/TeamNexus/pull/88')
    expect(links[0]).toHaveAttribute('target', '_blank')
  })

  it('renders GITHUB BOT badge, dark GitHub avatar, and safe Markdown links for GitHub Bot comments', async () => {
    vi.mocked(boardApi.getComments).mockResolvedValueOnce([
      {
        id: 'c-bot',
        taskId: mockTask.id,
        authorId: '00000000-0000-0000-0000-00000000b071',
        authorName: 'GitHub Bot',
        content:
          '💬 **@octocat** đã bình luận trên GitHub ([#88](https://github.com/octocat/TeamNexus/pull/88)):',
        createdAt: '2026-11-10T12:00:00Z',
        updatedAt: '2026-11-10T12:00:00Z',
      },
    ])

    renderModal()

    await waitFor(() => {
      expect(screen.getByTestId('github-bot-comment-tag')).toHaveTextContent('GITHUB BOT')
      expect(screen.getByTestId('github-bot-comment-avatar')).toBeInTheDocument()
      const commentLink = screen.getByRole('link', { name: '#88' })
      expect(commentLink).toHaveAttribute('href', 'https://github.com/octocat/TeamNexus/pull/88')
      expect(commentLink).toHaveAttribute('target', '_blank')
    })
  })

  it('does not treat a display name "GitHub Bot" as the system bot (identity comes from authorId)', async () => {
    vi.mocked(boardApi.getComments).mockResolvedValueOnce([
      {
        id: 'c-spoof',
        taskId: mockTask.id,
        authorId: 'u-2',
        authorName: 'GitHub Bot',
        content: 'Tôi chỉ là người dùng đổi tên hiển thị.',
        createdAt: '2026-11-10T12:00:00Z',
        updatedAt: '2026-11-10T12:00:00Z',
      },
    ])

    renderModal()

    expect(
      await screen.findByText('Tôi chỉ là người dùng đổi tên hiển thị.')
    ).toBeInTheDocument()
    expect(screen.queryByTestId('github-bot-comment-tag')).not.toBeInTheDocument()
    expect(screen.queryByTestId('github-bot-comment-avatar')).not.toBeInTheDocument()
  })

  it('renders "Đang duyệt PR" pill in modal header when task sits in an isInReview column', () => {
    const columnsWithReview: ColumnResponse[] = [
      ...mockColumns,
      {
        id: 'col-review',
        boardId: 'board-1',
        name: 'Code Review',
        position: 3,
        isDone: false,
        isClarification: false,
        isInReview: true,
        createdAt: '',
        updatedAt: '',
        tasks: [],
      },
    ]

    render(
      <TaskDetailModal
        task={{ ...mockTask, columnId: 'col-review' }}
        columns={columnsWithReview}
        workspaceLabels={[]}
        workspaceId="ws-1"
        workspaceMembers={mockMembers}
        isManagerOrAdmin={true}
        open={true}
        onClose={onClose}
        onUpdateTask={onUpdateTask}
        onMoveTask={onMoveTask}
        onDeleteTask={onDeleteTask}
        onCreateLabel={onCreateLabel}
        onAttachLabel={onAttachLabel}
        onDetachLabel={onDetachLabel}
      />
    )

    expect(screen.getByText('Cột: Code Review')).toBeInTheDocument()
    expect(screen.getByText('Đang duyệt PR')).toBeInTheDocument()
  })

  it('skips automatic Jev triage when opening a Done task or an already-classified task', async () => {
    vi.useFakeTimers()

    const doneTask: TaskResponse = { ...mockTask, columnId: 'col-3' }
    const { unmount } = renderModal(doneTask)

    await act(async () => {
      vi.advanceTimersByTime(600)
    })

    expect(jevApi.triageTask).not.toHaveBeenCalled()
    expect(screen.getByTestId('jev-triage-skipped')).toBeInTheDocument()
    expect(screen.getByText('Thẻ đã hoàn thành')).toBeInTheDocument()
    unmount()

    const classifiedTask: TaskResponse = {
      ...mockTask,
      priority: 'Low',
      labels: [
        { id: 'l-1', workspaceId: 'ws-1', name: 'DevOps', color: '#13c2c2', createdAt: '' },
        { id: 'l-2', workspaceId: 'ws-1', name: 'documentation', color: '#8c8c8c', createdAt: '' },
      ],
    }
    renderModal(classifiedTask)

    await act(async () => {
      vi.advanceTimersByTime(600)
    })

    expect(jevApi.triageTask).not.toHaveBeenCalled()
    expect(screen.getByText('Đã phân loại đủ')).toBeInTheDocument()
  })

  it('applies domain, workType, and priority together when clicking "Áp dụng toàn bộ gợi ý"', async () => {
    vi.useFakeTimers()
    vi.mocked(jevApi.triageTask).mockResolvedValueOnce({
      suggestedDomain: 'DevOps',
      suggestedWorkType: 'Documentation',
      suggestedPriority: 'High',
      needsSecurityReview: false,
      confidenceScore: 0.98,
      routingAdvice: 'DirectAssign',
      options: [],
      degraded: false,
      model: 'typesafe/jev-1.13',
      latencyMs: 250,
    })

    const partiallyLabeledTask: TaskResponse = {
      ...mockTask,
      priority: 'Low',
      labels: [
        { id: 'l-doc', workspaceId: 'ws-1', name: 'documentation', color: '#8c8c8c', createdAt: '' },
      ],
    }

    renderModal(partiallyLabeledTask)

    await act(async () => {
      vi.advanceTimersByTime(450)
    })

    expect(screen.getByTestId('jev-triage-panel')).toBeInTheDocument()
    const applyBtn = screen.getByTestId('jev-triage-apply-all-btn')
    await act(async () => {
      fireEvent.click(applyBtn)
    })

    // Documentation is already attached (case-insensitive), so only DevOps + High priority are sent.
    expect(onApplyTriage).toHaveBeenCalledWith(mockTask.id, {
      domain: 'DevOps',
      priority: 'High',
    })
  })

  it('toggles domain/workType labels and sets priority when clicking OfferChoices options', async () => {
    vi.useFakeTimers()
    vi.mocked(jevApi.triageTask).mockResolvedValueOnce({
      suggestedDomain: null,
      suggestedWorkType: null,
      suggestedPriority: null,
      needsSecurityReview: false,
      confidenceScore: 0.56,
      routingAdvice: 'OfferChoices',
      options: [
        { field: 'domain', value: 'Frontend', probability: 0.62 },
        { field: 'domain', value: 'UI/UX', probability: 0.38 },
        { field: 'workType', value: 'Bug', probability: 1.0 },
        { field: 'priority', value: 'High', probability: 0 },
      ],
      degraded: false,
      model: 'typesafe/jev-1.13',
      latencyMs: 401,
    })

    const taskWithFrontend: TaskResponse = {
      ...mockTask,
      priority: 'Medium',
      labels: [
        { id: 'l-fe', workspaceId: 'ws-1', name: 'Frontend', color: '#722ed1', createdAt: '' },
      ],
    }

    renderModal(taskWithFrontend)

    await act(async () => {
      vi.advanceTimersByTime(450)
    })

    // Clicking unattached workType 'Bug' applies it
    await act(async () => {
      fireEvent.click(screen.getByTestId('jev-option-workType-Bug'))
    })
    expect(onApplyTriage).toHaveBeenCalledWith(mockTask.id, { workType: 'Bug' })

    // Clicking already-attached domain 'Frontend' toggles it off via onDetachLabel
    await act(async () => {
      fireEvent.click(screen.getByTestId('jev-option-domain-Frontend'))
    })
    expect(onDetachLabel).toHaveBeenCalledWith(mockTask.id, 'l-fe')

    // Clicking priority 'High' updates priority via onApplyTriage
    await act(async () => {
      fireEvent.click(screen.getByTestId('jev-option-priority-High'))
    })
    expect(onApplyTriage).toHaveBeenCalledWith(mockTask.id, { priority: 'High' })
  })

  it('syncs real-time CommentAdded, CommentUpdated, and CommentDeleted while modal is open (BUG-17-QA-04, KAN-02)', async () => {
    vi.mocked(boardApi.getComments).mockResolvedValueOnce([])

    renderModal()

    expect(await screen.findByText(/Chưa có bình luận nào/i)).toBeInTheDocument()

    const incoming = {
      id: 'comm-rt-1',
      taskId: mockTask.id,
      authorId: 'u-2',
      authorName: 'QA Manager',
      content: 'Bình luận thời gian thực',
      createdAt: '2026-12-15T13:15:00Z',
      updatedAt: '2026-12-15T13:15:00Z',
    }

    act(() => {
      useBoardStore.getState().applyCommentAdded(incoming)
    })

    expect(await screen.findByText('Bình luận thời gian thực')).toBeInTheDocument()
    expect(screen.getByText(/Bình luận \(1\)/)).toBeInTheDocument()

    // Duplicate CommentAdded with same id must not create duplicate row
    act(() => {
      useBoardStore.getState().applyCommentAdded(incoming)
    })
    expect(screen.getAllByText('Bình luận thời gian thực')).toHaveLength(1)

    // Real-time update
    act(() => {
      useBoardStore.getState().applyCommentUpdated({
        ...incoming,
        content: 'Bình luận đã sửa realtime',
      })
    })
    expect(await screen.findByText('Bình luận đã sửa realtime')).toBeInTheDocument()
    expect(screen.queryByText('Bình luận thời gian thực')).not.toBeInTheDocument()

    // Real-time delete
    act(() => {
      useBoardStore.getState().applyCommentDeleted('comm-rt-1', mockTask.id)
    })
    await waitFor(() => {
      expect(screen.queryByText('Bình luận đã sửa realtime')).not.toBeInTheDocument()
      expect(screen.getByText(/Chưa có bình luận nào/i)).toBeInTheDocument()
    })
  })
})
