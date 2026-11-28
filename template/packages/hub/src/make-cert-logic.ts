import path from 'node:path'

// The pure rules of make-cert.ts, so that a test runs them without mkcert (guideline 4.5).

// The folder of the shared mkcert CA, when CAROOT is not set.
export function defaultCaroot(home: string, platform: NodeJS.Platform): string {
  return platform === 'darwin' ? path.join(home, 'Library', 'Application Support', 'mkcert') : path.join(home, '.local', 'share', 'mkcert')
}

// True when the folder is the repo or a folder inside it.
export function insideRepo(folder: string, repoRoot: string): boolean {
  const relative = path.relative(path.resolve(repoRoot), path.resolve(folder))
  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative))
}

// Stops the script when the CA folder is inside the repo. A CA key there can reach a commit.
export function checkCaroot(caroot: string, repoRoot: string): void {
  if (insideRepo(caroot, repoRoot)) {
    throw new Error(`The CAROOT folder ${caroot} is inside the repository. A CA key there can reach a commit. Use a folder outside the repository.`)
  }
}

// The arguments of mkcert. There is no -install: the CA stays out of the trust store of this machine.
export function mkcertArgs(certFile: string, keyFile: string, names: string[]): string[] {
  return ['-cert-file', certFile, '-key-file', keyFile, ...names]
}

export function missingCaMessage(caFile: string): string {
  return `No ${caFile}. Make the shared CA once with mkcert, outside the repository. This script never runs mkcert -install.`
}
