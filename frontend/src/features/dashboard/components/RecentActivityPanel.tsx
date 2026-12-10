import React from 'react'
import { HistoryOutlined } from '@ant-design/icons'
import { Avatar, Button, Card, Empty, Flex, Typography } from 'antd'
import dayjs from 'dayjs'
import relativeTime from 'dayjs/plugin/relativeTime'
import 'dayjs/locale/vi'
import { useNavigate } from 'react-router-dom'
import { getActivityActionLabel } from '../../workspace/utils/activityLabels'
import type { DashboardActivityItem } from '../types/dashboard.types'

dayjs.extend(relativeTime)
dayjs.locale('vi')

interface RecentActivityPanelProps {
  workspaceId: string
  activities: DashboardActivityItem[]
}

export const RecentActivityPanel: React.FC<RecentActivityPanelProps> = ({
  workspaceId,
  activities,
}) => {
  const navigate = useNavigate()

  return (
    <Card
      title={
        <Flex justify="space-between" align="center">
          <span>Hoạt động gần đây</span>
          <Button
            type="link"
            size="small"
            icon={<HistoryOutlined />}
            onClick={() => navigate(`/workspaces/${workspaceId}/activity`)}
            style={{ padding: 0 }}
          >
            Xem tất cả
          </Button>
        </Flex>
      }
      style={{ borderRadius: 10, border: '1px solid rgba(0, 0, 0, 0.09)', height: '100%' }}
      styles={{ body: { padding: '8px 16px' } }}
    >
      {activities.length === 0 ? (
        <Empty
          image={Empty.PRESENTED_IMAGE_SIMPLE}
          description="Chưa có hoạt động nào trong workspace"
          style={{ margin: '24px 0' }}
        />
      ) : (
        <Flex vertical>
          {activities.map((item) => {
            const actor = item.authorName || 'Hệ thống'
            const actionLabel = getActivityActionLabel(item.action)

            return (
              <Flex
                key={item.id}
                align="flex-start"
                gap={12}
                style={{
                  padding: '10px 0',
                  borderBottom: '1px solid rgba(0, 0, 0, 0.06)',
                }}
              >
                <Avatar
                  size={28}
                  style={{
                    backgroundColor: item.authorName ? '#191919' : '#9b9a97',
                    fontSize: 12,
                    flexShrink: 0,
                  }}
                >
                  {actor[0]?.toUpperCase() ?? 'H'}
                </Avatar>
                <Flex vertical gap={2} style={{ minWidth: 0, flex: 1 }}>
                  <Typography.Text style={{ fontSize: 13 }}>
                    <strong>{actor}</strong> {actionLabel}
                  </Typography.Text>
                  <Typography.Text type="secondary" style={{ fontSize: 11 }}>
                    {dayjs(item.createdAt).fromNow()}
                  </Typography.Text>
                </Flex>
              </Flex>
            )
          })}
        </Flex>
      )}
    </Card>
  )
}
