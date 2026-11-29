import { app } from 'electron'

// The check mode (X_STARTER_CHECK_MODE=1). Adapted from x-pdf and x-browser background-mode.ts.
// WHY: a check must never take the focus from the user.

// WHY 1 s: a check waits a few seconds for the app to end after its script died.
export const PARENT_POLL_MS = 1000

// Call before the app is ready.
export function enterCheckMode(): void {
  // WHY: for an uncaught error Electron shows a dialog. A check must show nothing.
  process.on('uncaughtException', (error) => {
    console.error(`x-starter check: uncaught error: ${error.stack ?? error.message}`)
    app.exit(1)
  })
  // WHY accessory: the app has no Dock icon and never becomes the front app.
  if (process.platform === 'darwin') app.setActivationPolicy('accessory')
  // WHY: the hidden window must keep its paint and its timers.
  app.commandLine.appendSwitch('disable-renderer-backgrounding')
  app.commandLine.appendSwitch('disable-backgrounding-occluded-windows')
  exitWithParent()
}

// WHY: a check app must never outlive its check script. A script that dies by SIGKILL cannot end its app.
// The system then gives the app another parent. The app sees that and ends (x-browser CHANGES.md, unit P22.1).
function exitWithParent(): void {
  const parent = process.ppid
  setInterval(() => {
    if (process.ppid !== parent) app.exit(0)
  }, PARENT_POLL_MS).unref()
}
