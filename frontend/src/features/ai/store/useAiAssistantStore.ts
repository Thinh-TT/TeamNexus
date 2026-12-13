import { create } from 'zustand'
import type { AgentChatAttachment } from '../types/agentChat.types'
import { attachRefusalReason, attachTask, detachTask } from '../utils/agentChatAttachments'

export type AiPanelMode = 'compact' | 'wide'
export type AiSurfaceMode = 'side' | 'popup'

export const COMPACT_PANEL_WIDTH = 400
export const WIDE_PANEL_WIDTH = 620

const STORAGE_MODE_KEY = 'tn_ai_panel_mode'

function loadPersistedMode(): AiPanelMode {
  try {
    const saved = window.localStorage.getItem(STORAGE_MODE_KEY)
    return saved === 'wide' ? 'wide' : 'compact'
  } catch {
    return 'compact'
  }
}

function savePersistedMode(mode: AiPanelMode): void {
  try {
    window.localStorage.setItem(STORAGE_MODE_KEY, mode)
  } catch {
    // Ignore storage failures in restricted environments / private browsing
  }
}

export interface AiAssistantStoreState {
  isOpen: boolean
  surfaceMode: AiSurfaceMode
  panelMode: AiPanelMode
  customWidth: number | null
  activeConversationByScope: Record<string, string | null>
  attachmentsByBoard: Record<string, AgentChatAttachment[]>
  pendingPrompt: { token: number; text: string } | null
  open: () => void
  openSide: () => void
  openPopup: () => void
  switchSurfaceMode: (mode: AiSurfaceMode) => void
  close: () => void
  toggle: () => void
  setPanelMode: (mode: AiPanelMode) => void
  togglePanelMode: () => void
  setCustomWidth: (width: number | null) => void
  setActiveConversation: (scopeKey: string, conversationId: string | null) => void
  attachBoardTask: (boardId: string, task: AgentChatAttachment) => string | null
  detachBoardTask: (boardId: string, taskId: string) => void
  clearBoardAttachments: (boardId: string) => void
  submitFromDock: (text: string) => void
  consumePendingPrompt: (token: number) => void
}

export function buildScopeKey(
  scopeType: 'Global' | 'Workspace' | 'Board',
  workspaceId?: string | null,
  boardId?: string | null
): string {
  if (scopeType === 'Board' && boardId) return `Board:${boardId}`
  if (scopeType === 'Workspace' && workspaceId) return `Workspace:${workspaceId}`
  return 'Global'
}

export const useAiAssistantStore = create<AiAssistantStoreState>((set, get) => ({
  // Default closed so non-chat pages and existing unit tests trigger zero background requests.
  isOpen: false,
  surfaceMode: 'side',
  panelMode: loadPersistedMode(),
  customWidth: null,
  activeConversationByScope: {},
  attachmentsByBoard: {},
  pendingPrompt: null,

  open: () => set({ isOpen: true }),
  openSide: () => set({ isOpen: true, surfaceMode: 'side' }),
  openPopup: () => set({ isOpen: true, surfaceMode: 'popup' }),
  switchSurfaceMode: (mode) => set({ isOpen: true, surfaceMode: mode }),
  close: () => set({ isOpen: false }),
  toggle: () => set((state) => ({ isOpen: !state.isOpen })),

  setPanelMode: (mode) => {
    savePersistedMode(mode)
    set({ panelMode: mode, customWidth: null })
  },

  togglePanelMode: () =>
    set((state) => {
      const next: AiPanelMode = state.panelMode === 'compact' ? 'wide' : 'compact'
      savePersistedMode(next)
      return { panelMode: next, customWidth: null }
    }),

  setCustomWidth: (width) => set({ customWidth: width }),

  setActiveConversation: (scopeKey, conversationId) =>
    set((state) => ({
      activeConversationByScope: {
        ...state.activeConversationByScope,
        [scopeKey]: conversationId,
      },
    })),

  attachBoardTask: (boardId, task) => {
    const current = get().attachmentsByBoard[boardId] ?? []
    const refusal = attachRefusalReason(current, task.taskId)
    if (refusal) {
      return refusal
    }
    const next = attachTask(current, task)
    set((state) => ({
      attachmentsByBoard: {
        ...state.attachmentsByBoard,
        [boardId]: next,
      },
    }))
    return null
  },

  detachBoardTask: (boardId, taskId) =>
    set((state) => {
      const current = state.attachmentsByBoard[boardId] ?? []
      return {
        attachmentsByBoard: {
          ...state.attachmentsByBoard,
          [boardId]: detachTask(current, taskId),
        },
      }
    }),

  clearBoardAttachments: (boardId) =>
    set((state) => ({
      attachmentsByBoard: {
        ...state.attachmentsByBoard,
        [boardId]: [],
      },
    })),

  submitFromDock: (text) => {
    const trimmed = text.trim()
    if (!trimmed) return
    set((state) => ({
      isOpen: true,
      surfaceMode: 'popup',
      pendingPrompt: {
        token: (state.pendingPrompt?.token ?? 0) + 1,
        text: trimmed,
      },
    }))
  },

  consumePendingPrompt: (token) =>
    set((state) => {
      if (state.pendingPrompt?.token !== token) return state
      return { pendingPrompt: null }
    }),
}))
