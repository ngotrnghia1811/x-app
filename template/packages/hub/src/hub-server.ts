import http from 'node:http'
import https from 'node:https'
import type { AddressInfo } from 'node:net'
import os from 'node:os'
import { type HostSource, hubHosts, lanIpv4, setupHosts } from './host-names'
import { isAllowedOrigin } from './origin-policy'
import { CA_CONTENT_TYPE, CA_FILE_NAME, CA_PATH, SETUP_PATH, setupPageHtml } from './setup-page'
import { sendText, serveStatic } from './static-files'
import { createHub, type Hub } from './sync-hub'
import type { TlsFiles } from './tls'

// The two servers of the hub. Adapted from x-habit packages/hub/src/hub-server.ts.
//
// - HTTP always runs. A check and a Mac app use it (Q-A 6.6, H2).
// - HTTPS starts only when the certificate files exist.
// - Both ports serve the app at "/", the sync socket at /sync/x-starter, and the setup page at /setup (H4).
// - The hub imports no code of packages/app. It only serves the files of the build (guideline 4.2).

export interface HubServerOptions {
  // A port of 0 lets the system pick one. The tests use it.
  httpPort: number
  httpsPort: number
  // The address to listen on. The hub uses 0.0.0.0, a check uses 127.0.0.1.
  bindHost: string
  dataDir: string
  // The app build that both ports serve.
  staticDir: string
  // null: the hub runs on plain HTTP only.
  tls: TlsFiles | null
  hostSource: HostSource
  unloadGraceMs?: number
  log?: (line: string) => void
}

export interface HubServer {
  hub: Hub
  // The ports that the servers use. The https port is 0 without a certificate.
  httpPort: number
  httpsPort: number
  close(): Promise<void>
}

function listen(server: http.Server | https.Server, port: number, host: string): Promise<void> {
  return new Promise((resolve, reject) => {
    server.once('error', (error: NodeJS.ErrnoException) => {
      reject(new Error(error.code === 'EADDRINUSE' ? `Port ${port} is in use. Stop the other program, or the other hub.` : error.message))
    })
    server.listen(port, host, () => resolve())
  })
}

function closeServer(server: http.Server | https.Server): Promise<void> {
  return new Promise((resolve) => {
    if (!server.listening) return resolve()
    server.close(() => resolve())
    server.closeAllConnections()
  })
}

function portOf(server: http.Server | https.Server): number {
  return (server.address() as AddressInfo).port
}

export async function startHubServer(options: HubServerOptions): Promise<HubServer> {
  const { tls, hostSource } = options
  // The real ports are known after listen. A port of 0 gives a port that the system picks.
  const ports = { http: options.httpPort, https: options.httpsPort }
  // WHY each time: the Wi-Fi address of the Mac can change while the hub runs.
  const hosts = (): string[] => hubHosts(hostSource, lanIpv4(hostSource.lanInterface), os.hostname())
  const allowOrigin = (origin: string | undefined): boolean => isAllowedOrigin(origin, { hosts, httpPort: ports.http, httpsPort: ports.https })
  const hub = await createHub({
    dataDir: options.dataDir,
    allowOrigin,
    ...(options.unloadGraceMs !== undefined ? { unloadGraceMs: options.unloadGraceMs } : {}),
    ...(options.log ? { log: options.log } : {}),
  })

  function handle(req: http.IncomingMessage, res: http.ServerResponse): void {
    // The same origin rule as the socket: a page of another site gets no file and no setup page.
    if (!allowOrigin(req.headers.origin)) return sendText(res, 403, 'Forbidden')
    const pathname = new URL(req.url ?? '/', 'http://x').pathname
    if (pathname === SETUP_PATH) {
      if (req.method !== 'GET' && req.method !== 'HEAD') return sendText(res, 405, 'Method not allowed')
      const names = setupHosts(hostSource, lanIpv4(hostSource.lanInterface), req.headers.host)
      const httpsUrls = tls ? names.map((name) => `https://${name}:${ports.https}/`) : []
      return sendText(res, 200, setupPageHtml({ httpsUrls, hasCa: tls !== null }), 'text/html; charset=utf-8')
    }
    if (pathname === CA_PATH) {
      if (!tls) return sendText(res, 404, 'Not found')
      // WHY attachment: a phone must save the file before it can install it.
      res.writeHead(200, { 'content-type': CA_CONTENT_TYPE, 'content-disposition': `attachment; filename="${CA_FILE_NAME}"`, 'cache-control': 'no-store' })
      return void res.end(tls.ca)
    }
    serveStatic(options.staticDir, req, res)
  }

  const httpsServer = tls ? https.createServer({ cert: tls.cert, key: tls.key }, handle) : null
  const httpServer = http.createServer(handle)
  if (httpsServer) hub.attach(httpsServer)
  hub.attach(httpServer)

  try {
    if (httpsServer) await listen(httpsServer, options.httpsPort, options.bindHost)
    await listen(httpServer, options.httpPort, options.bindHost)
  } catch (error) {
    await Promise.all([httpsServer ? closeServer(httpsServer) : undefined, closeServer(httpServer)])
    await hub.close()
    throw error
  }
  ports.http = portOf(httpServer)
  ports.https = httpsServer ? portOf(httpsServer) : 0

  let closing: Promise<void> | null = null
  return {
    hub,
    httpPort: ports.http,
    httpsPort: ports.https,
    close() {
      closing ??= (async () => {
        await hub.close()
        await Promise.all([httpsServer ? closeServer(httpsServer) : undefined, closeServer(httpServer)])
      })()
      return closing
    },
  }
}
