import { program } from 'commander'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { connectorCommand } from './commands/connector.js'

const __dirname = dirname(fileURLToPath(import.meta.url))
const pkg = JSON.parse(readFileSync(join(__dirname, '..', 'package.json'), 'utf8')) as { version: string }

program
  .name('spool-daemon')
  .description('Manage Spool Daemon connectors and capture sources from the command line')
  .version(pkg.version)

program.addCommand(connectorCommand)

program.parse()
