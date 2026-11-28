// The top bar: the title, the sync state, the update button, Undo and the cog.
// One of each global control stays on screen (guideline 5). The update button shows only when an update waits.

import { ibtn } from './icons.ts'

export const APP_TITLE = 'X Starter'

export function topBarHtml(): string {
  return (
    `<header class="top-bar"><h1>${APP_TITLE}</h1>` +
    `<span class="sync-state" data-testid="sync-state" role="status"></span>` +
    `<button type="button" class="update-btn" data-act="update" data-testid="update-button" hidden>Update</button>` +
    `${ibtn('undo', 'undo', 'Undo', { tone: 'amb', testid: 'undo-button', disabled: true })}` +
    `${ibtn('settings', 'cog', 'Settings', { testid: 'settings-button' })}</header>`
  )
}
