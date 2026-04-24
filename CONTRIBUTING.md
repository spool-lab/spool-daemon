# Contributing to Spool Daemon

Thanks for your interest. Spool Daemon is the connector / capture subsystem
extracted from [Spool](https://github.com/spool-lab/spool). It runs as a
sister product, focused on syncing external sources (GitHub stars, HN, X
bookmarks, etc.) into a local searchable index.

## Getting started

Requires macOS Apple Silicon, Node 22+, pnpm 10+.

```bash
git clone https://github.com/spool-lab/spool-daemon.git
cd spool-daemon
pnpm install
pnpm rebuild:native:electron   # better-sqlite3 → Electron ABI
pnpm dev                       # launch the Daemon in dev mode
```

If you switch between Node-side tests and the Electron app, rebuild
`better-sqlite3` for the matching runtime:

```bash
pnpm rebuild:native:node       # for vitest / CLI
pnpm rebuild:native:electron   # for the Electron app
```

## Local install

To build a packaged DMG and install it to `/Applications/Spool Daemon.app`:

```bash
pnpm dev:install:mac
```

To produce a versioned local-only release (bumps patch, builds, tags
locally, **does not push or publish**):

```bash
pnpm release
```

## Repo layout

```
packages/
  app/             Electron app (React + Vite + Tailwind)
  cli/             `spool-daemon` CLI for connector management
  core/            Sync engine, scheduler, DB, capture queries (@spool-lab/daemon-core)
  connector-sdk/   Public plugin contract (@spool-lab/connector-sdk)
  connectors/      Six built-in connectors (github, hackernews-hot, reddit,
                   twitter-bookmarks, typeless, xiaohongshu)
docs/
  connector-sync-architecture.md
  connector-developer-guide.md
```

## Running tests

```bash
pnpm rebuild:native:node       # required first time / after switching ABI
pnpm test:core                 # connector framework + DB + capability tests
pnpm --filter @spool-lab/connector-sdk test
pnpm --filter @spool-lab/connector-typeless test
pnpm --filter @spool-lab/connector-xiaohongshu test
```

There is no e2e suite yet.

## Submitting changes

- Branch off `main`. PRs against `main`.
- Keep commits focused. Conventional commit style preferred (`fix:`, `feat:`,
  `chore:`, etc.).
- Run `pnpm test:core` before opening a PR.
- For UI changes, follow [DESIGN.md](./DESIGN.md). Don't invent new colors /
  spacing tokens — reuse the warm/dark palette and amber accent.

## Writing a connector

See [docs/connector-developer-guide.md](./docs/connector-developer-guide.md).
The contract lives in [`@spool-lab/connector-sdk`](./packages/connector-sdk/);
the runtime implementations live in
[`@spool-lab/daemon-core`](./packages/core/src/connectors/).

To list your connector in the public registry, see the "Discovery" section
of [docs/connector-sync-architecture.md](./docs/connector-sync-architecture.md).

## Filing issues

Bugs, feature requests, and questions:
[github.com/spool-lab/spool-daemon/issues](https://github.com/spool-lab/spool-daemon/issues).

For issues with the connector subsystem in the legacy Spool app, file there:
[github.com/spool-lab/spool/issues](https://github.com/spool-lab/spool/issues).
