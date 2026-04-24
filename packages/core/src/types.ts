export type SearchMatchType = 'fts' | 'phrase' | 'all_terms'

// ── Capture Types ────────────────────────────────────────────────────────────

export interface CaptureResult {
  rank: number
  captureId: number
  captureUuid: string
  matchType: SearchMatchType
  url: string
  title: string
  snippet: string
  platform: string
  contentType: string
  author: string | null
  capturedAt: string
}

export type { CapturedItem } from './connectors/types.js'

/** Display-shape of a capture row outside of search results. */
export interface Capture {
  captureId: number
  captureUuid: string
  url: string
  title: string
  author: string | null
  platform: string
  contentType: string
  thumbnailUrl: string | null
  capturedAt: string
}

export interface StatusInfo {
  dbPath: string
  totalCaptures: number
  connectorCount: number
  lastSyncedAt: string | null
  dbSizeBytes: number
}
