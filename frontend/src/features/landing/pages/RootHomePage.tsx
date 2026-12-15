import React from 'react'
import { Navigate, useSearchParams } from 'react-router-dom'
import { Flex, Spin, Typography } from 'antd'
import { NexusLogo } from '../../../shared/components/NexusLogo'
import { useAuth } from '../../auth/hooks/useAuth'
import { DashboardPage } from '../../auth/pages/DashboardPage'
import { LandingPage } from './LandingPage'

export const RootHomePage: React.FC = () => {
  const { isAuthenticated, isLoading } = useAuth()
  const [searchParams] = useSearchParams()

  if (isLoading) {
    return (
      <Flex
        align="center"
        justify="center"
        vertical
        gap="middle"
        style={{
          minHeight: '100vh',
          background: '#ffffff',
          color: '#191919',
        }}
      >
        <NexusLogo size={56} style={{ marginBottom: 8 }} />
        <Spin size="large" />
        <Typography.Text style={{ color: '#615d59', fontSize: 14 }}>
          Đang khởi động TeamNexus...
        </Typography.Text>
        <Typography.Text
          style={{ color: '#9b9a97', fontSize: 13, textAlign: 'center', maxWidth: 360 }}
        >
          Lần đầu mở có thể mất 30–60 giây khi máy chủ vừa thức dậy. Dữ liệu của bạn vẫn an toàn.
        </Typography.Text>
      </Flex>
    )
  }

  if (isAuthenticated) {
    return <DashboardPage />
  }

  if (searchParams.get('auth') === 'error') {
    return <Navigate to="/login?auth=error" replace />
  }

  return <LandingPage />
}
