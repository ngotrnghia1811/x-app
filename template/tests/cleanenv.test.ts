import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { ROOT } from '../scripts/lib/check-lib.mjs'

const script = path.join(ROOT, 'scripts', 'dev', 'cleanenv.sh')

describe('cleanenv.sh', () => {
  it('unsets every X_STARTER_ variable and points the test paths into a new temp folder', () => {
    const env = { ...process.env, X_STARTER_DATA_DIR: '/nowhere/real', X_STARTER_ANY: 'leak' }
    const out = execFileSync(script, [process.execPath, '-e', 'console.log(JSON.stringify(Object.fromEntries(Object.entries(process.env).filter(([k]) => k.startsWith("X_STARTER_")))))'], { env, encoding: 'utf8' })
    const seen = JSON.parse(out) as Record<string, string>
    expect(Object.keys(seen).sort()).toEqual(['X_STARTER_CHECK_DIR', 'X_STARTER_DATA_DIR'])
    const temps = [os.tmpdir(), fs.realpathSync(os.tmpdir())].map((dir) => dir.replace(/\/$/, '') + path.sep)
    for (const value of Object.values(seen)) expect(temps.some((temp) => value.startsWith(temp)), value).toBe(true)
    // WHY: the trap removes the temp folder when the command ends.
    expect(fs.existsSync(path.dirname(seen.X_STARTER_DATA_DIR ?? ''))).toBe(false)
  })

  it('gives the exit code of the command', () => {
    let status = 0
    try {
      execFileSync(script, ['sh', '-c', 'exit 3'], { stdio: 'ignore' })
    } catch (err) {
      status = (err as { status?: number }).status ?? -1
    }
    expect(status).toBe(3)
  })
})
