import React, { useEffect, useState } from 'react'
import {
  AppstoreOutlined,
  BarChartOutlined,
  CheckCircleOutlined,
  DashboardOutlined,
  PlusOutlined,
  ProjectOutlined,
  RobotOutlined,
  SearchOutlined,
  SettingOutlined,
  TeamOutlined,
  UserOutlined,
} from '@ant-design/icons'
import {
  Avatar,
  Button,
  Card,
  Col,
  Descriptions,
  Empty,
  Flex,
  Layout,
  Row,
  Space,
  Tag,
  Tooltip,
  Typography,
  message,
} from 'antd'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../hooks/useAuth'
import { workspaceApi } from '../../workspace/services/workspaceApi'
import { WorkspaceCreateModal } from '../../workspace/components/WorkspaceCreateModal'
import type { CreateWorkspaceRequest, WorkspaceSummary } from '../../workspace/types/workspace.types'
import { AppHeader } from '../../../shared/components/AppHeader'

const { Content } = Layout

export const DashboardPage: React.FC = () => {
  const { user } = useAuth()
  const navigate = useNavigate()
  const [workspaces, setWorkspaces] = useState<WorkspaceSummary[]>([])
  const [createOpen, setCreateOpen] = useState(false)

  useEffect(() => {
    workspaceApi
      .list()
      .then((list) => {
        if (list && list.length > 0) {
          setWorkspaces(list)
        }
      })
      .catch(() => {})
  }, [])

  const handleCreateWorkspace = async (data: CreateWorkspaceRequest) => {
    try {
      const created = await workspaceApi.create(data)
      setWorkspaces((prev) => [...prev, created])
      message.success(`Đã tạo không gian làm việc "${created.name}"`)
      // Không gian mới hoàn toàn rỗng: đưa người dùng tới trang bảng Kanban, nơi có sẵn
      // empty state "Tạo bảng đầu tiên" — đúng hành động tiếp theo.
      navigate(`/workspaces/${created.id}/boards`)
    } catch (err: unknown) {
      const errorMsg =
        (err as { response?: { data?: { error?: string } } })?.response?.data?.error ??
        'Tạo không gian làm việc thất bại'
      message.error(errorMsg)
      // Ném lại để modal giữ trạng thái mở và người dùng sửa được dữ liệu.
      throw err
    }
  }

  const getGreeting = () => {
    const hour = new Date().getHours()
    if (hour < 12) return 'Chào buổi sáng'
    if (hour < 18) return 'Chào buổi chiều'
    return 'Chào buổi tối'
  }

  return (
    <Layout style={{ minHeight: '100vh', background: '#f8fafc' }}>
      <AppHeader workspaceId={workspaces[0]?.id} />

      <Content style={{ padding: '32px 24px', maxWidth: 1120, margin: '0 auto', width: '100%' }}>
        <Flex vertical gap="large">
          {/* WELCOME HERO COMMAND BANNER (LIGHT MODE) */}
          <div
            style={{
              background: '#ffffff',
              borderRadius: 16,
              padding: '28px 32px',
              border: '1px solid #e2e8f0',
              boxShadow: '0 4px 20px rgba(0, 0, 0, 0.03)',
              position: 'relative',
              overflow: 'hidden',
            }}
          >
            {/* Ambient Background Blur Accent */}
            <div
              style={{
                position: 'absolute',
                top: -50,
                right: -50,
                width: 250,
                height: 250,
                borderRadius: '50%',
                background: 'radial-gradient(circle, rgba(99, 102, 241, 0.1) 0%, transparent 70%)',
                pointerEvents: 'none',
              }}
            />

            <Row gutter={[24, 24]} align="middle" justify="space-between" style={{ position: 'relative', zIndex: 1 }}>
              <Col xs={24} md={16}>
                <Flex align="center" gap={16} wrap="wrap">
                  <Avatar
                    size={56}
                    src={user?.avatarUrl}
                    style={{
                      backgroundColor: '#6366f1',
                      border: '3px solid #e0e7ff',
                      fontSize: 22,
                      fontWeight: 600,
                    }}
                  >
                    {user?.displayName?.[0]?.toUpperCase() ?? 'U'}
                  </Avatar>
                  <div>
                    <Typography.Title level={2} style={{ color: '#0f172a', margin: 0, fontSize: 24, fontWeight: 700 }}>
                      {getGreeting()}, {user?.displayName ?? 'bạn'}! 👋
                    </Typography.Title>
                    <Typography.Paragraph style={{ color: '#64748b', margin: '4px 0 0', fontSize: 14 }}>
                      Chào mừng bạn quay lại Trung tâm Điều phối Workspace TeamNexus.
                    </Typography.Paragraph>
                  </div>
                </Flex>

                <Space size={[8, 8]} wrap style={{ marginTop: 18 }}>
                  <Tag
                    color="geekblue"
                    style={{
                      borderRadius: 12,
                      padding: '2px 10px',
                    }}
                  >
                    <AppstoreOutlined /> {workspaces.length} Không gian làm việc
                  </Tag>
                  <Tag
                    color="purple"
                    style={{
                      borderRadius: 12,
                      padding: '2px 10px',
                    }}
                  >
                    <RobotOutlined /> DeepSeek AI Copilot Sẵn sàng
                  </Tag>
                  <Tag
                    color="success"
                    style={{
                      borderRadius: 12,
                      padding: '2px 10px',
                    }}
                  >
                    <CheckCircleOutlined /> Real-time SignalR Kết nối
                  </Tag>
                </Space>
              </Col>

              <Col xs={24} md={8} style={{ textAlign: 'right' }}>
                <Space wrap>
                  {workspaces.length > 0 && (
                    <Button
                      icon={<SearchOutlined />}
                      onClick={() => navigate(`/workspaces/${workspaces[0].id}/search`)}
                      style={{
                        borderRadius: 8,
                        background: '#f8fafc',
                        color: '#0f172a',
                        borderColor: '#cbd5e1',
                      }}
                    >
                      Tìm tác vụ
                    </Button>
                  )}
                  <Button
                    icon={<UserOutlined />}
                    onClick={() => navigate('/profile')}
                    style={{
                      borderRadius: 8,
                      background: '#f8fafc',
                      color: '#0f172a',
                      borderColor: '#cbd5e1',
                    }}
                  >
                    Hồ sơ
                  </Button>
                </Space>
              </Col>
            </Row>
          </div>

          {/* WORKSPACES GRID SECTION */}
          <Card
            title={
              <Flex align="center" justify="space-between" wrap="wrap" gap={8}>
                <Flex align="center" gap={8}>
                  <div
                    style={{
                      width: 28,
                      height: 28,
                      borderRadius: 6,
                      background: '#ede9fe',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <AppstoreOutlined style={{ color: '#6366f1' }} />
                  </div>
                  <span style={{ fontSize: 16, fontWeight: 600, color: '#0f172a' }}>
                    Workspace của bạn
                  </span>
                </Flex>
                <Space wrap size={8}>
                  <Tag color="indigo" style={{ borderRadius: 10 }}>
                    {workspaces.length} Không gian
                  </Tag>
                  <Button
                    type="primary"
                    icon={<PlusOutlined />}
                    data-testid="create-workspace-btn"
                    onClick={() => setCreateOpen(true)}
                    style={{
                      backgroundColor: '#4f46e5',
                      borderColor: '#4f46e5',
                      borderRadius: 8,
                      fontWeight: 600,
                      boxShadow: '0 2px 6px rgba(79, 70, 229, 0.25)',
                    }}
                  >
                    Tạo không gian làm việc
                  </Button>
                </Space>
              </Flex>
            }
            style={{ borderRadius: 14, boxShadow: '0 4px 16px rgba(0,0,0,0.04)', border: '1px solid #e2e8f0' }}
          >
            <Typography.Paragraph type="secondary" style={{ marginBottom: 20 }}>
              Danh sách các Không gian làm việc mà bạn đang tham gia:
            </Typography.Paragraph>

            {workspaces.length === 0 ? (
              <Empty
                image={Empty.PRESENTED_IMAGE_SIMPLE}
                description="Bạn chưa tham gia Không gian làm việc nào"
              >
                <Button
                  type="primary"
                  icon={<PlusOutlined />}
                  data-testid="create-workspace-empty-btn"
                  onClick={() => setCreateOpen(true)}
                  style={{ backgroundColor: '#4f46e5', marginTop: 12 }}
                >
                  Tạo không gian làm việc
                </Button>
              </Empty>
            ) : (
              <Row gutter={[20, 20]}>
                {workspaces.map((ws) => (
                  <Col xs={24} md={12} key={ws.id}>
                    <Card
                      hoverable
                      style={{
                        borderRadius: 12,
                        border: '1px solid #e2e8f0',
                        background: '#ffffff',
                        boxShadow: '0 2px 8px rgba(0,0,0,0.02)',
                        transition: 'all 0.25s ease',
                      }}
                      styles={{ body: { padding: 20 } }}
                    >
                      <Flex justify="space-between" align="flex-start" gap={8}>
                        <Flex align="center" gap={12}>
                          <div
                            style={{
                              width: 44,
                              height: 44,
                              borderRadius: 10,
                              background: 'linear-gradient(135deg, #e0e7ff 0%, #ede9fe 100%)',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              color: '#4f46e5',
                              fontSize: 18,
                              fontWeight: 700,
                            }}
                          >
                            {ws.name?.[0]?.toUpperCase() ?? 'W'}
                          </div>
                          <div>
                            <Typography.Text strong style={{ fontSize: 16, color: '#0f172a', display: 'block' }}>
                              {ws.name}
                            </Typography.Text>
                            <Space size={4} style={{ marginTop: 2 }}>
                              <Tag color="purple" style={{ margin: 0, borderRadius: 6, fontSize: 11 }}>
                                {ws.role}
                              </Tag>
                              {ws.isOwner && (
                                <Tag color="gold" style={{ margin: 0, borderRadius: 6, fontSize: 11 }}>
                                  Owner
                                </Tag>
                              )}
                            </Space>
                          </div>
                        </Flex>

                        <Space size={4}>
                          <Tooltip title="Cài đặt Workspace">
                            <Button
                              type="text"
                              size="small"
                              aria-label={`Cài đặt ${ws.name}`}
                              icon={<SettingOutlined />}
                              onClick={() => navigate(`/workspaces/${ws.id}/settings`)}
                            />
                          </Tooltip>
                          <Tooltip title="Thành viên">
                            <Button
                              type="text"
                              size="small"
                              aria-label={`Thành viên ${ws.name}`}
                              icon={<TeamOutlined />}
                              onClick={() => navigate(`/workspaces/${ws.id}/members`)}
                            />
                          </Tooltip>
                          <Tooltip title="Báo cáo tiến độ">
                            <Button
                              type="text"
                              size="small"
                              aria-label={`Báo cáo ${ws.name}`}
                              icon={<BarChartOutlined />}
                              onClick={() => navigate(`/workspaces/${ws.id}/reports`)}
                            />
                          </Tooltip>
                        </Space>
                      </Flex>

                      {ws.description && (
                        <Typography.Paragraph
                          type="secondary"
                          ellipsis={{ rows: 2 }}
                          style={{ margin: '14px 0 8px', fontSize: 13, minHeight: 38 }}
                        >
                          {ws.description}
                        </Typography.Paragraph>
                      )}

                      <Flex justify="space-between" align="center" style={{ marginTop: 12, paddingTop: 12, borderTop: '1px solid #f1f5f9' }}>
                        <Flex align="center" gap={6}>
                          <span
                            style={{
                              width: 7,
                              height: 7,
                              borderRadius: '50%',
                              backgroundColor: '#10b981',
                              display: 'inline-block',
                            }}
                          />
                          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                            SignalR & AI Ready
                          </Typography.Text>
                        </Flex>

                        <Space>
                          <Button
                            type="primary"
                            icon={<DashboardOutlined />}
                            style={{
                              backgroundColor: '#4f46e5',
                              borderColor: '#4f46e5',
                              borderRadius: 8,
                              fontWeight: 600,
                              boxShadow: '0 2px 6px rgba(79, 70, 229, 0.25)',
                            }}
                            onClick={() => navigate(`/workspaces/${ws.id}/dashboard`)}
                          >
                            Tổng quan
                          </Button>
                          <Button
                            icon={<ProjectOutlined />}
                            style={{ borderRadius: 8, fontWeight: 500 }}
                            onClick={() => navigate(`/workspaces/${ws.id}/boards`)}
                          >
                            Bảng Kanban
                          </Button>
                        </Space>
                      </Flex>
                    </Card>
                  </Col>
                ))}
              </Row>
            )}
          </Card>

          {/* USER ACCOUNT & HYBRID AI ENGINE SUMMARY CARD */}
          <Card
            title={
              <Flex align="center" justify="space-between" wrap="wrap" gap={8}>
                <Flex align="center" gap={8}>
                  <UserOutlined style={{ color: '#4f46e5' }} />
                  <span>Thông tin Tài khoản & Quyền hạn</span>
                </Flex>
                <Tag
                  style={{
                    margin: 0,
                    borderRadius: 999,
                    fontSize: 11,
                    fontWeight: 600,
                    color: '#7c3aed',
                    backgroundColor: '#f5f3ff',
                    borderColor: '#ddd6fe',
                    fontFamily: "'JetBrains Mono', monospace",
                  }}
                >
                  Jev 1.13 Sys-1 + DeepSeek Sys-2
                </Tag>
              </Flex>
            }
            style={{ borderRadius: 14, boxShadow: '0 4px 16px rgba(0,0,0,0.03)', border: '1px solid #e2e8f0' }}
          >
            <Descriptions
              column={{ xs: 1, sm: 3 }}
              bordered
              size="small"
              style={{ borderRadius: 8, overflow: 'hidden' }}
            >
              <Descriptions.Item label="Tên hiển thị">
                <Typography.Text strong>{user?.displayName ?? 'Chưa cập nhật'}</Typography.Text>
              </Descriptions.Item>
              <Descriptions.Item label="Email">
                <Typography.Text copyable>{user?.email}</Typography.Text>
              </Descriptions.Item>
              <Descriptions.Item label="Vai trò hệ thống">
                {user?.roles && user.roles.length > 0 ? (
                  user.roles.map((role) => (
                    <Tag
                      color={role === 'Admin' ? 'red' : role === 'Manager' ? 'gold' : 'blue'}
                      key={role}
                      style={{ borderRadius: 6 }}
                    >
                      {role}
                    </Tag>
                  ))
                ) : (
                  <Tag style={{ borderRadius: 6 }}>User</Tag>
                )}
              </Descriptions.Item>
            </Descriptions>
          </Card>
        </Flex>
      </Content>

      <WorkspaceCreateModal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onSubmit={handleCreateWorkspace}
      />
    </Layout>
  )
}
