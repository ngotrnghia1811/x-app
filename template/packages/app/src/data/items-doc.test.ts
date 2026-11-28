import * as Y from 'yjs'
import { describe, expect, it } from 'vitest'
import { DB_NAME, ItemsDoc, ROOM_NAME } from './items-doc'

const texts = (items: ItemsDoc): string[] => items.list().map((item) => item.text)

// Passes the changes of one document to another, as the hub does.
function link(a: Y.Doc, b: Y.Doc): void {
  a.on('update', (update: Uint8Array, origin: unknown) => origin !== 'remote' && Y.applyUpdate(b, update, 'remote'))
  b.on('update', (update: Uint8Array, origin: unknown) => origin !== 'remote' && Y.applyUpdate(a, update, 'remote'))
}

describe('names', () => {
  it('uses the room name of the hub (Q-A 6.6, H3)', () => {
    expect(ROOM_NAME).toBe('x-starter')
    expect(DB_NAME).toBe('x-starter-items')
  })
})

describe('add', () => {
  it('adds items in the order of adding, with trimmed text', () => {
    const items = new ItemsDoc()
    items.add('  one ')
    items.add('two')
    items.add('three')
    expect(texts(items)).toEqual(['one', 'two', 'three'])
  })

  it('refuses an empty text', () => {
    const items = new ItemsDoc()
    expect(items.add('   ')).toBeNull()
    expect(items.list()).toEqual([])
  })

  it('gives each item its own id', () => {
    const items = new ItemsDoc()
    const ids = new Set([items.add('a'), items.add('b'), items.add('c')])
    expect(ids.size).toBe(3)
  })
})

describe('rename', () => {
  it('changes the text and keeps the place and the id', () => {
    const items = new ItemsDoc()
    const first = items.add('one') as string
    items.add('two')
    expect(items.rename(first, ' uno ')).toBe(true)
    expect(items.list()[0]).toEqual({ id: first, text: 'uno' })
    expect(texts(items)).toEqual(['uno', 'two'])
  })

  it('refuses an empty text, the same text and a missing item', () => {
    const items = new ItemsDoc()
    const id = items.add('one') as string
    expect(items.rename(id, '  ')).toBe(false)
    expect(items.rename(id, 'one')).toBe(false)
    expect(items.rename('missing', 'x')).toBe(false)
    expect(texts(items)).toEqual(['one'])
  })
})

describe('remove', () => {
  it('deletes an item and refuses a missing one', () => {
    const items = new ItemsDoc()
    const id = items.add('one') as string
    items.add('two')
    expect(items.remove(id)).toBe(true)
    expect(items.remove(id)).toBe(false)
    expect(texts(items)).toEqual(['two'])
  })
})

describe('undo', () => {
  it('brings back a deleted item in its place', () => {
    const items = new ItemsDoc()
    items.add('one')
    const second = items.add('two') as string
    items.add('three')
    items.remove(second)
    expect(items.undo()).toBe(true)
    expect(texts(items)).toEqual(['one', 'two', 'three'])
  })

  it('undoes a rename and an add, one step at a time', () => {
    const items = new ItemsDoc()
    const id = items.add('one') as string
    items.rename(id, 'uno')
    expect(items.undo()).toBe(true)
    expect(texts(items)).toEqual(['one'])
    expect(items.undo()).toBe(true)
    expect(texts(items)).toEqual([])
    expect(items.canUndo()).toBe(false)
    expect(items.undo()).toBe(false)
  })

  it('does not join two quick actions into one step', () => {
    const items = new ItemsDoc()
    items.add('a')
    items.add('b')
    items.undo()
    expect(texts(items)).toEqual(['a'])
  })

  it('does not undo a change of another device', () => {
    const a = new ItemsDoc()
    const b = new ItemsDoc()
    link(a.doc, b.doc)
    a.add('from A')
    b.add('from B')
    expect(texts(a).sort()).toEqual(['from A', 'from B'])
    expect(a.undo()).toBe(true)
    expect(texts(a)).toEqual(['from B'])
    expect(texts(b)).toEqual(['from B'])
    expect(a.undo()).toBe(false)
  })
})

describe('sync', () => {
  it('ends with one item when two devices rename the same item', () => {
    const a = new ItemsDoc()
    const id = a.add('one') as string
    const b = new ItemsDoc()
    Y.applyUpdate(b.doc, Y.encodeStateAsUpdate(a.doc))
    a.rename(id, 'from A')
    b.rename(id, 'from B')
    Y.applyUpdate(a.doc, Y.encodeStateAsUpdate(b.doc))
    Y.applyUpdate(b.doc, Y.encodeStateAsUpdate(a.doc))
    expect(a.list()).toHaveLength(1)
    expect(a.list()).toEqual(b.list())
  })

  it('tells a listener about each change', () => {
    const items = new ItemsDoc()
    let calls = 0
    const stop = items.onChange(() => calls++)
    const id = items.add('one') as string
    items.rename(id, 'uno')
    items.remove(id)
    const seen = calls
    expect(seen).toBeGreaterThanOrEqual(3)
    stop()
    items.add('two')
    expect(calls).toBe(seen)
  })
})
