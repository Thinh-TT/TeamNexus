import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useTriageCacheStore } from '../useTriageCacheStore'
import type { TaskTriageResponse } from '../../types/jev.types'

describe('useTriageCacheStore', () => {
  const sampleResult: TaskTriageResponse = {
    suggestedDomain: 'Frontend',
    suggestedWorkType: 'Bug',
    suggestedPriority: 'High',
    needsSecurityReview: false,
    confidenceScore: 0.94,
    routingAdvice: 'DirectAssign',
    options: [],
    degraded: false,
    model: 'typesafe/jev-1.13',
    latencyMs: 320,
    decisionSource: 'cascade-cloud',
  }

  beforeEach(() => {
    useTriageCacheStore.getState().clearAll()
    vi.useRealTimers()
  })

  it('stores and retrieves triage responses normalized by board, title, and description', () => {
    useTriageCacheStore
      .getState()
      .setCachedTriage('board-1', '  Fix UI lag  ', '  when clicking chat  ', sampleResult)

    const hit = useTriageCacheStore
      .getState()
      .getCachedTriage('board-1', 'Fix UI lag', 'when clicking chat')
    expect(hit).toEqual(sampleResult)

    const missOtherBoard = useTriageCacheStore
      .getState()
      .getCachedTriage('board-2', 'Fix UI lag', 'when clicking chat')
    expect(missOtherBoard).toBeNull()
  })

  it('never caches degraded triage responses', () => {
    useTriageCacheStore.getState().setCachedTriage('board-1', 'Broken task', null, {
      ...sampleResult,
      degraded: true,
    })

    expect(useTriageCacheStore.getState().getCachedTriage('board-1', 'Broken task', null)).toBeNull()
  })

  it('expires cached entries after 24 hours TTL', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-14T10:00:00Z'))

    useTriageCacheStore.getState().setCachedTriage('board-1', 'Timed task', null, sampleResult)
    expect(useTriageCacheStore.getState().getCachedTriage('board-1', 'Timed task', null)).toEqual(
      sampleResult
    )

    vi.advanceTimersByTime(24 * 60 * 60 * 1000 + 1000)
    expect(useTriageCacheStore.getState().getCachedTriage('board-1', 'Timed task', null)).toBeNull()
  })

  it('enforces LRU maximum of 100 entries', () => {
    vi.useFakeTimers()
    const base = new Date('2026-12-14T10:00:00Z').getTime()

    for (let i = 0; i < 105; i++) {
      vi.setSystemTime(base + i * 1000)
      useTriageCacheStore
        .getState()
        .setCachedTriage('board-1', `Task number ${i}`, null, sampleResult)
    }

    const keys = Object.keys(useTriageCacheStore.getState().entries)
    expect(keys.length).toBe(100)
    expect(useTriageCacheStore.getState().getCachedTriage('board-1', 'Task number 0', null)).toBeNull()
    expect(useTriageCacheStore.getState().getCachedTriage('board-1', 'Task number 104', null)).toEqual(
      sampleResult
    )
  })

  it('tracks dismissed task fingerprints and resets automatically when content changes', () => {
    useTriageCacheStore.getState().markTaskDismissed('t-1', 'Original title', 'Original desc')

    expect(
      useTriageCacheStore.getState().isTaskDismissed('t-1', 'Original title', 'Original desc')
    ).toBe(true)
    expect(
      useTriageCacheStore.getState().isTaskDismissed('t-1', 'Edited title', 'Original desc')
    ).toBe(false)

    useTriageCacheStore.getState().clearTaskDismissed('t-1')
    expect(
      useTriageCacheStore.getState().isTaskDismissed('t-1', 'Original title', 'Original desc')
    ).toBe(false)
  })
})
