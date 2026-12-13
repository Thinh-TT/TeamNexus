import React, { useState } from 'react'
import { DeleteOutlined, HistoryOutlined, MessageOutlined, PlusOutlined } from '@ant-design/icons'
import { Button, Empty, Flex, Popover, Tooltip, Typography } from 'antd'
import dayjs from 'dayjs'
import type { AgentConversationSummary } from '../../types/unifiedAgentChat.types'

const { Text } = Typography

interface ConversationHistoryPopoverProps {
  conversations: AgentConversationSummary[]
  activeConversationId: string | null
  onSelect: (id: string) => void
  onNewChat: () => void
  onDelete: (id: string) => void
  disabled?: boolean
}

export const ConversationHistoryPopover: React.FC<ConversationHistoryPopoverProps> = ({
  conversations,
  activeConversationId,
  onSelect,
  onNewChat,
  onDelete,
  disabled = false,
}) => {
  const [open, setOpen] = useState(false)

  const content = (
    <div style={{ width: 290, maxHeight: 340, display: 'flex', flexDirection: 'column', gap: 8 }}>
      <Flex justify="space-between" align="center">
        <Text strong style={{ fontSize: 12.5 }}>
          Lịch sử trò chuyện
        </Text>
        <Button
          type="link"
          size="small"
          icon={<PlusOutlined />}
          onClick={() => {
            onNewChat()
            setOpen(false)
          }}
          style={{ padding: 0, fontSize: 12 }}
        >
          Chat mới
        </Button>
      </Flex>

      <div style={{ overflowY: 'auto', maxHeight: 280, display: 'flex', flexDirection: 'column', gap: 4 }}>
        {conversations.length === 0 ? (
          <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Chưa có cuộc trò chuyện nào" style={{ margin: '12px 0' }} />
        ) : (
          conversations.map((conv) => {
            const active = conv.id === activeConversationId
            return (
              <Flex
                key={conv.id}
                align="center"
                justify="space-between"
                gap={6}
                data-testid={`history-conv-${conv.id}`}
                style={{
                  padding: '6px 8px',
                  borderRadius: 6,
                  backgroundColor: active ? '#eef2ff' : 'transparent',
                  border: `1px solid ${active ? '#c7d2fe' : 'transparent'}`,
                  cursor: 'pointer',
                }}
                onClick={() => {
                  onSelect(conv.id)
                  setOpen(false)
                }}
              >
                <Flex align="flex-start" gap={7} style={{ minWidth: 0, flex: 1 }}>
                  <MessageOutlined style={{ color: active ? '#4f46e5' : '#64748b', marginTop: 3, fontSize: 12 }} />
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <Text
                      ellipsis
                      style={{
                        display: 'block',
                        fontSize: 12,
                        fontWeight: active ? 600 : 500,
                        color: '#191919',
                      }}
                    >
                      {conv.title}
                    </Text>
                    <Text type="secondary" style={{ fontSize: 10.5 }}>
                      {dayjs(conv.lastMessageAt).fromNow()} · {conv.turnCount} lượt
                    </Text>
                  </div>
                </Flex>

                <Tooltip title="Xóa cuộc trò chuyện">
                  <Button
                    type="text"
                    size="small"
                    danger
                    icon={<DeleteOutlined style={{ fontSize: 11 }} />}
                    aria-label="Xóa cuộc trò chuyện"
                    onClick={(e) => {
                      e.stopPropagation()
                      onDelete(conv.id)
                    }}
                  />
                </Tooltip>
              </Flex>
            )
          })
        )}
      </div>
    </div>
  )

  return (
    <Popover
      trigger="click"
      open={open}
      onOpenChange={setOpen}
      placement="bottomRight"
      content={content}
    >
      <Tooltip title="Lịch sử trò chuyện">
        <Button
          type="text"
          size="small"
          icon={<HistoryOutlined />}
          disabled={disabled}
          aria-label="Lịch sử trò chuyện"
          data-testid="unified-chat-history-btn"
        />
      </Tooltip>
    </Popover>
  )
}
