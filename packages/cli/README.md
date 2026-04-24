# @spool-lab/daemon-cli

Command-line interface for [Spool Daemon](https://github.com/spool-lab/spool-daemon) — manage connector plugins from the terminal.

> Internal package, not yet published to npm. Run via the workspace binary
> or via `node packages/cli/bin/spool-daemon.js` directly.

## What it does

The `spool-daemon` CLI exposes the connector subsystem outside the Electron app.
It talks to the same local SQLite database that the Daemon app uses
(`~/.spool-daemon/spool-daemon.db`), so anything you do via the CLI shows up
immediately in the running app and vice-versa.

The current command set is intentionally narrow — just connector management.
Search and capture browsing live in the Daemon app.

## Commands

### `spool-daemon connector list`

List installed connectors, their version, sync state, and capture counts.

```bash
spool-daemon connector list
spool-daemon connector list --json
```

### `spool-daemon connector install <package>`

Download an npm package, validate it as a connector, and register it.

```bash
spool-daemon connector install @spool-lab/connector-github
spool-daemon connector install @you/connector-custom
```

### `spool-daemon connector uninstall <id>`

Remove an installed connector and delete its captures from the local DB.

```bash
spool-daemon connector uninstall github-stars
```

### `spool-daemon connector sync <id>`

Trigger an immediate sync for one connector (in addition to the background
schedule).

```bash
spool-daemon connector sync hackernews-hot
```

### `spool-daemon connector enable <id>` / `disable <id>`

Toggle whether the scheduler will sync a connector. Equivalent to the toggle
in Settings → Connectors.

```bash
spool-daemon connector enable reddit-saved
spool-daemon connector disable twitter-bookmarks
```

## Concurrency with the Daemon app

`better-sqlite3` is opened in WAL mode, so multiple readers (CLI + app) can
co-exist. Writes from the CLI are picked up by the app's next refresh cycle.

## ABI note

`better-sqlite3` is rebuilt for the **Electron** runtime by default (so the
Daemon app launches). To run the CLI from a regular Node process you must
rebuild for the Node ABI first:

```bash
pnpm rebuild:native:node       # for CLI / vitest
pnpm rebuild:native:electron   # for the Daemon app
```

## Development

```bash
pnpm --filter @spool-lab/daemon-cli build       # tsc → dist/
node packages/cli/bin/spool-daemon.js --help
```
