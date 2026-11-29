import { execFileSync, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { checkDir, ROOT, waitFor } from '../scripts/lib/check-lib.mjs'
import { shellInput } from '../scripts/lib/install-core.mjs'
import { desktopEntry, installAppImage, linuxPaths } from '../scripts/lib/linux-install.mjs'
import { launchCheck, READY_LINE } from '../scripts/lib/linux-launch.mjs'
import { EXIT_FAIL, EXIT_OFF, installLinux, isMachineOff, parseLinuxArgs } from '../scripts/lib/linux-phases.mjs'
import { fakeRunner, out } from './fake-runner'

// Names of temp folders on the other machine. The fake runner records them. No SSH runs.
const tmp = path.join(os.tmpdir(), 'x-starter-install.abc')
const bundles = path.join(os.tmpdir(), 'x-starter-bundle.abc')
const HEAD = '0123456789abcdef'
const OFF = { code: 255, stderr: 'ssh: connect to host box-a port 22: Operation timed out' }

function answers(change: { off?: string[]; buildFails?: string; launch?: number } = {}) {
  return (host: string, script: string) => {
    if (script.includes('git bundle create')) return out(`HEAD=${HEAD}`, 'PREFIX=', 'CHANGES=0', `FOLDER=${bundles}`)
    if (script.includes('NODE=$(node')) return change.off?.includes(host) ? OFF : out('NODE=v26.1.0', 'PNPM=12.4.1', 'OS=Linux', 'ARCH=x86_64', 'NAME=', `TMP=${tmp}`)
    if (script.includes('git clone')) return out(`HEAD=${HEAD}`)
    if (script.includes('electron-builder')) return host === change.buildFails ? { code: 32, stdout: 'build broke' } : out(`BUILT=${tmp}/src/release/x-starter-0.1.0.AppImage`)
    if (script.includes('linux-install.mjs')) return out('TARGET=~/Applications/x-starter.AppImage', 'BACKUP=none', 'ENTRY=~/.local/share/applications/x-starter.desktop')
    if (script.includes('linux-launch.mjs')) return change.launch ? { code: change.launch, stdout: 'no ready line after 60 s' } : out('LAUNCH=ready', 'DETAIL=the app started')
    return undefined
  }
}

async function install(argv: string[], change: Parameters<typeof answers>[0] = {}) {
  const fake = fakeRunner(answers(change))
  const lines: string[] = []
  const code = await installLinux({ options: parseLinuxArgs(argv), linux: ['box-a', 'box-b'], runner: fake.runner, root: ROOT, log: (line) => lines.push(line) })
  const results = lines.filter((line) => line.startsWith('RESULT '))
  const scripts = (host: string) => fake.calls.filter((call) => call.host === host).map((call) => call.script)
  return { code, lines, results, calls: fake.calls, scripts }
}

describe('install-linux phases with a fake SSH runner', () => {
  it('builds on the Linux machine, installs and checks the start', async () => {
    const run = await install(['--host', 'box-a'])
    expect(run.code).toBe(0)
    expect(run.results).toEqual(['RESULT box-a: PASS - ~/Applications/x-starter.AppImage from commit 0123456'])
    const phases = run.lines.filter((line) => line.includes(' box-a: ') && !line.startsWith('RESULT')).map((line) => /box-a: (.*?) - /.exec(line)?.[1])
    expect(phases).toEqual(['preflight', 'sync', 'build', 'install', 'launch check', 'cleanup'])
    const scripts = run.scripts('box-a')
    expect(scripts[1]).toBe(`copy ${bundles}/source.bundle to ${tmp}/source.bundle`)
    expect(scripts.join('\n')).toContain('electron-builder --linux AppImage --publish never')
    expect(scripts.join('\n')).toContain(`/packages/app/dist/icon-512.png`)
    expect(scripts.join('\n')).toContain(`linux-launch.mjs '~/Applications/x-starter.AppImage' '${tmp}'`)
    expect(scripts.at(-1)).toBe(`rm -rf '${tmp}'`)
    // The build runs there, never here.
    expect(run.scripts('local').join('\n')).not.toContain('electron-builder')
  })

  it('reports a machine that is off as not verified, with its own exit code', async () => {
    const run = await install([], { off: ['box-a'] })
    expect(run.results).toEqual(['RESULT box-a: Not verified (machine off)', 'RESULT box-b: PASS - ~/Applications/x-starter.AppImage from commit 0123456'])
    expect(run.code).toBe(EXIT_OFF)
    expect(run.scripts('box-a')).toHaveLength(1)
  })

  it('gives the failure code when one machine fails and another is off', async () => {
    const run = await install([], { off: ['box-a'], buildFails: 'box-b' })
    expect(run.code).toBe(EXIT_FAIL)
    expect(run.results[1]).toBe('RESULT box-b: FAIL - build: build broke')
    expect(run.scripts('box-b').join('\n')).not.toContain('linux-install.mjs')
    expect(run.scripts('box-b').at(-1)).toBe(`rm -rf '${tmp}'`)
  })

  it('fails when the installed app does not start', async () => {
    const run = await install(['--host', 'box-a'], { launch: 1 })
    expect(run.code).toBe(EXIT_FAIL)
    expect(run.results[0]).toBe('RESULT box-a: FAIL - launch check: no ready line after 60 s')
  })

  it('tells an off machine from a refused login', () => {
    const result = (stderr: string, code = 255) => ({ code, stdout: '', stderr })
    for (const text of ['Operation timed out', 'Connection timed out', 'No route to host', 'Could not resolve hostname box', 'Host is down', 'Stopped after 120 s.']) {
      expect(isMachineOff(result(text)), text).toBe(true)
    }
    for (const text of ['Permission denied (publickey).', 'Host key verification failed.', 'Connection refused']) expect(isMachineOff(result(text)), text).toBe(false)
    expect(isMachineOff(result('timed out', 1))).toBe(false)
  })

  it('sends only scripts that bash can read', async () => {
    const run = await install(['--host', 'box-a'])
    for (const call of run.calls.filter((item) => !item.script.startsWith('copy '))) {
      const check = spawnSync('bash', ['-n', '-s'], { input: shellInput(call.host, call.script), encoding: 'utf8' })
      expect(check.status, `${check.stderr}\n${call.script}`).toBe(0)
    }
  })

  it('runs nothing for --dry-run', async () => {
    const run = await install(['--dry-run'])
    expect(run.code).toBe(0)
    expect(run.calls).toEqual([])
    expect(run.results).toEqual(['RESULT box-a: dry run, nothing changed', 'RESULT box-b: dry run, nothing changed'])
  })

  it('takes Linux machines of machines.json only, and has no --dest', async () => {
    await expect(install(['--host', 'stranger'])).rejects.toThrow('"stranger" is not in machines.json')
    expect(() => parseLinuxArgs(['--dest', 'x'])).toThrow(/Unknown option/)
  })
})

describe('the install on the Linux machine, in a temp home', () => {
  it('writes the AppImage, the icon and the desktop entry, and keeps one backup', () => {
    const root = checkDir('linux-home')
    const home = path.join(root, 'home with space')
    const built = path.join(root, 'built.AppImage')
    const icon = path.join(root, 'icon.png')
    fs.writeFileSync(icon, 'png')
    const paths = linuxPaths(home)
    for (const version of ['v1', 'v2']) {
      fs.writeFileSync(built, version)
      installAppImage(built, icon, home)
    }
    const target = path.join(paths.folder, 'x-starter.AppImage')
    expect(fs.readFileSync(target, 'utf8')).toBe('v2')
    expect(fs.readFileSync(`${target}.previous`, 'utf8')).toBe('v1')
    expect(fs.statSync(target).mode & 0o111).not.toBe(0)
    expect(fs.readFileSync(paths.icon, 'utf8')).toBe('png')
    const entry = fs.readFileSync(paths.entry, 'utf8')
    expect(entry).toContain(`Exec="${target}"`)
    expect(entry).toContain(`Icon=${paths.icon}`)
    expect(paths.entry.endsWith(path.join('.local', 'share', 'applications', 'x-starter.desktop'))).toBe(true)
  })

  it('escapes a program path in the Exec line', () => {
    expect(desktopEntry('/a b/$x/"y"%', 'i')).toContain('Exec="/a b/\\$x/\\"y\\"%%"')
  })

  it('runs as a command with the home folder of the user', () => {
    const root = checkDir('linux-command')
    fs.writeFileSync(path.join(root, 'built.AppImage'), 'v1')
    fs.writeFileSync(path.join(root, 'icon.png'), 'png')
    const home = path.join(root, 'home')
    const output = execFileSync(process.execPath, [path.join(ROOT, 'scripts', 'lib', 'linux-install.mjs'), path.join(root, 'built.AppImage'), path.join(root, 'icon.png')], { env: { ...process.env, HOME: home }, encoding: 'utf8' })
    expect(output).toContain(`TARGET=${path.join(home, 'Applications', 'x-starter.AppImage')}\nBACKUP=none\n`)
  })
})

// A small script takes the place of the app.
describe('the launch check', () => {
  function program(body: string) {
    const work = checkDir('launch')
    const file = path.join(work, 'app')
    fs.writeFileSync(file, `#!/usr/bin/env sh\n${body}\n`, { mode: 0o755 })
    return { work, file }
  }

  it('passes on the ready line with check mode and temp data, then stops the app', async () => {
    const { work, file } = program(`echo "$X_STARTER_CHECK_MODE|$X_STARTER_DATA_DIR|$X_STARTER_HUB_PORT|$$" > "$(dirname "$0")/seen"\necho "${READY_LINE}"\nexec sleep 30`)
    process.env.X_STARTER_LEAK = '1'
    try {
      expect(await launchCheck(file, work)).toEqual({ ready: true, detail: 'the app started and painted its page' })
    } finally {
      delete process.env.X_STARTER_LEAK
    }
    const [mode, data, port, pid] = fs.readFileSync(path.join(work, 'seen'), 'utf8').trim().split('|')
    expect([mode, data]).toEqual(['1', path.join(work, 'launch-data')])
    expect(Number(port)).toBeGreaterThan(0)
    await waitFor(() => { try { process.kill(Number(pid), 0); return true } catch { return false } }, (alive) => !alive, 5000, 'the app is stopped')
  })

  it('fails when the app ends early or never gets ready', async () => {
    const early = program('echo "no display"\nexit 4')
    expect((await launchCheck(early.file, early.work)).detail).toBe('the app ended with code 4 before it was ready. Last lines: no display')
    const silent = program('exec sleep 30')
    expect(await launchCheck(silent.file, silent.work, 300)).toMatchObject({ ready: false, detail: 'no ready line after 0.3 s. Last lines: none' })
  })

  it('waits for the line that the app prints', () => {
    const main = fs.readFileSync(path.join(ROOT, 'packages', 'desktop', 'src', 'main', 'index.ts'), 'utf8')
    expect(main).toContain('x-starter check: presented ${call.reason}')
    expect(READY_LINE).toBe('x-starter check: presented first-show')
  })
})
