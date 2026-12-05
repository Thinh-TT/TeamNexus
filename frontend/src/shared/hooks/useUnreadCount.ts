import { useCallback, useEffect, useState } from 'react'
import { notificationApi } from '../../features/ai/services/notificationApi'

const UNREAD_CACHE_TTL_MS = 5_000

let cachedUnreadCount: number | null = null
let cachedAt = 0
let inFlightRequest: Promise<number> | null = null

async function loadUnreadCount(useCache: boolean): Promise<number> {
  const now = Date.now()
  if (useCache && cachedUnreadCount !== null && now - cachedAt < UNREAD_CACHE_TTL_MS) {
    return cachedUnreadCount
  }

  if (useCache && inFlightRequest) {
    return inFlightRequest
  }

  const req = notificationApi
    .listNotifications({ take: 1 })
    .then((res) => {
      const count = typeof res.unreadCount === 'number' ? res.unreadCount : 0
      cachedUnreadCount = count
      cachedAt = Date.now()
      return count
    })
    .catch(() => {
      // Fail-soft: return 0 on network/API errors, do not throw
      return 0
    })
    .finally(() => {
      if (inFlightRequest === req) {
        inFlightRequest = null
      }
    })

  if (useCache) {
    inFlightRequest = req
  }

  return req
}

export const useUnreadCount = (pollIntervalMs = 60_000) => {
  const [unreadCount, setUnreadCount] = useState<number>(() =>
    pollIntervalMs > 0 && cachedUnreadCount !== null ? cachedUnreadCount : 0
  )
  const [loading, setLoading] = useState<boolean>(false)

  const fetchUnreadCount = useCallback(
    async (force = false) => {
      try {
        setLoading(true)
        const useCache = !force && pollIntervalMs > 0
        const count = await loadUnreadCount(useCache)
        setUnreadCount(count)
      } finally {
        setLoading(false)
      }
    },
    [pollIntervalMs]
  )

  useEffect(() => {
    Promise.resolve().then(() => {
      void fetchUnreadCount(false)
    })

    if (pollIntervalMs > 0) {
      const timer = setInterval(() => {
        void fetchUnreadCount(true)
      }, pollIntervalMs)
      return () => clearInterval(timer)
    }
  }, [fetchUnreadCount, pollIntervalMs])

  const refresh = useCallback(() => fetchUnreadCount(true), [fetchUnreadCount])

  return {
    unreadCount,
    loading,
    refresh,
  }
}
