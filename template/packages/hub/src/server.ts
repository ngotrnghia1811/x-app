import { existsSync } from 'node:fs'
import path from 'node:path'
import { bindHost, serverPorts, unloadGraceMs } from './config'
import { hubDataDir } from './data-dir'
import { certNames, lanIpv4, readHostSource } from './host-names'
import { startHubServer } from './hub-server'
import { APP_DIST_DIR, tlsDir } from './paths'
import { certProblems, readTls } from './tls'

// The x-starter hub. Start it with `pnpm start`. Adapted from x-habit packages/hub/src/server.ts.
//
// - HTTP: the app, the sync socket and the setup page at /setup.
// - HTTPS: the same, only when the certificate files exist in .tls.
// The ports come from X_STARTER_HUB_PORT and X_STARTER_HUB_TLS_PORT, or from config.ts.

async function main(): Promise<void> {
  const ports = serverPorts()
  const hostSource = readHostSource()
  const tls = readTls()
  if (!tls) console.log(`No certificate in ${tlsDir()}. HTTPS stays off. Run pnpm cert to make one.`)
  else {
    const problems = certProblems(tls, certNames(hostSource, lanIpv4(hostSource.lanInterface)))
    if (problems.length > 0) console.warn(`Warning: the certificate does not fit this Mac (${problems.join('. ')}). Run: pnpm cert`)
  }
  if (!existsSync(path.join(APP_DIST_DIR, 'index.html'))) throw new Error('No build in packages/app/dist. Run: pnpm build')

  const dataDir = hubDataDir()
  const server = await startHubServer({
    httpPort: ports.http,
    httpsPort: ports.https,
    bindHost: bindHost(),
    dataDir,
    staticDir: APP_DIST_DIR,
    tls,
    hostSource,
    unloadGraceMs: unloadGraceMs(),
  })

  // The check scripts wait for this line.
  console.log(`x-starter hub is running. http=${server.httpPort} https=${tls ? server.httpsPort : 'off'}`)
  console.log(`Hub data folder: ${dataDir}`)
  console.log('Stop the hub with Ctrl+C.')

  const stop = (): void => {
    void server.close().finally(() => process.exit(0))
  }
  process.on('SIGINT', stop)
  process.on('SIGTERM', stop)
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error))
  process.exit(1)
})
