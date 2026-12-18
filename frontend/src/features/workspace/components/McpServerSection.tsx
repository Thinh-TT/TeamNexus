import React, { useState } from 'react'
import {
  CopyOutlined,
  DeleteOutlined,
  EyeOutlined,
  KeyOutlined,
  PlusOutlined,
  ReloadOutlined,
  RobotOutlined,
  StopOutlined,
} from '@ant-design/icons'
import {
  Alert,
  Button,
  Card,
  Empty,
  Flex,
  Modal,
  Popconfirm,
  Select,
  Space,
  Spin,
  Table,
  Tag,
  Tooltip,
  Typography,
} from 'antd'
import type { ColumnsType } from 'antd/es/table'
import dayjs from 'dayjs'
import { useAntdMessage } from '../../../shared/hooks/useAntdMessage'
import { AiActionLogItem } from '../../ai/components/AiActionLogItem'
import { aiActionApi } from '../../ai/services/aiActionApi'
import type { AiActionLog, AiActionLogDetail } from '../../ai/types/aiAction.types'
import type { UseWorkspaceMcpResult } from '../hooks/useWorkspaceMcp'
import {
  MCP_SCOPE_CATALOG,
  type McpAuditLogResponse,
  type McpAuditStatus,
  type McpScope,
  type McpTokenResponse,
} from '../types/mcp.types'
import { McpTokenCreateModal } from './McpTokenCreateModal'

const { Text } = Typography

const SCOPE_LOOKUP = new Map(MCP_SCOPE_CATALOG.map((item) => [item.key, item]))

const TOKEN_STATUS_META: Record<string, { label: string; color: string }> = {
  Active: { label: 'Đang hoạt động', color: 'green' },
  Revoked: { label: 'Đã thu hồi', color: 'red' },
  Expired: { label: 'Hết hạn', color: 'orange' },
}

const AUDIT_STATUS_META: Record<string, { label: string; color: string }> = {
  Succeeded: { label: 'Thành công', color: 'green' },
  Denied: { label: 'Bị từ chối', color: 'red' },
  InvalidRequest: { label: 'Yêu cầu không hợp lệ', color: 'orange' },
  RateLimited: { label: 'Quá giới hạn', color: 'gold' },
  Failed: { label: 'Lỗi', color: 'volcano' },
}

const AI_ACTION_STATUS_META: Record<string, { label: string; color: string }> = {
  Pending: { label: 'Chờ duyệt', color: 'gold' },
  Approved: { label: 'Đã duyệt', color: 'green' },
  Rejected: { label: 'Đã từ chối', color: 'red' },
  Undone: { label: 'Đã hoàn tác', color: 'default' },
}

const AUDIT_FILTER_OPTIONS: Array<{ value: 'ALL' | McpAuditStatus; label: string }> = [
  { value: 'ALL', label: 'Tất cả trạng thái' },
  { value: 'Succeeded', label: 'Thành công' },
  { value: 'Denied', label: 'Bị từ chối' },
  { value: 'InvalidRequest', label: 'Yêu cầu không hợp lệ' },
  { value: 'RateLimited', label: 'Quá giới hạn' },
  { value: 'Failed', label: 'Lỗi' },
]

function extractApiError(err: unknown, fallback: string): string {
  const resData = (err as { response?: { data?: { error?: string; message?: string } } })
    ?.response?.data
  return resData?.error || resData?.message || fallback
}

function normalizeDetailForLogItem(detail: AiActionLogDetail): AiActionLog {
  const basis = detail.basis
  const basisSource =
    typeof basis?.source === 'string' && basis.source.toLowerCase() === 'mcp' ? 'mcp' : null
  const basisLabel =
    (typeof basis?.tokenName === 'string' && basis.tokenName.trim()) ||
    (typeof basis?.clientName === 'string' && basis.clientName.trim()) ||
    (basisSource === 'mcp' ? 'MCP Client' : null)

  const inferredTaskCount =
    typeof detail.taskCount === 'number'
      ? detail.taskCount
      : Array.isArray(detail.afterSnapshot?.tasks)
        ? detail.afterSnapshot.tasks.length
        : 0

  return {
    ...detail,
    taskCount: inferredTaskCount,
    source: detail.source ?? basisSource,
    sourceLabel: detail.sourceLabel ?? basisLabel,
  }
}

export type McpServerSectionProps = UseWorkspaceMcpResult

export const McpServerSection: React.FC<McpServerSectionProps> = ({
  tokens,
  endpointUrl,
  mcpEnabled,
  auditLogs,
  auditHasMore,
  loading,
  auditLoading,
  error,
  oneTimeCreatedToken,
  auditStatusFilter,
  createToken,
  revokeToken,
  deleteToken,
  loadMoreAuditLogs,
  refreshAuditLogs,
  reload,
  dismissOneTimeToken,
}) => {
  const msg = useAntdMessage()
  const [createModalOpen, setCreateModalOpen] = useState(false)
  const [busyTokenId, setBusyTokenId] = useState<string | null>(null)

  // Inline modal state for reviewing an AI proposal linked from an MCP audit log row
  const [selectedActionId, setSelectedActionId] = useState<string | null>(null)
  const [selectedAction, setSelectedAction] = useState<AiActionLogDetail | null>(null)
  const [actionLoading, setActionLoading] = useState(false)
  const [actionProcessing, setActionProcessing] = useState(false)

  const handleCopyEndpoint = async () => {
    if (!endpointUrl) return
    if (!navigator.clipboard?.writeText) {
      msg.error('Trình duyệt không cho phép sao chép — hãy bôi đen và sao chép thủ công.')
      return
    }
    try {
      await navigator.clipboard.writeText(endpointUrl)
      msg.success('Đã sao chép địa chỉ MCP Endpoint.')
    } catch {
      msg.error('Trình duyệt không cho phép sao chép — hãy bôi đen và sao chép thủ công.')
    }
  }

  const handleRevoke = async (tokenId: string) => {
    setBusyTokenId(tokenId)
    try {
      await revokeToken(tokenId)
    } finally {
      setBusyTokenId(null)
    }
  }

  const handleDelete = async (tokenId: string) => {
    setBusyTokenId(tokenId)
    try {
      await deleteToken(tokenId)
    } finally {
      setBusyTokenId(null)
    }
  }

  const handleOpenProposalModal = async (actionLogId: string) => {
    setSelectedActionId(actionLogId)
    setSelectedAction(null)
    setActionLoading(true)
    try {
      const detail = await aiActionApi.getAiAction(actionLogId)
      setSelectedAction(detail)
    } catch (err: unknown) {
      msg.error(extractApiError(err, 'Không tìm thấy chi tiết đề xuất AI này.'))
      setSelectedActionId(null)
    } finally {
      setActionLoading(false)
    }
  }

  const handleCloseProposalModal = () => {
    setSelectedActionId(null)
    setSelectedAction(null)
  }

  const handleApproveProposal = async (logId: string) => {
    setActionProcessing(true)
    try {
      const updated = await aiActionApi.approveAiAction(logId)
      setSelectedAction(updated)
      msg.success('Đã phê duyệt đề xuất.')
      await refreshAuditLogs()
      return updated
    } catch (err: unknown) {
      msg.error(extractApiError(err, 'Không thể phê duyệt đề xuất.'))
      return null
    } finally {
      setActionProcessing(false)
    }
  }

  const handleRejectProposal = async (logId: string, note?: string | null) => {
    setActionProcessing(true)
    try {
      const updated = await aiActionApi.rejectAiAction(logId, note)
      setSelectedAction(updated)
      msg.success('Đã từ chối đề xuất.')
      await refreshAuditLogs()
      return updated
    } catch (err: unknown) {
      msg.error(extractApiError(err, 'Không thể từ chối đề xuất.'))
      return null
    } finally {
      setActionProcessing(false)
    }
  }

  const handleUndoProposal = async (logId: string) => {
    setActionProcessing(true)
    try {
      const updated = await aiActionApi.undoAiAction(logId)
      setSelectedAction(updated)
      msg.success('Đã hoàn tác hành động AI.')
      await refreshAuditLogs()
      return updated
    } catch (err: unknown) {
      msg.error(extractApiError(err, 'Không thể hoàn tác hành động AI.'))
      return null
    } finally {
      setActionProcessing(false)
    }
  }

  const tokenColumns: ColumnsType<McpTokenResponse> = [
    {
      title: 'Tên Token',
      dataIndex: 'name',
      key: 'name',
      width: 210,
      render: (name: string, record) => {
        const statusMeta = TOKEN_STATUS_META[record.status] ?? {
          label: record.status,
          color: 'default',
        }
        return (
          <Flex vertical gap={2}>
            <Space size={6} wrap>
              <Text strong>{name}</Text>
              <Tag
                color={statusMeta.color}
                style={{ margin: 0, whiteSpace: 'nowrap', flexShrink: 0 }}
              >
                {statusMeta.label}
              </Tag>
            </Space>
            <Text type="secondary" style={{ fontSize: 12 }}>
              Tạo bởi {record.createdByName}
            </Text>
          </Flex>
        )
      },
    },
    {
      title: 'Tiền tố',
      dataIndex: 'tokenPrefix',
      key: 'tokenPrefix',
      width: 165,
      render: (prefix: string) => (
        <Text
          code
          style={{ fontFamily: 'var(--tn-font-mono)', whiteSpace: 'nowrap', fontSize: 12 }}
        >
          {prefix}••••
        </Text>
      ),
    },
    {
      title: 'Phạm vi quyền',
      dataIndex: 'allowedScopes',
      key: 'allowedScopes',
      width: 145,
      render: (scopes: McpScope[]) => (
        <Space size={4} wrap>
          {scopes.map((scope) => {
            const def = SCOPE_LOOKUP.get(scope)
            return (
              <Tag
                key={scope}
                color={def?.color ?? 'default'}
                style={{
                  margin: 0,
                  fontFamily: 'var(--tn-font-mono)',
                  whiteSpace: 'nowrap',
                  flexShrink: 0,
                }}
              >
                {scope}
              </Tag>
            )
          })}
        </Space>
      ),
    },
    {
      title: 'Sử dụng / Hết hạn',
      key: 'usageAndExpiry',
      width: 180,
      render: (_, record) => (
        <Flex vertical gap={2}>
          <Text style={{ fontSize: 12, whiteSpace: 'nowrap' }}>
            <Text type="secondary">Dùng cuối: </Text>
            {record.lastUsedAt ? dayjs(record.lastUsedAt).format('DD/MM/YY HH:mm') : 'Chưa dùng'}
          </Text>
          <Text style={{ fontSize: 12, whiteSpace: 'nowrap' }}>
            <Text type="secondary">Hết hạn: </Text>
            {record.expiresAt ? dayjs(record.expiresAt).format('DD/MM/YY HH:mm') : 'Không hết hạn'}
          </Text>
        </Flex>
      ),
    },
    {
      title: 'Thao tác',
      key: 'actions',
      width: 150,
      align: 'right',
      fixed: 'right',
      render: (_, record) => {
        const isActive = record.status === 'Active'
        const isBusy = busyTokenId === record.id
        return (
          <Space size={6}>
            <Popconfirm
              title="Thu hồi token này? AI client đang dùng sẽ nhận 401 ngay lập tức."
              okText="Thu hồi"
              cancelText="Huỷ"
              okButtonProps={{ danger: true }}
              onConfirm={() => handleRevoke(record.id)}
              disabled={!isActive}
            >
              <Button
                size="small"
                icon={<StopOutlined />}
                disabled={!isActive}
                loading={isBusy && isActive}
                data-testid={`revoke-mcp-token-${record.id}`}
              >
                Thu hồi
              </Button>
            </Popconfirm>

            <Tooltip
              title={isActive ? 'Chỉ xoá được token đã thu hồi hoặc hết hạn.' : undefined}
            >
              <span>
                <Popconfirm
                  title="Xoá vĩnh viễn bản ghi token này khỏi danh sách? Nhật ký kiểm toán vẫn được giữ lại."
                  okText="Xoá"
                  cancelText="Huỷ"
                  okButtonProps={{ danger: true }}
                  onConfirm={() => handleDelete(record.id)}
                  disabled={isActive}
                >
                  <Button
                    size="small"
                    danger
                    icon={<DeleteOutlined />}
                    disabled={isActive}
                    loading={isBusy && !isActive}
                    data-testid={`delete-mcp-token-${record.id}`}
                  >
                    Xoá
                  </Button>
                </Popconfirm>
              </span>
            </Tooltip>
          </Space>
        )
      },
    },
  ]

  const auditColumns: ColumnsType<McpAuditLogResponse> = [
    {
      title: 'Thời gian',
      dataIndex: 'createdAt',
      key: 'createdAt',
      render: (value: string) => (
        <Text style={{ whiteSpace: 'nowrap', fontSize: 12.5 }}>
          {dayjs(value).format('DD/MM/YYYY HH:mm')}
        </Text>
      ),
    },
    {
      title: 'Token / Ứng dụng',
      key: 'token',
      render: (_, record) => (
        <Flex vertical gap={2}>
          <Text strong style={{ fontSize: 13 }}>
            {record.tokenName}
          </Text>
          {record.clientName && (
            <Text type="secondary" style={{ fontSize: 11.5 }}>
              {record.clientName}
            </Text>
          )}
        </Flex>
      ),
    },
    {
      title: 'Phương thức / Công cụ',
      key: 'target',
      render: (_, record) => (
        <Flex vertical gap={2}>
          <Text code style={{ fontFamily: 'var(--tn-font-mono)', fontSize: 12 }}>
            {record.targetName ?? record.rpcMethod}
          </Text>
          {record.targetName && (
            <Text type="secondary" style={{ fontSize: 11, fontFamily: 'var(--tn-font-mono)' }}>
              {record.rpcMethod}
            </Text>
          )}
        </Flex>
      ),
    },
    {
      title: 'Độ trễ',
      dataIndex: 'latencyMs',
      key: 'latencyMs',
      align: 'right',
      render: (ms: number) => (
        <Text style={{ fontFamily: 'var(--tn-font-mono)', whiteSpace: 'nowrap', fontSize: 12.5 }}>
          {ms} ms
        </Text>
      ),
    },
    {
      title: 'Trạng thái',
      dataIndex: 'status',
      key: 'status',
      render: (status: string, record) => {
        const meta = AUDIT_STATUS_META[status] ?? { label: status, color: 'default' }
        return (
          <Flex vertical gap={2}>
            <Tag
              color={meta.color}
              style={{ margin: 0, width: 'fit-content', whiteSpace: 'nowrap', flexShrink: 0 }}
            >
              {meta.label}
            </Tag>
            {record.errorCode && (
              <Text
                type="secondary"
                style={{ fontSize: 11, fontFamily: 'var(--tn-font-mono)' }}
              >
                {record.errorCode}
              </Text>
            )}
          </Flex>
        )
      },
    },
    {
      title: 'Đề xuất AI',
      key: 'aiAction',
      render: (_, record) => {
        if (!record.aiActionLogId) {
          return <Text type="secondary">—</Text>
        }
        const statusMeta = record.aiActionStatus
          ? AI_ACTION_STATUS_META[record.aiActionStatus] ?? {
              label: record.aiActionStatus,
              color: 'default',
            }
          : null
        return (
          <Space size={6} wrap>
            <Button
              type="link"
              size="small"
              icon={<EyeOutlined />}
              style={{ padding: 0 }}
              onClick={() => void handleOpenProposalModal(record.aiActionLogId!)}
              data-testid={`view-mcp-ai-action-${record.id}`}
            >
              Xem đề xuất
            </Button>
            {statusMeta && (
              <Tag
                color={statusMeta.color}
                style={{ margin: 0, whiteSpace: 'nowrap', flexShrink: 0 }}
              >
                {statusMeta.label}
              </Tag>
            )}
          </Space>
        )
      },
    },
  ]

  if (loading && tokens.length === 0 && !endpointUrl && !error) {
    return (
      <Flex align="center" justify="center" style={{ padding: '48px 0' }}>
        <Spin size="large" />
      </Flex>
    )
  }

  return (
    <Flex vertical gap={24} data-testid="mcp-server-section">
      {error && (
        <Alert
          type="error"
          showIcon
          title="Không thể tải cấu hình MCP Server"
          description={error}
          action={
            <Button size="small" onClick={() => void reload()}>
              Thử lại
            </Button>
          }
          style={{ borderRadius: 10 }}
        />
      )}

      {/* Card 1: Endpoint MCP Server */}
      <Card
        title={
          <Flex justify="space-between" align="center" wrap="wrap" gap={10} style={{ width: '100%' }}>
            <Space size={8} wrap>
              <RobotOutlined style={{ color: '#7c3aed' }} />
              <span>Endpoint MCP Server</span>
              <Tag
                color="blue"
                style={{ margin: 0, whiteSpace: 'nowrap', flexShrink: 0 }}
              >
                Stateless Streamable HTTP
              </Tag>
            </Space>
            <Button
              type="primary"
              icon={<PlusOutlined />}
              disabled={!mcpEnabled}
              onClick={() => setCreateModalOpen(true)}
              data-testid="create-mcp-token-btn"
              style={{ backgroundColor: '#0075de', borderColor: '#0075de', fontWeight: 600 }}
            >
              Tạo MCP Token
            </Button>
          </Flex>
        }
        styles={{
          header: { paddingBlock: 12, minHeight: 'auto' },
          title: { whiteSpace: 'normal', overflow: 'visible', paddingBlock: 0 },
        }}
        style={{
          borderRadius: 10,
          border: '1px solid rgba(0, 0, 0, 0.09)',
          boxShadow: 'var(--tn-shadow-sm)',
        }}
      >
        <Flex vertical gap={12}>
          {!mcpEnabled && (
            <Alert
              type="warning"
              showIcon
              data-testid="mcp-disabled-alert"
              title="MCP Server đang tắt trên máy chủ"
              description="POST /mcp trả 503 cho tới khi quản trị hệ thống bật Mcp:Enabled."
              style={{ borderRadius: 8 }}
            />
          )}

          <Text type="secondary" style={{ fontSize: 13 }}>
            Kết nối trực tiếp Cursor, Claude Desktop, VS Code Copilot hoặc Antigravity vào không
            gian làm việc này qua giao thức MCP không trạng thái. Mọi đề xuất thay đổi dữ liệu đều
            đi qua Lớp Giải trình (Pending → Phê duyệt → Hoàn tác).
          </Text>

          <Flex
            align="center"
            justify="space-between"
            wrap="wrap"
            gap={12}
            style={{
              padding: '10px 14px',
              borderRadius: 8,
              backgroundColor: '#f6f5f4',
              border: '1px solid rgba(0, 0, 0, 0.09)',
            }}
          >
            <Text
              code
              data-testid="mcp-endpoint-url"
              style={{
                fontFamily: 'var(--tn-font-mono)',
                fontSize: 13,
                margin: 0,
                wordBreak: 'break-all',
              }}
            >
              {endpointUrl ?? '—'}
            </Text>
            <Button
              icon={<CopyOutlined />}
              disabled={!endpointUrl}
              onClick={() => void handleCopyEndpoint()}
              data-testid="copy-mcp-endpoint-btn"
            >
              Sao chép URL
            </Button>
          </Flex>
        </Flex>
      </Card>

      {/* Card 2: API Tokens */}
      <Card
        title={
          <Space size={8}>
            <KeyOutlined style={{ color: '#0075de' }} />
            <span>API Tokens ({tokens.length})</span>
          </Space>
        }
        style={{
          borderRadius: 10,
          border: '1px solid rgba(0, 0, 0, 0.09)',
          boxShadow: 'var(--tn-shadow-sm)',
        }}
      >
        <Table<McpTokenResponse>
          rowKey="id"
          data-testid="mcp-token-table"
          columns={tokenColumns}
          dataSource={tokens}
          loading={loading}
          pagination={false}
          scroll={{ x: 850 }}
          locale={{
            emptyText: (
              <Empty description="Chưa có MCP Token nào. Hãy tạo token để kết nối AI IDE vào workspace này." />
            ),
          }}
        />
      </Card>

      {/* Card 3: Audit Logs */}
      <Card
        title={
          <Flex justify="space-between" align="center" wrap="wrap" gap={10} style={{ width: '100%' }}>
            <span>Nhật ký Kiểm toán (Audit Logs)</span>
            <Space size={8} wrap>
              <Select<'ALL' | McpAuditStatus>
                value={auditStatusFilter ?? 'ALL'}
                onChange={(val) => void refreshAuditLogs(val === 'ALL' ? null : val)}
                options={AUDIT_FILTER_OPTIONS}
                style={{ width: 185 }}
                data-testid="mcp-audit-filter"
              />
              <Button
                icon={<ReloadOutlined />}
                loading={auditLoading}
                onClick={() => void refreshAuditLogs()}
                data-testid="refresh-mcp-audit-btn"
              >
                Làm mới
              </Button>
            </Space>
          </Flex>
        }
        styles={{
          header: { paddingBlock: 12, minHeight: 'auto' },
          title: { whiteSpace: 'normal', overflow: 'visible', paddingBlock: 0 },
        }}
        style={{
          borderRadius: 10,
          border: '1px solid rgba(0, 0, 0, 0.09)',
          boxShadow: 'var(--tn-shadow-sm)',
        }}
      >
        <Flex vertical gap={12}>
          <Table<McpAuditLogResponse>
            rowKey="id"
            data-testid="mcp-audit-table"
            columns={auditColumns}
            dataSource={auditLogs}
            loading={auditLoading && auditLogs.length === 0}
            pagination={false}
            scroll={{ x: 'max-content' }}
            locale={{
              emptyText: <Empty description="Chưa có lượt gọi MCP nào được ghi nhận." />,
            }}
          />

          {auditHasMore && (
            <Flex justify="center">
              <Button
                loading={auditLoading}
                onClick={() => void loadMoreAuditLogs()}
                data-testid="mcp-audit-load-more"
              >
                Tải thêm
              </Button>
            </Flex>
          )}
        </Flex>
      </Card>

      {/* Create Token 2-Step Modal */}
      <McpTokenCreateModal
        open={createModalOpen}
        onClose={() => setCreateModalOpen(false)}
        onCreate={createToken}
        oneTimeCreatedToken={oneTimeCreatedToken}
        onDismissOneTimeToken={dismissOneTimeToken}
        endpointUrl={endpointUrl}
      />

      {/* Inline AI Proposal Review Modal */}
      <Modal
        open={selectedActionId !== null}
        onCancel={handleCloseProposalModal}
        footer={null}
        width={640}
        destroyOnHidden
        title="Chi tiết đề xuất AI từ MCP"
      >
        {actionLoading ? (
          <Flex align="center" justify="center" style={{ padding: '32px 0' }}>
            <Spin />
          </Flex>
        ) : selectedAction ? (
          <AiActionLogItem
            log={normalizeDetailForLogItem(selectedAction)}
            initialDetail={selectedAction}
            onApprove={handleApproveProposal}
            onReject={handleRejectProposal}
            onUndo={handleUndoProposal}
            onFetchDetail={async (id) => {
              const latest = await aiActionApi.getAiAction(id)
              setSelectedAction(latest)
              return latest
            }}
            isProcessing={actionProcessing}
          />
        ) : null}
      </Modal>
    </Flex>
  )
}
