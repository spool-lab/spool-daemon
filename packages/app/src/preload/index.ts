import { contextBridge, ipcRenderer } from 'electron'
import type { Capture, CaptureResult, ConnectorStatus, SchedulerEvent, StatusInfo } from '@spool-lab/core'

export type ThemeSource = 'system' | 'light' | 'dark'

export interface SpoolDaemonAPI {
  search: (query: string, limit?: number) => Promise<CaptureResult[]>
  listRecent: (limit?: number) => Promise<Capture[]>
  count: (platform?: string) => Promise<number>
  listConnectors: () => Promise<ConnectorStatus[]>
  syncNow: (id?: string) => Promise<void>
  getStatus: () => Promise<StatusInfo & { dbPath: string; dbSize: number }>
  getTheme: () => Promise<ThemeSource>
  setTheme: (theme: ThemeSource) => Promise<void>
  openExternal: (url: string) => Promise<void>
  onSchedulerEvent: (cb: (event: SchedulerEvent) => void) => () => void
}

const api: SpoolDaemonAPI = {
  search: (query, limit) => ipcRenderer.invoke('captures:search', { query, limit }),
  listRecent: (limit) => ipcRenderer.invoke('captures:list-recent', { limit }),
  count: (platform) => ipcRenderer.invoke('captures:count', { platform }),
  listConnectors: () => ipcRenderer.invoke('connectors:list'),
  syncNow: (id) => ipcRenderer.invoke('connectors:sync-now', { id }),
  getStatus: () => ipcRenderer.invoke('app:get-status'),
  getTheme: () => ipcRenderer.invoke('app:get-theme'),
  setTheme: (theme) => ipcRenderer.invoke('app:set-theme', { theme }),
  openExternal: (url) => ipcRenderer.invoke('app:open-external', { url }),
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
