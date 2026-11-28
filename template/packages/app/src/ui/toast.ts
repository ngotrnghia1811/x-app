import { ic } from './icons.ts'

// The message at the bottom: a short text and, after a delete, an Undo button.
// It stays for 5 seconds. Copied from x-habit packages/app/src/ui/toast.ts.

const SHOW_MS = 5000

export class Toast {
  readonly el = document.createElement('div')
  private timer: ReturnType<typeof setTimeout> | undefined

  constructor(private readonly onUndo: () => void) {
    this.el.className = 'toast'
    this.el.hidden = true
    this.el.setAttribute('role', 'status')
    this.el.dataset.testid = 'toast'
    document.body.append(this.el)
  }

  show(text: string, withUndo: boolean): void {
    this.el.replaceChildren()
    const span = document.createElement('span')
    span.textContent = text
    this.el.append(span)
    if (withUndo) {
      const button = document.createElement('button')
      button.type = 'button'
      button.className = 'ib'
      button.title = 'Undo'
      button.setAttribute('aria-label', 'Undo')
      button.innerHTML = ic('undo', 16)
      button.dataset.testid = 'toast-undo'
      button.addEventListener('click', () => {
        this.hide()
        this.onUndo()
      })
      this.el.append(button)
    }
    this.el.hidden = false
    clearTimeout(this.timer)
    this.timer = setTimeout(() => this.hide(), SHOW_MS)
  }

  hide(): void {
    this.el.hidden = true
  }
}
