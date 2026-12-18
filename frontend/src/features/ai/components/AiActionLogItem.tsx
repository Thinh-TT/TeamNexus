import React, { useRef, useState } from 'react'
import {
  CheckOutlined,
  CloseOutlined,
  DownOutlined,
  InfoCircleOutlined,
  RollbackOutlined,
  UpOutlined,
  UserOutlined,
  WarningOutlined,
} from '@ant-design/icons'
import {
  Alert,
  Button,
  Card,
  Flex,
  Input,
  Modal,
  Popconfirm,
  Space,
  Tag,
  Tooltip,
  Typography,
} from 'antd'
import type {
  AiActionBasis,
  AiActionLog,
  AiActionLogDetail,
  AiActionStatus,
} from '../types/aiAction.types'
import { formatDateTime, getUndoConfirmDescription } from '../utils/aiActionHelpers'
import { getTaskPriorityMeta } from '../../board/utils/taskPriority'
import { RecoveryPlanCard } from './RecoveryPlanCard'

const { Text, Paragraph } = Typography

/**
 * Vietnamese label per action. A Record instead of a nested ternary chain: Phase 15.3/15.4 added two system
 * actions, and the old chain silently fell through to the raw identifier ("GitHubPrMoveTask") in the UI.
 */
const ACTION_LABELS: Record<string, string> = {
  CreateSubtasks: 'Tạo thẻ con đề xuất',
  CreateBoardFromTemplate: 'Tạo bảng từ mẫu AI',
  RecoveryPlan: 'Kế hoạch phục hồi (AI Observer)',
  UpdateTaskFields: 'Cập nhật thẻ (AI đề xuất)',
  MoveTaskToColumn: 'Di chuyển thẻ (AI đề xuất)',
  GitHubPrMoveTask: 'Tự động chuyển thẻ (GitHub PR)',
  GitHubIssueCreateTask: 'Tạo thẻ từ GitHub Issue',
  PostComment: 'Đăng bình luận (AI đề xuất)',
  PostAttachment: 'Đính kèm tài liệu (AI đề xuất)',
  CreateKnowledgeDocument: 'Cập nhật Kho tri thức (RAG)',
}

/**
 * One-line explanation of why the action exists. MCP proposals store `{ source: 'mcp', tokenName, toolName, rationale }`;
 * GitHub logs store `{ repo, prNumber | issueNumber, state }`; Smart Setup stores a board-description excerpt.
 */
const describeActionBasis = (basis: AiActionBasis): string => {
  if (typeof basis.source === 'string' && basis.source.toLowerCase() === 'agent_chat') {
    const toolName =
      typeof basis.toolName === 'string' && basis.toolName.trim().length > 0
        ? basis.toolName.trim()
        : 'tool'
    const reason =
      (typeof basis.rationale === 'string' && basis.rationale.trim()) ||
      basis.descriptionExcerpt ||
      ''
    return `AI Agent Chat · ${toolName}${reason ? ` — ${reason}` : ''}`
  }

  if (typeof basis.source === 'string' && basis.source.toLowerCase() === 'mcp') {
    const tokenName =
      typeof basis.tokenName === 'string' && basis.tokenName.trim().length > 0
        ? basis.tokenName.trim()
        : 'Client'
    const toolName =
      typeof basis.toolName === 'string' && basis.toolName.trim().length > 0
        ? basis.toolName.trim()
        : 'tool'
    const reason =
      (typeof basis.rationale === 'string' && basis.rationale.trim()) ||
      basis.descriptionExcerpt ||
      ''
    return `MCP (${tokenName}) · ${toolName}${reason ? ` — ${reason}` : ''}`
  }

  const repo = typeof basis.repo === 'string' && basis.repo.length > 0 ? basis.repo : null
  if (repo) {
    const reference =
      typeof basis.prNumber === 'number'
        ? `PR #${basis.prNumber}`
        : typeof basis.issueNumber === 'number'
          ? `Issue #${basis.issueNumber}`
          : 'liên kết GitHub'
    const state =
      typeof basis.state === 'string' && basis.state.length > 0
        ? ` · trạng thái ${basis.state}`
        : ''
    return `${repo} · ${reference}${state}`
  }

  if (basis.descriptionExcerpt) {
    return basis.descriptionExcerpt
  }

  if (typeof basis.descriptionLength === 'number' && basis.descriptionLength > 0) {
    return `Mô tả ${basis.descriptionLength} ký tự`
  }

  return 'Không có mô tả đầu vào.'
}

interface AiActionLogItemProps {
  log: AiActionLog
  initialDetail?: AiActionLogDetail | null
  onApprove: (logId: string) => Promise<unknown>
  onReject: (logId: string, note?: string | null) => Promise<unknown>
  onUndo: (logId: string) => Promise<unknown>
  onFetchDetail?: (logId: string) => Promise<AiActionLogDetail | null>
  isProcessing?: boolean
}

const renderStatusTag = (status: AiActionStatus) => {
  switch (status) {
    case 'Pending':
      return (
        <Tag color="gold" style={{ fontWeight: 600, borderRadius: 12 }}>
          Chờ duyệt
        </Tag>
      )
    case 'Approved':
      return (
        <Tag color="green" style={{ fontWeight: 600, borderRadius: 12 }}>
          Đã duyệt
        </Tag>
      )
    case 'Rejected':
      return (
        <Tag color="red" style={{ fontWeight: 600, borderRadius: 12 }}>
          Đã từ chối
        </Tag>
      )
    case 'Undone':
      return (
        <Tag color="default" style={{ fontWeight: 600, borderRadius: 12 }}>
          Đã hoàn tác
        </Tag>
      )
    default:
      return <Tag>{status}</Tag>
  }
}

export const AiActionLogItem: React.FC<AiActionLogItemProps> = ({
  log,
  initialDetail = null,
  onApprove,
  onReject,
  onUndo,
  onFetchDetail,
  isProcessing = false,
}) => {
  const [expanded, setExpanded] = useState(Boolean(initialDetail))
  const [detail, setDetail] = useState<AiActionLogDetail | null>(initialDetail)
  const [isLoadingDetail, setIsLoadingDetail] = useState(false)
  const detailRequest = useRef<Promise<AiActionLogDetail | null> | null>(null)
  const [undoOpen, setUndoOpen] = useState(false)
  const [rejectModalOpen, setRejectModalOpen] = useState(false)
  const [rejectNote, setRejectNote] = useState('')

  const basisForSource = detail?.basis ?? (log as Partial<AiActionLogDetail>).basis ?? null
  const isMcpSource =
    log.source === 'mcp' ||
    (typeof basisForSource?.source === 'string' && basisForSource.source.toLowerCase() === 'mcp')
  const isAgentChatSource =
    log.source === 'agent_chat' ||
    (typeof basisForSource?.source === 'string' && basisForSource.source.toLowerCase() === 'agent_chat')
  const resolvedSourceLabel =
    log.sourceLabel ||
    (typeof basisForSource?.tokenName === 'string' && basisForSource.tokenName.trim()) ||
    (typeof basisForSource?.clientName === 'string' && basisForSource.clientName.trim()) ||
    'External MCP Client'

  const loadDetail = () => {
    if (detailRequest.current) return detailRequest.current
    if (!onFetchDetail) return Promise.resolve(null)

    setIsLoadingDetail(true)
    const request = Promise.resolve()
      .then(() => onFetchDetail(log.id))
      .catch(() => null)
      .then((data) => {
        setDetail(data)
        return data
      })
      .finally(() => {
        detailRequest.current = null
        setIsLoadingDetail(false)
      })
    detailRequest.current = request
    return request
  }

  const handleToggleExpand = () => {
    const nextState = !expanded
    setExpanded(nextState)
    if (nextState && !detail) void loadDetail()
  }

  const handleApprove = async () => {
    await onApprove(log.id)
    if (expanded && onFetchDetail) {
      const data = await onFetchDetail(log.id)
      setDetail(data)
    }
  }

  const handleConfirmReject = async () => {
    await onReject(log.id, rejectNote.trim() || null)
    setRejectModalOpen(false)
    setRejectNote('')
    if (expanded && onFetchDetail) {
      const data = await onFetchDetail(log.id)
      setDetail(data)
    }
  }

  const requiresUndoDetail = log.action === 'RecoveryPlan' && !detail

  const handleUndoOpenChange = (open: boolean) => {
    setUndoOpen(open)
    if (open && requiresUndoDetail) void loadDetail()
  }

  const handleUndo = async () => {
    if (requiresUndoDetail) return
    await onUndo(log.id)
    if (expanded && onFetchDetail) {
      const data = await onFetchDetail(log.id)
      setDetail(data)
    }
  }

  return (
    <Card
      size="small"
      style={{
        borderRadius: 10,
        marginBottom: 12,
        borderColor: log.status === 'Pending' ? '#fcd34d' : '#e2e8f0',
        backgroundColor: log.status === 'Pending' ? '#fffbeb' : '#ffffff',
      }}
      styles={{
        body: { padding: '12px 16px' },
      }}
    >
      <Flex vertical gap={10}>
        {/* Header row: Status tag, Action type, Task count, Expand icon */}
        <Flex justify="space-between" align="center" wrap="wrap" gap={8}>
          <Space size={8} align="center" wrap>
            {renderStatusTag(log.status)}
            <Text strong style={{ fontSize: 13.5 }}>
              {ACTION_LABELS[log.action] ?? log.action}
            </Text>
            {isMcpSource && (
              <Tooltip title={`Nguồn: ${resolvedSourceLabel}`}>
                <Tag
                  data-testid="ai-action-source-mcp"
                  style={{
                    color: '#7c3aed',
                    borderColor: '#ddd6fe',
                    backgroundColor: '#f5f3ff',
                    fontWeight: 700,
                    borderRadius: 10,
                    whiteSpace: 'nowrap',
                    flexShrink: 0,
                    margin: 0,
                  }}
                >
                  MCP
                </Tag>
              </Tooltip>
            )}
            {isAgentChatSource && (
              <Tooltip title={`Nguồn: ${log.sourceLabel || 'AI Agent Chat'}`}>
                <Tag
                  data-testid="ai-action-source-agent-chat"
                  style={{
                    color: '#4f46e5',
                    borderColor: '#c7d2fe',
                    backgroundColor: '#eef2ff',
                    fontWeight: 700,
                    borderRadius: 10,
                    whiteSpace: 'nowrap',
                    flexShrink: 0,
                    margin: 0,
                  }}
                >
                  AI Chat
                </Tag>
              </Tooltip>
            )}
            {log.taskCount > 0 && (
              <Tag color="blue" style={{ borderRadius: 10 }}>
                {log.taskCount} thẻ
              </Tag>
            )}
          </Space>

          <Button
            type="text"
            size="small"
            icon={expanded ? <UpOutlined /> : <DownOutlined />}
            onClick={handleToggleExpand}
            style={{ fontSize: 12, color: '#64748b' }}
          >
            {expanded ? 'Thu gọn' : 'Chi tiết'}
          </Button>
        </Flex>

        {/* Metadata row: Requestor, Decider, timestamps */}
        <Flex justify="space-between" align="center" wrap="wrap" gap={8} style={{ fontSize: 12, color: '#64748b' }}>
          <Space size={4}>
            <UserOutlined style={{ fontSize: 11 }} />
            <span>Yêu cầu bởi:</span>
            <Text strong style={{ fontSize: 12, color: '#334155' }}>
              {log.requestedByName || 'Thành viên'}
            </Text>
            <span>• {formatDateTime(log.createdAt)}</span>
          </Space>

          {log.decidedAt && (
            <Space size={4}>
              <span>
                {log.status === 'Approved'
                  ? 'Duyệt bởi:'
                  : log.status === 'Rejected'
                  ? 'Từ chối bởi:'
                  : 'Xử lý bởi:'}
              </span>
              <Text strong style={{ fontSize: 12, color: '#334155' }}>
                {log.decidedByName || 'Quản lý'}
              </Text>
              <span>• {formatDateTime(log.decidedAt)}</span>
            </Space>
          )}
        </Flex>

        {/* Decision note if any */}
        {log.decisionNote && (
          <Alert
            title="Ghi chú quyết định:"
            description={log.decisionNote}
            type="warning"
            showIcon
            style={{ borderRadius: 6, padding: '6px 12px', fontSize: 12 }}
          />
        )}

        {/* Expanded detail section */}
        {expanded && (
          <div
            style={{
              marginTop: 4,
              padding: 12,
              backgroundColor: '#f8fafc',
              borderRadius: 8,
              border: '1px solid #e2e8f0',
            }}
          >
            {isLoadingDetail ? (
              <Text type="secondary" style={{ fontSize: 12 }}>
                Đang tải chi tiết snapshot...
              </Text>
            ) : detail ? (
              log.action === 'RecoveryPlan' ? (
                <RecoveryPlanCard
                  actionLog={log}
                  detail={detail}
                  onActionSuccess={(updated) => {
                    setDetail(updated)
                    if (onFetchDetail) {
                      void onFetchDetail(log.id)
                    }
                  }}
                />
              ) : (
                <Flex vertical gap={10}>
                  {/* Basis summary */}
                  {detail.basis && (
                    <div>
                    <Text strong style={{ fontSize: 12.5, color: '#475569' }}>
                      Cơ sở phân tích:
                    </Text>
                    <Paragraph
                      type="secondary"
                      style={{
                        fontSize: 12,
                        margin: '2px 0 0',
                        fontStyle: 'italic',
                      }}
                    >
                      {describeActionBasis(detail.basis)}
                    </Paragraph>
                  </div>
                )}

                {/* Proposed tasks list in after_snapshot */}
                {detail.afterSnapshot?.tasks && detail.afterSnapshot.tasks.length > 0 && (
                  <div>
                    <Text strong style={{ fontSize: 12.5, color: '#475569' }}>
                      Danh sách thẻ con ({detail.afterSnapshot.tasks.length}):
                    </Text>
                    <div style={{ marginTop: 6, display: 'flex', flexDirection: 'column', gap: 6 }}>
                      {detail.afterSnapshot.tasks.map((task, idx) => {
                        const priorityMeta = getTaskPriorityMeta(task.priority)
                        return (
                          <div
                            key={idx}
                            style={{
                              padding: '6px 10px',
                              backgroundColor: '#ffffff',
                              borderRadius: 6,
                              border: '1px solid #e2e8f0',
                              fontSize: 12.5,
                            }}
                          >
                            <Flex justify="space-between" align="center">
                              <Text strong>{task.title}</Text>
                              {task.priority && (
                                <Tag
                                  color={priorityMeta?.color ?? 'default'}
                                  style={{ margin: 0, fontSize: 11 }}
                                >
                                  {priorityMeta?.label ?? task.priority}
                                </Tag>
                              )}
                            </Flex>
                            {task.description && (
                              <div style={{ fontSize: 11.5, color: '#64748b', marginTop: 2 }}>
                                {task.description}
                              </div>
                            )}
                            {task.labels && task.labels.length > 0 && (
                              <Space size={4} wrap style={{ marginTop: 4 }}>
                                {task.labels.map((lbl, lIdx) => (
                                  <Tag key={lIdx} style={{ fontSize: 10.5, borderRadius: 8, margin: 0 }}>
                                    {lbl.name}
                                  </Tag>
                                ))}
                              </Space>
                            )}
                          </div>
                        )
                      })}
                    </div>
                  </div>
                )}

                {/* Non-subtask proposal previews (Phase 16.4 Q2) */}
                {detail.afterSnapshot &&
                  (!detail.afterSnapshot.tasks || detail.afterSnapshot.tasks.length === 0) && (
                    <>
                      {log.action === 'UpdateTaskFields' && (
                        <div
                          data-testid="ai-action-preview-update"
                          style={{
                            padding: '8px 10px',
                            backgroundColor: '#ffffff',
                            borderRadius: 6,
                            border: '1px solid #e2e8f0',
                            fontSize: 12,
                          }}
                        >
                          <Text strong style={{ fontSize: 12, color: '#475569' }}>
                            Trường đề xuất cập nhật:
                          </Text>
                          <Flex vertical gap={4} style={{ marginTop: 4 }}>
                            {detail.afterSnapshot.title !== undefined && (
                              <div>
                                <Text type="secondary">Tiêu đề: </Text>
                                <Text strong>{detail.afterSnapshot.title || '(trống)'}</Text>
                              </div>
                            )}
                            {detail.afterSnapshot.priority !== undefined && (() => {
                              const priorityMeta = getTaskPriorityMeta(detail.afterSnapshot.priority)
                              return (
                                <div>
                                  <Text type="secondary">Độ ưu tiên: </Text>
                                  <Tag color={priorityMeta?.color ?? 'default'} style={{ margin: 0 }}>
                                    {priorityMeta?.label ?? detail.afterSnapshot.priority ?? '(không đặt)'}
                                  </Tag>
                                </div>
                              )
                            })()}
                            {detail.afterSnapshot.dueDate !== undefined && (
                              <div>
                                <Text type="secondary">Hạn chót: </Text>
                                <Text>
                                  {detail.afterSnapshot.dueDate
                                    ? formatDateTime(detail.afterSnapshot.dueDate)
                                    : '(xóa hạn chót)'}
                                </Text>
                              </div>
                            )}
                            {detail.afterSnapshot.description !== undefined && (
                              <div>
                                <Text type="secondary">Mô tả: </Text>
                                <Text>
                                  {detail.afterSnapshot.description
                                    ? detail.afterSnapshot.description.slice(0, 200)
                                    : '(xóa mô tả)'}
                                </Text>
                              </div>
                            )}
                          </Flex>
                        </div>
                      )}

                      {log.action === 'MoveTaskToColumn' && (
                        <div
                          data-testid="ai-action-preview-move"
                          style={{
                            padding: '8px 10px',
                            backgroundColor: '#ffffff',
                            borderRadius: 6,
                            border: '1px solid #e2e8f0',
                            fontSize: 12,
                          }}
                        >
                          <Text type="secondary">Chuyển sang cột: </Text>
                          <Text strong>
                            {(typeof detail.basis?.targetColumnName === 'string' &&
                              detail.basis.targetColumnName) ||
                              detail.afterSnapshot.columnId ||
                              '—'}
                          </Text>
                        </div>
                      )}

                      {log.action === 'PostComment' &&
                        typeof detail.afterSnapshot.content === 'string' && (
                          <div
                            data-testid="ai-action-preview-comment"
                            style={{
                              padding: '8px 10px',
                              backgroundColor: '#ffffff',
                              borderRadius: 6,
                              border: '1px solid #e2e8f0',
                              fontSize: 12,
                            }}
                          >
                            <Text strong style={{ fontSize: 12, color: '#475569' }}>
                              Nội dung bình luận đề xuất:
                            </Text>
                            <Paragraph
                              style={{
                                margin: '4px 0 0',
                                fontSize: 12,
                                whiteSpace: 'pre-wrap',
                              }}
                              ellipsis={{ rows: 4 }}
                            >
                              {detail.afterSnapshot.content}
                            </Paragraph>
                          </div>
                        )}

                      {log.action === 'CreateKnowledgeDocument' &&
                        typeof detail.afterSnapshot.title === 'string' && (
                          <div
                            data-testid="ai-action-preview-knowledge"
                            style={{
                              padding: '8px 10px',
                              backgroundColor: '#ffffff',
                              borderRadius: 6,
                              border: '1px solid #e2e8f0',
                              fontSize: 12,
                            }}
                          >
                            <Text strong style={{ fontSize: 12, color: '#475569' }}>
                              Tài liệu tri thức đề xuất:
                            </Text>
                            <div style={{ marginTop: 4 }}>
                              <Text strong>{detail.afterSnapshot.title}</Text>
                              {typeof detail.afterSnapshot.content === 'string' && (
                                <Paragraph
                                  type="secondary"
                                  style={{ margin: '4px 0 0', fontSize: 11.5 }}
                                  ellipsis={{ rows: 3 }}
                                >
                                  {detail.afterSnapshot.content}
                                </Paragraph>
                              )}
                            </div>
                          </div>
                        )}
                    </>
                  )}

                {/* Warnings / Undo Warnings */}
                {detail.appliedSnapshot?.warnings &&
                  detail.appliedSnapshot.warnings.length > 0 && (
                    <Alert
                      type="warning"
                      showIcon
                      icon={<WarningOutlined />}
                      title="Cảnh báo khi áp dụng:"
                      description={
                        <ul style={{ margin: 0, paddingLeft: 18, fontSize: 11.5 }}>
                          {detail.appliedSnapshot.warnings.map((w, idx) => (
                            <li key={idx}>{w}</li>
                          ))}
                        </ul>
                      }
                      style={{ borderRadius: 6, padding: '6px 12px' }}
                    />
                  )}

                {detail.appliedSnapshot?.undoWarnings &&
                  detail.appliedSnapshot.undoWarnings.length > 0 && (
                    <Alert
                      type="info"
                      showIcon
                      icon={<InfoCircleOutlined />}
                      title="Ghi chú khi hoàn tác:"
                      description={
                        <ul style={{ margin: 0, paddingLeft: 18, fontSize: 11.5 }}>
                          {detail.appliedSnapshot.undoWarnings.map((w, idx) => (
                            <li key={idx}>{w}</li>
                          ))}
                        </ul>
                      }
                      style={{ borderRadius: 6, padding: '6px 12px' }}
                    />
                  )}
                </Flex>
              )
            ) : (
              <Text type="secondary" style={{ fontSize: 12 }}>
                Không có dữ liệu chi tiết snapshot.
              </Text>
            )}
          </div>
        )}

        {/* Action buttons footer */}
        {log.status === 'Pending' && (
          <Flex justify="flex-end" gap={8} style={{ marginTop: 4 }}>
            <Button
              size="small"
              danger
              icon={<CloseOutlined />}
              onClick={() => setRejectModalOpen(true)}
              disabled={isProcessing}
              style={{ borderRadius: 6 }}
            >
              Từ chối
            </Button>
            <Button
              type="primary"
              size="small"
              icon={<CheckOutlined />}
              onClick={handleApprove}
              loading={isProcessing}
              style={{
                backgroundColor: '#10b981',
                borderColor: '#10b981',
                borderRadius: 6,
                fontWeight: 500,
              }}
            >
              Duyệt & áp dụng
            </Button>
          </Flex>
        )}

        {log.status === 'Approved' && (
          <Flex justify="flex-end" style={{ marginTop: 4 }}>
            <Popconfirm
              title="Xác nhận hoàn tác"
              open={undoOpen}
              onOpenChange={handleUndoOpenChange}
              description={requiresUndoDetail ? (
                isLoadingDetail ? 'Đang tải chi tiết kế hoạch phục hồi…' : (
                  <Flex vertical align="start" gap={4}>
                    <Text>Không thể tải chi tiết kế hoạch phục hồi.</Text>
                    <Button type="link" size="small" onClick={() => void loadDetail()}>Thử lại</Button>
                  </Flex>
                )
              ) : getUndoConfirmDescription(log.action, detail)}
              onConfirm={handleUndo}
              okText="Hoàn tác"
              cancelText="Hủy"
              okButtonProps={{ danger: true, disabled: requiresUndoDetail || isProcessing }}
            >
              <Button
                size="small"
                icon={<RollbackOutlined />}
                loading={isProcessing}
                style={{ borderRadius: 6, color: '#d97706', borderColor: '#fcd34d' }}
              >
                Hoàn tác hành động
              </Button>
            </Popconfirm>
          </Flex>
        )}
      </Flex>

      {/* Reject reason modal */}
      <Modal
        title="Từ chối hành động AI"
        open={rejectModalOpen}
        onCancel={() => {
          setRejectModalOpen(false)
          setRejectNote('')
        }}
        onOk={handleConfirmReject}
        okText="Xác nhận từ chối"
        okButtonProps={{ danger: true, loading: isProcessing }}
        cancelText="Hủy"
        destroyOnHidden
      >
        <Flex vertical gap={10} style={{ marginTop: 12 }}>
          <Text style={{ fontSize: 13 }}>
            Nhập lý do từ chối đề xuất (tối đa 500 ký tự, tuỳ chọn):
          </Text>
          <Input.TextArea
            rows={3}
            value={rejectNote}
            onChange={(e) => setRejectNote(e.target.value)}
            maxLength={500}
            showCount
            placeholder="Ví dụ: Đề xuất chưa phù hợp với phạm vi sprint này..."
          />
        </Flex>
      </Modal>
    </Card>
  )
}
