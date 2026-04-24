import { contextBridge } from 'electron'

// M1: empty bridge. Connector / capture IPC will be exposed in M2 as the
// main process wires up SyncScheduler, ConnectorRegistry, and the captures
// query layer.
contextBridge.exposeInMainWorld('spoolDaemon', {})
