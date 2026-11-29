import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it, vi } from 'vitest'
import { DEFAULT_HTTP_PORT } from '../../hub/src/config'

const electron = vi.hoisted(() => ({ policies: [] as string[], switches: [] as string[] }))
vi.mock('electron', () => ({
  protocol: {},
  BrowserWindow: class {},
  app: {
    setActivationPolicy: (policy: string) => electron.policies.push(policy),
    commandLine: { appendSwitch: (name: string) => electron.switches.push(name) },
    exit: () => undefined,
  },
}))

import { appPaths } from '../src/main/app-paths'
import { appFile, APP_URL, contentSecurityPolicy, fromMainPage, isAppPage } from '../src/main/app-protocol'
import { enterCheckMode } from '../src/main/check-mode'
import { windowOptions } from '../src/main/create-window'
import { hubHost, hubPort } from '../src/main/hub-address'
import { defaultState } from '../src/main/state-file'

const PACKAGE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

describe('hub address (Q-A 7.2, E1)', () => {
  it('uses plain loopback on the HTTP port of the hub config', () => {
    expect(hubHost(hubPort({}))).toBe(`127.0.0.1:${DEFAULT_HTTP_PORT}`)
  })

  it('takes another port only in check mode, and checks it', () => {
    expect(hubPort({ X_STARTER_HUB_PORT: '4100' })).toBe(DEFAULT_HTTP_PORT)
    expect(hubPort({ X_STARTER_CHECK_MODE: '1', X_STARTER_HUB_PORT: '4100' })).toBe(4100)
    expect(hubPort({ X_STARTER_CHECK_MODE: '1' })).toBe(DEFAULT_HTTP_PORT)
    for (const value of ['0', '65536', '-1', '1.5', 'NaN', '4100/evil']) {
      expect(() => hubPort({ X_STARTER_CHECK_MODE: '1', X_STARTER_HUB_PORT: value }), value).toThrow(/X_STARTER_HUB_PORT/)
    }
  })
})

describe('app files under x-starter://app/', () => {
  it('serves only files inside the app origin and the build folder', () => {
    const root = path.resolve('build')
    expect(appFile(root, APP_URL)).toBe(path.join(root, 'index.html'))
    expect(appFile(root, 'x-starter://app/assets/a.js')).toBe(path.join(root, 'assets', 'a.js'))
    for (const url of ['x-starter://other/', 'https://app/', 'x-starter://app.evil/', 'x-starter://user@app/', 'x-starter://app/%2e%2e%2fsecret', 'x-starter://app/%zz']) {
      expect(appFile(root, url), url).toBeNull()
    }
    expect(isAppPage('not a URL')).toBe(false)
  })

  it('sets a strict content security policy with the local hub as the only other target', () => {
    const rules = contentSecurityPolicy('127.0.0.1:4100').split('; ')
    expect(rules).toContain("default-src 'self'")
    expect(rules).toContain("script-src 'self'")
    expect(rules).toContain("object-src 'none'")
    expect(rules).toContain("base-uri 'none'")
    expect(rules).toContain("form-action 'none'")
    expect(rules).toContain("connect-src 'self' ws://127.0.0.1:4100")
  })

  it('takes IPC only from the app page of the main window', () => {
    const contents = {}
    const from = (sender: unknown, url: string | null) => ({ sender, senderFrame: url === null ? null : { url } })
    expect(fromMainPage(from(contents, APP_URL), contents)).toBe(true)
    expect(fromMainPage(from({}, APP_URL), contents)).toBe(false)
    expect(fromMainPage(from(contents, 'https://app/'), contents)).toBe(false)
    expect(fromMainPage(from(contents, null), contents)).toBe(false)
    expect(fromMainPage(from(undefined, APP_URL), undefined)).toBe(false)
  })
})

describe('window settings', () => {
  const state = { ...defaultState(), color: '#09090b' }

  it('keeps the page in a sandbox with no Node access, and starts hidden', () => {
    const options = windowOptions(state, 'preload.cjs', false, 4100)
    expect(options.show).toBe(false)
    expect(options.webPreferences).toMatchObject({ contextIsolation: true, nodeIntegration: false, sandbox: true, preload: 'preload.cjs', backgroundThrottling: true })
    expect(options.webPreferences?.additionalArguments).toEqual(['--x-starter-hub-port=4100'])
  })

  it('uses the saved size, position and theme color', () => {
    const options = windowOptions({ ...state, width: 900, height: 600, x: 40, y: 50 }, 'preload.cjs', true, 4100)
    expect(options).toMatchObject({ width: 900, height: 600, x: 40, y: 50, backgroundColor: '#09090b' })
    expect(options.webPreferences?.backgroundThrottling).toBe(false)
    expect('x' in windowOptions(state, 'preload.cjs', false, 4100)).toBe(false)
  })
})

describe('folders and switches', () => {
  const facts = { env: {}, argv: ['app'], appData: path.resolve('data'), appPath: path.resolve('repo', 'packages', 'desktop'), resourcesPath: path.resolve('resources'), packaged: false, mainDir: path.resolve('repo', 'dist', 'main') }

  it('uses the fixed data folder name, or the data folder of the env', () => {
    expect(appPaths(facts).userData).toBe(path.join(facts.appData, 'x-starter'))
    const test = appPaths({ ...facts, env: { X_STARTER_DATA_DIR: path.resolve('tmp') } })
    expect(test.userData).toBe(path.resolve('tmp'))
    expect(test.stateFile).toBe(path.join(path.resolve('tmp'), 'window-state.json'))
  })

  it('reads the web build of the repo, or the copy inside the installed app', () => {
    expect(appPaths(facts).appDir).toBe(path.resolve('repo', 'packages', 'app', 'dist'))
    expect(appPaths({ ...facts, packaged: true }).appDir).toBe(path.join(facts.resourcesPath, 'app'))
    expect(appPaths(facts).preload).toBe(path.resolve('repo', 'dist', 'preload', 'preload.cjs'))
  })

  it('reads check mode and the quiet start', () => {
    expect(appPaths(facts)).toMatchObject({ checkMode: false, quietStart: false })
    expect(appPaths({ ...facts, env: { X_STARTER_CHECK_MODE: '1' }, argv: ['app', '--no-focus'] })).toMatchObject({ checkMode: true, quietStart: true })
  })

  it('starts check mode with no Dock icon on the Mac', () => {
    const handlers = process.listeners('uncaughtException')
    try {
      enterCheckMode()
      expect(electron.policies).toEqual(process.platform === 'darwin' ? ['accessory'] : [])
      expect(electron.switches).toContain('disable-renderer-backgrounding')
    } finally {
      for (const handler of process.listeners('uncaughtException')) if (!handlers.includes(handler)) process.removeListener('uncaughtException', handler)
    }
  })
})

describe('package', () => {
  const pkg = JSON.parse(readFileSync(path.join(PACKAGE, 'package.json'), 'utf8'))

  it('builds an unsigned app folder on the Mac and an AppImage on Linux', () => {
    expect(pkg.build.mac).toMatchObject({ target: 'dir', identity: null })
    expect(pkg.build.linux.target).toBe('AppImage')
    // The installed app needs no node_modules folder.
    expect(pkg.dependencies).toBeUndefined()
  })
})
