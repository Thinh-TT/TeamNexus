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
              style={{
                margin: 0,
                borderRadius: 9999,
                fontWeight: 600,
                fontSize: 11.5,
                whiteSpace: 'nowrap',
                backgroundColor: '#f6f5f4',
                borderColor: 'rgba(0, 0, 0, 0.09)',
                color: '#615d59',
              }}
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
      style={{ borderRadius: 10, border: '1px solid rgba(0, 0, 0, 0.09)', height: '100%' }}
      styles={{ body: { padding: '12px 16px' } }}
    >
      <Tabs defaultActiveKey="overdue" items={tabItems} />
    </Card>
  )
}
