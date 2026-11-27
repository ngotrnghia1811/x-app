// @ts-check
// Free TCP ports for checks. The skeleton has no fixed port. "pnpm new-app" writes the real port block (Q-A 4.2 T3).
import net from 'node:net'

/**
 * Ask the system for count free ports on host. WHY all open at once: two ports that the system gives one after
 * the other can be the same port. The system gives ports from its ephemeral range, which no port block of an x-app uses.
 * @param {number} count
 * @param {string} [host]
 * @returns {Promise<number[]>}
 */
export async function freePorts(count, host = '127.0.0.1') {
  /** @type {net.Server[]} */
  const servers = []
  try {
    for (let i = 0; i < count; i += 1) {
      const server = net.createServer()
      servers.push(server)
      await new Promise((resolve, reject) => {
        server.once('error', reject)
        server.listen(0, host, () => resolve(undefined))
      })
    }
    return servers.map((server) => {
      const address = server.address()
      if (typeof address !== 'object' || !address) throw new Error('the system gave no port')
      return address.port
    })
  } finally {
    await Promise.all(servers.map((server) => new Promise((resolve) => (server.listening ? server.close(() => resolve(undefined)) : resolve(undefined)))))
  }
}
