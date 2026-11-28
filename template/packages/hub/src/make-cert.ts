import { execFileSync } from 'node:child_process'
import { X509Certificate } from 'node:crypto'
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { loadMachines } from '../../../scripts/lib/machines.mjs'
import { certNames, lanIpv4 } from './host-names'
import { checkCaroot, defaultCaroot, missingCaMessage, mkcertArgs } from './make-cert-logic'
import { REPO_ROOT, tlsDir } from './paths'
import { caSummary, certProblems, readTls, tlsPath } from './tls'

// Makes the TLS certificate of the hub with mkcert. Run it with `pnpm cert`.
// Adapted from x-habit packages/hub/src/make-cert.ts.
//
// - mkcert signs the certificate with the shared CA in the CAROOT folder.
// - This script never reads, copies or prints rootCA-key.pem. mkcert reads it.
// - This script copies only the public rootCA.pem, as .tls/ca.pem.
// - This script never runs `mkcert -install`.
// - The host names come from machines.json. Without that file, the script stops.
//
// WHY the CAROOT is set here: in some shells, XDG variables make `mkcert -CAROOT` name an empty folder.
// Then mkcert makes a new CA.

function main(): void {
  const machines = loadMachines()
  const names = certNames({ hubHost: machines.hubHost, lanInterface: machines.lanInterface }, lanIpv4(machines.lanInterface))
  const caroot = process.env['CAROOT'] || defaultCaroot(os.homedir(), process.platform)
  checkCaroot(caroot, REPO_ROOT)
  const caFile = path.join(caroot, 'rootCA.pem')
  if (!existsSync(caFile)) throw new Error(missingCaMessage(caFile))

  const folder = tlsDir()
  mkdirSync(folder, { recursive: true, mode: 0o700 })
  chmodSync(folder, 0o700)
  try {
    // mkcert comes from the PATH of the user.
    execFileSync('mkcert', mkcertArgs(tlsPath('cert.pem', folder), tlsPath('key.pem', folder), names), {
      env: { ...process.env, CAROOT: caroot },
      stdio: ['ignore', 'pipe', 'pipe'],
    })
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error && error.code === 'ENOENT') throw new Error('mkcert is not on the PATH. Install mkcert, then run pnpm cert again.')
    const stderr = error && typeof error === 'object' && 'stderr' in error ? String(error.stderr).trim() : ''
    throw new Error(`mkcert could not make the certificate: ${stderr || (error instanceof Error ? error.message : String(error))}`)
  }
  // The public part of the CA only.
  writeFileSync(tlsPath('ca.pem', folder), readFileSync(caFile, 'utf-8'))
  for (const name of ['cert.pem', 'key.pem', 'ca.pem'] as const) chmodSync(tlsPath(name, folder), 0o600)

  const files = readTls(folder)
  if (!files) throw new Error('The certificate files are missing after mkcert ran.')
  const problems = certProblems(files, names)
  if (problems.length > 0) throw new Error(`The new certificate does not fit: ${problems.join('. ')}.`)

  const leaf = new X509Certificate(files.cert)
  const ca = caSummary(files.ca)
  console.log(`Wrote cert.pem, key.pem and ca.pem in ${folder} (mode 600).`)
  console.log(`Names: ${names.join(', ')}`)
  console.log(`Valid until ${new Date(Date.parse(leaf.validTo)).toISOString()}`)
  console.log(`CA: ${ca.commonName ?? 'unknown'}, SHA-256 ${ca.fingerprint}`)
  console.log('The CA key stayed in the CAROOT folder. Restart the hub to use the new certificate.')
}

try {
  main()
} catch (error) {
  console.error(`make-cert: ${error instanceof Error ? error.message : String(error)}`)
  process.exit(1)
}
