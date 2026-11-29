import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { DEFAULT_HTTP_PORT } from '../packages/hub/src/config'
import { checkDir, ROOT } from '../scripts/lib/check-lib.mjs'
import { renderPlist } from '../scripts/lib/hub-service.mjs'

const template = fs.readFileSync(path.join(ROOT, 'scripts', 'hub-service.plist.template'), 'utf8')
const script = path.join(ROOT, 'scripts', 'install-hub-service.sh')

// The tests run the script with --dry-run only. A fake home and a fake launchctl catch any change.
function dryRun(...args: string[]) {
  const home = checkDir('hub-home')
  const tools = checkDir('hub-tools')
  const calls = path.join(tools, 'launchctl-calls')
  fs.writeFileSync(path.join(tools, 'launchctl'), `#!/usr/bin/env sh\necho "$@" >> '${calls}'\n`, { mode: 0o755 })
  const env = { ...process.env, HOME: home, PATH: `${tools}${path.delimiter}${process.env.PATH}` }
  const result = spawnSync('bash', [script, '--dry-run', ...args], { env, encoding: 'utf8' })
  return { ...result, home, written: fs.readdirSync(home), launchctl: fs.existsSync(calls) }
}

describe('hub service plist', () => {
  it('fills every name and escapes the text for XML', () => {
    const plist = renderPlist(template, { LABEL: 'com.sample.hub', NODE: 'a & b', TSX: 'file:///t', REPO: '<repo>', LOG: 'log' })
    expect(plist).toContain('<string>com.sample.hub</string>')
    expect(plist).toContain('<string>a &amp; b</string>')
    expect(plist).toContain('<string>&lt;repo&gt;/packages/hub/src/server.ts</string>')
    expect(plist).not.toMatch(/__[A-Z]+__/)
    expect(() => renderPlist(template, { LABEL: 'x' })).toThrow('no value for __NODE__')
  })

  it('names a server file that exists', () => {
    expect(fs.existsSync(path.join(ROOT, 'packages', 'hub', 'src', 'server.ts'))).toBe(true)
  })
})

describe('install-hub-service.sh --dry-run', () => {
  it('prints the label, the log, the port and the plist, and changes nothing', () => {
    const run = dryRun()
    expect(run.status, run.stderr).toBe(0)
    expect(run.stdout).toContain('Label: com.x-starter.hub')
    expect(run.stdout).toContain(`Log:   ${run.home}/Library/Logs/x-starter-hub.log`)
    expect(run.stdout).toContain(`Wait until port ${DEFAULT_HTTP_PORT} listens`)
    expect(run.stdout).toContain('<string>com.x-starter.hub</string>')
    expect(run.stdout).toContain('<string>--import</string>')
    expect(run.stdout).toMatch(/<string>file:\/\/.*\/tsx\/dist\/loader\.mjs<\/string>/)
    expect(run.written).toEqual([])
    expect(run.launchctl).toBe(false)
  })

  it('prints the uninstall steps and changes nothing', () => {
    const run = dryRun('--uninstall')
    expect(run.status, run.stderr).toBe(0)
    expect(run.stdout).toContain('launchctl bootout gui/')
    expect(run.written).toEqual([])
    expect(run.launchctl).toBe(false)
  })

  it('refuses an unknown option', () => {
    expect(dryRun('--force').status).toBe(2)
  })

  it('holds no fixed path of node', () => {
    expect(fs.readFileSync(script, 'utf8')).toContain('command -v node')
  })
})
