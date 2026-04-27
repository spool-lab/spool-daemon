import { Command } from 'commander'
import { getDB, listRecentCaptures } from '@spool-lab/daemon-core'

export const capturesSubcommand = new Command('captures')
  .description('List recent captures across all connectors')
  .option('-n, --limit <n>', 'Max results', '20')
  .option('-p, --platform <name>', 'Filter by platform (e.g. twitter, reddit)')
  .option('--json', 'Output as JSON')
  .action(async (opts: { limit: string; platform?: string; json?: boolean }) => {
    const db = getDB(true)
    const limit = Math.max(1, Number.parseInt(opts.limit, 10) || 20)
    // listRecentCaptures has no platform filter in core; fetch a bit extra and filter here
    const fetchLimit = opts.platform ? Math.min(limit * 8, 1000) : limit
    let captures = listRecentCaptures(db, fetchLimit)
    if (opts.platform) captures = captures.filter(c => c.platform === opts.platform).slice(0, limit)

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
