import { Command } from 'commander'
import { getDB, getCaptureByUuid } from '@spool-lab/daemon-core'

export const showSubcommand = new Command('show')
  .description('Print a single capture in full')
  .argument('<uuid>', 'Capture UUID (from `list` / `search` output)')
  .option('--json', 'Output as JSON')
  .action((uuid: string, opts: { json?: boolean }) => {
    const db = getDB(true)
    const capture = getCaptureByUuid(db, uuid)

    if (!capture) {
      console.error(`No capture found with uuid: ${uuid}`)
      process.exit(1)
    }

    if (opts.json) {
      console.log(JSON.stringify(capture, null, 2))
      return
    }

    console.log(`Title:        ${capture.title}`)
    console.log(`URL:          ${capture.url}`)
    if (capture.author) console.log(`Author:       ${capture.author}`)
    console.log(`Platform:     ${capture.platform}`)
    console.log(`Type:         ${capture.contentType}`)
    console.log(`Captured:     ${capture.capturedAt}`)
    console.log(`Indexed:      ${capture.indexedAt}`)
    if (capture.connectorIds.length > 0) {
      console.log(`Connectors:   ${capture.connectorIds.join(', ')}`)
    }
    console.log(`UUID:         ${capture.captureUuid}`)
    console.log()
    console.log(capture.contentText || '(no body content)')
  })
