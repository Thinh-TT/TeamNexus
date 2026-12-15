import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { httpClient } from '../../../../shared/api'
import { useAuthStore } from '../useAuthStore'

vi.mock('../../../../shared/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../../shared/api')>()
  return {
    ...actual,
    httpClient: {
      ...actual.httpClient,
      get: vi.fn(),
      post: vi.fn(),
    },
  }
})

describe('useAuthStore resilience (COLD-01)', () => {
  const mockUser = {
    id: 'u-1',
    email: 'member@teamnexus.cloud',
    displayName: 'QA Member',
    avatarUrl: null,
    roles: ['User'],
  }

  beforeEach(() => {
    vi.resetAllMocks()
    useAuthStore.setState({
      user: null,
      isAuthenticated: false,
      isLoading: true,
      sessionCheckFailed: false,
    })
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('retries initial checks after 2, 4, 8 and 10 seconds and shares one check', async () => {
    vi.useFakeTimers()
    vi.mocked(httpClient.get)
      .mockRejectedValueOnce({ response: { status: 503 } })
      .mockRejectedValueOnce(new Error('Network Error'))
      .mockRejectedValueOnce({ response: { status: 502 } })
      .mockRejectedValueOnce(new Error('Timeout'))
      .mockResolvedValue({ data: mockUser })
    const { checkAuth } = useAuthStore.getState()
    const pending = checkAuth()
    expect(checkAuth()).toBe(pending)
    const meCalls = () => vi.mocked(httpClient.get).mock.calls.filter(([url]) => url === '/auth/me').length
    let attempts = 1
    for (const delay of [2_000, 4_000, 8_000, 10_000]) {
      await vi.advanceTimersByTimeAsync(delay - 1)
      expect(meCalls()).toBe(attempts)
      expect(useAuthStore.getState().isLoading).toBe(true)
      await vi.advanceTimersByTimeAsync(1)
      attempts += 1
      expect(meCalls()).toBe(attempts)
    }
    await pending
    expect(useAuthStore.getState()).toMatchObject({ user: mockUser, isLoading: false, isAuthenticated: true })
  })

  it('offers a fresh session check after the 75-second limit', async () => {
    vi.useFakeTimers()
    vi.mocked(httpClient.get).mockRejectedValue({ response: { status: 503 } })
    const { checkAuth } = useAuthStore.getState()
    const pending = checkAuth()
    await vi.advanceTimersByTimeAsync(74_999)
    expect(useAuthStore.getState().isLoading).toBe(true)
    await vi.advanceTimersByTimeAsync(1)
    await pending
    expect(useAuthStore.getState()).toMatchObject({
      sessionCheckFailed: true, isLoading: false, isAuthenticated: false,
    })

    vi.mocked(httpClient.get).mockResolvedValue({ data: mockUser })
    await checkAuth()
    expect(useAuthStore.getState()).toMatchObject({ sessionCheckFailed: false, isAuthenticated: true })
  })

  it('stops retrying when the server confirms that the session expired', async () => {
    vi.useFakeTimers()
    vi.mocked(httpClient.get)
      .mockRejectedValueOnce({ response: { status: 503 } })
      .mockRejectedValueOnce({ response: { status: 401 } })
    const pending = useAuthStore.getState().checkAuth()
    await vi.advanceTimersByTimeAsync(2_000)
    await pending
    await vi.advanceTimersByTimeAsync(75_000)
    expect(httpClient.get).toHaveBeenCalledTimes(2)
    expect(useAuthStore.getState()).toMatchObject({
      sessionCheckFailed: false, isLoading: false, isAuthenticated: false,
    })
  })

  it('cancels a pending retry when the user signs out', async () => {
    vi.useFakeTimers()
    vi.mocked(httpClient.get).mockRejectedValue(new Error('Network Error'))
    const pending = useAuthStore.getState().checkAuth()
    await vi.advanceTimersByTimeAsync(1)
    await useAuthStore.getState().logout()
    await pending
    await vi.advanceTimersByTimeAsync(75_000)
    expect(httpClient.get).toHaveBeenCalledTimes(1)
    expect(useAuthStore.getState()).toMatchObject({
      sessionCheckFailed: false, isLoading: false, isAuthenticated: false,
    })
  })

  it('preserves authenticated session when checkAuth hits transient 503 or network error', async () => {
    useAuthStore.setState({
      user: mockUser,
      isAuthenticated: true,
      isLoading: false,
    })

    vi.mocked(httpClient.get).mockRejectedValueOnce({ response: { status: 503 } })
    await useAuthStore.getState().checkAuth()

    expect(useAuthStore.getState().isAuthenticated).toBe(true)
    expect(useAuthStore.getState().user).toEqual(mockUser)
    expect(useAuthStore.getState().isLoading).toBe(false)

    vi.mocked(httpClient.get).mockRejectedValueOnce(new Error('Network Error'))
    await useAuthStore.getState().checkAuth()

    expect(useAuthStore.getState().isAuthenticated).toBe(true)
    expect(useAuthStore.getState().user).toEqual(mockUser)
  })

  it('clears authenticated session when checkAuth receives 401', async () => {
    useAuthStore.setState({
      user: mockUser,
      isAuthenticated: true,
      isLoading: false,
    })

    vi.mocked(httpClient.get).mockRejectedValueOnce({ response: { status: 401 } })
    await useAuthStore.getState().checkAuth()

    expect(useAuthStore.getState().isAuthenticated).toBe(false)
    expect(useAuthStore.getState().user).toBeNull()
    expect(useAuthStore.getState().isLoading).toBe(false)
  })
})
