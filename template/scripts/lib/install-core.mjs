// @ts-check
// Shared parts of install-mac and install-linux (guideline section 10).
// Adapted from x-pdf scripts/install-macs.mjs and x-editor scripts/lib/fleet-core.mjs.
// Every command of every machine goes through one runner. A test gives a fake runner, so that no SSH and no build runs.
import { spawn } from 'node:child_process'
import { appEnv } from './check-run.mjs'

export const APP_NAME = 'x-starter'
// The name of this machine in --host. It uses no SSH.
export const LOCAL = 'local'
// WHY BatchMode: a run never waits for a password. WHY ConnectTimeout: a machine that is off answers in 10 s.
export const SSH_OPTIONS = ['-o', 'BatchMode=yes', '-o', 'ConnectTimeout=10', '-o', 'ServerAliveInterval=15', '-o', 'ServerAliveCountMax=4']
// WHY 2 min and 20 min: a short step answers at once. A first build downloads Electron.
const STEP_MS = 120_000
export const BUILD_MS = 1_200_000
// WHY: a shell that SSH starts loads no interactive profile, and tools such as nvm set PATH there.
const REMOTE_PREAMBLE = `export PATH="$HOME/.local/bin:$PATH"
[ -s "$HOME/.nvm/nvm.sh" ] && . "$HOME/.nvm/nvm.sh" >/dev/null 2>&1
[ -n "\${ZSH_VERSION:-}" ] && [ -f "$HOME/.zshrc" ] && . "$HOME/.zshrc" >/dev/null 2>&1`

/** @typedef {{ code: number, stdout: string, stderr: string }} Result */
/** @typedef {{ timeoutMs?: number, shell?: 'zsh' | 'bash' }} RunOptions */
/**
 * @typedef {{
 *   run: (host: string, script: string, options?: RunOptions) => Promise<Result>,
 *   copy: (host: string, from: string, to: string) => Promise<Result>
 * }} Runner
 */
/** @typedef {{ head: string, prefix: string, changes: number, folder: string, bundle: string }} Source */

/** @param {string} value */
export const quote = (value) => `'${value.replaceAll("'", "'\\''")}'`

/** WHY: a name that starts with "-" would be an option of ssh. @param {string} name */
export function checkHostName(name) {
  if (!/^[A-Za-z0-9][A-Za-z0-9._@-]*$/.test(name)) throw new Error(`"${name}" is not a valid SSH name.`)
  return name
}

/**
 * The program that runs a script on a machine. The script goes in on stdin.
 * @param {string} host @param {'zsh' | 'bash'} shell the login shell of a remote machine
 */
export function shellCommand(host, shell) {
  if (host === LOCAL) return { command: 'bash', args: ['-s'] }
  return { command: 'ssh', args: [...SSH_OPTIONS, checkHostName(host), `${shell} -l -s`] }
}

/** @param {string} host @param {string} from @param {string} to */
export function copyCommand(host, from, to) {
  return { command: 'scp', args: ['-q', ...SSH_OPTIONS, from, `${checkHostName(host)}:${to}`] }
}

/**
 * The text for the stdin of the shell.
 * WHY the braces with /dev/null: a program that reads stdin would else swallow the rest of the script.
 * @param {string} host @param {string} script
 */
export function shellInput(host, script) {
  const preamble = host === LOCAL ? '' : `${REMOTE_PREAMBLE}\n`
  return `{\n${preamble}set -u\n${script}\n} </dev/null\n`
}

/** @returns {Runner} */
export function createRunner() {
  /** @param {{ command: string, args: string[] }} program @param {string} input @param {number} timeoutMs @returns {Promise<Result>} */
  const exec = (program, input, timeoutMs) => new Promise((resolve) => {
    // WHY appEnv: no X_STARTER_ variable of this run reaches the build or the installed app.
    const child = spawn(program.command, program.args, { stdio: ['pipe', 'pipe', 'pipe'], env: appEnv({}) })
    let stdout = ''
    let stderr = ''
    child.stdout.on('data', (data) => (stdout += data))
    child.stderr.on('data', (data) => (stderr += data))
    const timer = setTimeout(() => {
      stderr += `\nStopped after ${timeoutMs / 1000} s.`
      child.kill('SIGKILL')
    }, timeoutMs)
    const done = (/** @type {number} */ code) => {
      clearTimeout(timer)
      resolve({ code, stdout, stderr })
    }
    child.on('error', (error) => {
      stderr += error.message
      done(127)
    })
    // A kill gives no code. WHY 255: ssh uses it for a machine that gives no answer.
    child.on('close', (code) => done(code ?? 255))
    child.stdin.on('error', () => {})
    child.stdin.end(input)
  })
  return {
    run: (host, script, options = {}) => exec(shellCommand(host, options.shell ?? 'zsh'), shellInput(host, script), options.timeoutMs ?? STEP_MS),
    copy: (host, from, to) => exec(copyCommand(host, from, to), '', STEP_MS),
  }
}

/**
 * The options of an install script.
 * @param {string[]} argv @param {string[]} allowed the flags of this script
 */
export function parseFlags(argv, allowed) {
  const flags = { hosts: /** @type {string[]} */ ([]), dest: '', restart: false, dryRun: false, help: false }
  for (let i = 0; i < argv.length; i += 1) {
    const flag = argv[i] ?? ''
    if (flag === '--help') flags.help = true
    else if (!allowed.includes(flag)) throw new Error(`Unknown option "${flag}". Use ${allowed.join(', ')} or --help.`)
    else if (flag === '--restart') flags.restart = true
    else if (flag === '--dry-run') flags.dryRun = true
    else {
      i += 1
      const value = argv[i]
      if (!value || value.startsWith('--')) throw new Error(`${flag} needs a value.`)
      if (flag === '--host') flags.hosts.push(value)
      else flags.dest = value
    }
  }
  return flags
}

/**
 * The machines of one run. They come from machines.json only (Q-A 1.3).
 * @param {string[]} asked the --host values @param {string[]} known the names that this script can use
 */
export function pickHosts(asked, known) {
  for (const name of asked) if (!known.includes(name)) throw new Error(`"${name}" is not in machines.json. Known names: ${known.join(', ') || 'none'}.`)
  const names = [...new Set(asked.length > 0 ? asked : known)]
  if (names.length === 0) throw new Error('machines.json names no machine for this script.')
  return names.map(checkHostName)
}

/** @param {string} host @param {string} outcome */
export const resultLine = (host, outcome) => `RESULT ${host}: ${outcome}`

/** The KEY=value lines of an output. @param {string} text @returns {Record<string, string>} */
export function parseValues(text) {
  return Object.fromEntries([...text.matchAll(/^([A-Z_]+)=(.*)$/gm)].map((match) => [match[1], match[2]]))
}

/** The last lines of a failed command, for one report row. @param {Result} result */
export function lastLines(result) {
  return `${result.stdout}\n${result.stderr}`.trim().split('\n').slice(-6).join(' | ') || `exit code ${result.code}`
}

/** Run a script that must succeed. Gives its KEY=value lines. @param {Runner} runner @param {string} host @param {string} script @param {RunOptions} [options] */
export async function mustRun(runner, host, script, options) {
  const result = await runner.run(host, script, options)
  if (result.code !== 0) throw new Error(lastLines(result))
  return parseValues(result.stdout)
}

/**
 * A git bundle of HEAD in a new temp folder of this machine.
 * WHY a bundle: each machine builds the commit, never a file of the working tree and never .tls (guideline section 10).
 * @param {Runner} runner @param {string} root the folder of the app @returns {Promise<Source>}
 */
export async function makeSource(runner, root) {
  const values = await mustRun(runner, LOCAL, `cd ${quote(root)} || exit 11
echo "HEAD=$(git rev-parse HEAD)"
echo "PREFIX=$(git rev-parse --show-prefix)"
echo "CHANGES=$(git status --porcelain | wc -l | tr -d ' ')"
FOLDER="$(mktemp -d -t ${APP_NAME}-bundle.XXXXXX)" || exit 12
echo "FOLDER=$FOLDER"
git bundle create "$FOLDER/source.bundle" HEAD || { rm -rf "$FOLDER"; exit 13; }`)
  const { HEAD: head = '', PREFIX: prefix = '', CHANGES: changes = '0', FOLDER: folder = '' } = values
  if (!head || !folder) throw new Error('git gave no commit or the system gave no temp folder')
  return { head, prefix, changes: Number(changes), folder, bundle: `${folder}/source.bundle` }
}

/**
 * makeSource for a run. A failure gives each machine its RESULT line and null.
 * @param {Runner} runner @param {string} root @param {string[]} hosts @param {(line: string) => void} log
 */
export async function sourceForRun(runner, root, hosts, log) {
  try {
    const source = await makeSource(runner, root)
    log(`Source: commit ${source.head.slice(0, 7)}.${source.changes > 0 ? ' The working tree has changes. They are not in this build.' : ''}`)
    return source
  } catch (error) {
    for (const host of hosts) log(resultLine(host, `FAIL - source: ${error instanceof Error ? error.message : String(error)}`))
    return null
  }
}

/** The tools of a machine and a new temp folder on it. */
export const PREFLIGHT = `echo "NODE=$(node --version)"
echo "PNPM=$(pnpm --version)"
echo "OS=$(uname -s)"
echo "ARCH=$(uname -m)"
echo "NAME=$(scutil --get LocalHostName 2>/dev/null)"
echo "TMP=$(mktemp -d -t ${APP_NAME}-install.XXXXXX)"`

/** @param {Record<string, string>} info the values of PREFLIGHT @param {'Darwin' | 'Linux'} os */
export function checkPreflight(info, os) {
  if (!info['NODE']?.startsWith('v')) throw new Error('node is not on PATH')
  if (!/^\d/.test(info['PNPM'] ?? '')) throw new Error('pnpm is not on PATH')
  if (info['OS'] !== os) throw new Error(`the system is "${info['OS'] ?? ''}", not ${os}`)
  if (!isWorkFolder(info['TMP'] ?? '')) throw new Error('the system gave no temp folder')
  return `node ${info['NODE']}, pnpm ${info['PNPM']}, ${info['OS']} ${info['ARCH'] ?? ''}`
}

/** WHY: cleanup removes this folder, so it must be the folder that PREFLIGHT made. @param {string} folder */
export const isWorkFolder = (folder) => new RegExp(String.raw`^/.+/${APP_NAME}-(?:install|bundle)\.[A-Za-z0-9.]+$`).test(folder)

/** @param {string} folder */
export function removeFolderScript(folder) {
  if (!isWorkFolder(folder)) throw new Error(`"${folder}" is no work folder of an install`)
  return `rm -rf ${quote(folder)}`
}

/**
 * Copy the bundle to the machine, clone it and check out the commit. Gives the folder of the app in the clone.
 * @param {Runner} runner @param {string} host @param {Source} source @param {string} tmp @param {RunOptions} [options]
 */
export async function syncSource(runner, host, source, tmp, options) {
  let bundle = source.bundle
  if (host !== LOCAL) {
    bundle = `${tmp}/source.bundle`
    const copied = await runner.copy(host, source.bundle, bundle)
    if (copied.code !== 0) throw new Error(lastLines(copied))
  }
  const clone = `${tmp}/src`
  const values = await mustRun(runner, host, `git clone -q ${quote(bundle)} ${quote(clone)} || exit 21
git -C ${quote(clone)} checkout -q ${quote(source.head)} || exit 22
echo "HEAD=$(git -C ${quote(clone)} rev-parse HEAD)"`, options)
  if (values['HEAD'] !== source.head) throw new Error('the clone does not match the commit')
  return `${clone}/${source.prefix}`.replace(/\/$/, '')
}

/**
 * Install the packages, build the web app and the shell, then pack the app with electron-builder.
 * @param {string} app the folder of the app in the clone @param {string} tmp @param {string} target the electron-builder arguments
 */
export function buildScript(app, tmp, target) {
  const log = quote(`${tmp}/build.log`)
  return `cd ${quote(app)} || exit 31
export CI=true npm_config_confirm_modules_purge=false pnpm_config_confirm_modules_purge=false
{ pnpm install --frozen-lockfile &&
  pnpm --filter @${APP_NAME}/app build &&
  pnpm --filter @${APP_NAME}/desktop build &&
  pnpm --filter @${APP_NAME}/desktop exec electron-builder ${target} --publish never
} >${log} 2>&1 || { tail -n 20 ${log}; exit 32; }`
}
