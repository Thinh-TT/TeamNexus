import React, { useState } from 'react'
import { SortableContext, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import {
  CheckCircleOutlined,
  CheckOutlined,
  CloseOutlined,
  DeleteOutlined,
  EditOutlined,
  GithubOutlined,
  MoreOutlined,
  PlusOutlined,
  QuestionCircleOutlined,
  RobotOutlined,
} from '@ant-design/icons'
import {
  Avatar,
  Button,
  Card,
  Dropdown,
  Flex,
  Input,
  type MenuProps,
  Popconfirm,
  Select,
  Space,
  Tag,
  Tooltip,
  Typography,
} from 'antd'
import type {
  ColumnResponse,
  CreateTaskRequest,
  TaskResponse,
  WorkspaceMemberResponse,
} from '../types/board.types'
import { TaskCard } from './TaskCard'

interface KanbanColumnProps {
  column: ColumnResponse
  tasks: TaskResponse[]
  workspaceMembers?: WorkspaceMemberResponse[]
  onTaskClick: (task: TaskResponse) => void
  onEditColumn: (column: ColumnResponse) => void
  onDeleteColumn: (columnId: string) => void
  onCreateTask: (data: CreateTaskRequest) => Promise<unknown>
  /**
   * Phase 14.6 §A1: forwarded to every card so its "…" menu can offer "Gửi vào AI Chat". Optional — a
   * column rendered without the AI chat wired up simply shows no menu.
   */
  onSendToAiChat?: (task: TaskResponse) => void
  canManageColumns?: boolean
}

export const KanbanColumn: React.FC<KanbanColumnProps> = ({
  column,
  tasks,
  workspaceMembers,
  onTaskClick,
  onEditColumn,
  onDeleteColumn,
  onCreateTask,
  onSendToAiChat,
  canManageColumns = true,
}) => {
  const [isAddingTask, setIsAddingTask] = useState(false)
  const [newTaskTitle, setNewTaskTitle] = useState('')
  const [newTaskAssigneeId, setNewTaskAssigneeId] = useState<string | null>(null)
  const [isSubmittingTask, setIsSubmittingTask] = useState(false)

  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
    isOver,
  } = useSortable({
    id: column.id,
    data: {
      type: 'Column',
      column,
    },
    disabled: !canManageColumns,
  })

  const handleQuickAddTask = async () => {
    const trimmed = newTaskTitle.trim()
    if (!trimmed) {
      setIsAddingTask(false)
      return
    }

    setIsSubmittingTask(true)
    try {
      await onCreateTask({
        columnId: column.id,
        title: trimmed,
        assigneeId: newTaskAssigneeId || undefined,
      })
      setNewTaskTitle('')
      setNewTaskAssigneeId(null)
      setIsAddingTask(false)
    } finally {
      setIsSubmittingTask(false)
    }
  }

  const menuItems: MenuProps['items'] = [
    {
      key: 'edit',
      icon: <EditOutlined />,
      label: 'Chỉnh sửa cột',
      onClick: () => onEditColumn(column),
    },
    {
      type: 'divider',
    },
    {
      key: 'delete',
      icon: <DeleteOutlined />,
      danger: true,
      disabled: Boolean(column.isClarification),
      label: column.isClarification ? (
        <Tooltip title="Cột 'Chờ làm rõ' do AI Agent quản lý, không thể xoá.">
          <span>Xoá cột</span>
        </Tooltip>
      ) : (
        <Popconfirm
          title="Xoá cột này?"
          description={
            tasks.length > 0
              ? `Cột đang có ${tasks.length} thẻ. Hãy di chuyển toàn bộ thẻ sang cột khác trước khi xoá cột. Lưu ý: cột từng chứa thẻ (kể cả thẻ đã xoá mềm) không thể xoá để bảo toàn dữ liệu tham chiếu.`
              : 'Hành động này không thể hoàn tác. Lưu ý: nếu cột từng chứa thẻ đã xoá mềm, hệ thống sẽ giữ lại cột để bảo toàn dữ liệu tham chiếu.'
          }
          okText="Xoá"
          cancelText="Huỷ"
          okButtonProps={{ danger: true }}
          onConfirm={() => onDeleteColumn(column.id)}
        >
          <span>Xoá cột</span>
        </Popconfirm>
      ),
    },
  ]

  const taskIds = tasks.map((t) => t.id)

  return (
    <div
      ref={setNodeRef}
      style={{
        width: 300,
        minWidth: 300,
        maxWidth: 300,
        display: 'flex',
        flexDirection: 'column',
        borderRadius: 10,
        backgroundColor: isOver ? '#f2f9ff' : '#f6f5f4',
        border: isOver ? '1.5px dashed #0075de' : '1px solid transparent',
        transform: CSS.Transform.toString(transform),
        transition: transition || 'background-color 0.16s ease, border-color 0.16s ease',
        opacity: isDragging ? 0.5 : 1,
        maxHeight: 'calc(100vh - 155px)',
      }}
    >
      {/* Column Header */}
      <Flex
        justify="space-between"
        align="center"
        style={{
          padding: '12px 12px 6px 12px',
        }}
      >
        <Flex
          align="center"
          gap={6}
          data-testid={`column-drag-handle-${column.id}`}
          {...(canManageColumns ? { ...attributes, ...listeners } : {})}
          style={{
            overflow: 'hidden',
            minWidth: 0,
            flex: 1,
            cursor: canManageColumns ? 'grab' : 'default',
            userSelect: canManageColumns ? 'none' : undefined,
          }}
        >
          {column.isDone ? (
            <Tooltip title="Cột hoàn thành (Done)">
              <CheckCircleOutlined style={{ color: '#1aae39', fontSize: 14, flexShrink: 0 }} />
            </Tooltip>
          ) : column.isClarification ? (
            <Tooltip title="Cột chờ làm rõ (Clarification)">
              <QuestionCircleOutlined
                style={{ color: '#dd5b00', fontSize: 14, flexShrink: 0 }}
                data-testid="clarification-col-icon"
              />
            </Tooltip>
          ) : column.isInReview ? (
            <Tooltip title="Cột Đang duyệt PR (In Review)">
              <GithubOutlined
                style={{ color: '#615d59', fontSize: 14, flexShrink: 0 }}
                data-testid="in-review-col-icon"
              />
            </Tooltip>
          ) : (
            <span
              style={{
                width: 7,
                height: 7,
                borderRadius: '50%',
                backgroundColor: '#9b9a97',
                display: 'inline-block',
                flexShrink: 0,
              }}
            />
          )}
          <Typography.Text
            strong
            style={{
              fontSize: 13.5,
              color: '#191919',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
              letterSpacing: '-0.01em',
            }}
          >
            {column.name}
          </Typography.Text>
          {column.isInReview && (
            <Tag
              data-testid="in-review-col-tag"
              style={{
                margin: 0,
                fontSize: 10.5,
                lineHeight: '17px',
                borderRadius: 4,
                padding: '0 6px',
                backgroundColor: 'rgba(0, 0, 0, 0.05)',
                borderColor: 'transparent',
                color: '#615d59',
                fontWeight: 500,
                whiteSpace: 'nowrap',
                flexShrink: 0,
              }}
            >
              Đang duyệt PR
            </Tag>
          )}
          <span
            style={{
              color: '#9b9a97',
              fontWeight: 500,
              fontSize: 12,
              fontFamily: 'var(--tn-font-mono, monospace)',
              flexShrink: 0,
            }}
          >
            {tasks.length}
          </span>
        </Flex>

        <Space size={2}>
          <Tooltip title="Thêm thẻ nhanh">
            <Button
              type="text"
              size="small"
              icon={<PlusOutlined style={{ fontSize: 13, color: '#615d59' }} />}
              onClick={() => setIsAddingTask(true)}
            />
          </Tooltip>
          {canManageColumns && (
            <Dropdown menu={{ items: menuItems }} trigger={['click']} placement="bottomRight">
              <Button
                type="text"
                size="small"
                icon={<MoreOutlined style={{ fontSize: 14, color: '#615d59' }} />}
                aria-label="Quản lý cột"
              />
            </Dropdown>
          )}
        </Space>
      </Flex>

      {/* Task List (Scrollable) */}
      <div
        style={{
          flex: 1,
          overflowY: 'auto',
          overflowX: 'hidden',
          padding: '8px 10px',
          display: 'flex',
          flexDirection: 'column',
          gap: 8,
          minHeight: 80,
        }}
      >
        <SortableContext items={taskIds} strategy={verticalListSortingStrategy}>
          {tasks.map((task) => (
            <TaskCard
              key={task.id}
              task={task}
              isDoneColumn={column.isDone}
              onClick={() => onTaskClick(task)}
              onSendToAiChat={onSendToAiChat}
            />
          ))}
        </SortableContext>

        {tasks.length === 0 && !isAddingTask && (
          <Flex
            align="center"
            justify="center"
            style={{
              padding: '20px 8px',
            }}
          >
            <Typography.Text style={{ fontSize: 12, color: '#9b9a97' }}>
              Kéo thẻ vào đây hoặc tạo mới
            </Typography.Text>
          </Flex>
        )}

        {/* Inline Quick Add Task Box */}
        {isAddingTask && (
          <Card
            size="small"
            style={{
              borderRadius: 8,
              boxShadow: '0 2px 8px rgba(0,0,0,0.06)',
              border: '1px solid #cbd5e1',
            }}
            styles={{ body: { padding: '8px' } }}
          >
            <Input.TextArea
              autoFocus
              placeholder="Nhập tiêu đề cho thẻ..."
              value={newTaskTitle}
              onChange={(e) => setNewTaskTitle(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault()
                  handleQuickAddTask()
                } else if (e.key === 'Escape') {
                  setIsAddingTask(false)
                }
              }}
              rows={2}
              style={{ resize: 'none', marginBottom: 8, fontSize: 13 }}
            />
            {workspaceMembers && workspaceMembers.length > 0 && (
              <Select
                allowClear
                placeholder="Chọn người thực hiện (tuỳ chọn)"
                value={newTaskAssigneeId}
                onChange={(val) => setNewTaskAssigneeId(val ?? null)}
                style={{ width: '100%', marginBottom: 8 }}
                size="small"
                data-testid="quick-add-assignee-select"
                options={workspaceMembers.map((m) => ({
                  value: m.userId,
                  label: (
                    <Flex align="center" gap={6}>
                      <Avatar
                        size={18}
                        icon={m.memberType === 'ai_agent' ? <RobotOutlined /> : undefined}
                        style={{
                          backgroundColor: m.memberType === 'ai_agent' ? '#0075de' : '#191919',
                          fontSize: 10,
                        }}
                      >
                        {m.memberType !== 'ai_agent' && (m.displayName?.[0]?.toUpperCase() || 'U')}
                      </Avatar>
                      <span>{m.displayName}</span>
                      {m.memberType === 'ai_agent' && (
                        <Tag color="purple" style={{ margin: 0, fontSize: 10, lineHeight: '16px' }}>
                          AI Agent
                        </Tag>
                      )}
                    </Flex>
                  ),
                }))}
              />
            )}
            <Flex justify="flex-end" gap={6}>
              <Button
                size="small"
                icon={<CloseOutlined />}
                onClick={() => {
                  setNewTaskTitle('')
                  setNewTaskAssigneeId(null)
                  setIsAddingTask(false)
                }}
              >
                Huỷ
              </Button>
              <Button
                type="primary"
                size="small"
                icon={<CheckOutlined />}
                loading={isSubmittingTask}
                onClick={handleQuickAddTask}
                style={{ backgroundColor: '#0075de', borderColor: '#0075de' }}
              >
                Thêm thẻ
              </Button>
            </Flex>
          </Card>
        )}
      </div>

      {/* Column Footer */}
      {!isAddingTask && (
        <div style={{ padding: '4px 10px 10px 10px' }}>
          <Button
            type="text"
            block
            icon={<PlusOutlined />}
            onClick={() => setIsAddingTask(true)}
            style={{
              color: '#615d59',
              textAlign: 'left',
              fontSize: 13,
              borderRadius: 6,
              height: 32,
            }}
          >
            Thêm thẻ mới
          </Button>
        </div>
      )}
    </div>
  )
}
