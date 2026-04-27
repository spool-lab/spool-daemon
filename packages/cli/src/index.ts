import { program } from 'commander'
import { readFileSync, mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { homedir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { setDBPath } from '@spool-lab/daemon-core'
import { connectorSubcommands } from './commands/connector.js'
import { searchSubcommand } from './commands/search.js'
import { capturesSubcommand } from './commands/captures.js'
import { showSubcommand } from './commands/show.js'

const __dirname = dirname(fileURLToPath(import.meta.url))
const pkg = JSON.parse(readFileSync(join(__dirname, '..', 'package.json'), 'utf8')) as { version: string }

// Match the app's default DB location so CLI and app share state.
const daemonDir = process.env['SPOOL_DAEMON_DATA_DIR'] ?? join(homedir(), '.spool-daemon')
mkdirSync(daemonDir, { recursive: true })
setDBPath(process.env['SPOOL_DAEMON_DB_PATH'] ?? join(daemonDir, 'spool-daemon.db'))

program
  .name('spool-daemon')
  .description('Search captures and manage connectors from the command line')
  .version(pkg.version)

program.addCommand(searchSubcommand)
program.addCommand(capturesSubcommand)
program.addCommand(showSubcommand)
for (const cmd of connectorSubcommands) {
  program.addCommand(cmd)
}

program.parse()
