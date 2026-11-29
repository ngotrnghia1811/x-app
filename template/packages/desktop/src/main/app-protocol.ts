import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { protocol } from 'electron'
import { contentType } from '../../../hub/src/static-files'

// The app serves its own copy of the web build under x-starter://app/. Adapted from x-habit app-protocol.ts.
// WHY a secure custom scheme: IndexedDB works with no hub.
export const APP_SCHEME = 'x-starter'
export const APP_URL = `${APP_SCHEME}://app/`

export function isAppPage(value: string): boolean {
  try {
    const url = new URL(value)
    return url.protocol === `${APP_SCHEME}:` && url.host === 'app' && !url.username && !url.password
  } catch {
    return false
  }
}

// The part of an IPC event that the rule reads.
export interface IpcSource {
  sender: unknown
  senderFrame: { url: string } | null
}

// WHY: the main process listens only to the app page of the main window.
export function fromMainPage(event: IpcSource, mainContents: unknown): boolean {
  return Boolean(mainContents) && event.sender === mainContents && isAppPage(event.senderFrame?.url ?? '')
}

export function registerAppScheme(): void {
  protocol.registerSchemesAsPrivileged([{ scheme: APP_SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } }])
}

// The page loads its own files and talks to the hub of this machine. Nothing else is open.
export function contentSecurityPolicy(hubHost: string): string {
  return [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    `connect-src 'self' ws://${hubHost}`,
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'none'",
  ].join('; ')
}

// The file of a request, or null for a request outside the app origin or the build folder.
export function appFile(root: string, requestUrl: string): string | null {
  try {
    if (!isAppPage(requestUrl)) return null
    const pathname = decodeURIComponent(new URL(requestUrl).pathname)
    const file = path.resolve(root, pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, ''))
    return file.startsWith(root + path.sep) ? file : null
  } catch {
    return null
  }
}

export function serveAppFiles(root: string, hubHost: string): void {
  protocol.handle(APP_SCHEME, async (request) => {
    const file = appFile(root, request.url)
    if (!file) return new Response('Not found\n', { status: 404 })
    try {
      const body = await readFile(file)
      const headers: Record<string, string> = { 'content-type': contentType(file), 'cache-control': 'no-cache' }
      if (file.endsWith('.html')) headers['content-security-policy'] = contentSecurityPolicy(hubHost)
      return new Response(body, { status: 200, headers })
    } catch {
      return new Response('Not found\n', { status: 404 })
    }
  })
}
