import React from 'react'
import { useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import {
  CalendarOutlined,
  CheckCircleFilled,
  GithubOutlined,
  MessageOutlined,
  MoreOutlined,
  QuestionCircleOutlined,
  RobotOutlined,
  UserOutlined,
} from '@ant-design/icons'
import { Avatar, Button, Card, Dropdown, Flex, type MenuProps, Space, Tag, Tooltip, Typography } from 'antd'
import dayjs from 'dayjs'
import type { TaskResponse } from '../types/board.types'
import { agentApi } from '../../ai/services/agentApi'
import { AGENT_FALLBACK_DISPLAY_NAME } from '../../ai/utils/agentRunHelpers'
import {
  formatExternalLinkChipText,
  formatTaskCode,
  getExternalLinkStateMeta,
} from '../utils/externalLinkHelpers'
import { isSafeHref } from '../utils/markdown'
import { isOverdue, isTaskCompleted, overdueDays } from '../utils/taskDueDate'
import { getPriorityConfig } from '../utils/taskPriority'

interface TaskCardProps {
  task: TaskResponse
  isDoneColumn?: boolean
  onClick?: () => void
  isDragOverlay?: boolean
  /**
   * Phase 14.6 §A1: adds a "…" menu whose "Gửi vào AI Chat" action opens the board's AI Agent Chat panel
   * with this card already attached. Optional on purpose — the drag overlay renders the same card and must
   * not grow an interactive menu, and every existing caller keeps working unchanged.
   */
  onSendToAiChat?: (task: TaskResponse) => void
}

const PRIORITY_INK_MAP: Record<string, string> = {
  error: '#c9372c',
  warning: '#dd5b00',
  processing: '#0075de',
  default: '#615d59',
}

export const TaskCard: React.FC<TaskCardProps> = ({
  task,
  isDoneColumn = false,
  onClick,
  isDragOverlay = false,
  onSendToAiChat,
}) => {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({
    id: task.id,
    data: {
      type: 'Task',
      task,
    },
    disabled: isDragOverlay,
  })

  const priorityConfig = getPriorityConfig(task.priority)
  const isCompleted = isTaskCompleted(task, isDoneColumn)
  const taskIsOverdue = isOverdue(task, new Date(), isDoneColumn)
  const daysOverdue = overdueDays(task, new Date(), isDoneColumn)
  const hasActiveAgent = Boolean(task.activeAgentRunId)

  const [isHovered, setIsHovered] = React.useState(false)

  const style: React.CSSProperties = {
    transform: CSS.Translate.toString(transform),
    transition: transition
      ? `${transition}, box-shadow 0.16s ease, border-color 0.16s ease`
      : 'box-shadow 0.16s ease, border-color 0.16s ease, transform 0.16s ease',
    opacity: isDragging ? 0.35 : 1,
    cursor: 'grab',
    userSelect: 'none',
    boxShadow: isDragOverlay
      ? 'var(--tn-shadow-deep)'
      : isHovered && !isDragging
        ? 'var(--tn-shadow-card)'
        : '0 1px 2px rgba(0, 0, 0, 0.03)',
    border: isDragOverlay
      ? '1.5px solid #0075de'
      : isHovered && !isDragging
        ? '1px solid rgba(0, 0, 0, 0.16)'
        : '1px solid rgba(0, 0, 0, 0.08)',
    borderLeft: taskIsOverdue
      ? '3px solid #ef4444'
      : hasActiveAgent
        ? '2.5px solid #0075de'
        : isDragOverlay
          ? '1.5px solid #0075de'
          : isHovered && !isDragging
            ? '1px solid rgba(0, 0, 0, 0.16)'
            : '1px solid rgba(0, 0, 0, 0.08)',
    borderRadius: 8,
    background: '#ffffff',
    transformOrigin: '50% 50%',
    rotate: isDragOverlay ? '1.5deg' : '0deg',
  }

  const [clarificationQuestion, setClarificationQuestion] = React.useState<string | null>(null)
  const [agentRunDisplayName, setAgentRunDisplayName] = React.useState<string | null>(null)

  React.useEffect(() => {
    let ignore = false
    if (task.activeAgentRunId) {
      agentApi
        .listRuns(task.id, 1)
        .then((runs) => {
          if (!ignore) {
            const latest = runs.length > 0 ? runs[0] : null
            setClarificationQuestion(latest?.clarificationQuestion || null)
            setAgentRunDisplayName(latest?.agentDisplayName || null)
          }
        })
        .catch(() => {})
    } else {
      Promise.resolve().then(() => {
        if (!ignore) {
          setClarificationQuestion(null)
          setAgentRunDisplayName(null)
        }
      })
    }
    return () => {
      ignore = true
    }
  }, [task.id, task.activeAgentRunId])

  const aiAgentLabel = task.assigneeName || agentRunDisplayName || AGENT_FALLBACK_DISPLAY_NAME
  const taskCode = formatTaskCode(task.taskNumber)
  const externalLinks = task.externalLinks ?? []
  const visibleExternalLinks = externalLinks.slice(0, 3)
  const extraExternalLinks = externalLinks.slice(3)

  const visibleLabels = task.labels?.slice(0, 2) || []
  const extraLabels = task.labels && task.labels.length > 2 ? task.labels.slice(2) : []

  const showActionsMenu = Boolean(onSendToAiChat) && !isDragOverlay

  const cardMenuItems: MenuProps['items'] = [
    {
      key: 'send-to-ai-chat',
      icon: <RobotOutlined style={{ color: '#0075de' }} />,
      label: 'Gửi vào AI Chat',
      onClick: (info) => {
        info.domEvent.stopPropagation()
        onSendToAiChat?.(task)
      },
    },
  ]

  return (
    <div
      ref={setNodeRef}
      style={style}
      {...attributes}
      {...listeners}
      onClick={onClick}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
    >
      <Card
        size="small"
        variant="borderless"
        style={{ background: 'transparent', boxShadow: 'none' }}
        styles={{ body: { padding: '12px 13px' } }}
      >
        <Flex vertical gap={8}>
          {/* Top meta: TaskCode + Priority + Labels + Overdue badge + Active Agent badge */}
          {(taskCode ||
            priorityConfig ||
            (task.labels && task.labels.length > 0) ||
            taskIsOverdue ||
            task.activeAgentRunId) && (
            <Flex wrap="wrap" gap={4} align="center">
              {taskCode && (
                <span
                  data-testid="task-card-number"
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    fontFamily: "var(--tn-font-mono, 'JetBrains Mono', monospace)",
                    fontSize: 11,
                    fontWeight: 500,
                    lineHeight: '18px',
                    color: '#9b9a97',
                    whiteSpace: 'nowrap',
                    flexShrink: 0,
                  }}
                >
                  {taskCode}
                </span>
              )}
              {taskIsOverdue && (
                <Tag
                  color="error"
                  style={{
                    margin: 0,
                    fontSize: 10.5,
                    lineHeight: '17px',
                    borderRadius: 4,
                    fontWeight: 600,
                  }}
                  data-testid="task-card-overdue-badge"
                >
                  {`Quá hạn ${daysOverdue} ngày`}
                </Tag>
              )}
              {priorityConfig && (
                <span
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 4,
                    fontSize: 11,
                    fontWeight: 500,
                    color: PRIORITY_INK_MAP[priorityConfig.color] ?? '#615d59',
                    backgroundColor: priorityConfig.bg,
                    border: `1px solid ${priorityConfig.border}`,
                    borderRadius: 4,
                    padding: '0 5px',
                    lineHeight: '17px',
                  }}
                >
                  <span
                    style={{
                      width: 5,
                      height: 5,
                      borderRadius: '50%',
                      backgroundColor: PRIORITY_INK_MAP[priorityConfig.color] ?? '#615d59',
                      display: 'inline-block',
                    }}
                  />
                  {priorityConfig.label}
                </span>
              )}
              {visibleLabels.map((label) => (
                <Tag
                  key={label.id}
                  style={{
                    margin: 0,
                    fontSize: 10.5,
                    lineHeight: '18px',
                    borderRadius: 5,
                    backgroundColor: `${label.color}14`,
                    borderColor: `${label.color}38`,
                    color: label.color,
                    fontWeight: 600,
                  }}
                >
                  {label.name}
                </Tag>
              ))}
              {extraLabels.length > 0 && (
                <Tooltip
                  title={
                    <Flex vertical gap={2} style={{ padding: '2px 0' }}>
                      {extraLabels.map((l) => (
                        <span key={l.id} style={{ fontSize: 11.5 }}>
                          {l.name}
                        </span>
                      ))}
                    </Flex>
                  }
                >
                  <Tag
                    style={{
                      margin: 0,
                      fontSize: 10,
                      lineHeight: '18px',
                      borderRadius: 5,
                      backgroundColor: '#f1f5f9',
                      borderColor: '#cbd5e1',
                      color: '#475569',
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    +{extraLabels.length}
                  </Tag>
                </Tooltip>
              )}
              {task.activeAgentRunId && (
                <Tag
                  color="purple"
                  icon={<RobotOutlined />}
                  style={{
                    margin: 0,
                    fontSize: 10.5,
                    lineHeight: '18px',
                    borderRadius: 5,
                    fontWeight: 600,
                  }}
                  data-testid="agent-active-badge"
                >
                  AI Agent
                </Tag>
              )}
            </Flex>
          )}

          {/* Title */}
          <Flex align="flex-start" gap={6}>
            {isCompleted && (
              <CheckCircleFilled style={{ color: '#1aae39', fontSize: 13.5, marginTop: 3, flexShrink: 0 }} />
            )}
            <Typography.Text
              strong
              style={{
                fontSize: 13.5,
                lineHeight: 1.45,
                color: isCompleted ? '#94a3b8' : '#191919',
                opacity: isCompleted ? 0.85 : 1,
                textDecoration: 'none',
                flex: 1,
                fontWeight: isCompleted ? 500 : 600,
              }}
            >
              {task.title}
            </Typography.Text>

            {showActionsMenu && (
              <Dropdown menu={{ items: cardMenuItems }} trigger={['click']} placement="bottomRight">
                <Button
                  type="text"
                  size="small"
                  icon={<MoreOutlined style={{ fontSize: 14 }} />}
                  aria-label="Hành động khác cho thẻ"
                  data-testid={`task-card-menu-${task.id}`}
                  onClick={(e) => e.stopPropagation()}
                  onPointerDown={(e) => e.stopPropagation()}
                  style={{
                    flexShrink: 0,
                    marginTop: -4,
                    color: '#64748b',
                    opacity: isHovered ? 1 : 0.55,
                  }}
                />
              </Dropdown>
            )}
          </Flex>

          {/* Clarification question prompt if agent is awaiting clarification */}
          {clarificationQuestion && (
            <Flex
              align="flex-start"
              gap={6}
              data-testid="task-card-clarification"
              style={{
                backgroundColor: '#fffbeb',
                border: '1px solid #fde68a',
                borderRadius: 6,
                padding: '6px 8px',
                marginTop: 2,
              }}
            >
              <QuestionCircleOutlined
                style={{ color: '#d97706', fontSize: 12, marginTop: 2, flexShrink: 0 }}
              />
              <div
                style={{
                  flex: 1,
                  minWidth: 0,
                  margin: 0,
                  fontSize: 11.5,
                  color: '#92400e',
                  lineHeight: 1.4,
                  display: '-webkit-box',
                  WebkitLineClamp: 3,
                  WebkitBoxOrient: 'vertical',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  wordBreak: 'break-word',
                }}
              >
                {clarificationQuestion}
              </div>
            </Flex>
          )}

          {/* GitHub PR / Issue chips */}
          {externalLinks.length > 0 && (
            <Flex wrap="wrap" gap={4} align="center" data-testid="task-card-external-links">
              {visibleExternalLinks.map((link) => {
                const stateMeta = getExternalLinkStateMeta(link.state)
                const chipLabel = formatExternalLinkChipText(link)
                const safeUrl = isSafeHref(link.externalUrl) ? link.externalUrl : null
                const chipEl = (
                  <span
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 4,
                      fontSize: 10.5,
                      fontWeight: 600,
                      lineHeight: '18px',
                      padding: '0 6px',
                      borderRadius: 5,
                      backgroundColor: stateMeta.bg,
                      border: `1px solid ${stateMeta.border}`,
                      color: stateMeta.color,
                      whiteSpace: 'nowrap',
                      flexShrink: 0,
                      fontFamily: "var(--tn-font-mono, 'JetBrains Mono', monospace)",
                    }}
                  >
                    <GithubOutlined style={{ fontSize: 11 }} />
                    <span>{chipLabel}</span>
                  </span>
                )

                return (
                  <Tooltip key={link.id} title={`${link.externalId}: ${link.title}`}>
                    {safeUrl ? (
                      <a
                        href={safeUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={(e) => e.stopPropagation()}
                        onPointerDown={(e) => e.stopPropagation()}
                        style={{ textDecoration: 'none', display: 'inline-flex' }}
                      >
                        {chipEl}
                      </a>
                    ) : (
                      chipEl
                    )}
                  </Tooltip>
                )
              })}
              {extraExternalLinks.length > 0 && (
                <Tooltip
                  title={
                    <Flex vertical gap={2}>
                      {extraExternalLinks.map((l) => (
                        <span key={l.id} style={{ fontSize: 11.5 }}>
                          {formatExternalLinkChipText(l)} — {l.title}
                        </span>
                      ))}
                    </Flex>
                  }
                >
                  <Tag
                    style={{
                      margin: 0,
                      fontSize: 10,
                      lineHeight: '18px',
                      borderRadius: 5,
                      backgroundColor: '#f1f5f9',
                      borderColor: '#cbd5e1',
                      color: '#475569',
                      fontWeight: 600,
                      whiteSpace: 'nowrap',
                      flexShrink: 0,
                    }}
                  >
                    +{extraExternalLinks.length}
                  </Tag>
                </Tooltip>
              )}
            </Flex>
          )}

          {/* Bottom info: Due date, comments, assignee */}
          <Flex
            justify="space-between"
            align="center"
            style={{
              marginTop: 2,
            }}
          >
            <Space size={10}>
              {task.dueDate && (
                <Tooltip
                  title={`Hạn chót: ${dayjs(task.dueDate).format('DD/MM/YYYY')}${
                    taskIsOverdue ? ' (Quá hạn)' : ''
                  }`}
                >
                  <Space
                    size={4}
                    style={{
                      fontSize: 11.5,
                      color: taskIsOverdue ? '#c9372c' : isCompleted ? '#9b9a97' : '#615d59',
                      fontWeight: taskIsOverdue ? 600 : 500,
                      fontFamily: 'var(--tn-font-mono, monospace)',
                    }}
                  >
                    <CalendarOutlined />
                    <span>{dayjs(task.dueDate).format('DD/MM')}</span>
                  </Space>
                </Tooltip>
              )}

              {task.commentCount > 0 && (
                <Tooltip title={`${task.commentCount} bình luận`}>
                  <Space size={3} style={{ fontSize: 11.5, color: '#615d59', fontWeight: 500 }}>
                    <MessageOutlined />
                    <span>{task.commentCount}</span>
                  </Space>
                </Tooltip>
              )}
            </Space>

            {task.assigneeIsAiAgent ? (
              <Tooltip title={`Người phụ trách: ${aiAgentLabel}`}>
                <Avatar
                  size={20}
                  icon={<RobotOutlined />}
                  style={{
                    backgroundColor: '#0075de',
                    color: '#ffffff',
                    fontSize: 10.5,
                  }}
                  aria-label={`Người phụ trách: ${aiAgentLabel}`}
                  data-testid="agent-assignee-avatar"
                />
              </Tooltip>
            ) : task.assigneeName ? (
              <Tooltip title={`Người phụ trách: ${task.assigneeName}`}>
                <Avatar
                  size={20}
                  style={{
                    backgroundColor: '#191919',
                    fontSize: 10,
                    fontWeight: 600,
                  }}
                >
                  {task.assigneeName[0].toUpperCase()}
                </Avatar>
              </Tooltip>
            ) : (
              <Tooltip title="Chưa phân công">
                <Avatar
                  size={20}
                  icon={<UserOutlined />}
                  style={{ backgroundColor: '#f6f5f4', color: '#9b9a97', fontSize: 10 }}
                />
              </Tooltip>
            )}
          </Flex>
        </Flex>
      </Card>
    </div>
  )
}
