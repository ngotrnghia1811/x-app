import { describe, expect, it, vi } from 'vitest'
import { CACHE_PREFIX, serviceWorkerSource } from '../../build/service-worker-source.ts'
import { type ContainerLike, type PageLike, type RegistrationLike, UPDATE_CHECK_MS, UPDATE_LABEL, UpdateWatch, updatesWanted, updateText, type WorkerLike, wireUpdateChecks } from './app-update.ts'

// The fakes are adapted from x-habit packages/app/src/ui/app-update.test.ts.
class Events {
  private readonly handlers = new Map<string, (() => void)[]>()
  addEventListener(type: string, listener: () => void): void {
    this.handlers.set(type, [...(this.handlers.get(type) ?? []), listener])
  }
  emit(type: string): void {
    for (const listener of this.handlers.get(type) ?? []) listener()
  }
}
class FakeWorker extends Events implements WorkerLike {
  readonly sent: unknown[] = []
  constructor(public state: string) { super() }
  postMessage(message: unknown): void { this.sent.push(message) }
  set(state: string): void { this.state = state; this.emit('statechange') }
}
class FakeReg extends Events implements RegistrationLike {
  waiting: FakeWorker | null = null
  installing: FakeWorker | null = null
  updates = 0
  async update(): Promise<unknown> {
    this.updates++
    throw new TypeError('Failed to fetch')
  }
  // A new worker file: installing, then installed (it waits).
  install(): FakeWorker {
    const worker = new FakeWorker('installing')
    this.installing = worker
    this.emit('updatefound')
    worker.set('installed')
    this.installing = null
    this.waiting = worker
    return worker
  }
}
class FakeContainer extends Events implements ContainerLike {
  constructor(public controller: unknown) { super() }
}
function setup(controlled = true) {
  const reg = new FakeReg()
  const sw = new FakeContainer(controlled ? {} : null)
  const reload = vi.fn()
  const watch = new UpdateWatch(reg, sw, reload)
  return { reg, sw, reload, watch }
}

describe('the update state (guideline 4.3)', () => {
  it('starts with no update', () => {
    expect(setup().watch.state).toBe('none')
  })

  it('is ready when a new worker installed under a page that an old worker controls', () => {
    const { reg, watch } = setup()
    reg.install()
    expect(watch.state).toBe('ready')
  })

  it('is no update for the first install', () => {
    const { reg, watch } = setup(false)
    reg.install()
    expect(watch.state).toBe('none')
  })

  it('is ready at the start when a worker already waits', () => {
    const reg = new FakeReg()
    reg.waiting = new FakeWorker('installed')
    expect(new UpdateWatch(reg, new FakeContainer({}), vi.fn()).state).toBe('ready')
  })

  it('sends skip-waiting only after the tap, and reloads only once after the takeover', () => {
    const { reg, sw, reload, watch } = setup()
    const worker = reg.install()
    expect(worker.sent).toEqual([])
    watch.apply()
    expect(watch.state).toBe('updating')
    expect(worker.sent).toEqual([{ type: 'skip-waiting' }])
    expect(reload).not.toHaveBeenCalled()
    sw.emit('controllerchange')
    sw.emit('controllerchange')
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('never reloads on a takeover that the user did not ask for', () => {
    const { reg, sw, reload } = setup()
    reg.install()
    sw.emit('controllerchange')
    expect(reload).not.toHaveBeenCalled()
  })

  it('does nothing on a tap when no update waits', () => {
    const { reload, watch } = setup()
    watch.apply()
    expect(watch.state).toBe('none')
    expect(reload).not.toHaveBeenCalled()
  })

  it('hides the button when a newer worker replaces the waiting one', () => {
    const { reg, watch } = setup()
    const worker = reg.install()
    worker.set('redundant')
    expect(watch.state).toBe('none')
  })

  it('asks for a new build only with no update, no install and a controller', async () => {
    const { reg, watch } = setup()
    watch.check()
    expect(reg.updates).toBe(1)
    reg.install()
    watch.check()
    expect(reg.updates).toBe(1)
    const first = setup(false)
    first.watch.check()
    expect(first.reg.updates).toBe(0)
  })

  it('checks now, on each return to the front, and every 30 minutes', () => {
    const { reg, watch } = setup()
    const page = new (class extends Events implements PageLike { visibilityState = 'hidden' })()
    const timers: number[] = []
    let tick: () => void = () => undefined
    wireUpdateChecks(watch, page, (run, ms) => { timers.push(ms); tick = run })
    expect(reg.updates).toBe(1)
    page.emit('visibilitychange')
    expect(reg.updates).toBe(1)
    page.visibilityState = 'visible'
    page.emit('visibilitychange')
    tick()
    expect(reg.updates).toBe(3)
    expect(timers).toEqual([UPDATE_CHECK_MS])
  })

  it('names each state in words', () => {
    expect(updateText('ready')).toBe(UPDATE_LABEL)
    expect(updateText('none')).toMatch(/newest/)
    expect(updateText(null)).toMatch(/No offline copy/)
  })
})

describe('the Mac app', () => {
  it('uses no service worker, because the install script updates it', () => {
    expect(updatesWanted(undefined)).toBe(true)
    expect(updatesWanted({ hubHost: '127.0.0.1:4100' })).toBe(false)
  })
})

describe('the service worker text (guideline 4.3)', () => {
  const text = serviceWorkerSource('0123456789abcdef', ['/index.html', '/assets/app.js'])

  it('names its cache with the app and the build id', () => {
    expect(CACHE_PREFIX).toBe('x-starter-shell-')
    expect(text).toContain('const CACHE = PREFIX + "0123456789abcdef"')
  })

  it('never calls skipWaiting on install, only on the skip-waiting message', () => {
    const install = text.slice(text.indexOf('"install"'), text.indexOf('"activate"'))
    expect(install).not.toContain('skipWaiting')
    expect(text.match(/skipWaiting/g)).toHaveLength(1)
    expect(text).toMatch(/type === "skip-waiting"\) self\.skipWaiting\(\)/)
  })

  it('removes only the caches of other builds of this app', () => {
    expect(text).toContain('key.startsWith(PREFIX) && key !== CACHE')
  })

  it('has no push handler', () => {
    expect(text).not.toMatch(/"push"|notificationclick/)
  })
})
