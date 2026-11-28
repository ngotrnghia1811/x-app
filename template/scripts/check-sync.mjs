// @ts-check
// check:sync. Two browsers on one test hub: sync, offline edit, hub restart, a wrong room and the idle unload (Q-A 6.6, H3 and H5).
// Run it as: ./scripts/dev/cleanenv.sh pnpm check:sync
// WHY stop the hub for offline: Playwright WebKit cannot go offline with a service worker (guideline section 9).
import fs from 'node:fs'
import path from 'node:path'
import { chromium, webkit } from 'playwright'
import { checkDir, createProcessTracker, createReporter, forbiddenFolders, logFileFor, startFocusWatch, startProcessGuard } from './lib/check-lib.mjs'
import { buildApp, launchBrowser, startHub, step } from './lib/check-run.mjs'
import { focusVerdict, guardVerdict } from './lib/guard-logic.mjs'
import { freePorts } from './lib/ports.mjs'

// WHY 900 s: guideline section 9 sets this limit for one check script.
const LIMIT_MS = 900_000
// WHY 20 s: each wait is for a state. A healthy step takes well under one second.
const WAIT_MS = 20_000
// WHY 60 s: after the hub restart, y-websocket tries again with a growing delay. The delay stays short for a stop of a few seconds.
const RECONNECT_MS = 60_000
// WHY 1 s: the hub frees the room 10 s after the last device leaves. The check makes the wait short (Q-A 6.6, H3).
const UNLOAD_MS = 1000
const VIEWPORT = { width: 1280, height: 800 }

const reporter = createReporter({ logFile: logFileFor(process.argv[1] ?? 'check-sync.mjs') })
const limit = setTimeout(() => {
  reporter.report('FAIL', 'time limit', `the check ran longer than ${LIMIT_MS / 1000} s`)
  process.exit(reporter.finish())
}, LIMIT_MS)
limit.unref()

const tracker = createProcessTracker()
const guard = startProcessGuard(tracker, forbiddenFolders())
const focus = startFocusWatch(tracker)
const work = checkDir('check-sync')
const tlsDir = path.join(work, 'no-tls')
const dataDir = path.join(work, 'data')
fs.mkdirSync(tlsDir)
/** @type {Awaited<ReturnType<typeof startHub>> | null} */
let hub = null
/** @type {Awaited<ReturnType<typeof launchBrowser>>[]} */
const browsers = []

/** @param {number} port @param {number} tlsPort */
const hubAt = (port, tlsPort) => startHub({ tracker, dataDir, tlsDir, port, tlsPort, unloadMs: UNLOAD_MS })

/** @param {import('playwright').Browser} browser @param {string} url */
async function openApp(browser, url) {
  const context = await browser.newContext({ viewport: VIEWPORT })
  context.setDefaultTimeout(WAIT_MS)
  const page = await context.newPage()
  await page.goto(url)
  await page.locator('html[data-ready="true"]').waitFor({ state: 'attached' })
  return { context, page }
}

/** @param {import('playwright').Page} page @param {string} state @param {number} [timeout] */
const syncIs = (page, state, timeout) => page.locator(`[data-testid="sync-state"][data-state="${state}"]`).waitFor({ timeout })
/** @param {import('playwright').Page} page @param {string} text */
const itemOf = (page, text) => page.getByTestId('item').filter({ hasText: text })
/** @param {import('playwright').Page} page @param {string} text */
async function addItem(page, text) {
  await page.getByTestId('add-input').fill(text)
  await page.getByTestId('add-button').click()
  await itemOf(page, text).waitFor()
}

async function main() {
  if (!(await step(reporter, 'build the app', async () => `build id ${await buildApp()}`))) return
  const [port = 0, tlsPort = 0] = await freePorts(2)
  const url = `http://127.0.0.1:${port}/`
  if (!(await step(reporter, 'start a test hub', async () => {
    hub = await hubAt(port, tlsPort)
    return `plain HTTP on 127.0.0.1:${port}, idle unload after ${UNLOAD_MS} ms`
  }))) return
  for (const type of [chromium, webkit]) {
    try {
      browsers.push(await launchBrowser(type, tracker))
    } catch (err) {
      reporter.report('SKIP', `${type.name()} launch`, `the browser did not launch: ${err instanceof Error ? err.message.split('\n')[0] : err}`)
      return
    }
  }
  const [runA, runB] = browsers
  if (!runA || !runB) return
  const a = await openApp(runA.browser, url)
  const b = await openApp(runB.browser, url)
  await guard.sample()
  const live = /** @type {Awaited<ReturnType<typeof startHub>>} */ (/** @type {unknown} */ (hub))

  await step(reporter, 'item from A shows in B', async () => {
    await Promise.all([syncIs(a.page, 'synced'), syncIs(b.page, 'synced')])
    await addItem(a.page, 'Item from Chromium')
    await itemOf(b.page, 'Item from Chromium').waitFor()
    return 'Chromium added "Item from Chromium", WebKit shows it'
  })
  await step(reporter, 'item from B shows in A', async () => {
    await addItem(b.page, 'Item from WebKit')
    await itemOf(a.page, 'Item from WebKit').waitFor()
    return 'WebKit added "Item from WebKit", Chromium shows it'
  })
  await step(reporter, 'hub stop shows Offline', async () => {
    await live.stop()
    await Promise.all([syncIs(a.page, 'offline'), syncIs(b.page, 'offline')])
    return `both pages show "${await a.page.getByTestId('sync-state').textContent()}"`
  })
  await step(reporter, 'edit while offline', async () => {
    await addItem(a.page, 'Added while offline')
    return 'Chromium added "Added while offline" with no hub'
  })
  await step(reporter, 'hub restart, both converge', async () => {
    hub = await hubAt(port, tlsPort)
    await Promise.all([syncIs(a.page, 'synced', RECONNECT_MS), syncIs(b.page, 'synced', RECONNECT_MS)])
    await itemOf(b.page, 'Added while offline').waitFor()
    const counts = [await a.page.getByTestId('item').count(), await b.page.getByTestId('item').count()]
    if (counts[0] !== 3 || counts[1] !== 3) throw new Error(`the item counts are ${counts.join(' and ')}, not 3 and 3`)
    return 'same data folder, both pages show the same 3 items'
  })
  const restarted = /** @type {Awaited<ReturnType<typeof startHub>>} */ (/** @type {unknown} */ (hub))
  await step(reporter, 'wrong room refused with 4400', async () => {
    // WHY a text: the scripts compile without the DOM types.
    /** @type {number} */
    const code = await a.page.evaluate(`new Promise((resolve) => {
      const socket = new WebSocket(location.origin.replace('http', 'ws') + '/sync/other-room')
      socket.onclose = (event) => resolve(event.code)
    })`)
    if (code !== 4400) throw new Error(`the close code is ${code}, not 4400`)
    return 'a socket to /sync/other-room closed with code 4400'
  })
  await step(reporter, 'room freed after idle', async () => {
    const from = restarted.lines.length
    await Promise.all([a.context.close(), b.context.close()])
    const line = await restarted.waitLine(/room "x-starter" freed after idle/, WAIT_MS, from)
    return `hub log: "${line.trim()}"`
  })
  await step(reporter, 'room loads again with its items', async () => {
    const from = restarted.lines.length
    const c = await openApp(runA.browser, url)
    await restarted.waitLine(/room "x-starter" loaded/, WAIT_MS, from)
    await itemOf(c.page, 'Added while offline').waitFor()
    const count = await c.page.getByTestId('item').count()
    await c.context.close()
    if (count !== 3) throw new Error(`a new page shows ${count} items, not 3`)
    return 'a new page with an empty browser store gets the 3 items from the hub'
  })
}

try {
  await main()
} catch (err) {
  reporter.report('FAIL', 'check script', err instanceof Error ? err.message : String(err))
}
for (const run of browsers) await run.close()
await (/** @type {Awaited<ReturnType<typeof startHub>> | null} */ (hub))?.stop()
const g = guardVerdict(await guard.stop(), 'real-data', 'the real data folder')
reporter.report(g.status, 'real data guard', g.detail)
const f = focusVerdict(await focus.stop())
reporter.report(f.status, 'focus watch', f.detail)
tracker.killAll()
process.exit(reporter.finish())
