import { useCallback, useEffect, useMemo, useState, type MouseEvent } from 'react'
import { ArrowLeft, RefreshCw } from 'lucide-react'
import type { Capture, CaptureListCursor, CaptureResult, ConnectorStatus } from '@spool-lab/daemon-core'
import SearchBar from './SearchBar.js'
import CaptureDrawer from './CaptureDrawer.js'
import { PlatformBadge } from './Badges.js'
import { getSessionSourceColor, getSessionSourceLabel } from '../../shared/sessionSources.js'
import { formatRelativeDate } from '../../shared/formatDate.js'

export type SourceRef =
  | { kind: 'platform'; id: string; label?: string; color?: string }
  | { kind: 'connector'; id: string; label?: string; color?: string }

type Props = {
  source: SourceRef
  onBack: () => void
}

type SourceRow = Capture | CaptureResult

const PAGE_SIZE = 80

export default function SourceCapturesView({ source, onBack }: Props) {
  const normalizedSource = useMemo(() => normalizeSourceRef(source), [source])
  const [query, setQuery] = useState('')
  const [captures, setCaptures] = useState<Capture[]>([])
  const [results, setResults] = useState<CaptureResult[]>([])
  const [nextCursor, setNextCursor] = useState<CaptureListCursor | null>(null)
  const [totalCount, setTotalCount] = useState(0)
  const [loading, setLoading] = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)
  const [isSearching, setIsSearching] = useState(false)
  const [sort, setSort] = useState<'recent' | 'oldest'>('recent')
  const [openUuid, setOpenUuid] = useState<string | null>(null)
  const [connectors, setConnectors] = useState<ConnectorStatus[]>([])

  const filter = useMemo(() => normalizedSource.kind === 'platform'
    ? { platform: normalizedSource.id }
    : { connectorId: normalizedSource.id },
  [normalizedSource])

  const sourceLabel = normalizedSource.label ?? (normalizedSource.kind === 'platform' ? getSessionSourceLabel(normalizedSource.id) : normalizedSource.id)
  const sourceColor = normalizedSource.color ?? (normalizedSource.kind === 'platform' ? getSessionSourceColor(normalizedSource.id) : '#888')
  const hasSourceId = normalizedSource.id.trim().length > 0
  const matchingConnectors = connectors.filter(c => normalizedSource.kind === 'platform'
    ? (c.platform ?? c.id) === normalizedSource.id
    : c.id === normalizedSource.id)
  const canSync = matchingConnectors.some(c => c.enabled)
  const isSyncing = matchingConnectors.some(c => c.syncing)
  const lastSync = matchingConnectors.map(c => c.state.lastForwardSyncAt).filter(Boolean).sort().pop() ?? null

  const loadFirstPage = useCallback(async () => {
    setLoading(true)
    try {
      if (!hasSourceId) {
        setCaptures([])
        setNextCursor(null)
        setTotalCount(0)
        return
      }
      const page = await window.spool.listCaptures({ ...filter, limit: PAGE_SIZE, sort })
      setCaptures(page.captures)
      setNextCursor(page.nextCursor)
      setTotalCount(page.totalCount)
    } finally {
      setLoading(false)
    }
  }, [filter, hasSourceId, sort])

  useEffect(() => {
    void loadFirstPage()
  }, [loadFirstPage])

  useEffect(() => {
    const refreshConnectors = () => window.spool.connectors.list().then(setConnectors).catch(() => setConnectors([]))
    void refreshConnectors()
    return window.spool.connectors.onEvent((event) => {
      if (event.type === 'sync-complete' || event.type === 'sync-error' || event.type === 'sync-start') {
        void refreshConnectors()
        if (event.type === 'sync-complete') void loadFirstPage()
      }
    })
  }, [loadFirstPage])

  useEffect(() => {
    const trimmed = query.trim()
    if (!trimmed || !hasSourceId) {
      setResults([])
      setIsSearching(false)
      return
    }

    setIsSearching(true)
    const handle = setTimeout(() => {
      window.spool.search(trimmed, 100, filter)
        .then(setResults)
        .catch(() => setResults([]))
        .finally(() => setIsSearching(false))
    }, 150)
    return () => clearTimeout(handle)
  }, [filter, hasSourceId, query])

  const loadMore = async () => {
    if (!hasSourceId || !nextCursor || loadingMore || query.trim()) return
    setLoadingMore(true)
    try {
      const page = await window.spool.listCaptures({ ...filter, limit: PAGE_SIZE, sort, cursor: nextCursor })
      setCaptures(prev => [...prev, ...page.captures])
      setNextCursor(page.nextCursor)
      setTotalCount(page.totalCount)
    } finally {
      setLoadingMore(false)
    }
  }

  const syncNow = async () => {
    if (!canSync || isSyncing) return
    const targets = matchingConnectors.length > 0 ? matchingConnectors : connectors.filter(c => (c.platform ?? c.id) === normalizedSource.id)
    await Promise.all(targets.filter(c => c.enabled).map(c => window.spool.connectors.syncNow(c.id).catch(() => ({ ok: false }))))
  }

  const rows: SourceRow[] = query.trim() ? results : captures
  const empty = !loading && rows.length === 0

  return (
    <div className="h-full flex flex-col overflow-hidden">
      <div className="flex items-center gap-3 px-4 h-10 flex-none mt-2">
        <button
          type="button"
          onClick={onBack}
          aria-label="Back"
          className="h-7 w-7 rounded-[6px] flex items-center justify-center text-warm-muted dark:text-dark-muted hover:text-warm-text dark:hover:text-dark-text hover:bg-warm-surface dark:hover:bg-dark-surface transition-colors"
        >
          <ArrowLeft size={15} strokeWidth={2} />
        </button>
        <SearchBar
          query={query}
          onChange={setQuery}
          onSubmit={() => {}}
          isSearching={isSearching}
          variant="compact"
          placeholder={`Search ${sourceLabel} captures...`}
        />
      </div>

      <div className="px-4 pt-4 pb-3 border-b border-warm-border dark:border-dark-border flex-none">
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full flex-none" style={{ background: sourceColor }} />
              <h2 className="text-base font-semibold text-warm-text dark:text-dark-text truncate">{sourceLabel}</h2>
              <span className="text-[11px] font-mono text-warm-faint dark:text-dark-muted tabular-nums">{totalCount}</span>
            </div>
            <p className="text-xs text-warm-faint dark:text-dark-muted mt-1">
              {normalizedSource.kind === 'platform' ? 'Platform timeline' : 'Connector timeline'}
              {lastSync ? ` · synced ${formatRelativeDate(lastSync)}` : ''}
            </p>
          </div>

          <div className="flex items-center gap-2 flex-none">
            <select
              value={sort}
              onChange={(e) => setSort(e.target.value as 'recent' | 'oldest')}
              disabled={!!query.trim()}
              aria-label="Sort captures"
              className="appearance-none h-8 rounded-full border border-warm-border dark:border-dark-border bg-warm-surface dark:bg-dark-surface px-3 text-xs font-medium text-warm-text dark:text-dark-text outline-none transition-colors hover:border-accent/50 disabled:opacity-50"
            >
              <option value="recent">Recent</option>
              <option value="oldest">Oldest</option>
            </select>
            <button
              type="button"
              onClick={syncNow}
              disabled={!canSync || isSyncing}
              className="h-8 w-8 rounded-[6px] flex items-center justify-center border border-warm-border dark:border-dark-border text-warm-muted dark:text-dark-muted hover:text-accent dark:hover:text-accent-dark hover:border-accent/40 disabled:opacity-50 disabled:hover:text-warm-muted dark:disabled:hover:text-dark-muted transition-colors"
              title={canSync ? 'Sync source' : 'Source is not connected'}
              aria-label="Sync source"
            >
              <RefreshCw size={14} strokeWidth={2} className={isSyncing ? 'animate-spin' : ''} />
            </button>
          </div>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto">
        {loading ? (
          <StateBlock label="Loading captures..." />
        ) : empty ? (
          <StateBlock label={query.trim() ? `No ${sourceLabel} matches.` : `No ${sourceLabel} captures yet.`} />
        ) : (
          <>
            <div className="divide-y divide-warm-border dark:divide-dark-border">
              {rows.map(r => <SourceCaptureRow key={r.captureUuid} row={r} onOpen={setOpenUuid} />)}
            </div>
            {!query.trim() && nextCursor && (
              <div className="px-4 py-4">
                <button
                  type="button"
                  onClick={loadMore}
                  disabled={loadingMore}
                  className="h-8 px-3 rounded-[6px] border border-warm-border dark:border-dark-border text-xs font-medium text-warm-muted dark:text-dark-muted hover:text-warm-text dark:hover:text-dark-text hover:bg-warm-surface dark:hover:bg-dark-surface disabled:opacity-50 transition-colors"
                >
                  {loadingMore ? 'Loading...' : 'Load more'}
                </button>
              </div>
            )}
          </>
        )}
      </div>

      <CaptureDrawer uuid={openUuid} onClose={() => setOpenUuid(null)} />
    </div>
  )
}

function SourceCaptureRow({ row, onOpen }: { row: SourceRow; onOpen: (uuid: string) => void }) {
  const snippet = 'snippet' in row ? (row.snippet ?? '').replace(/<mark>/g, '<strong>').replace(/<\/mark>/g, '</strong>') : ''
  const color = getSessionSourceColor(row.platform)
  const date = formatRelativeDate(row.capturedAt)
  const handleClick = (e: MouseEvent<HTMLAnchorElement>) => {
    e.preventDefault()
    if (e.metaKey || e.ctrlKey) {
      window.spool.connectors.openExternal(row.url)
      return
    }
    onOpen(row.captureUuid)
  }

  return (
    <a
      href={row.url}
      onClick={handleClick}
      className="block px-4 py-3 hover:bg-warm-surface dark:hover:bg-dark-surface transition-colors cursor-pointer"
    >
      <div className="flex items-center gap-2 mb-1.5">
        <PlatformBadge platform={row.platform} color={color} />
        <span className="text-xs text-warm-muted dark:text-dark-muted truncate flex-1">
          {row.author ? row.author : 'You saved this'}
        </span>
        <span className="text-xs text-warm-faint dark:text-dark-muted flex-none">{date}</span>
      </div>
      {snippet ? (
        <p
          className="font-mono text-xs text-warm-text dark:text-dark-text leading-relaxed [&>strong]:font-semibold [&>strong]:text-accent dark:[&>strong]:text-accent-dark select-text cursor-text"
          dangerouslySetInnerHTML={{ __html: snippet }}
        />
      ) : (
        <p className="text-sm font-medium text-warm-text dark:text-dark-text truncate">{row.title || row.url}</p>
      )}
      <p className="text-xs text-warm-faint dark:text-dark-muted mt-1 truncate">
        {snippet ? row.title || row.url : row.url}
      </p>
    </a>
  )
}

function StateBlock({ label }: { label: string }) {
  return (
    <div className="h-full flex items-center justify-center pb-12 text-sm text-warm-faint dark:text-dark-muted">
      {label}
    </div>
  )
}

function normalizeSourceRef(source: SourceRef): SourceRef {
  const id = source.id?.trim()
  if (id) return source

  if (source.kind === 'platform') {
    const inferred = inferPlatformId(source.label)
    if (inferred) return { ...source, id: inferred }
  }

  return source
}

function inferPlatformId(label?: string): string | null {
  const normalized = label?.trim().toLowerCase()
  if (!normalized) return null
  if (normalized === 'x' || normalized === 'twitter' || normalized.includes('twitter')) return 'twitter'
  if (normalized.includes('github')) return 'github'
  if (normalized.includes('youtube')) return 'youtube'
  if (normalized.includes('reddit')) return 'reddit'
  if (normalized.includes('hacker news')) return 'hackernews'
  if (normalized.includes('typeless')) return 'typeless'
  if (normalized.includes('xiaohongshu')) return 'xiaohongshu'
  return null
}
