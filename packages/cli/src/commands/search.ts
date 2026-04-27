import { Command } from 'commander'
import { getDB, searchCaptures } from '@spool-lab/daemon-core'

export const searchSubcommand = new Command('search')
  .description('Search captures by full-text query')
  .argument('<query>', 'Search query')
  .option('-n, --limit <n>', 'Max results', '10')
  .option('-p, --platform <name>', 'Filter by platform (e.g. twitter, reddit)')
  .option('--since <date>', 'Only captures captured after this date (ISO timestamp)')
  .option('--json', 'Output as JSON')
  .action(async (query: string, opts: { limit: string; platform?: string; since?: string; json?: boolean }) => {
    const db = getDB(true)
    const limit = Math.max(1, Number.parseInt(opts.limit, 10) || 10)

    const results = searchCaptures(db, query, {
      limit,
      ...(opts.platform ? { platform: opts.platform } : {}),
      ...(opts.since ? { since: opts.since } : {}),
    })

    if (opts.json) {
      console.log(JSON.stringify(results, null, 2))
      return
    }

    if (results.length === 0) {
      console.log('No matching captures.')
      return
    }

    for (const r of results) {
      const date = formatDate(r.capturedAt)
      const author = r.author ? `${r.author} · ` : ''
      console.log(`\n  ${r.title}`)
      console.log(`  ${author}${r.platform} · ${date}`)
      console.log(`  ${r.url}`)
      const snippet = stripMarks(r.snippet).trim()
      if (snippet) console.log(`  ${snippet}`)
      console.log(`  uuid: ${r.captureUuid}`)
    }
  })

function stripMarks(s: string): string {
  return s.replace(/<\/?mark>/g, '')
}

function formatDate(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  return d.toISOString().slice(0, 10)
}
