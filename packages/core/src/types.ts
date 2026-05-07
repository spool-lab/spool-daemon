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

/** Full capture detail including body text + raw metadata, for `show`-style commands. */
export interface CaptureDetail extends Capture {
  contentText: string
  metadata: string
  indexedAt: string
  connectorIds: string[]
}

export type CaptureSortOrder = 'recent' | 'oldest'

export interface CaptureListCursor {
  capturedAt: string
  captureId: number
}

export interface CaptureListOptions {
  limit?: number
  platform?: string
  connectorId?: string
  cursor?: CaptureListCursor | null
  sort?: CaptureSortOrder
}

export interface CaptureListPage {
  captures: Capture[]
  nextCursor: CaptureListCursor | null
  totalCount: number
}

export interface StatusInfo {
  dbPath: string
  totalCaptures: number
  connectorCount: number
  lastSyncedAt: string | null
  dbSizeBytes: number
}
