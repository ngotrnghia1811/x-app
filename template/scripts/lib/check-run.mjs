// @ts-check
// Start and stop the parts of a check: the app build, a test hub and headless browsers.
// Adapted from x-browser scripts/lib/check-lib.mjs (appEnv, the server start). The checks are scripts/check-app.mjs and scripts/check-sync.mjs.
import { execFile, spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { promisify } from 'node:util'
import { ROOT, waitFor } from './check-lib.mjs'

const exec = promisify(execFile)
export const APP_DIST = path.join(ROOT, 'packages', 'app', 'dist')
const HUB_DIR = path.join(ROOT, 'packages', 'hub')
// WHY 30 s: a cold start of tsx compiles the hub once. It takes about one second on a Mac.
const HUB_START_MS = 30_000
// WHY 10 s: the hub saves the room and closes its sockets on SIGTERM. That takes well under one second.
const HUB_STOP_MS = 10_000

/**
 * The env of a child. WHY delete: an inherited X_STARTER_ variable changes the child (cleanenv.sh does the same).
 * @param {Record<string, string>} extra
 */
export function appEnv(extra) {
  /** @type {Record<string, string>} */
  const env = {}
  for (const [key, value] of Object.entries(process.env)) {
    if (value === undefined || key.startsWith('X_STARTER_') || key === 'ELECTRON_RUN_AS_NODE') continue
    env[key] = value
  }
  return { ...env, ...extra }
}

/** Build the web app into packages/app/dist. Gives the build id from the header of the service worker. */
export async function buildApp() {
  await exec('pnpm', ['--filter', '@x-starter/app', 'build'], { cwd: ROOT, env: appEnv({}), maxBuffer: 16 * 1024 * 1024 })
  const worker = fs.readFileSync(path.join(APP_DIST, 'service-worker.js'), 'utf8')
  const id = /Build ([0-9a-f]{16})\./.exec(worker)?.[1]
  if (!id) throw new Error('the service worker has no build id')
  return id
}

/**
 * Start a test hub on plain HTTP, bound to 127.0.0.1 (Q-A 6.6, H2).
 * WHY 127.0.0.1: a hub on all addresses makes macOS show a firewall prompt.
 * @param {{ tracker: import('./check-lib.mjs').ProcessTracker, dataDir: string, tlsDir: string, port: number, tlsPort: number, unloadMs?: number, onLine?: (line: string) => void }} o
 */
export async function startHub(o) {
  /** @type {Record<string, string>} */
  const extra = {
    X_STARTER_DATA_DIR: o.dataDir,
    X_STARTER_TLS_DIR: o.tlsDir,
    X_STARTER_HUB_PORT: String(o.port),
    X_STARTER_HUB_TLS_PORT: String(o.tlsPort),
    X_STARTER_HUB_BIND: '127.0.0.1',
  }
  if (o.unloadMs !== undefined) extra.X_STARTER_HUB_UNLOAD_MS = String(o.unloadMs)
  const child = spawn(process.execPath, ['--import', 'tsx', 'src/server.ts'], { cwd: HUB_DIR, env: appEnv(extra), stdio: ['ignore', 'pipe', 'pipe'] })
  if (!child.pid) throw new Error('the hub did not start')
  await o.tracker.add(child.pid)
  /** @type {string[]} */
  const lines = []
  let exited = false
  const exit = new Promise((resolve) => child.on('exit', () => resolve((exited = true))))
  for (const stream of [child.stdout, child.stderr]) {
    let rest = ''
    stream.on('data', (chunk) => {
      const parts = (rest + chunk).split('\n')
      rest = parts.pop() ?? ''
      for (const line of parts) {
        lines.push(line)
        o.onLine?.(line)
      }
    })
  }
  /**
   * Wait for a log line of the hub that comes after line number `from`.
   * @param {RegExp} pattern @param {number} timeoutMs @param {number} [from]
   */
  const waitLine = async (pattern, timeoutMs, from = 0) => {
    const found = await waitFor(() => lines.slice(from).find((line) => pattern.test(line)) ?? (exited ? 'EXITED' : ''), (line) => line !== '', timeoutMs, `hub line ${pattern}`)
    if (found === 'EXITED') throw new Error(`the hub stopped. Last lines: ${lines.slice(-3).join(' | ')}`)
    return found
  }
  await waitLine(/x-starter hub is running\./, HUB_START_MS)
  return {
    lines,
    waitLine,
    async stop() {
      if (exited) return
      child.kill('SIGTERM')
      const done = await Promise.race([exit, new Promise((resolve) => setTimeout(resolve, HUB_STOP_MS, false))])
      if (!done) child.kill('SIGKILL')
      await exit
    },
  }
}

/**
 * Run one step and report PASS with its detail, or FAIL with the error. Gives true on PASS.
 * @param {ReturnType<typeof import('./check-lib.mjs').createReporter>} reporter
 * @param {string} name
 * @param {() => Promise<string>} run
 */
export async function step(reporter, name, run) {
  try {
    reporter.report('PASS', name, await run())
    return true
  } catch (err) {
    reporter.report('FAIL', name, (err instanceof Error ? err.message : String(err)).split('\n')[0] ?? '')
    return false
  }
}

/**
 * Launch one headless browser. Install it only when it is missing (guideline section 9).
 * WHY launchServer: it gives the pid, so the guards watch the browser and its helpers.
 * @param {import('playwright').BrowserType} type
 * @param {import('./check-lib.mjs').ProcessTracker} tracker
 */
export async function launchBrowser(type, tracker) {
  if (!fs.existsSync(type.executablePath())) {
    await exec(path.join(ROOT, 'node_modules', '.bin', 'playwright'), ['install', type.name()], { cwd: ROOT, maxBuffer: 16 * 1024 * 1024 })
  }
  const server = await type.launchServer({ headless: true })
  const pid = server.process().pid
  if (pid) await tracker.add(pid)
  const browser = await type.connect(server.wsEndpoint())
  return {
    browser,
    async close() {
      await browser.close().catch(() => {})
      await server.close()
    },
  }
}
