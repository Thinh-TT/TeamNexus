import { useCallback, useEffect, useRef, useState } from 'react'
import { aiActionApi } from '../services/aiActionApi'
import { agentApi } from '../services/agentApi'
import { unifiedAgentChatApi } from '../services/unifiedAgentChatApi'
import { buildScopeKey, useAiAssistantStore } from '../store/useAiAssistantStore'
import { attachTask, detachTask, MAX_ATTACHED_TASKS, toRequestIds } from '../utils/agentChatAttachments'
import { redactIdentifiers } from '../utils/redactIdentifiers'
import type {
  AgentChatAttachment,
  AgentChatScopeType,
  AgentChatTurnItem,
  AgentConversationSummary,
  AgentInlineActionCard,
  AgentRunInlineCard,
  AgentToolTraceItem,
  AiActionLog,
  StarterPromptItem,
  UnifiedPersonaOption,
} from '../types/unifiedAgentChat.types'

export type UnifiedChatStatus = 'idle' | 'loading' | 'streaming' | 'saving' | 'error'

const EMPTY_ATTACHMENTS: AgentChatAttachment[] = []

export interface UseUnifiedAgentChatOptions {
  scopeType: AgentChatScopeType
  workspaceId?: string | null
  boardId?: string | null
  /** Only fetches bootstrap/turns when enabled (panel is open). */
  enabled?: boolean
}

export interface UseUnifiedAgentChatReturn {
  bootstrapLoading: boolean
  turnsLoading: boolean
  model: string | null
  scopeLabel: string
  canApproveInScope: boolean
  personas: UnifiedPersonaOption[]
  persona: string | null
  setPersona: (key: string | null) => void
  starterPrompts: StarterPromptItem[]
  conversations: AgentConversationSummary[]
  activeConversationId: string | null
  turns: AgentChatTurnItem[]
  streamingAnswer: string
  activeToolSteps: AgentToolTraceItem[]
  liveActionCards: AgentInlineActionCard[]
  liveAgentRuns: AgentRunInlineCard[]
  attachments: AgentChatAttachment[]
  status: UnifiedChatStatus
  error: string | null
  actionBusyIds: Record<string, boolean>
  ask: (message: string) => Promise<void>
  cancel: () => void
  startNewChat: () => void
  selectConversation: (conversationId: string) => Promise<void>
  deleteConversation: (conversationId: string) => Promise<void>
  attach: (task: AgentChatAttachment) => void
  detach: (taskId: string) => void
  clearAttachments: () => void
  approveAction: (actionLogId: string) => Promise<void>
  rejectAction: (actionLogId: string, note?: string | null) => Promise<void>
  undoAction: (actionLogId: string) => Promise<void>
  refreshAgentRun: (runId: string) => Promise<void>
  saveComment: (taskId: string, content: string) => Promise<AiActionLog | null>
  clearError: () => void
  reloadBootstrap: () => Promise<void>
}

export function useUnifiedAgentChat({
  scopeType,
  workspaceId,
  boardId,
  enabled = true,
}: UseUnifiedAgentChatOptions): UseUnifiedAgentChatReturn {
  const scopeKey = buildScopeKey(scopeType, workspaceId, boardId)
  const storedConversationId = useAiAssistantStore(
    (s) => s.activeConversationByScope[scopeKey] ?? null
  )
  const setActiveConversationStore = useAiAssistantStore((s) => s.setActiveConversation)
  const attachBoardTaskStore = useAiAssistantStore((s) => s.attachBoardTask)
  const detachBoardTaskStore = useAiAssistantStore((s) => s.detachBoardTask)
  const clearBoardAttachmentsStore = useAiAssistantStore((s) => s.clearBoardAttachments)
  const isBoardScoped = scopeType === 'Board' && Boolean(boardId)
  const storeBoardAttachments = useAiAssistantStore((s) =>
    isBoardScoped && boardId ? (s.attachmentsByBoard[boardId] ?? EMPTY_ATTACHMENTS) : EMPTY_ATTACHMENTS
  )

  const [bootstrapLoading, setBootstrapLoading] = useState(false)
  const [turnsLoading, setTurnsLoading] = useState(false)
  const [model, setModel] = useState<string | null>(null)
  const [scopeLabel, setScopeLabel] = useState<string>('')
  const [canApproveInScope, setCanApproveInScope] = useState(false)
  const [personas, setPersonas] = useState<UnifiedPersonaOption[]>([])
  const [persona, setPersonaState] = useState<string | null>(null)
  const [starterPrompts, setStarterPrompts] = useState<StarterPromptItem[]>([])
  const [conversations, setConversations] = useState<AgentConversationSummary[]>([])
  const [turns, setTurns] = useState<AgentChatTurnItem[]>([])
  const [streamingAnswer, setStreamingAnswer] = useState('')
  const [activeToolSteps, setActiveToolSteps] = useState<AgentToolTraceItem[]>([])
  const [liveActionCards, setLiveActionCards] = useState<AgentInlineActionCard[]>([])
  const [liveAgentRuns, setLiveAgentRuns] = useState<AgentRunInlineCard[]>([])
  const [localAttachments, setLocalAttachments] = useState<AgentChatAttachment[]>([])
  const attachments = isBoardScoped ? storeBoardAttachments : localAttachments
  const [status, setStatus] = useState<UnifiedChatStatus>('idle')
  const [error, setError] = useState<string | null>(null)
  const [actionBusyIds, setActionBusyIds] = useState<Record<string, boolean>>({})

  const abortRef = useRef<AbortController | null>(null)
  const answerAccRef = useRef('')
  const personaRef = useRef<string | null>(null)
  const attachmentsRef = useRef<AgentChatAttachment[]>([])
  const activeConvRef = useRef<string | null>(storedConversationId)

  useEffect(() => {
    activeConvRef.current = storedConversationId
  }, [storedConversationId])

  useEffect(() => {
    attachmentsRef.current = attachments
  }, [attachments])

  const setPersona = useCallback((key: string | null) => {
    const next = key && key.trim() ? key : null
    personaRef.current = next
    setPersonaState(next)
  }, [])

  const loadTurnsForConversation = useCallback(async (conversationId: string) => {
    setTurnsLoading(true)
    try {
      const data = await unifiedAgentChatApi.getTurns(conversationId)
      setTurns(data)
    } catch (err: unknown) {
      setError(extractErrMsg(err, 'Không thể tải lịch sử hội thoại.'))
    } finally {
      setTurnsLoading(false)
    }
  }, [])

  const runBootstrap = useCallback(
    async (isCancelled: () => boolean, showLoading: boolean) => {
      if (!enabled) return
      if (scopeType === 'Workspace' && !workspaceId) return
      if (scopeType === 'Board' && (!workspaceId || !boardId)) return

      if (showLoading) {
        setBootstrapLoading(true)
      }

      try {
        const data = await unifiedAgentChatApi.bootstrap({
          scopeType,
          workspaceId,
          boardId,
          attachedTaskCount: attachmentsRef.current.length,
        })

        if (isCancelled()) return

        setError(null)
        setModel(data.model)
        setScopeLabel(data.scopeLabel)
        setCanApproveInScope(data.canApproveInScope)
        setPersonas(data.personas ?? [])
        setStarterPrompts(data.starterPrompts ?? [])
        setConversations(data.recentConversations ?? [])

        if (!personaRef.current && data.defaultPersona) {
          personaRef.current = data.defaultPersona
          setPersonaState(data.defaultPersona)
        }

        const currentConvId = activeConvRef.current
        if (currentConvId && data.recentConversations.some((c) => c.id === currentConvId)) {
          await loadTurnsForConversation(currentConvId)
        } else if (currentConvId) {
          setActiveConversationStore(scopeKey, null)
          activeConvRef.current = null
          setTurns([])
        } else {
          setTurns([])
        }
      } catch (err: unknown) {
        if (!isCancelled()) {
          setError(extractErrMsg(err, 'Không thể khởi tạo Trợ lý AI.'))
        }
      } finally {
        if (!isCancelled()) {
          setBootstrapLoading(false)
        }
      }
    },
    [enabled, scopeType, workspaceId, boardId, scopeKey, loadTurnsForConversation, setActiveConversationStore]
  )

  const reloadBootstrap = useCallback(async () => {
    await runBootstrap(() => false, true)
  }, [runBootstrap])

  useEffect(() => {
    if (!enabled) return
    if (scopeType === 'Workspace' && !workspaceId) return
    if (scopeType === 'Board' && (!workspaceId || !boardId)) return

    let cancelled = false

    const run = async () => {
      try {
        const data = await unifiedAgentChatApi.bootstrap({
          scopeType,
          workspaceId,
          boardId,
          attachedTaskCount: attachmentsRef.current.length,
        })

        if (cancelled) return

        setError(null)
        setModel(data.model)
        setScopeLabel(data.scopeLabel)
        setCanApproveInScope(data.canApproveInScope)
        setPersonas(data.personas ?? [])
        setStarterPrompts(data.starterPrompts ?? [])
        setConversations(data.recentConversations ?? [])

        if (!personaRef.current && data.defaultPersona) {
          personaRef.current = data.defaultPersona
          setPersonaState(data.defaultPersona)
        }

        const currentConvId = activeConvRef.current
        if (currentConvId && data.recentConversations.some((c) => c.id === currentConvId)) {
          setTurnsLoading(true)
          try {
            const loadedTurns = await unifiedAgentChatApi.getTurns(currentConvId)
            if (!cancelled) {
              setTurns(loadedTurns)
            }
          } catch (err: unknown) {
            if (!cancelled) {
              setError(extractErrMsg(err, 'Không thể tải lịch sử hội thoại.'))
            }
          } finally {
            if (!cancelled) {
              setTurnsLoading(false)
            }
          }
        } else if (currentConvId) {
          setActiveConversationStore(scopeKey, null)
          activeConvRef.current = null
          setTurns([])
        } else {
          setTurns([])
        }
      } catch (err: unknown) {
        if (!cancelled) {
          setError(extractErrMsg(err, 'Không thể khởi tạo Trợ lý AI.'))
        }
      } finally {
        if (!cancelled) {
          setBootstrapLoading(false)
        }
      }
    }

    void run()

    return () => {
      cancelled = true
    }
  }, [enabled, scopeType, workspaceId, boardId, scopeKey, setActiveConversationStore])

  useEffect(() => {
    return () => {
      abortRef.current?.abort()
    }
  }, [])

  const clearError = useCallback(() => {
    setError(null)
    setStatus((s) => (s === 'error' ? 'idle' : s))
  }, [])

  const cancel = useCallback(() => {
    abortRef.current?.abort()
    abortRef.current = null
    answerAccRef.current = ''
    setStreamingAnswer('')
    setActiveToolSteps([])
    setStatus('idle')
  }, [])

  const startNewChat = useCallback(() => {
    abortRef.current?.abort()
    activeConvRef.current = null
    setActiveConversationStore(scopeKey, null)
    setTurns([])
    setStreamingAnswer('')
    setActiveToolSteps([])
    setLiveActionCards([])
    setLiveAgentRuns([])
    setError(null)
    setStatus('idle')
  }, [scopeKey, setActiveConversationStore])

  const selectConversation = useCallback(
    async (conversationId: string) => {
      abortRef.current?.abort()
      activeConvRef.current = conversationId
      setActiveConversationStore(scopeKey, conversationId)
      setStreamingAnswer('')
      setActiveToolSteps([])
      setLiveActionCards([])
      setLiveAgentRuns([])
      setError(null)
      await loadTurnsForConversation(conversationId)
    },
    [scopeKey, setActiveConversationStore, loadTurnsForConversation]
  )

  const deleteConversation = useCallback(
    async (conversationId: string) => {
      try {
        await unifiedAgentChatApi.deleteConversation(conversationId)
        setConversations((prev) => prev.filter((c) => c.id !== conversationId))
        if (activeConvRef.current === conversationId) {
          startNewChat()
        }
      } catch (err: unknown) {
        setError(extractErrMsg(err, 'Không thể xóa cuộc trò chuyện.'))
      }
    },
    [startNewChat]
  )

  const attach = useCallback(
    (task: AgentChatAttachment) => {
      if (isBoardScoped && boardId) {
        attachBoardTaskStore(boardId, task)
        attachmentsRef.current = useAiAssistantStore.getState().attachmentsByBoard[boardId] ?? []
        return
      }
      setLocalAttachments((prev) => {
        const next = attachTask(prev, task)
        attachmentsRef.current = next
        return next
      })
    },
    [isBoardScoped, boardId, attachBoardTaskStore]
  )

  const detach = useCallback(
    (taskId: string) => {
      if (isBoardScoped && boardId) {
        detachBoardTaskStore(boardId, taskId)
        attachmentsRef.current = useAiAssistantStore.getState().attachmentsByBoard[boardId] ?? []
        return
      }
      setLocalAttachments((prev) => {
        const next = detachTask(prev, taskId)
        attachmentsRef.current = next
        return next
      })
    },
    [isBoardScoped, boardId, detachBoardTaskStore]
  )

  const clearAttachments = useCallback(() => {
    if (isBoardScoped && boardId) {
      clearBoardAttachmentsStore(boardId)
      attachmentsRef.current = []
      return
    }
    attachmentsRef.current = []
    setLocalAttachments([])
  }, [isBoardScoped, boardId, clearBoardAttachmentsStore])

  const ask = useCallback(
    async (rawMessage: string) => {
      const trimmed = rawMessage.trim()
      if (!trimmed || status === 'streaming') return

      setError(null)
      setStreamingAnswer('')
      setActiveToolSteps([])
      setLiveActionCards([])
      setLiveAgentRuns([])
      answerAccRef.current = ''

      const activeAttachments =
        isBoardScoped && boardId
          ? (useAiAssistantStore.getState().attachmentsByBoard[boardId] ?? attachmentsRef.current)
          : attachmentsRef.current

      const optimisticUserTurn: AgentChatTurnItem = {
        id: localId(),
        role: 'user',
        content: trimmed,
        personaKey: personaRef.current,
        attachments: [...activeAttachments],
        toolTrace: [],
        actionCards: [],
        createdAt: new Date().toISOString(),
      }

      setTurns((prev) => [...prev, optimisticUserTurn])
      setStatus('streaming')

      const controller = new AbortController()
      abortRef.current = controller

      let streamConvId = activeConvRef.current
      let finalAnswer = ''
      let finalTurnId: string | null = null
      let finalTrace: AgentToolTraceItem[] = []
      let finalCards: AgentInlineActionCard[] = []
      const collectedRuns: AgentRunInlineCard[] = []
      const collectedTools: AgentToolTraceItem[] = []
      const collectedCards: AgentInlineActionCard[] = []

      try {
        await unifiedAgentChatApi.stream(
          {
            conversationId: streamConvId,
            scopeType,
            workspaceId: scopeType === 'Global' ? null : (workspaceId ?? null),
            boardId: scopeType === 'Board' ? (boardId ?? null) : null,
            message: trimmed,
            persona: personaRef.current,
            attachedTaskIds:
              scopeType === 'Board' ? toRequestIds(activeAttachments) : [],
          },
          {
            signal: controller.signal,
            onEvent: ({ event, data }) => {
              if (event === 'meta' && data?.conversationId) {
                streamConvId = data.conversationId
                activeConvRef.current = streamConvId
                setActiveConversationStore(scopeKey, streamConvId)
              } else if (event === 'tool_start' && data) {
                const step: AgentToolTraceItem = {
                  callId: String(data.callId ?? localId()),
                  name: String(data.name ?? 'tool'),
                  label: String(data.label ?? data.name ?? 'Đang xử lý'),
                  status: 'running',
                  summary: null,
                  durationMs: 0,
                  decisionSource: null,
                  isError: false,
                }
                collectedTools.push(step)
                setActiveToolSteps([...collectedTools])
              } else if (event === 'tool_result' && data) {
                const idx = collectedTools.findIndex((t) => t.callId === data.callId)
                const completed: AgentToolTraceItem = {
                  callId: String(data.callId ?? localId()),
                  name: String(data.name ?? 'tool'),
                  label: String(data.label ?? data.name ?? 'Công cụ'),
                  status: data.isError ? 'error' : 'completed',
                  summary: data.summary ?? null,
                  durationMs: Number(data.durationMs ?? 0),
                  decisionSource: data.decisionSource ?? null,
                  isError: Boolean(data.isError),
                }
                if (idx >= 0) {
                  collectedTools[idx] = completed
                } else {
                  collectedTools.push(completed)
                }
                setActiveToolSteps([...collectedTools])
              } else if (event === 'action_card' && data) {
                const card = data as AgentInlineActionCard
                if (!collectedCards.some((c) => c.actionLogId === card.actionLogId)) {
                  collectedCards.push(card)
                  setLiveActionCards([...collectedCards])
                }
              } else if (event === 'agent_run' && data) {
                const runCard = data as AgentRunInlineCard
                collectedRuns.push(runCard)
                setLiveAgentRuns([...collectedRuns])
              } else if (event === 'delta' && data?.text) {
                answerAccRef.current += String(data.text)
                setStreamingAnswer(redactIdentifiers(answerAccRef.current))
              } else if (event === 'done' && data) {
                finalAnswer = String(data.answer ?? answerAccRef.current)
                finalTurnId = data.turnId ?? null
                if (Array.isArray(data.toolTrace)) {
                  finalTrace = data.toolTrace
                }
                if (Array.isArray(data.actionCards)) {
                  finalCards = data.actionCards
                }
              }
            },
          }
        )

        if (controller.signal.aborted) return

        const resolvedAnswer = redactIdentifiers(finalAnswer || answerAccRef.current)
        const assistantTurn: AgentChatTurnItem = {
          id: finalTurnId ?? localId(),
          role: 'assistant',
          content: resolvedAnswer,
          personaKey: personaRef.current,
          attachments: [...activeAttachments],
          toolTrace: finalTrace.length > 0 ? finalTrace : [...collectedTools],
          actionCards: finalCards.length > 0 ? finalCards : [...collectedCards],
          agentRuns: collectedRuns.length > 0 ? [...collectedRuns] : undefined,
          createdAt: new Date().toISOString(),
        }

        setTurns((prev) => [...prev, assistantTurn])
        setStreamingAnswer('')
        setActiveToolSteps([])
        setLiveActionCards([])
        setLiveAgentRuns([])
        answerAccRef.current = ''
        setStatus('idle')

        // Refresh conversation list in background so title & timestamp stay fresh
        void unifiedAgentChatApi
          .listConversations({
            scopeType,
            workspaceId: scopeType === 'Global' ? null : (workspaceId ?? null),
            boardId: scopeType === 'Board' ? (boardId ?? null) : null,
          })
          .then(setConversations)
          .catch(() => {})
      } catch (err: unknown) {
        if (controller.signal.aborted) return
        setError(extractErrMsg(err, 'Không thể kết nối đến Trợ lý AI.'))
        setStatus('error')
      } finally {
        abortRef.current = null
      }
    },
    [boardId, isBoardScoped, scopeKey, scopeType, setActiveConversationStore, status, workspaceId]
  )

  const updateCardStatus = useCallback(
    (actionLogId: string, nextStatus: string, decidedByName?: string | null, decidedAt?: string | null) => {
      setTurns((prev) =>
        prev.map((turn) => ({
          ...turn,
          actionCards: turn.actionCards.map((card) =>
            card.actionLogId === actionLogId
              ? { ...card, status: nextStatus, decidedByName: decidedByName ?? card.decidedByName, decidedAt: decidedAt ?? card.decidedAt }
              : card
          ),
        }))
      )
      setLiveActionCards((prev) =>
        prev.map((card) =>
          card.actionLogId === actionLogId
            ? { ...card, status: nextStatus, decidedByName: decidedByName ?? card.decidedByName, decidedAt: decidedAt ?? card.decidedAt }
            : card
        )
      )
    },
    []
  )

  const approveAction = useCallback(
    async (actionLogId: string) => {
      setActionBusyIds((p) => ({ ...p, [actionLogId]: true }))
      try {
        const detail = await aiActionApi.approveAiAction(actionLogId)
        updateCardStatus(actionLogId, detail.status, detail.decidedByName, detail.decidedAt)
      } catch (err: unknown) {
        setError(extractErrMsg(err, 'Không thể phê duyệt đề xuất.'))
      } finally {
        setActionBusyIds((p) => ({ ...p, [actionLogId]: false }))
      }
    },
    [updateCardStatus]
  )

  const rejectAction = useCallback(
    async (actionLogId: string, note?: string | null) => {
      setActionBusyIds((p) => ({ ...p, [actionLogId]: true }))
      try {
        const detail = await aiActionApi.rejectAiAction(actionLogId, note)
        updateCardStatus(actionLogId, detail.status, detail.decidedByName, detail.decidedAt)
      } catch (err: unknown) {
        setError(extractErrMsg(err, 'Không thể từ chối đề xuất.'))
      } finally {
        setActionBusyIds((p) => ({ ...p, [actionLogId]: false }))
      }
    },
    [updateCardStatus]
  )

  const undoAction = useCallback(
    async (actionLogId: string) => {
      setActionBusyIds((p) => ({ ...p, [actionLogId]: true }))
      try {
        const detail = await aiActionApi.undoAiAction(actionLogId)
        updateCardStatus(actionLogId, detail.status, detail.decidedByName, detail.decidedAt)
      } catch (err: unknown) {
        setError(extractErrMsg(err, 'Không thể hoàn tác hành động.'))
      } finally {
        setActionBusyIds((p) => ({ ...p, [actionLogId]: false }))
      }
    },
    [updateCardStatus]
  )

  const refreshAgentRun = useCallback(async (runId: string) => {
    setActionBusyIds((p) => ({ ...p, [runId]: true }))
    try {
      const detail = await agentApi.getRunDetail(runId)
      setTurns((prev) =>
        prev.map((turn) => ({
          ...turn,
          agentRuns: turn.agentRuns?.map((r) =>
            r.runId === runId ? { ...r, status: detail.run.status } : r
          ),
        }))
      )
      setLiveAgentRuns((prev) =>
        prev.map((r) => (r.runId === runId ? { ...r, status: detail.run.status } : r))
      )
    } catch (err: unknown) {
      setError(extractErrMsg(err, 'Không thể cập nhật trạng thái Agent.'))
    } finally {
      setActionBusyIds((p) => ({ ...p, [runId]: false }))
    }
  }, [])

  const saveComment = useCallback(
    async (taskId: string, content: string): Promise<AiActionLog | null> => {
      setStatus('saving')
      setError(null)
      try {
        const log = await unifiedAgentChatApi.saveComment({ taskId, content })
        setStatus('idle')
        return log
      } catch (err: unknown) {
        setError(extractErrMsg(err, 'Không thể lưu thành bình luận.'))
        setStatus('error')
        return null
      }
    },
    []
  )

  return {
    bootstrapLoading,
    turnsLoading,
    model,
    scopeLabel,
    canApproveInScope,
    personas,
    persona,
    setPersona,
    starterPrompts,
    conversations,
    activeConversationId: storedConversationId,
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
    clearAttachments,
    approveAction,
    rejectAction,
    undoAction,
    refreshAgentRun,
    saveComment,
    clearError,
    reloadBootstrap,
  }
}

export { MAX_ATTACHED_TASKS }

function localId(): string {
  return typeof crypto !== 'undefined' && crypto.randomUUID
    ? crypto.randomUUID()
    : `local-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
}

function extractErrMsg(err: unknown, fallback: string): string {
  const httpErr = err as { response?: { data?: { error?: string } }; message?: string }
  return httpErr?.response?.data?.error || httpErr?.message || fallback
}
