import React from 'react'
import { Avatar, Button, Dropdown, Flex, Layout, Space, Typography } from 'antd'
import type { MenuProps } from 'antd'
import {
  DownOutlined,
  LogoutOutlined,
  RobotOutlined,
  UserOutlined,
} from '@ant-design/icons'
import { useLocation, useNavigate } from 'react-router-dom'
import { useAiAssistantStore } from '../../features/ai/store/useAiAssistantStore'
import { useAuthStore } from '../../features/auth/store/useAuthStore'
import { useCurrentWorkspace } from '../context/WorkspaceContext'
import { NotificationBell } from './NotificationBell'
import { NexusLogo } from './NexusLogo'

const { Header } = Layout

export interface AppHeaderProps {
  title?: React.ReactNode
  showNotifications?: boolean
  children?: React.ReactNode
  workspaceId?: string
}

const getWorkspaceSectionLabel = (pathname: string): string => {
  if (pathname.endsWith('/dashboard')) return 'Tổng quan'
  if (pathname.endsWith('/search')) return 'Tìm kiếm & Lọc thẻ'
  if (pathname.endsWith('/knowledge')) return 'Kho tri thức'
  if (pathname.endsWith('/members')) return 'Thành viên'
  if (pathname.endsWith('/reports')) return 'Báo cáo & Tiến độ'
  if (pathname.endsWith('/activity')) return 'Nhật ký hoạt động'
  if (pathname.endsWith('/settings')) return 'Cài đặt'
  if (pathname.includes('/boards/')) return 'Bảng công việc'
  if (pathname.endsWith('/boards')) return 'Danh sách bảng'
  return 'Không gian làm việc'
}

export const AppHeader: React.FC<AppHeaderProps> = ({
  title,
  showNotifications = true,
  children,
  workspaceId,
}) => {
  const navigate = useNavigate()
  const location = useLocation()
  const { user, logout } = useAuthStore()
  const { workspaceName } = useCurrentWorkspace()
  const aiOpen = useAiAssistantStore((s) => s.isOpen)
  const openSideAi = useAiAssistantStore((s) => s.openSide)
  const closeAi = useAiAssistantStore((s) => s.close)

  const isInsideWorkspaceRoute = Boolean(workspaceId) && location.pathname.startsWith('/workspaces/')

  const menuItems: MenuProps['items'] = [
    {
      key: 'profile',
      icon: <UserOutlined />,
      label: 'Hồ sơ cá nhân',
      onClick: () => navigate('/profile'),
    },
    {
      type: 'divider',
    },
    {
      key: 'logout',
      icon: <LogoutOutlined />,
      danger: true,
      label: 'Đăng xuất',
      onClick: () => logout(),
    },
  ]

  return (
    <Header
      style={{
        background: 'rgba(255, 255, 255, 0.96)',
        backdropFilter: 'blur(8px)',
        borderBottom: '1px solid rgba(0, 0, 0, 0.08)',
        padding: '0 24px',
        height: 50,
        lineHeight: '50px',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        boxShadow: 'none',
        position: 'sticky',
        top: 0,
        zIndex: 20,
        gap: 16,
      }}
      data-testid="app-header"
    >
      <Flex align="center" gap={12} style={{ minWidth: 0, flexShrink: 0, whiteSpace: 'nowrap' }}>
        {isInsideWorkspaceRoute ? (
          <Flex align="center" gap={8} style={{ whiteSpace: 'nowrap', flexShrink: 0 }}>
            <span
              onClick={() => navigate(`/workspaces/${workspaceId}/dashboard`)}
              title={workspaceName ?? 'Không gian làm việc'}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                fontSize: 13,
                fontWeight: 500,
                color: '#615d59',
                cursor: 'pointer',
                whiteSpace: 'nowrap',
                maxWidth: 220,
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {workspaceName ?? 'Workspace'}
              </span>
            </span>
            <span style={{ color: '#c7c4be', fontSize: 13 }}>/</span>
            {title ? (
              typeof title === 'string' ? (
                <Typography.Text
                  strong
                  style={{ color: '#191919', fontSize: 13.5, fontWeight: 600, whiteSpace: 'nowrap' }}
                >
                  {title}
                </Typography.Text>
              ) : (
                <div style={{ display: 'inline-flex', alignItems: 'center', whiteSpace: 'nowrap' }}>
                  {title}
                </div>
              )
            ) : (
              <Typography.Text
                strong
                style={{ color: '#191919', fontSize: 13.5, fontWeight: 600, whiteSpace: 'nowrap' }}
              >
                {getWorkspaceSectionLabel(location.pathname)}
              </Typography.Text>
            )}
          </Flex>
        ) : (
          <Flex align="center" gap={10} style={{ whiteSpace: 'nowrap', flexShrink: 0 }}>
            <NexusLogo size={26} style={{ cursor: 'pointer', flexShrink: 0 }} />
            {title ? (
              typeof title === 'string' ? (
                <Typography.Title
                  level={4}
                  style={{
                    color: '#191919',
                    margin: 0,
                    cursor: 'pointer',
                    fontWeight: 700,
                    fontSize: 16,
                    letterSpacing: '-0.02em',
                    whiteSpace: 'nowrap',
                    flexShrink: 0,
                  }}
                  onClick={() => navigate('/')}
                >
                  {title}
                </Typography.Title>
              ) : (
                title
              )
            ) : (
              <Typography.Title
                level={4}
                style={{
                  color: '#191919',
                  margin: 0,
                  cursor: 'pointer',
                  fontWeight: 700,
                  fontSize: 16,
                  letterSpacing: '-0.02em',
                  whiteSpace: 'nowrap',
                  flexShrink: 0,
                }}
                onClick={() => navigate('/')}
              >
                TeamNexus
              </Typography.Title>
            )}
          </Flex>
        )}
      </Flex>

      <Flex align="center" gap={10} style={{ flexShrink: 0, whiteSpace: 'nowrap' }}>
        {children}

        {user && (
          <Button
            size="small"
            icon={<RobotOutlined style={{ color: aiOpen ? '#ffffff' : '#4f46e5' }} />}
            onClick={() => (aiOpen ? closeAi() : openSideAi())}
            title="Mở Trợ lý AI (Alt+A)"
            aria-label="Hỏi AI"
            data-testid="header-ask-ai-btn"
            style={
              aiOpen
                ? {
                    backgroundColor: '#4f46e5',
                    borderColor: '#4f46e5',
                    color: '#ffffff',
                    fontWeight: 600,
                    borderRadius: 6,
                    whiteSpace: 'nowrap',
                  }
                : {
                    backgroundColor: '#eef2ff',
                    borderColor: '#c7d2fe',
                    color: '#3730a3',
                    fontWeight: 600,
                    borderRadius: 6,
                    whiteSpace: 'nowrap',
                  }
            }
          >
            Hỏi AI
          </Button>
        )}

        {showNotifications && <NotificationBell workspaceId={workspaceId} />}

        <Dropdown menu={{ items: menuItems }} placement="bottomRight" arrow trigger={['click']}>
          <Space
            size={6}
            style={{
              cursor: 'pointer',
              color: '#191919',
              padding: '4px 8px',
              borderRadius: 6,
              lineHeight: 1.2,
              whiteSpace: 'nowrap',
              flexShrink: 0,
            }}
            data-testid="user-dropdown-trigger"
          >
            <Avatar
              src={user?.avatarUrl}
              size={24}
              style={{ backgroundColor: '#191919', fontSize: 11, fontWeight: 600, flexShrink: 0 }}
            >
              {user?.displayName?.[0]?.toUpperCase() ?? 'U'}
            </Avatar>
            <Typography.Text
              style={{
                color: '#191919',
                fontWeight: 500,
                fontSize: 13,
                maxWidth: 160,
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
                display: 'inline-block',
                verticalAlign: 'middle',
              }}
            >
              {user?.displayName ?? user?.email}
            </Typography.Text>
            <DownOutlined style={{ fontSize: 10, color: '#9b9a97' }} />
          </Space>
        </Dropdown>
      </Flex>
    </Header>
  )
}
