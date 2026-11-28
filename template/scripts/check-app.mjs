// @ts-check
// check:app. Build the app, start a test hub and use the app in headless Chromium (touch) and WebKit at 1280 by 800 (Q-A 6.6, H5).
// Run it as: ./scripts/dev/cleanenv.sh pnpm check:app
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
const VIEWPORT = { width: 1280, height: 800 }

const reporter = createReporter({ logFile: logFileFor(process.argv[1] ?? 'check-app.mjs') })
const limit = setTimeout(() => {
  reporter.report('FAIL', 'time limit', `the check ran longer than ${LIMIT_MS / 1000} s`)
  process.exit(reporter.finish())
}, LIMIT_MS)
limit.unref()

const tracker = createProcessTracker()
const guard = startProcessGuard(tracker, forbiddenFolders())
const focus = startFocusWatch(tracker)
const work = checkDir('check-app')
const tlsDir = path.join(work, 'no-tls')
fs.mkdirSync(tlsDir)
/** @type {Awaited<ReturnType<typeof startHub>> | null} */
let hub = null
let buildId = ''

/**
 * Use the app in one browser: the item list, the theme, the settings search and the service worker.
 * @param {import('playwright').Browser} browser @param {string} name @param {string} url @param {boolean} touch
 */
async function useApp(browser, name, url, touch) {
  const context = await browser.newContext({ viewport: VIEWPORT, hasTouch: touch })
  context.setDefaultTimeout(WAIT_MS)
  const page = await context.newPage()
  /** @param {import('playwright').Locator} target */
  const press = (target) => (touch ? target.tap() : target.click())
  // WHY the browser name: both browsers share the one room, so each one sees the items of the other.
  const first = `First item of ${name}`
  const renamed = `Renamed item of ${name}`
  const item = (/** @type {string} */ text) => page.getByTestId('item').filter({ hasText: text })
  const ok = await step(reporter, `${name} page loads`, async () => {
    await page.goto(url)
    await page.locator('html[data-ready="true"]').waitFor({ state: 'attached' })
    await page.locator('[data-testid="sync-state"][data-state="synced"]').waitFor()
    return `title "${await page.title()}", sync state "${await page.getByTestId('sync-state').textContent()}"`
  })
  if (!ok) return context.close()
  await step(reporter, `${name} add an item`, async () => {
    await page.getByTestId('add-input').fill(first)
    await press(page.getByTestId('add-button'))
    await item(first).waitFor()
    return `the row "${first}" shows`
  })
  await step(reporter, `${name} rename the item`, async () => {
    await press(item(first).getByTestId('item-more'))
    await press(page.getByTestId('menu-rename'))
    await page.getByTestId('rename-input').fill(renamed)
    await page.getByTestId('rename-input').press('Enter')
    await item(renamed).waitFor()
    return `the row shows "${renamed}"`
  })
  await step(reporter, `${name} delete the item`, async () => {
    await press(item(renamed).getByTestId('item-more'))
    await press(page.getByTestId('menu-delete'))
    await press(page.getByTestId('ask-ok'))
    await item(renamed).waitFor({ state: 'detached' })
    return 'the own ask dialog asked, the row is gone'
  })
  await step(reporter, `${name} undo the delete`, async () => {
    await press(page.getByTestId('undo-button'))
    await item(renamed).waitFor()
    return `the Undo button brought "${renamed}" back`
  })
  await step(reporter, `${name} theme switch`, async () => {
    await press(page.getByTestId('settings-button'))
    await page.getByTestId('settings-window').waitFor()
    const seen = []
    for (const theme of ['dark', 'light']) {
      await press(page.locator(`[data-act="theme"][data-v="${theme}"]`))
      await page.locator(`html[data-theme="${theme}"]`).waitFor({ state: 'attached' })
      seen.push(theme)
    }
    return `data-theme on <html> changed to ${seen.join(', then ')}`
  })
  await step(reporter, `${name} settings search`, async () => {
    await page.locator('[data-f="settings-search"]').fill('zoom')
    await page.locator('[data-setting="ui-scale"]').waitFor()
    const others = await page.locator('[data-setting="theme"]').count()
    if (others !== 0) throw new Error(`the search "zoom" still shows ${others} theme row`)
    await press(page.getByTestId('settings-done'))
    return 'the search "zoom" finds the UI scale row only'
  })
  await step(reporter, `${name} service worker`, async () => {
    await page.locator(`html[data-build-id="${buildId}"]`).waitFor({ state: 'attached' })
    // WHY a text: the scripts compile without the DOM types.
    /** @type {string[]} */
    const keys = await page.evaluate('caches.keys()')
    if (!keys.includes(`x-starter-shell-${buildId}`)) throw new Error(`no cache x-starter-shell-${buildId}. Caches: ${keys.join(', ')}`)
    return `registered, cache "x-starter-shell-${buildId}"`
  })
  await context.close()
}

async function main() {
  const built = await step(reporter, 'build the app', async () => {
    buildId = await buildApp()
    return `vite build into packages/app/dist, build id ${buildId}`
  })
  const [port = 0, tlsPort = 0] = await freePorts(2)
  const started = built && (await step(reporter, 'start a test hub', async () => {
    hub = await startHub({ tracker, dataDir: path.join(work, 'data'), tlsDir, port, tlsPort })
    return `plain HTTP on 127.0.0.1:${port}, data in a temp folder`
  }))
  for (const [type, touch] of /** @type {const} */ ([[chromium, true], [webkit, false]])) {
    const name = type.name()
    if (!started) {
      reporter.report('SKIP', `${name} steps`, 'the app build or the hub did not start')
      continue
    }
    /** @type {Awaited<ReturnType<typeof launchBrowser>> | null} */
    let run = null
    try {
      run = await launchBrowser(type, tracker)
    } catch (err) {
      reporter.report('SKIP', `${name} steps`, `the browser did not launch: ${err instanceof Error ? err.message.split('\n')[0] : err}`)
      continue
    }
    await useApp(run.browser, touch ? `${name} (touch)` : name, `http://127.0.0.1:${port}/`, touch)
    // WHY one more sample: the guard ticks once per second, and a browser can live for less than that.
    await guard.sample()
    await run.close()
  }
}

try {
  await main()
} catch (err) {
  reporter.report('FAIL', 'check script', err instanceof Error ? err.message : String(err))
}
await (/** @type {Awaited<ReturnType<typeof startHub>> | null} */ (hub))?.stop()
const g = guardVerdict(await guard.stop(), 'real-data', 'the real data folder')
reporter.report(g.status, 'real data guard', g.detail)
const f = focusVerdict(await focus.stop())
reporter.report(f.status, 'focus watch', f.detail)
tracker.killAll()
process.exit(reporter.finish())
