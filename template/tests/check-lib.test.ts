import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { checkDir, createProcessTracker, createReporter, logFileFor, ROOT, startFocusWatch, waitFor } from '../scripts/lib/check-lib.mjs'
import { focusVerdict } from '../scripts/lib/guard-logic.mjs'

describe('step report', () => {
  it('prints one line per step and PASS at the end', () => {
    const lines: string[] = []
    const logFile = path.join(checkDir('report'), 'check-x.log')
    const r = createReporter({ logFile, print: (line) => lines.push(line) })
    r.report('PASS', 'hub starts', 'port 1234')
    expect(r.finish()).toBe(0)
    expect(lines).toEqual(['PASS hub starts - port 1234', 'PASS'])
  })

  it('counts a SKIP as a failure', () => {
    const lines: string[] = []
    const r = createReporter({ logFile: path.join(checkDir('report'), 'x.log'), print: (line) => lines.push(line) })
    r.report('PASS', 'a', 'ok')
    r.report('SKIP', 'b', 'needs macOS')
    r.report('FAIL', 'c', 'broken')
    expect(r.finish()).toBe(1)
    expect(lines).toEqual(['PASS a - ok', 'SKIP b - needs macOS', 'FAIL c - broken', 'FAIL: 2 step(s) failed'])
  })

  it('leaves an OMIT row out, adds no failure and lists it under Not verified (Q-A 6.4)', () => {
    const lines: string[] = []
    const r = createReporter({ logFile: path.join(checkDir('report'), 'omit.log'), print: (line) => lines.push(line) })
    r.report('PASS', 'a', 'ok')
    r.report('OMIT', 'focus', 'focus on Linux (the watch needs macOS)')
    expect(r.finish()).toBe(0)
    expect(lines).toEqual(['PASS a - ok', 'Not verified: focus on Linux (the watch needs macOS)', 'PASS'])
  })

  it('still counts the other rows when a row is left out', () => {
    const lines: string[] = []
    const r = createReporter({ logFile: path.join(checkDir('report'), 'omit2.log'), print: (line) => lines.push(line) })
    r.report('OMIT', 'focus', 'focus on Linux (the watch needs macOS)')
    r.report('SKIP', 'b', 'no browser')
    expect(r.finish()).toBe(1)
    expect(lines.at(-1)).toBe('FAIL: 1 step(s) failed')
  })

  it('writes each line to the log file with a time', () => {
    const logFile = path.join(checkDir('report'), 'nested', 'check-y.log')
    const r = createReporter({ logFile, print: () => {} })
    r.report('FAIL', 'early row', 'lost in a short tail')
    r.finish()
    const text = fs.readFileSync(logFile, 'utf8')
    expect(text).toMatch(/^\d\d:\d\d:\d\d\.\d{3} FAIL early row - lost in a short tail\n/)
    expect(text).toMatch(/\d{3} FAIL: 1 step\(s\) failed\n$/)
  })

  it('puts the log in check-logs/last-run/<script>.log', () => {
    expect(logFileFor('/any/scripts/check-app.mjs', '/repo')).toBe(path.join('/repo', 'check-logs', 'last-run', 'check-app.log'))
    expect(logFileFor('scripts/check-sync.mjs')).toBe(path.join(ROOT, 'check-logs', 'last-run', 'check-sync.log'))
  })
})

describe('focus watch off macOS', () => {
  it('gives an unsupported watch, and the report leaves its row out (Q-A 6.4)', async () => {
    const tracker = createProcessTracker()
    const watch = await startFocusWatch(tracker, 'linux').stop()
    expect(watch.supported).toBe(false)
    const verdict = focusVerdict(watch)
    expect(verdict.status).toBe('OMIT')
    const lines: string[] = []
    const r = createReporter({ logFile: path.join(checkDir('report'), 'linux.log'), print: (line) => lines.push(line) })
    r.report(verdict.status, 'focus', verdict.detail)
    expect(r.finish()).toBe(0)
    expect(lines).toEqual(['Not verified: focus on Linux (the watch needs macOS)', 'PASS'])
  })
})

describe('check folder', () => {
  it('refuses to run outside cleanenv.sh', () => {
    expect(() => checkDir('x', {})).toThrow(/cleanenv\.sh/)
  })

  it('refuses a folder outside the temp folder of the system', () => {
    // WHY the top folder of the disk: a repo can lie in the temp folder, for example the sample app of check:template.
    expect(() => checkDir('x', { X_STARTER_CHECK_DIR: path.parse(ROOT).root })).toThrow(/not in the temp folder/)
  })

  it('makes a new folder inside the cleanenv folder', () => {
    const dir = checkDir('x')
    expect(fs.statSync(dir).isDirectory()).toBe(true)
    expect(dir.startsWith(fs.realpathSync(process.env.X_STARTER_CHECK_DIR ?? '-'))).toBe(true)
  })
})

describe('waitFor', () => {
  it('gives the value once the state is reached', async () => {
    let n = 0
    expect(await waitFor(() => ++n, (v) => v >= 3, 2000, 'three reads')).toBe(3)
  })

  it('throws at the timeout', async () => {
    await expect(waitFor(() => 0, (v) => v > 0, 150, 'never')).rejects.toThrow(/timeout after 150 ms: never/)
  })
})
