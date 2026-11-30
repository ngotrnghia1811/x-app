// @ts-check
// The pure rules of "pnpm export:public" (Q-A 2:1.2 to 2:2.2). No file work and no git here.
// The scrub file lives outside the kit. This code holds no personal word.

export const APPS = ['x-app', 'x-editor', 'x-pdf', 'x-habit', 'x-browser']
export const COMMIT_SUBJECT = 'chore: first public snapshot'
const LICENSE_YEAR = 2026
const IMAGE_EXTENSIONS = ['.png', '.jpg', '.jpeg', '.gif', '.webp', '.pdf']

// ---- Scrub rules ----

/** @param {string} text */
const escapeRegExp = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** @param {string[]} words The longest word comes first, so that a path wins over the name inside it. */
const longestFirst = (words) => [...words].sort((a, b) => b.length - a.length || a.localeCompare(b))

/**
 * Check the scrub file and turn it into rules.
 * The file holds "replace" (word to placeholder), "scan" (more words to look for), "keep" (text that may stay) and "owner".
 * @param {unknown} json
 */
export function parseScrub(json) {
  if (typeof json !== 'object' || json === null || Array.isArray(json)) throw new Error('the scrub file must hold one JSON object')
  const { replace = {}, scan = [], keep = [], owner } = /** @type {Record<string, any>} */ (json)
  if (typeof replace !== 'object' || replace === null || Array.isArray(replace)) throw new Error('"replace" must be an object: word to placeholder')
  if (!Array.isArray(scan) || !Array.isArray(keep)) throw new Error('"scan" and "keep" must be lists of text')
  if (![...scan, ...keep, ...Object.keys(replace), ...Object.values(replace)].every((item) => typeof item === 'string')) throw new Error('"replace", "scan" and "keep" hold text only')
  if (typeof owner?.login !== 'string' || typeof owner?.email !== 'string' || owner.login === '' || owner.email === '') {
    throw new Error('"owner" must have a "login" and an "email" for the license and the commit')
  }
  /** @type {Map<string, string>} */
  const target = new Map()
  for (const [from, to] of Object.entries(/** @type {Record<string, string>} */ (replace))) {
    if (from === '') throw new Error('"replace" holds an empty word')
    if (target.has(from.toLowerCase())) throw new Error(`"replace" holds "${from}" twice, with another case`)
    target.set(from.toLowerCase(), to)
  }
  const froms = longestFirst([...target.keys()])
  const keeps = longestFirst(keep)
  return {
    owner: /** @type {{ login: string, email: string }} */ (owner),
    target,
    // WHY one pattern: a new text is never replaced again. The longest word is first, so it wins.
    pattern: froms.length === 0 ? null : new RegExp(froms.map(escapeRegExp).join('|'), 'gi'),
    keepPattern: keeps.length === 0 ? null : new RegExp(`(${keeps.map(escapeRegExp).join('|')})`, 'i'),
    words: [...new Set([...froms, ...scan.map((word) => word.toLowerCase())])],
  }
}

/** @typedef {ReturnType<typeof parseScrub>} Rules */

/**
 * Replace every scrub word, with any case. Text that matches the keep list stays as it is.
 * @param {string} text @param {Rules} rules
 * @returns {{ text: string, counts: Map<string, number> }}
 */
export function scrubText(text, rules) {
  /** @type {Map<string, number>} */
  const counts = new Map()
  const { pattern, keepPattern, target } = rules
  /** @param {string} part */
  const swap = (part) => (pattern === null ? part : part.replace(pattern, (found) => {
    const key = found.toLowerCase()
    counts.set(key, (counts.get(key) ?? 0) + 1)
    return target.get(key) ?? found
  }))
  // WHY split: with one capture group, the odd parts are the kept text.
  const parts = keepPattern === null ? [text] : text.split(keepPattern)
  return { text: parts.map((part, i) => (i % 2 === 1 ? part : swap(part))).join(''), counts }
}

/** The path of a file with the scrub words replaced. @param {string} relative @param {Rules} rules */
export const scrubName = (relative, rules) => scrubText(relative, rules).text

/**
 * The lines of a text that still hold a scrub word, with any case. Kept text does not count.
 * @param {string} text @param {Rules} rules
 * @returns {{ line: number, word: string }[]}
 */
export function findHits(text, rules) {
  /** @type {{ line: number, word: string }[]} */
  const hits = []
  text.split('\n').forEach((line, index) => {
    const rest = (rules.keepPattern === null ? line : line.split(rules.keepPattern).filter((_, i) => i % 2 === 0).join(' ')).toLowerCase()
    for (const word of rules.words) if (rest.includes(word)) hits.push({ line: index + 1, word })
  })
  return hits
}

/**
 * True when the bytes are no UTF-8 text: a zero byte, or a byte that UTF-8 does not allow.
 * A rewrite of such a file as text would break it, so the export copies it as it is.
 * @param {Uint8Array} bytes
 */
export function isBinary(bytes) {
  if (bytes.includes(0)) return true
  const buffer = Buffer.from(bytes)
  return !Buffer.from(buffer.toString('utf8')).equals(buffer)
}

/** @param {string} file */
export const isImage = (file) => IMAGE_EXTENSIONS.some((extension) => file.toLowerCase().endsWith(extension))

// ---- Drop rules (Q-A 2:1.5) ----

// WHY the top level only: x-pdf has source code in packages/editor/src/issues. Only the root folder holds run data.
const ROOT_DROPPED = new Set(['.opencode', '.opencode-v2', 'check-logs', 'issues', 'release', '.tls'])
const FOLDER_DROPPED = new Set(['node_modules', 'pplx-research-reports', '.git'])
const KEY_EXTENSIONS = ['.pem', '.key', '.p12', '.pfx']
// WHY: tokens.ts and tokens.css hold design tokens. They are source code, so they stay.
const SOURCE_EXTENSIONS = ['.ts', '.tsx', '.mts', '.cts', '.js', '.jsx', '.mjs', '.cjs', '.css']

/**
 * The reason to leave a file out of the public copy, or null to keep it.
 * @param {string} relative a path with "/" below the repo root
 * @returns {string | null}
 */
export function dropReason(relative) {
  const parts = relative.split('/')
  const name = parts.at(-1) ?? ''
  const dot = name.lastIndexOf('.')
  const extension = dot > 0 ? name.slice(dot).toLowerCase() : ''
  if (ROOT_DROPPED.has(parts[0] ?? '')) return `run data or agent folder ${parts[0]}`
  if (parts.some((part) => FOLDER_DROPPED.has(part))) return 'dependency, research or git folder'
  if (name === '.env' || (name.startsWith('.env.') && name !== '.env.example')) return 'env file'
  if (KEY_EXTENSIONS.includes(extension)) return 'key file'
  if (/token/i.test(name) && !SOURCE_EXTENSIONS.includes(extension)) return 'token file'
  return null
}

// ---- Texts that the export adds (Q-A 2:1.4, Q-A 2:2.2 D4) ----

/** The standard MIT text. @param {string} login */
export function licenseText(login) {
  return [
    'MIT License',
    '',
    `Copyright (c) ${LICENSE_YEAR} ${login}`,
    '',
    'Permission is hereby granted, free of charge, to any person obtaining a copy',
    'of this software and associated documentation files (the "Software"), to deal',
    'in the Software without restriction, including without limitation the rights',
    'to use, copy, modify, merge, publish, distribute, sublicense, and/or sell',
    'copies of the Software, and to permit persons to whom the Software is',
    'furnished to do so, subject to the following conditions:',
    '',
    'The above copyright notice and this permission notice shall be included in all',
    'copies or substantial portions of the Software.',
    '',
    'THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR',
    'IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,',
    'FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE',
    'AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER',
    'LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,',
    'OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE',
    'SOFTWARE.',
    '',
  ].join('\n')
}

/**
 * The README of a copy. It ends with a "## License" section. An old "## License" section is replaced, so a re-run adds no second one.
 * The README of x-app names its repos with "<owner>". The copy gets the login there.
 * @param {string} readme @param {string} app @param {string} login
 */
export function patchReadme(readme, app, login) {
  const text = app === 'x-app' ? readme.replaceAll('<owner>', login) : readme
  const section = ['## License', '', 'MIT. See LICENSE.', ...(app === 'x-app' ? [] : ['', `Part of the x-app family: https://github.com/${login}/x-app`])]
  const lines = text.replace(/\n+$/, '').split('\n')
  const start = lines.findIndex((line) => line.trim() === '## License')
  if (start < 0) return [...lines, '', ...section, ''].join('\n')
  const next = lines.findIndex((line, i) => i > start && line.startsWith('## '))
  const tail = next < 0 ? [] : ['', ...lines.slice(next)]
  return [...lines.slice(0, start), ...section, ...tail, ''].join('\n')
}

// ---- Report ----

/**
 * One line for each app.
 * @param {{ name: string, sha: string, copied: number, dropped: number, changed: number, replacements: number, hits: number, images: number }} stats
 */
export const summaryLine = (stats) =>
  `${stats.name} (${stats.sha.slice(0, 7)}): copied ${stats.copied}, dropped ${stats.dropped}, scrubbed ${stats.changed} files with ${stats.replacements} replacements, hits left ${stats.hits}, images ${stats.images}`
