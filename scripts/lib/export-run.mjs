// @ts-check
// The file work of "pnpm export:public": read a repo with git, scrub a copy, scan it and make the one commit (Q-A 2:1.2, Q-A 2:2.2).
// A source repo is only read. The script runs "git archive" and never writes there.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  COMMIT_SUBJECT, dropReason, findHits, isBinary, isImage, licenseText, parseScrub, patchReadme, scrubName, scrubText,
} from './export-core.mjs'

export const KIT_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
export const DEFAULT_SOURCES = path.resolve(KIT_ROOT, '..')
export const DEFAULT_OUT = path.join(DEFAULT_SOURCES, 'x-public')
export const DEFAULT_SCRUB = path.join(DEFAULT_OUT, 'scrub.local.json')
// WHY: inside a git hook these name the repo of the hook. Git would then read or commit there, not in our folder.
const GIT_REPO_VARIABLES = ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_COMMON_DIR', 'GIT_OBJECT_DIRECTORY', 'GIT_NAMESPACE']

/** The env of a git run. WHY GIT_OPTIONAL_LOCKS: a read of a source repo must not write a lock or the index there. @param {NodeJS.ProcessEnv} env */
function gitEnv(env) {
  const clean = { ...env, GIT_OPTIONAL_LOCKS: '0' }
  for (const key of GIT_REPO_VARIABLES) delete clean[key]
  return clean
}

/** @param {string} folder @param {string[]} args @param {NodeJS.ProcessEnv} [env] */
const git = (folder, args, env = process.env) => execFileSync('git', args, { cwd: folder, env: gitEnv(env), encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()

/** @param {string} file */
export function readScrub(file) {
  let text
  try {
    text = fs.readFileSync(file, 'utf8')
  } catch {
    throw new Error(`cannot read the scrub file ${file}. Make it outside the kit, or give --scrub <file>.`)
  }
  try {
    return parseScrub(JSON.parse(text))
  } catch (err) {
    throw new Error(`${file}: ${err instanceof Error ? err.message : String(err)}`)
  }
}

/** @param {string} child @param {string} parent */
export function isInside(child, parent) {
  const relative = path.relative(parent, child)
  return relative === '' || (relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative))
}

/** Every file below a folder, as a path with "/". A link stops the export, because the scrub does not read links. @param {string} root @param {string} [below] */
function listFiles(root, below = '') {
  return fs.readdirSync(path.join(root, below), { withFileTypes: true }).flatMap((entry) => {
    const relative = below === '' ? entry.name : `${below}/${entry.name}`
    if (entry.isSymbolicLink()) throw new Error(`${relative} is a link. The export does not copy links.`)
    return entry.isDirectory() ? listFiles(root, relative) : [relative]
  })
}

/**
 * Write the files of one commit into a folder.
 * @param {string} source @param {string} sha @param {string} folder @param {string} tarFile
 */
export function archiveInto(source, sha, folder, tarFile) {
  fs.mkdirSync(folder, { recursive: true })
  git(source, ['archive', '--format=tar', '-o', tarFile, sha])
  execFileSync('tar', ['-xf', tarFile, '-C', folder], { stdio: ['ignore', 'pipe', 'pipe'] })
}

/**
 * Copy the files of the raw folder without the dropped ones, scrub their names and texts, then add LICENSE and the README lines.
 * @param {string} raw @param {string} copy @param {string} app @param {ReturnType<typeof parseScrub>} rules
 */
export function makeCopy(raw, copy, app, rules) {
  const stats = { copied: 0, dropped: 0, changed: 0, replacements: 0, images: /** @type {string[]} */ ([]), counts: /** @type {Map<string, number>} */ (new Map()) }
  for (const relative of listFiles(raw)) {
    if (dropReason(relative) !== null) {
      stats.dropped += 1
      continue
    }
    const from = path.join(raw, relative)
    const name = scrubName(relative, rules)
    const to = path.join(copy, name)
    if (fs.existsSync(to)) throw new Error(`${relative} and another file get the same name ${name} after the scrub`)
    fs.mkdirSync(path.dirname(to), { recursive: true })
    const bytes = fs.readFileSync(from)
    let changed = name !== relative
    if (isBinary(bytes)) {
      fs.writeFileSync(to, bytes)
    } else {
      const scrubbed = scrubText(bytes.toString('utf8'), rules)
      for (const [word, count] of scrubbed.counts) stats.counts.set(word, (stats.counts.get(word) ?? 0) + count)
      stats.replacements += [...scrubbed.counts.values()].reduce((sum, count) => sum + count, 0)
      changed = changed || scrubbed.text !== bytes.toString('utf8')
      fs.writeFileSync(to, scrubbed.text)
    }
    // WHY: the mode keeps the run bit of a script. A new file gets the mode of the umask otherwise.
    fs.chmodSync(to, fs.statSync(from).mode & 0o777)
    if (changed) stats.changed += 1
    if (isImage(name)) stats.images.push(name)
    stats.copied += 1
  }
  const readme = path.join(copy, 'README.md')
  if (!fs.existsSync(readme)) throw new Error('the repo has no README.md')
  fs.writeFileSync(readme, patchReadme(fs.readFileSync(readme, 'utf8'), app, rules.owner.login))
  fs.writeFileSync(path.join(copy, 'LICENSE'), licenseText(rules.owner.login))
  return stats
}

/**
 * Scan the copy for every scrub word. A binary file is scanned as bytes.
 * @param {string} copy @param {ReturnType<typeof parseScrub>} rules
 * @returns {string[]} one "path:line word" for each hit
 */
export function scanCopy(copy, rules) {
  return listFiles(copy).flatMap((relative) => {
    const nameHits = findHits(relative, rules).map(({ word }) => `${relative} (file name) ${word}`)
    const bytes = fs.readFileSync(path.join(copy, relative))
    const binary = isBinary(bytes)
    const hits = findHits(bytes.toString(binary ? 'latin1' : 'utf8'), rules)
    return [...nameHits, ...hits.map(({ line, word }) => (binary ? `${relative} (binary) ${word}` : `${relative}:${line} ${word}`))]
  })
}

/**
 * Make the repo of a copy with one commit and no remote (Q-A 2:1.3, Q-A 2:1.7, D5).
 * @param {string} folder @param {{ login: string, email: string }} owner
 */
export function startRepo(folder, owner) {
  const env = { ...process.env, GIT_AUTHOR_NAME: owner.login, GIT_AUTHOR_EMAIL: owner.email, GIT_COMMITTER_NAME: owner.login, GIT_COMMITTER_EMAIL: owner.email }
  git(folder, ['init', '-q', '-b', 'main'], env)
  // WHY "-f": the copy holds only files that git tracked in the source, so nothing is ignored by choice.
  git(folder, ['add', '-A', '-f'], env)
  // WHY "-c": the identity and the settings apply to this one commit. No git config changes. A global hook or signing key cannot act.
  git(folder, ['-c', `user.name=${owner.login}`, '-c', `user.email=${owner.email}`, '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', 'commit', '-q', '-m', COMMIT_SUBJECT], env)
}

/**
 * Make the public copy of one app. A source repo is read with "git archive" only.
 * With dryRun, nothing is written to the output folder.
 * @param {{ name: string, sources: string, out: string, rules: ReturnType<typeof parseScrub>, dryRun?: boolean }} options
 */
export function exportApp({ name, sources, out, rules, dryRun = false }) {
  if (!/^x-[a-z0-9]+(?:-[a-z0-9]+)*$/.test(name)) throw new Error(`"${name}" is no app name`)
  const source = path.join(sources, name)
  const destination = path.join(out, name)
  if (isInside(out, source) || isInside(source, destination)) throw new Error(`${out} and ${source} must be two folders that do not hold each other`)
  let sha
  try {
    sha = git(source, ['rev-parse', 'HEAD'])
  } catch {
    throw new Error(`${source} is no git repo with a commit`)
  }
  if (!dryRun) fs.mkdirSync(out, { recursive: true })
  const work = fs.mkdtempSync(path.join(dryRun ? os.tmpdir() : out, '.export-'))
  try {
    const raw = path.join(work, 'raw')
    const copy = path.join(work, 'copy')
    archiveInto(source, sha, raw, path.join(work, 'source.tar'))
    const stats = makeCopy(raw, copy, name, rules)
    const leftovers = scanCopy(copy, rules)
    const ok = leftovers.length === 0
    if (ok && !dryRun) {
      fs.rmSync(destination, { recursive: true, force: true })
      fs.renameSync(copy, destination)
      startRepo(destination, rules.owner)
    }
    return { name, sha, ...stats, hits: leftovers.length, leftovers, ok, published: ok && !dryRun, destination }
  } finally {
    fs.rmSync(work, { recursive: true, force: true })
  }
}
