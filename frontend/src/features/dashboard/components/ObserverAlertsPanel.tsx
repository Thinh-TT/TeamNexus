import React, { useCallback, useEffect, useState } from 'react'
import { ExclamationCircleOutlined, RightOutlined } from '@ant-design/icons'
import { Button, Card, Empty, Flex, Spin, Typography } from 'antd'
import { notificationApi } from '../../ai/services/notificationApi'
import { NotificationDrawer } from '../../ai/components/NotificationDrawer'
import { redactIdentifiers } from '../../ai/utils/redactIdentifiers'
import type { NotificationResponse } from '../../ai/types/notification.types'

interface ObserverAlertsPanelProps {
  workspaceId: string
}

export const ObserverAlertsPanel: React.FC<ObserverAlertsPanelProps> = ({ workspaceId }) => {
  const [alerts, setAlerts] = useState<NotificationResponse[]>([])
  const [unreadCount, setUnreadCount] = useState<number>(0)
  const [loading, setLoading] = useState(true)
  const [drawerOpen, setDrawerOpen] = useState(false)

  const fetchAlerts = useCallback(async () => {
    setLoading(true)
    try {
      const res = await notificationApi.listNotifications({
        isRead: false,
        kind: 'observer',
        take: 10,
        workspaceId,
      })
      setAlerts(res.items)
      setUnreadCount(res.unreadCount)
    } catch {
      // Fail-soft: không ném, để trống
      setAlerts([])
      setUnreadCount(0)
    } finally {
      setLoading(false)
    }
  }, [workspaceId])

  useEffect(() => {
    Promise.resolve().then(() => {
      fetchAlerts()
    })
  }, [fetchAlerts])

  return (
    <>
      <Card
        title="Cảnh báo AI Observer"
        style={{
          borderRadius: 10,
          border: '1px solid rgba(0, 0, 0, 0.09)',
          height: '100%',
        }}
        styles={{ body: { padding: '14px 16px' } }}
      >
        {loading ? (
          <Flex justify="center" align="center" style={{ padding: '24px 0' }}>
            <Spin size="small" />
          </Flex>
        ) : unreadCount > 0 ? (
          <Flex vertical gap={10}>
            {/* Concise Summary Strip */}
            <Flex
              align="center"
              justify="space-between"
              gap={8}
              style={{
                backgroundColor: '#fff6ee',
                border: '1px solid #f8d8be',
                borderRadius: 6,
                padding: '8px 10px',
              }}
            >
              <Flex align="center" gap={6} style={{ minWidth: 0 }}>
                <ExclamationCircleOutlined style={{ color: '#dd5b00', fontSize: 13, flexShrink: 0 }} />
                <Typography.Text strong style={{ fontSize: 12.5, color: '#9a3e00' }}>
                  Có {unreadCount} cảnh báo AI Observer chưa đọc
                </Typography.Text>
              </Flex>
              <Button
                type="link"
                size="small"
                onClick={() => setDrawerOpen(true)}
                style={{ padding: 0, fontWeight: 600, fontSize: 12, color: '#0075de', flexShrink: 0 }}
              >
                Xem chi tiết
              </Button>
            </Flex>

            {/* Scannable 1-line Alert Rows */}
            <Flex vertical gap={2} data-testid="observer-alerts-preview-list">
              {alerts.slice(0, 3).map((item) => {
                const cleanMessage = redactIdentifiers(item.message)
                return (
                  <div
                    key={item.id}
                    onClick={() => setDrawerOpen(true)}
                    title={cleanMessage || item.title}
                    className="tn-sidebar-item"
                    style={{
                      padding: '8px 8px',
                      justifyContent: 'space-between',
                      gap: 8,
                      borderBottom: '1px solid rgba(0, 0, 0, 0.05)',
                    }}
                  >
                    <Typography.Text
                      ellipsis
                      style={{ fontSize: 13, color: '#191919', fontWeight: 500, flex: 1 }}
                    >
                      {item.title}
                    </Typography.Text>
                    <RightOutlined style={{ fontSize: 10, color: '#9b9a97', flexShrink: 0 }} />
                  </div>
                )
              })}
              {unreadCount > 3 && (
                <Typography.Text style={{ fontSize: 12, color: '#9b9a97', padding: '6px 8px 0' }}>
                  và {unreadCount - 3} cảnh báo khác...
                </Typography.Text>
              )}
            </Flex>
          </Flex>
        ) : (
          <Empty
            image={Empty.PRESENTED_IMAGE_SIMPLE}
            description="Không có cảnh báo AI Observer chưa đọc"
            style={{ margin: '16px 0' }}
          />
        )}
      </Card>

      <NotificationDrawer
        open={drawerOpen}
        onClose={() => {
          setDrawerOpen(false)
          fetchAlerts()
        }}
        workspaceId={workspaceId}
        filterWorkspaceId={workspaceId}
      />
    </>
  )
}
