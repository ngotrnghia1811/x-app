import * as Y from 'yjs'

// The one synced list of the sample feature (Q-A 6.5, T2). Each item is a plain text row with an id.
// The list sits in one Y.Map: id -> { text, at }. A rename sets the same key, so two devices that
// rename one item end with one item, not two. `at` keeps the order of adding.

// The room on the hub. The hub holds the same name in packages/hub/src/room-name.ts. A test in each package checks it.
export const ROOM_NAME = 'x-starter'
// The name of the IndexedDB database on the device.
export const DB_NAME = 'x-starter-items'

export interface Item {
  id: string
  text: string
}

interface Stored {
  text: string
  at: number
}

// WHY one origin: only changes with this origin go to the undo stack. A change from the hub or from the disk does not.
const LOCAL = 'local'

// WHY not crypto.randomUUID: a page on plain HTTP over the LAN is no secure context, and then the function is missing.
function newId(): string {
  const bytes = new Uint8Array(8)
  crypto.getRandomValues(bytes)
  return [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('')
}

export class ItemsDoc {
  readonly doc: Y.Doc
  readonly map: Y.Map<Stored>
  private readonly undoManager: Y.UndoManager

  constructor(doc: Y.Doc = new Y.Doc()) {
    this.doc = doc
    this.map = doc.getMap<Stored>('items')
    // WHY a capture time of 0: each action is one undo step. The default joins actions that are less than 500 ms apart.
    this.undoManager = new Y.UndoManager(this.map, { trackedOrigins: new Set([LOCAL]), captureTimeout: 0 })
  }

  // The items in the order of adding.
  list(): Item[] {
    return [...this.map.entries()]
      .sort(([idA, a], [idB, b]) => a.at - b.at || (idA < idB ? -1 : idA > idB ? 1 : 0))
      .map(([id, stored]) => ({ id, text: stored.text }))
  }

  // Returns the id of the new item, or null when the text is empty.
  add(text: string): string | null {
    const clean = text.trim()
    if (!clean) return null
    const id = newId()
    // WHY the max: two adds in one millisecond, and a device with a slow clock, still keep the order.
    const last = Math.max(0, ...[...this.map.values()].map((stored) => stored.at))
    this.doc.transact(() => this.map.set(id, { text: clean, at: Math.max(Date.now(), last + 1) }), LOCAL)
    return id
  }

  // False when the item is gone, or the new text is empty or the same.
  rename(id: string, text: string): boolean {
    const current = this.map.get(id)
    const clean = text.trim()
    if (!current || !clean || clean === current.text) return false
    this.doc.transact(() => this.map.set(id, { text: clean, at: current.at }), LOCAL)
    return true
  }

  remove(id: string): boolean {
    if (!this.map.has(id)) return false
    this.doc.transact(() => this.map.delete(id), LOCAL)
    return true
  }

  canUndo(): boolean {
    return this.undoManager.canUndo()
  }

  // Undoes the last change of this device. It never undoes a change of another device.
  undo(): boolean {
    return this.undoManager.undo() !== null
  }

  // Calls `listener` after each change of the list or of the undo stack. Returns the function that stops it.
  onChange(listener: () => void): () => void {
    this.map.observe(listener)
    this.undoManager.on('stack-item-added', listener)
    this.undoManager.on('stack-item-popped', listener)
    return () => {
      this.map.unobserve(listener)
      this.undoManager.off('stack-item-added', listener)
      this.undoManager.off('stack-item-popped', listener)
    }
  }
}
