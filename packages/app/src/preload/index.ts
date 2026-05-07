import { contextBridge, ipcRenderer } from 'electron'
import type { AuthStatus, Capture, CaptureDetail, CaptureListOptions, CaptureListPage, CaptureResult, ConnectorStatus, RegistryConnector, SchedulerStatus, StatusInfo } from '@spool-lab/daemon-core'
import type { ThemeEditorStateV1 } from '../renderer/theme/editorTypes.js'

// Daemon-only types kept for compat with copied SettingsPanel signature.
// Daemon has no AI/agent integration, so these are stubbed.
export interface AgentInfo { id: string; name: string; path: string; status: 'ready' | 'not_found' | 'not_running'; acpMode: 'extension' | 'native' | 'websocket' | 'sdk' }
export interface BuiltinAgent { name: string; bin: string; acpMode: 'extension' | 'native' | 'websocket' | 'sdk' }
export interface SdkAgentConfig { apiKey?: string | undefined; model?: string | undefined; baseURL?: string | undefined }
export interface AgentsConfig {
  defaultAgent?: string
  defaultSearchSort?: string
  terminal?: string
  sdkAgent?: SdkAgentConfig
  customAgents?: Record<string, { name?: string; bin: string; acpMode: 'extension' | 'native' | 'websocket'; acpArgs?: string[]; wsEndpoint?: string; healthCheck?: string }>
}

export type SpoolAPI = typeof api

const api = {
  // ── Captures search / list ──
  search: (query: string, limit?: number, opts: Pick<CaptureListOptions, 'platform' | 'connectorId'> = {}): Promise<CaptureResult[]> =>
    ipcRenderer.invoke('captures:search', { query, limit, ...opts }),

  searchPreview: (query: string, limit?: number, opts: Pick<CaptureListOptions, 'platform' | 'connectorId'> = {}): Promise<CaptureResult[]> =>
    ipcRenderer.invoke('captures:search', { query, limit, ...opts }),

  listRecent: (limit?: number): Promise<Capture[]> =>
    ipcRenderer.invoke('captures:list-recent', { limit }),

  listCaptures: (opts?: CaptureListOptions): Promise<CaptureListPage> =>
    ipcRenderer.invoke('captures:list', opts ?? {}),

  getCapture: (uuid: string): Promise<CaptureDetail | null> =>
    ipcRenderer.invoke('captures:get', { uuid }),

  copyFragment: (text: string): Promise<{ ok: boolean }> =>
    ipcRenderer.invoke('app:copy-text', { text }),

  // ── Status / theme / runtime ──
  getStatus: (): Promise<StatusInfo & { dbPath: string; dbSizeBytes: number }> =>
    ipcRenderer.invoke('app:get-status'),

  getRuntimeInfo: (): Promise<{ isDev: boolean; appPath: string; appName: string }> =>
    ipcRenderer.invoke('app:get-runtime-info'),

  getTheme: (): Promise<'system' | 'light' | 'dark'> =>
    ipcRenderer.invoke('app:get-theme'),

  setTheme: (theme: 'system' | 'light' | 'dark'): Promise<{ ok: boolean }> =>
    ipcRenderer.invoke('app:set-theme', { theme }),

  getThemeEditorState: (): Promise<ThemeEditorStateV1 | null> =>
    ipcRenderer.invoke('app:get-theme-editor-state'),

  setThemeEditorState: (state: ThemeEditorStateV1): Promise<{ ok: boolean }> =>
    ipcRenderer.invoke('app:set-theme-editor-state', { state }),

  getSearchSort: (): Promise<'relevance' | 'recent'> =>
    ipcRenderer.invoke('app:get-search-sort'),

  setSearchSort: (order: 'relevance' | 'recent'): Promise<{ ok: boolean }> =>
    ipcRenderer.invoke('app:set-search-sort', { order }),

  // ── Connectors ──
  connectors: {
    list: (): Promise<ConnectorStatus[]> =>
      ipcRenderer.invoke('connector:list'),

    checkAuth: (id: string): Promise<AuthStatus> =>
      ipcRenderer.invoke('connector:check-auth', { id }),

    syncNow: (id?: string): Promise<{ ok: boolean }> =>
      ipcRenderer.invoke('connector:sync-now', { id }),

    setEnabled: (id: string, enabled: boolean): Promise<{ ok: boolean }> =>
      ipcRenderer.invoke('connector:set-enabled', { id, enabled }),

    getStatus: (): Promise<SchedulerStatus> =>
      ipcRenderer.invoke('connector:get-status'),

    getCaptureCount: (connectorId: string): Promise<number> =>
      ipcRenderer.invoke('connector:get-capture-count', { connectorId }),

    uninstall: (id: string): Promise<{ ok: boolean }> =>
      ipcRenderer.invoke('connector:uninstall', { id }),

    checkUpdates: (): Promise<Record<string, { current: string; latest: string }>> =>
      ipcRenderer.invoke('connector:check-updates'),

    update: (id: string): Promise<{ ok: boolean; error?: string }> =>
      ipcRenderer.invoke('connector:update', { id }),

    onEvent: (cb: (event: { type: string; connectorId?: string; progress?: unknown; result?: unknown; code?: string; message?: string; name?: string; version?: string }) => void) => {
      const handler = (_: Electron.IpcRendererEvent, data: unknown) => cb(data as any)
      ipcRenderer.on('connector:event', handler)
      return () => { ipcRenderer.removeListener('connector:event', handler) }
    },

    fetchRegistry: (): Promise<RegistryConnector[]> =>
      ipcRenderer.invoke('connector:fetch-registry'),

    install: (packageName: string): Promise<{ ok: boolean; error?: string }> =>
      ipcRenderer.invoke('connector:install', { packageName }),

    recheckPrerequisites: (packageId: string) =>
      ipcRenderer.invoke('connector:recheck-prerequisites', { packageId }),

    installCli: (packageId: string, prereqId: string, installId?: string) =>
      ipcRenderer.invoke('connector:install-cli', { packageId, prereqId, installId }),

    cancelInstallCli: (installId: string) =>
      ipcRenderer.invoke('connector:install-cli-cancel', { installId }),

    copyInstallCommand: (packageId: string, prereqId: string) =>
      ipcRenderer.invoke('connector:copy-install-command', { packageId, prereqId }),

    openExternal: (url: string) =>
      ipcRenderer.invoke('app:open-external', { url }),

    onStatusChanged: (cb: (e: { packageId: string }) => void) => {
      const handler = (_e: unknown, payload: { packageId: string }) => cb(payload)
      ipcRenderer.on('connector:status-changed', handler)
      return () => ipcRenderer.removeListener('connector:status-changed', handler)
    },
  },

  // Auto-update
  onUpdateStatus: (cb: (data: { status: 'available' | 'downloading' | 'ready' | 'error'; version?: string; percent?: number }) => void) => {
    const handler = (_: Electron.IpcRendererEvent, data: unknown) => cb(data as any)
    ipcRenderer.on('spool:update-status', handler)
    return () => ipcRenderer.removeListener('spool:update-status', handler)
  },

  downloadUpdate: (): Promise<void> =>
    ipcRenderer.invoke('spool:download-update'),

  installUpdate: (): Promise<void> =>
    ipcRenderer.invoke('spool:install-update'),
}

contextBridge.exposeInMainWorld('spool', api)

declare global {
  interface Window { spool: SpoolAPI }
}
