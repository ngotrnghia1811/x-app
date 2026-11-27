// @ts-check
// The machines of the owner (Q-A 1.3, Q-A 2.3 D3). Setup writes machines.json from the intake answers.
// The code never guesses a host. A missing file or field stops the script with a clear error.
import fs from 'node:fs'
import path from 'node:path'
import { ROOT } from './check-lib.mjs'

/** @typedef {{ hubHost: string, macs: string[], linux: string[], lanInterface: string }} Machines */

const HELP = 'Copy machines.example.json to machines.json and fill in your machines.'

/**
 * Validate the text of a machines file.
 * @param {string} text @param {string} file the path, for the error text
 * @returns {Machines}
 */
export function parseMachines(text, file) {
  /** @type {unknown} */
  let data
  try {
    data = JSON.parse(text)
  } catch (err) {
    throw new Error(`${file} is not valid JSON (${err instanceof Error ? err.message : String(err)}). ${HELP}`)
  }
  if (typeof data !== 'object' || data === null || Array.isArray(data)) throw new Error(`${file} must hold one JSON object. ${HELP}`)
  const record = /** @type {Record<string, unknown>} */ (data)
  /** @param {string} field @param {unknown} value */
  const checkText = (field, value) => {
    if (typeof value !== 'string' || value.trim() === '') throw new Error(`${file} has no text in the field "${field}". ${HELP}`)
    // WHY: a copy of the example file still holds "<...>" placeholders, and a placeholder is no host.
    if (/[<>]/.test(value)) throw new Error(`${file} still holds the placeholder ${value} in the field "${field}". Replace it, or remove it from the list.`)
    return value
  }
  /** @param {string} field */
  const list = (field) => {
    const value = record[field]
    if (!Array.isArray(value)) throw new Error(`${file} has no list in the field "${field}". Use [] for no machines. ${HELP}`)
    return value.map((item, i) => checkText(`${field}[${i}]`, item))
  }
  return {
    hubHost: checkText('hubHost', record.hubHost),
    macs: list('macs'),
    linux: list('linux'),
    lanInterface: checkText('lanInterface', record.lanInterface),
  }
}

/**
 * Read and validate machines.json.
 * @param {string} [file]
 * @returns {Machines}
 */
export function loadMachines(file = path.join(ROOT, 'machines.json')) {
  if (!fs.existsSync(file)) throw new Error(`${file} is missing. ${HELP}`)
  return parseMachines(fs.readFileSync(file, 'utf8'), file)
}
