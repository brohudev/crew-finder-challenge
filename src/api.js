import { CREW } from './data'

// Simulated network latency. Shorter queries take longer to "load" —
// some real backends behave this way for broad searches.
function simulatedLatency(query) {
  return Math.max(150, 1400 - query.length * 250)
}

// Accepts an optional AbortSignal. When the signal fires the pending timer is
// cleared and the promise rejects with the signal's reason (an AbortError),
// so callers can distinguish a deliberate cancellation from a real error.
export function searchCrew(query, { signal } = {}) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(signal.reason)
      return
    }

    const timer = setTimeout(() => {
      const q = query.trim().toLowerCase()
      const matches = CREW.filter(
        c =>
          c.name.toLowerCase().includes(q) ||
          c.role.toLowerCase().includes(q),
      )
      resolve(matches)
    }, simulatedLatency(query))

    signal?.addEventListener('abort', () => {
      clearTimeout(timer)
      reject(signal.reason)
    }, { once: true })
  })
}
