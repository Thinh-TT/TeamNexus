import React, { useState } from 'react'
import {
  CheckOutlined,
  ClockCircleOutlined,
  CloseOutlined,
  ReloadOutlined,
  RobotOutlined,
  RollbackOutlined,
  ThunderboltOutlined,
} from '@ant-design/icons'
import { Button, Card, Flex, Input, Space, Tag, Typography } from 'antd'
import { getTaskPriorityMeta } from '../../../board/utils/taskPriority'
import type { AgentInlineActionCard, AgentRunInlineCard } from '../../types/unifiedAgentChat.types'

const { Text } = Typography

const ACTION_TITLES: Record<string, string> = {
  CreateSubtasks: 'Tạo thẻ công việc con',
  UpdateTaskFields: 'Cập nhật thông tin thẻ',
  MoveTaskToColumn: 'Di chuyển thẻ sang cột khác',
  PostComment: 'Đăng bình luận lên thẻ',
  CreateKnowledgeDocument: 'Nạp tài liệu vào Kho tri thức',
}

const STATUS_META: Record<string, { label: string; color: string }> = {
  Pending: { label: 'Chờ duyệt', color: 'gold' },
  Approved: { label: 'Đã áp dụng', color: 'green' },
  Rejected: { label: 'Đã từ chối', color: 'red' },
  Undone: { label: 'Đã hoàn tác', color: 'default' },
}

interface InlineActionCardProps {
  card: AgentInlineActionCard
  busy?: boolean
  onApprove: (actionLogId: string) => Promise<void>
  onReject: (actionLogId: string, note?: string | null) => Promise<void>
  onUndo: (actionLogId: string) => Promise<void>
  onTaskKeyClick?: (taskKey: string) => void
}

export const InlineActionCard: React.FC<InlineActionCardProps> = ({
  card,
  busy = false,
  onApprove,
  onReject,
  onUndo,
  onTaskKeyClick,
}) => {
  const [rejectOpen, setRejectOpen] = useState(false)
  const [rejectNote, setRejectNote] = useState('')

  const statusMeta = STATUS_META[card.status] ?? { label: card.status, color: 'default' }
  const isPending = card.status === 'Pending'
  const isApproved = card.status === 'Approved'

  const previewTasks = Array.isArray(card.preview?.tasks)
    ? (card.preview.tasks as Array<{ title?: string; priority?: string }>)
    : null

  return (
    <Card
      size="small"
      data-testid={`inline-action-card-${card.actionLogId}`}
      style={{
        marginTop: 8,
        borderRadius: 10,
        borderColor: isPending ? '#fde68a' : isApproved ? '#a7f3d0' : '#e2e8f0',
        backgroundColor: isPending ? '#fffdf5' : isApproved ? '#f0fdf4' : '#f8fafc',
      }}
      styles={{ body: { padding: '10px 12px' } }}
    >
      <Flex vertical gap={8}>
        <Flex justify="space-between" align="center" gap={8} wrap="wrap">
          <Space size={6} align="center">
            <ThunderboltOutlined style={{ color: isPending ? '#d97706' : '#059669' }} />
            <Text strong style={{ fontSize: 12.5, color: '#191919' }}>
              {ACTION_TITLES[card.action] ?? card.action}
            </Text>
            {card.taskKey && (
              <Tag
                color="blue"
                style={{
                  margin: 0,
                  fontFamily: 'var(--tn-font-mono)',
                  fontSize: 11,
                  cursor: onTaskKeyClick ? 'pointer' : 'default',
                }}
                onClick={() => onTaskKeyClick?.(card.taskKey!)}
              >
                {card.taskKey}
              </Tag>
            )}
          </Space>

          <Tag color={statusMeta.color} style={{ margin: 0, borderRadius: 10, fontWeight: 600 }}>
            {statusMeta.label}
          </Tag>
        </Flex>

        <Text style={{ fontSize: 12, color: '#334155', lineHeight: 1.45 }}>{card.summary}</Text>

        {previewTasks && previewTasks.length > 0 && (
          <div
            style={{
              padding: '6px 8px',
              borderRadius: 6,
              backgroundColor: 'rgba(255,255,255,0.85)',
              border: '1px solid rgba(0,0,0,0.06)',
            }}
          >
            {previewTasks.slice(0, 5).map((t, idx) => {
              const priorityMeta = getTaskPriorityMeta(t.priority)
              return (
                <Flex key={idx} justify="space-between" align="center" gap={8} style={{ fontSize: 11.5, padding: '2px 0' }}>
                  <Text ellipsis style={{ color: '#1e293b', flex: 1 }}>
                    • {t.title}
                  </Text>
                  {t.priority && (
                    <Tag
                      color={priorityMeta?.color ?? 'default'}
                      style={{ margin: 0, fontSize: 10, lineHeight: '16px' }}
                    >
                      {priorityMeta?.label ?? t.priority}
                    </Tag>
                  )}
                </Flex>
              )
            })}
            {previewTasks.length > 5 && (
              <Text type="secondary" style={{ fontSize: 11 }}>
                +{previewTasks.length - 5} thẻ khác...
              </Text>
            )}
          </div>
        )}

        {typeof card.preview?.excerpt === 'string' && card.preview.excerpt && (
          <Text
            type="secondary"
            style={{
              fontSize: 11.5,
              padding: '6px 8px',
              borderRadius: 6,
              backgroundColor: 'rgba(255,255,255,0.8)',
              border: '1px solid rgba(0,0,0,0.05)',
              display: 'block',
              whiteSpace: 'pre-wrap',
            }}
          >
            {card.preview.excerpt}
          </Text>
        )}

        {isPending && !card.canApprove && (
          <Flex align="center" gap={6}>
            <ClockCircleOutlined style={{ color: '#d97706', fontSize: 12 }} />
            <Text type="secondary" style={{ fontSize: 11.5 }}>
              Đề xuất đang chờ Quản lý phê duyệt trong Lớp Giải trình.
            </Text>
          </Flex>
        )}

        {isPending && card.canApprove && !rejectOpen && (
          <Flex justify="flex-end" gap={8}>
            <Button
              size="small"
              icon={<CloseOutlined />}
              disabled={busy}
              onClick={() => setRejectOpen(true)}
              data-testid={`inline-reject-btn-${card.actionLogId}`}
            >
              Từ chối
            </Button>
            <Button
              type="primary"
              size="small"
              icon={<CheckOutlined />}
              loading={busy}
              onClick={() => void onApprove(card.actionLogId)}
              data-testid={`inline-approve-btn-${card.actionLogId}`}
              style={{ backgroundColor: '#059669', borderColor: '#059669' }}
            >
              Phê duyệt
            </Button>
          </Flex>
        )}

        {isPending && card.canApprove && rejectOpen && (
          <Flex vertical gap={6}>
            <Input
              size="small"
              placeholder="Lý do từ chối (tuỳ chọn)..."
              value={rejectNote}
              onChange={(e) => setRejectNote(e.target.value)}
            />
            <Flex justify="flex-end" gap={6}>
              <Button size="small" onClick={() => setRejectOpen(false)} disabled={busy}>
                Hủy
              </Button>
              <Button
                size="small"
                danger
                type="primary"
                loading={busy}
                onClick={() => {
                  void onReject(card.actionLogId, rejectNote.trim() || null)
                  setRejectOpen(false)
                  setRejectNote('')
                }}
              >
                Xác nhận từ chối
              </Button>
            </Flex>
          </Flex>
        )}

        {isApproved && card.canApprove && (
          <Flex justify="space-between" align="center" gap={8}>
            <Text type="secondary" style={{ fontSize: 11 }}>
              {card.decidedByName ? `Đã duyệt bởi ${card.decidedByName}` : 'Đã ghi vào hệ thống'}
            </Text>
            <Button
              size="small"
              icon={<RollbackOutlined />}
              loading={busy}
              onClick={() => void onUndo(card.actionLogId)}
              data-testid={`inline-undo-btn-${card.actionLogId}`}
            >
              Hoàn tác
            </Button>
          </Flex>
        )}
      </Flex>
    </Card>
  )
}

interface AgentRunInlineCardProps {
  run: AgentRunInlineCard
  busy?: boolean
  onRefresh: (runId: string) => Promise<void>
}

export const AgentRunInlineCardView: React.FC<AgentRunInlineCardProps> = ({
  run,
  busy = false,
  onRefresh,
}) => (
  <Card
    size="small"
    data-testid={`agent-run-inline-card-${run.runId}`}
    style={{
      marginTop: 8,
      borderRadius: 10,
      borderColor: '#ddd6fe',
      backgroundColor: '#faf5ff',
    }}
    styles={{ body: { padding: '9px 12px' } }}
  >
    <Flex justify="space-between" align="center" gap={8}>
      <Flex align="center" gap={8} style={{ minWidth: 0 }}>
        <RobotOutlined style={{ color: '#7c3aed', fontSize: 15 }} />
        <div style={{ minWidth: 0 }}>
          <Flex align="center" gap={6}>
            <Text strong style={{ fontSize: 12.5 }}>
              ReAct Agent · {run.taskKey}
            </Text>
            <Tag color="purple" style={{ margin: 0, fontSize: 10.5 }}>
              {run.status}
            </Tag>
          </Flex>
          <Text type="secondary" style={{ fontSize: 11, fontFamily: 'var(--tn-font-mono)' }}>
            Persona: {run.personaKey} · Max {run.maxToolCalls} tools
          </Text>
        </div>
      </Flex>

      <Button
        size="small"
        icon={<ReloadOutlined />}
        loading={busy}
        onClick={() => void onRefresh(run.runId)}
      >
        Làm mới
      </Button>
    </Flex>
  </Card>
)
