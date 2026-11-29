import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import path from 'node:path'

// The window state of this device: size, position and the last theme color (guideline 4.4).
// Adapted from x-browser packages/desktop/src/main/state-file.ts and x-habit window-color.ts.
// A new meaning of a field needs a higher STATE_VERSION and a step for the old version in convertState.

export const STATE_VERSION = 1
export const STATE_FILE = 'window-state.json'
// The --bg color of the Light theme in packages/app/src/style.css.
export const DEFAULT_COLOR = '#eceef4'
export const DEFAULT_SIZE = { width: 1000, height: 720 }
export const MIN_SIZE = { width: 360, height: 480 }

export interface WindowState {
  version: typeof STATE_VERSION
  width: number
  height: number
  // null: the system picks the position.
  x: number | null
  y: number | null
  color: string
}

export function defaultState(): WindowState {
  return { version: STATE_VERSION, ...DEFAULT_SIZE, x: null, y: null, color: DEFAULT_COLOR }
}

export function isColor(value: unknown): value is string {
  return typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value)
}

const isWhole = (value: unknown): value is number => Number.isInteger(value)

// Converts a file of any version, also an older or an unknown one, to the current version.
// WHY field by field: a wrong or missing field gets its default, and the other fields stay.
export function convertState(raw: Record<string, unknown>): WindowState {
  const state = defaultState()
  const { width, height, x, y, color } = raw
  if (isWhole(width) && width >= MIN_SIZE.width) state.width = width
  if (isWhole(height) && height >= MIN_SIZE.height) state.height = height
  if (isWhole(x) && isWhole(y)) Object.assign(state, { x, y })
  if (isColor(color)) state.color = color
  return state
}

// The text of a state file as a state, or null when the text is broken.
export function parseState(text: string): WindowState | null {
  try {
    const raw: unknown = JSON.parse(text)
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null
    return convertState(raw as Record<string, unknown>)
  } catch {
    return null
  }
}

// A free name for a broken file: <name>.broken, then <name>.broken-2 and so on.
// WHY: a second broken file must not replace the first one.
function brokenName(file: string): string {
  let name = `${file}.broken`
  for (let n = 2; existsSync(name); n += 1) name = `${file}.broken-${n}`
  return name
}

// A missing file gives the defaults. A broken file also gives the defaults, and the app keeps it under another name.
export function loadState(file: string, warn: (line: string) => void = console.warn): WindowState {
  let text = ''
  try {
    text = readFileSync(file, 'utf8')
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return defaultState()
  }
  const state = parseState(text)
  if (state) return state
  try {
    const kept = brokenName(file)
    renameSync(file, kept)
    warn(`The window state was broken. It is kept as ${path.basename(kept)}.`)
  } catch (error) {
    warn(`The window state is broken and could not be moved: ${(error as Error).message}`)
  }
  return defaultState()
}

// WHY a temp file and a rename: a crash in the middle of a write must never leave half a file.
export function saveState(file: string, state: WindowState): void {
  mkdirSync(path.dirname(file), { recursive: true })
  const temp = `${file}.tmp`
  writeFileSync(temp, `${JSON.stringify(state)}\n`)
  renameSync(temp, file)
}
