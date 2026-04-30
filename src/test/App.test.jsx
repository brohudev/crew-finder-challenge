/**
 * Tests for the race-condition fix in App.jsx.
 *
 * We use fireEvent.change rather than userEvent.type throughout because
 * userEvent v14 internally schedules micro-delays that interfere with
 * vi.useFakeTimers(). fireEvent is synchronous and gives us full control
 * over what advances — which is exactly what we need to reproduce and
 * verify the race condition fix.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, act, waitFor } from '@testing-library/react'
import App from '../App'

// Advance all pending timers AND flush the microtask queue (Promise chains).
async function flushAll() {
  await act(async () => {
    vi.runAllTimers()
    await Promise.resolve()
    await Promise.resolve() // two ticks to settle nested .then() chains
  })
}

// Helper: type into the input by firing a change event.
function typeInto(input, value) {
  fireEvent.change(input, { target: { value } })
}

// ---------------------------------------------------------------------------
// Suite
// ---------------------------------------------------------------------------

describe('App — debounce', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('does not render results while still within the debounce window', async () => {
    render(<App />)
    const input = screen.getByRole('textbox')

    await act(async () => {
      typeInto(input, 'a')
      // Advance only 100ms — half the 200ms debounce window.
      vi.advanceTimersByTime(100)
      await Promise.resolve()
    })

    // No results yet — the debounce has held the request back.
    expect(screen.queryAllByRole('listitem')).toHaveLength(0)
  })

  it('renders results after typing pauses past the debounce window', async () => {
    render(<App />)
    const input = screen.getByRole('textbox')

    await act(async () => {
      typeInto(input, 'pilot')
    })

    await flushAll()

    // "pilot" matches Cass Okafor and Milo Achterberg.
    const items = screen.getAllByRole('listitem')
    expect(items).toHaveLength(2)
    expect(screen.getByText(/Showing 2 result/)).toBeInTheDocument()
    expect(screen.getByText(/Showing 2 result/).textContent).toContain('pilot')
  })
})

describe('App — race condition (regression)', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  /**
   * Reproduces the original bug scenario.
   *
   * "a" has latency 1150ms, "as" has latency 900ms. Without the fix,
   * "as" resolves first, then "a" overwrites it — results show "a" data
   * while the status line says "as". With the fix the "a" request is
   * aborted when "as" is typed, so only "as" results are applied.
   */
  it('never renders results from a superseded (shorter, slower) query', async () => {
    render(<App />)
    const input = screen.getByRole('textbox')

    // Type "a" and advance past debounce so its request is actually issued.
    await act(async () => {
      typeInto(input, 'a')
      vi.advanceTimersByTime(200) // past debounce
    })

    // Immediately type "as" BEFORE "a"s 1150ms latency elapses.
    await act(async () => {
      typeInto(input, 'as')
    })

    // Flush everything — including the stale "a" timer at 1150ms.
    await flushAll()

    // Status must reference the final query "as".
    expect(screen.getByText(/Showing \d+ result/).textContent).toContain('as')

    // The result count in the status must match the number of visible items
    // (i.e., results are internally consistent — no stale overwrite).
    const items = screen.getAllByRole('listitem')
    expect(
      screen.getByText(new RegExp(`Showing ${items.length} result`)),
    ).toBeInTheDocument()
  })

  it('shows results for the LAST query even when all earlier queries resolve afterward', async () => {
    render(<App />)
    const input = screen.getByRole('textbox')

    // Type "a" → "as" → "ast" → "astr" → "astro", each past the debounce
    // threshold, so all five requests are actually in flight simultaneously.
    const queries = ['a', 'as', 'ast', 'astr', 'astro']
    for (const q of queries) {
      await act(async () => {
        typeInto(input, q)
        vi.advanceTimersByTime(200)
      })
    }

    // Flush — every pending setTimeout fires, including stale "a" at 1150ms.
    await flushAll()

    // Despite all five responses settling, only "astro" results must show.
    expect(screen.getByText(/Showing \d+ result/).textContent).toContain('astro')

    // Count consistency check.
    const items = screen.getAllByRole('listitem')
    expect(
      screen.getByText(new RegExp(`Showing ${items.length} result`)),
    ).toBeInTheDocument()
  })

  it('clears results and status when the input is emptied', async () => {
    render(<App />)
    const input = screen.getByRole('textbox')

    await act(async () => { typeInto(input, 'pilot') })
    await flushAll()
    expect(screen.getAllByRole('listitem').length).toBeGreaterThan(0)

    await act(async () => { typeInto(input, '') })
    await flushAll()

    expect(screen.queryAllByRole('listitem')).toHaveLength(0)
    expect(screen.getByText(/Showing 0 result/).textContent).toContain('(empty)')
  })

  it('loading state resolves to false only for the active query', async () => {
    render(<App />)
    const input = screen.getByRole('textbox')

    // Issue two overlapping requests.
    await act(async () => {
      typeInto(input, 'a')
      vi.advanceTimersByTime(200)
    })
    await act(async () => {
      typeInto(input, 'as')
    })

    // While still in-flight the status should be "Loading…".
    expect(screen.getByText('Loading…')).toBeInTheDocument()

    await flushAll()

    // After the active request resolves, loading must be gone.
    expect(screen.queryByText('Loading…')).not.toBeInTheDocument()
    expect(screen.getByText(/Showing \d+ result/)).toBeInTheDocument()
  })
})
