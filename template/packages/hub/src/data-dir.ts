import os from 'node:os'
import path from 'node:path'

// The hub data folder. It holds rooms/x-starter.ybin and is the hub/ subfolder of the app data folder (docs/x-app-guideline.md, section 3).
//
// WHY X_STARTER_DATA_DIR: a check runs the hub with a temp folder, so that it never touches the data of the user.

export function appDataDir(home: string, platform: string, env: NodeJS.ProcessEnv = process.env): string {
  const fromEnv = env['X_STARTER_DATA_DIR']
  if (fromEnv !== undefined && fromEnv !== '') return path.resolve(fromEnv)
  if (platform === 'darwin') return path.join(home, 'Library', 'Application Support', 'x-starter')
  return path.join(home, '.config', 'x-starter')
}

export function hubDataDir(env: NodeJS.ProcessEnv = process.env): string {
  return path.join(appDataDir(os.homedir(), process.platform, env), 'hub')
}
