import { describe, expect, it } from 'vitest'
import { matchesSearch, SECTIONS, type SettingsView, searchWords, settingsContent } from './settings-sections.ts'
import { keysText, SHORTCUTS, shortcutOf } from './shortcuts.ts'

const view: SettingsView = { theme: 'system', scale: 1, version: '0.1.0', commit: 'abc1234', buildId: '0123456789abcdef', updateText: 'This is the newest version.', mac: true }

const key = (k: string, mod: Partial<{ metaKey: boolean; ctrlKey: boolean; shiftKey: boolean; altKey: boolean }>) => ({ key: k, metaKey: false, ctrlKey: false, shiftKey: false, altKey: false, ...mod })

describe('settings registry (guideline 5)', () => {
  it('has the sections Appearance and About, each with an id, a label and a render', () => {
    expect(SECTIONS.map((s) => [s.id, s.label])).toEqual([['appearance', 'Appearance'], ['about', 'About']])
  })

  it('gives each row its search words', () => {
    for (const section of SECTIONS) for (const html of section.render(view)) expect(searchWords(html)).not.toBe('')
  })

  it('shows one section with no query', () => {
    const html = settingsContent(view, 'appearance', '')
    expect(html).toContain('data-setting="theme"')
    expect(html).not.toContain('data-setting="build"')
  })

  it('finds a row of another section by its words', () => {
    const html = settingsContent(view, 'appearance', 'version')
    expect(html).toContain('data-setting="build"')
    expect(html).not.toContain('data-setting="theme"')
  })

  it('needs every word of the query', () => {
    expect(matchesSearch('dark theme', 'theme light dark system')).toBe(true)
    expect(matchesSearch('dark nope', 'theme light dark system')).toBe(false)
    expect(settingsContent(view, 'about', 'nothing-like-this')).toContain('No settings match')
  })

  it('marks the chosen theme and the UI scale', () => {
    const html = settingsContent({ ...view, theme: 'dark', scale: 1.2 }, 'appearance', '')
    expect(html).toContain('data-v="dark" aria-pressed="true"')
    expect(html).toContain('<option value="1.2" selected>120%</option>')
    expect(html).toContain('<option value="0.8"')
    expect(html).toContain('<option value="1.5"')
  })

  it('shows the build id, the version and the update state', () => {
    const html = settingsContent(view, 'about', '')
    expect(html).toContain('build 0123456789abcdef')
    expect(html).toContain('This is the newest version.')
  })
})

describe('shortcuts', () => {
  it('has a row in the shortcut list for each shortcut', () => {
    const html = settingsContent(view, 'about', '')
    for (const shortcut of SHORTCUTS) expect(html, shortcut.id).toContain(`data-shortcut="${shortcut.id}"`)
  })

  it('reads Cmd on the Mac and Ctrl on other systems', () => {
    expect(shortcutOf(key(',', { metaKey: true }), true)).toBe('settings')
    expect(shortcutOf(key('z', { metaKey: true }), true)).toBe('undo')
    expect(shortcutOf(key('z', { ctrlKey: true }), false)).toBe('undo')
    expect(shortcutOf(key('z', { ctrlKey: true }), true)).toBeNull()
    expect(shortcutOf(key('z', { metaKey: true, shiftKey: true }), true)).toBeNull()
    expect(shortcutOf(key('z', {}), true)).toBeNull()
  })

  it('shows the keys as the user reads them', () => {
    expect(keysText('Mod+,', true)).toBe('⌘,')
    expect(keysText('Mod+Z', false)).toBe('Ctrl+Z')
  })
})
