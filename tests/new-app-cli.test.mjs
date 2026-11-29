// The command line of "pnpm new-app". It runs the real script, with a temp guideline copy and a temp folder.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { describe, it } from 'node:test'
import { KIT_GUIDELINE, KIT_ROOT } from '../scripts/lib/new-app-run.mjs'
import { git, gitEnv, hashOf, listenOnFreePort, tempFolder } from './helpers.mjs'

const REAL_HASH = hashOf(KIT_GUIDELINE)

const run = (env, ...args) => spawnSync(process.execPath, [path.join(KIT_ROOT, 'scripts', 'new-app.mjs'), ...args], { env, encoding: 'utf8' })

describe('the new-app command', () => {
  it('passes each flag on and prints the block, the row and the next steps', async () => {
    // WHY a table that uses every block below a free port: the command listens on no fixed port then.
    const { block, close } = await listenOnFreePort('127.0.0.1')
    await close()
    const used = []
    for (let b = 17100; b < block; b += 10) used.push(b)
    const guideline = path.join(tempFolder(), 'guideline.md')
    fs.writeFileSync(guideline, fs.readFileSync(KIT_GUIDELINE, 'utf8').replace('| none stated |', `| ${used.join(', ')} |`))
    const dest = path.join(tempFolder(), 'x-demo')
    const env = gitEnv()

    const result = run(env, 'x-demo', '--dest', dest, '--title', 'Demo Pad', '--target', 'Demo', '--guideline', guideline)

    assert.equal(result.status, 0, result.stderr)
    const printed = Number(/^Port block (\d+): hub HTTP \d+, hub HTTPS \d+\.$/m.exec(result.stdout)?.[1])
    assert.ok(printed >= block, result.stdout)
    assert.ok(result.stdout.includes(`Made x-demo ("Demo Pad") in ${dest}\n`), result.stdout)
    assert.ok(result.stdout.includes(`Added a row to the port table of ${guideline}.\n`), result.stdout)
    assert.ok(result.stdout.includes(`Next steps:\n  cd ${dest}\n  pnpm install\n  pnpm run setup`), result.stdout)
    assert.match(fs.readFileSync(guideline, 'utf8'), new RegExp(`^\\| x-demo \\| ${printed + 7} / ${printed + 8} \\| none \\|$`, 'm'))
    assert.equal(fs.readFileSync(path.join(dest, 'README.md'), 'utf8').split('\n')[2], 'x-demo replaces Demo.')
    assert.equal(git(dest, env, 'rev-list', '--count', 'HEAD'), '1')
    assert.equal(hashOf(KIT_GUIDELINE), REAL_HASH)
  })

  it('stops with a message and exit code 1 on a wrong call', () => {
    const folder = tempFolder()
    for (const [args, message] of [
      [[], /give one app name\.\nUsage: pnpm new-app <name>/],
      [['x-a', 'x-b'], /give one app name/],
      [['Notes'], /"Notes" is no app name/],
      [['x-notes', '--dest', folder], /exists already/],
      [['x-notes', '--port', '1'], /Unknown option '--port'/],
      [['x-notes', '--dest'], /argument missing/],
    ]) {
      const result = run(gitEnv(), ...args)
      assert.equal(result.status, 1, args.join(' '))
      assert.match(result.stderr, message)
    }
    assert.equal(hashOf(KIT_GUIDELINE), REAL_HASH)
  })
})
