import React, { useState } from 'react'
import {
  ArrowLeftOutlined,
  BarChartOutlined,
  DownloadOutlined,
  ReloadOutlined,
} from '@ant-design/icons'
import {
  Alert,
  Button,
  Card,
  Flex,
  Layout,
  Result,
  Space,
  Spin,
  Tooltip,
  Typography,
} from 'antd'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useWorkspaceRole } from '../../../shared/hooks/useWorkspaceRole'
import { AppHeader } from '../../../shared/components/AppHeader'
import { useCurrentWorkspace } from '../../../shared/context/WorkspaceContext'
import { BurndownChart } from '../components/BurndownChart'
import { ReportExportDrawer } from '../components/ReportExportDrawer'
import { ReportFilters } from '../components/ReportFilters'
import { ReportSummaryPanel } from '../components/ReportSummaryPanel'
import { VelocityPanel } from '../components/VelocityPanel'
import { useReportProgressSeries } from '../hooks/useReportProgressSeries'
import { useReportSummary } from '../hooks/useReportSummary'

const { Content } = Layout

export const ReportsPage: React.FC = () => {
  const { workspaceId = '' } = useParams<{ workspaceId: string }>()
  const [searchParams, setSearchParams] = useSearchParams()
  const navigate = useNavigate()
  const { workspaceName: contextWorkspaceName } = useCurrentWorkspace()

  const initialBoardId = searchParams.get('boardId') || undefined
  const [selectedBoardId, setSelectedBoardId] = useState<string | undefined>(initialBoardId)
  const [from, setFrom] = useState<string | undefined>(undefined)
  const [to, setTo] = useState<string | undefined>(undefined)

  const { isManagerOrAdmin, loading: checkingRole } = useWorkspaceRole(workspaceId)
  const [exportDrawerOpen, setExportDrawerOpen] = useState<boolean>(false)

  const { report, status, error, reload, setBoard, setRange } = useReportSummary(
    isManagerOrAdmin ? workspaceId : '',
    { boardId: selectedBoardId, from, to }
  )

  /**
   * Chuỗi thời gian cho biểu đồ (Giai đoạn 13 §4).
   *
   * <p>
   * Request **độc lập** với `/reports/summary`: nếu endpoint chuỗi lỗi (hoặc chậm), khối báo cáo đã tải
   * xong vẫn phải hiển thị. Gộp hai thứ vào một trạng thái lỗi sẽ biến một sự cố nhỏ thành cả trang trắng.
   * </p>
   */
  const {
    series,
    status: seriesStatus,
    error: seriesError,
    reload: reloadSeries,
  } = useReportProgressSeries(
    isManagerOrAdmin ? workspaceId : '',
    { boardId: selectedBoardId, from, to }
  )

  const handleFilterChange = (params: { boardId?: string; from?: string; to?: string }) => {
    setSelectedBoardId(params.boardId)
    setFrom(params.from)
    setTo(params.to)

    // Update query params in URL
    const newParams = new URLSearchParams()
    if (params.boardId) newParams.set('boardId', params.boardId)
    setSearchParams(newParams, { replace: true })

    setBoard(params.boardId)
    setRange(params.from, params.to)
  }

  if (checkingRole) {
    return (
      <Flex align="center" justify="center" style={{ minHeight: '100vh', backgroundColor: '#f8fafc' }}>
        <Spin size="large" description="Đang kiểm tra quyền truy cập..." />
      </Flex>
    )
  }

  if (!isManagerOrAdmin) {
    return (
      <Layout style={{ minHeight: '100vh', backgroundColor: '#f8fafc' }}>
        <AppHeader workspaceId={workspaceId} />
        <Content style={{ padding: '60px 24px', maxWidth: 800, margin: '0 auto', width: '100%' }}>
          <Card style={{ borderRadius: 12 }}>
            <Result
              status="403"
              title="403 - Quyền Truy Cập Bị Từ Chối"
              subTitle="Chỉ Quản lý (Manager) hoặc Quản trị viên (Admin) của workspace mới có quyền xem và xuất báo cáo dữ liệu."
              extra={
                <Button type="primary" onClick={() => navigate(`/workspaces/${workspaceId}/boards`)}>
                  Quay lại danh sách bảng
                </Button>
              }
            />
          </Card>
        </Content>
      </Layout>
    )
  }

  return (
    <Layout style={{ minHeight: '100vh', backgroundColor: 'var(--tn-bg-canvas, #f8fafc)' }}>
      {/* App Header */}
      <AppHeader workspaceId={workspaceId} />

      {/* Main Content */}
      <Content className="tn-page-container">
        <Flex vertical gap={20}>
          {/* Top Controls Bar */}
          <Flex justify="space-between" align="flex-end" wrap="wrap" gap={12}>
            <Flex align="center" gap={10}>
              <Button
                type="text"
                icon={<ArrowLeftOutlined style={{ color: '#615d59' }} />}
                onClick={() => navigate(`/workspaces/${workspaceId}/boards`)}
              />
              <div>
                <Typography.Title level={3} style={{ margin: 0, color: '#191919', fontWeight: 700, fontSize: 22, letterSpacing: '-0.02em' }}>
                  <BarChartOutlined style={{ marginRight: 8, color: '#615d59' }} />
                  Báo Cáo & Xuất Dữ Liệu
                </Typography.Title>
                <Typography.Text style={{ fontSize: 13.5, color: '#615d59', display: 'block', marginTop: 2 }}>
                  {report
                    ? `${report.workspaceName} ${report.scope.boardName ? `› ${report.scope.boardName}` : ''}`
                    : (contextWorkspaceName ?? 'Đang tải thông tin không gian làm việc...')}
                </Typography.Text>
              </div>
            </Flex>

            <Space wrap>
              <Tooltip title="Tải lại dữ liệu">
                <Button icon={<ReloadOutlined />} onClick={() => reload()} loading={status === 'loading'} style={{ borderRadius: 6 }} />
              </Tooltip>
              <Button
                type="primary"
                icon={<DownloadOutlined />}
                style={{ backgroundColor: '#0075de', borderColor: '#0075de', borderRadius: 6, fontWeight: 600 }}
                onClick={() => setExportDrawerOpen(true)}
              >
                Xuất Báo Cáo
              </Button>
            </Space>
          </Flex>

          {/* Filters Card */}
          <Card
            styles={{ body: { padding: '14px 18px' } }}
            style={{ borderRadius: 10, border: '1px solid rgba(0, 0, 0, 0.09)', backgroundColor: '#f6f5f4' }}
          >
            <ReportFilters
              workspaceId={workspaceId}
              selectedBoardId={selectedBoardId}
              from={from}
              to={to}
              onChange={handleFilterChange}
              loading={status === 'loading'}
            />
          </Card>

          {/* Content Body */}
          {error ? (
            <Alert
              type="error"
              showIcon
              title="Không thể tải báo cáo"
              description={error}
              action={
                <Button size="small" type="primary" onClick={() => reload()}>
                  Thử lại
                </Button>
              }
            />
          ) : status === 'loading' && !report ? (
            <Flex align="center" justify="center" style={{ minHeight: 300 }}>
              <Spin size="large" description="Đang tổng hợp báo cáo dữ liệu..." />
            </Flex>
          ) : report ? (
            <ReportSummaryPanel report={report} />
          ) : null}

          {/*
            Biểu đồ Burndown + Năng suất (Giai đoạn 13 §4).

            Khối này có trạng thái lỗi RIÊNG: endpoint chuỗi thời gian hỏng thì chỉ hiện `Alert` ở đây,
            phần `ReportSummaryPanel` phía trên vẫn nguyên vẹn. Gộp chung một trạng thái lỗi sẽ biến một
            sự cố nhỏ thành cả trang báo cáo không dùng được.
          */}
          {seriesError ? (
            <Alert
              type="error"
              showIcon
              title="Không thể tải biểu đồ tiến độ"
              description={seriesError}
              action={
                <Button size="small" type="primary" onClick={() => void reloadSeries()}>
                  Thử lại
                </Button>
              }
              data-testid="progress-series-error"
            />
          ) : (
            <Flex vertical gap="large">
              <BurndownChart series={series} loading={seriesStatus === 'loading'} />
              <VelocityPanel series={series} />
            </Flex>
          )}
        </Flex>

        {/* Export Drawer */}
        <ReportExportDrawer
          open={exportDrawerOpen}
          onClose={() => setExportDrawerOpen(false)}
          workspaceId={workspaceId}
          boardId={selectedBoardId}
          from={from}
          to={to}
        />
      </Content>
    </Layout>
  )
}
