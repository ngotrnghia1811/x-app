// @ts-check
// The git work of "pnpm export:public --history": read the commits of an app, rebuild them clean in a new repo and scan the result (Q-A 2:5.2).
// A source repo is read with read-only git commands. The new repo gets every new blob, tree and commit.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { dropReason, findHits, isBinary, licenseText, patchReadme, scrubName, scrubText } from './export-core.mjs'
import {
  blobId, diffTrees, dropReasons, fastForwardLine, findSecrets, makePlanner, memo, parseCommit, parseLsTree, treeKey,
} from './export-history-core.mjs'
import { DEFAULT_OUT, archiveInto, isInside, makeCopy } from './export-run.mjs'

// WHY not "../x-public": there the live repos of the one-commit copies have a remote.
export const DEFAULT_HISTORY_OUT = path.join(DEFAULT_OUT, 'history')
const CHUNK = 200
// WHY: these settings and the empty config files make a run give the same ids on every machine.
const NO_CONFIG = { GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_SYSTEM: '/dev/null', GIT_CONFIG_NOSYSTEM: '1', GIT_OPTIONAL_LOCKS: '0', GIT_NO_REPLACE_OBJECTS: '1' }
const WRITE = ['-c', 'core.autocrlf=false', '-c', 'core.safecrlf=false', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', '-c', 'gc.auto=0']

// ---- Git helpers ----

/** The env of a git run. It holds no GIT_ variable of the caller, and no user or system config. @param {Record<string, string>} [extra] */
function cleanEnv(extra = {}) {
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('GIT_')))
  return { ...env, ...NO_CONFIG, ...extra }
}

/** @type {string | null} */
let inputFolder = null

/**
 * A file that holds the input of one git call. It lives in the temp folder of the system until the run ends.
 * WHY a file: with an input pipe, Node did not close the pipe now and then, and git waited for ever (seen in 3 of 8 runs).
 */
function inputFile() {
  if (inputFolder === null) {
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'x-app-export-'))
    inputFolder = folder
    process.on('exit', () => fs.rmSync(folder, { recursive: true, force: true }))
  }
  return path.join(inputFolder, 'input')
}

/** @param {string} folder @param {string[]} args @param {{ env?: NodeJS.ProcessEnv, input?: string | Buffer }} [options] */
function gitRun(folder, args, { env = cleanEnv(), input } = {}) {
  if (input === undefined) return execFileSync('git', args, { cwd: folder, env, maxBuffer: 1 << 30, stdio: ['ignore', 'pipe', 'pipe'] })
  const file = inputFile()
  fs.writeFileSync(file, input)
  const fd = fs.openSync(file, 'r')
  try {
    return execFileSync('git', args, { cwd: folder, env, maxBuffer: 1 << 30, stdio: [fd, 'pipe', 'pipe'] })
  } finally {
    fs.closeSync(fd)
  }
}

/** @param {string} folder @param {string[]} args @param {{ env?: NodeJS.ProcessEnv, input?: string | Buffer }} [options] */
const gitText = (folder, args, options) => gitRun(folder, args, options).toString('utf8').trim()

/** @param {string} folder @param {string[]} args */
function gitOk(folder, args) {
  try {
    gitRun(folder, args)
    return true
  } catch {
    return false
  }
}

/** Read objects with one "git cat-file --batch" for each chunk. @param {string} folder @param {string[]} ids @param {(id: string, type: string, bytes: Buffer) => void} each */
function readObjects(folder, ids, each) {
  for (let from = 0; from < ids.length; from += CHUNK) {
    const chunk = ids.slice(from, from + CHUNK)
    const bytes = gitRun(folder, ['cat-file', '--batch'], { input: `${chunk.join('\n')}\n` })
    let at = 0
    for (const id of chunk) {
      const end = bytes.indexOf(10, at)
      const [, type = '', size = ''] = bytes.toString('latin1', at, end).split(' ')
      if (type === 'missing') throw new Error(`the object ${id} is missing in ${folder}`)
      const length = Number(size)
      each(id, type, bytes.subarray(end + 1, end + 1 + length))
      at = end + 1 + length + 1
    }
  }
}

/** @param {string} folder @param {string} treeish */
const lsTree = (folder, treeish) => parseLsTree(gitRun(folder, ['ls-tree', '-r', '-z', '--full-tree', treeish]))

/** The tags and other refs that the export does not publish. @param {string} source */
function unpublishedRefs(source) {
  const refs = gitText(source, ['for-each-ref', '--format=%(refname)']).split('\n').filter((ref) => ref !== '')
  let current = ''
  try {
    current = gitText(source, ['symbolic-ref', '-q', 'HEAD'])
  } catch {
    // A detached HEAD has no branch name.
  }
  const tags = refs.filter((ref) => ref.startsWith('refs/tags/')).length
  const branches = refs.filter((ref) => (ref.startsWith('refs/heads/') && ref !== current) || (ref.startsWith('refs/remotes/') && !ref.endsWith('/HEAD'))).length
  const heads = refs.filter((ref) => ref.startsWith('refs/heads/') || ref.startsWith('refs/remotes/')).length
  return { tags, branches, others: refs.length - tags - heads }
}

// ---- Scan (Q-A 2:5.2, Q-A 2:5.5) ----

/**
 * Scan every unique blob, every path and every message of a history. A secret-like text is only reported.
 * @param {{
 *   commits: { short: string, message: string, files: Map<string, string> }[],
 *   readBlobs: (ids: string[], each: (id: string, bytes: Buffer) => void) => void,
 *   rules: import('./export-core.mjs').Rules,
 * }} options
 */
export function scanHistory({ commits, readBlobs, rules }) {
  /** @type {string[]} */
  const leftovers = []
  /** @type {{ kind: string, short: string, path: string, line: number, length: number }[]} */
  const secrets = []
  /** @type {Map<string, { short: string, path: string }>} */
  const first = new Map()
  /** @type {Map<string, Set<string>>} */
  const byPath = new Map()
  const names = new Set()
  for (const { short, message, files } of commits) {
    for (const { line, word } of findHits(message, rules)) leftovers.push(`${short} (message):${line} ${word}`)
    for (const [file, id] of files) {
      if (!names.has(file)) {
        names.add(file)
        for (const { word } of findHits(file, rules)) leftovers.push(`${short} ${file} (file name) ${word}`)
      }
      if (!first.has(id)) first.set(id, { short, path: file })
      const versions = byPath.get(file) ?? new Set()
      versions.add(id)
      byPath.set(file, versions)
    }
  }
  const binary = new Set()
  readBlobs([...first.keys()], (id, bytes) => {
    const { short, path: file } = /** @type {{ short: string, path: string }} */ (first.get(id))
    const isBin = isBinary(bytes)
    if (isBin) binary.add(id)
    const text = bytes.toString(isBin ? 'latin1' : 'utf8')
    for (const { line, word } of findHits(text, rules)) leftovers.push(isBin ? `${short} ${file} (binary) ${word}` : `${short} ${file}:${line} ${word}`)
    if (!isBin) for (const found of findSecrets(text)) secrets.push({ ...found, short, path: file })
  })
  // WHY: a binary file has one version in the whole history (Q-A 2:5.2).
  const problems = [...byPath].filter(([, ids]) => [...ids].filter((id) => binary.has(id)).length > 1).map(([file, ids]) => `${file} has ${ids.size} versions and more than one is binary`)
  return { leftovers, secrets, problems, blobsScanned: first.size, binaryPaths: [...byPath].filter(([, ids]) => [...ids].some((id) => binary.has(id))).length }
}

/**
 * Read the new repo and scan it. It checks the owner identity and the LICENSE in each commit.
 * The report names each commit with labelOf, so that it can name the source commit.
 * @param {string} repo @param {import('./export-core.mjs').Rules} rules @param {(id: string) => string} labelOf
 */
function verifyRepo(repo, rules, labelOf) {
  const ids = gitText(repo, ['rev-list', '--reverse', '--topo-order', 'refs/heads/main']).split('\n')
  /** @type {Map<string, ReturnType<typeof parseCommit>>} */
  const parsed = new Map()
  readObjects(repo, ids, (id, _type, bytes) => parsed.set(id, parseCommit(bytes)))
  /** @type {Map<string, Map<string, string>>} */
  const trees = new Map()
  let strangers = 0
  let noLicense = 0
  const commits = ids.map((id) => {
    const commit = /** @type {NonNullable<ReturnType<typeof parsed.get>>} */ (parsed.get(id))
    const { login, email } = rules.owner
    if ([commit.author, commit.committer].some((who) => who?.name !== login || who?.email !== email)) strangers += 1
    if (!trees.has(commit.tree)) trees.set(commit.tree, new Map(lsTree(repo, commit.tree).map((entry) => [entry.path, entry.oid])))
    const files = /** @type {Map<string, string>} */ (trees.get(commit.tree))
    if (!files.has('LICENSE')) noLicense += 1
    return { short: labelOf(id), message: commit.message, files }
  })
  const scan = scanHistory({ commits, readBlobs: (blobs, each) => readObjects(repo, blobs, (id, _type, bytes) => each(id, bytes)), rules })
  if (strangers > 0) scan.problems.push(`${strangers} commits have an author or committer that is not the owner`)
  if (noLicense > 0) scan.problems.push(`${noLicense} commits have no LICENSE`)
  return scan
}

/**
 * The tree that the snapshot mode makes for the same commit, compared with the tip tree of the new repo.
 * @param {{ source: string, sha: string, name: string, rules: import('./export-core.mjs').Rules, work: string, repo: string, tip: string }} options
 * @returns {string[]} the problems
 */
function compareWithSnapshot({ source, sha, name, rules, work, repo, tip }) {
  try {
    const raw = path.join(work, 'raw')
    const copy = path.join(work, 'copy')
    archiveInto(source, sha, raw, path.join(work, 'source.tar'))
    makeCopy(raw, copy, name, rules)
    gitRun(copy, [...WRITE, 'init', '-q', '-b', 'main'])
    gitRun(copy, [...WRITE, 'add', '-A', '-f'])
    const snapshot = gitText(copy, [...WRITE, 'write-tree'])
    const mine = gitText(repo, ['rev-parse', `${tip}^{tree}`])
    if (snapshot === mine) return []
    /** @param {string} folder @param {string} tree */
    const mapOf = (folder, tree) => new Map(lsTree(folder, tree).map((entry) => [entry.path, `${entry.mode} ${entry.oid}`]))
    const paths = diffTrees(mapOf(copy, snapshot), mapOf(repo, mine))
    return [`the tip tree differs from the snapshot tree at ${paths.length} paths: ${paths.slice(0, 20).join(', ')}`]
  } catch (err) {
    return [`the snapshot tree was not built: ${err instanceof Error ? err.message : String(err)}`]
  }
}

// ---- The export ----

/**
 * Make the public copy of one app with its whole scrubbed history of the current branch.
 * With dryRun, nothing is written. The plan and the scan run in memory.
 * @param {{ name: string, sources: string, out: string, rules: import('./export-core.mjs').Rules, dryRun?: boolean, log?: (line: string) => void }} options
 */
export function exportHistory({ name, sources, out, rules, dryRun = false, log = () => {} }) {
  if (!/^x-[a-z0-9]+(?:-[a-z0-9]+)*$/.test(name)) throw new Error(`"${name}" is no app name`)
  const source = path.join(sources, name)
  const destination = path.join(out, name)
  if (isInside(out, source) || isInside(source, destination)) throw new Error(`${out} and ${source} must be two folders that do not hold each other`)
  const started = Date.now()
  let sha
  try {
    sha = gitText(source, ['rev-parse', 'HEAD'])
  } catch {
    throw new Error(`${source} is no git repo with a commit`)
  }
  log(`${name}: source HEAD at start ${sha.slice(0, 7)}`)
  const { owner } = rules
  const refs = unpublishedRefs(source)

  // 1. Read the source: the commits, their files and the old blobs. A binary blob is only marked here.
  const commits = gitText(source, ['rev-list', '--reverse', '--topo-order', '--parents', sha]).split('\n').map((line) => {
    const [id = '', ...parents] = line.split(' ')
    return { id, parents }
  })
  if (commits.at(-1)?.id !== sha) throw new Error('the last commit of the history is not HEAD')
  /** @type {Map<string, ReturnType<typeof parseCommit>>} */
  const metas = new Map()
  readObjects(source, commits.map((commit) => commit.id), (id, _type, bytes) => metas.set(id, parseCommit(bytes)))
  const lists = commits.map((commit, index) => {
    if ((index + 1) % 50 === 0) log(`${name}: read the files of ${index + 1} of ${commits.length} commits`)
    return lsTree(source, commit.id)
  })
  const dropOf = memo(dropReason)
  const wanted = new Set()
  for (const entries of lists) for (const entry of entries) if (entry.type === 'blob' && dropOf(entry.path) === null) wanted.add(entry.oid)
  const binary = new Set()
  /** @type {Map<string, string>} */
  const texts = new Map()
  /** @type {Map<string, number>} */
  const counts = new Map()
  let replacements = 0
  log(`${name}: read ${wanted.size} blobs`)
  readObjects(source, [...wanted], (oid, _type, bytes) => {
    if (isBinary(bytes)) {
      binary.add(oid)
      return
    }
    const scrubbed = scrubText(bytes.toString('utf8'), rules)
    texts.set(oid, scrubbed.text)
    for (const [word, count] of scrubbed.counts) {
      counts.set(word, (counts.get(word) ?? 0) + count)
      replacements += count
    }
  })

  // 2. The new blob of each file. The id comes from the bytes, so a plan knows the tree before git writes it.
  /** @type {Map<string, string>} */
  const idCache = new Map()
  /** @type {Map<string, { kind: string, oid: string }>} */
  const sourceOf = new Map()
  /** @param {string} kind @param {string} oid */
  const contentOf = (kind, oid) => {
    if (kind === 'license') return Buffer.from(licenseText(owner.login))
    const text = /** @type {string} */ (texts.get(oid))
    return Buffer.from(kind === 'readme' ? patchReadme(text, name, owner.login) : text)
  }
  /** @param {string} kind @param {string} oid */
  const idOf = (kind, oid) => {
    // WHY: a binary file keeps its bytes, so it keeps its blob id.
    if (kind === 'binary') {
      sourceOf.set(oid, { kind, oid })
      return oid
    }
    const key = `${kind}:${oid}`
    let id = idCache.get(key)
    if (id === undefined) {
      id = blobId(contentOf(kind, oid))
      idCache.set(key, id)
      sourceOf.set(id, { kind, oid })
    }
    return id
  }
  const plan = makePlanner({ rules, binary, head: new Map((lists.at(-1) ?? []).map((entry) => [entry.path, entry.oid])), idOf })

  // 3. Walk the commits from the oldest. Skip a commit that changes nothing in the public tree.
  const work = dryRun ? null : (fs.mkdirSync(out, { recursive: true }), fs.mkdtempSync(path.join(out, '.export-')))
  try {
    const repo = work === null ? null : path.join(work, 'repo')
    if (repo !== null) {
      fs.mkdirSync(repo)
      gitRun(repo, [...WRITE, 'init', '-q', '-b', 'main', '--object-format=sha1'])
    }
    /** @type {Map<string, string>} */
    const newOf = new Map()
    /** @type {Map<string, string>} */
    const keyOf = new Map()
    // The new commit id to the short id of the source commit that made it. The report names the source commit.
    /** @type {Map<string, string>} */
    const madeFrom = new Map()
    const written = new Set()
    /** @type {Map<string, string>} */
    const droppedPaths = new Map()
    const binaryDropped = new Set()
    const binaryReplaced = new Set()
    const submodules = new Set()
    /** @type {{ short: string, message: string, files: Map<string, string> }[]} */
    const planned = []
    let pruned = 0

    /** @param {{ mode: string, kind: string, oid: string, id: string }} file */
    const writeBlob = (file) => {
      if (written.has(file.id)) return
      const bytes = file.kind === 'binary' ? gitRun(source, ['cat-file', 'blob', file.oid]) : contentOf(file.kind, file.oid)
      const got = gitText(/** @type {string} */ (repo), [...WRITE, 'hash-object', '-w', '--no-filters', '--stdin'], { input: bytes })
      if (got !== file.id) throw new Error(`git stored the blob ${got} but the plan said ${file.id}`)
      written.add(file.id)
    }

    /** @param {Map<string, { mode: string, kind: string, oid: string, id: string }>} files @param {string[]} parents @param {ReturnType<typeof parseCommit>} meta @param {string} message */
    const writeCommit = (files, parents, meta, message) => {
      const folder = /** @type {string} */ (repo)
      for (const file of files.values()) writeBlob(file)
      const index = path.join(folder, '.git', 'export-index')
      fs.rmSync(index, { force: true })
      const lines = [...files].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([file, { mode, id }]) => `${mode} ${id}\t${file}\0`)
      const indexEnv = cleanEnv({ GIT_INDEX_FILE: index })
      gitRun(folder, [...WRITE, 'update-index', '-z', '--index-info'], { env: indexEnv, input: lines.join('') })
      const tree = gitText(folder, [...WRITE, 'write-tree'], { env: indexEnv })
      const env = cleanEnv({
        GIT_AUTHOR_NAME: owner.login, GIT_AUTHOR_EMAIL: owner.email, GIT_AUTHOR_DATE: /** @type {{ date: string }} */ (meta.author).date,
        GIT_COMMITTER_NAME: owner.login, GIT_COMMITTER_EMAIL: owner.email, GIT_COMMITTER_DATE: /** @type {{ date: string }} */ (meta.committer).date,
      })
      return gitText(folder, [...WRITE, 'commit-tree', tree, ...parents.flatMap((parent) => ['-p', parent])], { env, input: message })
    }

    for (const [index, commit] of commits.entries()) {
      if ((index + 1) % 50 === 0) log(`${name}: built ${index + 1} of ${commits.length} commits`)
      const meta = /** @type {NonNullable<ReturnType<typeof metas.get>>} */ (metas.get(commit.id))
      const result = plan(/** @type {NonNullable<(typeof lists)[number]>} */ (lists[index]))
      for (const { path: file, reason } of result.dropped) droppedPaths.set(file, reason)
      for (const file of result.binaryDropped) binaryDropped.add(file)
      for (const file of result.binaryReplaced) binaryReplaced.add(file)
      for (const file of result.submodules) submodules.add(file)
      const key = treeKey(result.files)
      const parents = [...new Set(commit.parents.map((parent) => {
        const mapped = newOf.get(parent)
        if (mapped === undefined) throw new Error(`the parent ${parent} of ${commit.id} is not in the history`)
        return mapped
      }))]
      const only = parents.length === 1 ? parents[0] : undefined
      if (only !== undefined && keyOf.get(only) === key) {
        newOf.set(commit.id, only)
        pruned += 1
        continue
      }
      const message = scrubText(meta.message, rules).text
      let id
      if (repo === null) {
        id = `dry-${commit.id}`
        planned.push({ short: commit.id.slice(0, 7), message, files: new Map([...result.files].map(([file, { id: blob }]) => [file, blob])) })
      } else {
        id = writeCommit(result.files, parents, meta, message)
        madeFrom.set(id, commit.id.slice(0, 7))
      }
      newOf.set(commit.id, id)
      keyOf.set(id, key)
    }
    const tip = /** @type {string} */ (newOf.get(sha))
    const names = (/** @type {Iterable<string>} */ files) => [...files].map((file) => scrubName(file, rules)).sort()
    const result = {
      name, sha, endSha: sha, refs, tip, destination, dryRun, counts, replacements,
      sourceCommits: commits.length, newCommits: commits.length - pruned, pruned,
      dropped: droppedPaths.size, dropReasons: dropReasons(droppedPaths),
      binaryReplaced: names(binaryReplaced), binaryDropped: names(binaryDropped), submodules: names(submodules),
      blobsScanned: 0, binaryPaths: 0, leftovers: /** @type {string[]} */ ([]), problems: /** @type {string[]} */ ([]),
      secrets: /** @type {{ kind: string, short: string, path: string, line: number, length: number }[]} */ ([]),
      fastForward: 'not checked in a dry run', ok: false, published: false, seconds: 0,
    }

    // 4. Scan. A dry run scans the plan in memory. A real run reads the new repo again.
    /** @type {ReturnType<typeof scanHistory>} */
    let scan
    if (repo === null) {
      scan = scanHistory({
        commits: planned,
        rules,
        readBlobs: (ids, each) => {
          /** @type {string[]} */
          const fromSource = []
          for (const id of ids) {
            const found = /** @type {{ kind: string, oid: string }} */ (sourceOf.get(id))
            if (found.kind === 'binary') fromSource.push(id)
            else each(id, contentOf(found.kind, found.oid))
          }
          readObjects(source, fromSource, (id, _type, bytes) => each(id, bytes))
        },
      })
    } else {
      const folder = repo
      gitRun(folder, [...WRITE, 'update-ref', 'refs/heads/main', tip])
      // WHY: the old output has the origin URL of the public repo. The new repo keeps it. No push, no network.
      const old = { tip: /** @type {string | null} */ (null), origin: /** @type {string | null} */ (null) }
      if (fs.existsSync(destination)) {
        try { old.tip = gitText(destination, ['rev-parse', 'HEAD']) } catch { /* no commit in the old copy */ }
        try { old.origin = gitText(destination, ['remote', 'get-url', 'origin']) } catch { /* no origin in the old copy */ }
      }
      if (old.origin !== null) gitRun(folder, [...WRITE, 'remote', 'add', 'origin', old.origin])
      gitRun(folder, [...WRITE, 'reset', '-q', '--hard', 'HEAD'])
      scan = verifyRepo(folder, rules, (id) => madeFrom.get(id) ?? id.slice(0, 7))
      scan.problems.push(...compareWithSnapshot({ source, sha, name, rules, work: /** @type {string} */ (work), repo: folder, tip }))
      result.fastForward = fastForwardLine({
        oldTip: old.tip,
        inNew: old.tip !== null && gitOk(folder, ['cat-file', '-e', `${old.tip}^{commit}`]),
        isAncestor: old.tip !== null && gitOk(folder, ['merge-base', '--is-ancestor', old.tip, tip]),
      })
      if (scan.leftovers.length === 0 && scan.problems.length === 0) {
        fs.rmSync(destination, { recursive: true, force: true })
        fs.renameSync(folder, destination)
        result.published = true
      }
    }
    Object.assign(result, {
      blobsScanned: scan.blobsScanned, binaryPaths: scan.binaryPaths, leftovers: scan.leftovers, problems: scan.problems, secrets: scan.secrets,
      ok: scan.leftovers.length === 0 && scan.problems.length === 0,
      endSha: gitText(source, ['rev-parse', 'HEAD']), seconds: (Date.now() - started) / 1000,
    })
    return result
  } finally {
    if (work !== null) fs.rmSync(work, { recursive: true, force: true })
  }
}
