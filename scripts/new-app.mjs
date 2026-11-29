// @ts-check
// "pnpm new-app <name>": make a new app repo from template/ (docs/x-app-guideline.md section 12, Q-A 9.3, Q-A 9.4).
// It runs no install and starts nothing. It prints the next steps.
import { parseArgs } from 'node:util'
import { nextSteps } from './lib/new-app-logic.mjs'
import { createApp, KIT_GUIDELINE } from './lib/new-app-run.mjs'

const USAGE = 'Usage: pnpm new-app <name> [--dest <folder>] [--title "<Display Name>"] [--target "<app>"] [--guideline <file>]'
const TEXT = /** @type {const} */ ({ type: 'string' })

try {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: { dest: TEXT, title: TEXT, target: TEXT, guideline: TEXT } })
  const [name, ...extra] = positionals
  if (name === undefined || extra.length > 0) throw new Error(`give one app name.\n${USAGE}`)
  const app = await createApp({ ...values, name, print: console.log })
  console.log(`Made ${app.name} ("${app.title}") in ${app.folder}`)
  console.log(`Port block ${app.block}: hub HTTP ${app.block + 7}, hub HTTPS ${app.block + 8}.`)
  console.log(app.guidelineFile === KIT_GUIDELINE
    ? 'Added a row to the port table of docs/x-app-guideline.md. Commit it in x-app.'
    : `Added a row to the port table of ${app.guidelineFile}.`)
  for (const line of nextSteps(app.folder)) console.log(line)
} catch (err) {
  console.error(`new-app: ${err instanceof Error ? err.message : String(err)}`)
  process.exitCode = 1
}
