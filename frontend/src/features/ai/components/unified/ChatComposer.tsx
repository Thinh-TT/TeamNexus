import React, { useMemo, useRef, useState } from 'react'
import {
  ArrowUpOutlined,
  PlusOutlined,
  StopOutlined,
  ThunderboltOutlined,
} from '@ant-design/icons'
import { Button, Flex, Input, Popover, Select, Space, Tag, Tooltip, Typography } from 'antd'
import type { TextAreaRef } from 'antd/es/input/TextArea'
import type { TaskResponse } from '../../../board/types/board.types'
import type {
  AgentChatAttachment,
  AgentChatScopeType,
  StarterPromptItem,
  UnifiedPersonaOption,
} from '../../types/unifiedAgentChat.types'
import { MAX_ATTACHED_TASKS } from '../../utils/agentChatAttachments'
import { AgentChatTaskPicker } from '../AgentChatTaskPicker'

const { Text } = Typography

interface ChatComposerProps {
  scopeType: AgentChatScopeType
  value: string
  onChange: (next: string) => void
  onSend: () => void
  onStop: () => void
  isStreaming: boolean
  disabled?: boolean
  personas: UnifiedPersonaOption[]
  persona: string | null
  onPersonaChange: (key: string | null) => void
  starterPrompts: StarterPromptItem[]
  onPickPrompt: (item: StarterPromptItem) => void
  // Board-only task attachment props
  boardTasks?: TaskResponse[]
  attachments?: AgentChatAttachment[]
  onPickTask?: (task: TaskResponse) => void
  onDetachTask?: (taskId: string) => void
}

export const ChatComposer: React.FC<ChatComposerProps> = ({
  scopeType,
  value,
  onChange,
  onSend,
  onStop,
  isStreaming,
  disabled = false,
  personas,
  persona,
  onPersonaChange,
  starterPrompts,
  onPickPrompt,
  boardTasks = [],
  attachments = [],
  onPickTask,
  onDetachTask,
}) => {
  const [pickerOpen, setPickerOpen] = useState(false)
  const [promptsOpen, setPromptsOpen] = useState(false)
  const textareaRef = useRef<TextAreaRef | null>(null)

  const slashQuery = value.startsWith('/') ? value.slice(1).trim().toLowerCase() : null

  const filteredPrompts = useMemo(() => {
    if (slashQuery === null) return starterPrompts
    if (!slashQuery) return starterPrompts
    return starterPrompts.filter(
      (p) =>
        p.title.toLowerCase().includes(slashQuery) ||
        p.category.toLowerCase().includes(slashQuery) ||
        p.description.toLowerCase().includes(slashQuery)
    )
  }, [slashQuery, starterPrompts])

  const slashMenuVisible = slashQuery !== null && filteredPrompts.length > 0 && !isStreaming

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      if (!isStreaming && value.trim()) {
        onSend()
      }
    }
  }

  const handlePromptSelect = (item: StarterPromptItem) => {
    setPromptsOpen(false)
    onPickPrompt(item)
    if (item.requiresInput) {
      setTimeout(() => {
        textareaRef.current?.focus()
      }, 20)
    }
  }

  const placeholderText =
    scopeType === 'Global'
      ? 'Hỏi về các workspace, việc quá hạn hoặc gõ / để chọn mẫu...'
      : scopeType === 'Board'
        ? 'Hỏi về bảng, kéo thẻ vào đây hoặc gõ / để chọn mẫu...'
        : 'Hỏi về workspace, tìm thẻ, tra Kho tri thức hoặc gõ /...'

  return (
    <div
      style={{
        padding: '8px 12px 12px',
        borderTop: '1px solid rgba(0, 0, 0, 0.06)',
        backgroundColor: '#ffffff',
        position: 'relative',
      }}
    >
      {/* Slash command menu */}
      {slashMenuVisible && (
        <div
          data-testid="slash-prompt-menu"
          style={{
            position: 'absolute',
            left: 12,
            right: 12,
            bottom: '100%',
            marginBottom: 4,
            backgroundColor: '#ffffff',
            border: '1px solid #e2e8f0',
            borderRadius: 10,
            boxShadow: '0 8px 24px rgba(15, 23, 42, 0.12)',
            padding: 6,
            zIndex: 30,
            maxHeight: 220,
            overflowY: 'auto',
          }}
        >
          <Text type="secondary" style={{ fontSize: 10.5, padding: '2px 8px', display: 'block' }}>
            Prompt mẫu nhanh
          </Text>
          {filteredPrompts.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => handlePromptSelect(item)}
              style={{
                width: '100%',
                textAlign: 'left',
                padding: '6px 8px',
                borderRadius: 6,
                border: 'none',
                backgroundColor: 'transparent',
                cursor: 'pointer',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 8,
              }}
            >
              <Text strong style={{ fontSize: 12, color: '#191919' }}>
                {item.title}
              </Text>
              <Tag style={{ margin: 0, fontSize: 10 }}>{item.category}</Tag>
            </button>
          ))}
        </div>
      )}

      <div
        style={{
          border: '1px solid rgba(0, 0, 0, 0.14)',
          borderRadius: 12,
          padding: '8px 10px 6px',
          backgroundColor: '#ffffff',
          boxShadow: '0 1px 3px rgba(15, 23, 42, 0.04)',
        }}
      >
        {/* Attached task chips (Board scope only, compact!) */}
        {scopeType === 'Board' && attachments.length > 0 && (
          <Flex wrap gap={4} style={{ marginBottom: 6 }} data-testid="composer-attachments">
            {attachments.map((task) => (
              <Tag
                key={task.taskId}
                color="purple"
                closable
                data-testid={`agent-chat-attachment-${task.taskId}`}
                onClose={(e) => {
                  e.preventDefault()
                  onDetachTask?.(task.taskId)
                }}
                style={{ margin: 0, fontSize: 11, borderRadius: 6, maxWidth: 180 }}
              >
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', display: 'inline-block', maxWidth: 145, verticalAlign: 'bottom' }}>
                  {task.title}
                </span>
              </Tag>
            ))}
          </Flex>
        )}

        <Input.TextArea
          ref={textareaRef}
          autoSize={{ minRows: 1, maxRows: 5 }}
          variant="borderless"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={placeholderText}
          disabled={disabled || isStreaming}
          data-testid="unified-chat-input"
          style={{
            padding: '2px 0',
            resize: 'none',
            fontSize: 13,
            lineHeight: 1.5,
          }}
        />

        <Flex justify="space-between" align="center" gap={6} style={{ marginTop: 6 }}>
          <Space size={4} wrap>
            {scopeType === 'Board' && onPickTask && (
              <Popover
                trigger="click"
                open={pickerOpen}
                onOpenChange={setPickerOpen}
                placement="topLeft"
                title={<Text style={{ fontSize: 12 }}>Đính kèm thẻ ({attachments.length}/{MAX_ATTACHED_TASKS})</Text>}
                content={
                  <AgentChatTaskPicker
                    tasks={boardTasks}
                    attachments={attachments}
                    onPick={(task) => {
                      onPickTask(task)
                      setPickerOpen(false)
                    }}
                  />
                }
              >
                <Tooltip title={`Đính kèm thẻ (${attachments.length}/${MAX_ATTACHED_TASKS})`}>
                  <Button
                    type="text"
                    size="small"
                    icon={<PlusOutlined />}
                    data-testid="agent-chat-attach-picker-button"
                    style={{ fontSize: 11.5, color: '#475569', padding: '0 6px' }}
                  >
                    Thẻ{attachments.length > 0 ? ` (${attachments.length})` : ''}
                  </Button>
                </Tooltip>
              </Popover>
            )}

            <Popover
              trigger="click"
              open={promptsOpen}
              onOpenChange={setPromptsOpen}
              placement="topLeft"
              content={
                <div style={{ width: 260, display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <Text strong style={{ fontSize: 12, marginBottom: 4 }}>
                    Prompt mẫu theo ngữ cảnh
                  </Text>
                  {starterPrompts.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handlePromptSelect(item)}
                      style={{
                        textAlign: 'left',
                        padding: '6px 8px',
                        borderRadius: 6,
                        border: 'none',
                        backgroundColor: 'transparent',
                        cursor: 'pointer',
                      }}
                    >
                      <Text strong style={{ fontSize: 12, display: 'block', color: '#191919' }}>
                        {item.title}
                      </Text>
                      <Text type="secondary" style={{ fontSize: 11 }}>
                        {item.description}
                      </Text>
                    </button>
                  ))}
                </div>
              }
            >
              <Tooltip title="Chọn Prompt mẫu (hoặc gõ /)">
                <Button
                  type="text"
                  size="small"
                  icon={<ThunderboltOutlined style={{ color: '#4f46e5' }} />}
                  data-testid="composer-prompts-btn"
                  style={{ fontSize: 11.5, color: '#475569', padding: '0 6px' }}
                >
                  Mẫu
                </Button>
              </Tooltip>
            </Popover>

            {personas.length >= 2 && (
              <Select
                size="small"
                variant="borderless"
                value={persona ?? undefined}
                onChange={(v) => onPersonaChange(v ?? null)}
                options={personas.map((p) => ({ value: p.key, label: p.displayName }))}
                disabled={isStreaming}
                data-testid="agent-chat-persona-select"
                aria-label="Vai trò trả lời"
                style={{ fontSize: 11.5, minWidth: 125 }}
                popupMatchSelectWidth={false}
              />
            )}
          </Space>

          <Space size={6}>
            {isStreaming ? (
              <Tooltip title="Dừng sinh câu trả lời">
                <Button
                  danger
                  shape="circle"
                  size="small"
                  icon={<StopOutlined />}
                  onClick={onStop}
                  data-testid="agent-chat-stop"
                  aria-label="Dừng"
                />
              </Tooltip>
            ) : (
              <Tooltip title="Gửi (Enter)">
                <Button
                  type="primary"
                  shape="circle"
                  size="small"
                  icon={<ArrowUpOutlined />}
                  onClick={onSend}
                  disabled={!value.trim() || disabled}
                  data-testid="agent-chat-send"
                  aria-label="Gửi"
                  style={
                    value.trim() && !disabled
                      ? { backgroundColor: '#4f46e5', borderColor: '#4f46e5' }
                      : undefined
                  }
                />
              </Tooltip>
            )}
          </Space>
        </Flex>
      </div>
    </div>
  )
}
