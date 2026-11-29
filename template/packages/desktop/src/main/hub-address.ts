import { DEFAULT_HTTP_PORT } from '../../../hub/src/config'

// The app talks to the hub on this machine over plain HTTP (Q-A 7.2, E1). The hub is its own process.
// Adapted from x-habit packages/desktop/src/main/hub-address.ts.

// WHY only in check mode: a check starts a test hub on a free port. A normal start uses the port of config.ts.
export function hubPort(env: Record<string, string | undefined> = process.env): number {
  const value = env['X_STARTER_HUB_PORT']
  if (env['X_STARTER_CHECK_MODE'] !== '1' || !value) return DEFAULT_HTTP_PORT
  const port = Number(value)
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error(`X_STARTER_HUB_PORT must be a port from 1 to 65535, not "${value}".`)
  return port
}

export function hubHost(port: number): string {
  return `127.0.0.1:${port}`
}
