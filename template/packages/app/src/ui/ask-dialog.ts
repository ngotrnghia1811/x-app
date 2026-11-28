// A small yes or no dialog in the page. Copied from x-habit packages/app/src/ui/ask-dialog.ts.
// WHY not confirm(): Electron has no confirm(), and one look on every device is simpler (guideline 5).

import { ic } from './icons.ts'

// Two icon buttons: x to cancel and a tick to accept. danger: the tick is red, for example for a delete.
// Esc cancels. The modal dialog keeps the focus inside.
export function askOk(text: string, okLabel: string, danger = false): Promise<boolean> {
  const dialog = document.createElement('dialog')
  dialog.className = 'ask-dialog'
  dialog.dataset.testid = 'ask-dialog'
  const form = document.createElement('form')
  form.method = 'dialog'
  const label = document.createElement('p')
  label.textContent = text
  const buttons = document.createElement('div')
  buttons.className = 'ask-buttons'
  const cancel = document.createElement('button')
  cancel.type = 'button'
  cancel.className = 'ib'
  cancel.dataset.testid = 'ask-cancel'
  cancel.title = 'Cancel'
  cancel.setAttribute('aria-label', 'Cancel')
  cancel.innerHTML = ic('x', 16)
  cancel.addEventListener('click', () => dialog.close(''))
  const ok = document.createElement('button')
  ok.type = 'submit'
  ok.className = `ib ${danger ? 't-neg' : 't-ac'}`
  ok.dataset.testid = 'ask-ok'
  ok.value = 'ok'
  ok.title = okLabel
  ok.setAttribute('aria-label', okLabel)
  ok.innerHTML = ic('tick', 16)
  buttons.append(cancel, ok)
  form.append(label, buttons)
  dialog.append(form)
  document.body.append(dialog)
  dialog.showModal()
  return new Promise((resolve) => {
    dialog.addEventListener('close', () => {
      dialog.remove()
      resolve(dialog.returnValue === 'ok')
    })
  })
}
