import { app, BrowserWindow, clipboard, dialog, ipcMain, nativeTheme, net, powerMonitor, shell } from 'electron'
import { existsSync, mkdirSync, readdirSync, readFileSync } from 'node:fs'
import { spawn, type ChildProcess } from 'node:child_process'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import {
  setDBPath, getDB,
  ConnectorRegistry, SyncScheduler,
  loadConnectors,
  loadSyncState, saveSyncState,
  downloadAndInstall, uninstallConnector, deleteConnectorItems, fetchRegistry, checkForUpdates, resolveNpmPackage,
  makeFetchCapability, makeChromeCookiesCapability, makeLogCapabilityFor, makeSqliteCapability, makeExecCapability,
  TrustStore, PrerequisiteChecker,
  searchCaptures, listCaptures, listRecentCaptures, getCaptureCount, getCaptureByUuid, getStatus,
} from '@spool-lab/daemon-core'
import type { SchedulerEvent, ConnectorStatus, RegistryConnector, SetupStep, UpdateInfo } from '@spool-lab/daemon-core'
import { setupTray } from './tray.js'
import { setupAutoUpdater, downloadUpdate as downloadUpdateImpl, quitAndInstall as quitAndInstallImpl } from './updater.js'
import { pruneBrokenConnectorLinks, installFromWorkspace } from './dev-connectors.js'
import { initUIPreferences, loadUIPreferences, saveThemeSource, saveThemeEditor, saveSearchSort, type ThemeSource, type SearchSortOrder } from './uiPreferences.js'
import type { ThemeEditorStateV1 } from '../renderer/theme/editorTypes.js'

const isDevMode = Boolean(process.env['ELECTRON_RENDERER_URL'])
app.setName(isDevMode ? 'Spool Daemon DEV' : 'Spool Daemon')

// ── DB + paths ───────────────────────────────────────────────────────────
// Daemon user data dir follows Spool's dotfile style (~/.spool → ~/.spool-daemon),
// not Electron's default Application Support location. Cookies / Cache / GPU
// state still live under app.getPath('userData') (Electron-managed).
const daemonDir = process.env['SPOOL_DAEMON_DATA_DIR'] ?? join(homedir(), '.spool-daemon')
mkdirSync(daemonDir, { recursive: true })
setDBPath(join(daemonDir, 'spool-daemon.db'))
initUIPreferences(daemonDir)

const uiPreferences = loadUIPreferences()
nativeTheme.themeSource = uiPreferences.themeSource

// Custom URL scheme so spool-daemon://connector/install/<pkg> deep links
// from a browser launch / wake the Daemon and trigger an install confirm.
if (process.defaultApp) {
  if (process.argv.length >= 2) {
    app.setAsDefaultProtocolClient('spool-daemon', process.execPath, [process.argv[1]!])
  }
} else {
  app.setAsDefaultProtocolClient('spool-daemon')
}

// Single instance lock — Daemon should only run once
const gotLock = app.requestSingleInstanceLock()
if (!gotLock) {
  app.quit()
  process.exit(0)
}

// ── State ────────────────────────────────────────────────────────────────
let mainWindow: BrowserWindow | null = null
let connectorRegistry: ConnectorRegistry
let syncScheduler: SyncScheduler | null = null
let trustStore: TrustStore | null = null

// ── Window ───────────────────────────────────────────────────────────────
function createWindow(): BrowserWindow {
  const win = new BrowserWindow({
    title: isDevMode ? 'Spool Daemon DEV' : 'Spool Daemon',
    width: 860,
    height: 620,
    minWidth: 640,
    minHeight: 480,
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#141410' : '#FAFAF8',
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  })

  if (isDevMode && process.env['ELECTRON_RENDERER_URL']) {
    win.loadURL(process.env['ELECTRON_RENDERER_URL'])
    win.webContents.openDevTools({ mode: 'detach' })
  } else {
    win.loadFile(join(__dirname, '../renderer/index.html'))
  }

  win.on('focus', () => syncScheduler?.onWake())
  // Null the ref so tray / activate re-create instead of dereferencing a
  // destroyed BrowserWindow.
  win.on('closed', () => { mainWindow = null })
  return win
}

function showOrCreateWindow() {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.show()
    mainWindow.focus()
  } else {
    mainWindow = createWindow()
  }
  app.dock?.show()
}

// ── Connector framework bootstrap ────────────────────────────────────────
function makePrerequisitesFor(registry: ConnectorRegistry, checker: PrerequisiteChecker) {
  return (packageId: string) => ({
    check: () => {
      const pkg = registry.getPackage(packageId)
      if (!pkg) throw new Error(`Package "${packageId}" not found in registry`)
      return checker.check(pkg)
    },
  })
}

// Use Electron's net.request for proxy support; net.fetch drops Cookie.
const proxyFetch = (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
  const url = input instanceof URL ? input.toString() : typeof input === 'string' ? input : input.url
  const hdrs = (init?.headers ?? {}) as Record<string, string>
  return new Promise((resolveP, rejectP) => {
    const req = net.request({ url, method: init?.method ?? 'GET' })
    for (const [key, value] of Object.entries(hdrs)) req.setHeader(key, value)
    req.on('response', (resp) => {
      const chunks: Buffer[] = []
      resp.on('data', (chunk: Buffer) => chunks.push(chunk))
      resp.on('end', () => {
        const body = Buffer.concat(chunks)
        resolveP(new Response(body, {
          status: resp.statusCode,
          statusText: resp.statusMessage,
          headers: resp.headers as Record<string, string>,
        }))
      })
    })
    req.on('error', (err) => rejectP(err))
    req.end()
  })
}

async function bootstrapConnectors(): Promise<void> {
  const db = getDB()

  connectorRegistry = new ConnectorRegistry()
  trustStore = new TrustStore(daemonDir)
  execCapabilityImpl = makeExecCapability()
  prerequisiteChecker = new PrerequisiteChecker(execCapabilityImpl)

  pruneBrokenConnectorLinks(daemonDir)
  // No auto-symlink in dev — dev matches prod (clean default; user installs
  // from chip / registry / Settings). `installFromWorkspace` still routes
  // dev install clicks to local workspace tarballs in connector:install,
  // so installing a built-in in dev doesn't round-trip npm.

  await reloadConnectors()

  reconcileOrphanConnectors(db)

  syncScheduler = new SyncScheduler(db, connectorRegistry)
  syncScheduler.on((event: SchedulerEvent) => {
    console.log('[scheduler]', event.type, 'connectorId' in event ? event.connectorId : '')
    // Match Spool's channel name so UI components subscribe correctly.
    mainWindow?.webContents.send('connector:event', event)
  })
  syncScheduler.start()

  powerMonitor.on('resume', () => syncScheduler?.onWake())
}

// Drop sync_state + captures for connectors that exist in the DB but no
// longer correspond to any loaded package. Guards against orphans left by
// failed/partial uninstalls or external `rm` of connector packages.
function reconcileOrphanConnectors(db: ReturnType<typeof getDB>): void {
  const known = new Set(connectorRegistry.list().map(c => c.id))
  const rows = db.prepare('SELECT connector_id FROM connector_sync_state').all() as { connector_id: string }[]
  for (const { connector_id } of rows) {
    if (known.has(connector_id)) continue
    console.log(`[reconcile] removing orphan connector "${connector_id}"`)
    try { db.prepare('DELETE FROM connector_sync_state WHERE connector_id = ?').run(connector_id) } catch {}
    try { deleteConnectorItems(db, connector_id) } catch {}
  }
}

// ── Connector install/uninstall helpers ──────────────────────────────────

let connectorOpQueue: Promise<unknown> = Promise.resolve()
function withConnectorLock<T>(fn: () => Promise<T>): Promise<T> {
  const next = connectorOpQueue.then(fn, fn)
  connectorOpQueue = next.then(() => {}, () => {})
  return next as Promise<T>
}

interface InstalledPkg { packageName: string; version: string; connectorId: string; platform: string }

function getInstalledConnectorPackages(): InstalledPkg[] {
  const connectorsDir = join(daemonDir, 'connectors')
  const nodeModules = join(connectorsDir, 'node_modules')
  if (!existsSync(nodeModules)) return []
  const out: InstalledPkg[] = []
  for (const entry of readdirSync(nodeModules)) {
    if (entry.startsWith('.')) continue
    const dirs = entry.startsWith('@')
      ? readdirSync(join(nodeModules, entry)).map(s => join(entry, s))
      : [entry]
    for (const dir of dirs) {
      const pkgPath = join(nodeModules, dir, 'package.json')
      if (!existsSync(pkgPath)) continue
      try {
        const pkg = JSON.parse(readFileSync(pkgPath, 'utf8'))
        if (pkg.spool?.type !== 'connector') continue
        const list = Array.isArray(pkg.spool.connectors) ? pkg.spool.connectors : (pkg.spool.id ? [{ id: pkg.spool.id, platform: pkg.spool.platform }] : [])
        for (const c of list) {
          if (c.id) out.push({
            packageName: pkg.name,
            version: pkg.version ?? '0.0.0',
            connectorId: c.id,
            platform: c.platform ?? '',
          })
        }
      } catch {}
    }
  }
  return out
}

let execCapabilityImpl: ReturnType<typeof makeExecCapability>
let prerequisiteChecker: PrerequisiteChecker

const runningInstalls = new Map<string, ChildProcess>()
function killChildWithEscalation(child: ChildProcess): void {
  child.kill('SIGTERM')
  setTimeout(() => { if (!child.killed) child.kill('SIGKILL') }, 5000)
}

type ResolvedCli =
  | { ok: true; pkg: ReturnType<ConnectorRegistry['getPackage']> & {}; command: string }
  | { ok: false; reason: 'package-not-found' | 'not-cli-prereq' | 'no-command-for-platform' | 'requires-manual' }

function resolveCliPrereq(packageId: string, prereqId: string): ResolvedCli {
  const pkg = connectorRegistry?.getPackage(packageId)
  if (!pkg) return { ok: false, reason: 'package-not-found' }
  const p = (pkg.prerequisites ?? []).find((x: any) => x.id === prereqId)
  if (!p || p.install.kind !== 'cli') return { ok: false, reason: 'not-cli-prereq' }
  const command = p.install.command[process.platform as 'darwin' | 'linux' | 'win32']
  if (!command) return { ok: false, reason: 'no-command-for-platform' }
  if (p.install.requiresManual || /\bsudo\b/.test(command)) return { ok: false, reason: 'requires-manual' }
  return { ok: true, pkg, command }
}

function stepsDiffer(a: SetupStep[] | undefined, b: SetupStep[]): boolean {
  if (!a || a.length !== b.length) return true
  return a.some((s, i) => s.status !== b[i]?.status)
}

async function runConnectorUpdateCheck(): Promise<{ updates: Map<string, UpdateInfo>; installed: InstalledPkg[] }> {
  const installed = getInstalledConnectorPackages()
  if (installed.length === 0) return { updates: new Map(), installed }
  const updates = await checkForUpdates(installed.map(p => ({ packageName: p.packageName, currentVersion: p.version })), proxyFetch as any)
  return { updates, installed }
}

async function reloadConnectors(): Promise<void> {
  await loadConnectors({
    connectorsDir: join(daemonDir, 'connectors'),
    capabilityImpls: {
      fetch: makeFetchCapability(proxyFetch),
      cookies: makeChromeCookiesCapability(),
      sqlite: makeSqliteCapability(),
      exec: execCapabilityImpl,
      logFor: (id: string) => makeLogCapabilityFor(id),
      prerequisitesFor: makePrerequisitesFor(connectorRegistry, prerequisiteChecker),
    },
    registry: connectorRegistry,
    log: {
      info: (msg, fields) => console.log(`[loader] ${msg}`, fields ?? ''),
      warn: (msg, fields) => console.warn(`[loader] ${msg}`, fields ?? ''),
      error: (msg, fields) => console.error(`[loader] ${msg}`, fields ?? ''),
    },
    trustStore: trustStore!,
  })
  // Daemon ships clean: connectors load disabled by default. User opts in
  // explicitly via Sources panel.
}

// ── IPC: captures + app ──────────────────────────────────────────────────

ipcMain.handle('captures:search', (_e, { query, limit = 50, platform, connectorId }: { query: string; limit?: number; platform?: string; connectorId?: string }) => {
  return searchCaptures(getDB(), query, {
    limit,
    ...(platform ? { platform } : {}),
    ...(connectorId ? { connectorId } : {}),
  })
})

ipcMain.handle('captures:list-recent', (_e, { limit = 100 }: { limit?: number } = {}) => {
  return listRecentCaptures(getDB(), limit)
})

ipcMain.handle('captures:list', (_e, opts: Parameters<typeof listCaptures>[1] = {}) => {
  return listCaptures(getDB(), opts)
})

ipcMain.handle('captures:get', (_e, { uuid }: { uuid: string }) => {
  return getCaptureByUuid(getDB(), uuid)
})

ipcMain.handle('app:get-status', () => getStatus(getDB()))

ipcMain.handle('app:get-runtime-info', () => ({
  isDev: !app.isPackaged,
  appPath: app.getAppPath(),
  appName: app.getName(),
}))

ipcMain.handle('app:get-theme', () => uiPreferences.themeSource)
ipcMain.handle('app:set-theme', (_e, { theme }: { theme: ThemeSource }) => {
  saveThemeSource(theme)
  nativeTheme.themeSource = theme
  uiPreferences.themeSource = theme
  return { ok: true }
})

ipcMain.handle('app:get-search-sort', () => uiPreferences.searchSort)
ipcMain.handle('app:set-search-sort', (_e, { order }: { order: SearchSortOrder }) => {
  saveSearchSort(order)
  uiPreferences.searchSort = order
  return { ok: true }
})

ipcMain.handle('app:get-theme-editor-state', () => uiPreferences.themeEditor)
ipcMain.handle('app:set-theme-editor-state', (_e, { state }: { state: ThemeEditorStateV1 }) => {
  uiPreferences.themeEditor = state
  saveThemeEditor(state)
  return { ok: true }
})

ipcMain.handle('app:open-external', (_e, { url }: { url: string }) => {
  shell.openExternal(url)
})

ipcMain.handle('app:copy-text', (_e, { text }: { text: string }) => {
  require('electron').clipboard.writeText(text)
  return { ok: true }
})

// ── IPC: connectors (Spool-shaped) ───────────────────────────────────────

ipcMain.handle('connector:list', (): ConnectorStatus[] => {
  if (!connectorRegistry || !syncScheduler) return []
  return syncScheduler.getStatus().connectors
})

ipcMain.handle('connector:get-status', () => {
  if (!syncScheduler) return { connectors: [], queueLength: 0, runningCount: 0 }
  return syncScheduler.getStatus()
})

ipcMain.handle('connector:sync-now', (_e, { id }: { id?: string } = {}) => {
  if (!syncScheduler) return { ok: false }
  if (id) syncScheduler.triggerNow(id)
  else for (const c of connectorRegistry.list()) syncScheduler.triggerNow(c.id)
  return { ok: true }
})

ipcMain.handle('connector:set-enabled', (_e, { id, enabled }: { id: string; enabled: boolean }) => {
  const db = getDB()
  saveSyncState(db, { ...loadSyncState(db, id), enabled })
  if (enabled && syncScheduler) syncScheduler.triggerNow(id)
  return { ok: true }
})

ipcMain.handle('connector:get-capture-count', (_e, { connectorId }: { connectorId: string }) => {
  const db = getDB()
  const row = db.prepare('SELECT COUNT(*) AS c FROM capture_connectors WHERE connector_id = ?').get(connectorId) as { c: number }
  return row.c
})

ipcMain.handle('connector:check-auth', async (_e, { id }: { id: string }) => {
  if (!connectorRegistry) return { kind: 'unknown' }
  const c = connectorRegistry.get(id)
  if (!c) return { kind: 'unknown' }
  try {
    return await c.checkAuth()
  } catch (err) {
    return { kind: 'error', message: err instanceof Error ? err.message : String(err) }
  }
})

ipcMain.handle('connector:check-updates', async () => {
  try {
    const { updates, installed } = await runConnectorUpdateCheck()
    const byConnectorId: Record<string, { current: string; latest: string }> = {}
    for (const pkg of installed) {
      const update = updates.get(pkg.packageName)
      if (update) byConnectorId[pkg.connectorId] = update
    }
    return byConnectorId
  } catch (err) {
    console.error('[update-check] failed:', err)
    return {}
  }
})

ipcMain.handle('connector:update', async (_e, { id }: { id: string }) => {
  return withConnectorLock(async () => {
    const installed = getInstalledConnectorPackages()
    const pkg = installed.find(p => p.connectorId === id)
    if (!pkg) return { ok: false, error: `No installed package found for connector "${id}"` }
    try {
      const connectorsDir = join(daemonDir, 'connectors')
      const result = await downloadAndInstall(pkg.packageName, connectorsDir, proxyFetch as any)
      await reloadConnectors()
      mainWindow?.webContents.send('connector:event', { type: 'updated', name: result.name, version: result.version })
      return { ok: true }
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) }
    }
  })
})

ipcMain.handle('connector:recheck-prerequisites', async (_e, { packageId }: { packageId: string }) => {
  if (!connectorRegistry || !prerequisiteChecker) return { ok: false }
  const pkg = connectorRegistry.getPackage(packageId)
  if (!pkg) return { ok: false }
  prerequisiteChecker.invalidate(packageId)
  await prerequisiteChecker.check(pkg)
  mainWindow?.webContents.send('connector:status-changed', { packageId })
  return { ok: true }
})

type CliInstallResult =
  | { ok: true; installId: string; exitCode: number }
  | { ok: false; reason: 'package-not-found' | 'not-cli-prereq' | 'no-command-for-platform' | 'requires-manual' }
  | { ok: false; reason: 'install-failed'; exitCode: number; errorMessage: string }

ipcMain.handle('connector:install-cli', async (_e, { packageId, prereqId, installId: providedInstallId }: { packageId: string; prereqId: string; installId?: string }) => {
  const resolved = resolveCliPrereq(packageId, prereqId)
  if (!resolved.ok) return { ok: false, reason: resolved.reason } satisfies CliInstallResult

  const { pkg, command } = resolved
  const installId = providedInstallId ?? `${packageId}::${prereqId}::${Date.now()}`
  const isWin = process.platform === 'win32'
  const shellBin = isWin ? (process.env['ComSpec'] || 'cmd.exe') : (process.env['SHELL'] || '/bin/bash')
  const args = isWin ? ['/c', command] : ['-lc', command]

  return new Promise<CliInstallResult>((resolveP) => {
    const child = spawn(shellBin, args, { env: process.env })
    runningInstalls.set(installId, child)
    const timer = setTimeout(() => killChildWithEscalation(child), 120_000)
    let stderrTail = ''
    child.stdout?.on('data', () => {})
    child.stderr?.on('data', (d: Buffer) => { stderrTail = (stderrTail + d.toString()).slice(-4096) })
    child.on('exit', async (code) => {
      clearTimeout(timer)
      runningInstalls.delete(installId)
      const ok = code === 0
      if (ok) {
        const before = prerequisiteChecker.getCached(packageId)
        prerequisiteChecker.invalidate(packageId)
        const after = await prerequisiteChecker.check(pkg).catch(() => undefined)
        if (after && stepsDiffer(before, after)) {
          mainWindow?.webContents.send('connector:status-changed', { packageId })
        }
        resolveP({ ok: true, installId, exitCode: code ?? 0 })
      } else {
        const errorMessage = stderrTail.trim().split('\n').slice(-3).join('\n')
        resolveP({ ok: false, reason: 'install-failed', exitCode: code ?? -1, errorMessage })
      }
    })
  })
})

ipcMain.handle('connector:install-cli-cancel', async (_e, { installId }: { installId: string }) => {
  const child = runningInstalls.get(installId)
  if (child) { killChildWithEscalation(child); return { ok: true } }
  return { ok: false, error: 'NOT_FOUND' }
})

ipcMain.handle('connector:copy-install-command', async (_e, { packageId, prereqId }: { packageId: string; prereqId: string }) => {
  const resolved = resolveCliPrereq(packageId, prereqId)
  if (!resolved.ok) return { ok: false, reason: resolved.reason }
  clipboard.writeText(resolved.command)
  return { ok: true, command: resolved.command }
})

ipcMain.handle('connector:fetch-registry', async (): Promise<RegistryConnector[]> => {
  try {
    return await fetchRegistry({ fetchFn: proxyFetch as any, cacheDir: daemonDir })
  } catch (err) {
    console.error('[registry] fetch failed:', err)
    return []
  }
})

function installConnectorPackage(packageName: string): Promise<{ ok: true; name: string; version: string } | { ok: false; error: string }> {
  return withConnectorLock(async () => {
    try {
      const connectorsDir = join(daemonDir, 'connectors')
      const workspaceResult = !app.isPackaged
        ? installFromWorkspace(packageName, daemonDir, resolve(process.cwd(), '..', '..'))
        : null
      const result = workspaceResult ?? await downloadAndInstall(packageName, connectorsDir, proxyFetch as any)
      if (!packageName.startsWith('@spool-lab/') && trustStore) trustStore.add(packageName)

      let newConnectorIds: string[] = []
      try {
        const pkgJsonPath = join(connectorsDir, 'node_modules', ...result.name.split('/'), 'package.json')
        const pkgJson = JSON.parse(readFileSync(pkgJsonPath, 'utf8'))
        newConnectorIds = Array.isArray(pkgJson.spool?.connectors)
          ? pkgJson.spool.connectors.map((c: any) => c.id).filter(Boolean)
          : pkgJson.spool?.id ? [pkgJson.spool.id] : []
        for (const cid of newConnectorIds) {
          getDB().prepare('DELETE FROM connector_sync_state WHERE connector_id = ?').run(cid)
        }
      } catch {}

      await reloadConnectors()

      const db = getDB()
      for (const cid of newConnectorIds) {
        saveSyncState(db, { ...loadSyncState(db, cid), enabled: true })
        syncScheduler?.triggerNow(cid)
      }

      mainWindow?.webContents.send('connector:event', { type: 'installed', name: result.name, version: result.version })
      return { ok: true, name: result.name, version: result.version }
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) }
    }
  })
}

ipcMain.handle('connector:install', (_e, { packageName }: { packageName: string }) => installConnectorPackage(packageName))

// ── Deep link install (spool-daemon://connector/install/<package>) ───────

const VALID_NPM_NAME = /^(@[a-z0-9-~][a-z0-9-._~]*\/)?[a-z0-9-~][a-z0-9-._~]*$/

function parseDeepLink(url: string): { action: 'install'; packageName: string } | null {
  const m = url.match(/^spool-daemon:\/\/connector\/install\/(.+)$/)
  if (!m) return null
  const packageName = decodeURIComponent(m[1]!)
  if (!VALID_NPM_NAME.test(packageName)) return null
  return { action: 'install', packageName }
}

async function handleDeepLink(url: string): Promise<void> {
  const parsed = parseDeepLink(url)
  if (!parsed) return

  const isFirstParty = parsed.packageName.startsWith('@spool-lab/')

  let info: Awaited<ReturnType<typeof resolveNpmPackage>>
  try {
    info = await resolveNpmPackage(parsed.packageName, proxyFetch as any)
  } catch {
    if (mainWindow) await dialog.showMessageBox(mainWindow, {
      type: 'error',
      message: 'Connector not found',
      detail: `Could not find "${parsed.packageName}" on npm.`,
    })
    return
  }

  if (!info.isConnector) {
    if (mainWindow) await dialog.showMessageBox(mainWindow, {
      type: 'error',
      message: 'Not a connector',
      detail: `"${parsed.packageName}" is not a Spool Daemon connector.`,
    })
    return
  }

  const displayName = info.label ?? parsed.packageName
  const nameSegments = parsed.packageName.startsWith('@') ? parsed.packageName.split('/') : [parsed.packageName]
  const installedPkgPath = join(daemonDir, 'connectors', 'node_modules', ...nameSegments, 'package.json')
  let installedVersion: string | null = null
  if (existsSync(installedPkgPath)) {
    try {
      const pkg = JSON.parse(readFileSync(installedPkgPath, 'utf8'))
      installedVersion = typeof pkg.version === 'string' ? pkg.version : null
    } catch {}
  }

  let message: string
  let detail: string
  let actionLabel: string
  if (installedVersion && installedVersion === info.version) {
    message = `${displayName} is already up to date`
    detail = `Version ${installedVersion} is installed. Reinstall anyway?`
    actionLabel = 'Reinstall'
  } else if (installedVersion) {
    message = `Update ${displayName}?`
    detail = `${installedVersion} → ${info.version}`
    actionLabel = 'Update'
  } else {
    message = `Install ${displayName}?`
    detail = isFirstParty
      ? `Official Spool Daemon connector · v${info.version}\nWill download from npm and start syncing in the background.`
      : `Community connector · v${info.version}\nThis will run third-party code on your machine.`
    actionLabel = 'Install'
  }

  if (!mainWindow) return
  const { response } = await dialog.showMessageBox(mainWindow, {
    type: !isFirstParty && !installedVersion ? 'warning' : 'question',
    buttons: [actionLabel, 'Cancel'],
    defaultId: 1,
    cancelId: 1,
    title: `${actionLabel} Connector`,
    message,
    detail,
  })
  if (response !== 0) return

  mainWindow.setProgressBar(0.5)
  const result = await installConnectorPackage(parsed.packageName)
  mainWindow.setProgressBar(-1)

  if (!result.ok) {
    await dialog.showMessageBox(mainWindow, {
      type: 'error',
      message: `Failed to install ${displayName}`,
      detail: result.error,
    })
  }
}

app.on('open-url', (event, url) => {
  event.preventDefault()
  handleDeepLink(url)
})

ipcMain.handle('connector:uninstall', async (_e, { id }: { id: string }) => {
  return withConnectorLock(async () => {
    try {
      const all = getInstalledConnectorPackages()
      const pkg = all.find(p => p.connectorId === id)
      // If the npm package is gone (manual rm, prior partial uninstall, etc.)
      // we still need to clean the DB so the connector doesn't linger as an
      // orphan with captures + sync_state. Fall back to a single-id cleanup.
      const siblings = pkg ? all.filter(p => p.packageName === pkg.packageName) : [{ connectorId: id, packageName: '', version: '', platform: '' }]
      for (const s of siblings) {
        connectorRegistry.remove(s.connectorId)
        syncScheduler?.cancelIfRunning(s.connectorId)
      }
      if (pkg) uninstallConnector(pkg.packageName, join(daemonDir, 'connectors'))
      const db = getDB()
      for (const s of siblings) {
        try { db.prepare('DELETE FROM connector_sync_state WHERE connector_id = ?').run(s.connectorId) } catch {}
        try { deleteConnectorItems(db, s.connectorId) } catch {}
      }
      const removedIds = siblings.map(s => s.connectorId)
      mainWindow?.webContents.send('connector:event', {
        type: 'uninstalled', connectorId: id, packageName: pkg?.packageName ?? '', removedIds,
      })
      return { ok: true }
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) }
    }
  })
})

// ── Auto-update IPC ──────────────────────────────────────────────────────
ipcMain.handle('spool:download-update', () => downloadUpdateImpl())
ipcMain.handle('spool:install-update', () => quitAndInstallImpl())

// ── Lifecycle ────────────────────────────────────────────────────────────
app.whenReady().then(async () => {
  try {
    await bootstrapConnectors()
  } catch (err) {
    console.error('[bootstrap] failed:', err)
  }

  mainWindow = createWindow()

  setupTray(
    showOrCreateWindow,
    () => {
      if (!syncScheduler || !connectorRegistry) return
      for (const c of connectorRegistry.list()) syncScheduler.triggerNow(c.id)
    },
  )

  setupAutoUpdater(() => mainWindow)

  app.on('activate', showOrCreateWindow)

  // Background connector-update check (non-blocking). Surfaces pending updates
  // in Settings → Connectors without the user having to click "Check updates".
  runConnectorUpdateCheck().catch((err) => {
    console.error('[connector-updates] startup check failed:', err)
  })
})

app.on('second-instance', (_event, argv) => {
  if (mainWindow) {
    if (mainWindow.isMinimized()) mainWindow.restore()
    mainWindow.focus()
  }
  const url = argv.find(a => a.startsWith('spool-daemon://'))
  if (url) handleDeepLink(url)
})

app.on('window-all-closed', () => {
  if (isDevMode) {
    app.quit()
    return
  }
  // Daemon stays alive in tray on macOS; hide dock so it feels like a background
  // service. Tray menu's "Quit" or app menu Quit fully exits.
  app.dock?.hide()
})

// Graceful shutdown: cancel in-flight syncs cooperatively so the engine can
// record stopReason='cancelled' and partial progress before the runtime tears
// down. Without this the tick fiber and runJob fibers are abandoned at process
// death and state updates for the current cycle are lost.
app.on('before-quit', () => {
  syncScheduler?.stop()
})
