import { useEffect, useState, useCallback } from 'react'
import type { ConnectorStatus } from '@spool-lab/core'

interface Props {
  onClose: () => void
}

interface InstalledPkg {
  packageName: string
  version: string
  connectorId: string
  platform: string
}

export default function SourcesPanel({ onClose }: Props) {
  const [connectors, setConnectors] = useState<ConnectorStatus[]>([])
  const [installed, setInstalled] = useState<InstalledPkg[]>([])
  const [packageInput, setPackageInput] = useState('')
  const [installing, setInstalling] = useState(false)
  const [installError, setInstallError] = useState<string | null>(null)
  const [busy, setBusy] = useState<Set<string>>(new Set())

  const refresh = useCallback(() => {
    window.spoolDaemon.listConnectors().then(setConnectors).catch(() => {})
    ;(window.spoolDaemon as any).installed?.().then(setInstalled).catch(() => {})
  }, [])

  useEffect(() => { refresh() }, [refresh])
  useEffect(() => window.spoolDaemon.onSchedulerEvent(refresh), [refresh])

  const setBusyFor = (id: string, on: boolean) => {
    setBusy(prev => {
      const next = new Set(prev)
      if (on) next.add(id); else next.delete(id)
      return next
    })
  }

  const onToggle = async (id: string, enabled: boolean) => {
    setBusyFor(id, true)
    try {
      await (window.spoolDaemon as any).setEnabled(id, enabled)
      refresh()
    } finally {
      setBusyFor(id, false)
    }
  }

  const onSync = async (id: string) => {
    setBusyFor(id, true)
    try {
      await window.spoolDaemon.syncNow(id)
    } finally {
      setTimeout(() => setBusyFor(id, false), 600)
    }
  }

  const onUninstall = async (id: string) => {
    if (!confirm(`Uninstall connector "${id}"? Captures from this source will be removed.`)) return
    setBusyFor(id, true)
    try {
      await (window.spoolDaemon as any).uninstall(id)
      refresh()
    } finally {
      setBusyFor(id, false)
    }
  }

  const onInstall = async () => {
    const name = packageInput.trim()
    if (!name) return
    setInstalling(true)
    setInstallError(null)
    try {
      const result = await (window.spoolDaemon as any).install(name)
      if (result?.ok) {
        setPackageInput('')
        refresh()
      } else {
        setInstallError(result?.error ?? 'Install failed')
      }
    } catch (err) {
      setInstallError(err instanceof Error ? err.message : String(err))
    } finally {
      setInstalling(false)
    }
  }

  return (
    <div className="flex h-full w-full flex-col bg-warm-bg dark:bg-dark-bg">
      <div className="flex items-center justify-between px-6 py-3 border-b border-warm-border dark:border-dark-border">
        <h2 className="text-lg font-medium text-warm-text dark:text-dark-text">Sources</h2>
        <button
          onClick={onClose}
          className="text-sm text-warm-muted dark:text-dark-muted hover:text-warm-text dark:hover:text-dark-text"
        >
          ← Captures
        </button>
      </div>

      <div className="flex-1 overflow-y-auto px-6 py-4">
        <div className="max-w-2xl mx-auto space-y-6">
          <section>
            <h3 className="text-[11.5px] uppercase tracking-wider font-mono text-warm-muted dark:text-dark-muted mb-2">
              Installed connectors
            </h3>
            {connectors.length === 0 ? (
              <div className="text-sm text-warm-faint dark:text-dark-muted py-4">
                No connectors loaded.
              </div>
            ) : (
              <ul className="space-y-2">
                {connectors.map(c => {
                  const pkg = installed.find(p => p.connectorId === c.id)
                  const isBusy = busy.has(c.id)
                  return (
                    <li
                      key={c.id}
                      className="border border-warm-border dark:border-dark-border rounded-md p-3"
                    >
                      <div className="flex items-baseline justify-between gap-3">
                        <div className="min-w-0 flex-1">
                          <div className="font-medium text-warm-text dark:text-dark-text">
                            {c.label ?? c.id}
                          </div>
                          <div className="font-mono text-[11px] text-warm-faint dark:text-dark-muted truncate">
                            {pkg?.packageName ?? c.id}{pkg?.version ? `@${pkg.version}` : ''}
                          </div>
                        </div>
                        <label className="flex items-center gap-2 text-[11.5px] font-mono text-warm-muted dark:text-dark-muted cursor-pointer">
                          <input
                            type="checkbox"
                            checked={c.enabled}
                            disabled={isBusy}
                            onChange={(e) => onToggle(c.id, e.target.checked)}
                          />
                          {c.enabled ? 'enabled' : 'disabled'}
                        </label>
                      </div>
                      <div className="mt-2 flex items-center justify-between font-mono text-[11px] text-warm-muted dark:text-dark-muted">
                        <span>
                          {c.totalSynced} synced
                          {c.lastForwardSyncAt && ` · last ${new Date(c.lastForwardSyncAt).toLocaleString()}`}
                          {c.consecutiveErrors > 0 && (
                            <span className="text-red-500 dark:text-red-400 ml-2">
                              · {c.consecutiveErrors} consecutive errors
                            </span>
                          )}
                        </span>
                        <span className="flex gap-3">
                          <button
                            onClick={() => onSync(c.id)}
                            disabled={isBusy || !c.enabled}
                            className="text-accent dark:text-accent-dark hover:underline disabled:opacity-40"
                          >
                            sync
                          </button>
                          {pkg && (
                            <button
                              onClick={() => onUninstall(c.id)}
                              disabled={isBusy}
                              className="text-warm-faint dark:text-dark-muted hover:text-red-500 dark:hover:text-red-400 disabled:opacity-40"
                            >
                              uninstall
                            </button>
                          )}
                        </span>
                      </div>
                      {c.lastErrorMessage && (
                        <div className="mt-2 text-[11.5px] font-mono text-red-500 dark:text-red-400 line-clamp-2">
                          {c.lastErrorCode}: {c.lastErrorMessage}
                        </div>
                      )}
                    </li>
                  )
                })}
              </ul>
            )}
          </section>

          <section>
            <h3 className="text-[11.5px] uppercase tracking-wider font-mono text-warm-muted dark:text-dark-muted mb-2">
              Install a community connector
            </h3>
            <div className="flex gap-2">
              <input
                type="text"
                value={packageInput}
                onChange={(e) => setPackageInput(e.target.value)}
                placeholder="@scope/connector-name"
                disabled={installing}
                className="flex-1 px-3 py-2 text-sm rounded-md bg-warm-surface dark:bg-dark-surface border border-warm-border dark:border-dark-border outline-none focus:border-accent dark:focus:border-accent-dark text-warm-text dark:text-dark-text font-mono"
              />
              <button
                onClick={onInstall}
                disabled={installing || !packageInput.trim()}
                className="px-4 py-2 text-sm rounded-md bg-accent dark:bg-accent-dark text-white disabled:opacity-50"
              >
                {installing ? 'Installing…' : 'Install'}
              </button>
            </div>
            {installError && (
              <div className="mt-2 text-[12.5px] font-mono text-red-500 dark:text-red-400">
                {installError}
              </div>
            )}
            <div className="mt-2 text-[11.5px] text-warm-faint dark:text-dark-muted">
              Looking for connectors? Browse the registry at <a href="#" onClick={(e) => { e.preventDefault(); window.spoolDaemon.openExternal('https://spool.lab/connectors') }} className="text-accent dark:text-accent-dark hover:underline">spool.lab/connectors</a>.
            </div>
          </section>
        </div>
      </div>
    </div>
  )
}
