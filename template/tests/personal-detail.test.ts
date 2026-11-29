import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { ROOT } from '../scripts/lib/check-lib.mjs'

// The template serves any user, so it holds no personal machine detail (Q-A 1.3).
// WHY the patterns are built from parts: this file must not match its own scan.
const slash = '/'
const RULES: { name: string, pattern: RegExp }[] = [
  { name: 'user home path', pattern: new RegExp(`${slash}(?:Users|home)${slash}[A-Za-z0-9_.-]+`) },
  { name: 'private IPv4 address', pattern: new RegExp(String.raw`\b(?:10(?:\.\d{1,3}){3}|(?:192\.168|172\.(?:1[6-9]|2\d|3[01]))(?:\.\d{1,3}){2})\b`) },
  { name: 'email address', pattern: new RegExp(String.raw`[A-Za-z0-9._%+-]+` + '@' + String.raw`[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}`) },
]
// WHY .tls: it holds a private key. No test reads it (guideline 4.5).
// WHY release: electron-builder writes the packed app there. It holds the files of Electron.
const SKIP = new Set(['node_modules', 'check-logs', 'release', '.git', '.tls', 'pnpm-lock.yaml'])

function textFiles(dir: string): string[] {
  const out: string[] = []
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP.has(entry.name)) continue
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) out.push(...textFiles(full))
    else if (entry.isFile()) out.push(full)
  }
  return out
}

const findings = (text: string) => RULES.filter((rule) => rule.pattern.test(text)).map((rule) => rule.name)

describe('personal detail scan', () => {
  it('finds each kind of detail in a sample', () => {
    expect(findings(['', 'Users', 'someone', 'repo'].join('/'))).toEqual(['user home path'])
    expect(findings(['', 'home', 'someone'].join('/'))).toEqual(['user home path'])
    expect(findings(['192', '168', '1', '20'].join('.'))).toEqual(['private IPv4 address'])
    expect(findings(['10', '0', '0', '5'].join('.'))).toEqual(['private IPv4 address'])
    expect(findings(['someone', 'mail.example'].join('@'))).toEqual(['email address'])
    expect(findings('vitest 5.1.1, version 10.4.1, @types/node, <hub-host>.local, ~/Library/Application Support/x-starter/')).toEqual([])
    expect(findings(['127', '0', '0', '1'].join('.'))).toEqual([])
  })

  it('finds none in the text files of the template', () => {
    const files = textFiles(ROOT)
    expect(files.length).toBeGreaterThan(10)
    const hits = files.flatMap((file) => findings(fs.readFileSync(file, 'utf8')).map((name) => `${path.relative(ROOT, file)}: ${name}`))
    expect(hits).toEqual([])
  })
})
