// Shared parts of the tests that touch files, ports and git. Every folder is new and lies in the temp folder of the system.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { after } from 'node:test'

/** @type {string[]} */
const made = []
after(() => made.forEach((folder) => fs.rmSync(folder, { recursive: true, force: true })))

/** A new temp folder. The test file removes it at its end. */
export function tempFolder() {
  const folder = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'x-app-kit-test-')))
  made.push(folder)
  return folder
}

export const hashOf = (file) => createHash('sha256').update(fs.readFileSync(file)).digest('hex')

/**
 * The env of a git run that reads no git config of the user. With no identity, git has no user name and no email.
 * @param {{ name: string, email: string }} [identity]
 */
export function gitEnv(identity) {
  const home = tempFolder()
  const config = path.join(home, 'gitconfig')
  fs.writeFileSync(config, identity ? `[user]\n\tname = ${identity.name}\n\temail = ${identity.email}\n` : '')
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('GIT_')))
  return { ...env, HOME: home, XDG_CONFIG_HOME: home, GIT_CONFIG_GLOBAL: config, GIT_CONFIG_NOSYSTEM: '1' }
}

/** @param {string} folder @param {Record<string, string | undefined>} env @param {string[]} args */
export const git = (folder, env, ...args) => execFileSync('git', args, { cwd: folder, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()

/** A server that listens on a free port of the host. WHY below 65500: the block of the port and the next ones must exist. */
export async function listenOnFreePort(host) {
  for (;;) {
    const server = net.createServer()
    await new Promise((resolve, reject) => server.once('error', reject).listen(0, host, resolve))
    const port = server.address().port
    const close = () => new Promise((resolve) => server.close(resolve))
    if (port < 65500) return { port, block: port - (port % 10), close }
    await close()
  }
}

/** Every file below a folder, as a path from that folder. The .git folder is left out. */
export function filesOf(folder, below = '') {
  return fs.readdirSync(path.join(folder, below), { withFileTypes: true }).flatMap((entry) => {
    const name = path.join(below, entry.name)
    if (entry.name === '.git') return []
    return entry.isDirectory() ? filesOf(folder, name) : [name]
  })
}
