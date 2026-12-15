import { useCallback, useEffect, useRef, useState } from 'react'
import { jevApi } from '../services/jevApi'
import {
  buildTriageCacheKey,
  isCacheEntryFresh,
  useTriageCacheStore,
} from '../store/useTriageCacheStore'
import type { TaskTriageResponse } from '../types/jev.types'

export type TriageSkipReason = 'already_classified' | 'done' | 'dismissed' | null

export interface TriggerTriageOptions {
  forceRefresh?: boolean
}

interface UseJevTriageProps {
  boardId: string
  taskId?: string
  title: string
  description?: string | null
  enabled?: boolean
  autoTrigger?: boolean
  skipReason?: TriageSkipReason
}

interface TriageRuntimeState {
  ownerKey: string
  data: TaskTriageResponse | null
  isLoading: boolean
  isDegraded: boolean
  isFromCache: boolean
  revealed: boolean
  error: string | null
}

const EMPTY_RUNTIME: Omit<TriageRuntimeState, 'ownerKey'> = {
  data: null,
  isLoading: false,
  isDegraded: false,
  isFromCache: false,
  revealed: false,
  error: null,
}

export function useJevTriage({
  boardId,
  taskId,
  title,
  description,
  enabled = true,
  autoTrigger = true,
  skipReason = null,
}: UseJevTriageProps) {
  const sessionKey = `${boardId}::${taskId ?? ''}`

  const [runtime, setRuntime] = useState<TriageRuntimeState>({
    ownerKey: sessionKey,
    ...EMPTY_RUNTIME,
  })
  const [isJevDisabled, setIsJevDisabled] = useState(false)

  const abortControllerRef = useRef<AbortController | null>(null)
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const latestRunTokenRef = useRef(0)
  const lastHandledContentKeyRef = useRef<string | null>(null)

  const trimmedTitle = title.trim()
  const contentKey =
    boardId && trimmedTitle.length >= 3
      ? `${sessionKey}::${trimmedTitle}::${description?.trim() ?? ''}`
      : ''
  const cacheKey =
    boardId && trimmedTitle.length >= 3
      ? buildTriageCacheKey(boardId, trimmedTitle, description)
      : ''

  const cachedEntry = useTriageCacheStore((s) => (cacheKey ? s.entries[cacheKey] : undefined))
  const getCachedTriage = useTriageCacheStore((s) => s.getCachedTriage)
  const setCachedTriage = useTriageCacheStore((s) => s.setCachedTriage)
  const markTaskDismissed = useTriageCacheStore((s) => s.markTaskDismissed)
  const clearTaskDismissed = useTriageCacheStore((s) => s.clearTaskDismissed)

  const freshCachedData =
    enabled && !isJevDisabled && isCacheEntryFresh(cachedEntry) ? cachedEntry!.data : null

  const activeRuntime =
    runtime.ownerKey === sessionKey ? runtime : { ownerKey: sessionKey, ...EMPTY_RUNTIME }
  const isRevealedInSession = activeRuntime.revealed

  const reset = useCallback(() => {
    latestRunTokenRef.current += 1
    lastHandledContentKeyRef.current = null
    if (abortControllerRef.current) {
      abortControllerRef.current.abort()
      abortControllerRef.current = null
    }
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current)
      debounceTimerRef.current = null
    }
    setRuntime({ ownerKey: sessionKey, ...EMPTY_RUNTIME })
  }, [sessionKey])

  // Abort in-flight work on close, task switch, or unmount without calling setState synchronously.
  useEffect(() => {
    return () => {
      lastHandledContentKeyRef.current = null
      if (abortControllerRef.current) {
        abortControllerRef.current.abort()
        abortControllerRef.current = null
      }
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current)
        debounceTimerRef.current = null
      }
    }
  }, [enabled, sessionKey])

  const executeTriage = useCallback(
    async (taskTitle: string, taskDesc?: string | null, options?: TriggerTriageOptions) => {
      const cleanTitle = taskTitle.trim()
      if (cleanTitle.length < 3 || !enabled || isJevDisabled || !boardId) {
        setRuntime({ ownerKey: sessionKey, ...EMPTY_RUNTIME })
        return
      }

      const forceRefresh = Boolean(options?.forceRefresh)
      const targetContentKey = `${sessionKey}::${cleanTitle}::${taskDesc?.trim() ?? ''}`
      lastHandledContentKeyRef.current = targetContentKey
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current)
        debounceTimerRef.current = null
      }
      if (taskId) {
        clearTaskDismissed(taskId)
      }

      if (!forceRefresh) {
        const cached = getCachedTriage(boardId, cleanTitle, taskDesc)
        if (cached) {
          setRuntime({
            ownerKey: sessionKey,
            data: cached,
            isLoading: false,
            isDegraded: cached.degraded,
            isFromCache: true,
            revealed: true,
            error: null,
          })
          return
        }
      }

      if (abortControllerRef.current) {
        abortControllerRef.current.abort()
      }
      const controller = new AbortController()
      abortControllerRef.current = controller
      const runToken = ++latestRunTokenRef.current

      setRuntime((prev) => ({
        ...(prev.ownerKey === sessionKey ? prev : { ownerKey: sessionKey, ...EMPTY_RUNTIME }),
        ownerKey: sessionKey,
        isLoading: true,
        isFromCache: false,
        revealed: true,
        error: null,
      }))

      try {
        const payload = forceRefresh
          ? { title: cleanTitle, description: taskDesc?.trim() || null, forceRefresh: true }
          : { title: cleanTitle, description: taskDesc?.trim() || null }

        const res = await jevApi.triageTask(boardId, payload, controller.signal)
        if (latestRunTokenRef.current !== runToken) return

        setRuntime({
          ownerKey: sessionKey,
          data: res,
          isLoading: false,
          isDegraded: res.degraded,
          isFromCache: false,
          revealed: true,
          error: null,
        })

        if (!res.degraded) {
          setCachedTriage(boardId, cleanTitle, taskDesc, res)
        }
      } catch (err: unknown) {
        if (latestRunTokenRef.current !== runToken) return
        if (err instanceof Error && (err.name === 'CanceledError' || err.name === 'AbortError')) {
          return
        }

        const axiosErr = err as { response?: { status?: number; data?: { message?: string } } }
        if (axiosErr.response?.status === 503) {
          setIsJevDisabled(true)
          setRuntime({ ownerKey: sessionKey, ...EMPTY_RUNTIME })
        } else {
          setRuntime({
            ownerKey: sessionKey,
            data: null,
            isLoading: false,
            isDegraded: true,
            isFromCache: false,
            revealed: true,
            error: axiosErr.response?.data?.message || 'Không thể lấy gợi ý AI.',
          })
        }
      }
    },
    [
      boardId,
      enabled,
      isJevDisabled,
      sessionKey,
      taskId,
      clearTaskDismissed,
      getCachedTriage,
      setCachedTriage,
    ]
  )

  useEffect(() => {
    if (!enabled || isJevDisabled || !autoTrigger) return
    if (trimmedTitle.length < 3) return
    if (skipReason && !isRevealedInSession) return
    if (freshCachedData) return
    if (activeRuntime.isLoading) return
    if (contentKey && lastHandledContentKeyRef.current === contentKey) return

    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current)
    }

    debounceTimerRef.current = setTimeout(() => {
      void executeTriage(title, description)
    }, 400)

    return () => {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current)
      }
    }
  }, [
    enabled,
    isJevDisabled,
    autoTrigger,
    trimmedTitle.length,
    skipReason,
    isRevealedInSession,
    freshCachedData,
    activeRuntime.isLoading,
    contentKey,
    title,
    description,
    executeTriage,
  ])

  const dismissTriage = useCallback(() => {
    lastHandledContentKeyRef.current = null
    if (taskId) {
      markTaskDismissed(taskId, title, description)
    }
    setRuntime({ ownerKey: sessionKey, ...EMPTY_RUNTIME })
  }, [taskId, title, description, sessionKey, markTaskDismissed])

  const shouldHideAsSkipped =
    Boolean(skipReason) && !isRevealedInSession && !activeRuntime.isLoading

  const canUseDerivedCache =
    enabled &&
    !isJevDisabled &&
    trimmedTitle.length >= 3 &&
    !shouldHideAsSkipped &&
    !activeRuntime.isLoading &&
    !activeRuntime.data &&
    !activeRuntime.isDegraded &&
    Boolean(freshCachedData)

  const triageData =
    !enabled || isJevDisabled || trimmedTitle.length < 3 || shouldHideAsSkipped
      ? null
      : activeRuntime.data ?? (canUseDerivedCache ? freshCachedData : null)

  const isFromCache =
    !enabled || isJevDisabled || trimmedTitle.length < 3 || shouldHideAsSkipped
      ? false
      : activeRuntime.data
        ? activeRuntime.isFromCache
        : canUseDerivedCache

  return {
    triageData,
    isLoading: enabled && !isJevDisabled ? activeRuntime.isLoading : false,
    isDegraded: enabled && !isJevDisabled ? activeRuntime.isDegraded : false,
    isJevDisabled,
    isFromCache,
    isSkipped: enabled && !isJevDisabled ? shouldHideAsSkipped : false,
    error: enabled && !isJevDisabled ? activeRuntime.error : null,
    reset,
    dismissTriage,
    triggerTriage: executeTriage,
  }
}
