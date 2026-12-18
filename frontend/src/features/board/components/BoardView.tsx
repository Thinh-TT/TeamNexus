import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  type CollisionDetection,
  DndContext,
  type DragEndEvent,
  type DragOverEvent,
  DragOverlay,
  type DragStartEvent,
  KeyboardSensor,
  PointerSensor,
  closestCorners,
  pointerWithin,
  useSensor,
  useSensors,
} from '@dnd-kit/core'
import {
  SortableContext,
  arrayMove,
  horizontalListSortingStrategy,
  sortableKeyboardCoordinates,
} from '@dnd-kit/sortable'
import {
  ArrowLeftOutlined,
  BellOutlined,
  DownOutlined,
  HistoryOutlined,
  LoadingOutlined,
  PlusOutlined,
  RadarChartOutlined,
  ReloadOutlined,
  RobotOutlined,
  SearchOutlined,
  SyncOutlined,
} from '@ant-design/icons'
import {
  Badge,
  Button,
  Dropdown,
  Flex,
  Input,
  Result,
  Segmented,
  Select,
  Space,
  Spin,
  Tag,
  Tooltip,
  Typography,
  message,
} from 'antd'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useWorkspaceRole } from '../../../shared/hooks/useWorkspaceRole'
import { useBoard } from '../hooks/useBoard'
import type {
  ColumnResponse,
  CreateColumnRequest,
  HubConnectionStatus,
  TaskPriority,
  TaskResponse,
  UpdateColumnRequest,
} from '../types/board.types'
import { SmartSetupModal } from '../../ai/components/SmartSetupModal'
import { AGENT_CHAT_DROPZONE_ID } from '../../ai/components/AgentChatPanel'
import { AiPopupShell } from '../../ai/components/unified/AiPopupShell'
import {
  AGENT_CHAT_DOCK_DROPZONE_ID,
  FloatingAiDockBar,
} from '../../ai/components/unified/FloatingAiDockBar'
import { UnifiedAgentChatPanel } from '../../ai/components/unified/UnifiedAgentChatPanel'
import {
  COMPACT_PANEL_WIDTH,
  WIDE_PANEL_WIDTH,
  useAiAssistantStore,
} from '../../ai/store/useAiAssistantStore'
import { AiActionHistoryDrawer } from '../../ai/components/AiActionHistoryDrawer'
import { NotificationDrawer } from '../../ai/components/NotificationDrawer'
import { ObserverRunsDrawer } from '../../ai/components/ObserverRunsDrawer'
import { aiActionApi } from '../../ai/services/aiActionApi'
import { notificationApi } from '../../ai/services/notificationApi'
import { BoardModal } from './BoardModal'
import { ColumnModal } from './ColumnModal'
import { KanbanColumn } from './KanbanColumn'
import { TaskCalendar } from './TaskCalendar'
import { TaskCard } from './TaskCard'
import { TaskDetailModal } from './TaskDetailModal'
import { useWorkspaceMembers } from '../hooks/useWorkspaceMembers'
import { COLD_START_MESSAGE, COLD_START_THRESHOLD_MS } from '../utils/reconnectPolicy'

interface BoardViewProps {
  workspaceId: string
  boardId: string
}

/**
 * Hai chế độ xem của một board (Giai đoạn 13 §1).
 *
 * `kanban` là **mặc định** và phải giữ nguyên như vậy: `BoardView.test.tsx` có 11 test khẳng định nội
 * dung Kanban ngay khi mount, nên đổi mặc định (hoặc dùng `Tabs` — vốn không render children của tab
 * không hoạt động) sẽ làm đỏ cả loạt test đang xanh mà không đem lại lợi ích gì.
 */
type BoardViewMode = 'kanban' | 'calendar'


const renderConnectionStatus = (
  status: HubConnectionStatus,
  reconnect?: () => void,
  isColdStarting = false
) => {
  switch (status) {
    case 'connected':
      return (
        <Tooltip title="Real-time: Kết nối máy chủ ổn định. Mọi thay đổi được đồng bộ tức thì.">
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 5,
              fontSize: 11.5,
              color: '#615d59',
            }}
          >
            <span className="tn-live-dot" />
            <span>Đã kết nối</span>
          </span>
        </Tooltip>
      )
    case 'reconnecting':
      return (
        <Tooltip
          title={
            isColdStarting
              ? COLD_START_MESSAGE
              : 'Đang cố gắng kết nối lại máy chủ Real-time...'
          }
        >
          <Tag color="warning" style={{ display: 'flex', alignItems: 'center', gap: 4, margin: 0, borderRadius: 9999 }}>
            <SyncOutlined spin />
            <span style={{ fontSize: 11.5 }}>Đang kết nối lại</span>
          </Tag>
        </Tooltip>
      )
    case 'connecting':
      return (
        <Tooltip title="Đang khởi tạo kết nối SignalR...">
          <Tag color="processing" style={{ display: 'flex', alignItems: 'center', gap: 4, margin: 0, borderRadius: 9999 }}>
            <LoadingOutlined spin />
            <span style={{ fontSize: 11.5 }}>Đang kết nối</span>
          </Tag>
        </Tooltip>
      )
    case 'disconnected':
    default:
      return (
        <Flex align="center" gap={6}>
          <Tooltip title="Mất kết nối máy chủ Real-time. Dữ liệu sẽ cập nhật lại khi kết nối phục hồi.">
            <Tag color="default" style={{ display: 'flex', alignItems: 'center', gap: 4, margin: 0, borderRadius: 9999 }}>
              <Badge status="default" />
              <span style={{ fontSize: 11.5 }}>Mất kết nối</span>
            </Tag>
          </Tooltip>
          {reconnect && (
            <Button
              size="small"
              onClick={reconnect}
              style={{ fontSize: 11.5, height: 22, padding: '0 8px', borderRadius: 6 }}
            >
              Kết nối lại
            </Button>
          )}
        </Flex>
      )
  }
}

export const BoardView: React.FC<BoardViewProps> = ({ workspaceId, boardId }) => {
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const {
    board,
    columns,
    tasksByColumn,
    workspaceLabels,
    activeTask,
    connectionStatus,
    reconnect,
    isLoading,
    error,
    errorStatus,
    refetch,
    setActiveTask,
    createColumn,
    updateColumn,
    reorderColumns,
    deleteColumn,
    createTask,
    updateTask,
    moveTask,
    deleteTask,
    createLabel,
    attachLabel,
    detachLabel,
    applyTaskTriage,
  } = useBoard(workspaceId, boardId)

  const linkedTaskId = searchParams.get('taskId')
  const linkedTask = linkedTaskId && board?.id === boardId
    ? Object.values(tasksByColumn).flat().find((task) => task.id === linkedTaskId)
    : undefined
  const detailTask = linkedTask ?? activeTask

  const closeTaskDetail = () => {
    setActiveTask(null)
    if (linkedTaskId) {
      const next = new URLSearchParams(searchParams)
      next.delete('taskId')
      setSearchParams(next, { replace: true })
    }
  }

  const [isColdStarting, setIsColdStarting] = useState(false)

  /**
   * Chế độ xem (Giai đoạn 13 §1). Mặc định `kanban` ⇒ hành vi và test hiện tại không đổi.
   * Cố ý dùng `useState` + render có điều kiện thay vì antd `Tabs`: đổi view **không** được unmount
   * `useBoard`, nếu không kết nối SignalR realtime sẽ bị ngắt mỗi lần người dùng xem lịch.
   */
  const [viewMode, setViewMode] = useState<BoardViewMode>('kanban')

  useEffect(() => {
    if (connectionStatus !== 'reconnecting') {
      return
    }
    const timer = setTimeout(() => {
      setIsColdStarting(true)
    }, COLD_START_THRESHOLD_MS)
    return () => {
      clearTimeout(timer)
      setIsColdStarting(false)
    }
  }, [connectionStatus])

  const { members: workspaceMembers } = useWorkspaceMembers(workspaceId)

  // Drag & drop state
  const [activeDragTask, setActiveDragTask] = useState<TaskResponse | null>(null)
  const [activeDragColumn, setActiveDragColumn] = useState<ColumnResponse | null>(null)

  // Search & Filter state
  const [searchQuery, setSearchQuery] = useState('')
  const [priorityFilter, setPriorityFilter] = useState<TaskPriority | 'ALL'>('ALL')

  // Modals and Drawer state
  const [columnModalOpen, setColumnModalOpen] = useState(false)
  const [editingColumn, setEditingColumn] = useState<ColumnResponse | null>(null)
  const [boardModalOpen, setBoardModalOpen] = useState(false)
  const [smartSetupModalOpen, setSmartSetupModalOpen] = useState(false)
  const [aiHistoryOpen, setAiHistoryOpen] = useState(false)
  const [notificationOpen, setNotificationOpen] = useState(false)
  const [observerRunsOpen, setObserverRunsOpen] = useState(false)

  /**
   * Unified AI Agent Chat (Phase 17): switches cleanly between Floating Bottom Dock (when closed),
   * Windows-style Popup, and docked right Side Panel inside <DndContext> so drag-and-drop works seamlessly.
   */
  const rovoOpen = useAiAssistantStore((s) => s.isOpen)
  const surfaceMode = useAiAssistantStore((s) => s.surfaceMode)
  const rovoPanelMode = useAiAssistantStore((s) => s.panelMode)
  const rovoCustomWidth = useAiAssistantStore((s) => s.customWidth)
  const setRovoCustomWidth = useAiAssistantStore((s) => s.setCustomWidth)
  const openRovoSide = useAiAssistantStore((s) => s.openSide)
  const closeRovo = useAiAssistantStore((s) => s.close)
  const attachBoardTask = useAiAssistantStore((s) => s.attachBoardTask)

  const rovoOpenRef = useRef(false)

  const AGENT_CHAT_MIN_WIDTH = 320
  const AGENT_CHAT_MAX_WIDTH = 680

  useEffect(() => {
    rovoOpenRef.current = rovoOpen
  }, [rovoOpen])

  /**
   * Phase 14.6 §A1 & Phase 17: a card's "…" menu sends it straight into the Unified AI Agent Chat
   * and opens the side panel if closed (preserving Popup if already open in popup mode).
   */
  const sendTaskToAgentChat = useCallback(
    (task: TaskResponse) => {
      if (!boardId) return
      const refusal = attachBoardTask(boardId, { taskId: task.id, title: task.title })
      if (refusal) {
        message.warning(refusal)
      }
      if (!rovoOpenRef.current) {
        openRovoSide()
      }
    },
    [attachBoardTask, boardId, openRovoSide]
  )

  /** Resizes the docked right panel from the divider the user drags. */
  const handleAgentChatResizeStart = useCallback(
    (event: React.PointerEvent<HTMLDivElement>) => {
      event.preventDefault()

      const startX = event.clientX
      const startWidth =
        rovoCustomWidth ?? (rovoPanelMode === 'wide' ? WIDE_PANEL_WIDTH : COMPACT_PANEL_WIDTH)
      let rafId: number | null = null
      let latestClientX = startX

      const flushWidth = () => {
        rafId = null
        const next = startWidth - (latestClientX - startX)
        const clamped = Math.round(
          Math.max(AGENT_CHAT_MIN_WIDTH, Math.min(next, AGENT_CHAT_MAX_WIDTH))
        )
        setRovoCustomWidth(clamped)
      }

      const onMove = (moveEvent: PointerEvent) => {
        latestClientX = moveEvent.clientX
        if (rafId === null) {
          rafId = window.requestAnimationFrame(flushWidth)
        }
      }

      const onUp = () => {
        if (rafId !== null) {
          window.cancelAnimationFrame(rafId)
          flushWidth()
        }
        window.removeEventListener('pointermove', onMove)
        window.removeEventListener('pointerup', onUp)
      }

      window.addEventListener('pointermove', onMove)
      window.addEventListener('pointerup', onUp)
    },
    [rovoCustomWidth, rovoPanelMode, setRovoCustomWidth]
  )

  const [pendingAiActionCount, setPendingAiActionCount] = useState<number>(0)
  const [unreadNotificationCount, setUnreadNotificationCount] = useState<number>(0)
  const { isManagerOrAdmin } = useWorkspaceRole(workspaceId)

  // Fetch pending AI actions count (Manager/Admin only — avoids 403 noise for plain Members).
  const refreshPendingCount = useCallback(() => {
    if (!boardId || !isManagerOrAdmin) {
      return
    }
    aiActionApi
      .listAiActions(boardId, { status: 'Pending', take: 100 })
      .then((logs) => setPendingAiActionCount(logs.length))
      .catch((err: unknown) => {
        console.warn('[BoardView] Không tải được số hành động AI đang chờ duyệt', err)
      })
  }, [boardId, isManagerOrAdmin])

  // Fetch unread notification count
  const refreshNotificationCount = useCallback(() => {
    notificationApi
      .listNotifications({ take: 1 })
      .then((res) => setUnreadNotificationCount(res.unreadCount))
      .catch((err: unknown) => {
        // Phase 14.5 (A2.3): same reasoning as the pending count — advisory data must not break the board,
        // but a silently wrong badge should leave a trace.
        console.warn('[BoardView] Không tải được số thông báo chưa đọc', err)
      })
  }, [])

  useEffect(() => {
    // Phase 14.5 (A2.3): ONE fetch for the pending count, through the same helper the modals call after a
    // decision. The duplicate inline call that used to live here is gone, and the helper logs its failures.
    refreshPendingCount()
    refreshNotificationCount()
  }, [refreshPendingCount, refreshNotificationCount])

  // Configure Dnd sensors (Pointer with 5px threshold to allow card clicks)
  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: {
        distance: 5,
      },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  )

  /**
   * Custom collision detection (Phase 14.5 / Phase 17): prioritize the open AI Chat dropzone
   * or the bottom Floating AI Dock dropzone when pointer is inside either target.
   */
  const boardCollisionDetection: CollisionDetection = useCallback(
    (args) => {
      if (args.active.data.current?.type === 'Column') {
        const columnContainers = args.droppableContainers.filter(
          (c) => c.data.current?.type === 'Column'
        )
        return closestCorners({
          ...args,
          droppableContainers: columnContainers,
        })
      }

      const pointerCollisions = pointerWithin(args)
      const chatCollision = pointerCollisions.find(
        (c) => c.id === AGENT_CHAT_DROPZONE_ID || c.id === AGENT_CHAT_DOCK_DROPZONE_ID
      )
      if (chatCollision) {
        return [chatCollision]
      }

      return closestCorners(args)
    },
    []
  )

  // Filter tasks per column based on search & priority
  const filteredTasksByColumn = useMemo(() => {
    const result: Record<string, TaskResponse[]> = {}
    const query = searchQuery.trim().toLowerCase()
    // Only treat the query as a task-code search when it actually looks like one (`tn-` + digits).
    // A plain `includes` made short queries such as "n" match every TN-numbered card, drowning the
    // title/description/assignee matches; `===` (the original proposal) would lose prefix search.
    const codeQuery = /^tn-\d+$/.test(query)

    for (const [colId, tasks] of Object.entries(tasksByColumn)) {
      result[colId] = tasks.filter((t) => {
        // Priority filter
        if (priorityFilter !== 'ALL' && t.priority !== priorityFilter) {
          return false
        }
        // Search query filter (matches title, description, assignee name, label text, or TN-number)
        if (!query) return true
        const titleMatch = t.title.toLowerCase().includes(query)
        const descMatch = t.description?.toLowerCase().includes(query) ?? false
        const assigneeMatch =
          t.assigneeName?.toLowerCase().includes(query) ?? false
        const labelMatch = t.labels?.some((l) =>
          l.name.toLowerCase().includes(query)
        ) ?? false
        const taskCodeMatch =
          codeQuery &&
          typeof t.taskNumber === 'number' &&
          t.taskNumber > 0 &&
          `tn-${t.taskNumber}`.startsWith(query)

        return titleMatch || descMatch || assigneeMatch || labelMatch || taskCodeMatch
      })
    }
    return result
  }, [tasksByColumn, searchQuery, priorityFilter])

  const totalTaskCount = useMemo(() => {
    return Object.values(tasksByColumn).reduce((acc, tasks) => acc + tasks.length, 0)
  }, [tasksByColumn])

  const filteredTaskCount = useMemo(() => {
    return Object.values(filteredTasksByColumn).reduce((acc, tasks) => acc + tasks.length, 0)
  }, [filteredTasksByColumn])

  /**
   * Cùng tập thẻ mà Kanban đang hiển thị, nhưng ở dạng mảng phẳng — đầu vào của lịch (Giai đoạn 13 §1).
   *
   * Cố ý lấy từ `filteredTasksByColumn` (chứ không phải `tasksByColumn`) để lịch **tôn trọng** ô tìm
   * kiếm và bộ lọc ưu tiên đang bật. Hai màn hình cùng một board phải nói cùng một chuyện.
   */
  const allFilteredTasks = useMemo(
    () => Object.values(filteredTasksByColumn).flat(),
    [filteredTasksByColumn]
  )

  /**
   * Every card of the board, unfiltered — the input to the AI chat's card picker (Phase 14.6 §A1).
   *
   * Deliberately NOT `allFilteredTasks`: the board's search box answers "what do I want to look at right
   * now?", while the picker answers "which card am I talking about?". Sharing the filter would make a card
   * unfindable precisely when someone was searching for it.
   */
  const allBoardTasks = useMemo(() => Object.values(tasksByColumn).flat(), [tasksByColumn])

  const handleChatTaskKeyClick = useCallback(
    (taskKey: string) => {
      const num = Number(taskKey.replace(/^TN-/i, ''))
      const matched = allBoardTasks.find((t) => t.taskNumber === num)
      if (matched) {
        setActiveTask(matched)
      }
    },
    [allBoardTasks, setActiveTask]
  )

  // ---- Drag & Drop Event Handlers ----
  const handleDragStart = (event: DragStartEvent) => {
    const { active } = event
    const activeData = active.data.current
    if (activeData?.type === 'Column') {
      setActiveDragColumn(activeData.column as ColumnResponse)
      return
    }
    if (activeData?.type === 'Task') {
      setActiveDragTask(activeData.task as TaskResponse)
    }
  }

  const handleDragOver = (_event: DragOverEvent) => {
    // Cross-column preview handled optimistically or on drop
  }

  const handleDragEnd = async (event: DragEndEvent) => {
    const { active, over } = event
    setActiveDragTask(null)
    setActiveDragColumn(null)

    if (!over) return

    const activeId = String(active.id)
    const overId = String(over.id)

    if (active.data.current?.type === 'Column') {
      if (!isManagerOrAdmin) return
      const targetColId = columns.some((c) => c.id === overId)
        ? overId
        : (over.data.current?.task?.columnId as string | undefined)
      if (!targetColId || targetColId === activeId) return

      const oldIndex = columns.findIndex((c) => c.id === activeId)
      const newIndex = columns.findIndex((c) => c.id === targetColId)
      if (oldIndex === -1 || newIndex === -1 || oldIndex === newIndex) return

      const reordered = arrayMove(columns, oldIndex, newIndex)
      const items = reordered.map((c, idx) => ({ id: c.id, position: idx }))
      await reorderColumns?.(items)
      return
    }

    // AI Agent Chat (Phase 14.5 §B): a card dragged onto the chat panel is ATTACHED, not moved.
    //
    // Checked FIRST, before any column resolution: without this early return the drop would fall through
    // to the "over a column/task" branches, fail to find a target column, and silently do nothing — the
    // card would appear to vanish. The task's own column is never touched, so a drag that ends here is a
    // pure no-op on the board.
    if (overId === AGENT_CHAT_DOCK_DROPZONE_ID || overId === AGENT_CHAT_DROPZONE_ID) {
      const dragged = Object.values(tasksByColumn)
        .flat()
        .find((t) => t.id === activeId)

      if (dragged && boardId) {
        const refusal = attachBoardTask(boardId, { taskId: dragged.id, title: dragged.title })
        if (refusal) {
          message.warning(refusal)
        }
      }

      return
    }

    if (activeId === overId) return

    // Find source column and task
    let sourceColId: string | null = null
    let activeTaskObj: TaskResponse | null = null

    for (const [colId, tasks] of Object.entries(tasksByColumn)) {
      const found = tasks.find((t) => t.id === activeId)
      if (found) {
        sourceColId = colId
        activeTaskObj = found
        break
      }
    }

    if (!sourceColId || !activeTaskObj) return

    // Find target column and target position
    let targetColId: string | null = null
    let targetPosition = 0

    const isOverColumn = columns.some((c) => c.id === overId)
    if (isOverColumn) {
      targetColId = overId
      targetPosition = tasksByColumn[overId]?.length || 0
    } else {
      // Over a task in a column
      for (const [colId, tasks] of Object.entries(tasksByColumn)) {
        const targetIndex = tasks.findIndex((t) => t.id === overId)
        if (targetIndex !== -1) {
          targetColId = colId
          targetPosition = targetIndex
          break
        }
      }
    }

    if (!targetColId) return

    // Call move task with optimistic update
    await moveTask(activeId, sourceColId, targetColId, targetPosition)
  }

  if (isLoading && !board) {
    return (
      <Flex align="center" justify="center" style={{ height: '80vh' }}>
        <Spin size="large" description="Đang tải bảng Kanban..." />
      </Flex>
    )
  }

  if (!isLoading && !board && error) {
    const isNotFound = errorStatus === 404
    return (
      <Flex align="center" justify="center" style={{ minHeight: '80vh', padding: 24 }}>
        <Result
          status={isNotFound ? '404' : 'error'}
          title={isNotFound ? 'Không thể truy cập bảng công việc' : 'Không thể tải bảng Kanban'}
          subTitle={error}
          extra={
            <Space>
              <Button onClick={() => navigate(`/workspaces/${workspaceId}/boards`)}>
                Danh sách bảng
              </Button>
              {!isNotFound && (
                <Button type="primary" icon={<ReloadOutlined />} onClick={refetch}>
                  Thử lại
                </Button>
              )}
            </Space>
          }
        />
      </Flex>
    )
  }

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        height: '100vh',
        backgroundColor: '#ffffff',
        overflow: 'hidden',
      }}
    >
      {/* Top Bar - Tier 1: Board Info & Main Action Buttons (Notion Calm Bar) */}
      <div
        style={{
          background: '#ffffff',
          borderBottom: '1px solid rgba(0, 0, 0, 0.08)',
          padding: '12px 24px',
        }}
      >
        <Flex justify="space-between" align="center" wrap="wrap" gap={12}>
          {/* Left: Navigation & Board Info */}
          <Flex align="center" gap={10}>
            <Button
              type="text"
              size="small"
              icon={<ArrowLeftOutlined style={{ color: '#615d59' }} />}
              onClick={() => navigate(`/workspaces/${workspaceId}/boards`)}
              style={{ borderRadius: 6 }}
            />
            <div>
              <Flex align="center" gap={10} wrap="wrap">
                <Typography.Title
                  level={4}
                  style={{ margin: 0, color: '#191919', fontWeight: 700, fontSize: 16, letterSpacing: '-0.02em' }}
                >
                  {board?.name ?? 'Kanban Board'}
                </Typography.Title>
                {renderConnectionStatus(connectionStatus, reconnect, isColdStarting)}
              </Flex>
              {board?.description && (
                <Typography.Text style={{ fontSize: 12, color: '#9b9a97' }}>
                  {board.description}
                </Typography.Text>
              )}
            </div>
          </Flex>

          {/* Right: Primary Actions & Tools */}
          <Flex align="center" gap={14} wrap="wrap">
            {/* Direct Notification Bell shortcut on Kanban toolbar (Phase 15.7 B8) */}
            <Tooltip title="Trung tâm thông báo">
              <span style={{ display: 'inline-flex', marginRight: 4 }}>
                <Badge count={unreadNotificationCount} size="small" overflowCount={99} offset={[-2, 4]}>
                  <Button
                    type="text"
                    icon={<BellOutlined style={{ fontSize: 15, color: '#615d59' }} />}
                    aria-label="Mở trung tâm thông báo"
                    data-testid="board-notification-bell-btn"
                    onClick={() => setNotificationOpen(true)}
                    style={{ borderRadius: 6 }}
                  />
                </Badge>
              </span>
            </Tooltip>

            {/* Consolidated AI Assistant Dropdown (Manager/Admin only) */}
            {isManagerOrAdmin && (
              <span style={{ display: 'inline-flex', marginRight: 2 }}>
                <Badge count={pendingAiActionCount} size="small" overflowCount={99} offset={[-2, 2]}>
                <Dropdown
                  trigger={['click']}
                  placement="bottomRight"
                  menu={{
                    items: [
                      {
                        key: 'ai-smart-setup',
                        icon: <RobotOutlined style={{ color: '#7c3aed' }} />,
                        label: 'AI Smart Setup',
                        onClick: () => setSmartSetupModalOpen(true),
                      },
                      {
                        key: 'ai-observer',
                        icon: <RadarChartOutlined style={{ color: '#7c3aed' }} />,
                        label: 'AI Observer',
                        onClick: () => setObserverRunsOpen(true),
                      },
                      {
                        key: 'ai-history',
                        icon: (
                          <HistoryOutlined
                            style={{ color: pendingAiActionCount > 0 ? '#dd5b00' : '#615d59' }}
                          />
                        ),
                        label: (
                          <Flex align="center" justify="space-between" gap={12}>
                            <span>Lịch sử AI</span>
                            {pendingAiActionCount > 0 && (
                              <Badge
                                count={pendingAiActionCount}
                                size="small"
                                style={{ backgroundColor: '#dd5b00' }}
                              />
                            )}
                          </Flex>
                        ),
                        onClick: () => setAiHistoryOpen(true),
                      },
                    ],
                  }}
                >
                  <Button
                    icon={<RobotOutlined style={{ color: '#7c3aed' }} />}
                    data-testid="board-ai-assistant-dropdown"
                    style={{
                      borderRadius: 6,
                      borderColor: '#ddd6fe',
                      color: '#5b21b6',
                      fontWeight: 500,
                      backgroundColor: '#faf5ff',
                      fontSize: 13,
                    }}
                  >
                    Công cụ AI <DownOutlined style={{ fontSize: 10, color: '#7c3aed' }} />
                  </Button>
                </Dropdown>
                </Badge>
              </span>
            )}

            <Tooltip title="Mở Trợ lý AI TeamNexus (Alt+A)">
              <Button
                icon={<RobotOutlined style={{ color: rovoOpen ? '#ffffff' : '#7c3aed' }} />}
                onClick={() => (rovoOpen ? closeRovo() : openRovoSide())}
                data-testid="board-ask-ai-btn"
                style={
                  rovoOpen
                    ? {
                        background: 'linear-gradient(135deg, #6d28d9 0%, #4f46e5 100%)',
                        borderColor: '#6d28d9',
                        color: '#ffffff',
                        fontWeight: 600,
                        borderRadius: 6,
                        fontSize: 13,
                      }
                    : {
                        backgroundColor: '#f5f3ff',
                        borderColor: '#ddd6fe',
                        color: '#6d28d9',
                        fontWeight: 600,
                        borderRadius: 6,
                        fontSize: 13,
                      }
                }
              >
                Hỏi AI
              </Button>
            </Tooltip>

            {/* View switch (Giai đoạn 13 §1): "Bảng Kanban" (mặc định) ⇄ "Lịch theo hạn chót". */}
            <Segmented
              value={viewMode}
              onChange={(value) => setViewMode(value as BoardViewMode)}
              data-testid="board-view-switch"
              options={[
                { label: 'Bảng Kanban', value: 'kanban' },
                { label: 'Lịch', value: 'calendar' },
              ]}
              style={{ borderRadius: 6 }}
            />

            {/* Compact Add Column Icon Button (Manager/Admin only) */}
            {isManagerOrAdmin && (
              <Tooltip title="Thêm cột mới">
                <Button
                  icon={<PlusOutlined />}
                  aria-label="Thêm cột"
                  onClick={() => {
                    setEditingColumn(null)
                    setColumnModalOpen(true)
                  }}
                  style={{
                    borderRadius: 6,
                    borderColor: 'rgba(0, 0, 0, 0.12)',
                    color: '#191919',
                  }}
                />
              </Tooltip>
            )}
          </Flex>
        </Flex>
      </div>

      {/* Top Bar - Tier 2: Compact Search, Filters & Summary */}
      <div
        style={{
          background: '#faf9f7',
          borderBottom: '1px solid rgba(0, 0, 0, 0.08)',
          padding: '7px 24px',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: 12,
          flexWrap: 'wrap',
        }}
      >
        {/* Left: Search & Workspace Search Link */}
        <Flex align="center" gap={10} style={{ flex: '1 1 320px', maxWidth: 540 }}>
          <Input
            prefix={<SearchOutlined style={{ color: '#9b9a97' }} />}
            placeholder="Tìm kiếm thẻ, nhãn, người..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            allowClear
            style={{ width: 260, borderRadius: 6, backgroundColor: '#ffffff' }}
          />

          <Button
            type="link"
            size="small"
            onClick={() => {
              const qParam = searchQuery.trim() ? `&q=${encodeURIComponent(searchQuery.trim())}` : ''
              navigate(`/workspaces/${workspaceId}/search?boardId=${boardId}${qParam}`)
            }}
            data-testid="board-search-workspace-btn"
            style={{ padding: '0 4px', fontSize: 12.5, fontWeight: 500, color: '#0075de' }}
          >
            Tìm trong workspace →
          </Button>
        </Flex>

        {/* Right: Filter & Quick Summary */}
        <Flex align="center" gap={10}>
          <span
            style={{
              color: '#9b9a97',
              fontSize: 12,
              fontFamily: 'var(--tn-font-mono, monospace)',
            }}
          >
            {searchQuery || priorityFilter !== 'ALL'
              ? `Hiển thị ${filteredTaskCount}/${totalTaskCount} thẻ (${columns.length} cột)`
              : `${columns.length} cột · ${totalTaskCount} thẻ`}
          </span>

          <Select
            value={priorityFilter}
            onChange={setPriorityFilter}
            style={{ width: 145 }}
            options={[
              { value: 'ALL', label: 'Tất cả mức độ' },
              { value: 'Urgent', label: 'Khẩn cấp' },
              { value: 'High', label: 'Cao' },
              { value: 'Medium', label: 'Trung bình' },
              { value: 'Low', label: 'Thấp' },
            ]}
          />

          <Tooltip title="Làm mới dữ liệu">
            <Button
              icon={<ReloadOutlined />}
              onClick={refetch}
              style={{ borderRadius: 6 }}
            />
          </Tooltip>
        </Flex>
      </div>

      {(() => {
        const renderBoardAiSurfaces = (dropzoneEnabled: boolean) => (
          <>
            {!rovoOpen && (
              <FloatingAiDockBar
                scopeType="Board"
                workspaceId={workspaceId}
                boardId={boardId}
                enableDropzone={dropzoneEnabled}
                isDraggingTask={dropzoneEnabled && Boolean(activeDragTask)}
              />
            )}

            {rovoOpen && surfaceMode === 'side' && (
              <>
                <div
                  role="separator"
                  aria-orientation="vertical"
                  aria-label="Kéo để đổi kích thước AI Agent Chat"
                  data-testid="agent-chat-resizer"
                  onPointerDown={handleAgentChatResizeStart}
                  style={{
                    width: 6,
                    flexShrink: 0,
                    cursor: 'col-resize',
                    backgroundColor: 'transparent',
                    userSelect: 'none',
                    touchAction: 'none',
                  }}
                />
                <UnifiedAgentChatPanel
                  variant="side"
                  scopeType="Board"
                  workspaceId={workspaceId}
                  boardId={boardId}
                  width={rovoCustomWidth ?? (rovoPanelMode === 'wide' ? WIDE_PANEL_WIDTH : COMPACT_PANEL_WIDTH)}
                  onClose={closeRovo}
                  enableDropzone={dropzoneEnabled}
                  boardTasks={allBoardTasks}
                  onTaskKeyClick={handleChatTaskKeyClick}
                />
              </>
            )}

            {rovoOpen && surfaceMode === 'popup' && (
              <AiPopupShell onClose={closeRovo}>
                <UnifiedAgentChatPanel
                  variant="popup"
                  scopeType="Board"
                  workspaceId={workspaceId}
                  boardId={boardId}
                  width={760}
                  onClose={closeRovo}
                  enableDropzone={dropzoneEnabled}
                  boardTasks={allBoardTasks}
                  onTaskKeyClick={handleChatTaskKeyClick}
                />
              </AiPopupShell>
            )}
          </>
        )

        return viewMode === 'calendar' ? (
          <div style={{ flex: 1, display: 'flex', minHeight: 0, overflow: 'hidden' }}>
            <div style={{ flex: 1, minWidth: 0, overflow: 'auto' }}>
              <TaskCalendar
                workspaceId={workspaceId}
                boardId={boardId}
                tasks={allFilteredTasks}
                columns={columns}
                onTaskClick={(task) => setActiveTask(task)}
              />
            </div>
            {renderBoardAiSurfaces(false)}
          </div>
        ) : (
          <div style={{ flex: 1, display: 'flex', minHeight: 0, overflow: 'hidden' }}>
            <DndContext
              sensors={sensors}
              collisionDetection={boardCollisionDetection}
              onDragStart={handleDragStart}
              onDragOver={handleDragOver}
              onDragEnd={handleDragEnd}
            >
              <div
                style={{
                  flex: 1,
                  minWidth: 0,
                  padding: '20px 24px',
                  overflowX: 'auto',
                  overflowY: 'hidden',
                  display: 'flex',
                  gap: 16,
                  alignItems: 'flex-start',
                }}
              >
                <SortableContext
                  items={columns.map((c) => c.id)}
                  strategy={horizontalListSortingStrategy}
                >
                  {columns.map((column) => (
                    <KanbanColumn
                      key={column.id}
                      column={column}
                      tasks={filteredTasksByColumn[column.id] || []}
                      workspaceMembers={workspaceMembers}
                      canManageColumns={isManagerOrAdmin}
                      onTaskClick={(task) => setActiveTask(task)}
                      onEditColumn={(col) => {
                        setEditingColumn(col)
                        setColumnModalOpen(true)
                      }}
                      onDeleteColumn={deleteColumn}
                      onCreateTask={createTask}
                      onSendToAiChat={sendTaskToAgentChat}
                    />
                  ))}
                </SortableContext>

                {/* "+ Thêm cột" Ghost Button at the end of columns (Manager/Admin only) */}
                {isManagerOrAdmin && (
                  <div
                    style={{
                      minWidth: 248,
                      width: 248,
                      borderRadius: 10,
                      border: '1px dashed rgba(0, 0, 0, 0.14)',
                      padding: '10px 12px',
                      textAlign: 'center',
                      backgroundColor: 'transparent',
                      cursor: 'pointer',
                      transition: 'border-color 0.16s ease, background-color 0.16s ease',
                    }}
                    onClick={() => {
                      setEditingColumn(null)
                      setColumnModalOpen(true)
                    }}
                  >
                    <Flex align="center" justify="center" gap={6} style={{ color: '#615d59', fontSize: 13.5, fontWeight: 500 }}>
                      <PlusOutlined style={{ fontSize: 12 }} />
                      <span>Thêm cột mới</span>
                    </Flex>
                  </div>
                )}
              </div>

              {renderBoardAiSurfaces(true)}

              {/* Drag Overlay for smooth card/column pickup ghost preview */}
              <DragOverlay>
                {activeDragColumn ? (
                  <div
                    style={{
                      width: 300,
                      borderRadius: 10,
                      backgroundColor: '#f6f5f4',
                      border: '1.5px solid #0075de',
                      padding: '12px 14px',
                      boxShadow: '0 8px 24px rgba(0, 0, 0, 0.12)',
                      opacity: 0.92,
                    }}
                  >
                    <Flex align="center" justify="space-between">
                      <Typography.Text strong style={{ fontSize: 13.5, color: '#191919' }}>
                        {activeDragColumn.name}
                      </Typography.Text>
                      <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                        {(filteredTasksByColumn[activeDragColumn.id] || []).length} thẻ
                      </Typography.Text>
                    </Flex>
                  </div>
                ) : activeDragTask ? (
                  <TaskCard
                    task={activeDragTask}
                    isDoneColumn={
                      columns.find((c) => c.id === activeDragTask.columnId)?.isDone
                    }
                    isDragOverlay
                  />
                ) : null}
              </DragOverlay>
            </DndContext>
          </div>
        )
      })()}

      {/* Modals & Drawers */}
      <TaskDetailModal
        open={!!detailTask}
        task={detailTask}
        columns={columns}
        workspaceLabels={workspaceLabels}
        workspaceId={workspaceId}
        workspaceMembers={workspaceMembers}
        isManagerOrAdmin={isManagerOrAdmin}
        onClose={closeTaskDetail}
        onUpdateTask={updateTask}
        onMoveTask={moveTask}
        onDeleteTask={deleteTask}
        onCreateLabel={createLabel}
        onAttachLabel={attachLabel}
        onDetachLabel={detachLabel}
        onApplyTriage={applyTaskTriage}
        onRefreshBoard={refetch}
      />

      <ColumnModal
        open={columnModalOpen}
        column={editingColumn}
        onClose={() => {
          setColumnModalOpen(false)
          setEditingColumn(null)
        }}
        onSubmit={async (data) => {
          if (editingColumn) {
            await updateColumn(editingColumn.id, data as UpdateColumnRequest)
          } else {
            await createColumn(data as CreateColumnRequest)
          }
        }}
      />

      <BoardModal
        open={boardModalOpen}
        board={board}
        onClose={() => setBoardModalOpen(false)}
        onSubmit={async () => {
          // Future board edit
        }}
      />

      {isManagerOrAdmin && (
        <>
          <SmartSetupModal
            open={smartSetupModalOpen}
            onClose={() => {
              setSmartSetupModalOpen(false)
              refreshPendingCount()
            }}
            workspaceId={workspaceId}
            boardId={boardId}
            workspaceLabels={workspaceLabels}
            columns={columns}
            onApplied={() => {
              refetch()
              refreshPendingCount()
            }}
          />

          <AiActionHistoryDrawer
            open={aiHistoryOpen}
            onClose={() => {
              setAiHistoryOpen(false)
              refreshPendingCount()
            }}
            boardId={boardId}
            onBoardChanged={() => {
              refetch()
              refreshPendingCount()
            }}
          />
        </>
      )}

      <NotificationDrawer
        open={notificationOpen}
        onClose={() => {
          setNotificationOpen(false)
          refreshNotificationCount()
        }}
        workspaceId={workspaceId}
      />

      {isManagerOrAdmin && (
        <ObserverRunsDrawer
          open={observerRunsOpen}
          onClose={() => setObserverRunsOpen(false)}
          workspaceId={workspaceId}
          onScanFinished={() => {
            refreshNotificationCount()
            refetch()
          }}
        />
      )}
    </div>
  )
}
