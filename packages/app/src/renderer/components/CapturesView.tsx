import { useEffect, useMemo, useState, type MouseEvent } from 'react'
import type { CaptureResult, ConnectorStatus, RegistryConnector } from '@spool-lab/daemon-core'
import SearchBar from './SearchBar.js'
import { getSessionSourceColor, getSessionSourceLabel } from '../../shared/sessionSources.js'
import CaptureDrawer from './CaptureDrawer.js'
import type { SourceRef } from './SourceCapturesView.js'

interface Props {
  query: string
  onChange: (q: string) => void
  onSubmit: () => void
  suggestions: CaptureResult[]
  isSearching: boolean
  hasSettledQuery: boolean
  onConnectClick: () => void
  onOpenSource: (source: SourceRef) => void
  isDev: boolean
}

export function CapturesView({ query, onChange, onSubmit, suggestions, isSearching, hasSettledQuery, onConnectClick, onOpenSource, isDev }: Props) {
  const [connectors, setConnectors] = useState<ConnectorStatus[]>([])
  const [connectorCounts, setConnectorCounts] = useState<Record<string, number>>({})
  const [registry, setRegistry] = useState<RegistryConnector[]>([])
  const [openUuid, setOpenUuid] = useState<string | null>(null)

  useEffect(() => {
    const refresh = async () => {
      try {
        const c = await window.spool.connectors.list()
        setConnectors(c)
        const counts: Record<string, number> = {}
        for (const con of c) counts[con.id] = await window.spool.connectors.getCaptureCount(con.id)
        setConnectorCounts(counts)
      } catch {}
    }
    refresh()
    return window.spool.connectors.onEvent(refresh)
  }, [])

  useEffect(() => {
    window.spool.connectors.fetchRegistry()
      .then(setRegistry)
      .catch(() => setRegistry([]))
  }, [])

  // Merged view of first-party sources (from registry) + any installed community
  // connectors. Installed ones show with count; uninstalled ones show a dashed
  // "+" affordance that opens an install confirm.
  type ChipItem =
    | { kind: 'installed'; platform: string; label: string; color: string; count: number }
    | { kind: 'suggestion'; packageName: string; label: string; color: string; description: string }

  const chips = useMemo(() => {
    const installedByPlatform = new Map<string, { platform: string; label: string; color: string; count: number }>()
    for (const c of connectors) {
      const platform = c.platform ?? c.id
      const prev = installedByPlatform.get(platform)
      installedByPlatform.set(platform, {
        platform,
        label: getSessionSourceLabel(platform),
        color: getSessionSourceColor(platform),
        count: (prev?.count ?? 0) + (connectorCounts[c.id] ?? 0),
      })
    }
    const installedIds = new Set(connectors.map(c => c.id))
    const installedPlatforms = new Set(connectors.map(c => c.platform ?? c.id))

    const out: ChipItem[] = []

    // 1. First-party connectors from the registry — installed ones render as
    // installed, the rest render as suggestions. Order reflects registry order
    // so the layout is stable across renders.
    const seenPackages = new Set<string>()
    for (const rc of registry) {
      if (!rc.firstParty) continue
      if (seenPackages.has(rc.name)) continue
      seenPackages.add(rc.name)
      if (installedIds.has(rc.id)) {
        const platform = rc.platform ?? rc.id
        const entry = installedByPlatform.get(platform)
        if (entry) {
          out.push({ kind: 'installed', label: entry.label, color: entry.color, count: entry.count })
          installedByPlatform.delete(platform)
        }
      } else {
        out.push({ kind: 'suggestion', packageName: rc.name, label: rc.label, color: rc.color, description: rc.description })
      }
    }

    // 2. Any community / non-registry connectors that are installed but weren't
    // surfaced via first-party iteration — append them so the user still sees them.
    for (const [platform, entry] of installedByPlatform.entries()) {
      if (installedPlatforms.has(platform)) {
        out.push({ kind: 'installed', label: entry.label, color: entry.color, count: entry.count })
      }
    }

    return out
  }, [connectors, connectorCounts, registry])

  const [installing, setInstalling] = useState<string | null>(null)
  const [installError, setInstallError] = useState<string | null>(null)

  const handleInstallSuggestion = async (pkg: { packageName: string; label: string; description: string }) => {
    const ok = window.confirm(
      `Install ${pkg.label}?\n\n${pkg.description}\n\nPackage: ${pkg.packageName}\n\nSpool Daemon will download it from npm and start syncing in the background. You can disable or uninstall it anytime from Settings.`
    )
    if (!ok) return
    setInstalling(pkg.packageName)
    setInstallError(null)
    try {
      const result = await window.spool.connectors.install(pkg.packageName)
      if (!result.ok) setInstallError(`${pkg.label}: ${result.error ?? 'Install failed'}`)
    } catch (err) {
      setInstallError(`${pkg.label}: ${err instanceof Error ? err.message : String(err)}`)
    } finally {
      setInstalling(null)
    }
  }

  const showPreview = query.trim().length > 0
  const previewState = suggestions.length > 0
    ? 'results'
    : ((isSearching || !hasSettledQuery) ? 'loading' : 'empty')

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
          onChange={onChange}
          onSubmit={onSubmit}
          isSearching={isSearching}
          variant="home"
          placeholder="Search your captures…"
        />
        {showPreview && (
          <div
            className={[
              'absolute top-full left-0 right-0 mt-1.5 rounded-2xl border border-warm-border dark:border-dark-border',
              'bg-warm-bg/95 dark:bg-dark-bg/95 backdrop-blur-sm shadow-lg overflow-hidden z-10',
              'transition-[opacity,transform,box-shadow] duration-180 opacity-100 translate-y-0',
            ].join(' ')}
          >
            <div className={`transition-opacity duration-180 ${isSearching ? 'opacity-95' : 'opacity-100'}`}>
              {previewState === 'results' && suggestions.slice(0, 3).map(r =>
                <CaptureSuggestionRow key={r.captureUuid} result={r} onOpen={setOpenUuid} />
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
            <button
              onClick={onSubmit}
              className="w-full text-left px-4 py-2.5 border-t border-warm-border dark:border-dark-border
                         text-xs text-accent dark:text-accent-dark font-medium
                         hover:bg-warm-surface dark:hover:bg-dark-surface transition-colors"
            >
              {isSearching ? 'Updating results…' : `See all results for “${query}”`}
            </button>
          </div>
        )}
      </div>

      <div className="flex flex-col items-center gap-2.5 max-w-[620px]">
        <div className="flex items-center gap-2 flex-wrap justify-center">
          {chips.map((chip, i) => (
            chip.kind === 'installed' ? (
              <InstalledChip
                key={`i-${chip.label}-${i}`}
                chip={chip}
                onOpen={() => onOpenSource({ kind: 'platform', id: chip.platform, label: chip.label, color: chip.color })}
              />
            ) : (
              <SuggestionChip
                key={`s-${chip.packageName}`}
                chip={chip}
                busy={installing === chip.packageName}
                disabled={installing !== null}
                onInstall={() => handleInstallSuggestion(chip)}
              />
            )
          ))}
          <button
            onClick={onConnectClick}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-full
                       border border-dashed border-warm-border2 dark:border-dark-border
                       text-xs text-warm-faint dark:text-dark-muted select-none
                       hover:text-accent dark:hover:text-accent-dark hover:border-accent/40 dark:hover:border-accent-dark/40 transition-colors cursor-pointer"
          >
            Browse all →
          </button>
        </div>
      </div>
      {installError && (
        <p className="mt-3 text-[11.5px] font-mono text-red-500 dark:text-red-400 max-w-[520px] text-center">
          {installError}
        </p>
      )}

      <CaptureDrawer uuid={openUuid} onClose={() => setOpenUuid(null)} />
    </div>
  )
}

function InstalledChip({ chip, onOpen }: { chip: { platform: string; label: string; color: string; count: number }; onOpen: () => void }) {
  return (
    <button
      onClick={onOpen}
      type="button"
      aria-label={`Open ${chip.label} captures`}
      className="flex items-center gap-1.5 px-3 py-1.5 rounded-full
                 bg-warm-surface dark:bg-dark-surface
                 border border-warm-border dark:border-dark-border
                 text-xs text-warm-muted dark:text-dark-muted select-none
                 hover:text-warm-text dark:hover:text-dark-text hover:border-accent/40 dark:hover:border-accent-dark/40 transition-colors"
    >
      <span className="w-1.5 h-1.5 rounded-full flex-none" style={{ background: chip.color }} />
      <span className="font-medium">{chip.label}</span>
      <span className="text-warm-faint dark:text-dark-muted tabular-nums">{chip.count}</span>
    </button>
  )
}

function SuggestionChip({
  chip,
  busy,
  disabled,
  onInstall,
}: {
  chip: { packageName: string; label: string; color: string; description: string }
  busy: boolean
  disabled: boolean
  onInstall: () => void
}) {
  return (
    <button
      onClick={onInstall}
      disabled={disabled}
      title={chip.description}
      className="flex items-center gap-1.5 px-3 py-1.5 rounded-full
                 border border-dashed border-warm-border2 dark:border-dark-border
                 bg-transparent
                 text-xs text-warm-faint dark:text-dark-muted select-none
                 hover:text-accent dark:hover:text-accent-dark hover:border-accent/40 dark:hover:border-accent-dark/40 hover:bg-warm-surface/50 dark:hover:bg-dark-surface/50
                 transition-colors cursor-pointer
                 disabled:opacity-50 disabled:cursor-not-allowed"
    >
      <span className="w-1.5 h-1.5 rounded-full flex-none opacity-60" style={{ background: chip.color }} />
      <span className="font-medium">{chip.label}</span>
      <span className="text-warm-faint dark:text-dark-muted">{busy ? '…' : '+'}</span>
    </button>
  )
}

function SuggestionDot({ color }: { color: string }) {
  return (
    <span className="flex items-center h-5 flex-none">
      <span className="w-1.5 h-1.5 rounded-full" style={{ background: color }} />
    </span>
  )
}

function CaptureSuggestionRow({ result, onOpen }: { result: CaptureResult; onOpen: (uuid: string) => void }) {
  const snippet = (result.snippet ?? '').replace(/<mark>/g, '<strong>').replace(/<\/mark>/g, '</strong>')
  const origin = result.author
    ? `${result.platform} · You saved this · ${result.author}`
    : `${result.platform} · You saved this`
  const handleClick = (e: MouseEvent<HTMLButtonElement>) => {
    if (e.metaKey || e.ctrlKey) {
      window.spool.connectors.openExternal(result.url)
      return
    }
    onOpen(result.captureUuid)
  }
  return (
    <button
      onClick={handleClick}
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
