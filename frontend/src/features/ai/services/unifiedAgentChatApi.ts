import { httpClient } from '../../../shared/api'
import type {
  AgentChatTurnItem,
  AgentConversationSummary,
  AiActionLog,
  UnifiedChatBootstrap,
  UnifiedChatStreamRequest,
  UnifiedSaveCommentRequest,
} from '../types/unifiedAgentChat.types'
import { streamSse } from '../utils/sseStream'
import type { SseEvent } from '../utils/sseStream'

export const unifiedAgentChatApi = {
  bootstrap: async (params: {
    scopeType: string
    workspaceId?: string | null
    boardId?: string | null
    attachedTaskCount?: number
  }): Promise<UnifiedChatBootstrap> => {
    const res = await httpClient.get<UnifiedChatBootstrap>('/agent-chat/bootstrap', {
      params: {
        scopeType: params.scopeType,
        ...(params.workspaceId ? { workspaceId: params.workspaceId } : {}),
        ...(params.boardId ? { boardId: params.boardId } : {}),
        ...(params.attachedTaskCount ? { attachedTaskCount: params.attachedTaskCount } : {}),
      },
    })
    return res.data
  },

  listConversations: async (params?: {
    scopeType?: string
    workspaceId?: string | null
    boardId?: string | null
    take?: number
  }): Promise<AgentConversationSummary[]> => {
    const res = await httpClient.get<AgentConversationSummary[]>('/agent-chat/conversations', {
      params,
    })
    return res.data
  },

  createConversation: async (payload: {
    scopeType: string
    workspaceId?: string | null
    boardId?: string | null
    title?: string | null
    personaKey?: string | null
  }): Promise<AgentConversationSummary> => {
    const res = await httpClient.post<AgentConversationSummary>('/agent-chat/conversations', payload)
    return res.data
  },

  getTurns: async (conversationId: string, take = 60): Promise<AgentChatTurnItem[]> => {
    const res = await httpClient.get<AgentChatTurnItem[]>(
      `/agent-chat/conversations/${conversationId}/turns`,
      { params: { take } }
    )
    return res.data
  },

  renameConversation: async (
    conversationId: string,
    title: string
  ): Promise<AgentConversationSummary> => {
    const res = await httpClient.patch<AgentConversationSummary>(
      `/agent-chat/conversations/${conversationId}`,
      { title }
    )
    return res.data
  },

  deleteConversation: async (conversationId: string): Promise<void> => {
    await httpClient.delete(`/agent-chat/conversations/${conversationId}`)
  },

  saveComment: async (payload: UnifiedSaveCommentRequest): Promise<AiActionLog> => {
    const res = await httpClient.post<AiActionLog>('/agent-chat/save-comment', payload)
    return res.data
  },

  stream: async (
    request: UnifiedChatStreamRequest,
    options: {
      signal?: AbortSignal
      onEvent: (event: SseEvent) => void
    }
  ): Promise<void> => {
    return streamSse({
      path: '/agent-chat/stream',
      body: request,
      signal: options.signal,
      onEvent: options.onEvent,
    })
  },
}
