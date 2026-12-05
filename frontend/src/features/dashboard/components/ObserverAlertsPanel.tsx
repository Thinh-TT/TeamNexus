import React, { useEffect, useState } from 'react'
import { AlertOutlined, RobotOutlined } from '@ant-design/icons'
import { Alert, Button, Card, Empty, Flex, Spin, Typography } from 'antd'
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

  const fetchAlerts = async () => {
    setLoading(true)
    try {
      const res = await notificationApi.listNotifications({
        isRead: false,
        kind: 'observer',
        take: 10,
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
  }

  useEffect(() => {
    Promise.resolve().then(() => {
      fetchAlerts()
    })
  }, [workspaceId])

  return (
    <>
      <Card
        title={
          <Flex align="center" gap={8}>
            <RobotOutlined style={{ color: '#6366f1' }} />
            <span>Cảnh báo AI Observer</span>
          </Flex>
        }
        style={{ borderRadius: 12, border: '1px solid #e2e8f0', height: '100%' }}
        styles={{ body: { padding: '16px 20px' } }}
      >
        {loading ? (
          <Flex justify="center" align="center" style={{ padding: '24px 0' }}>
            <Spin size="small" />
          </Flex>
        ) : unreadCount > 0 ? (
          <Alert
            title={
              <Typography.Text strong>
                Có {unreadCount} cảnh báo AI Observer chưa đọc
              </Typography.Text>
            }
            description={
              <Flex vertical gap={10} style={{ marginTop: 6 }}>
                <Flex
                  vertical
                  gap={8}
                  style={{ maxHeight: 260, overflowY: 'auto', paddingRight: 4 }}
                  data-testid="observer-alerts-preview-list"
                >
                  {alerts.slice(0, 3).map((item) => {
                    const cleanMessage = redactIdentifiers(item.message)
                    return (
                      <div
                        key={item.id}
                        style={{
                          fontSize: 12.5,
                          lineHeight: 1.45,
                          paddingBottom: 6,
                          borderBottom: '1px dashed #fde68a',
                        }}
                      >
                        <div
                          style={{
                            fontWeight: 600,
                            color: '#78350f',
                            display: '-webkit-box',
                            WebkitLineClamp: 1,
                            WebkitBoxOrient: 'vertical',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                          }}
                        >
                          • {item.title}
                        </div>
                        {cleanMessage && (
                          <div
                            style={{
                              color: '#92400e',
                              fontSize: 12,
                              marginTop: 2,
                              display: '-webkit-box',
                              WebkitLineClamp: 2,
                              WebkitBoxOrient: 'vertical',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                              wordBreak: 'break-word',
                            }}
                          >
                            {cleanMessage}
                          </div>
                        )}
                      </div>
                    )
                  })}
                  {unreadCount > 3 && (
                    <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                      và {unreadCount - 3} cảnh báo khác...
                    </Typography.Text>
                  )}
                </Flex>
                <div>
                  <Button
                    type="primary"
                    size="small"
                    icon={<AlertOutlined />}
                    onClick={() => setDrawerOpen(true)}
                    style={{ backgroundColor: '#4f46e5', borderColor: '#4f46e5', borderRadius: 6 }}
                  >
                    Xem chi tiết
                  </Button>
                </div>
              </Flex>
            }
            type="warning"
            showIcon
            style={{ borderRadius: 8 }}
          />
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
      />
    </>
  )
}
