import path from 'node:path'
import { fileURLToPath } from 'node:url'

// The folders of the hub. The hub is at packages/hub/src, so the repo root is three levels up.

export const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
// The build of the web app. The hub only serves these files. It imports no code from packages/app (guideline 4.2).
export const APP_DIST_DIR = path.join(REPO_ROOT, 'packages', 'app', 'dist')

// The TLS folder. It is in .gitignore and holds a private key. X_STARTER_TLS_DIR moves it, so that a check never reads the real one.
export function tlsDir(env: NodeJS.ProcessEnv = process.env): string {
  const fromEnv = env['X_STARTER_TLS_DIR']
  return fromEnv !== undefined && fromEnv !== '' ? path.resolve(fromEnv) : path.join(REPO_ROOT, '.tls')
}
