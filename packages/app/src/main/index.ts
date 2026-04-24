import { app, BrowserWindow, ipcMain, nativeTheme, net, powerMonitor, shell } from 'electron'
import { join, resolve } from 'node:path'
import {
  setDBPath, getDB, getDBPath, getDBSize,
  ConnectorRegistry, SyncScheduler,
  loadConnectors,
  loadSyncState, saveSyncState,
  makeFetchCapability, makeChromeCookiesCapability, makeLogCapabilityFor, makeSqliteCapability, makeExecCapability,
  TrustStore, PrerequisiteChecker,
  searchCaptures, listRecentCaptures, getCaptureCount, getStatus,
} from '@spool-lab/core'
import type { SchedulerEvent, ConnectorStatus } from '@spool-lab/core'
import { setupTray } from './tray.js'
import { setupAutoUpdater } from './updater.js'
import { linkDevConnectors, pruneBrokenConnectorLinks } from './dev-connectors.js'
import { initUIPreferences, loadUIPreferences, saveThemeSource, type ThemeSource } from './uiPreferences.js'

const isDevMode = Boolean(process.env['ELECTRON_RENDERER_URL'])

// ── DB + paths ───────────────────────────────────────────────────────────
const userDataDir = app.getPath('userData')
setDBPath(join(userDataDir, 'spool-daemon.db'))
initUIPreferences(userDataDir)

const uiPreferences = loadUIPreferences()
nativeTheme.themeSource = uiPreferences.themeSource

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
    width: 1100,
    height: 720,
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#141410' : '#ffffff',
    titleBarStyle: 'hiddenInset',
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: false,
      contextIsolation: true,
    },
  })

  if (isDevMode && process.env['ELECTRON_RENDERER_URL']) {
    win.loadURL(process.env['ELECTRON_RENDERER_URL'])
    win.webContents.openDevTools({ mode: 'detach' })
  } else {
    win.loadFile(join(__dirname, '../renderer/index.html'))
  }

  win.on('focus', () => syncScheduler?.onWake())
  return win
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
  trustStore = new TrustStore(userDataDir)
  const execCapabilityImpl = makeExecCapability()
  const prerequisiteChecker = new PrerequisiteChecker(execCapabilityImpl)

  pruneBrokenConnectorLinks(userDataDir)
  if (!app.isPackaged) {
    // Workspace root is two levels above packages/app at dev time
    linkDevConnectors(userDataDir, resolve(process.cwd(), '../..'))
  }

  await loadConnectors({
    connectorsDir: join(userDataDir, 'connectors'),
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
    trustStore,
  })

  // Auto-enable any connector that has no sync state row yet.
  // M2 expedient — M3 will add UI for user-controlled enable/disable.
  for (const connector of connectorRegistry.list()) {
    const state = loadSyncState(db, connector.id)
    const row = db.prepare('SELECT 1 FROM connector_sync_state WHERE connector_id = ?').get(connector.id)
    if (!row) saveSyncState(db, { ...state, enabled: true })
  }

  syncScheduler = new SyncScheduler(db, connectorRegistry)
  syncScheduler.on((event: SchedulerEvent) => {
    console.log('[scheduler]', event.type, 'connectorId' in event ? event.connectorId : '')
    mainWindow?.webContents.send('scheduler:event', event)
  })
  syncScheduler.start()

  powerMonitor.on('resume', () => syncScheduler?.onWake())
}

// ── IPC ──────────────────────────────────────────────────────────────────
ipcMain.handle('captures:search', (_e, { query, limit = 50 }: { query: string; limit?: number }) => {
  return searchCaptures(getDB(), query, { limit })
})

ipcMain.handle('captures:list-recent', (_e, { limit = 100 }: { limit?: number } = {}) => {
  return listRecentCaptures(getDB(), limit)
})

ipcMain.handle('captures:count', (_e, { platform }: { platform?: string } = {}) => {
  return getCaptureCount(getDB(), platform)
})

ipcMain.handle('connectors:list', (): ConnectorStatus[] => {
  if (!connectorRegistry || !syncScheduler) return []
  return syncScheduler.getStatus().connectors
})

ipcMain.handle('connectors:sync-now', (_e, { id }: { id?: string } = {}) => {
  if (!syncScheduler) return
  if (id) syncScheduler.triggerNow(id)
  else {
    for (const c of connectorRegistry.list()) syncScheduler.triggerNow(c.id)
  }
})

ipcMain.handle('app:get-status', () => ({
  dbPath: getDBPath(),
  dbSize: getDBSize(),
  ...getStatus(getDB()),
}))

ipcMain.handle('app:get-theme', () => uiPreferences.themeSource)
ipcMain.handle('app:set-theme', (_e, { theme }: { theme: ThemeSource }) => {
  saveThemeSource(theme)
  nativeTheme.themeSource = theme
  uiPreferences.themeSource = theme
})

ipcMain.handle('app:open-external', (_e, { url }: { url: string }) => {
  shell.openExternal(url)
})

// ── Lifecycle ────────────────────────────────────────────────────────────
app.whenReady().then(async () => {
  try {
    await bootstrapConnectors()
  } catch (err) {
    console.error('[bootstrap] failed:', err)
  }

  mainWindow = createWindow()

  setupTray(
    () => { mainWindow?.show(); mainWindow?.focus() },
    () => {
      if (!syncScheduler || !connectorRegistry) return
      for (const c of connectorRegistry.list()) syncScheduler.triggerNow(c.id)
    },
  )

  setupAutoUpdater(() => mainWindow)

  app.on('activate', () => {
    if (!mainWindow || mainWindow.isDestroyed()) mainWindow = createWindow()
    else mainWindow.show()
  })
})

app.on('second-instance', () => {
  if (mainWindow) {
    if (mainWindow.isMinimized()) mainWindow.restore()
    mainWindow.focus()
  }
})

app.on('window-all-closed', () => {
  // Daemon stays alive in tray; explicit Quit from tray menu shuts down.
  // On non-darwin, exit so the headless process doesn't linger.
  if (process.platform !== 'darwin') app.quit()
})
