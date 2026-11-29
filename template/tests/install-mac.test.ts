import { spawn, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { DEFAULT_HTTP_PORT, DEFAULT_HTTPS_PORT } from '../packages/hub/src/config'
import { checkDir, ROOT, waitFor } from '../scripts/lib/check-lib.mjs'
import { createRunner, mustRun, parseValues, shellInput } from '../scripts/lib/install-core.mjs'
import { APP_ID, hubListenScript, installMac, isHubHost, parseMacArgs, quitScript, readHubPorts, runningScript, startScript } from '../scripts/lib/mac-phases.mjs'
import { fakeRunner, out } from './fake-runner'

// Names of temp folders. The fake runner records them and writes nothing.
const tmp = path.join(os.tmpdir(), 'x-starter-install.abc')
const bundles = path.join(os.tmpdir(), 'x-starter-bundle.abc')
const dest = path.join(os.tmpdir(), 'x-starter-test-dest')
const HEAD = '0123456789abcdef'
// WHY: a Mac has both shells. Another system can lack zsh.
const SHELLS = process.platform === 'darwin' ? ['bash', 'zsh'] : ['bash']

// The answers of a healthy Mac. A test replaces the answer of one step.
function answers(change: { name?: string; pids?: string; hub?: string; buildFails?: string } = {}) {
  let folder = ''
  return (host: string, script: string) => {
    if (script.includes('git bundle create')) return out(`HEAD=${HEAD}`, 'PREFIX=', 'CHANGES=2', `FOLDER=${bundles}`)
    if (script.includes('NODE=$(node')) return out('NODE=v26.1.0', 'PNPM=12.4.1', 'OS=Darwin', 'ARCH=arm64', `NAME=${change.name ?? 'Hub-Box'}`, `TMP=${tmp}`)
    if (script.includes('git clone')) return out(`HEAD=${HEAD}`)
    if (script.includes('electron-builder')) return host === change.buildFails ? { code: 32, stdout: 'build broke' } : out(`BUILT=${tmp}/src/release/mac-arm64/x-starter.app`, `ID=${APP_ID}`)
    if (script.includes('PIDS=')) return out(`PIDS=${change.pids ?? ''}`)
    if (script.includes('kill -TERM')) return out('QUIT=yes')
    if (script.includes('bundle-install.mjs')) {
      folder = /bundle-install\.mjs '[^']*' '([^']*)'/.exec(script)?.[1] ?? ''
      return out(`TARGET=${folder}/x-starter.app`, `BACKUP=${folder}/x-starter.app.previous`, `ID=${APP_ID}`)
    }
    if (script.includes('open -g')) return out('STARTED=yes')
    if (script.includes('HUB=')) return out(`HUB=${change.hub ?? 'yes'}`)
    return undefined
  }
}

// Every run names a temp --dest. "real" runs the phases of an install with no --dest, still into the temp folder.
async function install(argv: string[], change: Parameters<typeof answers>[0] = {}, real = false) {
  const fake = fakeRunner(answers(change))
  const lines: string[] = []
  // WHY: parseMacArgs refuses --dest with --restart (tested above). The fake runner needs both, so the helper sets restart after the parse.
  const options = parseMacArgs(['--dest', dest, ...argv.filter((flag) => flag !== '--restart')])
  options.restart = argv.includes('--restart')
  if (real) options.test = false
  const code = await installMac({ options, macs: ['laptop'], hubHost: 'hub-box.local', runner: fake.runner, root: ROOT, ports: [4100, 4101], log: (line) => lines.push(line) })
  const results = lines.filter((line) => line.startsWith('RESULT '))
  const scripts = (host: string) => fake.calls.filter((call) => call.host === host).map((call) => call.script)
  return { code, lines, results, calls: fake.calls, scripts }
}

const ran = (scripts: string[], part: string) => scripts.some((script) => script.includes(part))

describe('install-mac options', () => {
  it('installs into the Applications folder, or into --dest as a test install', () => {
    expect(parseMacArgs([])).toMatchObject({ hosts: [], dest: '/Applications', test: false, restart: false, dryRun: false })
    expect(parseMacArgs(['--dest', 'somewhere', '--host', 'laptop'])).toMatchObject({ dest: path.resolve('somewhere'), test: true, restart: false, hosts: ['laptop'] })
    expect(parseMacArgs(['--restart'])).toMatchObject({ dest: '/Applications', test: false, restart: true })
    expect(() => parseMacArgs(['--force'])).toThrow(/Unknown option/)
  })

  it('refuses --dest together with --restart, because a started test app would use the real data (Q-A 9.2)', () => {
    expect(() => parseMacArgs(['--dest', 'somewhere', '--restart'])).toThrow(/not both/)
    expect(() => parseMacArgs(['--restart', '--dest', 'somewhere'])).toThrow(/real data/)
  })

  it('reads the hub ports from the config of the hub', () => {
    const config = fs.readFileSync(path.join(ROOT, 'packages', 'hub', 'src', 'config.ts'), 'utf8')
    expect(readHubPorts(config)).toEqual({ http: DEFAULT_HTTP_PORT, https: DEFAULT_HTTPS_PORT })
    expect(() => readHubPorts('')).toThrow('PORT_BLOCK')
  })

  it('knows the hub host by its name', () => {
    expect(isHubHost('Hub-Box', 'hub-box.local')).toBe(true)
    expect(isHubHost('laptop', 'hub-box.local')).toBe(false)
    expect(isHubHost('', '.local')).toBe(false)
  })

  it('expects the app id of the desktop package', () => {
    expect(JSON.parse(fs.readFileSync(path.join(ROOT, 'packages', 'desktop', 'package.json'), 'utf8')).build.appId).toBe(APP_ID)
  })
})

describe('install-mac phases with a fake runner', () => {
  it('runs every phase on this Mac and on the other Mac, with one RESULT line each', async () => {
    const run = await install([])
    expect(run.code).toBe(0)
    expect(run.results).toEqual([
      `RESULT local: PASS - ${dest}/x-starter.app from commit 0123456`,
      `RESULT laptop: PASS - ${dest}/x-starter.app from commit 0123456`,
    ])
    expect(run.lines[0]).toContain('The working tree has changes. They are not in this build.')
    const phases = run.lines.filter((line) => line.includes(' laptop: ') && !line.startsWith('RESULT')).map((line) => /laptop: (.*?) - /.exec(line)?.[1])
    expect(phases).toEqual(['preflight', 'sync', 'build', 'running check', 'install', 'TLS copy', 'start', 'hub-listens check', 'cleanup'])
    // The bundle goes to the other Mac only.
    expect(ran(run.scripts('laptop'), `copy ${bundles}/source.bundle`)).toBe(true)
    expect(ran(run.scripts('local'), 'copy ')).toBe(false)
    // Each machine removes its temp folder.
    expect(ran(run.scripts('laptop'), `rm -rf '${tmp}'`)).toBe(true)
  })

  it('writes only into --dest, starts nothing and checks no hub', async () => {
    const run = await install(['--host', 'local'])
    expect(run.calls.map((call) => call.script).join('\n')).not.toContain('/Applications')
    expect(ran(run.scripts('local'), `'${dest}' 'x-starter.app'`)).toBe(true)
    expect(ran(run.scripts('local'), 'open -g')).toBe(false)
    expect(ran(run.scripts('local'), 'HUB=')).toBe(false)
    expect(ran(run.scripts('laptop'), 'NODE')).toBe(false)
  })

  it('leaves a running app alone without --restart', async () => {
    const run = await install(['--host', 'local'], { pids: '41 42 ' })
    expect(run.code).toBe(1)
    expect(run.results).toEqual(['RESULT local: SKIP - not installed, the app runs'])
    expect(ran(run.scripts('local'), 'bundle-install.mjs')).toBe(false)
    expect(ran(run.scripts('local'), 'kill -TERM')).toBe(false)
    expect(ran(run.scripts('local'), `rm -rf '${tmp}'`)).toBe(true)
  })

  it('quits the running app with --restart, installs, then starts it without the focus', async () => {
    const run = await install(['--host', 'local', '--restart'], { pids: '41 42 ' }, true)
    expect(run.code).toBe(0)
    const scripts = run.scripts('local')
    const at = (part: string) => scripts.findIndex((script) => script.includes(part))
    expect(at('kill -TERM 41 42')).toBeGreaterThan(-1)
    expect(at('bundle-install.mjs')).toBeGreaterThan(at('kill -TERM'))
    expect(at(`open -g '${dest}/x-starter.app' --args --no-focus`)).toBeGreaterThan(at('bundle-install.mjs'))
    expect(at('nc -z 127.0.0.1 4100')).toBeGreaterThan(at('open -g'))
    expect(scripts[at('nc -z')]).toContain('nc -z 127.0.0.1 4101')
  })

  it('fails on the hub host when no hub listens', async () => {
    const run = await install(['--host', 'local'], { hub: 'no' }, true)
    expect(run.code).toBe(1)
    expect(run.results[0]).toMatch(/^RESULT local: FAIL - hub-listens check: no hub on port 4100 and 4101 after 20 s/)
  })

  it('skips the hub check on a Mac that is not the hub host', async () => {
    const run = await install(['--host', 'laptop'], { name: 'Other-Box' }, true)
    expect(run.code).toBe(0)
    expect(ran(run.scripts('laptop'), 'HUB=')).toBe(false)
    expect(run.lines.find((line) => line.includes('hub-listens check'))).toMatch(/^SKIP laptop: .*not the hub host/)
  })

  it('goes on to the next Mac after a failed build, and cleans up', async () => {
    const run = await install([], { buildFails: 'local' })
    expect(run.code).toBe(1)
    expect(run.results[0]).toBe('RESULT local: FAIL - build: build broke')
    expect(run.results[1]).toMatch(/^RESULT laptop: PASS/)
    expect(ran(run.scripts('local'), 'bundle-install.mjs')).toBe(false)
    expect(ran(run.scripts('local'), `rm -rf '${tmp}'`)).toBe(true)
  })

  it('gives each Mac a RESULT line when the commit cannot be bundled', async () => {
    const fake = fakeRunner(() => ({ code: 13, stderr: 'bundle failed' }))
    const lines: string[] = []
    const code = await installMac({ options: parseMacArgs(['--dest', dest]), macs: ['laptop'], hubHost: 'hub-box.local', runner: fake.runner, root: ROOT, ports: [4100], log: (line) => lines.push(line) })
    expect(code).toBe(1)
    expect(lines).toEqual(['RESULT local: FAIL - source: bundle failed', 'RESULT laptop: FAIL - source: bundle failed'])
    expect(fake.calls).toHaveLength(1)
  })

  it('runs nothing for --dry-run', async () => {
    const run = await install(['--dry-run'])
    expect(run.code).toBe(0)
    expect(run.calls).toEqual([])
    expect(run.results).toEqual(['RESULT local: dry run, nothing changed', 'RESULT laptop: dry run, nothing changed'])
  })

  it('refuses a machine that machines.json does not name', async () => {
    await expect(install(['--host', 'stranger'])).rejects.toThrow('"stranger" is not in machines.json')
  })
})

// The shell lines of the steps, on this Mac, with processes and servers of the test only.
describe('the shell lines of a step', () => {
  it('finds the app by its program file and quits it', async () => {
    const program = path.join(checkDir('running'), 'x-starter.app', 'Contents', 'MacOS', 'x-starter')
    fs.mkdirSync(path.dirname(program), { recursive: true })
    fs.symlinkSync(process.execPath, program)
    const child = spawn(program, ['-e', 'console.log("up"); setInterval(() => {}, 1000)'], { stdio: ['ignore', 'pipe', 'ignore'] })
    try {
      await new Promise((resolve) => child.stdout.once('data', resolve))
      const runner = createRunner()
      expect((await mustRun(runner, 'local', runningScript(program))).PIDS?.trim()).toBe(String(child.pid))
      expect((await mustRun(runner, 'local', runningScript(`${program}-other`))).PIDS).toBe('')
      for (const shell of SHELLS) {
        const found = spawnSync(shell, ['-s'], { input: shellInput('local', runningScript(program)), encoding: 'utf8' })
        expect(parseValues(found.stdout).PIDS?.trim(), `${shell} ${found.stderr}`).toBe(String(child.pid))
      }
      expect((await mustRun(runner, 'local', quitScript([child.pid ?? 0]))).QUIT).toBe('yes')
      await waitFor(() => child.exitCode !== null || child.signalCode !== null, Boolean, 5000, 'the child ends')
    } finally {
      child.kill('SIGKILL')
    }
  })

  it('sees a listening port', async () => {
    const server = net.createServer()
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()))
    try {
      const { port } = server.address() as net.AddressInfo
      expect((await mustRun(createRunner(), 'local', hubListenScript([port]))).HUB).toBe('yes')
    } finally {
      server.close()
    }
  })

  // A fake "open" writes what it got. The real one never runs.
  it('starts the app with both quiet switches and no X_STARTER_ variable', () => {
    for (const shell of SHELLS) {
      const tools = checkDir('open')
      fs.writeFileSync(path.join(tools, 'open'), `#!/usr/bin/env sh\necho "$@" > '${tools}/args'\nenv > '${tools}/env'\n`, { mode: 0o755 })
      const env = { ...process.env, PATH: `${tools}${path.delimiter}${process.env.PATH}`, X_STARTER_LEAK: 'a b', X_STARTER_CHECK_MODE: '1', KEPT: 'yes' }
      const run = spawnSync(shell, ['-s'], { input: shellInput('local', startScript('/a/x-starter.app')), env, encoding: 'utf8' })
      expect(run.stdout, `${shell} ${run.stderr}`).toContain('STARTED=yes')
      expect(fs.readFileSync(path.join(tools, 'args'), 'utf8')).toBe('-g /a/x-starter.app --args --no-focus\n')
      const seen = fs.readFileSync(path.join(tools, 'env'), 'utf8')
      expect(seen).toContain('KEPT=yes')
      expect(seen).not.toContain('X_STARTER_')
    }
  })

  // A Mac over SSH runs the steps in zsh, this Mac in bash.
  it('sends only scripts that both shells can read', async () => {
    const run = await install(['--restart'], { pids: '41 ' }, true)
    const scripts = run.calls.filter((call) => !call.script.startsWith('copy '))
    expect(scripts.length).toBeGreaterThan(10)
    for (const shell of SHELLS) {
      for (const call of scripts) {
        const check = spawnSync(shell, ['-n', '-s'], { input: shellInput(call.host, call.script), encoding: 'utf8' })
        expect(check.status, `${shell}: ${check.stderr}\n${call.script}`).toBe(0)
      }
    }
  })
})
