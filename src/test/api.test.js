import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { searchCrew } from '../api'

describe('searchCrew — basic filtering', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('returns matches on name (case-insensitive)', async () => {
    const p = searchCrew('astra')
    vi.runAllTimers()
    const results = await p
    expect(results).toHaveLength(1)
    expect(results[0].name).toBe('Astra Reyes')
  })

  it('returns matches on role (case-insensitive)', async () => {
    const p = searchCrew('pilot')
    vi.runAllTimers()
    const results = await p
    expect(results).toHaveLength(2)
    expect(results.map(r => r.name)).toEqual(
      expect.arrayContaining(['Cass Okafor', 'Milo Achterberg']),
    )
  })

  it('returns empty array when no match', async () => {
    const p = searchCrew('zzzzz')
    vi.runAllTimers()
    const results = await p
    expect(results).toHaveLength(0)
  })
})

describe('searchCrew — AbortSignal support', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('rejects with AbortError when signal is already aborted before call', async () => {
    const controller = new AbortController()
    controller.abort()
    await expect(searchCrew('pilot', { signal: controller.signal })).rejects.toMatchObject({
      name: 'AbortError',
    })
  })

  it('rejects with AbortError when signal fires after call but before resolve', async () => {
    const controller = new AbortController()
    const p = searchCrew('pilot', { signal: controller.signal })
    // Abort mid-wait; do NOT advance timers so it never resolves naturally.
    controller.abort()
    await expect(p).rejects.toMatchObject({ name: 'AbortError' })
  })

  it('resolves normally when signal is never aborted', async () => {
    const controller = new AbortController()
    const p = searchCrew('pilot', { signal: controller.signal })
    vi.runAllTimers()
    const results = await p
    expect(results.length).toBeGreaterThan(0)
  })

  it('clearing the timer on abort prevents the resolve callback from running', async () => {
    const controller = new AbortController()
    const resolveSpy = vi.fn()
    searchCrew('pilot', { signal: controller.signal }).then(resolveSpy).catch(() => {})
    controller.abort()
    vi.runAllTimers()
    // Even after all timers run, the resolve branch must not have been called.
    expect(resolveSpy).not.toHaveBeenCalled()
  })
})
