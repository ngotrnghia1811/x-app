// @ts-check
// The pure rules of "pnpm export:public --history" (Q-A 2:5.2, Q-A 2:5.5). No file work and no git here.
// It reuses the scrub, drop and README rules of export-core.mjs, so there is one source of truth.
import { createHash } from 'node:crypto'
import { dropReason, isBinary, scrubName } from './export-core.mjs'

// ---- Git text formats ----

/**
 * The id that git gives a blob with these bytes. WHY here: a plan can tell if two trees are equal before git writes them.
 * @param {Uint8Array} bytes
 */
export const blobId = (bytes) => createHash('sha1').update(`blob ${bytes.length}\0`).update(bytes).digest('hex')

/**
 * The files of "git ls-tree -r -z". A submodule has the type "commit".
 * @param {Buffer} buffer
 * @returns {{ mode: string, type: string, oid: string, path: string }[]}
 */
export function parseLsTree(buffer) {
  const text = buffer.toString('utf8')
  if (!Buffer.from(text).equals(buffer)) throw new Error('a file name is not UTF-8 text')
  return text.split('\0').filter((record) => record !== '').map((record) => {
    const tab = record.indexOf('\t')
    const [mode = '', type = '', oid = ''] = record.slice(0, tab).split(' ')
    return { mode, type, oid, path: record.slice(tab + 1) }
  })
}

/**
 * The parts of a raw commit that the export needs. A date keeps the raw git form "<unix seconds> <zone>".
 * @param {Buffer} buffer
 */
export function parseCommit(buffer) {
  const cut = buffer.indexOf('\n\n')
  const body = cut < 0 ? Buffer.alloc(0) : buffer.subarray(cut + 2)
  const lines = buffer.toString('utf8', 0, cut < 0 ? buffer.length : cut).split('\n')
  /** @type {{ tree: string, parents: string[], author: Person | null, committer: Person | null, message: string }} */
  const commit = { tree: '', parents: [], author: null, committer: null, message: '' }
  for (const line of lines) {
    // WHY: a line that starts with a space goes on with the header before it (a signature).
    if (line.startsWith(' ')) continue
    const space = line.indexOf(' ')
    const key = line.slice(0, space)
    const value = line.slice(space + 1)
    if (key === 'tree') commit.tree = value
    else if (key === 'parent') commit.parents.push(value)
    else if (key === 'author' || key === 'committer') commit[key] = parsePerson(value)
    else if (key === 'encoding' && !['utf-8', 'utf8'].includes(value.toLowerCase())) throw new Error(`a commit has the encoding ${value}`)
  }
  if (commit.tree === '' || commit.author === null || commit.committer === null) throw new Error('a commit has no tree, author or committer')
  if (isBinary(body)) throw new Error('a commit message is not UTF-8 text')
  commit.message = body.toString('utf8')
  return commit
}

/** @typedef {{ name: string, email: string, date: string }} Person */

/** @param {string} value @returns {Person} */
function parsePerson(value) {
  const match = /^(.*?) <(.*)> (\d+ [+-]\d{4})$/.exec(value)
  if (match === null) throw new Error(`cannot read the person "${value}"`)
  return { name: match[1] ?? '', email: match[2] ?? '', date: match[3] ?? '' }
}

// ---- The plan of one commit ----

/** @template A, B @param {(arg: A) => B} fn */
export function memo(fn) {
  /** @type {Map<A, B>} */
  const seen = new Map()
  return (/** @type {A} */ arg) => {
    if (!seen.has(arg)) seen.set(arg, fn(arg))
    return /** @type {B} */ (seen.get(arg))
  }
}

/** @typedef {{ mode: string, kind: 'text' | 'readme' | 'symlink' | 'binary' | 'license', oid: string, id: string }} PlannedFile */

/**
 * Make the planner of one app. It turns the files of an old commit into the files of the new commit.
 * A file name stays unique after the scrub. A binary file takes the bytes of its newest version (Q-A 2:5.2).
 * @param {{
 *   rules: import('./export-core.mjs').Rules,
 *   binary: Set<string>,
 *   head: Map<string, string>,
 *   idOf: (kind: PlannedFile['kind'], oid: string) => string,
 * }} options
 * binary: the old blobs with binary bytes. head: old path to blob at the HEAD commit. idOf: the new blob id of a file.
 */
export function makePlanner({ rules, binary, head, idOf }) {
  const dropOf = memo(dropReason)
  const nameOf = memo((/** @type {string} */ file) => scrubName(file, rules))
  return function plan(/** @type {{ mode: string, type: string, oid: string, path: string }[]} */ entries) {
    /** @type {Map<string, PlannedFile>} */
    const files = new Map()
    const found = {
      dropped: /** @type {{ path: string, reason: string }[]} */ ([]),
      binaryDropped: /** @type {string[]} */ ([]),
      binaryReplaced: /** @type {string[]} */ ([]),
      submodules: /** @type {string[]} */ ([]),
    }
    for (const { mode, type, oid, path: old } of entries) {
      if (type === 'commit' || mode === '160000') {
        found.submodules.push(old)
        continue
      }
      const reason = dropOf(old)
      if (reason !== null) {
        found.dropped.push({ path: old, reason })
        continue
      }
      const name = nameOf(old)
      // WHY: the export writes its own LICENSE in every commit.
      if (name === 'LICENSE') continue
      /** @type {PlannedFile['kind']} */
      let kind
      let source = oid
      if (binary.has(oid)) {
        const newest = head.get(old)
        if (mode === '120000' || newest === undefined || !binary.has(newest)) {
          found.binaryDropped.push(old)
          continue
        }
        kind = 'binary'
        source = newest
        if (newest !== oid) found.binaryReplaced.push(old)
      } else {
        kind = mode === '120000' ? 'symlink' : name === 'README.md' ? 'readme' : 'text'
      }
      if (files.has(name)) throw new Error(`${old} and another file get the same name ${name} after the scrub`)
      files.set(name, { mode, kind, oid: source, id: idOf(kind, source) })
    }
    files.set('LICENSE', { mode: '100644', kind: 'license', oid: '', id: idOf('license', '') })
    for (const name of files.keys()) {
      for (let slash = name.indexOf('/'); slash >= 0; slash = name.indexOf('/', slash + 1)) {
        if (files.has(name.slice(0, slash))) throw new Error(`${name.slice(0, slash)} is a file and a folder after the scrub`)
      }
    }
    return { files, ...found }
  }
}

/**
 * One id for a list of files. Two commits with the same key hold the same tree.
 * @param {Map<string, { mode: string, id: string }>} files
 */
export function treeKey(files) {
  const lines = [...files].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([file, { mode, id }]) => `${mode} ${id} ${file}`)
  return createHash('sha1').update(lines.join('\n')).digest('hex')
}

/**
 * The paths where two trees differ. A tree is a map of path to "mode id".
 * @param {Map<string, string>} a @param {Map<string, string>} b
 */
export function diffTrees(a, b) {
  const paths = new Set([...a.keys(), ...b.keys()])
  return [...paths].filter((file) => a.get(file) !== b.get(file)).sort()
}

// ---- Secret-like text (Q-A 2:5.5). It reports a kind and a length. It never keeps the value. ----

const SECRET_KINDS = /** @type {[string, RegExp][]} */ ([
  ['google client secret', /GOCSPX-[A-Za-z0-9_-]+/g],
  ['google api key', /AIza[0-9A-Za-z_-]{35}/g],
  ['anthropic key', /sk-ant-[A-Za-z0-9_-]+/g],
  ['github token', /gh[po]_[A-Za-z0-9]{20,}/g],
  ['slack token', /xox[bp]-[A-Za-z0-9-]{10,}/g],
  ['private key', /-----BEGIN [A-Z ]*PRIVATE KEY/g],
  ['google client id', /[0-9]{8,}-[0-9a-z]{8,}\.apps\.googleusercontent\.com/g],
  ['aws access key', /AKIA[0-9A-Z]{16}/g],
])

/**
 * @param {string} text
 * @returns {{ kind: string, line: number, length: number }[]}
 */
export function findSecrets(text) {
  /** @type {{ kind: string, line: number, length: number }[]} */
  const found = []
  text.split('\n').forEach((line, index) => {
    for (const [kind, pattern] of SECRET_KINDS) for (const match of line.matchAll(pattern)) found.push({ kind, line: index + 1, length: match[0].length })
  })
  return found
}

// ---- Report ----

/**
 * The list of drop reasons with the count of paths.
 * @param {Map<string, string>} dropped path to reason
 * @returns {[string, number][]}
 */
export function dropReasons(dropped) {
  /** @type {Map<string, number>} */
  const counts = new Map()
  for (const reason of dropped.values()) counts.set(reason, (counts.get(reason) ?? 0) + 1)
  return [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
}

/**
 * The line about the old tip of the output. It says if a plain push works.
 * @param {{ oldTip: string | null, inNew: boolean, isAncestor: boolean }} state
 */
export function fastForwardLine({ oldTip, inNew, isAncestor }) {
  if (oldTip === null) return 'no old copy'
  const answer = inNew && isAncestor ? 'yes, a plain push works' : 'no, a force push is needed'
  return `old tip ${oldTip.slice(0, 7)} is in the new history: ${answer}`
}

/**
 * One line for each app.
 * @param {{ name: string, sha: string, sourceCommits: number, newCommits: number, pruned: number, dropped: number, binaryReplaced: number, binaryDropped: number, blobsScanned: number, hits: number, secrets: number, seconds: number }} stats
 */
export const historySummaryLine = (stats) =>
  `${stats.name} (${stats.sha.slice(0, 7)}): source commits ${stats.sourceCommits}, new commits ${stats.newCommits}, pruned ${stats.pruned}, files dropped ${stats.dropped}, binary paths replaced ${stats.binaryReplaced}, binary paths dropped ${stats.binaryDropped}, blobs scanned ${stats.blobsScanned}, hits left ${stats.hits}, secret-like findings ${stats.secrets}, time ${stats.seconds.toFixed(1)} s`
