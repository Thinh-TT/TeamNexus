import React from 'react'
import { Button, Card, Empty, Flex, Tabs, Tag } from 'antd'
import { useNavigate } from 'react-router-dom'
import { useAuthStore } from '../../auth/store/useAuthStore'
import type { DashboardResponse } from '../types/dashboard.types'
import { DashboardTaskRow } from './DashboardTaskRow'

interface MyTasksPanelProps {
  workspaceId: string
  myTasks: DashboardResponse['myTasks']
  myOpenTasks?: number
}

export const MyTasksPanel: React.FC<MyTasksPanelProps> = ({
  workspaceId,
  myTasks,
  myOpenTasks,
}) => {
  const navigate = useNavigate()
  const { user } = useAuthStore()
  const { overdue, dueSoon, recentlyAssigned } = myTasks

  const openSearchMyTasks = () => {
    const params = new URLSearchParams({ includeDone: 'false' })
    if (user?.id) {
      params.set('assigneeId', user.id)
    }
    navigate(`/workspaces/${workspaceId}/search?${params.toString()}`)
  }

  const renderTaskList = (
    items: DashboardResponse['myTasks']['overdue']['items'],
    emptyDescription: string
  ) => {
    if (items.length === 0) {
      return (
        <Empty
          image={Empty.PRESENTED_IMAGE_SIMPLE}
          description={emptyDescription}
          style={{ margin: '24px 0' }}
        >
          {typeof myOpenTasks === 'number' && myOpenTasks > 0 && (
            <Button
              type="link"
              size="small"
              onClick={openSearchMyTasks}
              data-testid="my-tasks-view-all-empty-btn"
            >
              Xem {myOpenTasks} thẻ đang mở của bạn →
            </Button>
          )}
        </Empty>
      )
    }

    return (
      <Flex vertical>
        {items.map((task) => (
          <DashboardTaskRow key={task.id} workspaceId={workspaceId} task={task} />
        ))}
      </Flex>
    )
  }

  const tabItems = [
    {
      key: 'overdue',
      label: `Quá hạn (${overdue.count})`,
      children: renderTaskList(overdue.items, 'Không có thẻ quá hạn'),
    },
    {
      key: 'dueSoon',
      label: `Sắp đến hạn (${dueSoon.count})`,
      children: renderTaskList(dueSoon.items, 'Không có thẻ sắp đến hạn'),
    },
    {
      key: 'recentlyAssigned',
      label: `Mới giao (${recentlyAssigned.count})`,
      children: renderTaskList(recentlyAssigned.items, 'Không có thẻ mới giao'),
    },
  ]

  return (
    <Card
      title="Task của tôi"
      extra={
        typeof myOpenTasks === 'number' && myOpenTasks > 0 ? (
          <Flex align="center" gap={8}>
            <Tag
              color="purple"
              style={{ margin: 0, borderRadius: 999, fontWeight: 600, fontSize: 11.5, whiteSpace: 'nowrap' }}
            >
              {myOpenTasks} thẻ đang mở
            </Tag>
            <Button
              type="link"
              size="small"
              onClick={openSearchMyTasks}
              data-testid="my-tasks-view-all-btn"
              style={{ padding: 0, fontWeight: 600 }}
            >
              Xem tất cả →
            </Button>
          </Flex>
        ) : null
      }
      style={{ borderRadius: 12, border: '1px solid #e2e8f0', height: '100%' }}
      styles={{ body: { padding: '12px 16px' } }}
    >
      <Tabs defaultActiveKey="overdue" items={tabItems} />
    </Card>
  )
}
