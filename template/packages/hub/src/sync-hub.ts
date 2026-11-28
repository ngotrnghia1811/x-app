import type { IncomingMessage, Server as HttpServer } from 'node:http'
import type { Server as HttpsServer } from 'node:https'
import type { Duplex } from 'node:stream'
import * as decoding from 'lib0/decoding'
import * as encoding from 'lib0/encoding'
import WebSocket, { WebSocketServer } from 'ws'
import * as awarenessProtocol from 'y-protocols/awareness'
import * as syncProtocol from 'y-protocols/sync'
import * as Y from 'yjs'
import { DEFAULT_UNLOAD_GRACE_MS } from './config'
import { ROOM_NAME, isRoomName } from './room-name'
import { RoomStore } from './room-store'

// The sync hub: the one Yjs room "x-starter" over a WebSocket.
// Adapted from x-habit packages/hub/src/sync-hub.ts, with the idle unload of x-pdf packages/hub/src/sync-hub.ts.
//
// - The socket of the room is /sync/x-starter. The messages are the ones of y-websocket:
//   sync (0), awareness (1), and query awareness (3).
// - The hub only passes the awareness on and never stores it.
// - The room loads from disk when the first device joins.
//   It leaves the memory after the grace time with no device (guideline 4.2).

const MESSAGE_SYNC = 0
const MESSAGE_AWARENESS = 1
const MESSAGE_QUERY_AWARENESS = 3

// WHY 4400: y-websocket does not reconnect after a code in 4400-4499, so a device stops asking for a bad room.
export const BAD_ROOM_CODE = 4400

const LOAD_ORIGIN = Symbol('hub-load')

export type OriginCheck = (origin: string | undefined) => boolean

export interface HubOptions {
  dataDir: string
  allowOrigin: OriginCheck
  // The time from a change to the write of the room file.
  saveDelayMs?: number
  // The time with no device before the room leaves the memory.
  unloadGraceMs?: number
  log?: (line: string) => void
}

export interface Hub {
  // Adds the /sync/<room> socket to a server.
  attach(server: HttpServer | HttpsServer): void
  // The path of the room file.
  roomFile: string
  // True while the room is in the memory.
  roomLoaded(): boolean
  close(): Promise<void>
}

interface Connection {
  socket: WebSocket
  clientIds: Set<number>
}

interface Room {
  doc: Y.Doc
  awareness: awarenessProtocol.Awareness
  connections: Set<Connection>
  dirty: boolean
  saveTimer: ReturnType<typeof setTimeout> | null
  unloadTimer: ReturnType<typeof setTimeout> | null
  // Set while the room writes its file before it leaves the memory.
  unloading: Promise<void> | null
  closed: boolean
}

function toBytes(data: WebSocket.RawData): Uint8Array {
  if (Buffer.isBuffer(data)) return new Uint8Array(data.buffer, data.byteOffset, data.byteLength)
  if (Array.isArray(data)) return new Uint8Array(Buffer.concat(data))
  return new Uint8Array(data)
}

function sendRaw(socket: WebSocket, bytes: Uint8Array): void {
  if (socket.readyState === WebSocket.OPEN) socket.send(bytes)
}

function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

export async function createHub(options: HubOptions): Promise<Hub> {
  const log = options.log ?? ((line: string) => console.log(`[hub] ${line}`))
  const saveDelayMs = options.saveDelayMs ?? 1000
  const unloadGraceMs = options.unloadGraceMs ?? DEFAULT_UNLOAD_GRACE_MS
  const store = new RoomStore(options.dataDir)
  const servers: WebSocketServer[] = []
  let room: Room | null = null
  let loading: Promise<Room | null> | null = null
  let closing = false

  function broadcast(target: Room, bytes: Uint8Array, except: unknown): void {
    for (const connection of target.connections) if (connection !== except) sendRaw(connection.socket, bytes)
  }

  function awarenessMessage(target: Room, clientIds: number[]): Uint8Array {
    const encoder = encoding.createEncoder()
    encoding.writeVarUint(encoder, MESSAGE_AWARENESS)
    encoding.writeVarUint8Array(encoder, awarenessProtocol.encodeAwarenessUpdate(target.awareness, clientIds))
    return encoding.toUint8Array(encoder)
  }

  function save(target: Room): Promise<void> {
    if (target.saveTimer) clearTimeout(target.saveTimer)
    target.saveTimer = null
    if (!target.dirty || target.closed) return Promise.resolve()
    target.dirty = false
    return store.write(ROOM_NAME, Y.encodeStateAsUpdate(target.doc)).catch((error: unknown) => {
      // WHY retry: the devices keep their copy, but the hub must catch up.
      log(`could not write room "${ROOM_NAME}": ${describe(error)}`)
      target.dirty = true
      scheduleSave(target)
    })
  }

  function scheduleSave(target: Room): void {
    target.dirty = true
    if (target.saveTimer || target.closed || closing) return
    target.saveTimer = setTimeout(() => void save(target), saveDelayMs)
  }

  function discard(target: Room): void {
    target.closed = true
    if (target.saveTimer) clearTimeout(target.saveTimer)
    if (target.unloadTimer) clearTimeout(target.unloadTimer)
    target.saveTimer = null
    target.unloadTimer = null
    target.awareness.destroy()
    target.doc.destroy()
  }

  // WHY a save before the free: the last change must be on disk before the memory copy goes.
  function scheduleUnload(target: Room): void {
    if (closing || target.closed || target.connections.size > 0) return
    if (target.unloadTimer) clearTimeout(target.unloadTimer)
    target.unloadTimer = setTimeout(() => {
      target.unloadTimer = null
      if (target.connections.size > 0 || target.closed) return
      target.unloading = save(target).then(() => {
        target.unloading = null
        if (target.connections.size > 0 || target.closed || target.dirty) return scheduleUnload(target)
        room = null
        discard(target)
        log(`room "${ROOM_NAME}" freed after idle`)
      })
    }, unloadGraceMs)
  }

  async function loadRoom(): Promise<Room | null> {
    const state = await store.load(ROOM_NAME)
    if (closing) return null
    const doc = new Y.Doc()
    if (state) Y.applyUpdate(doc, state, LOAD_ORIGIN)
    const awareness = new awarenessProtocol.Awareness(doc)
    // WHY: the hub is no device. It never shows a state of its own.
    awareness.setLocalState(null)
    const loaded: Room = { doc, awareness, connections: new Set(), dirty: false, saveTimer: null, unloadTimer: null, unloading: null, closed: false }
    doc.on('update', (update: Uint8Array, origin: unknown) => {
      if (loaded.closed) return
      const encoder = encoding.createEncoder()
      encoding.writeVarUint(encoder, MESSAGE_SYNC)
      syncProtocol.writeUpdate(encoder, update)
      broadcast(loaded, encoding.toUint8Array(encoder), origin)
      scheduleSave(loaded)
    })
    awareness.on('update', ({ added, updated, removed }: { added: number[]; updated: number[]; removed: number[] }, origin: unknown) => {
      const changed = added.concat(updated, removed)
      if (changed.length > 0) broadcast(loaded, awarenessMessage(loaded, changed), origin)
    })
    room = loaded
    log(`room "${ROOM_NAME}" loaded`)
    return loaded
  }

  // The room in the memory. It loads the room first, or waits for a running unload.
  async function openRoom(): Promise<Room | null> {
    for (;;) {
      if (closing) return null
      if (room) {
        if (room.unloading) {
          await room.unloading
          continue
        }
        if (room.unloadTimer) clearTimeout(room.unloadTimer)
        room.unloadTimer = null
        return room
      }
      loading ??= loadRoom().finally(() => {
        loading = null
      })
      const loaded = await loading
      if (!loaded) return null
    }
  }

  // `early` holds the messages that came while the room loaded.
  function join(target: Room, socket: WebSocket, early: WebSocket.RawData[]): void {
    const connection: Connection = { socket, clientIds: new Set() }
    target.connections.add(connection)
    if (target.unloadTimer) clearTimeout(target.unloadTimer)
    target.unloadTimer = null
    const track = ({ added, updated }: { added: number[]; updated: number[] }, origin: unknown): void => {
      if (origin === connection) for (const id of added.concat(updated)) connection.clientIds.add(id)
    }
    target.awareness.on('update', track)

    const step1 = encoding.createEncoder()
    encoding.writeVarUint(step1, MESSAGE_SYNC)
    syncProtocol.writeSyncStep1(step1, target.doc)
    sendRaw(socket, encoding.toUint8Array(step1))
    const states = [...target.awareness.getStates().keys()]
    if (states.length > 0) sendRaw(socket, awarenessMessage(target, states))

    const onMessage = (data: WebSocket.RawData): void => {
      try {
        const decoder = decoding.createDecoder(toBytes(data))
        const type = decoding.readVarUint(decoder)
        if (type === MESSAGE_SYNC) {
          const encoder = encoding.createEncoder()
          encoding.writeVarUint(encoder, MESSAGE_SYNC)
          syncProtocol.readSyncMessage(decoder, encoder, target.doc, connection)
          if (encoding.length(encoder) > 1) sendRaw(socket, encoding.toUint8Array(encoder))
        } else if (type === MESSAGE_AWARENESS) {
          awarenessProtocol.applyAwarenessUpdate(target.awareness, decoding.readVarUint8Array(decoder), connection)
        } else if (type === MESSAGE_QUERY_AWARENESS) {
          sendRaw(socket, awarenessMessage(target, [...target.awareness.getStates().keys()]))
        }
      } catch (error) {
        log(`bad message in room "${ROOM_NAME}": ${describe(error)}`)
        socket.close(1007, 'Bad message')
      }
    }
    socket.on('message', onMessage)
    for (const data of early) onMessage(data)
    socket.on('close', () => {
      target.connections.delete(connection)
      target.awareness.off('update', track)
      if (!closing && !target.closed) awarenessProtocol.removeAwarenessStates(target.awareness, [...connection.clientIds], connection)
      scheduleUnload(target)
    })
  }

  function handleUpgrade(req: IncomingMessage, socket: Duplex, head: Buffer, wss: WebSocketServer): void {
    const pathname = new URL(req.url ?? '/', 'http://x').pathname
    if (!pathname.startsWith('/sync/')) return void socket.destroy()
    if (!options.allowOrigin(req.headers.origin)) {
      socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n')
      return
    }
    let name: string
    try {
      name = decodeURIComponent(pathname.slice('/sync/'.length))
    } catch {
      name = ''
    }
    wss.handleUpgrade(req, socket, head, (ws) => {
      ws.on('error', () => undefined)
      if (!isRoomName(name) || closing) return ws.close(BAD_ROOM_CODE, 'Bad room name')
      // WHY a queue: the device sends its first message at once. The room can still load from disk.
      const early: WebSocket.RawData[] = []
      const keep = (data: WebSocket.RawData): void => void early.push(data)
      ws.on('message', keep)
      void openRoom().then((target) => {
        ws.off('message', keep)
        if (!target) return
        // The device left while the room loaded. The room must still leave the memory later.
        if (ws.readyState !== WebSocket.OPEN) return scheduleUnload(target)
        join(target, ws, early)
      })
    })
  }

  return {
    roomFile: store.filePath(ROOM_NAME),
    roomLoaded: () => room !== null,
    attach(server) {
      const wss = new WebSocketServer({ noServer: true })
      servers.push(wss)
      server.on('upgrade', (req: IncomingMessage, socket: Duplex, head: Buffer) => handleUpgrade(req, socket, head, wss))
    },
    async close() {
      closing = true
      for (const wss of servers) {
        for (const client of wss.clients) client.terminate()
        wss.close()
      }
      const open = room
      // WHY: the hub writes the room 1 s after a change. A stop writes the changes of that last second.
      if (open) {
        await (open.unloading ?? Promise.resolve())
        await save(open)
      }
      await store.idle()
      if (open && !open.closed) discard(open)
      room = null
    },
  }
}
