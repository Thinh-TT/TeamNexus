import React, { useEffect, useMemo, useState } from 'react'
import {
  ArrowLeftOutlined,
  FilterOutlined,
  HistoryOutlined,
  ReloadOutlined,
} from '@ant-design/icons'
import {
  Button,
  Card,
  Empty,
  Flex,
  Layout,
  Result,
  Segmented,
  Select,
  Space,
  Spin,
  Typography,
} from 'antd'
import { useNavigate, useParams } from 'react-router-dom'
import { useWorkspaceRole } from '../../../shared/hooks/useWorkspaceRole'
import { boardApi } from '../../board/services/boardApi'
import type { BoardResponse } from '../../board/types/board.types'
import { ActivityFeedItem } from '../components/ActivityFeedItem'
import { useWorkspaceActivity } from '../hooks/useWorkspaceActivity'
import { AppHeader } from '../../../shared/components/AppHeader'

const { Content } = Layout

export const WorkspaceActivityPage: React.FC = () => {
  const { workspaceId = '' } = useParams<{ workspaceId: string }>()
  const navigate = useNavigate()

  const { isManagerOrAdmin, loading: roleLoading } = useWorkspaceRole(workspaceId)

  // Filter state
  const [entityFilter, setEntityFilter] = useState<string>('ALL')
  const [selectedBoardId, setSelectedBoardId] = useState<string | undefined>(undefined)

  // Boards list for filter dropdown
  const [boards, setBoards] = useState<BoardResponse[]>([])

  useEffect(() => {
    if (!workspaceId) return
    boardApi
      .getBoards(workspaceId)
      .then(setBoards)
      .catch(() => {})
  }, [workspaceId])

  const filterParams = useMemo(
    () => ({
      entityType: entityFilter === 'ALL' ? undefined : entityFilter,
      boardId: selectedBoardId,
    }),
    [entityFilter, selectedBoardId]
  )

  const {
    items,
    hasMore,
    loading: activityLoading,
    loadingMore,
    loadMore,
    reload,
  } = useWorkspaceActivity(workspaceId, filterParams)

  if (roleLoading) {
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
        subTitle="Bạn không có quyền xem nhật ký hoạt động. Chỉ Manager hoặc Admin mới có quyền truy cập."
        extra={
          <Button type="primary" onClick={() => navigate(`/workspaces/${workspaceId}/boards`)}>
            Quay lại bảng làm việc
          </Button>
        }
      />
    )
  }

  const boardNameMap = new Map(boards.map((b) => [b.id, b.name]))

  return (
    <Layout style={{ minHeight: '100vh', backgroundColor: 'var(--tn-bg-canvas, #f8fafc)' }}>
      <AppHeader workspaceId={workspaceId} />

      <Content className="tn-page-container" style={{ maxWidth: 920 }}>
        <Flex vertical gap={20}>
          <Flex justify="space-between" align="flex-end" wrap="wrap" gap={12}>
            <Flex align="center" gap={10}>
              <Button
                type="text"
                icon={<ArrowLeftOutlined style={{ color: '#615d59' }} />}
                aria-label="Quay lại"
                data-testid="back-to-boards-btn"
                onClick={() => {
                  if (workspaceId) {
                    navigate(`/workspaces/${workspaceId}/boards`)
                  } else {
                    navigate(-1)
                  }
                }}
              />
              <div>
                <Typography.Title level={3} style={{ margin: 0, color: '#191919', fontWeight: 700, fontSize: 22, letterSpacing: '-0.02em' }}>
                  <HistoryOutlined style={{ marginRight: 8, color: '#615d59' }} />
                  Lịch sử hoạt động workspace
                </Typography.Title>
                <Typography.Text style={{ fontSize: 13.5, color: '#615d59', display: 'block', marginTop: 2 }}>
                  Theo dõi các thay đổi theo thời gian trên toàn không gian làm việc
                </Typography.Text>
              </div>
            </Flex>

            <Space>
              <Button
                icon={<ReloadOutlined />}
                onClick={reload}
                loading={activityLoading && items.length === 0}
                style={{ borderRadius: 6 }}
              >
                Làm mới
              </Button>
            </Space>
          </Flex>

          {/* Filters Card */}
          <Card
            size="small"
            style={{
              borderRadius: 10,
              border: '1px solid rgba(0, 0, 0, 0.09)',
              backgroundColor: '#f6f5f4',
            }}
          >
          <Flex justify="space-between" align="center" wrap="wrap" gap={12}>
            <Space size={12} wrap>
              <Typography.Text type="secondary">
                <FilterOutlined style={{ marginRight: 4 }} />
                Phân loại:
              </Typography.Text>
              <Segmented
                value={entityFilter}
                onChange={(val) => setEntityFilter(val as string)}
                data-testid="activity-entity-filter"
                options={[
                  { label: 'Tất cả', value: 'ALL' },
                  { label: 'Thẻ', value: 'Task' },
                  { label: 'Bình luận', value: 'Comment' },
                  { label: 'Workspace', value: 'Workspace' },
                ]}
              />
            </Space>

            <Space size={12}>
              <Typography.Text type="secondary">Bảng:</Typography.Text>
              <Select
                style={{ width: 200 }}
                placeholder="Tất cả các bảng"
                allowClear
                value={selectedBoardId}
                onChange={setSelectedBoardId}
                data-testid="activity-board-filter"
                options={boards.map((b) => ({
                  value: b.id,
                  label: b.name,
                }))}
              />
            </Space>
          </Flex>
        </Card>

        {/* Activity List */}
        {activityLoading ? (
          <Flex align="center" justify="center" style={{ padding: '64px 0' }}>
            <Spin size="large" description="Đang tải lịch sử hoạt động..." />
          </Flex>
        ) : items.length === 0 ? (
          <Card style={{ borderRadius: 12, padding: 48, textAlign: 'center' }}>
            <Empty description="Chưa có hoạt động nào được ghi nhận" />
          </Card>
        ) : (
          <Card
            style={{
              borderRadius: 10,
              border: '1px solid rgba(0, 0, 0, 0.09)',
              backgroundColor: '#ffffff',
            }}
            styles={{ body: { padding: '20px 24px' } }}
          >
            {items.map((item, idx) => (
              <ActivityFeedItem
                key={item.id}
                item={item}
                boardName={item.boardId ? boardNameMap.get(item.boardId) : undefined}
                isLast={idx === items.length - 1}
              />
            ))}

            {hasMore && (
              <Flex justify="center" style={{ marginTop: 16 }}>
                <Button
                  onClick={loadMore}
                  loading={loadingMore}
                  style={{ borderRadius: 6 }}
                  data-testid="load-more-activity-btn"
                >
                  Tải thêm hoạt động
                </Button>
              </Flex>
            )}
          </Card>
        )}
        </Flex>
      </Content>
    </Layout>
  )
}
