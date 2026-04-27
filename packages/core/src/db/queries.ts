import { randomUUID } from 'node:crypto'
import type Database from 'better-sqlite3'
import type { CaptureResult, SearchMatchType, Capture, CaptureDetail, StatusInfo } from '../types.js'
import type { CapturedItem } from '../connectors/types.js'
import { getDBPath, getDBSize } from './db.js'
import { buildSearchPlan, selectFtsTableKind } from './search-query.js'

// ── Sources ────────────────────────────────────────────────────────────────

export function getConnectorSourceId(db: Database.Database): number {
  const row = db.prepare("SELECT id FROM sources WHERE name = 'connector'").get() as { id: number } | undefined
  if (!row) throw new Error("'connector' source row missing — DB not initialized")
  return row.id
}

// ── Capture inserts ────────────────────────────────────────────────────────

export function insertCapture(
  db: Database.Database,
  sourceId: number,
  item: CapturedItem,
): number {
  const captureUuid = randomUUID()

  if (item.platformId) {
    const existing = db
      .prepare('SELECT id FROM captures WHERE platform = ? AND platform_id = ?')
      .get(item.platform, item.platformId) as { id: number } | undefined
    if (existing) {
      db.prepare(`
        UPDATE captures SET
          title = ?, content_text = ?, author = ?, metadata = ?,
          captured_at = ?, raw_json = ?, thumbnail_url = ?
        WHERE id = ?
      `).run(
        item.title, item.contentText, item.author,
        JSON.stringify(item.metadata), item.capturedAt, item.rawJson,
        item.thumbnailUrl,
        existing.id,
      )
      return existing.id
    }
  }

  const result = db.prepare(`
    INSERT INTO captures
      (source_id, capture_uuid, url, title, content_text,
       author, platform, platform_id, content_type, thumbnail_url,
       metadata, captured_at, raw_json)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    sourceId, captureUuid, item.url, item.title, item.contentText,
    item.author, item.platform, item.platformId, item.contentType, item.thumbnailUrl,
    JSON.stringify(item.metadata), item.capturedAt, item.rawJson,
  )

  return Number(result.lastInsertRowid)
}

// ── Capture queries ────────────────────────────────────────────────────────

export function listRecentCaptures(db: Database.Database, limit = 100): Capture[] {
  const rows = db.prepare(`
    SELECT
      id            AS captureId,
      capture_uuid  AS captureUuid,
      url,
      title,
      author,
      platform,
      content_type  AS contentType,
      thumbnail_url AS thumbnailUrl,
      captured_at   AS capturedAt
    FROM captures
    ORDER BY captured_at DESC
    LIMIT ?
  `).all(limit) as Array<Record<string, unknown>>

  return rows.map(r => ({
    captureId: r['captureId'] as number,
    captureUuid: r['captureUuid'] as string,
    url: r['url'] as string,
    title: (r['title'] as string) || '(no title)',
    author: (r['author'] as string | null) ?? null,
    platform: r['platform'] as string,
    contentType: r['contentType'] as string,
    thumbnailUrl: (r['thumbnailUrl'] as string | null) ?? null,
    capturedAt: r['capturedAt'] as string,
  }))
}

export function searchCaptures(
  db: Database.Database,
  query: string,
  opts: { limit?: number; platform?: string; since?: string } = {},
): CaptureResult[] {
  const { limit = 10, platform, since } = opts

  const ftsTable = selectFtsTableKind(query) === 'trigram' ? 'captures_fts_trigram' : 'captures_fts'
  const rowLimit = Math.max(limit * 10, 50)
  const groups = buildSearchPlan(query).map(step => {
    const rows = searchCaptureRows(db, ftsTable, step.query, rowLimit, {
      ...(platform ? { platform } : {}),
      ...(since ? { since } : {}),
    })
    return mapCaptureRows(rows, step.matchType)
  })

  return mergeCaptureGroups(groups, limit)
}

function searchCaptureRows(
  db: Database.Database,
  ftsTable: 'captures_fts' | 'captures_fts_trigram',
  ftsQuery: string,
  limit: number,
  opts: { platform?: string; since?: string } = {},
): Array<Record<string, unknown>> {
  const { platform, since } = opts
  const conditions: string[] = [`${ftsTable} MATCH ?`]
  const params: (string | number)[] = [ftsQuery]

  if (platform) {
    conditions.push('c.platform = ?')
    params.push(platform)
  }
  if (since) {
    conditions.push('c.captured_at >= ?')
    params.push(since)
  }
  params.push(limit)

  const sql = `
    SELECT
      rank,
      c.id            AS captureId,
      c.capture_uuid  AS captureUuid,
      c.url,
      c.title,
      c.author,
      c.platform,
      c.content_type  AS contentType,
      c.captured_at   AS capturedAt,
      snippet(${ftsTable}, -1, '<mark>', '</mark>', '…', 20) AS snippet
    FROM ${ftsTable}
    JOIN captures c ON c.id = ${ftsTable}.rowid
    WHERE ${conditions.join(' AND ')}
    ORDER BY rank
    LIMIT ?
  `

  return db.prepare(sql).all(...params) as Array<Record<string, unknown>>
}

function mapCaptureRows(rows: Array<Record<string, unknown>>, matchType: SearchMatchType): CaptureResult[] {
  return rows.map((row, i) => ({
    rank: i + 1,
    captureId: row['captureId'] as number,
    captureUuid: row['captureUuid'] as string,
    matchType,
    url: row['url'] as string,
    title: (row['title'] as string) || '(no title)',
    snippet: row['snippet'] as string,
    platform: row['platform'] as string,
    contentType: row['contentType'] as string,
    author: (row['author'] as string | null) ?? null,
    capturedAt: row['capturedAt'] as string,
  }))
}

function mergeCaptureGroups(groups: CaptureResult[][], limit: number): CaptureResult[] {
  const merged: CaptureResult[] = []
  const seen = new Set<string>()

  for (const group of groups) {
    for (const capture of group) {
      if (seen.has(capture.captureUuid)) continue
      if (merged.length >= limit) continue
      merged.push({ ...capture, rank: merged.length + 1 })
      seen.add(capture.captureUuid)
    }
  }

  return merged
}

export function getCaptureByUuid(db: Database.Database, captureUuid: string): CaptureDetail | null {
  const row = db.prepare(`
    SELECT
      id            AS captureId,
      capture_uuid  AS captureUuid,
      url,
      title,
      content_text  AS contentText,
      author,
      platform,
      content_type  AS contentType,
      thumbnail_url AS thumbnailUrl,
      metadata,
      captured_at   AS capturedAt,
      indexed_at    AS indexedAt
    FROM captures
    WHERE capture_uuid = ?
  `).get(captureUuid) as Record<string, unknown> | undefined

  if (!row) return null

  const connectorRows = db.prepare(
    'SELECT connector_id AS connectorId FROM capture_connectors WHERE capture_id = ?',
  ).all(row['captureId']) as Array<{ connectorId: string }>

  return {
    captureId: row['captureId'] as number,
    captureUuid: row['captureUuid'] as string,
    url: row['url'] as string,
    title: (row['title'] as string) || '(no title)',
    contentText: (row['contentText'] as string) ?? '',
    author: (row['author'] as string | null) ?? null,
    platform: row['platform'] as string,
    contentType: row['contentType'] as string,
    thumbnailUrl: (row['thumbnailUrl'] as string | null) ?? null,
    metadata: (row['metadata'] as string) ?? '{}',
    capturedAt: row['capturedAt'] as string,
    indexedAt: row['indexedAt'] as string,
    connectorIds: connectorRows.map(r => r.connectorId),
  }
}

export function getCaptureCount(db: Database.Database, platform?: string): number {
  if (platform) {
    const row = db.prepare('SELECT COUNT(*) AS cnt FROM captures WHERE platform = ?').get(platform) as { cnt: number }
    return row.cnt
  }
  const row = db.prepare('SELECT COUNT(*) AS cnt FROM captures').get() as { cnt: number }
  return row.cnt
}

// ── Status ─────────────────────────────────────────────────────────────────

export function getStatus(db: Database.Database): StatusInfo {
  const totalCaptures = getCaptureCount(db)
  const connectorRow = db.prepare('SELECT COUNT(*) AS cnt FROM connector_sync_state').get() as { cnt: number }
  const lastRow = db
    .prepare('SELECT MAX(last_forward_sync_at) AS last_sync FROM connector_sync_state')
    .get() as { last_sync: string | null }

  return {
    dbPath: getDBPath(),
    dbSizeBytes: getDBSize(),
    totalCaptures,
    connectorCount: connectorRow.cnt,
    lastSyncedAt: lastRow.last_sync ?? null,
  }
}
