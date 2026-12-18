import React, { useEffect, useState } from 'react'
import {
  HistoryOutlined,
  ReloadOutlined,
} from '@ant-design/icons'
import {
  Alert,
  Badge,
  Button,
  Drawer,
  Empty,
  Flex,
  Segmented,
  Space,
  Spin,
  Typography,
} from 'antd'
import type { AiActionStatus } from '../types/aiAction.types'
import { useAiActions } from '../hooks/useAiActions'
import { AiActionLogItem } from './AiActionLogItem'

const { Text } = Typography

type FilterType = 'ALL' | AiActionStatus

interface AiActionHistoryDrawerProps {
  open: boolean
  onClose: () => void
  /**
   * Exactly one of these scopes the list (Phase 14.5 A1.1):
   * <list type="bullet">
   *   <item>`boardId` — the board's own history.</item>
   *   <item>`workspaceId` — every action of the workspace, including the workspace-scoped ones. A log that
   *   CREATES a board is stored against the workspace and can never appear in a board-scoped list, so this
   *   is the only way a board-template proposal is reviewable before (or without) opening the board.</item>
   * </list>
   */
  boardId?: string
  workspaceId?: string
  onBoardChanged?: () => void
}

export const AiActionHistoryDrawer: React.FC<AiActionHistoryDrawerProps> = ({
  open,
  onClose,
  boardId,
  workspaceId,
  onBoardChanged,
}) => {
  const [filter, setFilter] = useState<FilterType>('ALL')

  const {
    logs,
    pendingCount,
    status,
    processingLogId,
    error,
    reload,
    fetchDetail,
    approve,
    reject,
    undo,
  } = useAiActions({ boardId, workspaceId, onBoardChanged })

  // Whichever scope was supplied. Used as the effect key so switching scope re-fetches.
  const scopeKey = workspaceId ?? boardId ?? ''

  useEffect(() => {
    if (open && scopeKey) {
      const statusParam = filter === 'ALL' ? undefined : filter
      reload(statusParam)
    }
  }, [open, scopeKey, filter, reload])

  const handleFilterChange = (value: FilterType) => {
    setFilter(value)
  }

  const handleRefresh = () => {
    const statusParam = filter === 'ALL' ? undefined : filter
    reload(statusParam)
  }

  const isLoading = status === 'loading'

  return (
    <Drawer
      title={
        <Flex justify="space-between" align="center">
          <Space size={8}>
            <HistoryOutlined style={{ color: '#7c3aed', fontSize: 18 }} />
            <span>Lịch sử Hành động AI</span>
            {pendingCount > 0 && (
              <Badge count={pendingCount} style={{ backgroundColor: '#f59e0b' }} />
            )}
          </Space>
          <Button
            type="text"
            icon={<ReloadOutlined spin={isLoading} />}
            onClick={handleRefresh}
            title="Tải lại danh sách"
          />
        </Flex>
      }
      placement="right"
      size={580}
      open={open}
      onClose={onClose}
      destroyOnHidden={false}
      styles={{
        body: { padding: '16px', backgroundColor: '#f6f5f4' },
      }}
    >
      <Flex vertical gap={12}>
        {/* Filter Bar */}
        <div style={{ overflowX: 'auto', paddingBottom: 2 }}>
          <Segmented<FilterType>
            value={filter}
            onChange={handleFilterChange}
            options={[
              { label: 'Tất cả', value: 'ALL' },
              {
                label: (
                  <Flex align="center" justify="center" gap={6} style={{ whiteSpace: 'nowrap' }}>
                    <span>Chờ duyệt</span>
                    {pendingCount > 0 && (
                      <span
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          minWidth: 18,
                          height: 18,
                          padding: '0 5px',
                          borderRadius: 999,
                          backgroundColor: '#f59e0b',
                          color: '#ffffff',
                          fontSize: 11,
                          fontWeight: 600,
                          lineHeight: 1,
                        }}
                      >
                        {pendingCount}
                      </span>
                    )}
                  </Flex>
                ),
                value: 'Pending',
              },
              { label: 'Đã duyệt', value: 'Approved' },
              { label: 'Từ chối', value: 'Rejected' },
              { label: 'Đã hoàn tác', value: 'Undone' },
            ]}
            style={{ minWidth: 'max-content', width: '100%', marginBottom: 4 }}
          />
        </div>

        {/* Error Alert if any */}
        {error && (
          <Alert
            type="error"
            title={error}
            showIcon
            closable
            style={{ borderRadius: 8 }}
          />
        )}

        {/* List Content */}
        {isLoading && logs.length === 0 ? (
          <Flex align="center" justify="center" style={{ padding: '60px 0' }}>
            <Spin description="Đang tải lịch sử hành động AI..." />
          </Flex>
        ) : logs.length === 0 ? (
          <Empty
            description={
              filter === 'ALL'
                ? 'Chưa có hành động AI nào được ghi nhận cho bảng này.'
                : `Không có hành động nào ở trạng thái '${filter}'.`
            }
            style={{ padding: '40px 0' }}
          />
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            <Flex justify="space-between" align="center" style={{ marginBottom: 8, padding: '0 4px' }}>
              <Text type="secondary" style={{ fontSize: 12 }}>
                Hiển thị {logs.length} hành động gần nhất
              </Text>
            </Flex>

            {logs.map((log) => (
              <AiActionLogItem
                key={log.id}
                log={log}
                onApprove={approve}
                onReject={reject}
                onUndo={undo}
                onFetchDetail={fetchDetail}
                isProcessing={processingLogId === log.id}
              />
            ))}
          </div>
        )}
      </Flex>
    </Drawer>
  )
}
