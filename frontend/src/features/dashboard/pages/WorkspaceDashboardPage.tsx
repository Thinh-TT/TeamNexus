import React from 'react'
import {
  ProjectOutlined,
  ReloadOutlined,
} from '@ant-design/icons'
import {
  Button,
  Col,
  Flex,
  Layout,
  Result,
  Row,
  Space,
  Spin,
  Tooltip,
  Typography,
} from 'antd'
import { useNavigate, useParams } from 'react-router-dom'
import { AppHeader } from '../../../shared/components/AppHeader'
import { useDashboard } from '../hooks/useDashboard'
import { MyTasksPanel } from '../components/MyTasksPanel'
import { ObserverAlertsPanel } from '../components/ObserverAlertsPanel'
import { BoardSummaryPanel } from '../components/BoardSummaryPanel'
import { RecentActivityPanel } from '../components/RecentActivityPanel'
import { ProjectHealthGauge } from '../components/ProjectHealthGauge'

const { Content } = Layout

export const WorkspaceDashboardPage: React.FC = () => {
  const { workspaceId } = useParams<{ workspaceId: string }>()
  const navigate = useNavigate()

  const { dashboard, status, error, httpStatus, reload } = useDashboard(workspaceId ?? '')

  if (!workspaceId) {
    return (
      <Layout style={{ minHeight: '100vh', backgroundColor: 'var(--tn-bg-canvas, #f8fafc)' }}>
        <AppHeader />
        <Content style={{ padding: '48px 24px', maxWidth: 800, margin: '0 auto', width: '100%' }}>
          <Result
            status="error"
            title="Lỗi đường dẫn"
            subTitle="Mã workspace không hợp lệ hoặc thiếu trong đường dẫn URL"
            extra={
              <Button type="primary" onClick={() => navigate('/')}>
                Về trang chủ
              </Button>
            }
          />
        </Content>
      </Layout>
    )
  }

  return (
    <Layout style={{ minHeight: '100vh', backgroundColor: 'var(--tn-bg-canvas, #f8fafc)' }}>
      <AppHeader workspaceId={workspaceId} />

      <Content className="tn-page-container">
        {status === 'loading' ? (
          <Flex align="center" justify="center" style={{ height: 350 }}>
            <Spin size="large" description="Đang tải dữ liệu tổng quan..." />
          </Flex>
        ) : status === 'error' ? (
          <Result
            status={httpStatus === 404 ? '404' : 'error'}
            title={httpStatus === 404 ? '404' : 'Lỗi tải dữ liệu'}
            subTitle={
              httpStatus === 404
                ? 'Không tìm thấy workspace hoặc bạn không phải là thành viên.'
                : error || 'Không thể tải thông tin tổng quan workspace.'
            }
            extra={
              <Space>
                <Button type="primary" onClick={() => navigate('/')}>
                  Về trang chủ
                </Button>
                {httpStatus !== 404 && (
                  <Button icon={<ReloadOutlined />} onClick={reload}>
                    Thử lại
                  </Button>
                )}
              </Space>
            }
          />
        ) : dashboard ? (
          <Flex vertical gap={24}>
            {/* Flat Calm Page Header */}
            <Flex justify="space-between" align="flex-end" wrap="wrap" gap={12}>
              <div>
                <Typography.Title
                  level={3}
                  style={{
                    margin: 0,
                    color: '#191919',
                    fontWeight: 700,
                    fontSize: 22,
                    letterSpacing: '-0.02em',
                  }}
                >
                  Tổng Quan Workspace: {dashboard.workspaceName}
                </Typography.Title>
                <Typography.Text style={{ fontSize: 13.5, color: '#615d59', display: 'block', marginTop: 2 }}>
                  Theo dõi tiến độ, cảnh báo rủi ro và công việc được giao cho bạn
                </Typography.Text>
              </div>

              <Space size={8}>
                <Tooltip title="Làm mới">
                  <Button
                    icon={<ReloadOutlined />}
                    onClick={reload}
                    data-testid="dashboard-reload-btn"
                    style={{ borderRadius: 6 }}
                  >
                    Làm mới
                  </Button>
                </Tooltip>
                <Button
                  type="primary"
                  icon={<ProjectOutlined />}
                  style={{
                    backgroundColor: '#0075de',
                    borderColor: '#0075de',
                    borderRadius: 6,
                    fontWeight: 600,
                  }}
                  onClick={() => navigate(`/workspaces/${workspaceId}/boards`)}
                >
                  Xem Bảng Kanban
                </Button>
              </Space>
            </Flex>

            {/* Balanced KPI Strip + Project Health Gauge */}
            <Row gutter={[16, 16]} align="stretch">
              <Col xs={24} xl={17}>
                <div
                  style={{
                    height: '100%',
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))',
                    gap: 12,
                    alignContent: 'stretch',
                  }}
                >
                  <div
                    className="tn-metric-cell"
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'center',
                      padding: '14px 16px',
                      borderTop: '3px solid #64748b',
                      boxShadow: '0 1px 3px rgba(15, 23, 42, 0.05)',
                    }}
                  >
                    <Typography.Text style={{ fontSize: 12, fontWeight: 500, color: '#615d59' }}>
                      Tổng số thẻ
                    </Typography.Text>
                    <div style={{ fontSize: 24, fontWeight: 700, color: '#191919', lineHeight: 1.2, margin: '6px 0 4px' }}>
                      {dashboard.summary.totalTasks}
                    </div>
                    <Typography.Text style={{ fontSize: 11.5, color: '#9b9a97' }}>
                      Trên {dashboard.boards.length} bảng công việc
                    </Typography.Text>
                  </div>

                  <div
                    className="tn-metric-cell"
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'center',
                      padding: '14px 16px',
                      borderTop: '3px solid #1aae39',
                      boxShadow: '0 1px 3px rgba(15, 23, 42, 0.05)',
                    }}
                  >
                    <Typography.Text style={{ fontSize: 12, fontWeight: 500, color: '#615d59' }}>
                      Thẻ đã hoàn thành
                    </Typography.Text>
                    <div style={{ fontSize: 24, fontWeight: 700, color: '#1aae39', lineHeight: 1.2, margin: '6px 0 4px' }}>
                      {dashboard.summary.doneTasks}
                    </div>
                    <Typography.Text style={{ fontSize: 11.5, color: '#9b9a97' }}>
                      {dashboard.summary.totalTasks > 0
                        ? `${Math.round((dashboard.summary.doneTasks / dashboard.summary.totalTasks) * 100)}% tổng số thẻ`
                        : 'Chưa có thẻ hoàn thành'}
                    </Typography.Text>
                  </div>

                  <div
                    className="tn-metric-cell"
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'center',
                      padding: '14px 16px',
                      borderTop: '3px solid #4f46e5',
                      boxShadow: '0 1px 3px rgba(15, 23, 42, 0.05)',
                    }}
                  >
                    <Typography.Text style={{ fontSize: 12, fontWeight: 500, color: '#615d59' }}>
                      Thẻ đang mở
                    </Typography.Text>
                    <div style={{ fontSize: 24, fontWeight: 700, color: '#191919', lineHeight: 1.2, margin: '6px 0 4px' }}>
                      {dashboard.summary.openTasks}
                    </div>
                    <Typography.Text style={{ fontSize: 11.5, color: '#9b9a97' }}>
                      Đang triển khai & chờ xử lý
                    </Typography.Text>
                  </div>

                  <div
                    className="tn-metric-cell"
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'center',
                      padding: '14px 16px',
                      backgroundColor: dashboard.summary.overdueTasks > 0 ? '#fdf2f2' : '#ffffff',
                      borderColor: dashboard.summary.overdueTasks > 0 ? '#f5c6c2' : 'rgba(0, 0, 0, 0.09)',
                      borderTop: `3px solid ${dashboard.summary.overdueTasks > 0 ? '#c9372c' : '#cbd5e1'}`,
                      boxShadow: '0 1px 3px rgba(15, 23, 42, 0.05)',
                    }}
                  >
                    <Typography.Text style={{ fontSize: 12, fontWeight: 500, color: '#615d59' }}>
                      Thẻ quá hạn
                    </Typography.Text>
                    <div
                      style={{
                        fontSize: 24,
                        fontWeight: 700,
                        color: dashboard.summary.overdueTasks > 0 ? '#c9372c' : '#191919',
                        lineHeight: 1.2,
                        margin: '6px 0 4px',
                      }}
                    >
                      {dashboard.summary.overdueTasks}
                    </div>
                    <Typography.Text style={{ fontSize: 11.5, color: dashboard.summary.overdueTasks > 0 ? '#c9372c' : '#9b9a97' }}>
                      {dashboard.summary.overdueTasks > 0 ? 'Cần ưu tiên xử lý ngay' : 'Không có thẻ trễ hạn'}
                    </Typography.Text>
                  </div>

                  <div
                    className="tn-metric-cell"
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'center',
                      padding: '14px 16px',
                      borderTop: '3px solid #0075de',
                      boxShadow: '0 1px 3px rgba(15, 23, 42, 0.05)',
                    }}
                  >
                    <Typography.Text style={{ fontSize: 12, fontWeight: 500, color: '#615d59' }}>
                      Thẻ mở của tôi
                    </Typography.Text>
                    <div style={{ fontSize: 24, fontWeight: 700, color: '#0075de', lineHeight: 1.2, margin: '6px 0 4px' }}>
                      {dashboard.summary.myOpenTasks}
                    </div>
                    <Typography.Text style={{ fontSize: 11.5, color: '#9b9a97' }}>
                      Đang được giao cho bạn
                    </Typography.Text>
                  </div>
                </div>
              </Col>
              <Col xs={24} xl={7}>
                <ProjectHealthGauge health={dashboard.health} />
              </Col>
            </Row>

            {/* Upper Row: My Tasks (left) + Observer Alerts (right) */}
            <Row gutter={[16, 16]}>
              <Col xs={24} lg={15}>
                <MyTasksPanel
                  workspaceId={workspaceId}
                  myTasks={dashboard.myTasks}
                  myOpenTasks={dashboard.summary.myOpenTasks}
                />
              </Col>
              <Col xs={24} lg={9}>
                <ObserverAlertsPanel workspaceId={workspaceId} />
              </Col>
            </Row>

            {/* Lower Row: Board Summary (left) + Recent Activity (right) */}
            <Row gutter={[16, 16]}>
              <Col xs={24} lg={14}>
                <BoardSummaryPanel
                  workspaceId={workspaceId}
                  boards={dashboard.boards}
                  boardsTruncated={dashboard.boardsTruncated}
                />
              </Col>
              <Col xs={24} lg={10}>
                <RecentActivityPanel
                  workspaceId={workspaceId}
                  activities={dashboard.recentActivities}
                />
              </Col>
            </Row>
          </Flex>
        ) : null}
      </Content>
    </Layout>
  )
}
