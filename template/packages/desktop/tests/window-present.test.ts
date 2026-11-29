import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { type PresentableWindow, type PresentCall, type PresentReason, presentWindow } from '../src/main/window-present'

function run(options: { checkMode?: boolean; quiet?: boolean; minimized?: boolean }, reason: PresentReason) {
  const calls: string[] = []
  const records: PresentCall[] = []
  const window: PresentableWindow = {
    isMinimized: () => options.minimized === true,
    restore: () => void calls.push('restore'),
    show: () => void calls.push('show'),
    showInactive: () => void calls.push('showInactive'),
    focus: () => void calls.push('focus'),
  }
  presentWindow(window, reason, { checkMode: options.checkMode === true, quiet: options.quiet === true, record: (call) => records.push(call) })
  return { calls, records }
}

describe('presentWindow', () => {
  it('records the call in check mode and shows nothing', () => {
    for (const reason of ['first-show', 'second-instance'] as const) {
      for (const quiet of [true, false]) {
        const { calls, records } = run({ checkMode: true, quiet, minimized: true }, reason)
        expect(calls).toEqual([])
        expect(records).toEqual([{ reason, minimized: true }])
      }
    }
  })

  it('shows without the focus for a quiet start', () => {
    expect(run({ quiet: true }, 'first-show').calls).toEqual(['showInactive'])
    expect(run({ quiet: true, minimized: true }, 'second-instance').calls).toEqual(['showInactive'])
  })

  it('shows the first window with one call and keeps no record', () => {
    expect(run({}, 'first-show')).toEqual({ calls: ['show'], records: [] })
  })

  it('brings the window to the front for a second start', () => {
    expect(run({ minimized: true }, 'second-instance').calls).toEqual(['restore', 'show', 'focus'])
    expect(run({}, 'second-instance').calls).toEqual(['show', 'focus'])
  })
})

// ---- The ban: only window-present.ts shows or focuses a window (guideline 4.4) ----

const SRC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'src')
const RULE_FILE = path.join('main', 'window-present.ts')
const WINDOW_FILE = path.join('main', 'create-window.ts')
const NAMES = '(?:show|showInactive|focus|moveTop|restore)'
// A call by name, any use of such a member (also passed on as a function), or a member in brackets.
const SHOWING = new RegExp(String.raw`\b${NAMES}\s*(?:\?\.)?\(|\.\s*${NAMES}\b|\[\s*['"\x60]${NAMES}['"\x60]\s*\]`)
const SHOWN_AT_START = /\bshow\s*:\s*true\b/

function banned(source: string): string[] {
  return source.split('\n').filter((line) => SHOWING.test(line) || SHOWN_AT_START.test(line))
}

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name)
    return entry.isDirectory() ? sourceFiles(full) : [path.relative(SRC, full)]
  })
}

const read = (file: string) => readFileSync(path.join(SRC, file), 'utf8')

describe('the ban on other show and focus calls', () => {
  it('finds each form of a call in a sample', () => {
    const samples = ['window.show()', 'window?.showInactive()', 'window.focus ()', 'app.focus({ steal: true })', 'window.moveTop?.()', 'window.restore()', "window['show']()", "window.once('ready-to-show', window.show)", 'const { focus } = window; focus()', 'new BrowserWindow({ show: true })']
    for (const sample of samples) expect(banned(sample), sample).toEqual([sample])
  })

  it('allows the names that show nothing', () => {
    expect(banned("window.once('ready-to-show', run)\nawait dialog.showOpenDialog(window)\nshow: false,\npresentWindow(window, reason, options)")).toEqual([])
  })

  it('finds no call in another file of src', () => {
    const files = sourceFiles(SRC)
    expect(files).toContain(RULE_FILE)
    expect(files.length).toBeGreaterThan(5)
    const hits = files.filter((file) => file !== RULE_FILE).flatMap((file) => banned(read(file)).map((line) => `${file}: ${line.trim()}`))
    expect(hits).toEqual([])
  })

  it('finds the calls in the rule file itself, so the scan sees the sources', () => {
    expect(banned(read(RULE_FILE)).length).toBeGreaterThan(2)
  })

  it('makes every window in one file, from the options that keep it hidden', () => {
    const makers = sourceFiles(SRC).filter((file) => /new\s+(?:BrowserWindow|BaseWindow)\b/.test(read(file)))
    expect(makers).toEqual([WINDOW_FILE])
    expect(read(path.join('main', 'index.ts'))).toContain('createWindow(windowOptions(')
  })
})
