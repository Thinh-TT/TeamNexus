import React, { useState } from 'react'
import { useDroppable } from '@dnd-kit/core'
import {
  ArrowUpOutlined,
  ArrowsAltOutlined,
  CloseOutlined,
  RobotOutlined,
} from '@ant-design/icons'
import { useAiAssistantStore } from '../../store/useAiAssistantStore'
import type { AgentChatAttachment, AgentChatScopeType } from '../../types/unifiedAgentChat.types'
import { MAX_ATTACHED_TASKS } from '../../utils/agentChatAttachments'

export const AGENT_CHAT_DOCK_DROPZONE_ID = 'agent-chat-dock-dropzone'

const EMPTY_ATTACHMENTS: AgentChatAttachment[] = []

export interface FloatingAiDockBarProps {
  scopeType: AgentChatScopeType
  workspaceId?: string | null
  boardId?: string | null
  enableDropzone?: boolean
  isDraggingTask?: boolean
}

const DockDroppable: React.FC<{
  enabled: boolean
  children: (isOver: boolean, setNodeRef: (el: HTMLElement | null) => void) => React.ReactNode
}> = ({ enabled, children }) => {
  const { setNodeRef, isOver } = useDroppable({
    id: AGENT_CHAT_DOCK_DROPZONE_ID,
    disabled: !enabled,
  })
  return <>{children(enabled ? isOver : false, setNodeRef)}</>
}

/**
 * Floating bottom-center Light-Violet Glass AI dock bar.
 * Visible across all authenticated pages whenever the Side Panel / Popup is closed.
 * Pressing Enter opens the Windows-style rise-up Popup and immediately sends the prompt.
 */
export const FloatingAiDockBar: React.FC<FloatingAiDockBarProps> = ({
  scopeType,
  boardId,
  enableDropzone = false,
  isDraggingTask = false,
}) => {
  const [value, setValue] = useState('')

  const isOpen = useAiAssistantStore((s) => s.isOpen)
  const openPopup = useAiAssistantStore((s) => s.openPopup)
  const submitFromDock = useAiAssistantStore((s) => s.submitFromDock)
  const detachBoardTask = useAiAssistantStore((s) => s.detachBoardTask)
  const boardAttachments = useAiAssistantStore((s) =>
    scopeType === 'Board' && boardId
      ? (s.attachmentsByBoard[boardId] ?? EMPTY_ATTACHMENTS)
      : EMPTY_ATTACHMENTS
  )

  if (isOpen) {
    return null
  }

  const placeholderText =
    scopeType === 'Global'
      ? 'Hỏi AI về toàn bộ workspace của bạn...'
      : scopeType === 'Board'
        ? 'Hỏi AI về bảng này hoặc kéo thẻ vào đây...'
        : 'Hỏi AI về workspace này...'

  const handleSubmit = () => {
    const trimmed = value.trim()
    if (!trimmed) return
    setValue('')
    submitFromDock(trimmed)
  }

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      handleSubmit()
    }
  }

  const hasText = value.trim().length > 0

  return (
    <DockDroppable enabled={enableDropzone}>
      {(isOver, setNodeRef) => (
        <div
          ref={setNodeRef}
          data-testid="ai-floating-dock-bar"
          data-scope={scopeType}
          style={{
            position: 'fixed',
            bottom: 18,
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: 950,
            width: 'min(560px, calc(100vw - 32px))',
            borderRadius: 16,
            padding: '8px 10px',
            background: 'var(--tn-violet-glass-bg)',
            backdropFilter: 'blur(20px) saturate(160%)',
            WebkitBackdropFilter: 'blur(20px) saturate(160%)',
            border: isOver
              ? '2px dashed #7c3aed'
              : isDraggingTask
                ? '1.5px dashed rgba(124, 58, 237, 0.72)'
                : '1px solid var(--tn-violet-glass-border)',
            boxShadow: 'var(--tn-violet-glass-shadow)',
            animation: isDraggingTask ? 'tnAiDockDropPulse 1.3s ease-in-out infinite' : undefined,
            transition: 'border 0.15s ease, transform 0.15s ease',
          }}
        >
          {/* Board Drag-and-drop visual hint */}
          {scopeType === 'Board' && isDraggingTask && (
            <div
              data-testid="ai-dock-drop-hint"
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 6,
                padding: '4px 8px 6px',
                marginBottom: 4,
                borderBottom: '1px dashed rgba(139, 92, 246, 0.28)',
                color: '#5b21b6',
                fontSize: 12,
                fontWeight: 600,
              }}
            >
              <RobotOutlined style={{ color: '#7c3aed' }} />
              <span>
                {isOver
                  ? 'Thả ra để đính kèm thẻ này vào Trợ lý AI'
                  : `Thả thẻ vào đây để đính kèm (tối đa ${MAX_ATTACHED_TASKS} thẻ)`}
              </span>
            </div>
          )}

          {/* Board Attached Card Chips */}
          {scopeType === 'Board' && boardAttachments.length > 0 && boardId && (
            <div
              data-testid="ai-dock-attachments"
              style={{
                display: 'flex',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: 5,
                marginBottom: 6,
                paddingBottom: 6,
                borderBottom: '1px solid rgba(139, 92, 246, 0.18)',
              }}
            >
              {boardAttachments.map((att) => (
                <span
                  key={att.taskId}
                  data-testid={`ai-dock-attachment-${att.taskId}`}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 4,
                    padding: '2px 7px',
                    borderRadius: 8,
                    backgroundColor: 'rgba(255, 255, 255, 0.78)',
                    border: '1px solid rgba(139, 92, 246, 0.28)',
                    color: '#4c1d95',
                    fontSize: 11.5,
                    fontWeight: 500,
                    maxWidth: 185,
                  }}
                >
                  <span
                    style={{
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                      maxWidth: 150,
                    }}
                  >
                    {att.title}
                  </span>
                  <button
                    type="button"
                    aria-label={`Gỡ ${att.title}`}
                    onClick={() => detachBoardTask(boardId, att.taskId)}
                    style={{
                      border: 'none',
                      background: 'transparent',
                      padding: 0,
                      display: 'inline-flex',
                      alignItems: 'center',
                      cursor: 'pointer',
                      color: '#7c3aed',
                      fontSize: 10,
                    }}
                  >
                    <CloseOutlined />
                  </button>
                </span>
              ))}
              <span
                style={{
                  marginLeft: 'auto',
                  fontSize: 10.5,
                  fontFamily: 'var(--tn-font-mono, monospace)',
                  color: '#6d28d9',
                  fontWeight: 600,
                }}
              >
                {boardAttachments.length}/{MAX_ATTACHED_TASKS}
              </span>
            </div>
          )}

          {/* Main Input Row */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <div
              aria-hidden="true"
              style={{
                width: 30,
                height: 30,
                borderRadius: 9,
                background: 'linear-gradient(135deg, #C084FC 0%, #8B5CF6 50%, #6D28D9 100%)',
                color: '#ffffff',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
                boxShadow: '0 2px 6px rgba(109, 40, 217, 0.28)',
              }}
            >
              <RobotOutlined style={{ fontSize: 15 }} />
            </div>

            <input
              type="text"
              value={value}
              onChange={(e) => setValue(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder={placeholderText}
              aria-label="Hỏi Trợ lý AI"
              data-testid="ai-floating-dock-input"
              style={{
                flex: 1,
                minWidth: 0,
                border: 'none',
                outline: 'none',
                background: 'transparent',
                color: '#1e1b4b',
                fontSize: 13.5,
                lineHeight: 1.4,
                fontWeight: 450,
              }}
            />

            <button
              type="button"
              onClick={openPopup}
              aria-label="Mở rộng khung chat AI"
              title="Mở rộng khung chat & gợi ý mẫu"
              data-testid="ai-floating-dock-expand-btn"
              style={{
                width: 30,
                height: 30,
                borderRadius: 8,
                border: '1px solid rgba(139, 92, 246, 0.24)',
                backgroundColor: 'rgba(255, 255, 255, 0.65)',
                color: '#5b21b6',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
                flexShrink: 0,
              }}
            >
              <ArrowsAltOutlined style={{ fontSize: 13 }} />
            </button>

            <button
              type="button"
              onClick={handleSubmit}
              disabled={!hasText}
              aria-label="Gửi câu hỏi AI"
              title="Gửi (Enter)"
              data-testid="ai-floating-dock-send-btn"
              style={{
                width: 30,
                height: 30,
                borderRadius: 8,
                border: 'none',
                background: hasText
                  ? 'linear-gradient(135deg, #8B5CF6 0%, #6D28D9 100%)'
                  : 'rgba(139, 92, 246, 0.20)',
                color: hasText ? '#ffffff' : 'rgba(91, 33, 182, 0.45)',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: hasText ? 'pointer' : 'not-allowed',
                flexShrink: 0,
                transition: 'background 0.15s ease',
              }}
            >
              <ArrowUpOutlined style={{ fontSize: 13 }} />
            </button>
          </div>
        </div>
      )}
    </DockDroppable>
  )
}
