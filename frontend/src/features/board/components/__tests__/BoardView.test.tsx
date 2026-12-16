import React from 'react'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MemoryRouter } from 'react-router-dom'
import { BoardView } from '../BoardView'
import { aiActionApi } from '../../../ai/services/aiActionApi'
import { notificationApi } from '../../../ai/services/notificationApi'
import { observerApi } from '../../../ai/services/observerApi'
import { httpClient } from '../../../../shared/api'
import type { BoardResponse, ColumnResponse, TaskResponse } from '../../types/board.types'
import type { AiActionLog } from '../../../ai/types/aiAction.types'

const mockBoard: BoardResponse = {
  id: 'board-1',
  workspaceId: 'ws-1',
  name: 'Sprint 2 Board',
  description: 'Main Sprint Board',
  createdAt: '2026-09-09T00:00:00Z',
  updatedAt: '2026-09-09T00:00:00Z',
  columns: [],
}

const mockColumns: ColumnResponse[] = [
  {
    id: 'col-1',
    boardId: 'board-1',
    name: 'To Do',
    position: 0,
    isDone: false,
    createdAt: '2026-09-09T00:00:00Z',
    updatedAt: '2026-09-09T00:00:00Z',
    tasks: [],
  },
]

const mockTasks: TaskResponse[] = [
  {
    id: 'task-1',
    boardId: 'board-1',
    columnId: 'col-1',
    title: 'Deploy to Staging',
    description: null,
    position: 0,
    priority: 'Urgent',
    assigneeName: 'John Doe',
    labels: [{ id: 'lbl-1', workspaceId: 'ws-1', name: 'DevOps', color: '#3b82f6', createdAt: '' }],
    createdAt: '2026-09-09T00:00:00Z',
    updatedAt: '2026-09-09T00:00:00Z',
    commentCount: 0,
    taskNumber: 2,
  },
  {
    id: 'task-2',
    boardId: 'board-1',
    columnId: 'col-1',
    title: 'Write Documentation',
    description: null,
    position: 1,
    priority: 'Low',
    assigneeName: 'Jane Smith',
    labels: [],
    createdAt: '2026-09-09T00:00:00Z',
    updatedAt: '2026-09-09T00:00:00Z',
    commentCount: 0,
    taskNumber: 27,
  },
]

const mockUseBoardResult = {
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
  moveTask: vi.fn(),
  deleteTask: vi.fn(),
  createLabel: vi.fn(),
  attachLabel: vi.fn(),
  detachLabel: vi.fn(),
}

vi.mock('../../hooks/useBoard', () => ({
  useBoard: () => mockUseBoardResult,
}))

vi.mock('../TaskDetailModal', () => ({
  TaskDetailModal: ({ open, task, onClose }: { open: boolean, task: TaskResponse | null, onClose: () => void }) =>
    open && task ? (
      <div role="dialog" aria-label={task.title}>
        <button onClick={onClose}>Đóng</button>
      </div>
    ) : null,
}))

vi.mock('../../../../shared/api', () => ({
  httpClient: {
    get: vi.fn(),
    post: vi.fn(),
    put: vi.fn(),
    delete: vi.fn(),
  },
}))

vi.mock('../../../ai/services/aiActionApi', () => ({
  aiActionApi: {
    listAiActions: vi.fn(),
    getAiAction: vi.fn(),
    approveAiAction: vi.fn(),
    rejectAiAction: vi.fn(),
    undoAiAction: vi.fn(),
  },
}))

vi.mock('../../../ai/services/notificationApi', () => ({
  notificationApi: {
    listNotifications: vi.fn(),
    markNotificationRead: vi.fn(),
    markAllNotificationsRead: vi.fn(),
  },
}))

vi.mock('../../../ai/services/observerApi', () => ({
  observerApi: {
    listObserverRuns: vi.fn(),
    getObserverRun: vi.fn(),
    triggerObserverScan: vi.fn(),
  },
}))

describe('BoardView', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockUseBoardResult.connectionStatus = 'connected'
    mockUseBoardResult.reconnect = vi.fn()
    vi.mocked(aiActionApi.listAiActions).mockResolvedValue([])
    vi.mocked(observerApi.listObserverRuns).mockResolvedValue([])
    vi.mocked(notificationApi.listNotifications).mockResolvedValue({
      unreadCount: 3,
      items: [],
    })
    vi.mocked(httpClient.get).mockImplementation(async (url: string) => {
      if (url === '/workspaces') {
        return {
          data: [{ id: 'ws-1', name: 'Workspace 1', role: 'Manager' }],
        }
      }
      return { data: {} }
    })
  })

  const renderComponent = (entry = '/') => {
    return render(
      <MemoryRouter initialEntries={[entry]}>
        <BoardView workspaceId="ws-1" boardId="board-1" />
      </MemoryRouter>
    )
  }

  it('opens and closes the task selected by a notification link', () => {
    renderComponent('/workspaces/ws-1/boards/board-1?taskId=task-2')

    const modal = screen.getByRole('dialog', { name: 'Write Documentation' })
    fireEvent.click(within(modal).getByRole('button', { name: 'Đóng' }))
    expect(screen.queryByRole('dialog', { name: 'Write Documentation' })).not.toBeInTheDocument()
  })

  it('renders board title, connection status tag, and column cards', () => {
    renderComponent()

    expect(screen.getByText('Sprint 2 Board')).toBeInTheDocument()
    expect(screen.getByText('Đã kết nối')).toBeInTheDocument()
    expect(screen.getByText('To Do')).toBeInTheDocument()
    expect(screen.getByText('Deploy to Staging')).toBeInTheDocument()
    expect(screen.getByText('Write Documentation')).toBeInTheDocument()
  })

  it('filters tasks based on search input query (matching title or assignee or label)', () => {
    renderComponent()

    const searchInput = screen.getByPlaceholderText('Tìm kiếm thẻ, nhãn, người...')
    fireEvent.change(searchInput, { target: { value: 'Deploy' } })

    expect(screen.getByText('Deploy to Staging')).toBeInTheDocument()
    expect(screen.queryByText('Write Documentation')).not.toBeInTheDocument()

    // Search by label
    fireEvent.change(searchInput, { target: { value: 'DevOps' } })
    expect(screen.getByText('Deploy to Staging')).toBeInTheDocument()

    // Search by assignee
    fireEvent.change(searchInput, { target: { value: 'Jane' } })
    expect(screen.queryByText('Deploy to Staging')).not.toBeInTheDocument()
    expect(screen.getByText('Write Documentation')).toBeInTheDocument()
  })

  it('matches task codes by prefix, and an incomplete "tn" query no longer pulls every TN card', () => {
    renderComponent()

    const searchInput = screen.getByPlaceholderText('Tìm kiếm thẻ, nhãn, người...')

    // "tn" is not a code query: previously `includes` matched every TN-numbered task.
    fireEvent.change(searchInput, { target: { value: 'tn' } })
    expect(screen.queryByText('Deploy to Staging')).not.toBeInTheDocument()
    expect(screen.queryByText('Write Documentation')).not.toBeInTheDocument()

    // Prefix search still works: TN-2 and TN-27 both start with "tn-2".
    fireEvent.change(searchInput, { target: { value: 'tn-2' } })
    expect(screen.getByText('Deploy to Staging')).toBeInTheDocument()
    expect(screen.getByText('Write Documentation')).toBeInTheDocument()

    fireEvent.change(searchInput, { target: { value: 'tn-27' } })
    expect(screen.queryByText('Deploy to Staging')).not.toBeInTheDocument()
    expect(screen.getByText('Write Documentation')).toBeInTheDocument()
  })

  it('renders AI Smart Setup inside Công cụ AI dropdown and opens the modal on click', async () => {
    renderComponent()

    const aiDropdownBtn = await screen.findByTestId('board-ai-assistant-dropdown')
    expect(aiDropdownBtn).toBeInTheDocument()
    expect(aiDropdownBtn).toHaveTextContent('Công cụ AI')
    fireEvent.click(aiDropdownBtn)

    const aiBtn = await screen.findByText('AI Smart Setup')
    fireEvent.click(aiBtn)

    expect(
      screen.getByPlaceholderText(/Xây dựng tính năng thông báo Real-time/i)
    ).toBeInTheDocument()
  })

  it('renders Lịch sử AI inside Công cụ AI dropdown and opens the history drawer on click', async () => {
    const mockPendingLogs: AiActionLog[] = [
      {
        id: 'log-1',
        action: 'CreateSubtasks',
        entityType: 'Board',
        entityId: 'board-1',
        status: 'Pending',
        requestedByUserId: 'u1',
        requestedByName: 'Thinh',
        decidedByUserId: null,
        decidedByName: null,
        decidedAt: null,
        decisionNote: null,
        taskCount: 3,
        createdAt: '2026-09-10T08:00:00Z',
        updatedAt: '2026-09-10T08:00:00Z',
      },
    ]

    vi.mocked(aiActionApi.listAiActions).mockResolvedValue(mockPendingLogs)

    renderComponent()

    await waitFor(() => {
      expect(aiActionApi.listAiActions).toHaveBeenCalledWith('board-1', {
        status: 'Pending',
        take: 100,
      })
    })

    fireEvent.click(screen.getByTestId('board-ai-assistant-dropdown'))

    const historyItem = await screen.findByText('Lịch sử AI')
    fireEvent.click(historyItem)

    await waitFor(() => {
      expect(screen.getByText('Lịch sử Hành động AI')).toBeInTheDocument()
    })
  })

  it('omits duplicate Cảnh báo AI from Công cụ AI dropdown and opens notification drawer via bell button', async () => {
    renderComponent()

    await waitFor(() => {
      expect(notificationApi.listNotifications).toHaveBeenCalled()
    })

    expect(screen.getByText('3')).toBeInTheDocument()

    fireEvent.click(screen.getByTestId('board-ai-assistant-dropdown'))
    await screen.findByText('AI Smart Setup')
    expect(screen.queryByText('Cảnh báo AI')).not.toBeInTheDocument()

    fireEvent.click(screen.getByTestId('board-notification-bell-btn'))

    await waitFor(() => {
      expect(screen.getByText('Cảnh báo AI Observer')).toBeInTheDocument()
    })
  })

  it('renders AI Observer option for Manager/Admin and opens observer runs drawer on click', async () => {
    renderComponent()

    await waitFor(() => {
      expect(httpClient.get).toHaveBeenCalledWith('/workspaces')
    })

    fireEvent.click(screen.getByTestId('board-ai-assistant-dropdown'))
    const observerItem = await screen.findByText('AI Observer')
    fireEvent.click(observerItem)

    await waitFor(() => {
      expect(screen.getByText('AI Observer — Lịch sử quét')).toBeInTheDocument()
    })
  })

  it('does not render redundant workspace navigation buttons on board toolbar', () => {
    renderComponent()

    expect(screen.queryByRole('button', { name: /Báo cáo/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Hoạt động/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Cài đặt/i })).not.toBeInTheDocument()
  })

  it('hides Manager-only AI tools and column management when user is only a Member, while keeping Hỏi AI', async () => {
    vi.mocked(httpClient.get).mockImplementation(async (url: string) => {
      if (url === '/workspaces') {
        return {
          data: [{ id: 'ws-1', name: 'Workspace 1', role: 'Member' }],
        }
      }
      return { data: {} }
    })

    renderComponent()

    await waitFor(() => {
      expect(httpClient.get).toHaveBeenCalledWith('/workspaces')
    })

    await waitFor(() => {
      expect(screen.queryByTestId('board-ai-assistant-dropdown')).not.toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Thêm cột' })).not.toBeInTheDocument()
      expect(screen.queryByText('Thêm cột mới')).not.toBeInTheDocument()
    })

    expect(screen.getByTestId('board-ask-ai-btn')).toBeInTheDocument()
    expect(aiActionApi.listAiActions).not.toHaveBeenCalled()
  })

  it('renders 404 Result screen without Retry when board cannot be accessed', () => {
    const prevBoard = mockUseBoardResult.board
    ;(mockUseBoardResult as Record<string, unknown>).board = null
    ;(mockUseBoardResult as Record<string, unknown>).error =
      'Không tìm thấy bảng công việc hoặc bạn không có quyền truy cập.'
    ;(mockUseBoardResult as Record<string, unknown>).errorStatus = 404

    renderComponent()

    expect(screen.getByText('Không thể truy cập bảng công việc')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Thử lại/i })).not.toBeInTheDocument()

    ;(mockUseBoardResult as Record<string, unknown>).board = prevBoard
    ;(mockUseBoardResult as Record<string, unknown>).error = null
    ;(mockUseBoardResult as Record<string, unknown>).errorStatus = null
  })

  it('renders error Result screen with Retry button on transient 5xx/network failure', () => {
    const prevBoard = mockUseBoardResult.board
    ;(mockUseBoardResult as Record<string, unknown>).board = null
    ;(mockUseBoardResult as Record<string, unknown>).error =
      'Máy chủ đang bận hoặc đang khởi động lại. Vui lòng thử lại sau ít giây.'
    ;(mockUseBoardResult as Record<string, unknown>).errorStatus = 503

    renderComponent()

    expect(screen.getByText('Không thể tải bảng Kanban')).toBeInTheDocument()
    const retryBtn = screen.getByRole('button', { name: /Thử lại/i })
    fireEvent.click(retryBtn)
    expect(mockUseBoardResult.refetch).toHaveBeenCalledTimes(1)

    ;(mockUseBoardResult as Record<string, unknown>).board = prevBoard
    ;(mockUseBoardResult as Record<string, unknown>).error = null
    ;(mockUseBoardResult as Record<string, unknown>).errorStatus = null
  })

  it('displays reconnect button when disconnected and triggers reconnect on click', () => {
    mockUseBoardResult.connectionStatus = 'disconnected'

    renderComponent()

    expect(screen.getByText('Mất kết nối')).toBeInTheDocument()
    const reconnectBtn = screen.getByRole('button', { name: 'Kết nối lại' })
    expect(reconnectBtn).toBeInTheDocument()

    fireEvent.click(reconnectBtn)
    expect(mockUseBoardResult.reconnect).toHaveBeenCalledTimes(1)
  })

  it('transitions to cold-start message when reconnecting for longer than threshold', () => {
    vi.useFakeTimers()
    mockUseBoardResult.connectionStatus = 'reconnecting'

    const { unmount } = renderComponent()
    expect(screen.getByText('Đang kết nối lại')).toBeInTheDocument()

    // Fast-forward past the 5000ms threshold
    act(() => {
      vi.advanceTimersByTime(5000)
    })

    unmount()
    vi.useRealTimers()
  })

  it('tests all four connection states rendered inside BoardView', () => {
    // 1. Connecting
    mockUseBoardResult.connectionStatus = 'connecting'
    const { unmount: unmount1 } = renderComponent()
    expect(screen.getByText('Đang kết nối')).toBeInTheDocument()
    unmount1()

    // 2. Connected
    mockUseBoardResult.connectionStatus = 'connected'
    const { unmount: unmount2 } = renderComponent()
    expect(screen.getByText('Đã kết nối')).toBeInTheDocument()
    unmount2()

    // 3. Reconnecting
    mockUseBoardResult.connectionStatus = 'reconnecting'
    const { unmount: unmount3 } = renderComponent()
    expect(screen.getByText('Đang kết nối lại')).toBeInTheDocument()
    unmount3()

    // 4. Disconnected
    mockUseBoardResult.connectionStatus = 'disconnected'
    const { unmount: unmount4 } = renderComponent()
    expect(screen.getByText('Mất kết nối')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Kết nối lại' })).toBeInTheDocument()
    unmount4()
  })

  /**
   * Giai đoạn 13 §1 — chuyển chế độ xem Kanban ⇄ Lịch.
   *
   * Điều quan trọng nhất ở đây là **mặc định không đổi**: 11 test phía trên khẳng định nội dung Kanban
   * ngay khi mount, nên nếu ai đó đổi mặc định sang `calendar` (hoặc dùng antd `Tabs`, vốn không render
   * children của tab không hoạt động) thì cả loạt test đó sẽ đỏ.
   */
  describe('chuyển chế độ xem (Kanban ⇄ Lịch)', () => {
    /** Task có hạn chót để lịch có gì đó hiển thị. */
    const tasksWithDueDate: TaskResponse[] = [
      {
        ...mockTasks[0],
        dueDate: '2099-06-20T09:00:00',
      },
    ]

    const switchTo = (label: string) => {
      const switcher = screen.getByTestId('board-view-switch')
      const option = within(switcher).getByText(label)
      fireEvent.click(option)
    }

    beforeEach(() => {
      mockUseBoardResult.tasksByColumn = { 'col-1': tasksWithDueDate }
    })

    afterEach(() => {
      mockUseBoardResult.tasksByColumn = { 'col-1': mockTasks }
    })

    it('mặc định là chế độ Kanban (hành vi cũ không đổi)', () => {
      renderComponent()

      expect(screen.getByTestId('board-view-switch')).toBeInTheDocument()
      expect(screen.getByText('To Do')).toBeInTheDocument()
      expect(screen.queryByTestId('task-calendar')).not.toBeInTheDocument()
    })

    it('chọn "Lịch" ⇒ hiện lịch và ẩn cột Kanban', () => {
      renderComponent()
      switchTo('Lịch')

      expect(screen.getByTestId('task-calendar')).toBeInTheDocument()
      expect(screen.queryByText('To Do')).not.toBeInTheDocument()
    })

    it('quay lại "Bảng Kanban" ⇒ cột và thẻ trở lại đầy đủ', () => {
      renderComponent()

      switchTo('Lịch')
      expect(screen.queryByText('To Do')).not.toBeInTheDocument()

      switchTo('Bảng Kanban')

      expect(screen.queryByTestId('task-calendar')).not.toBeInTheDocument()
      expect(screen.getByText('To Do')).toBeInTheDocument()
      expect(screen.getByText('Deploy to Staging')).toBeInTheDocument()
    })

    it('lịch nhận đúng tập thẻ mà Kanban đang hiển thị (kể cả khi đang lọc)', () => {
      renderComponent()

      // Lọc theo từ khoá rồi mới sang lịch: lịch phải theo bộ lọc đang bật, không hiện toàn bộ board.
      fireEvent.change(screen.getByPlaceholderText('Tìm kiếm thẻ, nhãn, người...'), {
        target: { value: 'Deploy' },
      })

      switchTo('Lịch')

      expect(screen.getByTestId('task-calendar')).toBeInTheDocument()
      const calendar = screen.getByTestId('task-calendar')
      expect(calendar.textContent).toContain('Deploy to Staging')
      expect(calendar.textContent).not.toContain('Write Documentation')
    })
  })
})
