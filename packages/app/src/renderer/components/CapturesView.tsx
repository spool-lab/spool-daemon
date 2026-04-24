import { useEffect, useMemo, useState } from 'react'
import type { Capture, CaptureResult, ConnectorStatus } from '@spool-lab/core'
import SearchBar from './SearchBar.js'
import { getSessionSourceColor, getSessionSourceLabel } from '../../shared/sessionSources.js'

interface Props {
  onConnectClick: () => void
  isDev: boolean
}

export function CapturesView({ onConnectClick, isDev }: Props) {
  const [query, setQuery] = useState('')
  const [recent, setRecent] = useState<Capture[]>([])
  const [results, setResults] = useState<CaptureResult[]>([])
  const [searching, setSearching] = useState(false)
  const [hasSettledQuery, setHasSettledQuery] = useState(true)
  const [connectors, setConnectors] = useState<ConnectorStatus[]>([])
  const [connectorCounts, setConnectorCounts] = useState<Record<string, number>>({})

  // Recent captures + connector counts
  useEffect(() => {
    const refresh = async () => {
      try {
        const [r, c] = await Promise.all([
          window.spool.listRecent(50),
          window.spool.connectors.list(),
        ])
        setRecent(r)
        setConnectors(c)
        const counts: Record<string, number> = {}
        for (const con of c) counts[con.id] = await window.spool.connectors.getCaptureCount(con.id)
        setConnectorCounts(counts)
      } catch {}
    }
    refresh()
    return window.spool.connectors.onEvent(refresh)
  }, [])

  // Debounced search
  useEffect(() => {
    if (!query.trim()) { setResults([]); setHasSettledQuery(true); return }
    setHasSettledQuery(false)
    setSearching(true)
    const handle = setTimeout(() => {
      window.spool.search(query, 50)
        .then(setResults)
        .catch(() => setResults([]))
        .finally(() => { setSearching(false); setHasSettledQuery(true) })
    }, 150)
    return () => clearTimeout(handle)
  }, [query])

  const captureSources = useMemo(() => {
    // Group connectors by platform for chip display
    const byPlatform = new Map<string, number>()
    for (const c of connectors) {
      const platform = c.platform ?? c.id
      byPlatform.set(platform, (byPlatform.get(platform) ?? 0) + (connectorCounts[c.id] ?? 0))
    }
    return Array.from(byPlatform.entries()).map(([platform, count]) => ({
      label: getSessionSourceLabel(platform),
      color: getSessionSourceColor(platform),
      count,
    }))
  }, [connectors, connectorCounts])

  const showPreview = query.trim().length > 0
  const previewState = results.length > 0
    ? 'results'
    : ((searching || !hasSettledQuery) ? 'loading' : 'empty')

  return (
    <div className="flex-1 flex flex-col items-center justify-center px-8 pb-10 gap-0">
      <h1 className="text-[48px] font-bold tracking-[-0.04em] leading-none mb-2 select-none">
        Spool<span className="text-accent">.</span><span className="text-warm-faint dark:text-dark-muted text-[24px] align-baseline ml-1 font-medium tracking-tight">daemon</span>
      </h1>
      <p className="text-sm text-warm-muted dark:text-dark-muted mb-8 select-none">
        Background sync for your captures.
      </p>
      {isDev && (
        <div className="mb-4 rounded-full border border-accent/30 bg-accent/10 px-3 py-1 text-[11px] font-medium uppercase tracking-[0.12em] text-accent dark:text-accent-dark">
          dev build
        </div>
      )}
      <div className="w-full max-w-[520px] mb-5 relative">
        <SearchBar
          query={query}
          onChange={setQuery}
          isSearching={searching}
          variant="home"
          placeholder="Search your captures…"
        />
        <p className="mt-2 px-3 text-[11px] text-warm-faint dark:text-dark-muted select-none">
          Space = all terms. Quotes = exact phrase.
        </p>
        {showPreview && (
          <div
            className={[
              'absolute top-full left-0 right-0 mt-1.5 rounded-2xl border border-warm-border dark:border-dark-border',
              'bg-warm-bg/95 dark:bg-dark-bg/95 backdrop-blur-sm shadow-lg overflow-hidden z-10',
              'transition-[opacity,transform,box-shadow] duration-180 opacity-100 translate-y-0',
            ].join(' ')}
          >
            <div className={`transition-opacity duration-180 ${searching ? 'opacity-95' : 'opacity-100'}`}>
              {previewState === 'results' && results.slice(0, 5).map(r =>
                <CaptureSuggestionRow key={r.captureUuid} result={r} />
              )}
              {previewState === 'loading' && (
                <div className="px-4 py-3 flex items-center gap-3 text-sm text-warm-muted dark:text-dark-muted">
                  <span className="w-1.5 h-1.5 rounded-full bg-accent dark:bg-accent-dark animate-pulse" />
                  <span>Searching captures…</span>
                </div>
              )}
              {previewState === 'empty' && (
                <div className="px-4 py-3 text-sm text-warm-muted dark:text-dark-muted">
                  No quick matches yet.
                </div>
              )}
            </div>
            {results.length > 5 && (
              <div className="w-full text-left px-4 py-2.5 border-t border-warm-border dark:border-dark-border text-xs text-warm-faint dark:text-dark-muted">
                {results.length} matches total
              </div>
            )}
          </div>
        )}
      </div>
      {!showPreview && (
        <SourceChips sources={captureSources} onConnectClick={onConnectClick} />
      )}
      {!showPreview && recent.length > 0 && (
        <div className="mt-12 w-full max-w-[600px]">
          <div className="text-[11px] uppercase tracking-[0.04em] font-mono text-warm-faint dark:text-dark-muted mb-2 px-1">
            Recent
          </div>
          <ul className="divide-y divide-warm-border dark:divide-dark-border border border-warm-border dark:border-dark-border rounded-xl overflow-hidden bg-warm-surface/40 dark:bg-dark-surface/40">
            {recent.slice(0, 8).map(c => <RecentRow key={c.captureUuid} capture={c} />)}
          </ul>
        </div>
      )}
    </div>
  )
}

function SuggestionDot({ color }: { color: string }) {
  return (
    <span className="flex items-center h-5 flex-none">
      <span className="w-1.5 h-1.5 rounded-full" style={{ background: color }} />
    </span>
  )
}

function CaptureSuggestionRow({ result }: { result: CaptureResult }) {
  const snippet = (result.snippet ?? '').replace(/<mark>/g, '<strong>').replace(/<\/mark>/g, '</strong>')
  const origin = result.author
    ? `${result.platform} · You saved this · ${result.author}`
    : `${result.platform} · You saved this`
  return (
    <button
      onClick={() => window.spool.connectors.openExternal(result.url)}
      className="w-full text-left px-4 py-2.5 flex items-start gap-3
                 hover:bg-warm-surface dark:hover:bg-dark-surface
                 transition-[background-color,color] duration-150"
    >
      <SuggestionDot color={getSessionSourceColor(result.platform)} />
      <span className="flex-1 min-w-0">
        <span className="block text-sm text-warm-text dark:text-dark-text truncate">
          {result.title || result.url}
        </span>
        <span
          className="block text-xs text-warm-faint dark:text-dark-muted truncate
                     [&>strong]:font-semibold [&>strong]:text-accent dark:[&>strong]:text-accent-dark"
          dangerouslySetInnerHTML={{ __html: snippet || origin }}
        />
      </span>
    </button>
  )
}

function RecentRow({ capture }: { capture: Capture }) {
  return (
    <li>
      <button
        onClick={() => window.spool.connectors.openExternal(capture.url)}
        className="w-full text-left px-4 py-2.5 flex items-start gap-3
                   hover:bg-warm-surface dark:hover:bg-dark-surface
                   transition-[background-color,color] duration-150"
      >
        <SuggestionDot color={getSessionSourceColor(capture.platform)} />
        <span className="flex-1 min-w-0">
          <span className="block text-sm text-warm-text dark:text-dark-text truncate">
            {capture.title || capture.url}
          </span>
          <span className="block text-xs text-warm-faint dark:text-dark-muted truncate">
            {capture.platform}{capture.author ? ` · ${capture.author}` : ''}
          </span>
        </span>
      </button>
    </li>
  )
}

interface SourceChipsProps {
  sources: Array<{ label: string; color: string; count: number }>
  onConnectClick: () => void
}

function SourceChips({ sources, onConnectClick }: SourceChipsProps) {
  return (
    <div className="flex items-center gap-2 flex-wrap justify-center">
      {sources.map((src, i) => (
        <div
          key={`${src.label}-${i}`}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-full
                     bg-warm-surface dark:bg-dark-surface
                     border border-warm-border dark:border-dark-border
                     text-xs text-warm-muted dark:text-dark-muted select-none"
        >
          <span className="w-1.5 h-1.5 rounded-full flex-none" style={{ background: src.color }} />
          <span className="font-medium">{src.label}</span>
          <span className="text-warm-faint dark:text-dark-muted tabular-nums">{src.count}</span>
        </div>
      ))}
      <button
        onClick={onConnectClick}
        className="flex items-center gap-1.5 px-3 py-1.5 rounded-full
                   border border-dashed border-warm-border2 dark:border-dark-border
                   text-xs text-warm-faint dark:text-dark-muted select-none
                   hover:text-accent dark:hover:text-accent-dark hover:border-accent/40 dark:hover:border-accent-dark/40 transition-colors cursor-pointer"
      >
        <span>+ Connect</span>
      </button>
    </div>
  )
}
