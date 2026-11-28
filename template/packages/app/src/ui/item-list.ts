// The page of the sample feature: one synced item list (Q-A 6.5, T2).
// Add with the field at the top. Rename in place. Delete from the card menu. Undo from the top bar or the toast.

import type { Item } from '../data/items-doc.ts'
import { esc, ibtn } from './icons.ts'

export interface ListActions {
  add(text: string): void
  rename(id: string, text: string): void
  openMenu(id: string, x: number, y: number): void
}

export class ItemList {
  readonly el = document.createElement('main')
  private readonly list: HTMLUListElement
  private editing: string | null = null
  private items: Item[] = []

  constructor(private readonly actions: ListActions) {
    this.el.className = 'list-page'
    this.el.innerHTML =
      `<div class="list-box"><form class="add-form" data-testid="add-form">` +
      `<input class="inp" data-testid="add-input" aria-label="New item" placeholder="New item" autocomplete="off">` +
      `${ibtn('add', 'plus', 'Add item', { type: 'submit', tone: 'ac', testid: 'add-button' })}</form>` +
      `<ul class="items" data-testid="items"></ul><p class="empty" data-testid="empty">No items yet.</p></div>`
    this.list = this.el.querySelector('ul') as HTMLUListElement
    const form = this.el.querySelector('form') as HTMLFormElement
    const input = form.querySelector('input') as HTMLInputElement
    form.addEventListener('submit', (event) => {
      event.preventDefault()
      this.actions.add(input.value)
      input.value = ''
      input.focus()
    })
    this.list.addEventListener('click', (event) => {
      const button = (event.target as Element).closest<HTMLElement>('[data-act="more"]')
      if (!button?.dataset.id) return
      const box = button.getBoundingClientRect()
      this.actions.openMenu(button.dataset.id, box.left, box.bottom)
    })
  }

  // Draw the rows again. While the user renames a row, the draw waits until the rename ends.
  // WHY wait: a new draw removes the focused field, and the text that the user types goes away.
  render(items: Item[]): void {
    this.items = items
    if (this.editing && items.some((item) => item.id === this.editing)) return
    this.editing = null
    this.list.innerHTML = items
      .map((item) => `<li class="item" data-id="${esc(item.id)}" data-testid="item" tabindex="0"><span class="text" data-testid="item-text">${esc(item.text)}</span>${ibtn('more', 'more', 'Item menu', { id: item.id, testid: 'item-more' })}</li>`)
      .join('')
    ;(this.el.querySelector('[data-testid="empty"]') as HTMLElement).hidden = items.length > 0
  }

  startRename(id: string): void {
    const item = this.items.find((i) => i.id === id)
    const row = this.list.querySelector<HTMLElement>(`.item[data-id="${CSS.escape(id)}"]`)
    if (!item || !row) return
    this.editing = id
    row.classList.add('editing')
    const field = this.renameField(item)
    row.replaceChildren(field)
    field.focus()
    field.select()
  }

  private renameField(item: Item): HTMLInputElement {
    const input = document.createElement('input')
    input.className = 'inp'
    input.value = item.text
    input.dataset.testid = 'rename-input'
    input.setAttribute('aria-label', 'Item name')
    let done = false
    const finish = (save: boolean): void => {
      if (done) return
      done = true
      this.editing = null
      if (save) this.actions.rename(item.id, input.value)
      // WHY a draw here too: a rename to the same text changes nothing, so no change event draws the row.
      this.render(this.items)
    }
    input.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') finish(true)
      if (event.key === 'Escape') {
        event.preventDefault()
        finish(false)
      }
    })
    input.addEventListener('blur', () => finish(true))
    return input
  }
}
