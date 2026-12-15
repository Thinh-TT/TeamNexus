import { create } from 'zustand'
import { httpClient } from '../../../shared/api'
import { getApiErrorStatus, isTransientServerOrNetworkError } from '../../../shared/api/errorMessages'

const SESSION_CHECK_LIMIT_MS = 75_000
const SESSION_RETRY_DELAYS_MS = [2_000, 4_000, 8_000]
const SESSION_RETRY_INTERVAL_MS = 10_000

function waitForRetry(delay: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted) {
      resolve()
      return
    }
    const finish = () => {
      clearTimeout(timer)
      signal.removeEventListener('abort', finish)
      resolve()
    }
    const timer = setTimeout(finish, delay)
    signal.addEventListener('abort', finish, { once: true })
  })
}

export interface User {
  id: string
  email: string
  displayName: string
  avatarUrl: string | null
  roles: string[]
}

interface AuthState {
  user: User | null
  isLoading: boolean
  isAuthenticated: boolean
  sessionCheckFailed: boolean
  checkAuth: () => Promise<void>
  loginWithProvider: (provider: 'google' | 'github') => void
  logout: () => Promise<void>
}

let sessionCheck: { controller: AbortController; promise: Promise<void> } | undefined

function cancelSessionCheck() {
  const active = sessionCheck
  sessionCheck = undefined
  active?.controller.abort()
}

const signedOut = {
  user: null,
  isAuthenticated: false,
  isLoading: false,
  sessionCheckFailed: false,
}

export const useAuthStore = create<AuthState>((set, get) => ({
  ...signedOut,
  isLoading: true,

  checkAuth: () => {
    if (sessionCheck) return sessionCheck.promise

    const controller = new AbortController()
    const { signal } = controller
    const alreadyAuthenticated = get().isAuthenticated
    const failCheck = () => set({ isLoading: false, sessionCheckFailed: !alreadyAuthenticated })
    const deadline = setTimeout(() => {
      if (sessionCheck?.controller !== controller) return
      cancelSessionCheck()
      failCheck()
    }, SESSION_CHECK_LIMIT_MS)

    const promise = Promise.resolve().then(async () => {
      for (let attempt = 0; !signal.aborted; attempt += 1) {
        try {
          const { data } = await httpClient.get<User>('/auth/me', { signal })
          if (signal.aborted) return

          set({ user: data, isAuthenticated: true, isLoading: false, sessionCheckFailed: false })
          void httpClient.get('/auth/antiforgery?json=true').catch(() => undefined)
          return
        } catch (error) {
          if (signal.aborted) return
          if (getApiErrorStatus(error) === 401) {
            set(signedOut)
            return
          }
          if (alreadyAuthenticated || !isTransientServerOrNetworkError(error)) {
            failCheck()
            return
          }
          await waitForRetry(SESSION_RETRY_DELAYS_MS[attempt] ?? SESSION_RETRY_INTERVAL_MS, signal)
        }
      }
    }).finally(() => {
      clearTimeout(deadline)
      if (sessionCheck?.controller === controller) sessionCheck = undefined
    })

    sessionCheck = { controller, promise }
    set({ isLoading: !alreadyAuthenticated, sessionCheckFailed: false })
    return promise
  },

  loginWithProvider: (provider: 'google' | 'github') => {
    const apiBase = import.meta.env.VITE_API_BASE_URL ?? '/api'
    window.location.href = `${apiBase}/auth/login/${provider}`
  },

  logout: async () => {
    cancelSessionCheck()
    try {
      await httpClient.post('/auth/logout')
    } catch {
      // Ignore logout errors if session already invalid
    } finally {
      cancelSessionCheck()
      set(signedOut)
    }
  },
}))

// Listen for global auth:unauthorized event from httpClient interceptor
if (typeof window !== 'undefined') {
  window.addEventListener('auth:unauthorized', () => {
    cancelSessionCheck()
    useAuthStore.setState(signedOut)
  })
}
