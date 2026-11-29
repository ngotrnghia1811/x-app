#!/usr/bin/env node
// @ts-check
// pnpm install:linux. Build the AppImage on each Linux machine over SSH and install it (Q-A 2.4). Run it with --help for the options.
// The phases and their tests are in lib/linux-phases.mjs.
import { ROOT } from './lib/check-lib.mjs'
import { createRunner } from './lib/install-core.mjs'
import { installLinux, LINUX_HELP, parseLinuxArgs } from './lib/linux-phases.mjs'
import { loadMachines } from './lib/machines.mjs'

try {
  const options = parseLinuxArgs(process.argv.slice(2))
  if (options.help) console.log(LINUX_HELP)
  else process.exitCode = await installLinux({ options, linux: loadMachines().linux, runner: createRunner(), root: ROOT, log: console.log })
} catch (error) {
  console.error(`FAIL ${error instanceof Error ? error.message : String(error)}`)
  process.exitCode = 2
}
