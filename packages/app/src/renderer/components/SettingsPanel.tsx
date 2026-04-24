import { useEffect, useState } from 'react'
import type { ThemeSource } from '../../preload'

interface Props { onClose: () => void }

interface MigrationPreview {
  spoolDbPath: string | null
  syncStateCount: number
}

export default function SettingsPanel({ onClose }: Props) {
  const [theme, setTheme] = useState<ThemeSource>('system')
  const [status, setStatus] = useState<{ dbPath: string; dbSize: number; totalCaptures: number; connectorCount: number } | null>(null)
  const [migrationStatus, setMigrationStatus] = useState<string | null>(null)
  const [migrating, setMigrating] = useState(false)

  useEffect(() => {
    window.spoolDaemon.getTheme().then(setTheme).catch(() => {})
    window.spoolDaemon.getStatus().then(s => setStatus({
      dbPath: s.dbPath, dbSize: s.dbSize, totalCaptures: s.totalCaptures, connectorCount: s.connectorCount,
    })).catch(() => {})
  }, [])

  const onThemeChange = async (t: ThemeSource) => {
    setTheme(t)
    await window.spoolDaemon.setTheme(t)
    const isDark = t === 'dark' || (t === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches)
    document.documentElement.classList.toggle('dark', isDark)
  }

  const onMigrate = async () => {
    setMigrating(true)
    try {
      const result = await (window.spoolDaemon as any).runMigration()
      if (result.status === 'imported') {
        setMigrationStatus(`Imported ${result.importedSyncStates} connector sync states from Spool. Reload to see new connectors.`)
      } else if (result.status === 'already-done') {
        setMigrationStatus('Migration already ran.')
      } else {
        setMigrationStatus(`No Spool DB found at the expected location. ${result.error ?? ''}`)
      }
    } finally {
      setMigrating(false)
    }
  }

  return (
    <div className="flex h-full w-full flex-col bg-warm-bg dark:bg-dark-bg">
      <div className="flex items-center justify-between px-6 py-3 border-b border-warm-border dark:border-dark-border">
        <h2 className="text-lg font-medium text-warm-text dark:text-dark-text">Settings</h2>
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
            <h3 className="text-[11.5px] uppercase tracking-wider font-mono text-warm-muted dark:text-dark-muted mb-2">Appearance</h3>
            <div className="flex gap-2">
              {(['system', 'light', 'dark'] as ThemeSource[]).map(t => (
                <button
                  key={t}
                  onClick={() => onThemeChange(t)}
                  className={[
                    'px-3 py-1.5 text-sm rounded-md border',
                    theme === t
                      ? 'border-accent dark:border-accent-dark text-accent dark:text-accent-dark'
                      : 'border-warm-border dark:border-dark-border text-warm-muted dark:text-dark-muted',
                  ].join(' ')}
                >
                  {t}
                </button>
              ))}
            </div>
          </section>

          <section>
            <h3 className="text-[11.5px] uppercase tracking-wider font-mono text-warm-muted dark:text-dark-muted mb-2">Database</h3>
            <div className="space-y-1 font-mono text-[12.5px] text-warm-muted dark:text-dark-muted">
              <div>path: <span className="text-warm-text dark:text-dark-text">{status?.dbPath ?? '—'}</span></div>
              <div>size: {status ? `${(status.dbSize / 1024 / 1024).toFixed(2)} MB` : '—'}</div>
              <div>captures: {status?.totalCaptures ?? '—'}</div>
              <div>connectors: {status?.connectorCount ?? '—'}</div>
            </div>
          </section>

          <section>
            <h3 className="text-[11.5px] uppercase tracking-wider font-mono text-warm-muted dark:text-dark-muted mb-2">Import from Spool</h3>
            <p className="text-[13px] text-warm-muted dark:text-dark-muted mb-2">
              If you previously used Spool's connector subsystem, import its sync state here so Daemon picks up where it left off (incremental sync only — captures will be re-fetched).
            </p>
            <button
              onClick={onMigrate}
              disabled={migrating}
              className="px-3 py-1.5 text-sm rounded-md border border-warm-border dark:border-dark-border text-warm-text dark:text-dark-text disabled:opacity-50"
            >
              {migrating ? 'Importing…' : 'Run import'}
            </button>
            {migrationStatus && (
              <div className="mt-2 text-[12.5px] font-mono text-warm-muted dark:text-dark-muted">{migrationStatus}</div>
            )}
          </section>
        </div>
      </div>
    </div>
  )
}
