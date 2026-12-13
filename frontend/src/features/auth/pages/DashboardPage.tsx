import React, { useCallback, useEffect, useState } from 'react'
import {
  BarChartOutlined,
  BellOutlined,
  BranchesOutlined,
  DashboardOutlined,
  DatabaseOutlined,
  MessageOutlined,
  PlusOutlined,
  ProjectOutlined,
  RightOutlined,
  RobotOutlined,
  SearchOutlined,
  SettingOutlined,
  TeamOutlined,
  UserOutlined,
} from '@ant-design/icons'
import {
  Button,
  Col,
  Empty,
  Flex,
  Layout,
  Row,
  Space,
  Tooltip,
  Typography,
  message,
} from 'antd'
import dayjs from 'dayjs'
import relativeTime from 'dayjs/plugin/relativeTime'
import 'dayjs/locale/vi'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../hooks/useAuth'
import { workspaceApi } from '../../workspace/services/workspaceApi'
import { WorkspaceCreateModal } from '../../workspace/components/WorkspaceCreateModal'
import type { CreateWorkspaceRequest, WorkspaceSummary } from '../../workspace/types/workspace.types'
import { notificationApi } from '../../ai/services/notificationApi'
import type { NotificationResponse } from '../../ai/types/notification.types'
import { NotificationDrawer } from '../../ai/components/NotificationDrawer'
import { GlobalAiAssistantHost } from '../../ai/components/unified/GlobalAiAssistantHost'
import { AppHeader } from '../../../shared/components/AppHeader'

dayjs.extend(relativeTime)
dayjs.locale('vi')

const { Content } = Layout

export const DashboardPage: React.FC = () => {
  const { user } = useAuth()
  const navigate = useNavigate()
  const [workspaces, setWorkspaces] = useState<WorkspaceSummary[]>([])
  const [createOpen, setCreateOpen] = useState(false)

  const [recentNotifications, setRecentNotifications] = useState<NotificationResponse[]>([])
  const [unreadCount, setUnreadCount] = useState<number>(0)
  const [notificationDrawerOpen, setNotificationDrawerOpen] = useState(false)

  const loadNotifications = useCallback(() => {
    notificationApi
      .listNotifications({ isRead: false, take: 4 })
      .then((res) => {
        if (res && Array.isArray(res.items)) {
          setRecentNotifications(res.items)
          setUnreadCount(res.unreadCount ?? res.items.length)
        }
      })
      .catch(() => {
        // Fail-soft: keep Home Hub clean even if notifications fail to load
      })
  }, [])

  useEffect(() => {
    workspaceApi
      .list()
      .then((list) => {
        if (list && list.length > 0) {
          setWorkspaces(list)
        }
      })
      .catch(() => {})

    loadNotifications()
  }, [loadNotifications])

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

  const primaryWorkspaceId = workspaces[0]?.id

  return (
    <Layout style={{ minHeight: '100vh', background: '#ffffff' }}>
      <AppHeader workspaceId={primaryWorkspaceId} />

      <div style={{ display: 'flex', flex: 1, minHeight: 0, alignItems: 'flex-start' }}>
        <Content style={{ flex: 1, minWidth: 0, padding: '36px 24px 56px', maxWidth: 960, margin: '0 auto', width: '100%' }}>
        <Flex vertical gap={28}>
          {/* Flat Calm Page Header */}
          <Flex justify="space-between" align="flex-end" wrap="wrap" gap={16}>
            <div>
              <Typography.Title
                level={2}
                style={{
                  color: '#191919',
                  margin: 0,
                  fontSize: 26,
                  fontWeight: 700,
                  letterSpacing: '-0.025em',
                }}
              >
                {getGreeting()}, <span>{user?.displayName ?? 'bạn'}</span>
              </Typography.Title>
              <Typography.Text style={{ color: '#615d59', fontSize: 14, display: 'block', marginTop: 4 }}>
                Chọn không gian làm việc để tiếp tục hoặc tạo không gian mới.
              </Typography.Text>
            </div>

            <Button
              type="primary"
              icon={<PlusOutlined />}
              data-testid="create-workspace-btn"
              onClick={() => setCreateOpen(true)}
              style={{
                backgroundColor: '#0075de',
                borderColor: '#0075de',
                borderRadius: 6,
                fontWeight: 600,
              }}
            >
              Tạo không gian làm việc
            </Button>
          </Flex>

          {/* Workspaces Grid */}
          {workspaces.length === 0 ? (
            <div
              style={{
                borderRadius: 10,
                border: '1px solid rgba(0, 0, 0, 0.09)',
                background: '#f6f5f4',
                padding: '48px 24px',
                textAlign: 'center',
              }}
            >
              <Empty
                image={Empty.PRESENTED_IMAGE_SIMPLE}
                description="Bạn chưa tham gia Không gian làm việc nào"
              >
                <Button
                  type="primary"
                  icon={<PlusOutlined />}
                  data-testid="create-workspace-empty-btn"
                  onClick={() => setCreateOpen(true)}
                  style={{ backgroundColor: '#0075de', borderColor: '#0075de', marginTop: 12 }}
                >
                  Tạo không gian làm việc
                </Button>
              </Empty>
            </div>
          ) : (
            <Row gutter={[16, 16]}>
              {workspaces.map((ws) => (
                <Col xs={24} md={12} key={ws.id}>
                  <div
                    className="tn-card-calm tn-card-calm-interactive"
                    style={{
                      padding: '20px',
                      height: '100%',
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'space-between',
                      gap: 16,
                    }}
                  >
                    <div>
                      <Flex justify="space-between" align="flex-start" gap={8}>
                        <Flex align="center" gap={12} style={{ minWidth: 0 }}>
                          <div
                            style={{
                              width: 40,
                              height: 40,
                              borderRadius: 8,
                              backgroundColor: '#f6f5f4',
                              border: '1px solid rgba(0, 0, 0, 0.08)',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              color: '#191919',
                              fontSize: 16,
                              fontWeight: 700,
                              flexShrink: 0,
                            }}
                          >
                            {ws.name?.[0]?.toUpperCase() ?? 'W'}
                          </div>
                          <div style={{ minWidth: 0 }}>
                            <Typography.Text
                              strong
                              ellipsis
                              style={{ fontSize: 15.5, color: '#191919', display: 'block' }}
                            >
                              {ws.name}
                            </Typography.Text>
                            <Typography.Text style={{ fontSize: 12, color: '#9b9a97' }}>
                              {ws.role}
                              {ws.isOwner ? ' · Owner' : ''}
                            </Typography.Text>
                          </div>
                        </Flex>

                        <Space size={2} style={{ flexShrink: 0 }}>
                          <Tooltip title="Cài đặt Workspace">
                            <Button
                              type="text"
                              size="small"
                              aria-label={`Cài đặt ${ws.name}`}
                              icon={<SettingOutlined style={{ color: '#615d59' }} />}
                              onClick={() => navigate(`/workspaces/${ws.id}/settings`)}
                            />
                          </Tooltip>
                          <Tooltip title="Thành viên">
                            <Button
                              type="text"
                              size="small"
                              aria-label={`Thành viên ${ws.name}`}
                              icon={<TeamOutlined style={{ color: '#615d59' }} />}
                              onClick={() => navigate(`/workspaces/${ws.id}/members`)}
                            />
                          </Tooltip>
                          <Tooltip title="Báo cáo tiến độ">
                            <Button
                              type="text"
                              size="small"
                              aria-label={`Báo cáo ${ws.name}`}
                              icon={<BarChartOutlined style={{ color: '#615d59' }} />}
                              onClick={() => navigate(`/workspaces/${ws.id}/reports`)}
                            />
                          </Tooltip>
                        </Space>
                      </Flex>

                      {ws.description && (
                        <Typography.Paragraph
                          ellipsis={{ rows: 2 }}
                          style={{
                            margin: '12px 0 0',
                            fontSize: 13.5,
                            color: '#615d59',
                            lineHeight: 1.5,
                          }}
                        >
                          {ws.description}
                        </Typography.Paragraph>
                      )}
                    </div>

                    <Flex
                      justify="flex-end"
                      align="center"
                      gap={8}
                      style={{ paddingTop: 12, borderTop: '1px solid rgba(0, 0, 0, 0.06)' }}
                    >
                      <Button
                        icon={<ProjectOutlined />}
                        style={{
                          borderRadius: 6,
                          fontWeight: 500,
                          color: '#191919',
                          borderColor: 'rgba(0, 0, 0, 0.12)',
                        }}
                        onClick={() => navigate(`/workspaces/${ws.id}/boards`)}
                      >
                        Bảng Kanban
                      </Button>
                      <Button
                        type="primary"
                        icon={<DashboardOutlined />}
                        style={{
                          backgroundColor: '#0075de',
                          borderColor: '#0075de',
                          borderRadius: 6,
                          fontWeight: 600,
                        }}
                        onClick={() => navigate(`/workspaces/${ws.id}/dashboard`)}
                      >
                        Tổng quan
                      </Button>
                    </Flex>
                  </div>
                </Col>
              ))}
            </Row>
          )}

          {/* 1. Quick Actions Strip */}
          <div data-testid="home-quick-actions">
            <Typography.Text
              strong
              style={{ fontSize: 12.5, color: '#9b9a97', display: 'block', marginBottom: 10 }}
            >
              Truy cập nhanh
            </Typography.Text>
            <Row gutter={[12, 12]}>
              <Col xs={24} sm={8}>
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => {
                    if (primaryWorkspaceId) {
                      navigate(`/workspaces/${primaryWorkspaceId}/search`)
                    } else {
                      setCreateOpen(true)
                    }
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault()
                      if (primaryWorkspaceId) {
                        navigate(`/workspaces/${primaryWorkspaceId}/search`)
                      } else {
                        setCreateOpen(true)
                      }
                    }
                  }}
                  className="tn-card-calm tn-card-calm-interactive"
                  style={{
                    padding: '12px 14px',
                    backgroundColor: '#f6f5f4',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 10,
                  }}
                >
                  <Flex align="center" gap={10} style={{ minWidth: 0 }}>
                    <SearchOutlined style={{ color: '#0075de', fontSize: 15, flexShrink: 0 }} />
                    <div style={{ minWidth: 0 }}>
                      <Typography.Text strong style={{ fontSize: 13.5, color: '#191919', display: 'block' }}>
                        Tìm thẻ nhanh
                      </Typography.Text>
                      <Typography.Text style={{ fontSize: 12, color: '#615d59' }}>
                        Lọc xuyên bảng · Ctrl+K
                      </Typography.Text>
                    </div>
                  </Flex>
                  <RightOutlined style={{ fontSize: 11, color: '#9b9a97' }} />
                </div>
              </Col>

              <Col xs={24} sm={8}>
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => navigate('/profile')}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault()
                      navigate('/profile')
                    }
                  }}
                  className="tn-card-calm tn-card-calm-interactive"
                  style={{
                    padding: '12px 14px',
                    backgroundColor: '#f6f5f4',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 10,
                  }}
                >
                  <Flex align="center" gap={10} style={{ minWidth: 0 }}>
                    <UserOutlined style={{ color: '#191919', fontSize: 15, flexShrink: 0 }} />
                    <div style={{ minWidth: 0 }}>
                      <Typography.Text strong style={{ fontSize: 13.5, color: '#191919', display: 'block' }}>
                        Hồ sơ & Email tóm tắt
                      </Typography.Text>
                      <Typography.Text style={{ fontSize: 12, color: '#615d59' }}>
                        Cập nhật tên & lịch nhận tin
                      </Typography.Text>
                    </div>
                  </Flex>
                  <RightOutlined style={{ fontSize: 11, color: '#9b9a97' }} />
                </div>
              </Col>

              <Col xs={24} sm={8}>
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => {
                    if (primaryWorkspaceId) {
                      navigate(`/workspaces/${primaryWorkspaceId}/knowledge`)
                    } else {
                      setCreateOpen(true)
                    }
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault()
                      if (primaryWorkspaceId) {
                        navigate(`/workspaces/${primaryWorkspaceId}/knowledge`)
                      } else {
                        setCreateOpen(true)
                      }
                    }
                  }}
                  className="tn-card-calm tn-card-calm-interactive"
                  style={{
                    padding: '12px 14px',
                    backgroundColor: '#f6f5f4',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 10,
                  }}
                >
                  <Flex align="center" gap={10} style={{ minWidth: 0 }}>
                    <DatabaseOutlined style={{ color: '#191919', fontSize: 15, flexShrink: 0 }} />
                    <div style={{ minWidth: 0 }}>
                      <Typography.Text strong style={{ fontSize: 13.5, color: '#191919', display: 'block' }}>
                        Kho tri thức nhóm
                      </Typography.Text>
                      <Typography.Text style={{ fontSize: 12, color: '#615d59' }}>
                        Tài liệu tham chiếu cho AI
                      </Typography.Text>
                    </div>
                  </Flex>
                  <RightOutlined style={{ fontSize: 11, color: '#9b9a97' }} />
                </div>
              </Col>
            </Row>
          </div>

          {/* 2. Recent Unread Notifications */}
          <div
            data-testid="home-recent-notifications"
            className="tn-card-calm"
            style={{ padding: '16px 20px' }}
          >
            <Flex justify="space-between" align="center" style={{ marginBottom: recentNotifications.length > 0 ? 10 : 4 }}>
              <Flex align="center" gap={8}>
                <BellOutlined style={{ color: '#615d59', fontSize: 14 }} />
                <Typography.Text strong style={{ fontSize: 14, color: '#191919' }}>
                  Thông báo mới nhất
                </Typography.Text>
                {unreadCount > 0 && (
                  <span
                    style={{
                      fontSize: 11,
                      fontWeight: 600,
                      padding: '1px 7px',
                      borderRadius: 9999,
                      backgroundColor: '#f2f9ff',
                      color: '#0075de',
                      border: '1px solid #cde4fc',
                    }}
                  >
                    {unreadCount} chưa đọc
                  </span>
                )}
              </Flex>

              <Button
                type="link"
                size="small"
                onClick={() => setNotificationDrawerOpen(true)}
                style={{ padding: 0, fontWeight: 500, color: '#0075de', fontSize: 12.5 }}
              >
                Mở tất cả
              </Button>
            </Flex>

            {recentNotifications.length === 0 ? (
              <Typography.Text style={{ fontSize: 13, color: '#9b9a97' }}>
                Bạn đã xem hết tất cả thông báo.
              </Typography.Text>
            ) : (
              <Flex vertical>
                {recentNotifications.slice(0, 4).map((item, index) => (
                  <div
                    key={item.id}
                    onClick={() => setNotificationDrawerOpen(true)}
                    className="tn-sidebar-item"
                    style={{
                      padding: '8px 8px',
                      justifyContent: 'space-between',
                      gap: 12,
                      borderBottom:
                        index < Math.min(recentNotifications.length, 4) - 1
                          ? '1px solid rgba(0, 0, 0, 0.05)'
                          : 'none',
                    }}
                  >
                    <Typography.Text ellipsis style={{ fontSize: 13, color: '#191919', flex: 1 }}>
                      {item.title}
                    </Typography.Text>
                    <Typography.Text style={{ fontSize: 11.5, color: '#9b9a97', flexShrink: 0 }}>
                      {dayjs(item.createdAt).fromNow()}
                    </Typography.Text>
                  </div>
                ))}
              </Flex>
            )}
          </div>

          {/* 3. Getting Started / Tips */}
          <div data-testid="home-getting-started">
            <Typography.Text
              strong
              style={{ fontSize: 12.5, color: '#9b9a97', display: 'block', marginBottom: 10 }}
            >
              Bắt đầu nhanh với TeamNexus
            </Typography.Text>
            <Row gutter={[12, 12]}>
              <Col xs={24} md={8}>
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => {
                    if (primaryWorkspaceId) {
                      navigate(`/workspaces/${primaryWorkspaceId}/boards`)
                    } else {
                      setCreateOpen(true)
                    }
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault()
                      if (primaryWorkspaceId) {
                        navigate(`/workspaces/${primaryWorkspaceId}/boards`)
                      } else {
                        setCreateOpen(true)
                      }
                    }
                  }}
                  className="tn-card-calm tn-card-calm-interactive"
                  style={{ padding: '16px', height: '100%', backgroundColor: '#f6f5f4', cursor: 'pointer' }}
                >
                  <RobotOutlined style={{ color: '#0075de', fontSize: 16, marginBottom: 8 }} />
                  <Typography.Text strong style={{ fontSize: 13.5, color: '#191919', display: 'block', marginBottom: 4 }}>
                    Tạo bảng tự động bằng AI
                  </Typography.Text>
                  <Typography.Text style={{ fontSize: 12.5, color: '#615d59', lineHeight: 1.5 }}>
                    Nhập mô tả mục tiêu dự án để AI dựng sẵn các cột trạng thái và danh sách công việc khởi đầu.
                  </Typography.Text>
                </div>
              </Col>

              <Col xs={24} md={8}>
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => {
                    if (primaryWorkspaceId) {
                      navigate(`/workspaces/${primaryWorkspaceId}/boards`)
                    } else {
                      setCreateOpen(true)
                    }
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault()
                      if (primaryWorkspaceId) {
                        navigate(`/workspaces/${primaryWorkspaceId}/boards`)
                      } else {
                        setCreateOpen(true)
                      }
                    }
                  }}
                  className="tn-card-calm tn-card-calm-interactive"
                  style={{ padding: '16px', height: '100%', backgroundColor: '#f6f5f4', cursor: 'pointer' }}
                >
                  <MessageOutlined style={{ color: '#0075de', fontSize: 16, marginBottom: 8 }} />
                  <Typography.Text strong style={{ fontSize: 13.5, color: '#191919', display: 'block', marginBottom: 4 }}>
                    Kéo thẻ vào AI Agent Chat
                  </Typography.Text>
                  <Typography.Text style={{ fontSize: 12.5, color: '#615d59', lineHeight: 1.5 }}>
                    Đính kèm tối đa 8 thẻ vào khung chat ngay trên bảng để phân tích, tách việc và gửi đề xuất duyệt.
                  </Typography.Text>
                </div>
              </Col>

              <Col xs={24} md={8}>
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => {
                    if (primaryWorkspaceId) {
                      navigate(`/workspaces/${primaryWorkspaceId}/settings`)
                    } else {
                      setCreateOpen(true)
                    }
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault()
                      if (primaryWorkspaceId) {
                        navigate(`/workspaces/${primaryWorkspaceId}/settings`)
                      } else {
                        setCreateOpen(true)
                      }
                    }
                  }}
                  className="tn-card-calm tn-card-calm-interactive"
                  style={{ padding: '16px', height: '100%', backgroundColor: '#f6f5f4', cursor: 'pointer' }}
                >
                  <BranchesOutlined style={{ color: '#0075de', fontSize: 16, marginBottom: 8 }} />
                  <Typography.Text strong style={{ fontSize: 13.5, color: '#191919', display: 'block', marginBottom: 4 }}>
                    Tự động hóa với GitHub PR
                  </Typography.Text>
                  <Typography.Text style={{ fontSize: 12.5, color: '#615d59', lineHeight: 1.5 }}>
                    Gắn mã TN-123 vào tiêu đề PR để thẻ tự chuyển cột khi duyệt hoặc merge, hoàn tác bất cứ lúc nào.
                  </Typography.Text>
                </div>
              </Col>
            </Row>
          </div>
        </Flex>
        </Content>

        <GlobalAiAssistantHost mode="global" />
      </div>

      <WorkspaceCreateModal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onSubmit={handleCreateWorkspace}
      />

      <NotificationDrawer
        open={notificationDrawerOpen}
        onClose={() => {
          setNotificationDrawerOpen(false)
          loadNotifications()
        }}
        workspaceId={primaryWorkspaceId}
      />
    </Layout>
  )
}
