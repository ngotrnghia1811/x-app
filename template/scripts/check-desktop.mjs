// @ts-check
// check:desktop. Build the web app and the desktop shell, then start the real Electron app, hidden, on a test hub (Q-A 7.3).
// Run it as: ./scripts/dev/cleanenv.sh pnpm check:desktop
// The app runs in check mode: it records each wish to show a window and shows nothing. A window that comes up ends the check at once.
import { execFile, spawn } from 'node:child_process'
import fs from 'node:fs'
import { createRequire } from 'node:module'
import os from 'node:os'
import path from 'node:path'
import { promisify } from 'node:util'
import { _electron, chromium } from 'playwright'
import { checkDir, createProcessTracker, createReporter, forbiddenFolders, logFileFor, ROOT, sleep, startFocusWatch, startProcessGuard, stdoutOf, waitFor } from './lib/check-lib.mjs'
import { appEnv, buildApp, launchBrowser, startHub, step } from './lib/check-run.mjs'
import { focusVerdict, guardVerdict, parsePs } from './lib/guard-logic.mjs'
import { freePorts } from './lib/ports.mjs'

const exec = promisify(execFile)
const DESKTOP = path.join(ROOT, 'packages', 'desktop')
// WHY 900 s: guideline section 9 sets this limit for one check script.
const LIMIT_MS = 900_000
// WHY 20 s: each wait is for a state. A healthy step takes well under one second.
const WAIT_MS = 20_000
// WHY 60 s: the first start of a new Electron binary can wait for a scan of the system.
const START_MS = 60_000
// WHY 5 s: a check app ends at once. A normal quit takes well under one second.
const QUIT_MS = 5000
// The --bg color of the Dark theme in packages/app/src/style.css.
const DARK = '#09090b'
const ITEM = 'Item from the app'
// The launcher of the last step: it starts the app, prints its pid and waits until the check kills it.
const LAUNCHER = `const { spawn } = require('node:child_process')
const [binary, folder] = process.argv.slice(1)
console.log('APP_PID=' + spawn(binary, [folder], { stdio: 'inherit' }).pid)
setInterval(() => {}, 1000)`

/** WHY: no user path goes into the output or the log. @param {string} text */
const clean = (text) => text.replaceAll(ROOT, '.').replaceAll(os.homedir(), '~')

const reporter = createReporter({ logFile: logFileFor(process.argv[1] ?? 'check-desktop.mjs') })
/** @param {string} name @param {() => Promise<string>} run */
const row = (name, run) => step(reporter, name, async () => {
  try {
    return clean(await run())
  } catch (err) {
    throw new Error(clean(err instanceof Error ? err.message : String(err)))
  }
})

const tracker = createProcessTracker()
const guard = startProcessGuard(tracker, forbiddenFolders())
const focus = startFocusWatch(tracker)
const work = checkDir('check-desktop')
const tlsDir = path.join(work, 'no-tls')
const dataDir = path.join(work, 'app-data')
fs.mkdirSync(tlsDir)
/** @type {Awaited<ReturnType<typeof startHub>> | null} */
let hub = null
/** @type {import('playwright').ElectronApplication | null} */
let running = null
let binary = ''
let port = 0

async function finish() {
  clearTimeout(limit)
  await (/** @type {Awaited<ReturnType<typeof startHub>> | null} */ (hub))?.stop()
  const g = guardVerdict(await guard.stop(), 'real-data', 'the real data folder')
  reporter.report(g.status, 'real data guard', clean(g.detail))
  const f = focusVerdict(await focus.stop())
  reporter.report(f.status, 'focus watch', f.detail)
  tracker.killAll()
  process.exit(reporter.finish())
}

const limit = setTimeout(() => {
  reporter.report('FAIL', 'time limit', `the check ran longer than ${LIMIT_MS / 1000} s`)
  tracker.killAll()
  process.exit(reporter.finish())
}, LIMIT_MS)

/** @param {string} folder the data folder of this app */
const checkEnv = (folder) => appEnv({ X_STARTER_CHECK_MODE: '1', X_STARTER_DATA_DIR: folder, X_STARTER_HUB_PORT: String(port) })

const stateOf = () => JSON.parse(fs.readFileSync(path.join(dataDir, 'window-state.json'), 'utf8'))

/** @param {number} pid */
function alive(pid) {
  try {
    process.kill(pid, 0)
    return true
  } catch {
    return false
  }
}

/**
 * Give each Electron process that this script starts to the tracker at once, also while a launch still runs.
 * WHY: the guards watch only tracked processes, and a start is the time when an app takes the focus.
 */
function trackStarts() {
  const seen = new Set()
  let on = true
  const loop = (async () => {
    while (on) {
      for (const item of parsePs(await stdoutOf('ps', ['-axo', 'pid=,ppid=,lstart=,command=']))) {
        if (item.ppid !== process.pid || !item.command.startsWith(binary) || seen.has(item.pid)) continue
        seen.add(item.pid)
        await tracker.add(item.pid)
      }
      await sleep(50)
    }
  })()
  return async () => {
    on = false
    await loop
  }
}

/**
 * The windows and the recorded calls, read in the main process. A visible or focused window ends the whole check.
 * @param {import('playwright').ElectronApplication} app
 */
async function mainState(app) {
  /** @type {{ windows: { visible: boolean, focused: boolean, background: string, bounds: { width: number, height: number } }[], dock: boolean | null, presented: { reason: string }[] }} */
  const state = await app.evaluate((/** @type {any} */ electron) => ({
    windows: electron.BrowserWindow.getAllWindows().map((/** @type {any} */ w) => ({ visible: w.isVisible(), focused: w.isFocused(), background: w.getBackgroundColor(), bounds: w.getNormalBounds() })),
    dock: electron.app.dock ? electron.app.dock.isVisible() : null,
    presented: Reflect.get(globalThis, 'xStarterPresented') ?? [],
  }))
  if (state.windows.some((window) => window.visible || window.focused)) {
    reporter.report('FAIL', 'STOP', 'a window of the app is on the screen or has the focus. The check ends now.')
    tracker.killAll()
    await finish()
  }
  return state
}

/** @param {import('node:child_process').ChildProcess} child @param {number} timeoutMs @returns {Promise<number | null>} */
async function exitCode(child, timeoutMs) {
  await waitFor(() => child.exitCode !== null || child.signalCode !== null, Boolean, timeoutMs, 'the process ends')
  return child.exitCode
}

/** @param {import('playwright').ElectronApplication} app */
async function useApp(app) {
  const page = await app.firstWindow({ timeout: START_MS })
  page.setDefaultTimeout(WAIT_MS)
  await row('app starts from its own files', async () => {
    await page.locator('html[data-ready="true"]').waitFor({ state: 'attached' })
    if (!page.url().startsWith('x-starter://app/')) throw new Error(`the page is ${page.url()}`)
    return `the page ${page.url()} is ready, title "${await page.title()}"`
  })
  await row('window recorded, not shown', async () => {
    const state = await waitFor(() => mainState(app), (value) => value.presented.some((call) => call.reason === 'first-show'), WAIT_MS, 'a recorded first show')
    if (state.windows.length !== 1) throw new Error(`the app has ${state.windows.length} windows`)
    if (process.platform === 'darwin' && state.dock !== false) throw new Error('the check app has a Dock icon')
    return `presentWindow recorded "first-show", 1 window, not visible, not focused, Dock icon: ${state.dock === null ? 'none on this system' : 'no'}`
  })
  await guard.sample()
  await row('sync status', async () => {
    await page.locator('[data-testid="sync-state"][data-state="synced"]').waitFor()
    return `the app shows "${await page.getByTestId('sync-state').textContent()}" with the hub on 127.0.0.1:${port}`
  })
  await row('item reaches the hub', async () => {
    await page.getByTestId('add-input').fill(ITEM)
    await page.getByTestId('add-button').click()
    await page.getByTestId('item').filter({ hasText: ITEM }).waitFor()
    const run = await launchBrowser(chromium, tracker)
    try {
      const other = await run.browser.newPage()
      other.setDefaultTimeout(WAIT_MS)
      await other.goto(`http://127.0.0.1:${port}/`)
      await other.getByTestId('item').filter({ hasText: ITEM }).waitFor()
    } finally {
      await run.close()
    }
    return `a new headless browser got "${ITEM}" from the hub`
  })
  await row('theme color kept', async () => {
    await page.getByTestId('settings-button').click()
    await page.locator('[data-act="theme"][data-v="dark"]').click()
    await waitFor(() => stateOf().color, (color) => color === DARK, WAIT_MS, `the color ${DARK} in the state file`)
    const background = (await mainState(app)).windows[0]?.background.toLowerCase()
    if (background !== DARK) throw new Error(`the window background is ${background}, not ${DARK}`)
    await page.getByTestId('settings-done').click()
    return `Dark gave the window and the state file the color ${DARK}`
  })
  await row('second instance refused', async () => {
    const second = spawn(binary, [DESKTOP], { env: checkEnv(dataDir), stdio: 'ignore' })
    if (!second.pid) throw new Error('the second app did not start')
    await tracker.add(second.pid)
    const code = await exitCode(second, START_MS)
    if (code !== 0) throw new Error(`the second app ended with code ${code}`)
    const state = await waitFor(() => mainState(app), (value) => value.presented.some((call) => call.reason === 'second-instance'), WAIT_MS, 'a recorded second start')
    if (state.windows.length !== 1) throw new Error(`the first app has ${state.windows.length} windows`)
    return 'the second app ended with code 0. The first app recorded "second-instance" and kept 1 hidden window'
  })
  await row('quits fast, state file version 1', async () => {
    const bounds = (await mainState(app)).windows[0]?.bounds
    const child = app.process()
    const start = Date.now()
    await app.close()
    await exitCode(child, QUIT_MS)
    const ms = Date.now() - start
    if (ms > QUIT_MS) throw new Error(`the quit took ${ms} ms`)
    const state = stateOf()
    if (state.version !== 1) throw new Error(`the state file has version ${state.version}`)
    if (state.width !== bounds?.width || state.height !== bounds?.height || state.color !== DARK) throw new Error(`the state file holds ${JSON.stringify(state)}`)
    return `quit in ${ms} ms. window-state.json: version 1, ${state.width} by ${state.height} at ${state.x},${state.y}, color ${state.color}`
  })
}

async function endsWithItsScript() {
  const launcher = spawn(process.execPath, ['-e', LAUNCHER, binary, DESKTOP], { env: checkEnv(path.join(work, 'orphan-data')), stdio: ['ignore', 'pipe', 'ignore'] })
  if (!launcher.pid) throw new Error('the launcher did not start')
  await tracker.add(launcher.pid)
  let output = ''
  launcher.stdout?.on('data', (chunk) => (output += chunk))
  const pid = Number(await waitFor(() => /APP_PID=(\d+)/.exec(output)?.[1] ?? '', Boolean, WAIT_MS, 'the pid of the app'))
  await tracker.add(pid)
  await waitFor(() => output.includes('x-starter check: presented first-show'), Boolean, START_MS, 'the app is up')
  if (!alive(pid)) throw new Error('the app ended before its script died')
  const start = Date.now()
  launcher.kill('SIGKILL')
  await waitFor(() => alive(pid), (value) => !value, QUIT_MS, 'the app ends after its script died')
  return `the app (pid ${pid}) ended ${Date.now() - start} ms after SIGKILL of the script that started it`
}

async function main() {
  const built = (await row('build the web app', async () => `build id ${await buildApp()}`))
    && (await row('build the desktop shell', async () => {
      await exec('pnpm', ['--filter', '@x-starter/desktop', 'build'], { cwd: ROOT, env: appEnv({}) })
      return 'vite build into packages/desktop/dist'
    }))
  if (!built) return
  try {
    // WHY require: the electron package downloads its binary when it is missing.
    binary = createRequire(path.join(DESKTOP, 'package.json'))('electron')
    if (!fs.existsSync(binary)) throw new Error(`no file ${binary}`)
    reporter.report('PASS', 'electron binary', clean(`found ${path.relative(ROOT, binary)}`))
  } catch (err) {
    reporter.report('SKIP', 'app steps', clean(`no Electron binary: ${err instanceof Error ? err.message.split('\n')[0] : err}`))
    return
  }
  const [httpPort = 0, tlsPort = 0] = await freePorts(2)
  port = httpPort
  if (!(await row('start a test hub', async () => {
    hub = await startHub({ tracker, dataDir: path.join(work, 'hub-data'), tlsDir, port, tlsPort })
    return `plain HTTP on 127.0.0.1:${port}, data in a temp folder`
  }))) return
  const stopTracking = trackStarts()
  try {
    if (await row('launch the app', async () => {
      running = await _electron.launch({ executablePath: binary, args: [DESKTOP], env: checkEnv(dataDir), timeout: START_MS })
      await tracker.add(running.process().pid ?? 0)
      await mainState(running)
      return `Electron ${await running.evaluate(() => process.versions['electron'])} in check mode, data in a temp folder`
    })) await useApp(/** @type {import('playwright').ElectronApplication} */ (/** @type {unknown} */ (running)))
    await guard.sample()
    await row('ends when its check script dies', endsWithItsScript)
  } finally {
    await stopTracking()
  }
}

try {
  await main()
} catch (err) {
  reporter.report('FAIL', 'check script', clean(err instanceof Error ? err.message : String(err)))
}
await finish()
