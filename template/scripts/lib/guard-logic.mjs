// @ts-check
// Pure rules of the check guards. Side effects (ps, lsof, lsappinfo) stay in check-lib.mjs.
// Copied from x-browser scripts/lib/guard-logic.mjs:1-189 and x-pdf scripts/check-desktop.mjs:88-118.
// A check judges only the processes that it started, because the user can use a real copy of the app at the same time.
import path from 'node:path'

/** @typedef {{ pid: number, ppid: number, started: string, command: string }} PsRow */
/** @typedef {{ pid: number, name: string }} OpenFile */
/** @typedef {{ label: string, pid: number, file: string }} ForbiddenOpen */
/** @typedef {{ samples: number, pids: number, files: number, opens: ForbiddenOpen[], error?: string }} GuardResult */
/** @typedef {{ supported: boolean, samples: number, hits: string[], top: string }} FocusResult */
/** @typedef {{ status: 'PASS' | 'FAIL' | 'SKIP', detail: string }} Verdict */

export const APP_FOLDER = 'x-starter'

/**
 * The real data folder of the app (docs/x-app-guideline.md section 3). A check never opens a file in it.
 * @param {string} home the home folder of the user
 * @param {string} platform a value of process.platform
 */
export function realDataDir(home, platform) {
  if (platform === 'darwin') return path.join(home, 'Library', 'Application Support', APP_FOLDER)
  return path.join(home, '.config', APP_FOLDER)
}

/**
 * True when file is dir or lies inside dir. WHY path.relative: a prefix test would match "x-starter-other".
 * @param {string} file @param {string} dir
 */
export function isUnder(file, dir) {
  if (!file || !dir) return false
  const rel = path.relative(dir, file)
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel))
}

/**
 * Parse `ps -axo pid=,ppid=,lstart=,command=`. The start time has a fixed form, for example "Mon Nov 24 11:25:57 2026".
 * @param {string} text
 * @returns {PsRow[]}
 */
export function parsePs(text) {
  /** @type {PsRow[]} */
  const rows = []
  for (const line of text.split('\n')) {
    const m = /^\s*(\d+)\s+(\d+)\s+(\w{3} \w{3}\s+\d+ \d\d:\d\d:\d\d \d{4})\s+(.*)$/.exec(line)
    if (m) rows.push({ pid: Number(m[1]), ppid: Number(m[2]), started: m[3] ?? '', command: m[4] ?? '' })
  }
  return rows
}

/**
 * The main pids of the check that still run as the same process.
 * WHY the start time: the system reuses a pid. A dead pid of the check can come back as an app of the user.
 * The first sight of a pid records its start time in known (x-browser CHANGES.md, unit P22.1).
 * @param {PsRow[]} rows @param {number[]} pids @param {Map<number, string>} known pid -> start time
 * @returns {number[]}
 */
export function liveRoots(rows, pids, known) {
  /** @type {number[]} */
  const live = []
  for (const pid of pids) {
    const row = rows.find((item) => item.pid === pid)
    if (!row) continue
    const first = known.get(pid)
    if (first === undefined) known.set(pid, row.started)
    if (first === undefined || first === row.started) live.push(pid)
  }
  return live
}

/**
 * The live pids of the roots and all their descendants.
 * @param {PsRow[]} rows @param {number[]} roots
 * @returns {Set<number>}
 */
export function treeOf(rows, roots) {
  const alive = new Set(rows.map((r) => r.pid))
  const tree = new Set(roots.filter((pid) => alive.has(pid)))
  let grew = true
  while (grew) {
    grew = false
    for (const row of rows) {
      if (!tree.has(row.pid) && tree.has(row.ppid)) {
        tree.add(row.pid)
        grew = true
      }
    }
  }
  return tree
}

/**
 * Parse `lsof -n -P -F pn` output: a "p<pid>" line, then one "n<name>" line for each open file.
 * @param {string} text
 * @returns {OpenFile[]}
 */
export function parseLsof(text) {
  /** @type {OpenFile[]} */
  const files = []
  let pid = 0
  for (const line of text.split('\n')) {
    if (line.startsWith('p')) pid = Number(line.slice(1)) || 0
    else if (line.startsWith('n') && pid) files.push({ pid, name: line.slice(1) })
  }
  return files
}

/**
 * The open files that lie inside a forbidden folder. Each rule has a label, for example "real-data".
 * @param {OpenFile[]} files @param {Record<string, string>} forbidden label -> folder
 * @returns {ForbiddenOpen[]}
 */
export function forbiddenOpens(files, forbidden) {
  /** @type {ForbiddenOpen[]} */
  const hits = []
  for (const file of files) {
    for (const [label, dir] of Object.entries(forbidden)) {
      if (isUnder(file.name, dir)) hits.push({ label, pid: file.pid, file: file.name })
    }
  }
  return hits
}

/**
 * The verdict of a finished guard for one rule label.
 * @param {GuardResult} result @param {string} label the rule, for example "real-data" @param {string} where the folder in words
 * @returns {Verdict}
 */
export function guardVerdict(result, label, where) {
  if (result.error) return { status: 'FAIL', detail: `the guard stopped: ${result.error}` }
  const mine = result.opens.filter((hit) => hit.label === label)
  const first = mine[0]
  if (first) return { status: 'FAIL', detail: `${mine.length} file(s) in ${where} were open in a process of the check. First: pid ${first.pid} ${first.file}` }
  // WHY: a guard that never sampled a process proved nothing. That is a failure, not a pass.
  if (result.samples === 0) return { status: 'FAIL', detail: 'the guard took no sample of a process of the check' }
  return { status: 'PASS', detail: `${result.samples} samples of up to ${result.pids} processes of the check (${result.files} open files seen). None had a file open in ${where}` }
}

/**
 * Parse `lsappinfo info -only name -only pid <asn>`. Gives null when the text names no app.
 * @param {string} info
 * @returns {{ name: string, pid: number } | null}
 */
export function parseFrontApp(info) {
  const name = /"LSDisplayName"="([^"]*)"/.exec(info)?.[1] ?? ''
  const pid = Number(/"pid"=(\d+)/.exec(info)?.[1] ?? 0)
  return name || pid ? { name, pid } : null
}

// WHY the names: an app that runs from the repo shows as "Electron", and a test browser as "Chrome" or "Chromium"
// (x-pdf scripts/check-desktop.mjs:114).
const CHECK_APP_NAMES = /Electron|Chrome|Chromium/

/**
 * A front app is a hit when its pid belongs to the check, or when its name is a check app name.
 * @param {{ name: string, pid: number }} front @param {Set<number>} checkPids
 */
export function isFocusHit(front, checkPids) {
  return (front.pid > 0 && checkPids.has(front.pid)) || CHECK_APP_NAMES.test(front.name)
}

/**
 * The verdict of a finished front app watch.
 * @param {FocusResult} watch
 * @returns {Verdict}
 */
export function focusVerdict(watch) {
  // WHY a SKIP: lsappinfo exists on macOS only. A SKIP counts as a failure, so a Mac-only check cannot pass elsewhere.
  if (!watch.supported) return { status: 'SKIP', detail: 'the front app watch needs lsappinfo, which exists on macOS only' }
  const base = `${watch.samples} samples of the front app every 150 ms, ${watch.hits.length} with a check app in front. Front apps: ${watch.top}`
  if (watch.hits.length > 0) return { status: 'FAIL', detail: `${base}. First hits: ${watch.hits.slice(0, 3).join(' | ')}` }
  if (watch.samples === 0) return { status: 'FAIL', detail: 'the front app watch took no sample' }
  return { status: 'PASS', detail: base }
}
