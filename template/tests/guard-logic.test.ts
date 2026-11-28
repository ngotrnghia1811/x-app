import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { checkDir, createProcessTracker, startProcessGuard, waitFor } from '../scripts/lib/check-lib.mjs'
import {
  focusVerdict,
  forbiddenOpens,
  guardVerdict,
  isFocusHit,
  isUnder,
  liveRoots,
  parseFrontApp,
  parseLsof,
  parsePs,
  realDataDir,
  treeOf,
} from '../scripts/lib/guard-logic.mjs'

const real = realDataDir(os.homedir(), process.platform)
const where = 'the real data folder'

describe('real data folder', () => {
  it('follows the platform', () => {
    expect(realDataDir('/h', 'darwin')).toBe(path.join('/h', 'Library', 'Application Support', 'x-starter'))
    expect(realDataDir('/h', 'linux')).toBe(path.join('/h', '.config', 'x-starter'))
  })

  it('fails a check that opened a file in the real data folder', () => {
    const files = parseLsof(`p501\nn/dev/null\nn${path.join(real, 'hub', 'rooms', 'main.bin')}\n`)
    const opens = forbiddenOpens(files, { 'real-data': real })
    expect(opens).toHaveLength(1)
    const verdict = guardVerdict({ samples: 3, pids: 2, files: files.length, opens }, 'real-data', where)
    expect(verdict.status).toBe('FAIL')
    expect(verdict.detail).toContain('pid 501')
  })

  it('passes a check that opened files in the cleanenv folder only', () => {
    const temp = process.env.X_STARTER_DATA_DIR ?? ''
    expect(temp).not.toBe('')
    const files = parseLsof(`p502\nn${path.join(temp, 'hub', 'rooms', 'main.bin')}\n`)
    const opens = forbiddenOpens(files, { 'real-data': real })
    expect(opens).toEqual([])
    expect(guardVerdict({ samples: 1, pids: 1, files: 1, opens }, 'real-data', where).status).toBe('PASS')
  })

  it('does not take a folder with a longer name for the real folder', () => {
    expect(isUnder(`${real}-other/file`, real)).toBe(false)
    expect(isUnder(real, real)).toBe(true)
  })

  it('fails a guard that took no sample or lost its tool', () => {
    expect(guardVerdict({ samples: 0, pids: 0, files: 0, opens: [] }, 'real-data', where).status).toBe('FAIL')
    expect(guardVerdict({ samples: 4, pids: 1, files: 9, opens: [], error: 'the tool "lsof" is missing' }, 'real-data', where).status).toBe('FAIL')
  })
})

describe('process tracking by pid plus start time', () => {
  const ps = (lines: string[]) => parsePs(lines.join('\n'))

  it('parses ps rows with the start time', () => {
    expect(ps(['  40     1 Mon Nov 24 11:25:57 2026 /usr/bin/node hub.mjs --port 5'])).toEqual([
      { pid: 40, ppid: 1, started: 'Mon Nov 24 11:25:57 2026', command: '/usr/bin/node hub.mjs --port 5' },
    ])
  })

  it('takes the same pid with a new start time for a new process', () => {
    const known = new Map<number, string>()
    const first = ps(['40 1 Mon Nov 24 11:25:57 2026 electron .', '41 40 Mon Nov 24 11:25:58 2026 helper'])
    expect(liveRoots(first, [40], known)).toEqual([40])
    expect([...treeOf(first, [40])].sort()).toEqual([40, 41])
    // The check app died. The system gave pid 40 to an app of the user, with a helper of its own.
    const later = ps(['40 1 Tue Nov 25 09:00:00 2026 other-app', '77 40 Tue Nov 25 09:00:01 2026 other-helper'])
    const roots = liveRoots(later, [40], known)
    expect(roots).toEqual([])
    expect(treeOf(later, roots).size).toBe(0)
  })

  it('drops a pid that is gone', () => {
    expect(liveRoots(ps(['50 1 Mon Nov 24 11:25:57 2026 x']), [40], new Map())).toEqual([])
  })
})

describe('front app watch rules', () => {
  it('parses lsappinfo info', () => {
    expect(parseFrontApp('"LSDisplayName"="Finder"\n"pid"=411\n')).toEqual({ name: 'Finder', pid: 411 })
    expect(parseFrontApp('')).toBeNull()
  })

  it('flags a front app whose pid belongs to the check', () => {
    expect(isFocusHit({ name: 'Finder', pid: 7 }, new Set([7]))).toBe(true)
    expect(isFocusHit({ name: 'Google Chrome for Testing', pid: 12 }, new Set([7, 12]))).toBe(true)
    expect(isFocusHit({ name: 'Finder', pid: 8 }, new Set([7]))).toBe(false)
  })

  it('does not flag an app of the user that has a check app name (Q-A 6.3)', () => {
    // The user works in a copy of Chrome or Electron while a check runs. Its pid is not a pid of the check.
    expect(isFocusHit({ name: 'Google Chrome', pid: 9 }, new Set([7]))).toBe(false)
    expect(isFocusHit({ name: 'Chromium', pid: 9 }, new Set())).toBe(false)
    expect(isFocusHit({ name: 'Electron', pid: 9 }, new Set([7]))).toBe(false)
  })

  it('does not flag a front app with no pid', () => {
    expect(isFocusHit({ name: 'Finder', pid: 0 }, new Set([0]))).toBe(false)
  })

  it('gives OMIT off macOS, FAIL on a hit or no sample, PASS when clean', () => {
    const omitted = focusVerdict({ supported: false, samples: 0, hits: [], top: '' })
    expect(omitted.status).toBe('OMIT')
    expect(omitted.detail).toBe('focus on Linux (the watch needs macOS)')
    expect(focusVerdict({ supported: true, samples: 5, hits: ['Electron (pid 9) at 10:00:00.000'], top: 'Electron 5' }).status).toBe('FAIL')
    expect(focusVerdict({ supported: true, samples: 0, hits: [], top: '' }).status).toBe('FAIL')
    expect(focusVerdict({ supported: true, samples: 5, hits: [], top: 'Finder 5' }).status).toBe('PASS')
  })
})

describe('guard and tracker on a real child process', () => {
  it('sees an open file in a forbidden folder and kills the child', async () => {
    // WHY a fake forbidden folder: a test never opens a file in the real data folder.
    const forbidden = path.join(checkDir('guard'), 'forbidden')
    fs.mkdirSync(forbidden)
    const file = path.join(forbidden, 'held.txt')
    fs.writeFileSync(file, 'x')
    const child = spawn(process.execPath, ['-e', `require('fs').openSync(${JSON.stringify(file)}, 'r'); console.log('open'); setInterval(() => {}, 1000)`], { stdio: ['ignore', 'pipe', 'inherit'] })
    let out = ''
    child.stdout.on('data', (chunk) => (out += String(chunk)))
    const exited = new Promise((resolve) => child.on('exit', resolve))
    const tracker = createProcessTracker()
    try {
      await tracker.add(child.pid ?? 0)
      await waitFor(() => out, (text) => text.includes('open'), 5000, 'the child opens the file')
      const guard = startProcessGuard(tracker, { 'real-data': fs.realpathSync(forbidden) })
      await guard.sample()
      const result = await guard.stop()
      const verdict = guardVerdict(result, 'real-data', where)
      expect(verdict.status).toBe('FAIL')
      expect(verdict.detail).toContain(`pid ${child.pid}`)
    } finally {
      tracker.killAll()
    }
    expect(await exited).not.toBe(0)
  })
})
