import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { checkDir } from '../scripts/lib/check-lib.mjs'
import {
  checkHostName, checkPreflight, copyCommand, createRunner, isWorkFolder, makeSource, mustRun, parseFlags, parseValues, pickHosts, quote, removeFolderScript, shellCommand, shellInput, syncSource,
} from '../scripts/lib/install-core.mjs'
import { fakeRunner, out } from './fake-runner'

const SSH = ['-o', 'BatchMode=yes', '-o', 'ConnectTimeout=10']

describe('SSH commands', () => {
  it('runs this machine with bash and another machine with ssh in batch mode', () => {
    expect(shellCommand('local', 'zsh')).toEqual({ command: 'bash', args: ['-s'] })
    const remote = shellCommand('laptop', 'zsh')
    expect(remote.command).toBe('ssh')
    expect(remote.args.slice(0, 4)).toEqual(SSH)
    expect(remote.args.slice(-2)).toEqual(['laptop', 'zsh -l -s'])
    const copy = copyCommand('box', 'a', 'b')
    expect([copy.command, ...copy.args.slice(1, 5), ...copy.args.slice(-2)]).toEqual(['scp', ...SSH, 'a', 'box:b'])
  })

  it('refuses a name that ssh would read as an option or that holds shell text', () => {
    for (const name of ['-oProxyCommand=run', 'a b', 'a;b', '', '$(x)']) {
      expect(() => checkHostName(name), name).toThrow(/not a valid SSH name/)
      expect(() => shellCommand(name, 'zsh')).toThrow()
      expect(() => copyCommand(name, 'a', 'b')).toThrow()
    }
    // WHY joined: the text of this file holds no address.
    const login = ['owner', 'box-1.local'].join('@')
    expect(checkHostName(login)).toBe(login)
  })

  it('adds the PATH lines on another machine only, and keeps stdin away from the script', () => {
    expect(shellInput('local', 'echo hi')).toBe('{\nset -u\necho hi\n} </dev/null\n')
    expect(shellInput('box', 'echo hi')).toContain('nvm.sh')
  })

  it('quotes a value for the shell', () => {
    expect(execFileSync('bash', ['-c', `printf %s ${quote("it's $HOME `x`")}`], { encoding: 'utf8' })).toBe("it's $HOME `x`")
  })
})

describe('options and machines', () => {
  it('reads the flags of a script and refuses the others', () => {
    expect(parseFlags(['--host', 'a', '--host', 'b', '--dry-run'], ['--host', '--dry-run'])).toMatchObject({ hosts: ['a', 'b'], dryRun: true, restart: false, dest: '' })
    expect(() => parseFlags(['--dest', 'x'], ['--host'])).toThrow(/Unknown option "--dest"/)
    expect(() => parseFlags(['--host'], ['--host'])).toThrow('--host needs a value')
    expect(() => parseFlags(['--host', '--dry-run'], ['--host', '--dry-run'])).toThrow('--host needs a value')
  })

  it('takes the machines of machines.json only', () => {
    expect(pickHosts([], ['local', 'a'])).toEqual(['local', 'a'])
    expect(pickHosts(['a', 'a'], ['local', 'a'])).toEqual(['a'])
    expect(() => pickHosts(['other'], ['local', 'a'])).toThrow('"other" is not in machines.json')
    expect(() => pickHosts([], [])).toThrow('names no machine')
    expect(() => pickHosts([], ['-x'])).toThrow(/not a valid SSH name/)
  })
})

describe('the answers of a machine', () => {
  const info = parseValues('noise\nNODE=v26.1.0\nPNPM=12.4.1\nOS=Darwin\nARCH=arm64\nTMP=/some/T/x-starter-install.Ab12\n')

  it('checks the tools and the system', () => {
    expect(checkPreflight(info, 'Darwin')).toBe('node v26.1.0, pnpm 12.4.1, Darwin arm64')
    expect(() => checkPreflight(info, 'Linux')).toThrow('not Linux')
    expect(() => checkPreflight({ ...info, PNPM: '' }, 'Darwin')).toThrow('pnpm is not on PATH')
    expect(() => checkPreflight({ ...info, TMP: '' }, 'Darwin')).toThrow('temp folder')
  })

  it('removes only a work folder of an install', () => {
    expect(isWorkFolder('/some/T/x-starter-bundle.XXXXXX.q1')).toBe(true)
    for (const folder of ['', '/', '/some/T', '/some/T/x-starter-install.a/../..', 'x-starter-install.a']) {
      expect(() => removeFolderScript(folder), folder).toThrow(/no work folder/)
    }
  })

  it('stops at a failed step with the last lines', async () => {
    const { runner } = fakeRunner(() => ({ code: 3, stderr: 'it broke' }))
    await expect(mustRun(runner, 'local', 'x')).rejects.toThrow('it broke')
  })
})

describe('the real runner on this machine', () => {
  it('gives no X_STARTER_ variable to the shell and survives a program that reads stdin', async () => {
    process.env.X_STARTER_LEAK = '1'
    try {
      const values = await mustRun(createRunner(), 'local', 'cat\necho "LEAK=${X_STARTER_LEAK:-none}"')
      expect(values.LEAK).toBe('none')
    } finally {
      delete process.env.X_STARTER_LEAK
    }
  })

  // A real git bundle in temp folders. No other machine takes part.
  it('builds from the commit only, from a subfolder too', async () => {
    const repo = checkDir('source-repo')
    const email = ['test', 'example.invalid'].join('@')
    const env = { ...process.env, GIT_AUTHOR_NAME: 'test', GIT_AUTHOR_EMAIL: email, GIT_COMMITTER_NAME: 'test', GIT_COMMITTER_EMAIL: email, GIT_CONFIG_GLOBAL: '/dev/null' }
    const git = (...args: string[]) => execFileSync('git', args, { cwd: repo, env, stdio: 'ignore' })
    const app = path.join(repo, 'kit')
    fs.mkdirSync(app)
    fs.writeFileSync(path.join(app, 'file.txt'), 'committed')
    git('init', '-q')
    git('add', '.')
    git('commit', '-q', '-m', 'one')
    fs.writeFileSync(path.join(app, 'file.txt'), 'changed')
    fs.writeFileSync(path.join(app, 'new.txt'), 'new')
    const runner = createRunner()
    const source = await makeSource(runner, app)
    const tmp = checkDir('source-tmp')
    try {
      expect(source).toMatchObject({ prefix: 'kit/', changes: 2 })
      const clone = await syncSource(runner, 'local', source, tmp)
      expect(clone).toBe(`${tmp}/src/kit`)
      expect(fs.readFileSync(path.join(clone, 'file.txt'), 'utf8')).toBe('committed')
      expect(fs.existsSync(path.join(clone, 'new.txt'))).toBe(false)
    } finally {
      await mustRun(runner, 'local', removeFolderScript(source.folder))
    }
    expect(fs.existsSync(source.folder)).toBe(false)
  })

  it('copies the bundle to another machine before the clone', async () => {
    const { runner, calls } = fakeRunner(() => out('HEAD=abc'))
    await syncSource(runner, 'box', { head: 'abc', prefix: '', changes: 0, folder: 'f', bundle: 'f/source.bundle' }, '/t/x-starter-install.a')
    expect(calls[0]).toEqual({ host: 'box', script: 'copy f/source.bundle to /t/x-starter-install.a/source.bundle' })
    expect(calls[1]?.script).toContain("git clone -q '/t/x-starter-install.a/source.bundle'")
    await expect(syncSource(runner, 'box', { head: 'other', prefix: '', changes: 0, folder: 'f', bundle: 'b' }, '/t/x-starter-install.a')).rejects.toThrow('does not match the commit')
  })
})
