import { useState, useEffect, useCallback, useMemo, type ReactNode } from 'react'
import type { ConnectorStatus, RegistryConnector } from '@spool-lab/core'
import type { ThemeEditorStateV1 } from '../theme/editorTypes.js'
import ThemeEditorSection from './ThemeEditorSection.js'
import { commonLabel } from '../lib/common-label.js'
import { PackageSetupCard } from './PackageSetupCard.js'

// ── Types ──────────────────────────────────────────────────────────────────

type SettingsTab = 'general' | 'appearance' | 'connectors'

function stripLabelPrefix(label: string, prefix: string): string {
  if (!prefix || label === prefix) return label
  const withSpace = prefix + ' '
  return label.startsWith(withSpace) ? label.slice(withSpace.length) : label
}

interface Props {
  onClose: () => void
  initialTab?: SettingsTab
  themeEditor: ThemeEditorStateV1
  onThemeEditorChange: (next: ThemeEditorStateV1) => void
}

type Theme = 'system' | 'light' | 'dark'

const _UNUSED_MODE_LABELS: Record<string, string> = {
  extension: 'ACP Extension',
  native: 'ACP Native',
  websocket: 'WebSocket',
  sdk: 'Built-in SDK',
}

const SDK_MODEL_OPTIONS = [
  { value: 'claude-sonnet-4-6', label: 'Claude Sonnet 4.6' },
  { value: 'claude-opus-4-6', label: 'Claude Opus 4.6' },
  { value: 'claude-haiku-4-5-20251001', label: 'Claude Haiku 4.5' },
  { value: 'claude-sonnet-4-5-20250929', label: 'Claude Sonnet 4.5' },
  { value: 'claude-opus-4-5-20251101', label: 'Claude Opus 4.5' },
] as const

function formatSyncTime(iso: string | null): string {
  if (!iso) return 'never synced'
  const utcIso = iso.endsWith('Z') ? iso : iso + 'Z'
  const diff = Date.now() - new Date(utcIso).getTime()
  const mins = Math.floor(diff / 60000)
  if (mins < 1) return 'just now'
  if (mins < 60) return `${mins}m ago`
  const hours = Math.floor(mins / 60)
  if (hours < 24) return `${hours}h ago`
  const days = Math.floor(hours / 24)
  return `${days}d ago`
}

// ── Sidebar tabs ───────────────────────────────────────────────────────────

const TABS: { id: SettingsTab; label: string; icon: ReactNode }[] = [
  {
    id: 'general',
    label: 'General',
    icon: (
      <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 00.33 1.82l.06.06a2 2 0 01-2.83 2.83l-.06-.06a1.65 1.65 0 00-1.82-.33 1.65 1.65 0 00-1 1.51V21a2 2 0 01-4 0v-.09A1.65 1.65 0 009 19.4a1.65 1.65 0 00-1.82.33l-.06.06a2 2 0 01-2.83-2.83l.06-.06A1.65 1.65 0 004.68 15a1.65 1.65 0 00-1.51-1H3a2 2 0 010-4h.09A1.65 1.65 0 004.6 9a1.65 1.65 0 00-.33-1.82l-.06-.06a2 2 0 012.83-2.83l.06.06A1.65 1.65 0 009 4.68a1.65 1.65 0 001-1.51V3a2 2 0 014 0v.09a1.65 1.65 0 001 1.51 1.65 1.65 0 001.82-.33l.06-.06a2 2 0 012.83 2.83l-.06.06A1.65 1.65 0 0019.4 9a1.65 1.65 0 001.51 1H21a2 2 0 010 4h-.09a1.65 1.65 0 00-1.51 1z"/>
      </svg>
    ),
  },
  {
    id: 'appearance',
    label: 'Appearance',
    icon: (
      <svg
        aria-hidden="true"
        width="14"
        height="14"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M12 3v2.5M12 18.5V21M4.93 4.93l1.77 1.77M17.3 17.3l1.77 1.77M3 12h2.5M18.5 12H21M4.93 19.07l1.77-1.77M17.3 6.7l1.77-1.77" />
        <circle cx="12" cy="12" r="4.25" />
      </svg>
    ),
  },
  {
    id: 'connectors',
    label: 'Connectors',
    icon: (
      <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M12 2v6M12 18v4M4.93 4.93l4.24 4.24M14.83 14.83l4.24 4.24M2 12h6M18 12h4M4.93 19.07l4.24-4.24M14.83 9.17l4.24-4.24"/>
      </svg>
    ),
  },
]

// ── Main component ─────────────────────────────────────────────────────────

export default function SettingsPanel({
  onClose,
  initialTab = 'general',
  themeEditor,
  onThemeEditorChange,
}: Props) {
  const [tab, setTab] = useState<SettingsTab>(initialTab)

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
      <div className="w-[720px] h-[560px] max-w-[calc(100vw-32px)] max-h-[calc(100vh-32px)] bg-warm-bg dark:bg-dark-bg border border-warm-border dark:border-dark-border rounded-[10px] shadow-xl overflow-hidden flex">
        {/* Sidebar */}
        <div className="w-[176px] flex-none bg-warm-surface dark:bg-dark-surface border-r border-warm-border dark:border-dark-border flex flex-col py-3">
          <div className="px-4 mb-3">
            <h2 className="text-sm font-semibold text-warm-text dark:text-dark-text">Settings</h2>
          </div>
          <div className="px-2 space-y-0.5">
            {TABS.map(t => (
              <button
                key={t.id}
                type="button"
                aria-pressed={tab === t.id}
                onClick={() => setTab(t.id)}
                className={`flex w-full items-center gap-2 rounded-[8px] px-3 py-2 text-[12px] transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-accent focus-visible:ring-offset-0 ${
                  tab === t.id
                    ? 'text-accent dark:text-accent-dark bg-accent-bg dark:bg-[#2A1800] font-medium'
                    : 'text-warm-muted dark:text-dark-muted hover:text-warm-text dark:hover:text-dark-text hover:bg-warm-bg/70 dark:hover:bg-dark-bg/60'
                }`}
              >
                {t.icon}
                {t.label}
              </button>
            ))}
          </div>
          <div className="flex-1" />
          <div className="px-4 py-2 text-[10px] text-warm-faint dark:text-dark-muted">
            All data stays local in ~/.spool/
          </div>
        </div>

        {/* Content */}
        <div className="flex-1 flex flex-col min-w-0">
          <div className="flex items-center justify-between px-5 py-3 border-b border-warm-border dark:border-dark-border">
            <h3 className="text-sm font-medium text-warm-text dark:text-dark-text">
              {TABS.find(t => t.id === tab)?.label}
            </h3>
            <button
              type="button"
              aria-label="Close settings"
              onClick={onClose}
              className="rounded-[6px] text-warm-faint dark:text-dark-muted hover:text-warm-text dark:hover:text-dark-text transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-accent focus-visible:ring-offset-0"
            >
              <svg
                aria-hidden="true"
                width="14"
                height="14"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
              </svg>
            </button>
          </div>
          <div className="flex-1 overflow-y-auto px-5 py-4">
            {tab === 'general' && <GeneralTab />}
            {tab === 'appearance' && (
              <AppearanceTab themeEditor={themeEditor} onThemeEditorChange={onThemeEditorChange} />
            )}
            {tab === 'connectors' && <ConnectorsTab />}
          </div>
        </div>
      </div>
    </div>
  )
}

// ── General Tab ────────────────────────────────────────────────────────────

function GeneralTab() {
  const [status, setStatus] = useState<{ dbPath: string; dbSizeBytes: number; totalCaptures: number; connectorCount: number } | null>(null)
  const [migrationStatus, setMigrationStatus] = useState<string | null>(null)
  const [migrating, setMigrating] = useState(false)

  useEffect(() => {
    window.spool.getStatus().then(s => setStatus({
      dbPath: s.dbPath, dbSizeBytes: s.dbSizeBytes, totalCaptures: s.totalCaptures, connectorCount: s.connectorCount,
    })).catch(() => {})
  }, [])

  const onMigrate = async () => {
    setMigrating(true)
    try {
      const result = await window.spool.runMigration()
      if (result.status === 'imported') setMigrationStatus(`Imported ${result.importedSyncStates} connector sync states from Spool. Reload connectors to pick them up.`)
      else if (result.status === 'already-done') setMigrationStatus('Migration already ran.')
      else setMigrationStatus('No Spool DB found at the expected location.')
    } finally { setMigrating(false) }
  }

  return (
    <div className="space-y-6">
      <Section title="Database">
        <div className="space-y-1.5 text-xs">
          <div className="flex items-center justify-between">
            <span className="text-warm-muted dark:text-dark-muted">Path</span>
            <span className="font-mono text-warm-faint dark:text-dark-muted truncate ml-3">{status?.dbPath ?? '…'}</span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-warm-muted dark:text-dark-muted">Size</span>
            <span className="font-mono text-warm-faint dark:text-dark-muted">{status ? `${(status.dbSizeBytes / 1024 / 1024).toFixed(2)} MB` : '…'}</span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-warm-muted dark:text-dark-muted">Captures</span>
            <span className="font-mono text-warm-faint dark:text-dark-muted">{status?.totalCaptures ?? '…'}</span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-warm-muted dark:text-dark-muted">Connectors</span>
            <span className="font-mono text-warm-faint dark:text-dark-muted">{status?.connectorCount ?? '…'}</span>
          </div>
        </div>
      </Section>

      <Section title="Import from Spool">
        <p className="text-xs text-warm-muted dark:text-dark-muted mb-2">
          If you previously used Spool's connector subsystem, import its sync state so Daemon picks up where it left off.
        </p>
        <button
          onClick={onMigrate}
          disabled={migrating}
          className="px-3 py-1.5 text-xs rounded-[6px] border border-warm-border dark:border-dark-border text-warm-text dark:text-dark-text disabled:opacity-50"
        >
          {migrating ? 'Importing…' : 'Run import'}
        </button>
        {migrationStatus && (
          <div className="mt-2 text-[11px] font-mono text-warm-muted dark:text-dark-muted">{migrationStatus}</div>
        )}
      </Section>

      <Section title="About">
        <p className="text-xs text-warm-muted dark:text-dark-muted">
          Spool Daemon — background sync for your captures.
        </p>
        <p className="text-[11px] text-warm-faint dark:text-dark-muted mt-1">
          Sister product of Spool. Made by spool-lab.
        </p>
      </Section>
    </div>
  )
}

function AppearanceTab({
  themeEditor,
  onThemeEditorChange,
}: {
  themeEditor: ThemeEditorStateV1
  onThemeEditorChange: (next: ThemeEditorStateV1) => void
}) {
  const [themeSource, setThemeSource] = useState<Theme>('system')

  useEffect(() => {
    if (!window.spool) return
    window.spool.getTheme().then(t => { if (t) setThemeSource(t) }).catch(console.error)
  }, [])

  const setThemeMode = async (t: Theme) => {
    setThemeSource(t)
    try {
      await window.spool?.setTheme(t)
    } catch (err) {
      console.error('Failed to set theme:', err)
    }
  }

  return (
    <div>
      <ThemeEditorSection
        state={themeEditor}
        onChange={onThemeEditorChange}
        themeSource={themeSource}
        onThemeMode={setThemeMode}
      />
    </div>
  )
}

// ── Connectors Tab ─────────────────────────────────────────────────────────

function ConnectorsTab() {
  const [connectors, setConnectors] = useState<ConnectorStatus[]>([])
  const [connectorCounts, setConnectorCounts] = useState<Record<string, number>>({})
  const [selectedPkg, setSelectedPkg] = useState<string | null>(null)
  const [syncingConnector, setSyncingConnector] = useState<string | null>(null)
  const [syncProgress, setSyncProgress] = useState<Record<string, { added: number; phase: string }>>({})
  const [syncError, setSyncError] = useState<string | null>(null)
  const [availableUpdates, setAvailableUpdates] = useState<Record<string, { current: string; latest: string }>>({})
  const [updatingConnector, setUpdatingConnector] = useState<string | null>(null)
  const [updateErrors, setUpdateErrors] = useState<Record<string, string>>({})
  const [registryConnectors, setRegistryConnectors] = useState<RegistryConnector[]>([])
  const [registryLoading, setRegistryLoading] = useState(true)
  const [registryError, setRegistryError] = useState(false)
  const [installingPackage, setInstallingPackage] = useState<string | null>(null)
  const [installErrors, setInstallErrors] = useState<Record<string, string>>({})
  const [uninstalling, setUninstalling] = useState(false)

  const loadConnectors = useCallback(async () => {
    if (!window.spool?.connectors) return
    const list = await window.spool.connectors.list()
    setConnectors(list)
    const counts: Record<string, number> = {}
    for (const c of list) {
      counts[c.id] = await window.spool.connectors.getCaptureCount(c.id)
    }
    setConnectorCounts(counts)
  }, [])

  useEffect(() => { loadConnectors() }, [loadConnectors])

  useEffect(() => {
    window.spool?.connectors.checkUpdates().then(setAvailableUpdates).catch(() => {})
  }, [])

  // Listen for connector sync events
  useEffect(() => {
    if (!window.spool?.connectors) return () => {}
    const off = window.spool.connectors.onEvent((event) => {
      if (event.type === 'sync-start') {
        setSyncingConnector(event.connectorId ?? null)
        if (event.connectorId) setSyncProgress(prev => ({ ...prev, [event.connectorId!]: { added: 0, phase: 'starting' } }))
      } else if (event.type === 'sync-progress') {
        const p = event.progress as { connectorId: string; phase: string; added: number } | undefined
        if (p) setSyncProgress(prev => ({ ...prev, [p.connectorId]: { added: p.added, phase: p.phase } }))
      } else if (event.type === 'sync-complete' || event.type === 'sync-error') {
        setSyncingConnector(null)
        if (event.connectorId) setSyncProgress(prev => { const next = { ...prev }; delete next[event.connectorId!]; return next })
        loadConnectors()
      } else if (event.type === 'updated') {
        loadConnectors()
        window.spool?.connectors.checkUpdates().then(setAvailableUpdates).catch(() => {})
      } else if (event.type === 'installed') {
        loadConnectors()
      } else if (event.type === 'uninstalled') {
        setSelectedPkg(null)
        loadConnectors()
      }
    })
    return off
  }, [loadConnectors])

  // Refresh when prerequisites status changes (e.g. background check completes)
  useEffect(() => {
    if (!window.spool?.connectors?.onStatusChanged) return
    const unsub = window.spool.connectors.onStatusChanged(() => loadConnectors())
    return () => { unsub() }
  }, [loadConnectors])

  useEffect(() => {
    if (!window.spool?.connectors?.fetchRegistry) return
    setRegistryLoading(true)
    window.spool.connectors.fetchRegistry()
      .then(setRegistryConnectors)
      .catch(() => setRegistryError(true))
      .finally(() => setRegistryLoading(false))
  }, [])

  const installedIds = new Set(connectors.map(c => c.id))
  const uninstalledConnectors = registryConnectors.filter(rc => !installedIds.has(rc.id))

  // Group available connectors by npm package so multi-connector packages show as one row
  const discoverPackages = useMemo(() => {
    const byName = new Map<string, { name: string; label: string; color: string; description: string; subs: Array<{ label: string; description: string }> }>()
    for (const rc of uninstalledConnectors) {
      const existing = byName.get(rc.name)
      if (existing) { existing.subs.push({ label: rc.label, description: rc.description }); continue }
      byName.set(rc.name, { name: rc.name, label: rc.label, color: rc.color, description: rc.description, subs: [{ label: rc.label, description: rc.description }] })
    }
    const pkgs = [...byName.values()]
    for (const pkg of pkgs) {
      if (pkg.subs.length > 1) pkg.label = commonLabel(pkg.subs.map(s => s.label))
    }
    return pkgs
  }, [uninstalledConnectors])

  const handleSync = async (connectorId: string) => {
    if (!window.spool?.connectors) return
    setSyncingConnector(connectorId)
    setSyncError(null)
    try { await window.spool.connectors.syncNow(connectorId) } catch (err) {
      setSyncError(`${connectorId}: ${err instanceof Error ? err.message : String(err)}`)
      setSyncingConnector(null)
    }
  }

  const handleToggleEnabled = async (connectorId: string, enabled: boolean) => {
    if (!window.spool?.connectors) return
    await window.spool.connectors.setEnabled(connectorId, enabled)
    await loadConnectors()
  }

  const handleUpdate = async (connectorId: string) => {
    if (!window.spool?.connectors) return
    setUpdatingConnector(connectorId)
    setUpdateErrors(prev => { const next = { ...prev }; delete next[connectorId]; return next })
    try {
      const result = await window.spool.connectors.update(connectorId)
      if (!result.ok) setUpdateErrors(prev => ({ ...prev, [connectorId]: result.error ?? 'Update failed' }))
    } catch (err) {
      setUpdateErrors(prev => ({ ...prev, [connectorId]: err instanceof Error ? err.message : String(err) }))
    } finally {
      setUpdatingConnector(null)
    }
  }

  const handleInstall = async (packageName: string) => {
    if (!window.spool?.connectors?.install) return
    setInstallingPackage(packageName)
    setInstallErrors(prev => { const next = { ...prev }; delete next[packageName]; return next })
    try {
      const result = await window.spool.connectors.install(packageName)
      if (!result.ok) {
        setInstallErrors(prev => ({ ...prev, [packageName]: result.error ?? 'Install failed' }))
      }
    } catch (err) {
      setInstallErrors(prev => ({ ...prev, [packageName]: err instanceof Error ? err.message : String(err) }))
    } finally {
      setInstallingPackage(null)
    }
  }

  // Package-level detail: find all connectors for selected package
  const pkgConnectors = selectedPkg
    ? connectors.filter(c => (c.packageId ?? (c.packageName || c.id)) === selectedPkg)
    : []

  // ── Detail view (drill-down) — package level ──
  if (selectedPkg && pkgConnectors.length > 0) {
    const first = pkgConnectors[0]!
    const pkgLabel = commonLabel(pkgConnectors.map(c => c.label))

    return (
      <div className="space-y-5">
        {/* Back button */}
        <button
          disabled={uninstalling}
          onClick={() => setSelectedPkg(null)}
          className="flex items-center gap-1.5 text-xs text-warm-muted dark:text-dark-muted hover:text-warm-text dark:hover:text-dark-text transition-colors disabled:opacity-50"
        >
          <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
            <path d="M7.5 2.5L4 6l3.5 3.5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          Back
        </button>

        {/* Package header */}
        <div className="flex items-start gap-3">
          <span className="w-3 h-3 rounded-full flex-none mt-0.5" style={{ background: first.color }} />
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2">
              <h4 className="text-xs font-medium text-warm-text dark:text-dark-text">{pkgLabel}</h4>
              <span className="text-[10px] font-mono text-warm-faint dark:text-dark-faint">v{first.version}</span>
              {(
                <div className="flex items-center gap-2 ml-auto text-[11px]">
                  {availableUpdates[first.id] && (
                    <button
                      onClick={() => handleUpdate(first.id)}
                      disabled={updatingConnector === first.id}
                      className="font-medium text-accent dark:text-accent-dark hover:underline disabled:opacity-50"
                    >
                      {updatingConnector === first.id ? 'Updating…' : 'Update'}
                    </button>
                  )}
                  <button
                    disabled={uninstalling}
                    onClick={async () => {
                      const totalCount = pkgConnectors.reduce((sum, c) => sum + (connectorCounts[c.id] ?? 0), 0)
                      const names = pkgConnectors.map(c => c.label).join(', ')
                      const msg = totalCount > 0
                        ? `Uninstall "${pkgLabel}"?\n\nThis will remove ${names} and permanently delete ${totalCount} synced item${totalCount === 1 ? '' : 's'}. You can reinstall from spool.pro/connectors.`
                        : `Uninstall "${pkgLabel}"?\n\nThis will remove ${names}. You can reinstall from spool.pro/connectors.`
                      if (!confirm(msg)) return
                      setUninstalling(true)
                      try {
                        await window.spool?.connectors.uninstall(first.id)
                      } finally {
                        setUninstalling(false)
                        setSelectedPkg(null)
                      }
                    }}
                    className="font-medium text-warm-faint dark:text-dark-muted hover:text-red-400 hover:underline disabled:opacity-50"
                  >
                    {uninstalling ? 'Uninstalling…' : 'Uninstall'}
                  </button>
                </div>
              )}
            </div>
            <p className="text-[11px] text-warm-faint dark:text-dark-muted">
              {pkgConnectors.length === 1 ? first.description : pkgConnectors.map(c => stripLabelPrefix(c.label, pkgLabel)).join(', ')}
            </p>
            {updateErrors[first.id] && updatingConnector !== first.id && (
              <p className="text-[11px] text-red-400 mt-1">{updateErrors[first.id]}</p>
            )}
          </div>
        </div>

        {/* Setup card (package-level prerequisites) — alwaysShow on the
            detail page so users can inspect prereq state any time, not only
            when something is wrong. Defaults to a collapsed summary row when
            everything is OK. */}
        {(() => {
          const setup = pkgConnectors.find(c => c.setup && c.setup.length > 0)?.setup
          if (!setup) return null
          const packageId = first.packageId ?? selectedPkg
          return (
            <PackageSetupCard
              packageId={packageId}
              packageLabel={pkgLabel}
              steps={setup}
              onChanged={loadConnectors}
              alwaysShow
            />
          )
        })()}

        {/* Per-connector cards */}
        {pkgConnectors.map(c => {
          const isSyncing = syncingConnector === c.id || c.syncing
          const progress = syncProgress[c.id]
          const hasError = c.enabled && !!c.state.lastErrorCode
          const dotClass = !c.enabled
            ? 'bg-warm-faint dark:bg-dark-faint'
            : isSyncing
              ? 'bg-accent dark:bg-accent-dark animate-pulse'
              : hasError
                ? 'bg-red-400'
                : 'bg-green-500'
          const statusText = !c.enabled
            ? 'Disabled'
            : isSyncing
              ? 'Syncing…'
              : c.state.lastErrorCode?.startsWith('AUTH_')
                ? 'Needs login'
                : hasError
                  ? 'Error'
                  : 'Connected'
          return (
            <div key={c.id} className="space-y-2">
              {pkgConnectors.length > 1 && (
                <div className="px-0.5">
                  <h5 className="text-[11px] font-medium text-warm-text dark:text-dark-text">{stripLabelPrefix(c.label, pkgLabel)}</h5>
                  <p className="text-[10px] text-warm-faint dark:text-dark-muted">{c.description}</p>
                </div>
              )}
              <div className="bg-warm-surface dark:bg-dark-surface border border-warm-border dark:border-dark-border rounded-[8px] overflow-hidden divide-y divide-warm-border dark:divide-dark-border">
                {/* Status summary */}
                <div className="px-3 py-2.5 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs text-warm-muted dark:text-dark-muted">Status</span>
                    <span className="flex items-center gap-1.5">
                      <span className={`w-1.5 h-1.5 rounded-full flex-none ${dotClass}`} />
                      <span className={`text-[11px] ${c.enabled && !hasError ? 'text-warm-text dark:text-dark-text' : 'text-warm-faint dark:text-dark-muted'}`}>
                        {statusText}
                      </span>
                    </span>
                  </div>
                  {c.enabled && (connectorCounts[c.id] ?? 0) > 0 && (
                    <div className="flex items-center justify-between">
                      <span className="text-xs text-warm-muted dark:text-dark-muted">Items</span>
                      <span className="text-[11px] font-mono text-warm-faint dark:text-dark-muted tabular-nums">
                        {connectorCounts[c.id]} · {formatSyncTime(c.state.lastForwardSyncAt)}
                      </span>
                    </div>
                  )}
                  {isSyncing && progress && (
                    <div className="flex items-center justify-between">
                      <span className="text-xs text-warm-muted dark:text-dark-muted">Progress</span>
                      <span className="text-[11px] text-warm-faint dark:text-dark-muted tabular-nums">
                        {progress.added} new · {progress.phase === 'forward' ? 'fetching' : 'backfilling'}…
                      </span>
                    </div>
                  )}
                  {c.enabled && !isSyncing && c.state.lastErrorCode && (
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs text-warm-muted dark:text-dark-muted flex-none">Error</span>
                      <span className="text-[11px] text-red-400 truncate text-right" title={c.state.lastErrorMessage ?? undefined}>
                        {c.state.lastErrorMessage ?? c.state.lastErrorCode}
                      </span>
                    </div>
                  )}
                  {c.enabled && !c.state.tailComplete && !isSyncing && !c.state.lastErrorCode && (
                    <div className="flex items-center justify-between">
                      <span className="text-xs text-warm-muted dark:text-dark-muted">History</span>
                      <span className="text-[11px] text-warm-faint dark:text-dark-muted">syncing in background</span>
                    </div>
                  )}
                </div>

                {/* Controls: toggle + inline sync */}
                <div className="flex items-center justify-between px-3 py-2">
                  <span className="text-xs text-warm-muted dark:text-dark-muted">Enabled</span>
                  <div className="flex items-center gap-4">
                    {c.enabled && (
                      <button
                        onClick={() => handleSync(c.id)}
                        disabled={isSyncing || uninstalling}
                        className="text-[11px] font-medium text-accent dark:text-accent-dark hover:underline disabled:opacity-50 disabled:no-underline"
                      >
                        {isSyncing ? 'Syncing…' : 'Sync now'}
                      </button>
                    )}
                    <button
                      disabled={uninstalling}
                      aria-pressed={c.enabled}
                      aria-label={c.enabled ? 'Disable connector' : 'Enable connector'}
                      onClick={() => handleToggleEnabled(c.id, !c.enabled)}
                      className={`relative w-8 h-[18px] rounded-full transition-colors disabled:opacity-50 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-accent focus-visible:ring-offset-1 focus-visible:ring-offset-warm-surface dark:focus-visible:ring-offset-dark-surface ${
                        c.enabled ? 'bg-accent dark:bg-accent-dark' : 'bg-warm-border2 dark:bg-dark-border'
                      }`}
                    >
                      <span className={`absolute top-[2px] w-[14px] h-[14px] rounded-full bg-white shadow-sm transition-transform ${
                        c.enabled ? 'left-[16px]' : 'left-[2px]'
                      }`} />
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )
        })}

        {syncError && (
          <div className="px-3 py-2 bg-red-500/10 border border-red-500/20 rounded-[6px]">
            <p className="text-xs text-red-500">{syncError}</p>
          </div>
        )}
      </div>
    )
  }

  // ── List view ──
  return (
    <div className="space-y-6">
      <Section title="Data Sources">
        {connectors.length === 0 && (
          <p className="text-xs text-warm-faint dark:text-dark-muted">No connectors installed yet</p>
        )}
        {(() => {
          // Group installed connectors by package
          const groupMap = new Map<string, { key: string; label: string; color: string; items: typeof connectors }>()
          for (const c of connectors) {
            const key = c.packageId ?? (c.packageName || c.id)
            const existing = groupMap.get(key)
            if (existing) { existing.items.push(c); continue }
            groupMap.set(key, { key, label: c.label, color: c.color, items: [c] })
          }
          const groups = [...groupMap.values()]
          for (const g of groups) {
            if (g.items.length > 1) g.label = commonLabel(g.items.map(c => c.label))
          }
          return groups.map(g => {
            const totalItems = g.items.reduce((sum, c) => sum + (connectorCounts[c.id] ?? 0), 0)
            const anyEnabled = g.items.some(c => c.state.enabled)
            const anySyncing = g.items.some(c => syncingConnector === c.id || c.syncing)
            const lastSync = g.items.map(c => c.state.lastForwardSyncAt).filter(Boolean).sort().pop() ?? null
            const anyError = g.items.some(c => c.state.lastErrorCode)
            return (
              <button
                key={g.key}
                onClick={() => setSelectedPkg(g.key)}
                className="w-full flex items-center gap-3 py-2.5 rounded-[6px] text-left relative before:absolute before:-inset-x-2 before:inset-y-0 before:rounded-[6px] before:transition-colors hover:before:bg-warm-surface/50 dark:hover:before:bg-dark-surface/50"
              >
                <span
                  className={`w-2 h-2 rounded-full flex-none ${anySyncing ? 'animate-pulse' : ''}`}
                  style={{ background: anyEnabled ? g.color : '#888' }}
                />
                <div className="flex-1 min-w-0 leading-4">
                  <span className={`text-xs ${anyEnabled ? 'text-warm-text dark:text-dark-text' : 'text-warm-muted dark:text-dark-muted'}`}>
                    {g.label}
                  </span>
                  {g.items.length > 1 ? (
                    <span className="text-[11px] text-warm-faint dark:text-dark-muted ml-2">
                      {!anyEnabled
                        ? g.items.map(c => stripLabelPrefix(c.label, g.label)).join(', ')
                        : anySyncing
                          ? 'Syncing…'
                          : totalItems > 0
                            ? `${totalItems} items · ${formatSyncTime(lastSync)}`
                            : anyError
                              ? 'Error'
                              : 'Not synced yet'}
                    </span>
                  ) : (
                    <span className="text-[11px] text-warm-faint dark:text-dark-muted ml-2">
                      {!anyEnabled
                        ? 'Not connected'
                        : anySyncing
                          ? 'Syncing…'
                          : totalItems > 0
                            ? `${totalItems} items · ${formatSyncTime(lastSync)}`
                            : anyError
                              ? 'Error'
                              : 'Not synced yet'}
                    </span>
                  )}
                </div>
                {anyEnabled && !anySyncing && anyError && (
                  <span className="text-[10px] text-amber-500 font-medium">needs login</span>
                )}
                <svg width="12" height="12" viewBox="0 0 12 12" fill="none" className="text-warm-faint dark:text-dark-muted">
                  <path d="M4.5 2.5L8 6l-3.5 3.5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </button>
            )
          })
        })()}
      </Section>

      <Section title="Available Connectors">
        {registryLoading && (
          <p className="text-[11px] text-warm-faint dark:text-dark-muted">Loading connector directory…</p>
        )}
        {registryError && !registryLoading && (
          <p className="text-[11px] text-warm-faint dark:text-dark-muted">Couldn't load connector directory</p>
        )}
        {!registryLoading && !registryError && discoverPackages.length === 0 && (
          <p className="text-[11px] text-warm-faint dark:text-dark-muted">All connectors installed</p>
        )}
        {!registryLoading && !registryError && discoverPackages.map(pkg => {
          const meta = pkg.subs.length > 1
              ? pkg.subs.map(s => stripLabelPrefix(s.label, pkg.label)).join(', ')
              : pkg.description
          const isInstalling = installingPackage === pkg.name
          const hasError = !!installErrors[pkg.name] && !isInstalling
          // Keep the button latched visible during install + error so feedback
          // doesn't vanish when the pointer leaves the row.
          const buttonAlwaysVisible = isInstalling || hasError
          return (
            <div key={pkg.name} className="group flex items-center gap-3 py-2.5">
              <span
                className="w-2 h-2 rounded-full flex-none opacity-50"
                style={{ background: pkg.color }}
              />
              <div className="flex-1 min-w-0 leading-4">
                <div className="flex items-baseline gap-2 min-w-0">
                  <span className="text-xs text-warm-muted dark:text-dark-muted flex-none">{pkg.label}</span>
                  {meta && (
                    <span className="text-[11px] text-warm-faint dark:text-dark-muted truncate min-w-0" title={meta}>{meta}</span>
                  )}
                </div>
                {hasError && (
                  <div className="text-[10px] text-red-400 mt-0.5">{installErrors[pkg.name]}</div>
                )}
              </div>
              <button
                onClick={() => handleInstall(pkg.name)}
                disabled={isInstalling}
                className={`text-[11px] font-medium text-accent dark:text-accent-dark hover:underline disabled:opacity-50 flex-none transition-opacity ${buttonAlwaysVisible ? 'opacity-100' : 'opacity-0 group-hover:opacity-100 group-focus-within:opacity-100'}`}
              >
                {isInstalling ? 'Installing…' : 'Install'}
              </button>
            </div>
          )
        })}
      </Section>

      {syncError && (
        <div className="px-3 py-2 bg-red-500/10 border border-red-500/20 rounded-[6px]">
          <p className="text-xs text-red-500">{syncError}</p>
        </div>
      )}
    </div>
  )
}

// ── Shared components ──────────────────────────────────────────────────────

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div>
      <h4 className="text-[11px] font-medium text-warm-faint dark:text-dark-muted tracking-[0.04em] uppercase mb-2">
        {title}
      </h4>
      {children}
    </div>
  )
}

function BuiltInSource({ name, color, count }: { name: string; color: string; count: number | null }) {
  return (
    <div className="flex items-center gap-3 py-1.5">
      <span className="w-2 h-2 rounded-full flex-none" style={{ background: color }} />
      <span className="flex-1 text-xs text-warm-text dark:text-dark-text">{name}</span>
      <span className="text-[11px] text-warm-faint dark:text-dark-muted tabular-nums font-mono">
        {count === null ? '…' : `${count} sessions`}
      </span>
      <span className="flex items-center gap-1.5 text-[10px] font-medium uppercase tracking-[0.06em] text-warm-faint dark:text-dark-muted">
        <span className="w-1.5 h-1.5 rounded-full bg-green-500 flex-none" />
        auto
      </span>
    </div>
  )
}

function RadioDot({ selected }: { selected: boolean }) {
  return (
    <span className={`w-4 h-4 rounded-full border-2 flex-none flex items-center justify-center ${
      selected ? 'border-accent dark:border-accent-dark' : 'border-warm-border2 dark:border-dark-border2'
    }`}>
      {selected && <span className="w-2 h-2 rounded-full bg-accent dark:bg-accent-dark" />}
    </span>
  )
}

function ConfigRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-center gap-3">
      <span className="text-[11px] text-warm-muted dark:text-dark-muted w-16 flex-none">{label}</span>
      {children}
    </div>
  )
}

function SmallSelect({ value, onChange, options }: { value: string; onChange: (v: string) => void; options: { value: string; label: string }[] }) {
  return (
    <div className="relative flex-none">
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="appearance-none h-7 rounded-[6px] border border-warm-border dark:border-dark-border bg-warm-surface dark:bg-dark-surface pl-2.5 pr-7 text-xs text-warm-text dark:text-dark-text outline-none transition-colors hover:border-warm-border2 dark:hover:border-dark-border2 focus:border-accent"
      >
        {options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
      <ChevronDown />
    </div>
  )
}

function ChevronDown() {
  return (
    <svg aria-hidden="true" viewBox="0 0 12 12" className="pointer-events-none absolute right-2 top-1/2 h-3 w-3 -translate-y-1/2 text-warm-muted dark:text-dark-muted" fill="none">
      <path d="M2.5 4.5L6 8l3.5-3.5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}
