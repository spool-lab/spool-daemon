import { Command } from 'commander'
import { getDB, listCaptures } from '@spool-lab/daemon-core'

export const capturesSubcommand = new Command('captures')
  .description('List recent captures across all connectors')
  .option('-n, --limit <n>', 'Max results', '20')
  .option('-p, --platform <name>', 'Filter by platform (e.g. twitter, reddit)')
  .option('-c, --connector <id>', 'Filter by connector id (e.g. github-stars)')
  .option('--json', 'Output as JSON')
  .action(async (opts: { limit: string; platform?: string; connector?: string; json?: boolean }) => {
    const db = getDB(true)
    const limit = Math.max(1, Number.parseInt(opts.limit, 10) || 20)
    const { captures } = listCaptures(db, {
      limit,
      ...(opts.platform ? { platform: opts.platform } : {}),
      ...(opts.connector ? { connectorId: opts.connector } : {}),
    })

    if (opts.json) {
      console.log(JSON.stringify(captures, null, 2))
      return
    }

    if (captures.length === 0) {
      console.log('No captures.')
      return
    }

    for (const c of captures) {
      const date = formatDate(c.capturedAt)
      const author = c.author ? `${c.author} · ` : ''
      console.log(`\n  ${c.title}`)
      console.log(`  ${author}${c.platform} · ${date}`)
      console.log(`  ${c.url}`)
      console.log(`  uuid: ${c.captureUuid}`)
    }
  })

function formatDate(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  return d.toISOString().slice(0, 10)
}
