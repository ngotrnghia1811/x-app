// The keyboard shortcuts. The key handler and the shortcut list in Settings read this one table.
// "Mod" is Cmd on the Mac and Ctrl on other systems.

export interface Shortcut {
  id: 'settings' | 'undo'
  keys: string
  label: string
}

export const SHORTCUTS: readonly Shortcut[] = [
  { id: 'settings', keys: 'Mod+,', label: 'Open Settings' },
  { id: 'undo', keys: 'Mod+Z', label: 'Undo the last change' },
]

export interface KeyLike {
  key: string
  metaKey: boolean
  ctrlKey: boolean
  shiftKey: boolean
  altKey: boolean
}

// The shortcut of a key press, or null. `mac` picks Cmd or Ctrl as "Mod".
export function shortcutOf(event: KeyLike, mac: boolean): Shortcut['id'] | null {
  const mod = mac ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey
  if (!mod || event.shiftKey || event.altKey) return null
  const key = event.key.length === 1 ? event.key.toUpperCase() : event.key
  return SHORTCUTS.find((shortcut) => shortcut.keys === `Mod+${key}`)?.id ?? null
}

// The keys as the user reads them, for example "⌘," on the Mac and "Ctrl+," on other systems.
export function keysText(keys: string, mac: boolean): string {
  return mac ? keys.replace('Mod+', '⌘') : keys.replace('Mod+', 'Ctrl+')
}
