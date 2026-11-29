// The one function that shows a window of the app. Adapted from x-editor packages/desktop/src/main/window-present.ts.
// WHY one function: a check never takes the focus of the user, so the check switch has one place to work.
// A unit test fails when another file of src uses show, showInactive, focus, moveTop or restore.

// The start argument of install-mac. WHY: "open -g" alone still takes the focus, because a normal show makes the app active.
export const NO_FOCUS_FLAG = '--no-focus'

export type PresentReason = 'first-show' | 'second-instance'

// One recorded call of a check run.
export interface PresentCall {
  reason: PresentReason
  minimized: boolean
}

// The part of BrowserWindow that the function needs. The tests give a fake window.
export interface PresentableWindow {
  isMinimized(): boolean
  restore(): void
  show(): void
  showInactive(): void
  focus(): void
}

export interface PresentOptions {
  // X_STARTER_CHECK_MODE=1: record the call and show nothing.
  checkMode: boolean
  // A start with --no-focus: show the window and leave the focus where it is.
  quiet: boolean
  record: (call: PresentCall) => void
}

export function presentWindow(window: PresentableWindow, reason: PresentReason, options: PresentOptions): void {
  if (options.checkMode) {
    options.record({ reason, minimized: window.isMinimized() })
    return
  }
  if (options.quiet) {
    window.showInactive()
    return
  }
  if (window.isMinimized()) window.restore()
  window.show()
  // WHY only here: a second start says that the user wants to see the app now.
  if (reason === 'second-instance') window.focus()
}
