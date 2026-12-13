import type { AiActionLog, AiActionStatus } from './aiAction.types'
import type { AgentChatAttachment } from './agentChat.types'

export type AgentChatScopeType = 'Global' | 'Workspace' | 'Board'

export interface UnifiedPersonaOption {
  key: string
  displayName: string
}

export interface StarterPromptItem {
  id: string
  title: string
  description: string
  prompt: string
  category: string
  requiresInput: boolean
  placeholder?: string | null
}

export interface AgentConversationSummary {
  id: string
  scopeType: AgentChatScopeType | string
  workspaceId?: string | null
  boardId?: string | null
  title: string
  personaKey: string
  lastMessageAt: string
  turnCount: number
}

export interface UnifiedChatBootstrap {
  enabled: boolean
  model: string
  personas: UnifiedPersonaOption[]
  defaultPersona: string
  scopeType: AgentChatScopeType | string
  scopeLabel: string
  workspaceId?: string | null
  workspaceName?: string | null
  boardId?: string | null
  boardName?: string | null
  canApproveInScope: boolean
  starterPrompts: StarterPromptItem[]
  recentConversations: AgentConversationSummary[]
}

export interface AgentToolTraceItem {
  callId: string
  name: string
  label: string
  status: 'running' | 'completed' | 'error' | string
  summary?: string | null
  durationMs: number
  decisionSource?: string | null
  isError: boolean
}

export interface AgentInlineActionCard {
  actionLogId: string
  action: string
  status: AiActionStatus | string
  entityType: string
  workspaceId: string
  taskKey?: string | null
  boardName?: string | null
  summary: string
  canApprove: boolean
  decidedByName?: string | null
  decidedAt?: string | null
  preview?: Record<string, unknown> | null
}

export interface AgentRunInlineCard {
  runId: string
  taskKey: string
  personaKey: string
  status: string
  maxToolCalls: number
  timeoutSeconds: number
  maxTokens: number
}

export interface AgentChatTurnItem {
  id: string
  role: 'user' | 'assistant'
  content: string
  personaKey?: string | null
  attachments: AgentChatAttachment[]
  toolTrace: AgentToolTraceItem[]
  actionCards: AgentInlineActionCard[]
  agentRuns?: AgentRunInlineCard[]
  createdAt: string
}

export interface UnifiedChatStreamRequest {
  conversationId?: string | null
  scopeType: AgentChatScopeType
  workspaceId?: string | null
  boardId?: string | null
  message: string
  persona?: string | null
  attachedTaskIds?: Array<{ taskId: string }>
}

export interface UnifiedSaveCommentRequest {
  taskId: string
  content: string
}

export type { AiActionLog, AgentChatAttachment }
