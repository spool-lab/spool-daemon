import { useEffect, useState, useCallback } from 'react'
import type { Capture, CaptureResult } from '@spool-lab/core'
import SearchBar from './SearchBar'

type Mode = 'home' | 'results'

export function CapturesView() {
  const [query, setQuery] = useState('')
  const [recent, setRecent] = useState<Capture[]>([])
  const [results, setResults] = useState<CaptureResult[]>([])
  const [searching, setSearching] = useState(false)

  const mode: Mode = query.trim() ? 'results' : 'home'

  // Load recent on mount and after each scheduler event
  const loadRecent = useCallback(() => {
    window.spoolDaemon.listRecent(50).then(setRecent).catch(() => {})
  }, [])

  useEffect(() => { loadRecent() }, [loadRecent])
  useEffect(() => window.spoolDaemon.onSchedulerEvent(loadRecent), [loadRecent])

  // Debounced search
  useEffect(() => {
    if (!query.trim()) { setResults([]); return }
    setSearching(true)
    const handle = setTimeout(() => {
      window.spoolDaemon.search(query, 50)
        .then(setResults)
        .catch(() => setResults([]))
        .finally(() => setSearching(false))
    }, 150)
    return () => clearTimeout(handle)
  }, [query])

  if (mode === 'home') {
    return (
      <div className="flex h-full w-full flex-col">
        <div className="flex flex-1 flex-col items-center pt-32 px-6">
          <div className="text-3xl font-medium tracking-tight text-warm-text dark:text-dark-text mb-8">
            Spool Daemon
          </div>
          <div className="w-full max-w-2xl">
            <SearchBar query={query} onChange={setQuery} variant="home" placeholder="Search your captures…" />
          </div>
          <div className="mt-12 w-full max-w-2xl">
            <div className="text-[11.5px] uppercase tracking-wider font-mono text-warm-muted dark:text-dark-muted mb-3">
              Recent captures
            </div>
            {recent.length === 0 ? (
              <div className="text-sm text-warm-faint dark:text-dark-muted">
                No captures yet. Connectors will start syncing automatically.
              </div>
            ) : (
              <ul className="space-y-1">
                {recent.slice(0, 20).map(c => <RecentRow key={c.captureUuid} capture={c} />)}
              </ul>
            )}
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="flex h-full w-full flex-col">
      <div className="px-6 pt-4 pb-3 border-b border-warm-border dark:border-dark-border">
        <div className="max-w-2xl mx-auto">
          <SearchBar query={query} onChange={setQuery} variant="compact" isSearching={searching} placeholder="Search your captures…" />
        </div>
      </div>
      <div className="flex-1 overflow-y-auto px-6 py-4">
        <div className="max-w-2xl mx-auto">
          {results.length === 0 && !searching ? (
            <div className="text-sm text-warm-faint dark:text-dark-muted text-center py-12">No matches.</div>
          ) : (
            <ul className="space-y-3">
              {results.map(r => <ResultRow key={r.captureUuid} result={r} />)}
            </ul>
          )}
        </div>
      </div>
    </div>
  )
}

function RecentRow({ capture }: { capture: Capture }) {
  return (
    <li className="flex items-baseline gap-3 text-sm">
      <span className="font-mono text-[11px] text-warm-faint dark:text-dark-muted shrink-0 w-16 truncate">
        {capture.platform}
      </span>
      <a
        href={capture.url}
        onClick={(e) => { e.preventDefault(); window.spoolDaemon.openExternal(capture.url) }}
        className="text-warm-text dark:text-dark-text hover:text-accent dark:hover:text-accent-dark truncate"
      >
        {capture.title}
      </a>
    </li>
  )
}

function ResultRow({ result }: { result: CaptureResult }) {
  return (
    <li className="border border-warm-border dark:border-dark-border rounded-md p-3 hover:border-accent/40 dark:hover:border-accent-dark/40 transition-colors">
      <div className="flex items-baseline justify-between gap-3 mb-1">
        <a
          href={result.url}
          onClick={(e) => { e.preventDefault(); window.spoolDaemon.openExternal(result.url) }}
          className="font-medium text-warm-text dark:text-dark-text hover:text-accent dark:hover:text-accent-dark truncate"
        >
          {result.title}
        </a>
        <span className="font-mono text-[11px] text-warm-faint dark:text-dark-muted shrink-0">{result.platform}</span>
      </div>
      <div
        className="text-[13px] text-warm-muted dark:text-dark-muted line-clamp-2"
        dangerouslySetInnerHTML={{ __html: result.snippet }}
      />
      <div className="mt-1.5 font-mono text-[10.5px] text-warm-faint dark:text-dark-muted truncate">{result.url}</div>
    </li>
  )
}
