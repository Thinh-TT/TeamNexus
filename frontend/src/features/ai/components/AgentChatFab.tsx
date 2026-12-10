import React from 'react'
import { Badge, Button, Tooltip } from 'antd'
import { CloseOutlined, RobotOutlined } from '@ant-design/icons'

interface AgentChatFabProps {
  open: boolean
  /** Number of tasks currently attached; shown as a badge while the panel is closed. */
  attachedCount: number
  onToggle: () => void
}

/**
 * The floating button that opens the board's AI Agent Chat (Phase 14.5 §B).
 */
export const AgentChatFab: React.FC<AgentChatFabProps> = ({ open, attachedCount, onToggle }) => (
  <div
    style={{
      position: 'fixed',
      right: 24,
      bottom: 24,
      zIndex: 30,
      width: 52,
      height: 52,
      opacity: open ? 0 : 1,
      transform: open ? 'scale(0.85)' : 'scale(1)',
      pointerEvents: open ? 'none' : 'auto',
      transition: 'opacity 0.18s ease, transform 0.18s ease',
    }}
  >
    <Tooltip
      title={open ? '' : 'Mở AI Agent Chat của bảng'}
      placement="left"
      open={open ? false : undefined}
      getPopupContainer={(triggerNode) => triggerNode.parentElement ?? document.body}
      styles={{ root: { whiteSpace: 'nowrap', maxWidth: 'none' } }}
    >
      <Badge
        count={open ? 0 : attachedCount}
        offset={[-2, 4]}
        data-testid="agent-chat-fab-badge"
      >
        <Button
          shape="circle"
          size="large"
          icon={open ? <CloseOutlined /> : <RobotOutlined style={{ color: '#0075de' }} />}
          onClick={onToggle}
          data-testid="agent-chat-fab"
          aria-label={open ? 'Đóng AI Agent Chat' : 'Mở AI Agent Chat của bảng'}
          aria-hidden={open}
          tabIndex={open ? -1 : 0}
          style={{
            width: 52,
            height: 52,
            backgroundColor: '#ffffff',
            border: '1px solid rgba(0, 0, 0, 0.12)',
            color: '#191919',
            boxShadow: open ? 'none' : 'var(--tn-shadow-card)',
          }}
        />
      </Badge>
    </Tooltip>
  </div>
)
