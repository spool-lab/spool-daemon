# @spool-lab/daemon-core

The engine behind [Spool Daemon](https://github.com/spool-lab/spool-daemon).

This package owns:

- **SQLite layer** (`db/`) — schema, migrations, FTS5 virtual tables, capture queries
- **Connector framework** (`connectors/`)
  - `ConnectorRegistry` — runtime catalog of loaded connectors
  - `loadConnectors` — discovers + validates packages from `node_modules`
  - `SyncEngine` — runs one connector's `fetchPage()` cycle, persists captures, manages cursors
  - `SyncScheduler` — periodic + on-demand sync with concurrency caps and exponential backoff (Effect-based)
  - `TrustStore` — per-package consent for community connectors
  - `PrerequisiteChecker` — host-side validation of CLI / browser prerequisites declared by a connector
  - capabilities — fetch / cookies / sqlite / exec / log / prerequisites injected into connectors
  - `npm-install` — fetch + extract npm tarballs into the connector dir
  - `registry-fetch` — first-party + community connector discovery via the registry JSON

The package is consumed by both the Daemon Electron app (`@spool-lab/daemon-app`)
and the CLI (`@spool-lab/daemon-cli`).

> History: this code originally lived in the Spool app. It was extracted into
> Spool Daemon when Spool decided to focus on agent sessions only. The package
> name (`@spool-lab/daemon-core`) is preserved so the SDK and community connectors
> don't need to change their imports.

## Usage

```ts
import {
  setDBPath, getDB,
  ConnectorRegistry, SyncScheduler, loadConnectors,
  searchCaptures, listRecentCaptures,
} from '@spool-lab/daemon-core'

setDBPath('/Users/me/.spool-daemon/spool-daemon.db')
const db = getDB()

// Load connectors that have been npm-installed under
// ~/.spool-daemon/connectors/node_modules
const registry = new ConnectorRegistry()
await loadConnectors({
  connectorsDir: '/Users/me/.spool-daemon/connectors',
  registry,
  capabilityImpls: { /* fetch, cookies, sqlite, exec, logFor, prerequisitesFor */ },
  log: { info: console.log, warn: console.warn, error: console.error },
  trustStore,
})

// Start scheduling syncs (forward + backfill on a 30s tick)
const scheduler = new SyncScheduler(db, registry)
scheduler.start()

// Search captures
const results = searchCaptures(db, 'react server components', { limit: 10 })
```

## What's deliberately NOT in this package

- Agent session parsing, search, or storage (those live in the Spool app).
- Stars / starred items.
- AI / ACP integration.

This package is captures-only. The Daemon's schema reflects that — only
`captures`, `capture_connectors`, `connector_sync_state`, and `sources` tables.

## Architecture docs

- [Connector Architecture](../../docs/connector-sync-architecture.md) — sync engine internals, registry/trust model, prerequisites
- [Connector Developer Guide](../../docs/connector-developer-guide.md) — how to write a connector against `@spool-lab/connector-sdk`
