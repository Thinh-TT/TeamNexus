import React, { useState } from 'react'
import {
  Alert,
  Button,
  Card,
  Col,
  Empty,
  Flex,
  Layout,
  Popconfirm,
  Row,
  Space,
  Table,
  Tag,
  Tooltip,
  Typography,
} from 'antd'
import type { ColumnsType } from 'antd/es/table'
import {
  ArrowLeftOutlined,
  CheckCircleOutlined,
  CloseCircleOutlined,
  DatabaseOutlined,
  DeleteOutlined,
  LoadingOutlined,
  PlusOutlined,
  ReloadOutlined,
} from '@ant-design/icons'
import dayjs from 'dayjs'
import { useNavigate, useParams } from 'react-router-dom'
import { AppHeader } from '../../../shared/components/AppHeader'
import { useAntdMessage } from '../../../shared/hooks/useAntdMessage'
import { useWorkspaceRole } from '../../../shared/hooks/useWorkspaceRole'
import { useKnowledgeDocuments } from '../hooks/useKnowledgeDocuments'
import { KnowledgeDocumentForm } from './KnowledgeDocumentForm'
import {
  KNOWLEDGE_STATUS_COLORS,
  KNOWLEDGE_STATUS_LABELS,
} from '../types/knowledge.types'
import type {
  CreateKnowledgeDocumentRequest,
  KnowledgeDocument,
  KnowledgeDocumentStatus,
} from '../types/knowledge.types'

const { Content } = Layout
const { Text } = Typography

const getStatusTag = (status: KnowledgeDocumentStatus) => {
  const icon =
    status === 'pending' ? (
      <LoadingOutlined spin />
    ) : status === 'ready' ? (
      <CheckCircleOutlined />
    ) : (
      <CloseCircleOutlined />
    )

  return (
    <Tag
      color={KNOWLEDGE_STATUS_COLORS[status]}
      icon={icon}
      style={{ margin: 0, whiteSpace: 'nowrap', flexShrink: 0 }}
    >
      {KNOWLEDGE_STATUS_LABELS[status]}
    </Tag>
  )
}

/**
 * The workspace's knowledge base (Phase 14.7 §B).
 *
 * <p><b>Everything here is a request, not a result.</b> Adding and removing a document each record a PENDING
 * AI action that a Manager must approve, so the page never says a document "was added" or "was deleted" —
 * the wording is the contract, and a success toast that overstates it would make the approval step look like
 * it had already happened.</p>
 *
 * <p><b>`enabled === false` is not an empty list.</b> It means `Jev:RagEnabled` is off on the server, and the
 * page says that instead of rendering "no documents yet" — a message the user cannot act on and that hides a
 * switched-off feature.</p>
 */
export const KnowledgeBasePage: React.FC = () => {
  const { workspaceId = '' } = useParams<{ workspaceId: string }>()
  const navigate = useNavigate()
  const msg = useAntdMessage()
  const { isManagerOrAdmin } = useWorkspaceRole(workspaceId)
  const { documents, enabled, loading, error, refetch, create, remove, clearError } =
    useKnowledgeDocuments(workspaceId)

  const [formOpen, setFormOpen] = useState(false)

  const canManage = isManagerOrAdmin && enabled

  const handleCreate = async (request: CreateKnowledgeDocumentRequest): Promise<boolean> => {
    const log = await create(request)

    if (!log) {
      return false
    }

    // Never "đã thêm tài liệu": the server answered with an action, and a Manager still has to approve it.
    msg.success('Đã gửi yêu cầu thêm tài liệu — chờ Quản lý duyệt trong Lịch sử AI')
    return true
  }

  const handleDelete = async (documentId: string) => {
    const log = await remove(documentId)

    if (log) {
      msg.success('Đã gửi yêu cầu xoá tài liệu — chờ Quản lý duyệt trong Lịch sử AI')
    }
  }

  const columns: ColumnsType<KnowledgeDocument> = [
    {
      title: 'Tài liệu',
      dataIndex: 'title',
      key: 'title',
      width: 260,
      onHeaderCell: () => ({ style: { whiteSpace: 'nowrap' } }),
      render: (title: string) => (
        <Text strong style={{ fontSize: 13, wordBreak: 'break-word', overflowWrap: 'break-word' }}>
          {title}
        </Text>
      ),
    },
    {
      title: 'Trạng thái',
      dataIndex: 'status',
      key: 'status',
      width: 145,
      onHeaderCell: () => ({ style: { whiteSpace: 'nowrap' } }),
      render: (status: KnowledgeDocumentStatus) => getStatusTag(status),
    },
    {
      title: 'Số đoạn',
      dataIndex: 'chunkCount',
      key: 'chunkCount',
      width: 90,
      align: 'right',
      onHeaderCell: () => ({ style: { whiteSpace: 'nowrap' } }),
    },
    {
      title: 'Nguồn',
      dataIndex: 'sourceUrl',
      key: 'sourceUrl',
      width: 150,
      render: (sourceUrl: string | null) =>
        sourceUrl ? (
          <Tooltip title={sourceUrl}>
            <Typography.Link
              href={sourceUrl}
              target="_blank"
              rel="noreferrer noopener"
              style={{
                fontSize: 12,
                display: 'inline-block',
                maxWidth: 130,
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
                verticalAlign: 'bottom',
              }}
            >
              {sourceUrl}
            </Typography.Link>
          </Tooltip>
        ) : (
          <Text type="secondary">—</Text>
        ),
    },
    {
      title: 'Ngày tạo',
      dataIndex: 'createdAt',
      key: 'createdAt',
      width: 135,
      onHeaderCell: () => ({ style: { whiteSpace: 'nowrap' } }),
      render: (createdAt: string) => (
        <Text style={{ fontSize: 12.5, whiteSpace: 'nowrap' }}>
          {createdAt ? dayjs(createdAt).format('DD/MM/YYYY HH:mm') : '—'}
        </Text>
      ),
    },
    {
      // The only place a failed ingest explains itself. For a healthy document there is nothing to say, so
      // the column stays empty rather than repeating "không có lỗi".
      title: 'Lỗi',
      dataIndex: 'error',
      key: 'error',
      width: 150,
      render: (docError: string | null, record) =>
        record.status === 'failed' && docError ? (
          <Text type="danger" style={{ fontSize: 12, wordBreak: 'break-word' }}>
            {docError}
          </Text>
        ) : (
          <Text type="secondary">—</Text>
        ),
    },
    {
      title: 'Hành động',
      key: 'actions',
      width: 90,
      align: 'center',
      fixed: 'right',
      onHeaderCell: () => ({ style: { whiteSpace: 'nowrap' } }),
      render: (_, record) => (
        <Tooltip
          title={
            !enabled
              ? 'Bộ nhớ ngữ nghĩa đang tắt nên không thể xoá tài liệu'
              : !isManagerOrAdmin
                ? 'Chỉ Quản lý hoặc Quản trị viên mới có quyền xoá tài liệu'
                : 'Gửi yêu cầu xoá tài liệu (cần Quản lý duyệt)'
          }
        >
          <Popconfirm
            title="Gửi yêu cầu xoá tài liệu?"
            description="Tài liệu chỉ bị xoá sau khi Quản lý duyệt yêu cầu này."
            okText="Gửi yêu cầu"
            cancelText="Đóng"
            okButtonProps={{ danger: true }}
            disabled={!canManage}
            onConfirm={() => handleDelete(record.id)}
          >
            <Button
              danger
              type="text"
              size="small"
              icon={<DeleteOutlined />}
              disabled={!canManage}
              aria-label={`Xoá tài liệu ${record.title}`}
              data-testid={`knowledge-delete-${record.id}`}
            >
              Xoá
            </Button>
          </Popconfirm>
        </Tooltip>
      ),
    },
  ]

  return (
    <Layout style={{ minHeight: '100vh', backgroundColor: 'var(--tn-bg-canvas, #f8fafc)' }}>
      <AppHeader workspaceId={workspaceId} />

      <Content className="tn-page-container">
        <Flex vertical gap={20}>
          <Flex justify="space-between" align="flex-end" wrap="wrap" gap={12}>
            <Flex align="center" gap={10}>
              <Button
                type="text"
                icon={<ArrowLeftOutlined style={{ color: '#615d59' }} />}
                aria-label="Quay lại danh sách bảng"
                onClick={() => navigate(`/workspaces/${workspaceId}/boards`)}
              />
              <div>
                <Typography.Title
                  level={3}
                  style={{ margin: 0, color: '#191919', fontWeight: 700, fontSize: 22, letterSpacing: '-0.02em' }}
                >
                  <DatabaseOutlined style={{ marginRight: 8, color: '#615d59' }} />
                  Kho tri thức
                </Typography.Title>
                <Typography.Text style={{ fontSize: 13.5, color: '#615d59', display: 'block', marginTop: 2 }}>
                  Quản lý tài liệu ngữ cảnh phục vụ tra cứu AI trong workspace
                </Typography.Text>
              </div>
            </Flex>

            <Space wrap>
              <Button icon={<ReloadOutlined />} onClick={() => void refetch()} loading={loading} style={{ borderRadius: 6 }}>
                Làm mới
              </Button>
              <Tooltip
                title={
                  !enabled
                    ? 'Bộ nhớ ngữ nghĩa đang tắt (Jev:RagEnabled)'
                    : !isManagerOrAdmin
                      ? 'Chỉ Quản lý hoặc Quản trị viên mới có quyền thêm tài liệu'
                      : ''
                }
              >
                <Button
                  type="primary"
                  icon={<PlusOutlined />}
                  disabled={!canManage}
                  onClick={() => setFormOpen(true)}
                  data-testid="knowledge-add-document"
                  style={{
                    backgroundColor: canManage ? '#0075de' : undefined,
                    borderColor: canManage ? '#0075de' : undefined,
                    borderRadius: 6,
                    fontWeight: 600,
                  }}
                >
                  Thêm tài liệu
                </Button>
              </Tooltip>
            </Space>
          </Flex>
        {!enabled && (
          <Alert
            type="warning"
            showIcon
            data-testid="knowledge-disabled-alert"
            // `title`, not the deprecated `message`.
            title="Kho tri thức ngữ nghĩa hiện chưa được bật"
            description="Tính năng này đang bị tắt trên máy chủ nên chưa thể tải, thêm hoặc xoá tài liệu. Quản trị viên cần bật cấu hình Jev:RagEnabled rồi tải lại trang."
            style={{ marginBottom: 16 }}
          />
        )}

        {error && (
          <Alert
            type="error"
            showIcon
            closable
            data-testid="knowledge-error-alert"
            title="Không thực hiện được yêu cầu"
            // The server's own message, verbatim: it names the rule that was broken.
            description={<span data-testid="knowledge-error-message">{error}</span>}
            onClose={clearError}
            style={{ marginBottom: 16 }}
          />
        )}

        {enabled && (
          <>
            <Row gutter={[12, 12]}>
              <Col xs={24} sm={8}>
                <div
                  className="tn-metric-cell"
                  style={{
                    backgroundColor: '#ffffff',
                    borderTop: '3px solid #0075de',
                    boxShadow: '0 1px 3px rgba(15, 23, 42, 0.05)',
                  }}
                >
                  <Text style={{ fontSize: 12, color: '#615d59', display: 'block' }}>
                    Tổng tài liệu ngữ nghĩa
                  </Text>
                  <Text strong style={{ fontSize: 18, color: '#191919', fontFamily: 'var(--tn-font-mono)' }}>
                    {documents.length} tài liệu
                  </Text>
                </div>
              </Col>
              <Col xs={24} sm={8}>
                <div
                  className="tn-metric-cell"
                  style={{
                    backgroundColor: '#ffffff',
                    borderTop: '3px solid #1aae39',
                    boxShadow: '0 1px 3px rgba(15, 23, 42, 0.05)',
                  }}
                >
                  <Text style={{ fontSize: 12, color: '#615d59', display: 'block' }}>
                    Đoạn vector đã lập chỉ mục
                  </Text>
                  <Text strong style={{ fontSize: 18, color: '#1aae39', fontFamily: 'var(--tn-font-mono)' }}>
                    {documents.reduce((sum, d) => sum + (d.chunkCount || 0), 0)} đoạn
                  </Text>
                </div>
              </Col>
              <Col xs={24} sm={8}>
                <div
                  className="tn-metric-cell"
                  style={{
                    backgroundColor: '#ffffff',
                    borderTop: '3px solid #7c3aed',
                    boxShadow: '0 1px 3px rgba(15, 23, 42, 0.05)',
                  }}
                >
                  <Text style={{ fontSize: 12, color: '#615d59', display: 'block' }}>
                    Cơ chế kiểm soát AI
                  </Text>
                  <Text strong style={{ fontSize: 13.5, color: '#191919' }}>
                    Kiểm duyệt con người (Quản lý duyệt)
                  </Text>
                </div>
              </Col>
            </Row>

            <Alert
              type="info"
              showIcon
              title="Mọi thay đổi tài liệu đều cần Quản lý duyệt"
              description="Yêu cầu thêm hoặc xoá tài liệu được ghi thành một đề xuất chờ duyệt trong Lịch sử AI; bộ nhớ chỉ thay đổi sau khi Quản lý phê duyệt."
            />
          </>
        )}

        {enabled && (
          <Card
            style={{
              borderRadius: 10,
              border: '1px solid rgba(0, 0, 0, 0.09)',
              boxShadow: '0 1px 3px rgba(15, 23, 42, 0.04)',
            }}
          >
            <Table<KnowledgeDocument>
              dataSource={documents}
              columns={columns}
              rowKey="id"
              loading={loading}
              pagination={false}
              scroll={{ x: 1020 }}
              locale={{
                emptyText: !error ? (
                  <Empty
                    image={Empty.PRESENTED_IMAGE_SIMPLE}
                    description="Chưa có tài liệu nào trong bộ nhớ ngữ nghĩa."
                  />
                ) : null,
              }}
            />
          </Card>
        )}
        </Flex>
      </Content>

      <KnowledgeDocumentForm
        open={formOpen}
        onCancel={() => setFormOpen(false)}
        onSubmit={handleCreate}
      />
    </Layout>
  )
}
