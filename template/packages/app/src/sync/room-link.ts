import { WebsocketProvider } from 'y-websocket'
import type * as Y from 'yjs'
import { type SyncState, syncState } from './hub-url.ts'

// The link of the Yjs document to its room on the hub. Adapted from x-habit packages/app/src/sync/room-link.ts.
// - y-indexeddb keeps every item on the device. A change made offline goes to the hub after the next connect.
// - Reconnect: y-websocket waits 0.1 s, 0.2 s, 0.4 s and so on, up to 30 s. reconnectNow() tries at once.
// - A close code from 4400 to 4499 ends the link for good. The hub sends 4400 for a wrong room name.
// - WHY no BroadcastChannel: each device syncs only through the hub, so there is one path of sync.

export const MAX_BACKOFF_MS = 30_000

export class RoomLink {
  readonly provider: WebsocketProvider
  private readonly listeners = new Set<() => void>()
  private tried = false
  // True after the hub refused the room for good.
  closed = false

  constructor(doc: Y.Doc, room: string, serverUrl: string) {
    this.provider = new WebsocketProvider(serverUrl, room, doc, { connect: true, disableBc: true, maxBackoffTime: MAX_BACKOFF_MS })
    const notify = (): void => {
      for (const listener of this.listeners) listener()
    }
    this.provider.on('status', notify)
    this.provider.on('sync', notify)
    this.provider.on('connection-close', () => {
      this.tried = true
      notify()
    })
    this.provider.on('closed', () => {
      this.closed = true
      notify()
    })
  }

  get state(): SyncState {
    return syncState({ on: true, tried: this.tried, connected: this.provider.wsconnected, synced: this.provider.synced })
  }

  onChange(listener: () => void): () => void {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  reconnectNow(): void {
    if (this.closed || this.provider.wsconnected) return
    this.provider.disconnect()
    this.provider.connect()
  }
}
