import { contextBridge, ipcRenderer } from 'electron'
import type { Capture, CaptureResult, ConnectorStatus, RegistryConnector, SchedulerEvent, StatusInfo } from '@spool-lab/core'

export type ThemeSource = 'system' | 'light' | 'dark'

export interface InstalledPkg {
  packageName: string
  version: string
  connectorId: string
  platform: string
}

export interface InstallResult {
  ok: boolean
  name?: string
  version?: string
  error?: string
}

export interface MigrationResult {
  status: 'skipped-no-spool-db' | 'already-done' | 'imported'
  importedSyncStates?: number
  importedConnectors?: number
  error?: string
}

export interface SpoolDaemonAPI {
  search: (query: string, limit?: number) => Promise<CaptureResult[]>
  listRecent: (limit?: number) => Promise<Capture[]>
  count: (platform?: string) => Promise<number>

  listConnectors: () => Promise<ConnectorStatus[]>
  syncNow: (id?: string) => Promise<void>
  setEnabled: (id: string, enabled: boolean) => Promise<void>
  installed: () => Promise<InstalledPkg[]>
  install: (packageName: string) => Promise<InstallResult>
  uninstall: (id: string) => Promise<{ ok: boolean; error?: string }>
  registry: () => Promise<RegistryConnector[]>

  getStatus: () => Promise<StatusInfo & { dbPath: string; dbSize: number }>
  getTheme: () => Promise<ThemeSource>
  setTheme: (theme: ThemeSource) => Promise<void>
  openExternal: (url: string) => Promise<void>
  runMigration: () => Promise<MigrationResult>
  onSchedulerEvent: (cb: (event: SchedulerEvent) => void) => () => void
}

const api: SpoolDaemonAPI = {
  search: (query, limit) => ipcRenderer.invoke('captures:search', { query, limit }),
  listRecent: (limit) => ipcRenderer.invoke('captures:list-recent', { limit }),
  count: (platform) => ipcRenderer.invoke('captures:count', { platform }),

  listConnectors: () => ipcRenderer.invoke('connectors:list'),
  syncNow: (id) => ipcRenderer.invoke('connectors:sync-now', { id }),
  setEnabled: (id, enabled) => ipcRenderer.invoke('connector:set-enabled', { id, enabled }),
  installed: () => ipcRenderer.invoke('connector:installed'),
  install: (packageName) => ipcRenderer.invoke('connector:install', { packageName }),
  uninstall: (id) => ipcRenderer.invoke('connector:uninstall', { id }),
  registry: () => ipcRenderer.invoke('connector:registry'),

  getStatus: () => ipcRenderer.invoke('app:get-status'),
  getTheme: () => ipcRenderer.invoke('app:get-theme'),
  setTheme: (theme) => ipcRenderer.invoke('app:set-theme', { theme }),
  openExternal: (url) => ipcRenderer.invoke('app:open-external', { url }),
  runMigration: () => ipcRenderer.invoke('migration:run'),
  onSchedulerEvent: (cb) => {
    const handler = (_e: unknown, event: SchedulerEvent) => cb(event)
    ipcRenderer.on('scheduler:event', handler)
    return () => { ipcRenderer.off('scheduler:event', handler) }
  },
}

contextBridge.exposeInMainWorld('spoolDaemon', api)

declare global {
  interface Window { spoolDaemon: SpoolDaemonAPI }
}
