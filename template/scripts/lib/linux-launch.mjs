// @ts-check
// The launch check of an installed app (guideline section 10). install-linux runs this file on the Linux machine:
//   node scripts/lib/linux-launch.mjs <program> <work folder>
// The app starts in check mode: no window shows, its data go into the work folder, and no real hub is used.
import { spawn } from 'node:child_process'
import path from 'node:path'
import { isMain } from './bundle-install.mjs'
import { appEnv } from './check-run.mjs'
import { freePorts } from './ports.mjs'

// The line that the app prints in check mode after its page painted.
export const READY_LINE = 'x-starter check: presented first-show'
// WHY 60 s: the first start of an AppImage mounts its files, and a slow machine needs time.
const START_MS = 60_000
// WHY 10 s: an app ends at once after SIGTERM. Then the check stops it by force.
const STOP_MS = 10_000

/**
 * Start the program, wait for the ready line, then stop it and its helpers.
 * @param {string} program @param {string} work @param {number} [startMs]
 * @returns {Promise<{ ready: boolean, detail: string }>}
 */
export async function launchCheck(program, work, startMs = START_MS) {
  const [port = 0] = await freePorts(1)
  const env = appEnv({ X_STARTER_CHECK_MODE: '1', X_STARTER_DATA_DIR: path.join(work, 'launch-data'), X_STARTER_HUB_PORT: String(port) })
  // WHY detached: the app gets a process group of its own, so one signal reaches all its helpers.
  const child = spawn(program, [], { env, detached: true, stdio: ['ignore', 'pipe', 'pipe'] })
  let output = ''
  const result = await new Promise((resolve) => {
    const timer = setTimeout(() => resolve({ ready: false, detail: `no ready line after ${startMs / 1000} s` }), startMs)
    const end = (/** @type {boolean} */ ready, /** @type {string} */ detail) => {
      clearTimeout(timer)
      resolve({ ready, detail })
    }
    for (const stream of [child.stdout, child.stderr]) {
      stream.on('data', (data) => {
        output += data
        if (output.includes(READY_LINE)) end(true, 'the app started and painted its page')
      })
    }
    child.on('error', (error) => end(false, error.message))
    child.on('exit', (code) => end(false, `the app ended with code ${code} before it was ready`))
  })
  await stop(child)
  if (!result.ready) result.detail += `. Last lines: ${output.trim().split('\n').slice(-4).join(' | ') || 'none'}`
  return result
}

/** @param {import('node:child_process').ChildProcess} child */
async function stop(child) {
  const signal = (/** @type {NodeJS.Signals} */ name) => {
    try {
      if (child.pid) process.kill(-child.pid, name)
    } catch {
      // The group is gone already.
    }
  }
  if (child.exitCode === null && child.signalCode === null && child.pid) {
    const exited = new Promise((resolve) => child.once('exit', resolve))
    const timer = setTimeout(() => signal('SIGKILL'), STOP_MS)
    signal('SIGTERM')
    await exited
    clearTimeout(timer)
  }
  // A helper can outlive the main process.
  signal('SIGKILL')
}

if (isMain(import.meta.url)) {
  const [program, work] = process.argv.slice(2)
  if (!program || !work) {
    console.error('Usage: node scripts/lib/linux-launch.mjs <program> <work folder>')
    process.exit(2)
  }
  const result = await launchCheck(program, work)
  console.log(result.ready ? `LAUNCH=ready\nDETAIL=${result.detail}` : result.detail)
  process.exit(result.ready ? 0 : 1)
}
