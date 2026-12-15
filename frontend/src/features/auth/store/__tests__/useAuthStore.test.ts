import { beforeEach, describe, expect, it, vi } from 'vitest'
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
    vi.clearAllMocks()
    useAuthStore.setState({
      user: null,
      isAuthenticated: false,
      isLoading: true,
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
