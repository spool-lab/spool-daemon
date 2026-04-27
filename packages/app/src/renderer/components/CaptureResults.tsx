import { useEffect, useState, type MouseEvent } from 'react'
import type { CaptureResult } from '@spool-lab/daemon-core'
import { PlatformBadge } from './Badges.js'
import { SEARCH_SORT_OPTIONS, type SearchSortOrder, DEFAULT_SEARCH_SORT_ORDER } from '../../shared/searchSort.js'
import { getSessionSourceColor, getSessionSourceLabel } from '../../shared/sessionSources.js'
import { formatRelativeDate } from '../../shared/formatDate.js'
import CaptureDrawer from './CaptureDrawer.js'

type Props = {
  results: CaptureResult[]
  query: string
  defaultSortOrder?: SearchSortOrder
}

export default function CaptureResults({ results, query, defaultSortOrder = DEFAULT_SEARCH_SORT_ORDER }: Props) {
  const [activeFilter, setActiveFilter] = useState('all')
  const [sortOrder, setSortOrder] = useState<SearchSortOrder>(defaultSortOrder)
  const [openUuid, setOpenUuid] = useState<string | null>(null)

  useEffect(() => { setSortOrder(defaultSortOrder) }, [defaultSortOrder])

  if (results.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center h-full text-warm-faint dark:text-dark-muted gap-2 pb-12">
        <svg width="32" height="32" viewBox="0 0 32 32" fill="none" className="opacity-30">
          <circle cx="14" cy="14" r="9" stroke="currentColor" strokeWidth="2"/>
          <path d="M22 22L28 28" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/>
        </svg>
        <p className="text-sm text-warm-muted dark:text-dark-muted">No results for "{query}"</p>
        <p className="text-xs text-warm-faint dark:text-dark-muted opacity-80">
          Try different keywords, or wait for the next sync to bring in new captures.
        </p>
      </div>
    )
  }

  const sourceKeys = [...new Set(results.map(r => r.platform))]
  const filtered = activeFilter === 'all'
    ? results
    : results.filter(r => r.platform === activeFilter)
  const sorted = sortResults(filtered, sortOrder)

  return (
    <div className="h-full flex flex-col overflow-hidden">
      <div className="flex items-center gap-3 border-b border-warm-border dark:border-dark-border px-4 min-h-11 flex-none">
        <div className="flex gap-0 min-w-0 flex-1 overflow-x-auto overflow-y-hidden scrollbar-none">
          {(['all', ...sourceKeys] as string[]).map(src => (
            <button
              key={src}
              onClick={() => setActiveFilter(src)}
              className={`px-3 py-2 text-xs font-medium border-b-2 -mb-px transition-colors whitespace-nowrap flex items-center gap-1 ${
                activeFilter === src
                  ? 'border-accent text-warm-text dark:text-dark-text'
                  : 'border-transparent text-warm-muted dark:text-dark-muted hover:text-warm-text dark:hover:text-dark-text'
              }`}
            >
              {src === 'all' ? 'All' : getSessionSourceLabel(src)}
            </button>
          ))}
        </div>

        <div className="relative flex-none">
          <select
            value={sortOrder}
            onChange={(e) => setSortOrder(e.target.value as SearchSortOrder)}
            aria-label="Sort results"
            className="appearance-none h-8 rounded-full border border-warm-border dark:border-dark-border bg-warm-surface dark:bg-dark-surface pl-3 pr-9 text-xs font-medium text-warm-text dark:text-dark-text outline-none transition-colors hover:border-accent/50 hover:bg-warm-surface2 dark:hover:bg-dark-surface2 focus:border-accent"
          >
            {SEARCH_SORT_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
          <svg aria-hidden="true" viewBox="0 0 12 12" className="pointer-events-none absolute right-3 top-1/2 h-3 w-3 -translate-y-1/2 text-warm-muted dark:text-dark-muted" fill="none">
            <path d="M2.5 4.5L6 8l3.5-3.5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto">
        <div className="divide-y divide-warm-border dark:divide-dark-border">
          {sorted.map(r => <CaptureRow key={r.captureUuid} result={r} onOpen={setOpenUuid} />)}
        </div>
      </div>

      <CaptureDrawer uuid={openUuid} onClose={() => setOpenUuid(null)} />
    </div>
  )
}

function CaptureRow({ result, onOpen }: { result: CaptureResult; onOpen: (uuid: string) => void }) {
  const snippet = (result.snippet ?? '').replace(/<mark>/g, '<strong>').replace(/<\/mark>/g, '</strong>')
  const date = formatRelativeDate(result.capturedAt)
  const color = getSessionSourceColor(result.platform)

  const handleClick = (e: MouseEvent<HTMLAnchorElement>) => {
    e.preventDefault()
    // Cmd/Ctrl-click → open original directly (escape hatch / muscle memory)
    if (e.metaKey || e.ctrlKey) {
      window.spool.connectors.openExternal(result.url)
      return
    }
    onOpen(result.captureUuid)
  }

  return (
    <a
      href={result.url}
      onClick={handleClick}
      className="block px-4 py-3 hover:bg-warm-surface dark:hover:bg-dark-surface transition-colors cursor-pointer"
    >
      <div className="flex items-center gap-2 mb-1.5">
        <PlatformBadge platform={result.platform} color={color} />
        <span className="text-xs text-warm-muted dark:text-dark-muted truncate flex-1">
          {result.author ? `You saved this · ${result.author}` : 'You saved this'}
        </span>
        <span className="text-xs text-warm-faint dark:text-dark-muted flex-none">{date}</span>
      </div>

      <p
        className="font-mono text-xs text-warm-text dark:text-dark-text leading-relaxed [&>strong]:font-semibold [&>strong]:text-accent dark:[&>strong]:text-accent-dark select-text cursor-text"
        dangerouslySetInnerHTML={{ __html: snippet }}
      />

      <p className="text-xs text-warm-faint dark:text-dark-muted mt-1 truncate">
        {result.title || result.url}
      </p>
    </a>
  )
}

function sortResults(results: CaptureResult[], order: SearchSortOrder): CaptureResult[] {
  if (order === 'relevance') return results
  const out = [...results]
  out.sort((a, b) => Date.parse(b.capturedAt) - Date.parse(a.capturedAt) || a.rank - b.rank)
  return out
}
