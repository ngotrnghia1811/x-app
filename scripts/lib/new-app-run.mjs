// @ts-check
// The file work of "pnpm new-app": the listen test, the copy, the rename and git (Q-A 9.3, Q-A 9.4).
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import net from 'node:net'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  addPortRow, checkName, checkTarget, checkTitle, chooseBlock, COMMIT_SUBJECT, defaultTitle, DOC_FILES,
  editAgents, ignoreMachines, isExcluded, nameForms, newReadme, renameText, setPortBlock, usedBlocks,
} from './new-app-logic.mjs'

export const KIT_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
export const KIT_GUIDELINE = path.join(KIT_ROOT, 'docs', 'x-app-guideline.md')
// WHY both: on macOS, a listener on one of these two addresses lets a test listen on the other.
const PROBE_HOSTS = ['127.0.0.1', '0.0.0.0']
// WHY: inside a git hook these name the repo of the hook. Git would then commit there, not in the new folder.
const GIT_REPO_VARIABLES = ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_COMMON_DIR', 'GIT_OBJECT_DIRECTORY', 'GIT_NAMESPACE']

/**
 * True when a program can listen on the port of the host. The test socket closes at once.
 * @param {number} port @param {string} host
 * @returns {Promise<boolean>}
 */
function canListen(port, host) {
  return new Promise((resolve) => {
    const server = net.createServer()
    server.once('error', () => resolve(false))
    server.listen(port, host, () => server.close(() => resolve(true)))
  })
}

/** The first of the ten ports of a block that is taken on this machine, or null. @param {number} block */
export async function busyPortOf(block) {
  for (let port = block; port < block + 10; port += 1) {
    for (const host of PROBE_HOSTS) if (!(await canListen(port, host))) return port
  }
  return null
}

/** Copy the template folder without the excluded names. @param {string} from @param {string} to */
export function copyTemplate(from, to) {
  fs.cpSync(from, to, { recursive: true, filter: (source) => source === from || !isExcluded(path.basename(source)) })
}

/** Replace the skeleton names in every text file below a folder. @param {string} folder @param {ReturnType<typeof nameForms>} forms */
export function renameTree(folder, forms) {
  for (const entry of fs.readdirSync(folder, { withFileTypes: true })) {
    const full = path.join(folder, entry.name)
    if (entry.isDirectory()) renameTree(full, forms)
    if (!entry.isFile()) continue
    const bytes = fs.readFileSync(full)
    // WHY: a file with a zero byte is no text. A rewrite as text would break it.
    if (bytes.includes(0)) continue
    const text = bytes.toString('utf8')
    const renamed = renameText(text, forms)
    if (renamed !== text) fs.writeFileSync(full, renamed)
  }
}

/** @param {string} file @param {(text: string) => string} change */
const editFile = (file, change) => fs.writeFileSync(file, change(fs.readFileSync(file, 'utf8')))

/**
 * Make the git repo of the new app with one first commit and no remote (Q-A 9.3).
 * @param {string} folder @param {string} name @param {NodeJS.ProcessEnv} [env]
 */
export function startRepo(folder, name, env = process.env) {
  const clean = { ...env }
  for (const key of GIT_REPO_VARIABLES) delete clean[key]
  /** @param {string[]} args */
  const git = (args) => execFileSync('git', args, { cwd: folder, env: clean, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
  /** @param {string} key */
  const isSet = (key) => {
    try {
      return git(['config', '--get', key]).trim() !== ''
    } catch {
      return false
    }
  }
  git(['init', '-q', '-b', 'main'])
  // WHY "-c": a neutral name for this one commit only, so that no git config changes.
  const identity = [['user.name', 'x-app'], ['user.email', 'x-app@localhost']].flatMap(([key = '', value]) => (isSet(key) ? [] : ['-c', `${key}=${value}`]))
  git(['add', '-A'])
  git([...identity, 'commit', '-q', '-m', COMMIT_SUBJECT(name)])
}

/** @param {string} child @param {string} parent */
function isInside(child, parent) {
  const relative = path.relative(parent, child)
  return relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative)
}

/** True when the path names a file, a folder or a link, also a broken link. @param {string} file */
const taken = (file) => fs.lstatSync(file, { throwIfNoEntry: false }) !== undefined

/**
 * Make a new app repo from template/. It writes the guideline file last, so a failed run leaves it as it was.
 * @param {{ name: string, dest?: string, title?: string, target?: string, guideline?: string, root?: string,
 *   env?: NodeJS.ProcessEnv, print?: (line: string) => void, busyPort?: (block: number) => Promise<number | null> }} options
 */
export async function createApp(options) {
  const root = options.root ?? KIT_ROOT
  const name = checkName(options.name)
  const title = options.title === undefined ? defaultTitle(name) : checkTitle(options.title)
  const target = options.target === undefined ? undefined : checkTarget(options.target)
  const folder = path.resolve(options.dest ?? path.join(root, '..', name))
  if (taken(folder)) throw new Error(`${folder} exists already. new-app writes only into a new folder.`)
  if (isInside(folder, root)) throw new Error(`${folder} is inside x-app. Put the new app outside of it.`)

  const guidelineFile = path.resolve(options.guideline ?? path.join(root, 'docs', 'x-app-guideline.md'))
  const guideline = fs.readFileSync(guidelineFile, 'utf8')
  const block = await chooseBlock(usedBlocks(guideline), options.busyPort ?? busyPortOf, options.print)
  const guidelineWithRow = addPortRow(guideline, name, block)

  fs.mkdirSync(path.dirname(folder), { recursive: true })
  // WHY not recursive here: this call fails when the folder appeared in the meantime. So the cleanup below removes only our own folder.
  fs.mkdirSync(folder)
  try {
    copyTemplate(path.join(root, 'template'), folder)
    renameTree(folder, nameForms(name, title))
    editFile(path.join(folder, 'packages', 'hub', 'src', 'config.ts'), (text) => setPortBlock(text, block))
    editFile(path.join(folder, 'AGENTS.md'), (text) => editAgents(text, name, target))
    editFile(path.join(folder, '.gitignore'), ignoreMachines)
    fs.writeFileSync(path.join(folder, 'README.md'), newReadme(name, target))
    // WHY after the rename: the docs name the skeleton and other apps on purpose, so they stay as they are.
    fs.mkdirSync(path.join(folder, 'docs'), { recursive: true })
    for (const doc of DOC_FILES) fs.copyFileSync(path.join(root, 'docs', doc), path.join(folder, 'docs', doc))
    // The copy of the guideline gets the same row as the table of x-app (Q-A 9.4).
    editFile(path.join(folder, 'docs', 'x-app-guideline.md'), (text) => addPortRow(text, name, block))
    startRepo(folder, name, options.env)
  } catch (err) {
    fs.rmSync(folder, { recursive: true, force: true })
    throw err
  }
  fs.writeFileSync(guidelineFile, guidelineWithRow)
  return { name, title, folder, block, guidelineFile }
}
