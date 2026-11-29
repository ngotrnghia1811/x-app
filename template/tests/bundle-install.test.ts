import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { installApp } from '../scripts/lib/bundle-install.mjs'
import { checkDir, ROOT } from '../scripts/lib/check-lib.mjs'

// Every install of these tests goes into a new temp folder.
function fixture() {
  const root = checkDir('install')
  const built = path.join(root, 'built.app')
  const dest = path.join(root, 'dest')
  const target = path.join(dest, 'x-starter.app')
  fs.mkdirSync(built)
  const build = (version: string) => fs.writeFileSync(path.join(built, 'version'), version)
  const versionOf = (folder: string) => (fs.existsSync(folder) ? fs.readFileSync(path.join(folder, 'version'), 'utf8') : 'none')
  const ops = {
    copy: (from: string, to: string) => fs.cpSync(from, to, { recursive: true }),
    rename: (from: string, to: string) => fs.renameSync(from, to),
  }
  const install = (version: string, change: Partial<typeof ops> = {}) => {
    build(version)
    return installApp(built, dest, 'x-starter.app', { ...ops, ...change })
  }
  // The versions of the app and of its backup, then every name in the folder.
  const holds = () => [versionOf(target), versionOf(`${target}.previous`), fs.readdirSync(dest).sort().join(' ')]
  // A rename that fails for one source name.
  const failMoveOf = (ending: string) => ({
    rename: (from: string, to: string) => {
      if (from.endsWith(ending)) throw new Error(`move of ${ending} failed`)
      fs.renameSync(from, to)
    },
  })
  return { built, dest, target, install, holds, failMoveOf, ops }
}

const BOTH = 'x-starter.app x-starter.app.previous'

describe('install with one backup', () => {
  it('installs a first app with no backup', () => {
    const { install, holds, target } = fixture()
    expect(install('v1')).toEqual({ target, backup: 'none' })
    expect(holds()).toEqual(['v1', 'none', 'x-starter.app'])
  })

  it('keeps exactly one backup, the app before this one', () => {
    const { install, holds, target } = fixture()
    install('v1')
    expect(install('v2').backup).toBe(`${target}.previous`)
    expect(holds()).toEqual(['v2', 'v1', BOTH])
    install('v3')
    expect(holds()).toEqual(['v3', 'v2', BOTH])
  })

  it('removes the older backup only after the new app is in place', () => {
    const { install, target, ops } = fixture()
    install('v1')
    install('v2')
    const seen: string[] = []
    install('v3', {
      rename: (from: string, to: string) => {
        ops.rename(from, to)
        if (fs.existsSync(`${target}.previous`)) seen.push(fs.readdirSync(path.dirname(target)).filter((name) => name.includes('previous')).join(' '))
      },
    })
    // After the new backup and after the final move, the older backup still waits aside.
    expect(seen.slice(-2)).toEqual(['x-starter.app.previous x-starter.app.previous.older', 'x-starter.app.previous x-starter.app.previous.older'])
  })

  it('puts the old app and the older backup back when the final move fails', () => {
    const { install, holds, failMoveOf } = fixture()
    install('v1')
    install('v2')
    expect(() => install('v3', failMoveOf('.installing'))).toThrow('move of .installing failed')
    expect(holds()).toEqual(['v2', 'v1', BOTH])
  })

  it('keeps the old app and the older backup when the new backup fails', () => {
    const { install, holds, failMoveOf } = fixture()
    install('v1')
    install('v2')
    expect(() => install('v3', failMoveOf('x-starter.app'))).toThrow('move of x-starter.app failed')
    expect(holds()).toEqual(['v2', 'v1', BOTH])
  })

  it('changes nothing when the copy fails', () => {
    const { install, holds } = fixture()
    install('v1')
    install('v2')
    const copy = (_from: string, to: string) => {
      fs.mkdirSync(to)
      throw new Error('disk full')
    }
    expect(() => install('v3', { copy })).toThrow('disk full')
    expect(holds()).toEqual(['v2', 'v1', BOTH])
  })

  it('repairs the folder after a run that stopped half way', () => {
    const { install, holds, target } = fixture()
    install('v1')
    install('v2')
    // The only backup waits aside, and a half copy is left.
    fs.renameSync(`${target}.previous`, `${target}.previous.older`)
    fs.mkdirSync(`${target}.installing`)
    expect(() => install('v3', { copy: () => { throw new Error('stop') } })).toThrow('stop')
    expect(holds()).toEqual(['v2', 'v1', BOTH])
  })

  // The command that the install scripts run on the target machine.
  it('runs as a command, also from a folder behind a link', () => {
    const { built, dest, target } = fixture()
    fs.writeFileSync(path.join(built, 'version'), 'v1')
    const link = path.join(checkDir('install-link'), 'lib')
    fs.symlinkSync(path.join(ROOT, 'scripts', 'lib'), link)
    const output = execFileSync(process.execPath, [path.join(link, 'bundle-install.mjs'), built, dest, 'x-starter.app'], { encoding: 'utf8' })
    expect(output).toBe(`TARGET=${target}\nBACKUP=none\n`)
    expect(fs.readFileSync(path.join(target, 'version'), 'utf8')).toBe('v1')
  })
})
