import Database from 'better-sqlite3'
import { mkdirSync, statSync } from 'node:fs'
import { dirname } from 'node:path'

let _dbPath: string | null = null
let _db: Database.Database | null = null

export function setDBPath(path: string): void {
  if (_db) throw new Error('setDBPath() must be called before getDB()')
  _dbPath = path
}

export function getDBPath(): string {
  if (_dbPath) return _dbPath
  const env = process.env['SPOOL_DAEMON_DB_PATH']
  if (env) return env
  throw new Error('DB path not set; call setDBPath() first or set SPOOL_DAEMON_DB_PATH')
}

export function getDB(_readonly = false): Database.Database {
  if (_db) return _db
  const dbPath = getDBPath()
  mkdirSync(dirname(dbPath), { recursive: true })
  const db = new Database(dbPath)
  db.pragma('journal_mode = WAL')
  db.pragma('foreign_keys = ON')
  db.pragma('busy_timeout = 5000')
  runMigrations(db)
  _db = db
  return db
}

export function getDBSize(): number {
  try {
    return statSync(getDBPath()).size
  } catch {
    return 0
  }
}

export function closeDB(): void {
  if (_db) {
    _db.close()
    _db = null
  }
}

// Legacy alias kept for any consumer that imports DB_PATH directly.
// Resolves lazily so callers don't crash on import when path isn't set yet.
export const DB_PATH = new Proxy({} as { toString(): string }, {
  get(_t, prop) {
    if (prop === 'toString' || prop === Symbol.toPrimitive) return () => getDBPath()
    return undefined
  },
})

function runMigrations(db: Database.Database): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS sources (
      id        INTEGER PRIMARY KEY,
      name      TEXT NOT NULL UNIQUE,
      base_path TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    INSERT OR IGNORE INTO sources (name, base_path) VALUES
      ('connector', '<plugin>');

    CREATE TABLE IF NOT EXISTS captures (
      id              INTEGER PRIMARY KEY,
      source_id       INTEGER NOT NULL REFERENCES sources(id),
      capture_uuid    TEXT NOT NULL UNIQUE,
      url             TEXT NOT NULL,
      title           TEXT NOT NULL DEFAULT '',
      content_text    TEXT NOT NULL DEFAULT '',
      author          TEXT,
      platform        TEXT NOT NULL,
      platform_id     TEXT,
      content_type    TEXT NOT NULL DEFAULT 'page',
      thumbnail_url   TEXT,
      metadata        TEXT NOT NULL DEFAULT '{}',
      captured_at     TEXT NOT NULL,
      indexed_at      TEXT NOT NULL DEFAULT (datetime('now')),
      raw_json        TEXT
    );

    CREATE INDEX IF NOT EXISTS idx_captures_platform ON captures(platform);
    CREATE INDEX IF NOT EXISTS idx_captures_url      ON captures(url);
    CREATE INDEX IF NOT EXISTS idx_captures_captured ON captures(captured_at DESC);

    CREATE VIRTUAL TABLE IF NOT EXISTS captures_fts USING fts5(
      title,
      content_text,
      content='captures',
      content_rowid='id',
      tokenize='unicode61 remove_diacritics 1'
    );

    CREATE VIRTUAL TABLE IF NOT EXISTS captures_fts_trigram USING fts5(
      title,
      content_text,
      content='captures',
      content_rowid='id',
      tokenize='trigram'
    );

    CREATE TABLE IF NOT EXISTS capture_connectors (
      capture_id   INTEGER NOT NULL REFERENCES captures(id) ON DELETE CASCADE,
      connector_id TEXT NOT NULL,
      PRIMARY KEY (capture_id, connector_id)
    );

    CREATE INDEX IF NOT EXISTS idx_capture_connectors_connector
      ON capture_connectors(connector_id);

    CREATE TABLE IF NOT EXISTS connector_sync_state (
      connector_id        TEXT PRIMARY KEY,
      head_cursor         TEXT,
      head_item_id        TEXT,
      tail_cursor         TEXT,
      tail_complete       INTEGER NOT NULL DEFAULT 0,
      last_forward_sync_at  TEXT,
      last_backfill_sync_at TEXT,
      total_synced        INTEGER NOT NULL DEFAULT 0,
      consecutive_errors  INTEGER NOT NULL DEFAULT 0,
      enabled             INTEGER NOT NULL DEFAULT 1,
      config_json         TEXT NOT NULL DEFAULT '{}',
      last_error_at       TEXT,
      last_error_code     TEXT,
      last_error_message  TEXT
    );

    DROP TRIGGER IF EXISTS captures_fts_insert;
    DROP TRIGGER IF EXISTS captures_fts_delete;

    CREATE TRIGGER captures_fts_insert AFTER INSERT ON captures BEGIN
      INSERT INTO captures_fts(rowid, title, content_text) VALUES (new.id, new.title, new.content_text);
      INSERT INTO captures_fts_trigram(rowid, title, content_text) VALUES (new.id, new.title, new.content_text);
    END;
    CREATE TRIGGER captures_fts_delete AFTER DELETE ON captures BEGIN
      DELETE FROM captures_fts WHERE rowid = old.id;
      DELETE FROM captures_fts_trigram WHERE rowid = old.id;
    END;
  `)
}
