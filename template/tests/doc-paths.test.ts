import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { ROOT } from '../scripts/lib/check-lib.mjs'

// A doc that names a missing path sends an agent the wrong way (docs/x-app-guideline.md section 9).
// WHY this list: "pnpm new-app" copies these docs into the new app, so they are missing in the template (Q-A 2.3 D4).
const COPIED_BY_NEW_APP = ['docs/x-app-guideline.md', 'docs/replacement-method.md', 'docs/question-bank.md']

// The git-ignored entries name folders and files that a clean checkout does not hold.
const ignored = fs.readFileSync(path.join(ROOT, '.gitignore'), 'utf8').split('\n').map((line) => line.trim()).filter(Boolean)

/** The backticked words that look like a repo path: they hold a slash or end with a file type. */
function docPaths(text: string): string[] {
  const words = [...text.matchAll(/`([^`\s]+)`/g)].map((m) => m[1] ?? '')
  return words.filter((word) => !word.startsWith('~') && (word.includes('/') || /\.(?:md|mjs|ts|json|sh|yaml)$/.test(word)))
}

describe('paths named in AGENTS.md', () => {
  it('reads the paths of a sample', () => {
    expect(docPaths('Run `pnpm test` with `scripts/dev/cleanenv.sh`. Keep `X_STARTER_*` and `machines.json`. Data: `~/.config/x-starter/`.')).toEqual(['scripts/dev/cleanenv.sh', 'machines.json'])
  })

  it('names only paths that exist, are ignored, or that new-app copies in', () => {
    const named = docPaths(fs.readFileSync(path.join(ROOT, 'AGENTS.md'), 'utf8'))
    expect(named.length).toBeGreaterThan(5)
    const missing = named.filter((p) => {
      if (COPIED_BY_NEW_APP.includes(p) || ignored.includes(p)) return false
      // WHY machines.json: pnpm machines writes it from the intake answers, and the repo ships machines.example.json (Q-A 2.3 D3).
      if (p === 'machines.json') return !fs.existsSync(path.join(ROOT, 'machines.example.json'))
      // A glob names the folder before its first star.
      const plain = p.split('*')[0] ?? p
      return !fs.existsSync(path.join(ROOT, plain))
    })
    expect(missing).toEqual([])
  })
})
