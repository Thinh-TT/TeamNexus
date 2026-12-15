import React from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { Button, Flex, Result, Spin } from 'antd'
import { useAuth } from '../hooks/useAuth'

interface ProtectedRouteProps {
  children: React.ReactNode
}

export const ProtectedRoute: React.FC<ProtectedRouteProps> = ({ children }) => {
  const { isAuthenticated, isLoading, sessionCheckFailed, checkAuth } = useAuth()
  const location = useLocation()

  if (isLoading) {
    return (
      <Flex align="center" justify="center" style={{ minHeight: '100vh', width: '100%' }}>
        <Spin size="large" description="Đang kiểm tra đăng nhập..." />
      </Flex>
    )
  }

  if (sessionCheckFailed) {
    return (
      <Flex align="center" justify="center" style={{ minHeight: '100vh', width: '100%' }}>
        <Result
          status="warning"
          title="Chưa thể kiểm tra phiên đăng nhập"
          subTitle="Kết nối tới máy chủ đang gián đoạn. Bạn có thể thử lại ngay tại trang này."
          extra={<Button type="primary" onClick={() => void checkAuth()}>Thử lại</Button>}
        />
      </Flex>
    )
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" state={{ from: location }} replace />
  }

  return <>{children}</>
}
