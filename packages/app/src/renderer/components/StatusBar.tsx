import { useEffect, useState } from 'react'

interface Status {
  totalCaptures: number
  connectorCount: number
  lastSyncedAt: string | null
}

function formatRelative(iso: string | null): string {
  if (!iso) return 'never'
  const then = new Date(iso).getTime()
  const now = Date.now()
  const diff = Math.max(0, now - then)
  const sec = Math.floor(diff / 1000)
  if (sec < 60) return `${sec}s ago`
  const min = Math.floor(sec / 60)
  if (min < 60) return `${min}m ago`
  const hr = Math.floor(min / 60)
  if (hr < 24) return `${hr}h ago`
  const day = Math.floor(hr / 24)
  return `${day}d ago`
}

interface Props {
  onOpenSources?: () => void
  onOpenSettings?: () => void
}

export default function StatusBar({ onOpenSources, onOpenSettings }: Props = {}) {
  const [status, setStatus] = useState<Status | null>(null)
  const [syncing, setSyncing] = useState(false)

  useEffect(() => {
    let alive = true
    const refresh = () => {
      window.spoolDaemon.getStatus().then(s => {
        if (alive) setStatus({
          totalCaptures: s.totalCaptures,
          connectorCount: s.connectorCount,
          lastSyncedAt: s.lastSyncedAt,
        })
      }).catch(() => {})
    }
    refresh()
    const id = setInterval(refresh, 5000)
    return () => { alive = false; clearInterval(id) }
  }, [])

  useEffect(() => {
    return window.spoolDaemon.onSchedulerEvent(() => {
      // refresh on any scheduler event
      window.spoolDaemon.getStatus().then(s => setStatus({
        totalCaptures: s.totalCaptures,
        connectorCount: s.connectorCount,
        lastSyncedAt: s.lastSyncedAt,
      })).catch(() => {})
    })
  }, [])

  const onSync = async () => {
    setSyncing(true)
    try { await window.spoolDaemon.syncNow() } finally {
      setTimeout(() => setSyncing(false), 800)
    }
  }

  return (
    <div className="flex items-center justify-between px-4 py-1.5 text-[11.5px] border-t border-warm-border dark:border-dark-border bg-warm-surface dark:bg-dark-surface text-warm-muted dark:text-dark-muted font-mono">
      <div className="flex items-center gap-3">
        <span>{status?.totalCaptures ?? '—'} captures</span>
        <span className="opacity-50">·</span>
        <span>{status?.connectorCount ?? '—'} connectors</span>
        <span className="opacity-50">·</span>
        <span>last sync {formatRelative(status?.lastSyncedAt ?? null)}</span>
      </div>
      <div className="flex items-center gap-3">
        {onOpenSources && (
          <button onClick={onOpenSources} className="hover:text-warm-text dark:hover:text-dark-text">
            sources
          </button>
        )}
        {onOpenSettings && (
          <button onClick={onOpenSettings} className="hover:text-warm-text dark:hover:text-dark-text">
            settings
          </button>
        )}
        <span className="opacity-50">·</span>
        <button
          onClick={onSync}
          disabled={syncing}
          className="text-accent dark:text-accent-dark hover:underline disabled:opacity-50"
        >
          {syncing ? 'syncing…' : 'sync now'}
        </button>
      </div>
    </div>
  )
}
