import React, { useState } from 'react'
import {
  ApiOutlined,
  ArrowLeftOutlined,
  CalendarOutlined,
  EditOutlined,
  ProjectOutlined,
  RobotOutlined,
  SettingOutlined,
  TeamOutlined,
  UserOutlined,
} from '@ant-design/icons'
import {
  Alert,
  Button,
  Card,
  Col,
  Descriptions,
  Flex,
  Layout,
  Result,
  Row,
  Space,
  Spin,
  Statistic,
  Tabs,
  Tag,
  Typography,
} from 'antd'
import dayjs from 'dayjs'
import { useNavigate, useParams } from 'react-router-dom'
import { useWorkspaceRole } from '../../../shared/hooks/useWorkspaceRole'
import { useWorkspaceMembers } from '../../board/hooks/useWorkspaceMembers'
import { GitHubIntegrationSection } from '../components/GitHubIntegrationSection'
import { McpServerSection } from '../components/McpServerSection'
import { OutboundWebhooksSection } from '../components/OutboundWebhooksSection'
import { WorkspaceSettingsModal } from '../components/WorkspaceSettingsModal'
import { useWorkspaceDetail } from '../hooks/useWorkspaceDetail'
import { useWorkspaceIntegrations } from '../hooks/useWorkspaceIntegrations'
import { useWorkspaceMcp } from '../hooks/useWorkspaceMcp'
import { AppHeader } from '../../../shared/components/AppHeader'

const { Content } = Layout

export const WorkspaceSettingsPage: React.FC = () => {
  const { workspaceId = '' } = useParams<{ workspaceId: string }>()
  const navigate = useNavigate()

  const { isManagerOrAdmin, isAdmin, isOwner, loading: roleLoading } = useWorkspaceRole(workspaceId)
  const { detail, loading: detailLoading, save, transfer, remove } = useWorkspaceDetail(workspaceId)
  const { members } = useWorkspaceMembers(workspaceId)
  const [modalOpen, setModalOpen] = useState(false)
  // Declared before the integrations/mcp hooks: their `enabled` flags depend on the active tab.
  const [activeTab, setActiveTab] = useState<'general' | 'integrations' | 'mcp'>('general')
  const {
    webhooks,
    webhookStats,
    githubIntegration,
    githubDeliveries,
    boards,
    oneTimeSecret,
    loading: integrationsLoading,
    error: integrationsError,
    createWebhook,
    updateWebhook,
    deleteWebhook,
    testWebhook,
    fetchWebhookDeliveries,
    saveGitHubIntegration,
    rotateGitHubSecret,
    deleteGitHubIntegration,
    refreshGitHubDeliveries,
    dismissOneTimeSecret,
  } = useWorkspaceIntegrations(
    workspaceId,
    !roleLoading && isManagerOrAdmin && activeTab === 'integrations'
  )
  const mcp = useWorkspaceMcp(
    workspaceId,
    !roleLoading && isManagerOrAdmin && activeTab === 'mcp'
  )

  if (roleLoading || detailLoading) {
    return (
      <Flex align="center" justify="center" style={{ minHeight: '60vh' }}>
        <Spin size="large" />
      </Flex>
    )
  }

  if (!isManagerOrAdmin) {
    return (
      <Result
        status="403"
        title="403"
        subTitle="Bạn không có quyền quản lý không gian làm việc này. Chỉ Manager hoặc Admin mới có quyền truy cập."
        extra={
          <Button type="primary" onClick={() => navigate(`/workspaces/${workspaceId}/boards`)}>
            Quay lại bảng làm việc
          </Button>
        }
      />
    )
  }

  if (!detail) {
    return (
      <Result
        status="404"
        title="404"
        subTitle="Không tìm thấy thông tin không gian làm việc."
        extra={
          <Button type="primary" onClick={() => navigate('/')}>
            Về trang chủ
          </Button>
        }
      />
    )
  }

  const handleDelete = async () => {
    const success = await remove()
    if (success) {
      navigate('/')
      return true
    }
    return false
  }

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
                onClick={() => navigate(`/workspaces/${workspaceId}/boards`)}
              />
              <div>
                <Typography.Title level={3} style={{ margin: 0, color: '#191919', fontWeight: 700, fontSize: 22, letterSpacing: '-0.02em' }}>
                  Cài đặt không gian làm việc
                </Typography.Title>
                <Typography.Text style={{ fontSize: 13.5, color: '#615d59', display: 'block', marginTop: 2 }}>
                  Quản lý thông tin chung, phân quyền, tích hợp ngoài và AI Clients
                </Typography.Text>
              </div>
            </Flex>

            {activeTab === 'general' && (
              <Button
                type="primary"
                icon={<EditOutlined />}
                style={{ backgroundColor: '#0075de', borderColor: '#0075de', borderRadius: 6, fontWeight: 600 }}
                onClick={() => setModalOpen(true)}
                data-testid="open-settings-modal-btn"
              >
                Chỉnh Sửa Cài Đặt
              </Button>
            )}
          </Flex>
        <Tabs
          activeKey={activeTab}
          onChange={(key) => setActiveTab(key as 'general' | 'integrations' | 'mcp')}
          items={[
            {
              key: 'general',
              label: (
                <Space size={6}>
                  <SettingOutlined />
                  <span>Cài đặt chung</span>
                </Space>
              ),
              children: (
                <Row gutter={[24, 24]}>
                  {/* Quick stats */}
                  <Col xs={24} sm={12}>
                    <Card
                      style={{
                        borderRadius: 10,
                        border: '1px solid rgba(0, 0, 0, 0.09)',
                        borderTop: '3px solid #0075de',
                        backgroundColor: '#ffffff',
                        boxShadow: 'var(--tn-shadow-sm)',
                      }}
                    >
                      <Statistic
                        title="Số thành viên"
                        value={detail.memberCount}
                        prefix={<TeamOutlined style={{ color: '#0075de' }} />}
                      />
                    </Card>
                  </Col>
                  <Col xs={24} sm={12}>
                    <Card
                      style={{
                        borderRadius: 10,
                        border: '1px solid rgba(0, 0, 0, 0.09)',
                        borderTop: '3px solid #4f46e5',
                        backgroundColor: '#ffffff',
                        boxShadow: 'var(--tn-shadow-sm)',
                      }}
                    >
                      <Statistic
                        title="Số bảng Kanban"
                        value={detail.boardCount}
                        prefix={<ProjectOutlined style={{ color: '#4f46e5' }} />}
                      />
                    </Card>
                  </Col>

                  {/* Details Card */}
                  <Col xs={24}>
                    <Card
                      title="Thông tin chung"
                      style={{
                        borderRadius: 10,
                        border: '1px solid rgba(0, 0, 0, 0.09)',
                        boxShadow: 'var(--tn-shadow-sm)',
                      }}
                    >
                      <Descriptions bordered column={{ xs: 1, sm: 2 }}>
                        <Descriptions.Item label="Tên không gian làm việc" span={{ xs: 1, sm: 2 }}>
                          <Typography.Text strong style={{ fontSize: 16 }}>
                            {detail.name}
                          </Typography.Text>
                        </Descriptions.Item>
                        <Descriptions.Item label="Mô tả" span={{ xs: 1, sm: 2 }}>
                          {detail.description || (
                            <Typography.Text type="secondary">Chưa có mô tả</Typography.Text>
                          )}
                        </Descriptions.Item>
                        <Descriptions.Item label="Chủ sở hữu">
                          <Flex align="center" gap={6}>
                            <UserOutlined style={{ color: '#6366f1' }} />
                            <span>{detail.ownerDisplayName}</span>
                          </Flex>
                        </Descriptions.Item>
                        <Descriptions.Item label="Vai trò của bạn">
                          <Tag color="blue">{detail.currentUserRole}</Tag>
                        </Descriptions.Item>
                        <Descriptions.Item label="Ngày tạo">
                          <Flex align="center" gap={6}>
                            <CalendarOutlined />
                            <span>{dayjs(detail.createdAt).format('DD/MM/YYYY HH:mm')}</span>
                          </Flex>
                        </Descriptions.Item>
                        <Descriptions.Item label="Cập nhật lần cuối">
                          <Flex align="center" gap={6}>
                            <CalendarOutlined />
                            <span>{dayjs(detail.updatedAt).format('DD/MM/YYYY HH:mm')}</span>
                          </Flex>
                        </Descriptions.Item>
                      </Descriptions>
                    </Card>
                  </Col>
                </Row>
              ),
            },
            {
              key: 'integrations',
              label: (
                <Space size={6} data-testid="workspace-integrations-tab">
                  <ApiOutlined />
                  <span>Tích hợp </span>
                </Space>
              ),
              children: (
                <Flex vertical gap={24}>
                  {integrationsError && (
                    <Alert
                      type="error"
                      showIcon
                      title="Không thể tải dữ liệu tích hợp"
                      description={integrationsError}
                      style={{ borderRadius: 10 }}
                    />
                  )}
                  <OutboundWebhooksSection
                    endpoints={webhooks}
                    stats={webhookStats}
                    loading={integrationsLoading}
                    onCreate={createWebhook}
                    onUpdate={updateWebhook}
                    onDelete={deleteWebhook}
                    onTest={testWebhook}
                    onFetchDeliveries={fetchWebhookDeliveries}
                  />
                  <GitHubIntegrationSection
                    config={githubIntegration}
                    deliveries={githubDeliveries}
                    boards={boards}
                    oneTimeSecret={oneTimeSecret}
                    loading={integrationsLoading}
                    onSave={saveGitHubIntegration}
                    onRotateSecret={rotateGitHubSecret}
                    onDelete={deleteGitHubIntegration}
                    onRefreshDeliveries={refreshGitHubDeliveries}
                    onDismissSecret={dismissOneTimeSecret}
                  />
                </Flex>
              ),
            },
            {
              key: 'mcp',
              label: (
                <Space size={6} data-testid="workspace-mcp-tab">
                  <RobotOutlined style={{ color: activeTab === 'mcp' ? '#7c3aed' : undefined }} />
                  <span>MCP Server</span>
                </Space>
              ),
              children: <McpServerSection {...mcp} />,
            },
          ]}
        />
        </Flex>
      </Content>

      <WorkspaceSettingsModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        detail={detail}
        members={members}
        isManagerOrAdmin={isManagerOrAdmin}
        isAdminOrOwner={isAdmin || isOwner}
        onSave={save}
        onTransfer={(newOwnerId) => transfer({ newOwnerId })}
        onDelete={handleDelete}
      />
    </Layout>
  )
}
