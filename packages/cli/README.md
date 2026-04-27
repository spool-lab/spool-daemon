# @spool-lab/daemon-cli

Command-line interface for [Spool Daemon](https://github.com/spool-lab/spool-daemon) — manage connector plugins from the terminal.

> Internal package, not yet published to npm. Run via the workspace binary
> or via `node packages/cli/bin/spool-daemon.js` directly.

## What it does

The `spool-daemon` CLI exposes the connector subsystem outside the Electron app.
It talks to the same local SQLite database that the Daemon app uses
(`~/Library/Application Support/Spool Daemon/spool-daemon.db`), so anything you
do via the CLI shows up immediately in the running app and vice-versa.

## Commands

### `spool-daemon search <query>`

Full-text search across captured content (FTS5 with trigram fallback for
short queries). Mirrors what the app's search box does.

```bash
spool-daemon search "rust async"
spool-daemon search "rust" --limit 25
spool-daemon search "kubernetes" --platform reddit --since 2026-01-01
spool-daemon search "neovim" --json
```

### `spool-daemon captures`

List recent captures across all connectors (newest first).

```bash
spool-daemon captures
spool-daemon captures -n 50
spool-daemon captures -p twitter --json
```

### `spool-daemon show <uuid>`

Print a single capture in full (title, metadata, body text). The UUID
comes from the `uuid:` line in `search` / `captures` output.

```bash
spool-daemon show 750b2f3a-700b-4eee-a71c-de6d8d892bae
spool-daemon show <uuid> --json
```

### `spool-daemon list`

List installed connectors, their version, sync state, and capture counts.

```bash
spool-daemon list
spool-daemon list --json
```

### `spool-daemon status [id]`

With no argument: daemon-level status (DB path/size, total captures,
connector count, per-connector summary). With a connector id: detailed
status of that connector — last sync, error counters, auth check.

```bash
spool-daemon status
spool-daemon status hackernews-hot
```

### `spool-daemon install <package> [-y]`

Download an npm package, validate it as a connector, and register it.
`-y` skips the interactive confirmation.

```bash
spool-daemon install @spool-lab/connector-github
spool-daemon install @you/connector-custom -y
```

### `spool-daemon uninstall <id> [-y] [-f]`

Remove an installed connector and delete its captures from the local DB.
`-f` proceeds even if the Spool Daemon app is currently running.

```bash
spool-daemon uninstall github-stars
```

### `spool-daemon sync [id] [--reset] [--delay <ms>]`

Sync a connector until fully complete (no scheduler time limit). Omit `id`
to list available connectors. `--reset` deletes existing data and syncs
from scratch. `--delay` controls the pause between page requests.

```bash
spool-daemon sync hackernews-hot
spool-daemon sync github-stars --reset
spool-daemon sync reddit-saved --delay 1200
```

### `spool-daemon update [id] [--apply]`

Check npm for newer versions of installed connectors. With `--apply`,
download and install the new versions. Omit `id` to check all connectors.

```bash
spool-daemon update                    # check all
spool-daemon update hackernews-hot
spool-daemon update --apply            # check and install all available updates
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
