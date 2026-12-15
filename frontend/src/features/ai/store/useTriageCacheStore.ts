import { create } from 'zustand'
import type { TaskTriageResponse, WorkspaceTaxonomyResponse } from '../types/jev.types'

const TRIAGE_CACHE_STORAGE_KEY = 'tn_jev_triage_cache_v1'
const TRIAGE_DISMISSED_STORAGE_KEY = 'tn_jev_triage_dismissed_v1'
const MAX_CACHE_ENTRIES = 100
const TRIAGE_CACHE_TTL_MS = 24 * 60 * 60 * 1000

export interface CachedTriageEntry {
  data: TaskTriageResponse
  cachedAt: number
  lastAccessedAt: number
}

export function isCacheEntryFresh(
  entry: CachedTriageEntry | undefined,
  now: number = Date.now()
): entry is CachedTriageEntry {
  return Boolean(
    entry &&
      typeof entry.cachedAt === 'number' &&
      now - entry.cachedAt <= TRIAGE_CACHE_TTL_MS &&
      entry.data &&
      !entry.data.degraded
  )
}

export function buildTriageCacheKey(
  boardId: string,
  title: string,
  description?: string | null
): string {
  return `${boardId}::${title.trim()}::${description?.trim() ?? ''}`
}

export function buildTaskContentFingerprint(
  title: string,
  description?: string | null
): string {
  return `${title.trim()}::${description?.trim() ?? ''}`
}

function loadJsonFromStorage<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined') return fallback
  try {
    const raw = window.localStorage.getItem(key)
    if (!raw) return fallback
    const parsed = JSON.parse(raw) as T
    return parsed && typeof parsed === 'object' ? parsed : fallback
  } catch {
    return fallback
  }
}

function saveJsonToStorage(key: string, value: unknown): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(key, JSON.stringify(value))
  } catch {
    // Ignore storage quota or private-browsing errors
  }
}

function pruneCache(
  entries: Record<string, CachedTriageEntry>,
  now: number
): Record<string, CachedTriageEntry> {
  const valid = Object.entries(entries).filter(
    ([, entry]) =>
      entry &&
      typeof entry.cachedAt === 'number' &&
      now - entry.cachedAt <= TRIAGE_CACHE_TTL_MS &&
      entry.data &&
      !entry.data.degraded
  )

  if (valid.length <= MAX_CACHE_ENTRIES) {
    return Object.fromEntries(valid)
  }

  valid.sort((a, b) => (b[1].lastAccessedAt ?? b[1].cachedAt) - (a[1].lastAccessedAt ?? a[1].cachedAt))
  return Object.fromEntries(valid.slice(0, MAX_CACHE_ENTRIES))
}

export interface TriageCacheState {
  entries: Record<string, CachedTriageEntry>
  dismissedByTaskId: Record<string, string>
  taxonomiesByWorkspace: Record<string, WorkspaceTaxonomyResponse>
  getCachedTriage: (
    boardId: string,
    title: string,
    description?: string | null
  ) => TaskTriageResponse | null
  setCachedTriage: (
    boardId: string,
    title: string,
    description: string | null | undefined,
    data: TaskTriageResponse
  ) => void
  markTaskDismissed: (taskId: string, title: string, description?: string | null) => void
  clearTaskDismissed: (taskId: string) => void
  isTaskDismissed: (taskId: string, title: string, description?: string | null) => boolean
  setWorkspaceTaxonomies: (workspaceId: string, taxonomy: WorkspaceTaxonomyResponse) => void
  clearAll: () => void
}

export const useTriageCacheStore = create<TriageCacheState>((set, get) => ({
  entries: pruneCache(loadJsonFromStorage<Record<string, CachedTriageEntry>>(TRIAGE_CACHE_STORAGE_KEY, {}), Date.now()),
  dismissedByTaskId: loadJsonFromStorage<Record<string, string>>(TRIAGE_DISMISSED_STORAGE_KEY, {}),
  taxonomiesByWorkspace: {},

  getCachedTriage: (boardId, title, description) => {
    if (!boardId || title.trim().length < 3) return null
    const key = buildTriageCacheKey(boardId, title, description)
    const entry = get().entries[key]
    if (!entry) return null
    if (Date.now() - entry.cachedAt > TRIAGE_CACHE_TTL_MS || entry.data.degraded) {
      return null
    }
    return entry.data
  },

  setCachedTriage: (boardId, title, description, data) => {
    if (!boardId || title.trim().length < 3 || data.degraded) return
    const now = Date.now()
    const key = buildTriageCacheKey(boardId, title, description)
    const next = pruneCache(
      {
        ...get().entries,
        [key]: {
          data,
          cachedAt: now,
          lastAccessedAt: now,
        },
      },
      now
    )
    saveJsonToStorage(TRIAGE_CACHE_STORAGE_KEY, next)
    set({ entries: next })
  },

  markTaskDismissed: (taskId, title, description) => {
    if (!taskId) return
    const fingerprint = buildTaskContentFingerprint(title, description)
    const next = {
      ...get().dismissedByTaskId,
      [taskId]: fingerprint,
    }
    saveJsonToStorage(TRIAGE_DISMISSED_STORAGE_KEY, next)
    set({ dismissedByTaskId: next })
  },

  clearTaskDismissed: (taskId) => {
    if (!taskId || !(taskId in get().dismissedByTaskId)) return
    const next = { ...get().dismissedByTaskId }
    delete next[taskId]
    saveJsonToStorage(TRIAGE_DISMISSED_STORAGE_KEY, next)
    set({ dismissedByTaskId: next })
  },

  isTaskDismissed: (taskId, title, description) => {
    if (!taskId) return false
    const stored = get().dismissedByTaskId[taskId]
    if (!stored) return false
    return stored === buildTaskContentFingerprint(title, description)
  },

  setWorkspaceTaxonomies: (workspaceId, taxonomy) => {
    set((state) => ({
      taxonomiesByWorkspace: {
        ...state.taxonomiesByWorkspace,
        [workspaceId]: taxonomy,
      },
    }))
  },

  clearAll: () => {
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.removeItem(TRIAGE_CACHE_STORAGE_KEY)
        window.localStorage.removeItem(TRIAGE_DISMISSED_STORAGE_KEY)
      } catch {
        // Ignore storage errors
      }
    }
    set({ entries: {}, dismissedByTaskId: {}, taxonomiesByWorkspace: {} })
  },
}))
