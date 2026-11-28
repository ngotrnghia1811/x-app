// The address of the sync socket of the hub, and the words of the sync state.
// Pure functions, so that a unit test reaches them. Adapted from x-habit packages/app/src/sync/hub-url.ts.

export type SyncState = 'synced' | 'connecting' | 'offline' | 'off'

export const SYNC_WORDS: Record<SyncState, string> = { synced: 'Synced', connecting: 'Connecting', offline: 'Offline', off: 'Off' }

export interface PageLocation {
  protocol: string
  host: string
  search: string
}

// The sync URL of the hub, or null when sync is off.
// - A production build syncs with the hub that served the page: ws: on http, wss: on https.
// - WHY the page origin: the code holds no host name and no port (guideline 4.2).
// - WHY off in the Vite dev server: its origin is no hub.
// - "?hub=off" turns sync off for one page load.
export function hubUrl(location: PageLocation, production: boolean): string | null {
  if (new URLSearchParams(location.search).get('hub') === 'off' || !production) return null
  if (location.protocol === 'https:') return `wss://${location.host}/sync`
  if (location.protocol === 'http:') return `ws://${location.host}/sync`
  return null
}

// tried: false until the first try to connect ends. Before that the state is "connecting", not "offline".
export function syncState(input: { on: boolean; tried: boolean; connected: boolean; synced: boolean }): SyncState {
  if (!input.on) return 'off'
  if (!input.connected) return input.tried ? 'offline' : 'connecting'
  return input.synced ? 'synced' : 'connecting'
}
