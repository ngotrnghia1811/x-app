// @ts-check
// The pure part of "pnpm run setup": the flags and the answers become the content of machines.json (Q-A 9.4).
// The checks of the fields are those of machines.mjs. The code never guesses a host.
import { parseMachines } from './machines.mjs'

/** The flags of setup, for parseArgs. */
export const SETUP_OPTIONS = /** @type {const} */ ({
  'hub-host': { type: 'string' },
  mac: { type: 'string', multiple: true },
  linux: { type: 'string', multiple: true },
  'lan-interface': { type: 'string' },
  yes: { type: 'boolean' },
  force: { type: 'boolean' },
})

/** @typedef {Partial<import('./machines.mjs').Machines>} Answers */

/** @type {readonly ['hubHost' | 'macs' | 'linux' | 'lanInterface', string][]} */
export const QUESTIONS = [
  // WHY only <...> placeholders: an example that looks like a real host gets copied.
  ['hubHost', 'Hub host, the Mac that runs the hub (<name>.local): '],
  ['macs', 'SSH names of the other Macs, with spaces between them (empty for none): '],
  ['linux', 'SSH names of the Linux machines, with spaces between them (empty for none): '],
  ['lanInterface', 'Network interface of the hub Mac in your home network (<lan-interface>): '],
]

/**
 * The answers that the flags give. A field with no flag stays open.
 * @param {{ 'hub-host'?: string, mac?: string[], linux?: string[], 'lan-interface'?: string }} flags
 * @returns {Answers}
 */
export function answersFromFlags(flags) {
  /** @type {Answers} */
  const answers = {}
  if (flags['hub-host'] !== undefined) answers.hubHost = flags['hub-host'].trim()
  if (flags.mac !== undefined) answers.macs = flags.mac.map((name) => name.trim())
  if (flags.linux !== undefined) answers.linux = flags.linux.map((name) => name.trim())
  if (flags['lan-interface'] !== undefined) answers.lanInterface = flags['lan-interface'].trim()
  return answers
}

/**
 * Ask one question for each field that has no answer yet.
 * @param {Answers} given @param {(prompt: string) => Promise<string>} ask
 * @returns {Promise<Answers>}
 */
export async function askMissing(given, ask) {
  const answers = { ...given }
  for (const [field, prompt] of QUESTIONS) {
    if (answers[field] !== undefined) continue
    const text = (await ask(prompt)).trim()
    if (field === 'macs' || field === 'linux') answers[field] = text.split(/[\s,]+/).filter(Boolean)
    else answers[field] = text
  }
  return answers
}

/**
 * The machines of the answers. A list with no answer is empty. Throws for a missing field and for a placeholder.
 * @param {Answers} answers
 * @returns {import('./machines.mjs').Machines}
 */
export function checkMachines({ hubHost = '', macs = [], linux = [], lanInterface = '' }) {
  if (!hubHost) throw new Error('setup needs the hub host. Give --hub-host, or run setup without --yes.')
  if (!lanInterface) throw new Error('setup needs the network interface. Give --lan-interface, or run setup without --yes.')
  return parseMachines(JSON.stringify({ hubHost, macs, linux, lanInterface }), 'machines.json')
}
