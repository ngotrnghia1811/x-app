// @ts-check
// The phases of install-mac for each Mac (guideline section 10). Adapted from x-pdf scripts/install-macs.mjs and x-habit scripts/install-mac.mjs.
// Phases: preflight, sync, build, running check, install, TLS copy, start, hub-listens check, cleanup.
// The install never touches the app data.
import path from 'node:path'
import {
  APP_NAME, BUILD_MS, buildScript, checkPreflight, isWorkFolder, lastLines, LOCAL, mustRun, parseFlags, pickHosts, PREFLIGHT, quote, removeFolderScript, resultLine, sourceForRun, syncSource,
} from './install-core.mjs'

// The appId of packages/desktop/package.json.
export const APP_ID = 'app.x-starter.desktop'
export const BUNDLE = `${APP_NAME}.app`
// WHY: the folder of the system for the apps of all users. --dest replaces it.
const APPLICATIONS = '/Applications'
// WHY 20 s: an app that runs with no hub looks fine from outside (guideline section 10).
const HUB_WAIT_S = 20

export const MAC_HELP = `Usage: pnpm install:mac [--host <name>] [--dest <folder>] [--restart] [--dry-run]
Build the HEAD commit and install ${BUNDLE}. Working-tree changes are not in the build. Commit first.
The machines come from machines.json. "${LOCAL}" is this Mac. With no --host: this Mac and every name in "macs".
--host <name>    Install on this machine only. Repeat it for more machines.
--dest <folder>  A test install into this folder, not into ${APPLICATIONS}. Not allowed with --restart.
--restart        Quit the running app of the target, install, then start it without the focus.
--dry-run        Print the steps and change nothing.
One backup stays next to the app, ${BUNDLE}.previous. The app data stays unchanged.`

/** @typedef {{ hosts: string[], dest: string, test: boolean, restart: boolean, dryRun: boolean, help: boolean }} MacOptions */

/** @param {string[]} argv @returns {MacOptions} */
export function parseMacArgs(argv) {
  const flags = parseFlags(argv, ['--host', '--dest', '--restart', '--dry-run'])
  // WHY: a started test app uses the real data folder of the app, because the data folder does not depend on the install folder (Q-A 9.2).
  if (flags.dest && flags.restart) throw new Error('Use --restart or --dest, not both. A test app that starts would use the real data of the app.')
  return { ...flags, dest: flags.dest ? path.resolve(flags.dest) : APPLICATIONS, test: flags.dest !== '' }
}

/** The hub ports from the text of packages/hub/src/config.ts. WHY the text: that file stays the only place of the ports. @param {string} config */
export function readHubPorts(config) {
  const block = Number(/^export const PORT_BLOCK = (\d+)$/m.exec(config)?.[1])
  if (!block) throw new Error('packages/hub/src/config.ts has no PORT_BLOCK line')
  return { http: block + 7, https: block + 8 }
}

/** True when the machine with this Bonjour name is the hub host of machines.json. @param {string} name @param {string} hubHost */
export function isHubHost(name, hubHost) {
  const plain = (/** @type {string} */ value) => value.toLowerCase().replace(/\.local\.?$/, '')
  return name !== '' && plain(name) === plain(hubHost)
}

/**
 * The pids of the app that runs from this program file. WHY the start of the command: a helper or the search itself must not count.
 * @param {string} program
 */
export function runningScript(program) {
  return `echo "PIDS=$(ps -axo pid=,command= | PROGRAM=${quote(program)} awk '{ pid = $1; sub(/^ *[0-9]+ +/, ""); if ($0 == ENVIRON["PROGRAM"] || index($0, ENVIRON["PROGRAM"] " ") == 1) printf "%s ", pid }')"`
}

/** Ask the app to quit and wait up to 15 s for its end. @param {number[]} pids */
export function quitScript(pids) {
  return `kill -TERM ${pids.join(' ')} 2>/dev/null
for i in $(seq 1 30); do
  LEFT=no
  for pid in ${pids.join(' ')}; do kill -0 "$pid" 2>/dev/null && LEFT=yes; done
  if [ "$LEFT" = no ]; then echo QUIT=yes; exit 0; fi
  sleep 0.5
done
echo QUIT=no`
}

/**
 * Start the installed app. WHY -g and --no-focus: "open -g" alone still takes the focus.
 * WHY unset: "open" hands the variables of the shell to the app. The real app must see no X_STARTER_ variable.
 * @param {string} target
 */
export const startScript = (target) => `for name in $(env | sed -n 's/^\\(X_STARTER_[A-Za-z0-9_]*\\)=.*/\\1/p'); do unset "$name"; done
open -g ${quote(target)} --args --no-focus && echo STARTED=yes`

/** @param {number[]} ports */
export function hubListenScript(ports) {
  return `for i in $(seq 1 ${HUB_WAIT_S}); do
  if ${ports.map((port) => `nc -z 127.0.0.1 ${port} 2>/dev/null`).join(' && ')}; then echo HUB=yes; exit 0; fi
  sleep 1
done
echo HUB=no`
}

/**
 * @typedef {{
 *   options: MacOptions, hubHost: string, runner: import('./install-core.mjs').Runner,
 *   ports: number[], log: (line: string) => void
 * }} MacContext
 */

/**
 * @param {string} host @param {import('./install-core.mjs').Source} source @param {MacContext} ctx
 * @returns {Promise<{ ok: boolean, outcome: string }>}
 */
export async function installOnMac(host, source, { options, hubHost, runner, ports, log }) {
  const row = (/** @type {'PASS' | 'FAIL' | 'SKIP'} */ status, /** @type {string} */ phase, /** @type {string} */ detail) => log(`${status} ${host}: ${phase} - ${detail}`)
  const target = path.posix.join(options.dest, BUNDLE)
  const infoFile = `${target}/Contents/Info.plist`
  let phase = 'preflight'
  let tmp = ''
  const phases = async () => {
    const info = await mustRun(runner, host, PREFLIGHT)
    if (isWorkFolder(info['TMP'] ?? '')) tmp = info['TMP'] ?? ''
    row('PASS', phase, checkPreflight(info, 'Darwin'))

    phase = 'sync'
    const app = await syncSource(runner, host, source, tmp)
    row('PASS', phase, `commit ${source.head.slice(0, 7)}`)

    phase = 'build'
    const built = await mustRun(runner, host, `${buildScript(app, tmp, '--mac dir')}
BUILT="$(find ${quote(`${app}/release`)} -maxdepth 2 -type d -name ${quote(BUNDLE)} | head -n 1)"
[ -n "$BUILT" ] || exit 33
echo "BUILT=$BUILT"
echo "ID=$(plutil -extract CFBundleIdentifier raw "$BUILT/Contents/Info.plist")"`, { timeoutMs: BUILD_MS })
    if (built['ID'] !== APP_ID) throw new Error(`the built app has the identifier "${built['ID']}", not ${APP_ID}`)
    row('PASS', phase, 'an unsigned app folder with its own web build')

    phase = 'running check'
    const running = await mustRun(runner, host, runningScript(`${target}/Contents/MacOS/${APP_NAME}`))
    const pids = (running['PIDS'] ?? '').split(' ').filter(Boolean).map(Number)
    if (pids.length > 0 && !options.restart) {
      row('SKIP', phase, `the app runs from ${target}. Quit it, or run again with --restart`)
      return { ok: false, outcome: 'SKIP - not installed, the app runs' }
    }
    if (pids.length > 0 && (await mustRun(runner, host, quitScript(pids)))['QUIT'] !== 'yes') throw new Error('the running app did not quit in 15 s')
    row('PASS', phase, pids.length > 0 ? 'the running app quit' : 'the app does not run from the target')

    phase = 'install'
    const done = await mustRun(runner, host, `cd ${quote(app)} || exit 61
node scripts/lib/bundle-install.mjs ${quote(built['BUILT'] ?? '')} ${quote(options.dest)} ${quote(BUNDLE)} || exit 62
echo "ID=$(plutil -extract CFBundleIdentifier raw ${quote(infoFile)})"`)
    if (done['TARGET'] !== target || done['ID'] !== APP_ID) throw new Error(`the target ${target} does not hold the new app`)
    row('PASS', phase, `${target}, backup ${done['BACKUP']}`)

    phase = 'TLS copy'
    row('SKIP', phase, 'nothing to copy: the app uses plain HTTP, and the hub reads .tls/ of its own repo')

    phase = 'start'
    if (!options.restart) row('SKIP', phase, 'no --restart, the app does not start')
    else {
      if ((await mustRun(runner, host, startScript(target)))['STARTED'] !== 'yes') throw new Error('open did not start the app')
      row('PASS', phase, 'started without the focus')
    }

    phase = 'hub-listens check'
    if (options.test) row('SKIP', phase, 'a test install with --dest')
    else if (!isHubHost(info['NAME'] ?? '', hubHost)) row('SKIP', phase, 'not the hub host. The app on this Mac syncs only with a hub on this Mac')
    else {
      if ((await mustRun(runner, host, hubListenScript(ports)))['HUB'] !== 'yes') throw new Error(`no hub on port ${ports.join(' and ')} after ${HUB_WAIT_S} s. See scripts/install-hub-service.sh`)
      row('PASS', phase, `the hub listens on port ${ports.join(' and ')}`)
    }
    return { ok: true, outcome: `PASS - ${target} from commit ${source.head.slice(0, 7)}` }
  }
  let result
  try {
    result = await phases()
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error)
    row('FAIL', phase, detail)
    result = { ok: false, outcome: `FAIL - ${phase}: ${detail}` }
  }
  if (tmp) {
    const cleaned = await runner.run(host, removeFolderScript(tmp))
    row(cleaned.code === 0 ? 'PASS' : 'FAIL', 'cleanup', cleaned.code === 0 ? 'removed the temp folder' : lastLines(cleaned))
    if (cleaned.code !== 0 && result.ok) result = { ok: false, outcome: `FAIL - cleanup: the temp folder ${tmp} stays` }
  }
  return result
}

/** The lines of --dry-run for one machine. @param {string} host @param {MacOptions} options @param {number[]} ports */
export function macPlan(host, options, ports) {
  const target = path.posix.join(options.dest, BUNDLE)
  return [
    `${host === LOCAL ? 'This Mac' : `Mac "${host}" over SSH`}:`,
    '  preflight: check node, pnpm and macOS, and make a temp folder',
    `  sync: ${host === LOCAL ? 'clone' : 'send and clone'} a git bundle of HEAD`,
    '  build: pnpm install, the web app, the desktop shell, electron-builder --mac dir',
    `  running check: look for the app that runs from ${target}${options.restart ? ' and quit it' : ''}`,
    `  install: copy to ${target}.installing, keep one ${BUNDLE}.previous, move into place`,
    '  TLS copy: nothing to copy',
    options.restart ? `  start: open -g ${target} --args --no-focus` : '  start: no --restart, the app does not start',
    options.test ? '  hub-listens check: none for a test install' : `  hub-listens check: on the hub host, wait ${HUB_WAIT_S} s for port ${ports.join(' and ')}`,
    '  cleanup: remove the temp folder',
  ]
}

/**
 * Install on each machine and print one RESULT line for each. Gives the exit code.
 * @param {MacContext & { macs: string[], root: string }} ctx
 */
export async function installMac(ctx) {
  const { options, runner, log } = ctx
  const hosts = pickHosts(options.hosts, [LOCAL, ...ctx.macs])
  if (options.dryRun) {
    for (const host of hosts) {
      for (const line of macPlan(host, options, ctx.ports)) log(line)
      log(resultLine(host, 'dry run, nothing changed'))
    }
    return 0
  }
  const source = await sourceForRun(runner, ctx.root, hosts, log)
  if (!source) return 1
  let failed = 0
  try {
    for (const host of hosts) {
      const result = await installOnMac(host, source, ctx)
      log(resultLine(host, result.outcome))
      if (!result.ok) failed += 1
    }
  } finally {
    await runner.run(LOCAL, removeFolderScript(source.folder))
  }
  return failed === 0 ? 0 : 1
}
