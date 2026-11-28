// The one Settings window behind the cog. Adapted from x-habit packages/app/src/ui/settings-window.ts.
// A modal dialog keeps the focus inside. Esc and Done close it, and the focus goes back to the opener.

import { ibtn } from './icons.ts'
import { SECTIONS, type SettingsView, settingsContent } from './settings-sections.ts'

export interface SettingsActions {
  view(): SettingsView
  setTheme(value: string): void
  setScale(value: number): void
}

export class SettingsWindow {
  readonly dialog = document.createElement('dialog')
  private section = SECTIONS[0]?.id ?? ''
  private query = ''
  private opener: HTMLElement | null = null

  constructor(root: HTMLElement, private readonly actions: SettingsActions) {
    this.dialog.className = 'settings-window'
    this.dialog.setAttribute('aria-labelledby', 'settings-title')
    this.dialog.dataset.testid = 'settings-window'
    const nav = SECTIONS.map((s) => `<button type="button" data-act="settings-section" data-v="${s.id}">${s.label}</button>`).join('')
    this.dialog.innerHTML =
      `<header class="settings-head"><h2 id="settings-title">Settings</h2>` +
      `<input class="inp" type="search" aria-label="Search settings" placeholder="Search settings" data-f="settings-search">` +
      `${ibtn('settings-close', 'tick', 'Done', { tone: 'ac', testid: 'settings-done' })}</header>` +
      `<div class="settings-layout"><nav class="settings-sections" aria-label="Settings sections">${nav}</nav>` +
      `<div class="settings-content" data-testid="settings-content"></div></div>`
    root.append(this.dialog)
    this.dialog.addEventListener('cancel', (event) => {
      event.preventDefault()
      this.close()
    })
    this.dialog.addEventListener('click', (event) => this.click(event))
    this.dialog.addEventListener('input', (event) => this.input(event))
  }

  get open(): boolean {
    return this.dialog.open
  }

  show(): void {
    if (!this.open) {
      this.opener = document.activeElement instanceof HTMLElement ? document.activeElement : null
      this.query = ''
      this.searchBox().value = ''
      this.dialog.showModal()
    }
    this.update()
    this.searchBox().focus()
  }

  close(): void {
    this.dialog.close()
    if (this.opener?.isConnected) this.opener.focus({ preventScroll: true })
  }

  // Draw the content again, for example after a change of the update state.
  update(): void {
    if (!this.open) return
    const pane = this.dialog.querySelector<HTMLElement>('.settings-content')
    if (pane) pane.innerHTML = settingsContent(this.actions.view(), this.section, this.query)
    for (const button of this.dialog.querySelectorAll<HTMLElement>('[data-act="settings-section"]')) {
      button.setAttribute('aria-current', String(!this.query.trim() && button.dataset.v === this.section))
    }
  }

  private searchBox(): HTMLInputElement {
    return this.dialog.querySelector<HTMLInputElement>('[data-f="settings-search"]') as HTMLInputElement
  }

  private click(event: Event): void {
    const button = (event.target as Element).closest<HTMLElement>('[data-act]')
    const act = button?.dataset.act
    if (act === 'settings-close') this.close()
    if (act === 'theme') {
      this.actions.setTheme(button?.dataset.v ?? 'system')
      this.update()
    }
    if (act === 'settings-section') {
      this.section = button?.dataset.v ?? this.section
      this.query = ''
      this.searchBox().value = ''
      SECTIONS.find((s) => s.id === this.section)?.onShow?.()
      this.update()
    }
  }

  private input(event: Event): void {
    const field = event.target as HTMLInputElement | HTMLSelectElement
    if (field.dataset.f === 'settings-search') {
      this.query = field.value
      this.update()
    }
    if (field.dataset.f === 'ui-scale') {
      this.actions.setScale(Number(field.value))
      this.update()
    }
  }
}
