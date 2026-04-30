import { useState, useEffect, useRef } from 'react'
import { searchCrew } from './api'

// How long to wait after the last keystroke before sending a request.
// Keeps the number of in-flight requests low on a constrained network.
const DEBOUNCE_MS = 150

export default function App() {
  const [query, setQuery] = useState('')
  const [results, setResults] = useState([])
  const [loading, setLoading] = useState(false)

  // Holds the AbortController for the currently pending request so we can
  // cancel it the moment a newer request is issued.
  const controllerRef = useRef(null)

  useEffect(() => {
    // Cancel the previous in-flight request (Fix 2 — AbortController).
    controllerRef.current?.abort()

    if (!query) {
      setResults([])
      setLoading(false)
      return
    }

    setLoading(true)

    // Debounce: defer the actual request until typing has paused (Fix 3).
    const debounceTimer = setTimeout(() => {
      const controller = new AbortController()
      controllerRef.current = controller

      searchCrew(query, { signal: controller.signal })
        .then(data => {
          // Fix 1 — ignore-flag guard: only apply results when this response
          // belongs to the current effect invocation.
          if (!controller.signal.aborted) {
            setResults(data)
            setLoading(false)
          }
        })
        .catch(err => {
          // Suppress the expected AbortError from intentional cancellations.
          if (err.name !== 'AbortError') throw err
        })
    }, DEBOUNCE_MS)

    // Cleanup: cancel both the debounce timer and any in-flight request when
    // the effect re-runs (query changed) or the component unmounts.
    return () => {
      clearTimeout(debounceTimer)
      controllerRef.current?.abort()
    }
  }, [query])

  return (
    <div className="app">
      <header>
        <h1>Astro Party Crew Finder</h1>
        <p className="subtitle">Search the crew by name or role.</p>
      </header>

      <input
        className="search"
        value={query}
        onChange={e => setQuery(e.target.value)}
        placeholder="Try typing a name…"
        autoFocus
      />

      <p className="status">
        {loading
          ? 'Loading…'
          : `Showing ${results.length} result${results.length === 1 ? '' : 's'} for “${query || '(empty)'}”`}
      </p>

      <ul className="results">
        {results.map(c => (
          <li key={c.id}>
            <span className="name">{c.name}</span>
            <span className="role">{c.role}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}
