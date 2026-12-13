import React, { useCallback, useEffect, useRef, useState } from 'react'
import { useDroppable } from '@dnd-kit/core'
import {
  ArrowsAltOutlined,
  CloseOutlined,
  CommentOutlined,
  CompressOutlined,
  CopyOutlined,
  DownOutlined,
  ExpandOutlined,
  LayoutOutlined,
  PlusOutlined,
  RobotOutlined,
} from '@ant-design/icons'
import { Alert, Button, Flex, Spin, Tag, Tooltip, Typography, message } from 'antd'
import type { TaskResponse } from '../../../board/types/board.types'
import { useUnifiedAgentChat } from '../../hooks/useUnifiedAgentChat'
import { useAiAssistantStore } from '../../store/useAiAssistantStore'
import type {
  AgentChatAttachment,
  AgentChatScopeType,
  StarterPromptItem,
} from '../../types/unifiedAgentChat.types'
import { attachRefusalReason } from '../../utils/agentChatAttachments'
import { AGENT_CHAT_DROPZONE_ID } from '../AgentChatPanel'
import { ChatComposer } from './ChatComposer'
import { ChatMarkdown } from './ChatMarkdown'
import { ConversationHistoryPopover } from './ConversationHistoryPopover'
import { AgentRunInlineCardView, InlineActionCard } from './InlineActionCard'
import { StarterPromptsGrid } from './StarterPromptsGrid'
import { ToolActivityAccordion } from './ToolActivityAccordion'

const { Text } = Typography

export interface UnifiedAgentChatPanelProps {
  scopeType: AgentChatScopeType
  workspaceId?: string | null
  boardId?: string | null
  width: number
  onClose: () => void
  variant?: 'side' | 'popup'
  /** Board-only optional integrations */
  enableDropzone?: boolean
  boardTasks?: TaskResponse[]
  attachRequest?: { token: number; task: AgentChatAttachment } | null
  onAttachmentsChange?: (count: number) => void
  onTaskKeyClick?: (taskKey: string) => void
}

const InnerDroppableWrapper: React.FC<{
  enabled: boolean
  children: (isOver: boolean, setNodeRef: (el: HTMLElement | null) => void) => React.ReactNode
}> = ({ enabled, children }) => {
  const { setNodeRef, isOver } = useDroppable({
    id: AGENT_CHAT_DROPZONE_ID,
    disabled: !enabled,
  })
  return <>{children(enabled ? isOver : false, setNodeRef)}</>
}

/**
 * Rovo-grade unified multi-scope AI Agent Chat panel (Phase 17).
 * Supports Global, Workspace, and Board scopes, live streaming tool steps,
 * inline Accountability approval cards, Markdown rendering, and starter/slash prompts.
 */
export const UnifiedAgentChatPanel: React.FC<UnifiedAgentChatPanelProps> = ({
  scopeType,
  workspaceId,
  boardId,
  width,
  onClose,
  variant = 'side',
  enableDropzone = false,
  boardTasks = [],
  attachRequest,
  onAttachmentsChange,
  onTaskKeyClick,
}) => {
  const [input, setInput] = useState('')
  const [showScrollBottom, setShowScrollBottom] = useState(false)
  const scrollRef = useRef<HTMLDivElement | null>(null)
  const isUserScrollingRef = useRef(false)
  const lastConsumedTokenRef = useRef(0)

  const panelMode = useAiAssistantStore((s) => s.panelMode)
  const togglePanelMode = useAiAssistantStore((s) => s.togglePanelMode)
  const switchSurfaceMode = useAiAssistantStore((s) => s.switchSurfaceMode)
  const pendingPrompt = useAiAssistantStore((s) => s.pendingPrompt)
  const consumePendingPrompt = useAiAssistantStore((s) => s.consumePendingPrompt)

  const {
    bootstrapLoading,
    turnsLoading,
    model,
    scopeLabel,
    personas,
    persona,
    setPersona,
    starterPrompts,
    conversations,
    activeConversationId,
    turns,
    streamingAnswer,
    activeToolSteps,
    liveActionCards,
    liveAgentRuns,
    attachments,
    status,
    error,
    actionBusyIds,
    ask,
    cancel,
    startNewChat,
    selectConversation,
    deleteConversation,
    attach,
    detach,
    approveAction,
    rejectAction,
    undoAction,
    refreshAgentRun,
    saveComment,
    clearError,
  } = useUnifiedAgentChat({
    scopeType,
    workspaceId,
    boardId,
    enabled: true,
  })

  const isStreaming = status === 'streaming'

  // Handle board drag-and-drop / "Gửi vào AI Chat" attach requests
  useEffect(() => {
    if (!attachRequest || scopeType !== 'Board') return
    const reason = attachRefusalReason(attachments, attachRequest.task.taskId)
    if (reason) {
      message.warning(reason)
      return
    }
    attach(attachRequest.task)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attachRequest?.token])

  useEffect(() => {
    onAttachmentsChange?.(attachments.length)
  }, [attachments.length, onAttachmentsChange])

  useEffect(() => {
    if (!pendingPrompt || pendingPrompt.token <= lastConsumedTokenRef.current) return
    lastConsumedTokenRef.current = pendingPrompt.token
    consumePendingPrompt(pendingPrompt.token)
    isUserScrollingRef.current = false
    void ask(pendingPrompt.text)
  }, [pendingPrompt, consumePendingPrompt, ask])

  const handleScroll = useCallback(() => {
    const node = scrollRef.current
    if (!node) return
    const dist = node.scrollHeight - node.scrollTop - node.clientHeight
    const far = dist > 90
    setShowScrollBottom(far)
    isUserScrollingRef.current = far
  }, [])

  const scrollToBottom = useCallback((smooth = true) => {
    const node = scrollRef.current
    if (node && typeof node.scrollTo === 'function') {
      isUserScrollingRef.current = false
      setShowScrollBottom(false)
      node.scrollTo({ top: node.scrollHeight, behavior: smooth ? 'smooth' : 'auto' })
    }
  }, [])

  useEffect(() => {
    const node = scrollRef.current
    if (node && typeof node.scrollTo === 'function' && !isUserScrollingRef.current) {
      node.scrollTo({ top: node.scrollHeight })
    }
  }, [turns, streamingAnswer, activeToolSteps, liveActionCards])

  const handleSend = useCallback(async () => {
    if (!input.trim() || isStreaming) return
    const text = input
    setInput('')
    isUserScrollingRef.current = false
    setShowScrollBottom(false)
    await ask(text)
  }, [ask, input, isStreaming])

  const handlePickPrompt = useCallback(
    (item: StarterPromptItem) => {
      if (item.requiresInput) {
        setInput(item.prompt)
        return
      }
      setInput('')
      isUserScrollingRef.current = false
      void ask(item.prompt)
    },
    [ask]
  )

  const handlePickBoardTask = (task: TaskResponse) => {
    const reason = attachRefusalReason(attachments, task.id)
    if (reason) {
      message.warning(reason)
      return
    }
    attach({ taskId: task.id, title: task.title })
  }

  const handleCopyText = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text)
      message.success('Đã sao chép câu trả lời')
    } catch {
      // Ignore clipboard failures
    }
  }

  const handleSaveAsComment = async (text: string) => {
    if (attachments.length === 0) return
    const truncated = text.length > 2000 ? text.slice(0, 2000) : text
    const log = await saveComment(attachments[0].taskId, truncated)
    if (log) {
      message.success('Đã tạo đề xuất bình luận — chờ Manager duyệt')
    }
  }

  const personaDisplayName = (key?: string | null) =>
    personas.find((p) => p.key === key)?.displayName ?? key ?? 'TeamNexus Agent'

  const scopeBadgeText =
    scopeType === 'Global'
      ? 'Toàn bộ không gian'
      : scopeType === 'Board'
        ? `Bảng · ${scopeLabel || 'Kanban'}`
        : `Workspace · ${scopeLabel || ''}`

  const isPopup = variant === 'popup'

  return (
    <InnerDroppableWrapper enabled={enableDropzone}>
      {(isOver, setNodeRef) => (
        <aside
          ref={setNodeRef}
          data-testid="unified-agent-chat-panel"
          data-scope={scopeType}
          data-variant={variant}
          data-board-id={boardId ?? undefined}
          aria-label="Trợ lý AI TeamNexus"
          style={
            isPopup
              ? {
                  width: '100%',
                  minWidth: 0,
                  maxWidth: '100%',
                  height: '100%',
                  display: 'flex',
                  flexDirection: 'column',
                  backgroundColor: 'transparent',
                  position: 'relative',
                }
              : {
                  width,
                  minWidth: width,
                  maxWidth: width,
                  height: '100%',
                  display: 'flex',
                  flexDirection: 'column',
                  backgroundColor: '#ffffff',
                  borderLeft: isOver ? '2px dashed #4f46e5' : '1px solid rgba(0, 0, 0, 0.08)',
                  boxShadow: isOver
                    ? '-4px 0 16px rgba(79, 70, 229, 0.14)'
                    : '-2px 0 8px rgba(15, 23, 42, 0.04)',
                  position: 'relative',
                  transition: 'border-left 0.15s ease',
                }
          }
        >
          {/* Drag-and-drop overlay (ONLY visible when actively dragging a card over the panel) */}
          {isOver && (
            <div
              style={{
                position: 'absolute',
                inset: 0,
                backgroundColor: 'rgba(238, 242, 255, 0.9)',
                zIndex: 40,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 8,
                pointerEvents: 'none',
              }}
            >
              <RobotOutlined style={{ fontSize: 28, color: '#4f46e5' }} />
              <Text strong style={{ color: '#3730a3', fontSize: 13.5 }}>
                Thả thẻ vào đây để đính kèm ngữ cảnh
              </Text>
            </div>
          )}

          {/* Minimal 1-row Rovo Header */}
          <Flex
            justify="space-between"
            align="center"
            gap={8}
            style={{
              padding: '10px 12px',
              borderBottom: isPopup ? '1px solid rgba(139, 92, 246, 0.18)' : '1px solid rgba(0, 0, 0, 0.07)',
              backgroundColor: isPopup ? 'rgba(255, 255, 255, 0.72)' : '#ffffff',
              flexShrink: 0,
            }}
          >
            <Flex align="center" gap={8} style={{ minWidth: 0, flex: 1 }}>
              <div
                style={{
                  width: 26,
                  height: 26,
                  borderRadius: 7,
                  background: 'linear-gradient(135deg, #4f46e5 0%, #7c3aed 100%)',
                  color: '#ffffff',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                <RobotOutlined style={{ fontSize: 14 }} />
              </div>

              <div style={{ minWidth: 0, flex: 1 }}>
                <Flex align="center" gap={6} style={{ minWidth: 0 }}>
                  <Text strong style={{ fontSize: 13, color: '#191919', whiteSpace: 'nowrap' }}>
                    Trợ lý AI
                  </Text>
                  <Tag
                    data-testid="unified-chat-scope-pill"
                    style={{
                      margin: 0,
                      fontSize: 10.5,
                      lineHeight: '17px',
                      padding: '0 6px',
                      borderRadius: 9999,
                      color: '#4f46e5',
                      borderColor: '#e0e7ff',
                      backgroundColor: '#eef2ff',
                      fontWeight: 600,
                      maxWidth: 165,
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {scopeBadgeText}
                  </Tag>
                </Flex>
                {model && (
                  <Text type="secondary" style={{ fontSize: 10.5, display: 'block', lineHeight: 1.2 }}>
                    {model} · 19 công cụ
                  </Text>
                )}
              </div>
            </Flex>

            <Flex align="center" gap={2} style={{ flexShrink: 0 }}>
              <ConversationHistoryPopover
                conversations={conversations}
                activeConversationId={activeConversationId}
                onSelect={(id) => void selectConversation(id)}
                onNewChat={startNewChat}
                onDelete={(id) => void deleteConversation(id)}
                disabled={isStreaming}
              />

              <Tooltip title="Cuộc trò chuyện mới">
                <Button
                  type="text"
                  size="small"
                  icon={<PlusOutlined />}
                  onClick={startNewChat}
                  disabled={isStreaming}
                  aria-label="Cuộc trò chuyện mới"
                  data-testid="unified-chat-new-btn"
                />
              </Tooltip>

              <Tooltip title={isPopup ? 'Ghim sang cạnh phải' : 'Mở dạng Popup giữa màn hình'}>
                <Button
                  type="text"
                  size="small"
                  icon={isPopup ? <LayoutOutlined /> : <ArrowsAltOutlined />}
                  onClick={() => switchSurfaceMode(isPopup ? 'side' : 'popup')}
                  aria-label={isPopup ? 'Ghim sang cạnh phải' : 'Mở dạng Popup giữa màn hình'}
                  data-testid="unified-chat-switch-surface"
                />
              </Tooltip>

              {!isPopup && (
                <Tooltip title={panelMode === 'wide' ? 'Thu gọn (Compact)' : 'Mở rộng (Wide)'}>
                  <Button
                    type="text"
                    size="small"
                    icon={panelMode === 'wide' ? <CompressOutlined /> : <ExpandOutlined />}
                    onClick={togglePanelMode}
                    aria-label="Chuyển kích thước khung chat"
                    data-testid="unified-chat-resize-mode-btn"
                  />
                </Tooltip>
              )}

              <Button
                type="text"
                size="small"
                icon={<CloseOutlined />}
                onClick={onClose}
                aria-label="Đóng Trợ lý AI"
                data-testid="agent-chat-close"
              />
            </Flex>
          </Flex>

          {/* Messages Viewport */}
          <div
            style={{
              flex: 1,
              minHeight: 0,
              position: 'relative',
              display: 'flex',
              flexDirection: 'column',
              backgroundColor: isPopup ? 'rgba(255, 255, 255, 0.56)' : '#fafafa',
            }}
          >
            <div
              ref={scrollRef}
              onScroll={handleScroll}
              data-testid="unified-chat-messages"
              style={{
                flex: 1,
                overflowY: 'auto',
                scrollbarGutter: 'stable',
                padding: '12px 14px',
                display: 'flex',
                flexDirection: 'column',
                gap: 14,
              }}
            >
              {(bootstrapLoading || turnsLoading) && turns.length === 0 && !isStreaming && (
                <Flex align="center" justify="center" gap={8} style={{ flex: 1, padding: 24 }}>
                  <Spin size="small" />
                  <Text type="secondary" style={{ fontSize: 12 }}>
                    Đang tải hội thoại...
                  </Text>
                </Flex>
              )}

              {!bootstrapLoading && !turnsLoading && turns.length === 0 && !isStreaming && (
                <StarterPromptsGrid
                  scopeType={scopeType}
                  scopeLabel={scopeLabel || (scopeType === 'Global' ? 'TeamNexus' : 'hiện tại')}
                  prompts={starterPrompts}
                  onSelectPrompt={handlePickPrompt}
                />
              )}

              {turns.map((turn) => {
                if (turn.role === 'user') {
                  return (
                    <Flex key={turn.id} justify="flex-end" style={{ width: '100%' }}>
                      <div
                        style={{
                          maxWidth: '86%',
                          backgroundColor: '#4f46e5',
                          color: '#ffffff',
                          borderRadius: '14px 14px 3px 14px',
                          padding: '8px 12px',
                          fontSize: 13,
                          lineHeight: 1.5,
                          whiteSpace: 'pre-wrap',
                          wordBreak: 'break-word',
                          boxShadow: '0 1px 2px rgba(79, 70, 229, 0.18)',
                        }}
                      >
                        {turn.attachments.length > 0 && (
                          <Flex wrap gap={4} style={{ marginBottom: 6 }}>
                            {turn.attachments.map((att) => (
                              <span
                                key={att.taskId}
                                style={{
                                  fontSize: 10.5,
                                  padding: '1px 6px',
                                  borderRadius: 4,
                                  backgroundColor: 'rgba(255,255,255,0.18)',
                                }}
                              >
                                {att.title}
                              </span>
                            ))}
                          </Flex>
                        )}
                        {turn.content}
                      </div>
                    </Flex>
                  )
                }

                // Assistant Editorial Message (Rovo-style)
                return (
                  <div
                    key={turn.id}
                    data-testid={`assistant-turn-${turn.id}`}
                    style={{
                      width: '100%',
                      backgroundColor: '#ffffff',
                      border: '1px solid rgba(0, 0, 0, 0.07)',
                      borderRadius: 12,
                      padding: '10px 12px',
                      boxShadow: '0 1px 2px rgba(15, 23, 42, 0.03)',
                    }}
                  >
                    <Flex justify="space-between" align="center" style={{ marginBottom: 6 }}>
                      <Flex align="center" gap={6}>
                        <RobotOutlined style={{ color: '#4f46e5', fontSize: 12.5 }} />
                        <Text strong style={{ fontSize: 11.5, color: '#475569' }}>
                          {personaDisplayName(turn.personaKey)}
                        </Text>
                      </Flex>

                      <Flex align="center" gap={2}>
                        <Tooltip title="Sao chép">
                          <Button
                            type="text"
                            size="small"
                            icon={<CopyOutlined style={{ fontSize: 11.5, color: '#64748b' }} />}
                            onClick={() => void handleCopyText(turn.content)}
                            aria-label="Sao chép câu trả lời"
                          />
                        </Tooltip>
                        {scopeType === 'Board' && attachments.length > 0 && (
                          <Tooltip title="Lưu thành bình luận trên thẻ đã gắn">
                            <Button
                              type="text"
                              size="small"
                              icon={<CommentOutlined style={{ fontSize: 11.5, color: '#64748b' }} />}
                              onClick={() => void handleSaveAsComment(turn.content)}
                              aria-label="Lưu thành bình luận"
                            />
                          </Tooltip>
                        )}
                      </Flex>
                    </Flex>

                    <ToolActivityAccordion steps={turn.toolTrace} />

                    {turn.content && (
                      <ChatMarkdown content={turn.content} onTaskKeyClick={onTaskKeyClick} />
                    )}

                    {turn.actionCards.map((card) => (
                      <InlineActionCard
                        key={card.actionLogId}
                        card={card}
                        busy={Boolean(actionBusyIds[card.actionLogId])}
                        onApprove={approveAction}
                        onReject={rejectAction}
                        onUndo={undoAction}
                        onTaskKeyClick={onTaskKeyClick}
                      />
                    ))}

                    {turn.agentRuns?.map((run) => (
                      <AgentRunInlineCardView
                        key={run.runId}
                        run={run}
                        busy={Boolean(actionBusyIds[run.runId])}
                        onRefresh={refreshAgentRun}
                      />
                    ))}
                  </div>
                )
              })}

              {/* Live Streaming Turn */}
              {isStreaming && (
                <div
                  data-testid="unified-chat-streaming-turn"
                  aria-live="polite"
                  style={{
                    width: '100%',
                    backgroundColor: '#ffffff',
                    border: '1px solid #c7d2fe',
                    borderRadius: 12,
                    padding: '10px 12px',
                    boxShadow: '0 2px 10px rgba(79, 70, 229, 0.08)',
                  }}
                >
                  <Flex align="center" gap={6} style={{ marginBottom: 6 }}>
                    <Spin size="small" />
                    <Text strong style={{ fontSize: 11.5, color: '#4f46e5' }}>
                      {personaDisplayName(persona)} đang xử lý...
                    </Text>
                  </Flex>

                  <ToolActivityAccordion steps={activeToolSteps} isLive />

                  {streamingAnswer && (
                    <ChatMarkdown content={streamingAnswer} onTaskKeyClick={onTaskKeyClick} />
                  )}

                  {liveActionCards.map((card) => (
                    <InlineActionCard
                      key={card.actionLogId}
                      card={card}
                      busy={Boolean(actionBusyIds[card.actionLogId])}
                      onApprove={approveAction}
                      onReject={rejectAction}
                      onUndo={undoAction}
                      onTaskKeyClick={onTaskKeyClick}
                    />
                  ))}

                  {liveAgentRuns.map((run) => (
                    <AgentRunInlineCardView
                      key={run.runId}
                      run={run}
                      busy={Boolean(actionBusyIds[run.runId])}
                      onRefresh={refreshAgentRun}
                    />
                  ))}
                </div>
              )}
            </div>

            {showScrollBottom && (
              <Tooltip title="Cuộn xuống mới nhất">
                <Button
                  shape="circle"
                  size="small"
                  icon={<DownOutlined />}
                  onClick={() => scrollToBottom(true)}
                  aria-label="Cuộn xuống mới nhất"
                  style={{
                    position: 'absolute',
                    bottom: 10,
                    right: 14,
                    zIndex: 10,
                    boxShadow: '0 2px 8px rgba(0,0,0,0.14)',
                  }}
                />
              </Tooltip>
            )}
          </div>

          {error && (
            <Alert
              type="error"
              title={<span style={{ fontSize: 12 }}>{error}</span>}
              closable
              onClose={clearError}
              style={{ margin: '6px 12px 0', fontSize: 12 }}
            />
          )}

          <ChatComposer
            scopeType={scopeType}
            value={input}
            onChange={setInput}
            onSend={() => void handleSend()}
            onStop={cancel}
            isStreaming={isStreaming}
            personas={personas}
            persona={persona}
            onPersonaChange={setPersona}
            starterPrompts={starterPrompts}
            onPickPrompt={handlePickPrompt}
            boardTasks={boardTasks}
            attachments={attachments}
            onPickTask={handlePickBoardTask}
            onDetachTask={detach}
          />
        </aside>
      )}
    </InnerDroppableWrapper>
  )
}
