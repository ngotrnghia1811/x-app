import http from 'node:http'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import * as decoding from 'lib0/decoding'
import * as encoding from 'lib0/encoding'
import WebSocket from 'ws'
import * as syncProtocol from 'y-protocols/sync'
import * as Y from 'yjs'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { startHubServer, type HubServer } from '../src/hub-server'
import { BAD_ROOM_CODE } from '../src/sync-hub'

// A real hub on a free port, with a small Yjs client over a WebSocket.
// The tests run through scripts/dev/cleanenv.sh, and the hub folder is a temp folder.

const NO_HOSTS = { hubHost: null, lanInterface: null }
const MESSAGE_SYNC = 0

let root: string
let dataDir: string
let staticDir: string
let server: HubServer | null
let clients: TestClient[]
let logs: string[]

function startHub(unloadGraceMs = 60_000): Promise<HubServer> {
  return startHubServer({
    httpPort: 0,
    httpsPort: 0,
    bindHost: '127.0.0.1',
    dataDir,
    staticDir,
    tls: null,
    hostSource: NO_HOSTS,
    unloadGraceMs,
    log: (line) => logs.push(line),
  })
}

async function until(read: () => boolean, what: string, timeoutMs = 5000): Promise<void> {
  const end = Date.now() + timeoutMs
  while (!read()) {
    if (Date.now() > end) throw new Error(`Timed out while waiting for ${what}.`)
    await new Promise((resolve) => setTimeout(resolve, 10))
  }
}

class TestClient {
  readonly doc = new Y.Doc()
  readonly socket: WebSocket
  closeCode: number | null = null
  opened = false

  constructor(port: number, room: string, headers: Record<string, string> = {}) {
    this.socket = new WebSocket(`ws://127.0.0.1:${port}/sync/${room}`, { headers })
    this.socket.binaryType = 'nodebuffer'
    this.socket.on('open', () => {
      this.opened = true
      const encoder = encoding.createEncoder()
      encoding.writeVarUint(encoder, MESSAGE_SYNC)
      syncProtocol.writeSyncStep1(encoder, this.doc)
      this.socket.send(encoding.toUint8Array(encoder))
    })
    this.socket.on('message', (data: Buffer) => {
      const decoder = decoding.createDecoder(new Uint8Array(data))
      if (decoding.readVarUint(decoder) !== MESSAGE_SYNC) return
      const encoder = encoding.createEncoder()
      encoding.writeVarUint(encoder, MESSAGE_SYNC)
      syncProtocol.readSyncMessage(decoder, encoder, this.doc, this)
      if (encoding.length(encoder) > 1) this.socket.send(encoding.toUint8Array(encoder))
    })
    this.socket.on('close', (code) => {
      this.closeCode = code
    })
    this.socket.on('error', () => undefined)
    this.doc.on('update', (update: Uint8Array, origin: unknown) => {
      if (origin === this || this.socket.readyState !== WebSocket.OPEN) return
      const encoder = encoding.createEncoder()
      encoding.writeVarUint(encoder, MESSAGE_SYNC)
      syncProtocol.writeUpdate(encoder, update)
      this.socket.send(encoding.toUint8Array(encoder))
    })
  }

  items(): string[] {
    return this.doc.getArray<string>('items').toArray()
  }

  add(text: string): void {
    this.doc.getArray<string>('items').push([text])
  }
}

function connect(port: number, room = 'x-starter', headers: Record<string, string> = {}): TestClient {
  const client = new TestClient(port, room, headers)
  clients.push(client)
  return client
}

function get(port: number, pathname: string, headers: Record<string, string> = {}): Promise<{ status: number; type: string; body: string }> {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, path: pathname, headers }, (res) => {
      let body = ''
      res.setEncoding('utf8')
      res.on('data', (chunk: string) => (body += chunk))
      res.on('end', () => resolve({ status: res.statusCode ?? 0, type: String(res.headers['content-type'] ?? ''), body }))
    })
    req.on('error', reject)
    req.end()
  })
}

beforeEach(() => {
  root = mkdtempSync(path.join(os.tmpdir(), 'x-starter-hub-test-'))
  dataDir = path.join(root, 'data')
  staticDir = path.join(root, 'dist')
  mkdirSync(staticDir)
  writeFileSync(path.join(staticDir, 'index.html'), '<!doctype html><title>app</title>')
  server = null
  clients = []
  logs = []
})

afterEach(async () => {
  for (const client of clients) client.socket.terminate()
  await server?.close()
  rmSync(root, { recursive: true, force: true })
})

describe('sync hub', () => {
  it('passes an item from one device to another', async () => {
    server = await startHub()
    const a = connect(server.httpPort)
    const b = connect(server.httpPort)
    await until(() => a.opened && b.opened, 'both devices to connect')
    a.add('first')
    await until(() => b.items().length === 1, 'the item to reach device B')
    expect(b.items()).toEqual(['first'])
  })

  it('refuses another room name with close code 4400', async () => {
    server = await startHub()
    const client = connect(server.httpPort, 'other')
    await until(() => client.closeCode !== null, 'the close of the socket')
    expect(client.closeCode).toBe(BAD_ROOM_CODE)
    expect(BAD_ROOM_CODE).toBe(4400)
    expect(server.hub.roomLoaded()).toBe(false)
  })

  it('refuses a socket from a page of another site', async () => {
    server = await startHub()
    const status = await new Promise<number>((resolve) => {
      const socket = new WebSocket(`ws://127.0.0.1:${server?.httpPort}/sync/x-starter`, { headers: { Origin: 'http://evil.example' } })
      socket.on('unexpected-response', (_req, res) => resolve(res.statusCode ?? 0))
      socket.on('open', () => resolve(101))
      socket.on('error', () => undefined)
    })
    expect(status).toBe(403)
  })

  it('frees the room after the grace time with no device', async () => {
    server = await startHub(100)
    const a = connect(server.httpPort)
    await until(() => a.opened && server?.hub.roomLoaded() === true, 'the room to load')
    a.socket.close()
    await until(() => server?.hub.roomLoaded() === false, 'the room to leave the memory')
    expect(logs).toContain('room "x-starter" freed after idle')
  })

  it('keeps the room while a device is there', async () => {
    server = await startHub(50)
    const a = connect(server.httpPort)
    const b = connect(server.httpPort)
    await until(() => a.opened && b.opened, 'both devices to connect')
    a.socket.close()
    await until(() => a.closeCode !== null, 'device A to leave')
    await new Promise((resolve) => setTimeout(resolve, 200))
    expect(server.hub.roomLoaded()).toBe(true)
  })

  it('loads the room again with the items after an idle free', async () => {
    server = await startHub(50)
    const a = connect(server.httpPort)
    const b = connect(server.httpPort)
    await until(() => a.opened && b.opened, 'both devices to connect')
    a.add('kept')
    await until(() => b.items().length === 1, 'the item to reach the hub')
    a.socket.close()
    b.socket.close()
    await until(() => server?.hub.roomLoaded() === false, 'the room to leave the memory')
    const c = connect(server.httpPort)
    await until(() => c.items().length === 1, 'the stored item to reach device C')
    expect(c.items()).toEqual(['kept'])
  })

  it('keeps the items after a restart of the hub', async () => {
    server = await startHub()
    const a = connect(server.httpPort)
    const b = connect(server.httpPort)
    await until(() => a.opened && b.opened, 'both devices to connect')
    a.add('one')
    a.add('two')
    await until(() => b.items().length === 2, 'both items to reach the hub')
    await server.close()
    server = await startHub()
    const c = connect(server.httpPort)
    await until(() => c.items().length === 2, 'the stored items to reach device C')
    expect(c.items()).toEqual(['one', 'two'])
  })
})

describe('hub http', () => {
  it('serves the app at / and a 404 for a missing file', async () => {
    server = await startHub()
    const page = await get(server.httpPort, '/')
    expect(page.status).toBe(200)
    expect(page.body).toContain('<title>app</title>')
    expect((await get(server.httpPort, '/missing.js')).status).toBe(404)
    expect((await get(server.httpPort, '/..%2f..%2fpackage.json')).status).toBe(403)
  })

  it('serves the setup page, and no CA file without a certificate', async () => {
    server = await startHub()
    const setup = await get(server.httpPort, '/setup')
    expect(setup.status).toBe(200)
    expect(setup.type).toContain('text/html')
    expect(setup.body).toContain('pnpm cert')
    expect((await get(server.httpPort, '/ca.pem')).status).toBe(404)
  })

  it('refuses a page of another site on the plain port', async () => {
    server = await startHub()
    expect((await get(server.httpPort, '/', { Origin: 'http://evil.example' })).status).toBe(403)
    expect((await get(server.httpPort, '/', { Origin: `http://127.0.0.1:${server.httpPort}` })).status).toBe(200)
  })
})
