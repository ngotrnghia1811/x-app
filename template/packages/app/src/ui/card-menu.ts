// The one card menu (guideline 5). Adapted from x-habit packages/app/src/ui/row-menu.ts.
// It opens on a right-click, on the menu key or Shift+F10, on a 400 ms touch hold, and on the "more" button of a row.

import { esc, ic } from './icons.ts'

export const LONG_PRESS_MS = 400
const MOVE_LIMIT_PX = 10

export interface MenuItem {
  act: 'rename' | 'delete'
  label: string
  icon: string
  danger: boolean
}

export const MENU_ITEMS: readonly MenuItem[] = [
  { act: 'rename', label: 'Rename', icon: 'edit', danger: false },
  { act: 'delete', label: 'Delete', icon: 'trash', danger: true },
]

// The menu of one item, as HTML text. The position moves inside the window after the draw (fitMenu).
export function menuHtml(id: string, title: string, x: number, y: number): string {
  const rows = MENU_ITEMS.map(
    (item) => `<button type="button" role="menuitem" class="${item.danger ? 'danger' : ''}" data-act="menu-${item.act}" data-id="${esc(id)}" data-testid="menu-${item.act}">${ic(item.icon, 16)}<span>${esc(item.label)}</span></button>`,
  ).join('')
  return `<div class="menu" role="menu" data-testid="card-menu" aria-label="${esc(title)}" style="left:${x}px;top:${y}px">${rows}</div>`
}

// Move the menu inside the window. WHY after the draw: only the drawn box tells the size at each UI scale.
export function fitMenu(menu: HTMLElement): void {
  const gap = 4
  const box = menu.getBoundingClientRect()
  menu.style.left = `${Math.max(gap, Math.min(box.left, innerWidth - box.width - gap))}px`
  menu.style.top = `${Math.max(gap, Math.min(box.top, innerHeight - box.height - gap))}px`
}

const NATIVE = 'input,textarea,select,button,[contenteditable]'

// The id of the card under an element, or null. A row that the user edits has no menu.
function cardOf(from: Element | null): string | null {
  const row = from?.closest<HTMLElement>('.item[data-id]')
  return row && !row.classList.contains('editing') ? (row.dataset.id ?? null) : null
}

export function wireCardMenu(root: HTMLElement, open: (id: string, x: number, y: number) => void): void {
  let lastPointer = 'mouse'
  document.addEventListener('pointerdown', (event) => { lastPointer = event.pointerType }, true)
  root.addEventListener('contextmenu', (event) => {
    const target = event.target as Element
    if (target.closest('input,textarea,select')) return
    const id = cardOf(target)
    if (!id) return
    event.preventDefault()
    // A touch hold opens the menu below. The browser menu event of the hold must not open a second menu.
    if (lastPointer === 'mouse') open(id, event.clientX, event.clientY)
  })
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'ContextMenu' && !(event.key === 'F10' && event.shiftKey)) return
    const from = document.activeElement
    const id = cardOf(from)
    if (!from || !id) return
    event.preventDefault()
    const box = from.getBoundingClientRect()
    open(id, box.left + Math.min(24, box.width / 2), box.bottom)
  })
  root.addEventListener('pointerdown', (event) => {
    const from = event.target as Element
    if (event.pointerType === 'mouse' || event.button !== 0 || from.closest(NATIVE)) return
    const id = cardOf(from)
    if (!id) return
    const start = { x: event.clientX, y: event.clientY }
    const timer = window.setTimeout(() => {
      stop()
      open(id, start.x, start.y)
    }, LONG_PRESS_MS)
    const move = (next: PointerEvent): void => {
      if (Math.hypot(next.clientX - start.x, next.clientY - start.y) > MOVE_LIMIT_PX) stop()
    }
    const stop = (): void => {
      clearTimeout(timer)
      document.removeEventListener('pointermove', move)
      document.removeEventListener('pointerup', stop)
      document.removeEventListener('pointercancel', stop)
    }
    document.addEventListener('pointermove', move)
    document.addEventListener('pointerup', stop)
    document.addEventListener('pointercancel', stop)
  })
}
