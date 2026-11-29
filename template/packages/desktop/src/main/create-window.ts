import { BrowserWindow, type BrowserWindowConstructorOptions } from 'electron'
import { APP_URL, isAppPage } from './app-protocol'
import { MIN_SIZE, type WindowState } from './state-file'

// The window of the app. Adapted from x-habit packages/desktop/src/main/create-window.ts.

export function windowOptions(state: WindowState, preload: string, checkMode: boolean, hubPort: number): BrowserWindowConstructorOptions {
  return {
    width: state.width,
    height: state.height,
    ...(state.x !== null && state.y !== null ? { x: state.x, y: state.y } : {}),
    minWidth: MIN_SIZE.width,
    minHeight: MIN_SIZE.height,
    title: 'X Starter',
    // WHY false: only presentWindow puts a window on the screen.
    show: false,
    // WHY the last theme color: no white flash before the page paints.
    backgroundColor: state.color,
    webPreferences: {
      preload,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      // WHY: the hidden window of a check must keep its timers.
      backgroundThrottling: !checkMode,
      additionalArguments: [`--x-starter-hub-port=${hubPort}`],
    },
  }
}

export function createWindow(options: BrowserWindowConstructorOptions): BrowserWindow {
  const window = new BrowserWindow(options)
  // WHY: the window shows the app only. A link opens no other page and no other window.
  window.webContents.on('will-navigate', (event) => {
    if (!isAppPage(event.url)) event.preventDefault()
  })
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  void window.loadURL(APP_URL)
  return window
}
