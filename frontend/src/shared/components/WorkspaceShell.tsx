import React, { useEffect, useState } from 'react'
import {
  AppstoreOutlined,
  BarChartOutlined,
  DashboardOutlined,
  DatabaseOutlined,
  HistoryOutlined,
  HomeOutlined,
  MenuFoldOutlined,
  MenuUnfoldOutlined,
  ProjectOutlined,
  SearchOutlined,
  SettingOutlined,
  SwapOutlined,
  TeamOutlined,
} from '@ant-design/icons'
import { Button, Flex, Tooltip, Typography } from 'antd'
import { Outlet, useLocation, useNavigate, useParams } from 'react-router-dom'
import { GlobalAiAssistantHost } from '../../features/ai/components/unified/GlobalAiAssistantHost'
import { workspaceApi } from '../../features/workspace/services/workspaceApi'
import { WorkspaceContext } from '../context/WorkspaceContext'
import { NexusLogo } from './NexusLogo'

interface NavItem {
  key: string
  label: string
  pathSuffix: string
  icon: React.ReactNode
  shortcut?: string
}

const NAV_ITEMS: NavItem[] = [
  {
    key: 'dashboard',
    label: 'Tổng quan',
    pathSuffix: '/dashboard',
    icon: <DashboardOutlined />,
  },
  {
    key: 'boards',
    label: 'Bảng Kanban',
    pathSuffix: '/boards',
    icon: <ProjectOutlined />,
  },
  {
    key: 'search',
    label: 'Tìm kiếm',
    pathSuffix: '/search',
    icon: <SearchOutlined />,
    shortcut: 'Ctrl+K',
  },
  {
    key: 'knowledge',
    label: 'Kho tri thức',
    pathSuffix: '/knowledge',
    icon: <DatabaseOutlined />,
  },
  {
    key: 'members',
    label: 'Thành viên',
    pathSuffix: '/members',
    icon: <TeamOutlined />,
  },
  {
    key: 'reports',
    label: 'Báo cáo & Tiến độ',
    pathSuffix: '/reports',
    icon: <BarChartOutlined />,
  },
  {
    key: 'activity',
    label: 'Nhật ký hoạt động',
    pathSuffix: '/activity',
    icon: <HistoryOutlined />,
  },
  {
    key: 'settings',
    label: 'Cài đặt',
    pathSuffix: '/settings',
    icon: <SettingOutlined />,
  },
]

export const WorkspaceShell: React.FC = () => {
  const { workspaceId } = useParams<{ workspaceId: string }>()
  const navigate = useNavigate()
  const location = useLocation()
  const [collapsed, setCollapsed] = useState(false)
  const [loadedWorkspace, setLoadedWorkspace] = useState<{ id?: string; name: string | null }>({
    id: undefined,
    name: null,
  })

  useEffect(() => {
    if (!workspaceId) return
    let ignore = false
    workspaceApi
      .get(workspaceId)
      .then((ws) => {
        if (!ignore && ws?.name) {
          setLoadedWorkspace({ id: workspaceId, name: ws.name })
        }
      })
      .catch(() => {
        // Non-blocking: sidebar and breadcrumb gracefully fall back when detail fails.
      })
    return () => {
      ignore = true
    }
  }, [workspaceId])

  const workspaceName = loadedWorkspace.id === workspaceId ? loadedWorkspace.name : null

  // Global Ctrl+K / Cmd+K shortcut to jump to Cross-Board Search
  useEffect(() => {
    if (!workspaceId) return
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        navigate(`/workspaces/${workspaceId}/search`)
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [workspaceId, navigate])

  const isActiveRoute = (pathSuffix: string) => {
    if (!workspaceId) return false
    const targetPrefix = `/workspaces/${workspaceId}${pathSuffix}`
    return (
      location.pathname === targetPrefix ||
      location.pathname.startsWith(`${targetPrefix}/`)
    )
  }

  const shortWorkspaceId = workspaceId ? workspaceId.slice(0, 8).toUpperCase() : 'WORKSPACE'

  return (
    <div
      style={{
        display: 'flex',
        height: '100vh',
        width: '100%',
        overflow: 'hidden',
        backgroundColor: 'var(--tn-bg-canvas, #f8fafc)',
      }}
      data-testid="workspace-shell"
    >
      {/* Left Navigation Sidebar — Notion Calm Workspace */}
      <aside
        aria-label="Điều hướng Không gian làm việc"
        data-testid="workspace-sidebar"
        style={{
          width: collapsed ? 60 : 232,
          minWidth: collapsed ? 60 : 232,
          height: '100vh',
          position: 'sticky',
          top: 0,
          backgroundColor: '#f7f6f3',
          borderRight: '1px solid rgba(0, 0, 0, 0.08)',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          transition: 'width 0.16s cubic-bezier(0.4, 0, 0.2, 1), min-width 0.16s cubic-bezier(0.4, 0, 0.2, 1)',
          zIndex: 30,
          userSelect: 'none',
        }}
      >
        {/* Top Section: Brand + Compact Workspace Switcher + Navigation Menu */}
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 10,
            padding: collapsed ? '12px 8px' : '12px 10px',
          }}
        >
          {/* Brand Row */}
          <Flex
            align="center"
            justify={collapsed ? 'center' : 'space-between'}
            gap={6}
            style={{ padding: collapsed ? '2px 0' : '2px 4px' }}
          >
            <Flex
              align="center"
              gap={8}
              style={{ cursor: 'pointer', overflow: 'hidden' }}
              onClick={() => navigate('/')}
            >
              <NexusLogo size={24} />
              {!collapsed && (
                <Typography.Text
                  strong
                  style={{
                    fontSize: 14.5,
                    color: '#191919',
                    letterSpacing: '-0.02em',
                    whiteSpace: 'nowrap',
                  }}
                >
                  TeamNexus
                </Typography.Text>
              )}
            </Flex>

            {!collapsed && (
              <Tooltip title="Thu gọn thanh bên">
                <Button
                  type="text"
                  size="small"
                  icon={<MenuFoldOutlined style={{ color: '#615d59', fontSize: 13 }} />}
                  onClick={() => setCollapsed(true)}
                  aria-label="Thu gọn thanh bên"
                />
              </Tooltip>
            )}
          </Flex>

          {collapsed && (
            <Flex justify="center">
              <Tooltip title="Mở rộng thanh bên" placement="right">
                <Button
                  type="text"
                  size="small"
                  icon={<MenuUnfoldOutlined style={{ color: '#615d59', fontSize: 13 }} />}
                  onClick={() => setCollapsed(false)}
                  aria-label="Mở rộng thanh bên"
                />
              </Tooltip>
            </Flex>
          )}

          {/* Compact Workspace Switcher */}
          {!collapsed ? (
            <Tooltip title="Chuyển đổi không gian làm việc" placement="right">
              <div
                onClick={() => navigate('/')}
                className="tn-sidebar-item"
                style={{
                  padding: '7px 8px',
                  justifyContent: 'space-between',
                  gap: 6,
                  backgroundColor: 'rgba(255, 255, 255, 0.72)',
                  border: '1px solid rgba(0, 0, 0, 0.08)',
                }}
              >
                <Flex align="center" gap={8} style={{ minWidth: 0 }}>
                  <span
                    style={{
                      width: 20,
                      height: 20,
                      borderRadius: 4,
                      backgroundColor: '#191919',
                      color: '#ffffff',
                      fontSize: 11,
                      fontWeight: 600,
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                    }}
                  >
                    {(workspaceName ?? shortWorkspaceId)[0]?.toUpperCase() ?? 'W'}
                  </span>
                  <Typography.Text
                    strong
                    ellipsis
                    style={{ fontSize: 13, color: '#191919', fontWeight: 600 }}
                  >
                    {workspaceName ?? `WS #${shortWorkspaceId}`}
                  </Typography.Text>
                </Flex>
                <SwapOutlined style={{ fontSize: 11, color: '#9b9a97', flexShrink: 0 }} />
              </div>
            </Tooltip>
          ) : (
            <Tooltip title={`${workspaceName ?? `WS #${shortWorkspaceId}`} — Đổi Workspace`} placement="right">
              <div
                onClick={() => navigate('/')}
                className="tn-sidebar-item"
                style={{
                  width: 36,
                  height: 34,
                  margin: '0 auto',
                  justifyContent: 'center',
                  backgroundColor: 'rgba(255, 255, 255, 0.72)',
                  border: '1px solid rgba(0, 0, 0, 0.08)',
                  color: '#191919',
                  fontSize: 14,
                }}
              >
                <AppstoreOutlined />
              </div>
            </Tooltip>
          )}

          {/* Navigation Menu Items */}
          <nav
            role="menu"
            aria-label="Danh mục chức năng Workspace"
            style={{ display: 'flex', flexDirection: 'column', gap: 2, marginTop: 4 }}
          >
            {NAV_ITEMS.map((item) => {
              const active = isActiveRoute(item.pathSuffix)
              const menuNode = (
                <div
                  key={item.key}
                  role="menuitem"
                  tabIndex={0}
                  data-testid={`sidebar-nav-${item.key}`}
                  className={`tn-sidebar-item ${active ? 'tn-sidebar-item-active' : ''}`}
                  onClick={() => {
                    if (workspaceId) {
                      navigate(`/workspaces/${workspaceId}${item.pathSuffix}`)
                    }
                  }}
                  onKeyDown={(e) => {
                    if ((e.key === 'Enter' || e.key === ' ') && workspaceId) {
                      e.preventDefault()
                      navigate(`/workspaces/${workspaceId}${item.pathSuffix}`)
                    }
                  }}
                  style={{
                    justifyContent: collapsed ? 'center' : 'space-between',
                    padding: collapsed ? '8px 0' : '7px 10px',
                    color: active ? '#191919' : '#615d59',
                    fontWeight: active ? 600 : 500,
                    fontSize: 13.5,
                  }}
                >
                  <Flex align="center" gap={10} style={{ minWidth: 0 }}>
                    <span
                      style={{
                        fontSize: 15,
                        color: active ? '#191919' : '#85817b',
                        display: 'inline-flex',
                        alignItems: 'center',
                      }}
                    >
                      {item.icon}
                    </span>
                    {!collapsed && (
                      <span
                        style={{
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                      >
                        {item.label}
                      </span>
                    )}
                  </Flex>

                  {!collapsed && item.shortcut && (
                    <span
                      style={{
                        fontSize: 10.5,
                        fontFamily: 'var(--tn-font-mono)',
                        color: '#9b9a97',
                        letterSpacing: '0.02em',
                      }}
                    >
                      {item.shortcut}
                    </span>
                  )}
                </div>
              )

              return collapsed ? (
                <Tooltip key={item.key} title={item.label} placement="right">
                  {menuNode}
                </Tooltip>
              ) : (
                menuNode
              )
            })}
          </nav>
        </div>

        {/* Quiet Bottom Link: Return to Workspace Hub */}
        <div
          style={{
            padding: collapsed ? '10px 8px' : '10px 10px',
            borderTop: '1px solid rgba(0, 0, 0, 0.06)',
          }}
        >
          {collapsed ? (
            <Tooltip title="Tất cả không gian" placement="right">
              <div
                onClick={() => navigate('/')}
                className="tn-sidebar-item"
                style={{
                  justifyContent: 'center',
                  padding: '8px 0',
                  color: '#615d59',
                  fontSize: 15,
                }}
              >
                <HomeOutlined />
              </div>
            </Tooltip>
          ) : (
            <div
              onClick={() => navigate('/')}
              className="tn-sidebar-item"
              style={{
                gap: 10,
                padding: '7px 10px',
                color: '#615d59',
                fontSize: 13,
                fontWeight: 500,
              }}
            >
              <HomeOutlined style={{ fontSize: 14, color: '#85817b' }} />
              <span>Tất cả không gian</span>
            </div>
          )}
        </div>
      </aside>

      {/* Main Workspace Viewport */}
      <div
        style={{
          flex: 1,
          minWidth: 0,
          height: '100vh',
          overflowY: 'auto',
          overflowX: 'hidden',
          display: 'flex',
          flexDirection: 'column',
          backgroundColor: 'var(--tn-bg-canvas, #f8fafc)',
        }}
      >
        <WorkspaceContext.Provider value={{ workspaceId, workspaceName }}>
          <Outlet />
        </WorkspaceContext.Provider>
      </div>

      <WorkspaceContext.Provider value={{ workspaceId, workspaceName }}>
        <GlobalAiAssistantHost mode="workspace" />
      </WorkspaceContext.Provider>
    </div>
  )
}
