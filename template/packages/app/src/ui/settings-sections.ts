// The sections of the Settings window. Each section is one module {id, label, render, onShow} (guideline 5).
// render gives the HTML text of each row, so the tests run with no DOM.
// Each row holds its search words in `data-settings-search`.

import { esc } from './icons.ts'
import { keysText, SHORTCUTS } from './shortcuts.ts'
import { THEME_CHOICES, type ThemeChoice, UI_SCALE_MAX, UI_SCALE_MIN, UI_SCALE_STEP, uiScaleText } from './theme.ts'

// What the sections show. main.ts fills it.
export interface SettingsView {
  theme: ThemeChoice
  scale: number
  version: string
  commit: string
  buildId: string
  updateText: string
  mac: boolean
}

export interface SettingsSection {
  id: string
  label: string
  render(view: SettingsView): string[]
  // Runs each time that the section shows, for example to read the build id again.
  onShow?(): void
}

interface Row {
  key: string
  label: string
  hint: string
  words: string
  control: string
}

function row(r: Row): string {
  const words = esc(`${r.label} ${r.hint} ${r.words}`.toLowerCase())
  return `<div class="settings-row" data-setting="${r.key}" data-settings-search="${words}"><span class="lab">${esc(r.label)}<small>${esc(r.hint)}</small></span><div class="settings-control">${r.control}</div></div>`
}

function scaleOptions(scale: number): string {
  const out: string[] = []
  for (let value = UI_SCALE_MIN; value <= UI_SCALE_MAX + 1e-9; value += UI_SCALE_STEP) {
    const rounded = Math.round(value * 100) / 100
    out.push(`<option value="${rounded}"${Math.abs(rounded - scale) < 1e-9 ? ' selected' : ''}>${uiScaleText(rounded)}</option>`)
  }
  return out.join('')
}

const appearance: SettingsSection = {
  id: 'appearance',
  label: 'Appearance',
  render: (view) => [
    row({
      key: 'theme',
      label: 'Theme',
      hint: 'System follows the setting of this device.',
      words: 'light dark system color mode',
      control: `<div class="seg" role="group" aria-label="Theme">${THEME_CHOICES.map(([value, label]) => `<button type="button" data-act="theme" data-v="${value}" aria-pressed="${view.theme === value}">${label}</button>`).join('')}</div>`,
    }),
    row({
      key: 'ui-scale',
      label: 'UI scale',
      hint: 'The size of text and controls on this device.',
      words: 'size zoom text font bigger smaller',
      control: `<select class="inp" data-f="ui-scale" aria-label="UI scale">${scaleOptions(view.scale)}</select>`,
    }),
  ],
}

const about: SettingsSection = {
  id: 'about',
  label: 'About',
  render: (view) => [
    row({
      key: 'build',
      label: 'Build',
      hint: `Version ${view.version}, commit ${view.commit}, build ${view.buildId || 'not installed'}.`,
      words: 'version build id commit',
      control: '',
    }),
    row({ key: 'update', label: 'Update', hint: view.updateText, words: 'update new version reload', control: '' }),
    ...SHORTCUTS.map((shortcut) =>
      row({
        key: `shortcut-${shortcut.id}`,
        label: shortcut.label,
        hint: 'Keyboard shortcut',
        words: `keys shortcut keyboard ${shortcut.id}`,
        control: `<kbd data-shortcut="${shortcut.id}">${esc(keysText(shortcut.keys, view.mac))}</kbd>`,
      }),
    ),
  ],
}

export const SECTIONS: readonly SettingsSection[] = [appearance, about]

// A row matches when it holds every word of the query.
export function matchesSearch(query: string, words: string): boolean {
  const parts = query.toLowerCase().split(/\s+/).filter(Boolean)
  return parts.every((part) => words.includes(part))
}

// The words of a row, read from its first tag.
export function searchWords(html: string): string {
  return /^<[^>]*data-settings-search="([^"]*)"/.exec(html)?.[1] ?? ''
}

// The content of the window: one section, or every row that matches the query.
export function settingsContent(view: SettingsView, sectionId: string, query: string): string {
  const searching = query.trim() !== ''
  const shown = searching ? SECTIONS : SECTIONS.filter((section) => section.id === sectionId)
  const html = shown
    .map((section) => {
      const rows = section.render(view).filter((html) => !searching || matchesSearch(query, searchWords(html)))
      return rows.length ? `<section aria-label="${esc(section.label)}"><h3>${esc(section.label)}</h3>${rows.join('')}</section>` : ''
    })
    .join('')
  return html || `<p class="empty" role="status">No settings match "${esc(query)}". Try theme, size or version.</p>`
}
