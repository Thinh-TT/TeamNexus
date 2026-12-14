import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useJevTriage } from '../useJevTriage'
import { jevApi } from '../../services/jevApi'
import { useTriageCacheStore } from '../../store/useTriageCacheStore'
import type { TaskTriageResponse } from '../../types/jev.types'

vi.mock('../../services/jevApi', () => ({
  jevApi: {
    triageTask: vi.fn(),
  },
}))

describe('useJevTriage', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.clearAllMocks()
    useTriageCacheStore.getState().clearAll()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  const mockResponse: TaskTriageResponse = {
    taskId: null,
    suggestedDomain: 'Frontend',
    suggestedWorkType: 'Feature',
    suggestedPriority: 'High',
    needsSecurityReview: false,
    confidenceScore: 0.92,
    routingAdvice: 'DirectAssign',
    options: [],
    degraded: false,
    latencyMs: 150,
  }

  it('does not trigger triage if title has fewer than 3 characters', () => {
    renderHook(() =>
      useJevTriage({
        boardId: 'b-1',
        title: 'ab',
      })
    )

    act(() => {
      vi.advanceTimersByTime(500)
    })

    expect(jevApi.triageTask).not.toHaveBeenCalled()
  })

  it('triggers triage after 400ms debounce when title length >= 3', async () => {
    vi.mocked(jevApi.triageTask).mockResolvedValue(mockResponse)

    const { result } = renderHook(() =>
      useJevTriage({
        boardId: 'b-1',
        title: 'Fix authentication token expiry bug',
      })
    )

    expect(jevApi.triageTask).not.toHaveBeenCalled()

    await act(async () => {
      vi.advanceTimersByTime(400)
    })

    expect(jevApi.triageTask).toHaveBeenCalledWith(
      'b-1',
      {
        title: 'Fix authentication token expiry bug',
        description: null,
      },
      expect.any(AbortSignal)
    )

    expect(result.current.triageData).toEqual(mockResponse)
    expect(result.current.isDegraded).toBe(false)
  })

  it('handles 503 by setting isJevDisabled to true', async () => {
    vi.mocked(jevApi.triageTask).mockRejectedValue({
      response: { status: 503, data: { message: 'Jev feature disabled' } },
    })

    const { result } = renderHook(() =>
      useJevTriage({
        boardId: 'b-1',
        title: 'Deploy microservice container',
      })
    )

    await act(async () => {
      vi.advanceTimersByTime(400)
    })

    expect(result.current.isJevDisabled).toBe(true)
    expect(result.current.triageData).toBeNull()
  })

  it('handles general errors by setting isDegraded and error message', async () => {
    vi.mocked(jevApi.triageTask).mockRejectedValue({
      response: { status: 500, data: { message: 'Inference timeout' } },
    })

    const { result } = renderHook(() =>
      useJevTriage({
        boardId: 'b-1',
        title: 'Build search query optimizer',
      })
    )

    await act(async () => {
      vi.advanceTimersByTime(400)
    })

    expect(result.current.isDegraded).toBe(true)
    expect(result.current.error).toBe('Inference timeout')
  })

  it('restores cached triage result immediately without calling API again, and bypasses cache on forceRefresh', async () => {
    vi.mocked(jevApi.triageTask).mockResolvedValue(mockResponse)

    const { result, unmount } = renderHook(() =>
      useJevTriage({
        boardId: 'b-1',
        taskId: 't-1',
        title: 'Cached task title',
        description: 'Same description',
      })
    )

    await act(async () => {
      vi.advanceTimersByTime(400)
    })

    expect(jevApi.triageTask).toHaveBeenCalledTimes(1)
    expect(result.current.isFromCache).toBe(false)
    unmount()

    // Second open with identical board/title/description must hit local cache with 0 API calls.
    const secondHook = renderHook(() =>
      useJevTriage({
        boardId: 'b-1',
        taskId: 't-1',
        title: 'Cached task title',
        description: 'Same description',
      })
    )

    await act(async () => {
      vi.advanceTimersByTime(500)
    })

    expect(jevApi.triageTask).toHaveBeenCalledTimes(1)
    expect(secondHook.result.current.triageData).toEqual(mockResponse)
    expect(secondHook.result.current.isFromCache).toBe(true)

    // Explicit forceRefresh calls API again with forceRefresh: true.
    await act(async () => {
      await secondHook.result.current.triggerTriage('Cached task title', 'Same description', {
        forceRefresh: true,
      })
    })

    expect(jevApi.triageTask).toHaveBeenCalledTimes(2)
    expect(jevApi.triageTask).toHaveBeenLastCalledWith(
      'b-1',
      {
        title: 'Cached task title',
        description: 'Same description',
        forceRefresh: true,
      },
      expect.any(AbortSignal)
    )
    expect(secondHook.result.current.isFromCache).toBe(false)
  })

  it('skips automatic triage when skipReason is set until manually triggered', async () => {
    vi.mocked(jevApi.triageTask).mockResolvedValue(mockResponse)

    const { result } = renderHook(() =>
      useJevTriage({
        boardId: 'b-1',
        taskId: 't-done',
        title: 'Completed task title',
        skipReason: 'done',
      })
    )

    await act(async () => {
      vi.advanceTimersByTime(600)
    })

    expect(jevApi.triageTask).not.toHaveBeenCalled()
    expect(result.current.isSkipped).toBe(true)
    expect(result.current.triageData).toBeNull()

    await act(async () => {
      await result.current.triggerTriage('Completed task title', null)
    })

    expect(jevApi.triageTask).toHaveBeenCalledTimes(1)
    expect(result.current.isSkipped).toBe(false)
    expect(result.current.triageData).toEqual(mockResponse)
  })

  it('clears previous task state cleanly when switching to a different taskId', async () => {
    vi.mocked(jevApi.triageTask).mockResolvedValue(mockResponse)

    const { result, rerender } = renderHook(
      (props: { taskId: string; title: string; skipReason?: 'done' | null }) =>
        useJevTriage({
          boardId: 'b-1',
          taskId: props.taskId,
          title: props.title,
          skipReason: props.skipReason ?? null,
        }),
      { initialProps: { taskId: 't-1', title: 'First task title' } }
    )

    await act(async () => {
      vi.advanceTimersByTime(400)
    })
    expect(result.current.triageData).toEqual(mockResponse)

    rerender({ taskId: 't-2', title: 'Second task title', skipReason: 'done' })
    expect(result.current.triageData).toBeNull()
    expect(result.current.isSkipped).toBe(true)
  })
})
