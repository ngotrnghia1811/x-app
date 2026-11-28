// The ports and times of the hub. The new-app script rewrites PORT_BLOCK, which is the only fixed port in the code (Q-A 4.2, Q-A 6.6).

// The first port of the ten ports of this app (docs/x-app-guideline.md, section 3).
export const PORT_BLOCK = 17100
// Hub HTTP is block + 7 and hub HTTPS is block + 8.
export const DEFAULT_HTTP_PORT = PORT_BLOCK + 7
export const DEFAULT_HTTPS_PORT = PORT_BLOCK + 8

// WHY 10 s: a room that no device uses leaves the memory after this time (x-pdf sync-hub.ts:130).
export const DEFAULT_UNLOAD_GRACE_MS = 10_000

function numberFromEnv(env: NodeJS.ProcessEnv, name: string, fallback: number, min: number, max: number): number {
  const text = env[name]
  if (text === undefined || text === '') return fallback
  const value = Number(text)
  if (!Number.isInteger(value) || value < min || value > max) throw new Error(`${name} must be a whole number from ${min} to ${max}, not "${text}".`)
  return value
}

// WHY environment variables: a check starts the hub on free ports, so that it never clashes with the hub of the user.
export function serverPorts(env: NodeJS.ProcessEnv = process.env): { http: number; https: number } {
  return {
    http: numberFromEnv(env, 'X_STARTER_HUB_PORT', DEFAULT_HTTP_PORT, 1, 65535),
    https: numberFromEnv(env, 'X_STARTER_HUB_TLS_PORT', DEFAULT_HTTPS_PORT, 1, 65535),
  }
}

// WHY a test value: check:sync sets a short grace, so that it does not wait 10 s.
export function unloadGraceMs(env: NodeJS.ProcessEnv = process.env): number {
  return numberFromEnv(env, 'X_STARTER_HUB_UNLOAD_MS', DEFAULT_UNLOAD_GRACE_MS, 0, 600_000)
}

// WHY all interfaces by default: the iPad on the Wi-Fi reaches the hub by the LAN address. A check binds 127.0.0.1.
export function bindHost(env: NodeJS.ProcessEnv = process.env): string {
  const fromEnv = env['X_STARTER_HUB_BIND']
  return fromEnv !== undefined && fromEnv !== '' ? fromEnv : '0.0.0.0'
}
