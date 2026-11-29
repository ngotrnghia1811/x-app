#!/usr/bin/env node
// @ts-check
// pnpm install:mac. Build the HEAD commit and install the Mac app (guideline section 10). Run it with --help for the options.
// The phases and their tests are in lib/mac-phases.mjs.
import fs from 'node:fs'
import path from 'node:path'
import { ROOT } from './lib/check-lib.mjs'
import { createRunner } from './lib/install-core.mjs'
import { loadMachines } from './lib/machines.mjs'
import { installMac, MAC_HELP, parseMacArgs, readHubPorts } from './lib/mac-phases.mjs'

try {
  const options = parseMacArgs(process.argv.slice(2))
  if (options.help) console.log(MAC_HELP)
  else {
    const machines = loadMachines()
    const { http, https } = readHubPorts(fs.readFileSync(path.join(ROOT, 'packages', 'hub', 'src', 'config.ts'), 'utf8'))
    // WHY only the folder: the hub serves HTTPS only with a certificate there. No script reads the files (guideline 4.5).
    const ports = fs.existsSync(path.join(ROOT, '.tls')) ? [http, https] : [http]
    process.exitCode = await installMac({ options, macs: machines.macs, hubHost: machines.hubHost, runner: createRunner(), root: ROOT, ports, log: console.log })
  }
} catch (error) {
  console.error(`FAIL ${error instanceof Error ? error.message : String(error)}`)
  process.exitCode = 2
}
