import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { homedir } from 'node:os'
import Database from 'better-sqlite3'
import type Database_T from 'better-sqlite3'

const MIGRATION_FLAG_KEY = '_migration_done'

interface MigrationResult {
  status: 'skipped-no-spool-db' | 'already-done' | 'imported'
  importedConnectors?: number
  importedSyncStates?: number
  error?: string
}

function spoolDbCandidatePaths(): string[] {
  return [
    join(homedir(), 'Library', 'Application Support', 'Spool', 'spool.db'),
    join(homedir(), '.spool', 'spool.db'),
    process.env['SPOOL_DATA_DIR'] ? join(process.env['SPOOL_DATA_DIR']!, 'spool.db') : '',
  ].filter(Boolean)
}

function findSpoolDb(): string | null {
  for (const p of spoolDbCandidatePaths()) {
    if (existsSync(p)) return p
  }
  return null
}

function ensureFlagTable(db: Database_T.Database): void {
  db.exec(`CREATE TABLE IF NOT EXISTS daemon_meta (key TEXT PRIMARY KEY, value TEXT)`)
}

function getFlag(db: Database_T.Database, key: string): string | null {
  ensureFlagTable(db)
  const row = db.prepare('SELECT value FROM daemon_meta WHERE key = ?').get(key) as { value: string } | undefined
  return row?.value ?? null
}

function setFlag(db: Database_T.Database, key: string, value: string): void {
  ensureFlagTable(db)
  db.prepare('INSERT OR REPLACE INTO daemon_meta (key, value) VALUES (?, ?)').run(key, value)
}

export function shouldOfferMigration(db: Database_T.Database): boolean {
  if (getFlag(db, MIGRATION_FLAG_KEY)) return false
  return findSpoolDb() !== null
}

export function previewMigration(): { spoolDbPath: string | null; connectorCount: number; syncStateCount: number } {
  const spoolDb = findSpoolDb()
  if (!spoolDb) return { spoolDbPath: null, connectorCount: 0, syncStateCount: 0 }
  try {
    const src = new Database(spoolDb, { readonly: true, fileMustExist: true })
    const stateCount = (src.prepare('SELECT COUNT(*) AS c FROM connector_sync_state').get() as { c: number }).c
    src.close()
    return { spoolDbPath: spoolDb, connectorCount: stateCount, syncStateCount: stateCount }
  } catch {
    return { spoolDbPath: spoolDb, connectorCount: 0, syncStateCount: 0 }
  }
}

export function runFirstRunMigration(daemonDb: Database_T.Database, _userDataDir: string): MigrationResult {
  if (getFlag(daemonDb, MIGRATION_FLAG_KEY)) {
    return { status: 'already-done' }
  }
  const spoolDbPath = findSpoolDb()
  if (!spoolDbPath) {
    setFlag(daemonDb, MIGRATION_FLAG_KEY, 'no-source')
    return { status: 'skipped-no-spool-db' }
  }

  try {
    const src = new Database(spoolDbPath, { readonly: true, fileMustExist: true })

    // Copy connector_sync_state rows
    const states = src.prepare(`
      SELECT connector_id, head_cursor, head_item_id, tail_cursor, tail_complete,
             last_forward_sync_at, last_backfill_sync_at, total_synced, consecutive_errors,
             enabled, config_json, last_error_at, last_error_code, last_error_message
      FROM connector_sync_state
    `).all() as Array<Record<string, unknown>>

    const insert = daemonDb.prepare(`
      INSERT OR REPLACE INTO connector_sync_state
        (connector_id, head_cursor, head_item_id, tail_cursor, tail_complete,
         last_forward_sync_at, last_backfill_sync_at, total_synced, consecutive_errors,
         enabled, config_json, last_error_at, last_error_code, last_error_message)
      VALUES (@connector_id, @head_cursor, @head_item_id, @tail_cursor, @tail_complete,
              @last_forward_sync_at, @last_backfill_sync_at, @total_synced, @consecutive_errors,
              @enabled, @config_json, @last_error_at, @last_error_code, @last_error_message)
    `)

    const tx = daemonDb.transaction(() => {
      for (const s of states) insert.run(s)
    })
    tx()

    src.close()
    setFlag(daemonDb, MIGRATION_FLAG_KEY, 'imported')
    return { status: 'imported', importedSyncStates: states.length, importedConnectors: states.length }
  } catch (err) {
    return { status: 'skipped-no-spool-db', error: err instanceof Error ? err.message : String(err) }
  }
}
