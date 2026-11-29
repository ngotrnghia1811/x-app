import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, renameSync, rmSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Plugin } from 'vite'
import { defineConfig } from 'vitest/config'
import { iconPng } from './build/icon-png.ts'
import { serviceWorkerSource } from './build/service-worker-source.ts'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const DIST = path.join(HERE, 'dist')
// WHY a side folder: the hub serves dist while the build runs. A half-written dist would break open pages (guideline 4.3).
const NEXT = path.join(HERE, 'dist.next')
const OLD = path.join(HERE, 'dist.old')

// The install manifest. The colors are the Light tokens of src/style.css: --ac for the theme, --bg for the background.
const MANIFEST = {
  name: 'X Starter',
  short_name: 'X Starter',
  start_url: '/',
  scope: '/',
  display: 'standalone',
  background_color: '#eceef4',
  theme_color: '#1f4fbf',
  icons: [
    { src: '/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
    { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
    { src: '/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
  ],
}

// Adds the icons and the manifest to the build. Writes the service worker with the list of every file.
// Adapted from the appShell plugin of x-habit packages/app/vite.config.ts.
function appShell(): Plugin {
  return {
    name: 'x-starter-app-shell',
    apply: 'build',
    // WHY post: the HTML plugin of Vite must add index.html to the bundle first.
    enforce: 'post',
    generateBundle(_options, bundle) {
      const emitted: string[] = []
      const emit = (fileName: string, source: string | Uint8Array): void => {
        this.emitFile({ type: 'asset', fileName, source })
        emitted.push(fileName)
      }
      emit('icon-192.png', iconPng(192))
      emit('icon-512.png', iconPng(512))
      emit('icon-maskable-512.png', iconPng(512, true))
      emit('manifest.webmanifest', JSON.stringify(MANIFEST, null, 2))
      const names = [...new Set([...Object.keys(bundle), ...emitted])].sort()
      const hash = createHash('sha256')
      for (const name of names) {
        hash.update(name)
        const item = bundle[name]
        if (!item) continue
        hash.update(item.type === 'chunk' ? item.code : typeof item.source === 'string' ? item.source : Buffer.from(item.source))
      }
      const buildId = hash.digest('hex').slice(0, 16)
      const files = names.filter((name) => !name.endsWith('.map')).map((name) => `/${name}`)
      this.emitFile({ type: 'asset', fileName: 'service-worker.js', source: serviceWorkerSource(buildId, files) })
    },
    // Move the finished build into place. The old dist goes away only after the new one is in place.
    closeBundle() {
      rmSync(OLD, { recursive: true, force: true })
      if (existsSync(DIST)) renameSync(DIST, OLD)
      renameSync(NEXT, DIST)
      rmSync(OLD, { recursive: true, force: true })
    },
  }
}

// The commit of the build, for Settings, About. "with changes" when the working tree has changes.
function buildCommit(): string {
  try {
    const git = (...args: string[]): string => execFileSync('git', args, { cwd: HERE, encoding: 'utf8' }).trim()
    const head = git('rev-parse', '--short', 'HEAD')
    return git('status', '--porcelain') === '' ? head : `${head} with changes`
  } catch {
    return 'unknown'
  }
}

const PACKAGE = JSON.parse(readFileSync(path.join(HERE, 'package.json'), 'utf8')) as { version: string }

export default defineConfig({
  // WHY relative asset paths: the Mac app loads the same build from its own files (guideline 4.4).
  base: './',
  plugins: [appShell()],
  define: {
    __X_STARTER_VERSION__: JSON.stringify(PACKAGE.version),
    __X_STARTER_COMMIT__: JSON.stringify(buildCommit()),
  },
  build: {
    outDir: NEXT,
    emptyOutDir: true,
  },
  test: {
    include: ['src/**/*.test.ts', 'build/**/*.test.ts'],
    environment: 'node',
  },
})
