import net from 'node:net'
import { describe, expect, it } from 'vitest'
import { freePorts } from '../scripts/lib/ports.mjs'

const listen = (port: number) =>
  new Promise<void>((resolve, reject) => {
    const server = net.createServer()
    server.once('error', reject)
    server.listen(port, '127.0.0.1', () => server.close(() => resolve()))
  })

describe('free ports', () => {
  it('gives two different ports that a server can listen on', async () => {
    const ports = await freePorts(2)
    expect(ports).toHaveLength(2)
    expect(ports[0]).not.toBe(ports[1])
    for (const port of ports) {
      expect(port).toBeGreaterThan(1023)
      expect(port).toBeLessThan(65536)
      await listen(port)
    }
  })

  it('gives a new pair on a second call', async () => {
    const ports = await freePorts(2)
    expect(new Set(ports).size).toBe(2)
    for (const port of ports) await listen(port)
  })
})
