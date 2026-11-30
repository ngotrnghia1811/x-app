// @ts-check
// "pnpm machines": write machines.json from questions or from flags (Q-A 9.4, Q-A 10.2). Git ignores the file.
// WHY not "setup": "pnpm setup" is a command of pnpm itself, and it changes the shell file of the user.
// Flags: --hub-host <name>.local, --mac <ssh-name> and --linux <ssh-name> (repeat both), --lan-interface <name>,
// --yes (ask nothing), --force (write over an old machines.json).
import fs from 'node:fs'
import path from 'node:path'
import readline from 'node:readline/promises'
import { parseArgs } from 'node:util'
import { ROOT } from './lib/check-lib.mjs'
import { answersFromFlags, askMissing, checkMachines, SETUP_OPTIONS } from './lib/machines-setup-logic.mjs'

const file = path.join(ROOT, 'machines.json')

/** @param {import('./lib/machines-setup-logic.mjs').Answers} given */
async function askInTerminal(given) {
  // WHY: with no terminal a question never gets an answer.
  if (!process.stdin.isTTY) throw new Error('there is no terminal for the questions. Give --yes and the flags.')
  const terminal = readline.createInterface({ input: process.stdin, output: process.stdout })
  // WHY a signal: Ctrl+C and Ctrl+D close the terminal, and the open question must then end.
  const closed = new AbortController()
  terminal.once('close', () => closed.abort())
  try {
    return await askMissing(given, (prompt) => terminal.question(prompt, { signal: closed.signal }))
  } catch (err) {
    if (closed.signal.aborted) throw new Error('stopped before the last question. Nothing was written.')
    throw err
  } finally {
    terminal.close()
  }
}

try {
  const { values } = parseArgs({ options: SETUP_OPTIONS })
  // WHY first: no question when the answers cannot be saved.
  if (!values.force && fs.existsSync(file)) throw new Error('machines.json exists already. Add --force to write it again.')
  const given = answersFromFlags(values)
  const machines = checkMachines(values.yes ? given : await askInTerminal(given))
  fs.writeFileSync(file, `${JSON.stringify(machines, null, 2)}\n`)
  console.log('Wrote machines.json. Git ignores it.')
} catch (err) {
  console.error(`setup: ${err instanceof Error ? err.message : String(err)}`)
  process.exitCode = 1
}
