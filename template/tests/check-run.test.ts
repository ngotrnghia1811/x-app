import { describe, expect, it } from 'vitest'
import { appEnv, step } from '../scripts/lib/check-run.mjs'

describe('child env', () => {
  it('drops every inherited X_STARTER_ variable and ELECTRON_RUN_AS_NODE', () => {
    process.env.X_STARTER_LEAK = '1'
    process.env.ELECTRON_RUN_AS_NODE = '1'
    try {
      const env = appEnv({ X_STARTER_HUB_PORT: '1234' })
      expect(env.X_STARTER_LEAK).toBeUndefined()
      expect(env.ELECTRON_RUN_AS_NODE).toBeUndefined()
      expect(env.X_STARTER_HUB_PORT).toBe('1234')
      expect(env.PATH).toBe(process.env.PATH)
    } finally {
      delete process.env.X_STARTER_LEAK
      delete process.env.ELECTRON_RUN_AS_NODE
    }
  })
})

describe('step', () => {
  it('reports PASS with the detail, or FAIL with the first line of the error', async () => {
    const rows: string[] = []
    const reporter = { report: (status: string, name: string, detail: string) => void rows.push(`${status} ${name} - ${detail}`), finish: () => 0 as const }
    expect(await step(reporter, 'good', async () => 'fine')).toBe(true)
    expect(await step(reporter, 'bad', async () => {
      throw new Error('broke\nstack line')
    })).toBe(false)
    expect(rows).toEqual(['PASS good - fine', 'FAIL bad - broke'])
  })
})
