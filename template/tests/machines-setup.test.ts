import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { parseArgs } from 'node:util'
import { describe, expect, it } from 'vitest'
import { checkDir, ROOT } from '../scripts/lib/check-lib.mjs'
import { loadMachines } from '../scripts/lib/machines.mjs'
import { answersFromFlags, askMissing, checkMachines, QUESTIONS, SETUP_OPTIONS } from '../scripts/lib/machines-setup-logic.mjs'

const good = { hubHost: 'hub-box.local', macs: ['laptop', 'desk'], linux: ['tower'], lanInterface: 'lan0' }
const flags = ['--hub-host', 'hub-box.local', '--mac', 'laptop', '--mac', 'desk', '--linux', 'tower', '--lan-interface', 'lan0']
const fromArgs = (args: string[]) => answersFromFlags(parseArgs({ args, options: SETUP_OPTIONS }).values)

describe('setup flags', () => {
  it('turns the flags into the machines, with a flag for each machine', () => {
    expect(checkMachines(fromArgs(flags))).toEqual(good)
  })

  it('trims each value and gives empty lists for no machines', () => {
    expect(checkMachines(fromArgs(['--hub-host', ' hub-box.local ', '--lan-interface', 'lan0 ']))).toEqual({ ...good, macs: [], linux: [] })
  })

  it('names the flag of a missing field', () => {
    expect(() => checkMachines(fromArgs(['--lan-interface', 'lan0']))).toThrow('Give --hub-host')
    expect(() => checkMachines(fromArgs(['--hub-host', 'hub-box.local']))).toThrow('Give --lan-interface')
    expect(() => checkMachines(fromArgs(['--hub-host', '  ', '--lan-interface', 'lan0']))).toThrow('Give --hub-host')
  })

  it('refuses the placeholders of the example file and an empty name', () => {
    expect(() => checkMachines({ ...good, hubHost: '<hub-host>.local' })).toThrow('still holds the placeholder')
    expect(() => checkMachines({ ...good, macs: ['<ssh-name>'] })).toThrow('placeholder <ssh-name> in the field "macs[0]"')
    expect(() => checkMachines({ ...good, lanInterface: '<lan-interface>' })).toThrow('still holds the placeholder')
    expect(() => checkMachines({ ...good, linux: [''] })).toThrow('no text in the field "linux[0]"')
  })

  it('refuses an unknown flag', () => {
    expect(() => fromArgs(['--host', 'hub-box.local'])).toThrow('Unknown option')
  })
})

describe('setup questions', () => {
  const answerWith = async (given: Parameters<typeof askMissing>[0], replies: string[]) => {
    const asked: string[] = []
    const answers = await askMissing(given, async (prompt) => {
      asked.push(prompt)
      return replies.shift() ?? ''
    })
    return { asked, answers }
  }

  it('asks one question for each field and splits the lists', async () => {
    const { asked, answers } = await answerWith({}, [' hub-box.local ', 'laptop, desk', ' tower ', 'lan0'])
    expect(asked).toEqual(QUESTIONS.map(([, prompt]) => prompt))
    expect(checkMachines(answers)).toEqual(good)
  })

  it('takes an empty answer as no machines', async () => {
    const { answers } = await answerWith({}, ['hub-box.local', '', '  ', 'lan0'])
    expect(checkMachines(answers)).toEqual({ ...good, macs: [], linux: [] })
  })

  it('asks only the fields that no flag gives', async () => {
    const { asked, answers } = await answerWith({ hubHost: 'hub-box.local', macs: [] }, ['tower', 'lan0'])
    expect(asked).toEqual(QUESTIONS.slice(2).map(([, prompt]) => prompt))
    expect(answers).toEqual({ ...good, macs: [] })
  })

  it('shows no example that looks like a real host', () => {
    for (const [, prompt] of QUESTIONS) expect(prompt.replace(/<[^>]*>(\.local)?/g, '')).not.toMatch(/\.local|\d/)
  })
})

describe('the setup script', () => {
  // WHY a copy of scripts/: setup writes machines.json at the root of its own repo. The copy keeps the real root clean.
  function repo() {
    const root = checkDir('machines-setup')
    fs.cpSync(path.join(ROOT, 'scripts'), path.join(root, 'scripts'), { recursive: true })
    const run = (...args: string[]) => spawnSync(process.execPath, [path.join(root, 'scripts', 'machines-setup.mjs'), ...args], { input: '', encoding: 'utf8' })
    return { file: path.join(root, 'machines.json'), run }
  }

  it('is the setup script of package.json', () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'))
    expect(pkg.scripts.machines).toBe('node scripts/machines-setup.mjs')
  })

  it('writes a machines file that the other scripts load', () => {
    const { file, run } = repo()
    const result = run(...flags, '--yes')
    expect(result.status, result.stderr).toBe(0)
    expect(loadMachines(file)).toEqual(good)
  })

  it('keeps an old file unless --force is there', () => {
    const { file, run } = repo()
    fs.writeFileSync(file, 'old')
    const refused = run(...flags, '--yes')
    expect(refused.status).toBe(1)
    expect(refused.stderr).toContain('machines.json exists already. Add --force')
    expect(fs.readFileSync(file, 'utf8')).toBe('old')
    expect(run(...flags, '--yes', '--force').status).toBe(0)
    expect(loadMachines(file)).toEqual(good)
  })

  it('writes nothing for a bad value', () => {
    const { file, run } = repo()
    const result = run('--hub-host', '<hub-host>.local', '--lan-interface', 'lan0', '--yes')
    expect(result.status).toBe(1)
    expect(result.stderr).toContain('placeholder')
    expect(fs.existsSync(file)).toBe(false)
  })

  it('asks nothing when there is no terminal', () => {
    const { file, run } = repo()
    const result = run(...flags)
    expect(result.status).toBe(1)
    expect(result.stderr).toContain('no terminal for the questions')
    expect(fs.existsSync(file)).toBe(false)
  })
})
