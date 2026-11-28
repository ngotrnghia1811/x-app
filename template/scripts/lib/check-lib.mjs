// @ts-check
// Shared parts of every scripts/check-*.mjs (docs/x-app-guideline.md section 9).
// Copied from x-browser scripts/lib/check-lib.mjs:1-357 and x-pdf scripts/check-desktop.mjs:88-118.
// The pure rules live in guard-logic.mjs, so that unit tests can call them with fakes.
import { execFile, execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { forbiddenOpens, isFocusHit, liveRoots, parseFrontApp, parseLsof, parsePs, realDataDir, treeOf } from './guard-logic.mjs'

const exec = promisify(execFile)
export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
// WHY 150 ms: guideline section 9 sets this period for the front app watch.
const FOCUS_TICK_MS = 150
// WHY 1 s: lsof of a dozen processes takes a few hundred ms. A held file stays open for far longer than 1 s.
const GUARD_TICK_MS = 1000
// WHY 300 ms: the process list needs a refresh only for a front pid that is new.
const TREE_MAX_AGE_MS = 300
// WHY: a list of a few dozen processes is small. A big buffer avoids a cut output.
const EXEC_MAX_BUFFER = 64 * 1024 * 1024
const PS_ARGS = ['-axo', 'pid=,ppid=,lstart=,command=']

export const sleep = (/** @type {number} */ ms) => new Promise((resolve) => setTimeout(resolve, ms))

/**
 * The stdout of a command. WHY catch: ps and lsof exit non-zero when one pid is gone, but still print the others.
 * WHY rethrow ENOENT: a missing tool must fail the check, not give an empty list that looks clean.
 * @param {string} cmd @param {string[]} args
 */
export const stdoutOf = (cmd, args) =>
  exec(cmd, args, { maxBuffer: EXEC_MAX_BUFFER }).then((r) => r.stdout).catch((err) => {
    if (err?.code === 'ENOENT') throw new Error(`the tool "${cmd}" is missing on this machine`)
    return String(err?.stdout ?? '')
  })

// ---- Report lines (guideline section 9) ----

/** The local time of day with milliseconds, for example 15:20:47.123. @param {number} at */
export const stamp = (at) => new Date(at - new Date(at).getTimezoneOffset() * 60_000).toISOString().slice(11, 23)

/**
 * The log file of a check script. WHY a file: a caller that keeps only the tail of the output cannot read an early FAIL row.
 * @param {string} script the path of the check script, for example process.argv[1]
 * @param {string} [root] the repo folder
 */
export function logFileFor(script, root = ROOT) {
  return path.join(root, 'check-logs', 'last-run', `${path.basename(script, '.mjs')}.log`)
}

/**
 * The step report of one check run. Each row prints "PASS|FAIL|SKIP name - detail".
 * finish() prints "PASS" or "FAIL: N step(s) failed" and gives the exit code. A SKIP counts as a failure (Q-A 3.2 G5).
 * An OMIT row prints no row and adds no failure. finish() lists its detail on one line "Not verified: <detail>" (Q-A 6.4).
 * @param {{ logFile: string, print?: (line: string) => void }} options
 */
export function createReporter({ logFile, print = console.log }) {
  let failed = 0
  let logOpen = false
  /** @type {string[]} */
  const notVerified = []
  /** @param {string} line */
  const logLine = (line) => {
    try {
      if (!logOpen) {
        // WHY from scratch: the log holds the last run only.
        fs.mkdirSync(path.dirname(logFile), { recursive: true })
        fs.writeFileSync(logFile, '')
        process.on('exit', (code) => fs.appendFileSync(logFile, `${stamp(Date.now())} EXIT code ${code}\n`))
        logOpen = true
      }
      fs.appendFileSync(logFile, `${stamp(Date.now())} ${line}\n`)
    } catch {
      // A log that cannot be written must never stop a check.
    }
  }
  /** @param {string} line */
  const out = (line) => {
    print(line)
    logLine(line)
  }
  return {
    /** @param {'PASS' | 'FAIL' | 'SKIP' | 'OMIT'} status @param {string} name @param {string} detail */
    report(status, name, detail) {
      if (status === 'OMIT') {
        notVerified.push(detail)
        return
      }
      if (status !== 'PASS') failed += 1
      out(`${status} ${name} - ${detail}`)
    },
    finish() {
      for (const detail of notVerified) out(`Not verified: ${detail}`)
      out(failed === 0 ? 'PASS' : `FAIL: ${failed} step(s) failed`)
      return failed === 0 ? 0 : 1
    },
  }
}

// ---- Safety ----

/**
 * A new folder for one check, inside the temp folder that scripts/dev/cleanenv.sh made.
 * @param {string} name
 * @param {NodeJS.ProcessEnv} [env]
 */
export function checkDir(name, env = process.env) {
  const base = env.X_STARTER_CHECK_DIR ?? ''
  if (!base) throw new Error('X_STARTER_CHECK_DIR is empty. Run the check through scripts/dev/cleanenv.sh.')
  const real = fs.realpathSync(base)
  const roots = [env.TMPDIR, os.tmpdir()].filter((r) => r && fs.existsSync(r)).map((r) => fs.realpathSync(/** @type {string} */ (r)))
  if (!roots.some((root) => real.startsWith(root + path.sep))) throw new Error(`X_STARTER_CHECK_DIR is not in the temp folder of the system: ${real}`)
  return fs.mkdtempSync(path.join(real, `${name}-`))
}

/**
 * The folders that no process of a check may open, by rule label.
 * WHY realpath: lsof prints real paths.
 */
export function forbiddenFolders() {
  const dir = realDataDir(os.homedir(), process.platform)
  return { 'real-data': fs.existsSync(dir) ? fs.realpathSync(dir) : dir }
}

// ---- Processes of the check ----

/**
 * The processes that this check started, each known by pid plus start time (the system reuses pids).
 * When the check script dies, it kills these processes and their helpers (x-browser CHANGES.md, unit P22.1).
 * Only a pid with the recorded start time is killed, so a reused pid of another app is safe.
 */
export function createProcessTracker() {
  /** @type {Map<number, string>} pid -> start time */
  const known = new Map()
  /** @type {number[]} */
  const mains = []
  let killed = false
  const killAll = () => {
    if (killed) return
    killed = true
    try {
      const rows = parsePs(execFileSync('ps', PS_ARGS, { encoding: 'utf8' }))
      for (const pid of treeOf(rows, liveRoots(rows, mains.filter((p) => known.has(p)), known))) {
        try {
          process.kill(pid, 'SIGKILL')
        } catch {
          // The process is gone already.
        }
      }
    } catch {
      // ps failed. The app polls its parent and ends by itself.
    }
  }
  process.on('exit', killAll)
  for (const [signal, code] of /** @type {const} */ ([['SIGINT', 130], ['SIGTERM', 143], ['SIGHUP', 129]])) process.on(signal, () => process.exit(code))
  return {
    /** Record a main pid that the check started. Call it right after the start. @param {number} pid */
    async add(pid) {
      mains.push(pid)
      liveRoots(parsePs(await stdoutOf('ps', PS_ARGS)), [pid], known)
    },
    /** The live pids of the check: the main pids with their start time unchanged, plus all their helpers. */
    async tree() {
      const rows = parsePs(await stdoutOf('ps', PS_ARGS))
      return treeOf(rows, liveRoots(rows, mains, known))
    },
    count: () => mains.length,
    killAll,
  }
}

/** @typedef {ReturnType<typeof createProcessTracker>} ProcessTracker */

/**
 * Sample the open files of the check processes every GUARD_TICK_MS. It never reads a process of another app.
 * Judge the result with guardVerdict from guard-logic.mjs.
 * @param {ProcessTracker} tracker
 * @param {Record<string, string>} forbidden label -> folder, for example forbiddenFolders()
 */
export function startProcessGuard(tracker, forbidden) {
  let running = true
  let samples = 0
  let pids = 0
  let files = 0
  let error = ''
  /** @type {Map<string, import('./guard-logic.mjs').ForbiddenOpen>} */
  const opens = new Map()
  const sampleOnce = async () => {
    const tree = await tracker.tree()
    if (tree.size === 0) return
    const listing = parseLsof(await stdoutOf('lsof', ['-n', '-P', '-F', 'pn', '-p', [...tree].join(',')]))
    samples += 1
    pids = Math.max(pids, tree.size)
    files += listing.length
    for (const hit of forbiddenOpens(listing, forbidden)) opens.set(`${hit.label} ${hit.pid} ${hit.file}`, hit)
  }
  const loop = (async () => {
    while (running) {
      try {
        await sampleOnce()
      } catch (err) {
        error = err instanceof Error ? err.message : String(err)
        return
      }
      await sleep(GUARD_TICK_MS)
    }
  })()
  return {
    sample: sampleOnce,
    /** @returns {Promise<import('./guard-logic.mjs').GuardResult>} */
    async stop() {
      running = false
      await loop
      return { samples, pids, files, opens: [...opens.values()], error }
    },
  }
}

/**
 * Watch the front app every FOCUS_TICK_MS (guideline section 9). macOS only: elsewhere stop() gives supported false.
 * Judge the result with focusVerdict from guard-logic.mjs. Off macOS the verdict is OMIT, not a failure (Q-A 6.4).
 * @param {ProcessTracker} tracker
 * @param {string} [platform] a value of process.platform. A test sets it.
 */
export function startFocusWatch(tracker, platform = process.platform) {
  if (platform !== 'darwin') return { stop: async () => ({ supported: false, samples: 0, hits: [], top: '' }) }
  /** @type {Map<string, number>} */
  const names = new Map()
  /** @type {string[]} */
  const hits = []
  let samples = 0
  let running = true
  /** @type {Set<number>} */
  let tree = new Set()
  let treeAt = 0
  let seen = -1
  const loop = (async () => {
    while (running) {
      // WHY: a new main pid or a new helper can appear between two refreshes.
      if (tracker.count() !== seen) {
        seen = tracker.count()
        tree = await tracker.tree()
        treeAt = Date.now()
      }
      // WHY lsappinfo: it needs no permission. osascript and System Events can show a permission prompt (x-pdf).
      const asn = (await stdoutOf('lsappinfo', ['front'])).trim()
      const front = asn ? parseFrontApp(await stdoutOf('lsappinfo', ['info', '-only', 'name', '-only', 'pid', asn])) : null
      if (front) {
        samples += 1
        names.set(front.name, (names.get(front.name) ?? 0) + 1)
        if (front.pid && !tree.has(front.pid) && Date.now() - treeAt > TREE_MAX_AGE_MS) {
          tree = await tracker.tree()
          treeAt = Date.now()
        }
        if (isFocusHit(front, tree)) hits.push(`${front.name} (pid ${front.pid}) at ${stamp(Date.now())}`)
      }
      await sleep(FOCUS_TICK_MS)
    }
  })()
  return {
    /** @returns {Promise<import('./guard-logic.mjs').FocusResult>} */
    async stop() {
      running = false
      await loop
      const top = [...names].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([n, c]) => `${n || '?'} ${c}`).join(', ')
      return { supported: true, samples, hits, top }
    },
  }
}

// ---- Waits ----

/**
 * Wait for a state, never a fixed time (guideline section 9). Gives the last value, or throws at the timeout.
 * @template T
 * @param {() => Promise<T> | T} read
 * @param {(value: T) => boolean} ok
 * @param {number} timeoutMs
 * @param {string} what
 * @returns {Promise<T>}
 */
export async function waitFor(read, ok, timeoutMs, what) {
  const end = Date.now() + timeoutMs
  let value = await read()
  while (!ok(value)) {
    if (Date.now() > end) throw new Error(`timeout after ${timeoutMs} ms: ${what}`)
    await sleep(100)
    value = await read()
  }
  return value
}
