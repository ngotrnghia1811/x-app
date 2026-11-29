import { mkdirSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { app, type BrowserWindow, ipcMain } from 'electron'
import { appPaths } from './app-paths'
import { fromMainPage, registerAppScheme, serveAppFiles } from './app-protocol'
import { enterCheckMode } from './check-mode'
import { createWindow, windowOptions } from './create-window'
import { hubHost, hubPort } from './hub-address'
import { isColor, loadState, saveState, type WindowState } from './state-file'
import { NO_FOCUS_FLAG, type PresentCall, type PresentReason, presentWindow } from './window-present'

// The main process of the app. Adapted from x-habit packages/desktop/src/main/index.ts.

const paths = appPaths({
  env: process.env,
  argv: process.argv,
  appData: app.getPath('appData'),
  appPath: app.getAppPath(),
  resourcesPath: process.resourcesPath,
  packaged: app.isPackaged,
  mainDir: path.dirname(fileURLToPath(import.meta.url)),
})

// WHY before the lock: the single-instance lock and the Chromium profile are in this folder.
mkdirSync(paths.userData, { recursive: true })
app.setPath('userData', paths.userData)
registerAppScheme()
if (paths.checkMode) enterCheckMode()
// WHY one instance: two apps must not write the same profile and state file.
if (app.requestSingleInstanceLock()) start()
else app.exit(0)

function start(): void {
  const port = hubPort()
  let state = loadState(paths.stateFile)
  let mainWindow: BrowserWindow | null = null
  const recorded: PresentCall[] = []
  // check:desktop reads this list from the main process.
  if (paths.checkMode) Object.assign(globalThis, { xStarterPresented: recorded })

  const keep = (change: Partial<WindowState>): void => {
    state = { ...state, ...change }
    try {
      saveState(paths.stateFile, state)
    } catch (error) {
      console.error(`The window state was not saved: ${(error as Error).message}`)
    }
  }

  const present = (window: BrowserWindow, reason: PresentReason, quiet: boolean): void => {
    presentWindow(window, reason, {
      checkMode: paths.checkMode,
      quiet,
      record: (call) => {
        recorded.push(call)
        // The launch check of install-linux waits for this line.
        console.log(`x-starter check: presented ${call.reason}`)
      },
    })
  }

  const openWindow = (quiet: boolean): void => {
    const window = createWindow(windowOptions(state, paths.preload, paths.checkMode, port))
    mainWindow = window
    window.once('ready-to-show', () => present(window, 'first-show', quiet))
    // WHY the normal bounds: a full-screen or minimized window keeps its last normal size.
    window.on('close', () => keep(window.getNormalBounds()))
    window.on('closed', () => {
      mainWindow = null
    })
  }

  app.on('second-instance', (_event, argv) => {
    if (!app.isReady()) return
    const quiet = argv.includes(NO_FOCUS_FLAG)
    if (mainWindow) present(mainWindow, 'second-instance', quiet)
    else openWindow(quiet)
  })
  app.on('activate', () => {
    if (app.isReady() && !mainWindow) openWindow(false)
  })
  // WHY quit: the app has no tray. The hub is its own process and keeps running.
  app.on('window-all-closed', () => app.quit())
  app.on('will-quit', (event) => {
    if (!paths.checkMode) return
    // A check app ends at once. The window state is saved already.
    // WHY exit and not quit: after preventDefault, a second quit did not end the app (x-pdf main/index.ts:248-249).
    event.preventDefault()
    app.exit(0)
  })

  // Writes a first or converted state file at once.
  keep({})

  void app.whenReady().then(() => {
    serveAppFiles(paths.appDir, hubHost(port))
    ipcMain.on('x-starter:window-color', (event, color: unknown) => {
      if (!mainWindow || !fromMainPage(event, mainWindow.webContents) || !isColor(color)) return
      mainWindow.setBackgroundColor(color)
      keep({ color })
    })
    openWindow(paths.quietStart)
  })
}
