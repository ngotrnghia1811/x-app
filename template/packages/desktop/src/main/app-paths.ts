import path from 'node:path'
import { STATE_FILE } from './state-file'
import { NO_FOCUS_FLAG } from './window-present'

// The folders and switches of the app. Adapted from x-habit packages/desktop/src/main/app-paths.ts.
//
// - X_STARTER_DATA_DIR: the data folder, in place of the real one. Each check uses a temp folder.
// - X_STARTER_CHECK_MODE=1: the app puts no window on the screen. See check-mode.ts.
// - Argument --no-focus: the first window comes up without the focus. The install script uses it.

export interface AppFacts {
  env: Record<string, string | undefined>
  argv: readonly string[]
  // The folder of the system for app data, for example "Application Support" or ".config".
  appData: string
  // The folder of this package in the repo.
  appPath: string
  resourcesPath: string
  packaged: boolean
  // The folder of the main bundle.
  mainDir: string
}

export function appPaths(facts: AppFacts) {
  // WHY a fixed name: Electron would name the folder after the package (guideline 3).
  const dataDir = facts.env['X_STARTER_DATA_DIR']
  const userData = dataDir ? path.resolve(dataDir) : path.join(facts.appData, 'x-starter')
  return {
    // The state file and the Chromium profile are both in this folder.
    userData,
    stateFile: path.join(userData, STATE_FILE),
    // WHY two places: the installed app carries its own web build.
    appDir: facts.packaged ? path.join(facts.resourcesPath, 'app') : path.resolve(facts.appPath, '..', 'app', 'dist'),
    preload: path.join(facts.mainDir, '..', 'preload', 'preload.cjs'),
    checkMode: facts.env['X_STARTER_CHECK_MODE'] === '1',
    quietStart: facts.argv.includes(NO_FOCUS_FLAG),
  }
}
