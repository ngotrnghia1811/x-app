import { describe, expect, it } from 'vitest'
import { hubUrl, SYNC_WORDS, syncState } from './hub-url.ts'

const page = (protocol: string, host: string, search = '') => ({ protocol, host, search })

describe('hub address (guideline 4.2)', () => {
  it('uses the host and port of the page that the hub served', () => {
    expect(hubUrl(page('http:', 'hub.example:4100'), true)).toBe('ws://hub.example:4100/sync')
    expect(hubUrl(page('https:', 'hub.example:4101'), true)).toBe('wss://hub.example:4101/sync')
  })

  it('uses the hub that the Mac app names for its own page', () => {
    expect(hubUrl(page('x-starter:', 'app'), true, '127.0.0.1:4100')).toBe('ws://127.0.0.1:4100/sync')
    expect(hubUrl(page('x-starter:', 'app'), true)).toBeNull()
    expect(hubUrl(page('x-starter:', 'other'), true, '127.0.0.1:4100')).toBeNull()
    // A page from the hub keeps its own address.
    expect(hubUrl(page('http:', 'hub.example:4100'), true, '127.0.0.1:4101')).toBe('ws://hub.example:4100/sync')
  })

  it('is off in the dev server, with ?hub=off, and on other schemes', () => {
    expect(hubUrl(page('http:', 'hub.example:4100'), false)).toBeNull()
    expect(hubUrl(page('http:', 'hub.example:4100', '?hub=off'), true)).toBeNull()
    expect(hubUrl(page('file:', ''), true)).toBeNull()
  })
})

describe('sync state words', () => {
  it('shows Connecting before the first try ends, then Offline', () => {
    expect(syncState({ on: true, tried: false, connected: false, synced: false })).toBe('connecting')
    expect(syncState({ on: true, tried: true, connected: false, synced: false })).toBe('offline')
  })

  it('shows Connecting until the room synced, then Synced', () => {
    expect(syncState({ on: true, tried: false, connected: true, synced: false })).toBe('connecting')
    expect(syncState({ on: true, tried: true, connected: true, synced: true })).toBe('synced')
  })

  it('shows Off when sync is off', () => {
    expect(syncState({ on: false, tried: true, connected: true, synced: true })).toBe('off')
  })

  it('uses the words of the brief', () => {
    expect([SYNC_WORDS.synced, SYNC_WORDS.offline, SYNC_WORDS.connecting]).toEqual(['Synced', 'Offline', 'Connecting'])
  })
})
