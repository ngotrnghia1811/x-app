// @ts-check
// The phases of install-linux for each Linux machine (Q-A 2.4). Adapted from x-editor scripts/install-fleet.mjs.
// The AppImage is built on the Linux machine over SSH. Phases: preflight, sync, build, install, launch check, cleanup.
import { BUILD_MS, buildScript, checkPreflight, isWorkFolder, lastLines, LOCAL, makeSource, mustRun, parseFlags, parseValues, pickHosts, PREFLIGHT, quote, removeFolderScript, resultLine, syncSource } from './install-core.mjs'
import { APPIMAGE } from './linux-install.mjs'

// The exit codes: 0 all machines passed, 1 a machine failed, 3 no failure but a machine was off.
export const EXIT_FAIL = 1
export const EXIT_OFF = 3
export const NOT_VERIFIED_OFF = 'Not verified (machine off)'

export const LINUX_HELP = `Usage: pnpm install:linux [--host <name>] [--dry-run]
Build the AppImage of the HEAD commit on each Linux machine and install it with its desktop entry.
Working-tree changes are not in the build. Commit first. The machines come from "linux" in machines.json.
--host <name>  Install on this machine only. Repeat it for more machines.
--dry-run      Print the steps and change nothing.
Exit code: 0 passed, ${EXIT_FAIL} failed, 2 wrong use, ${EXIT_OFF} a machine was off.`

// The variables that an app needs to reach the desktop session from an SSH shell.
const DESKTOP_SESSION = `while IFS= read -r line; do
  case "$line" in DISPLAY=*|WAYLAND_DISPLAY=*|XAUTHORITY=*|XDG_RUNTIME_DIR=*|DBUS_SESSION_BUS_ADDRESS=*|XDG_SESSION_TYPE=*) export "$line" ;; esac
done < <(systemctl --user show-environment 2>/dev/null)`

/** @param {string[]} argv */
export const parseLinuxArgs = (argv) => parseFlags(argv, ['--host', '--dry-run'])

/**
 * True when SSH got no answer from the machine. A refused login or a changed host key is a failure, not an off machine.
 * @param {import('./install-core.mjs').Result} result
 */
export function isMachineOff(result) {
  return result.code === 255 && /Could not resolve hostname|timed out|No route to host|Host is down|Network is unreachable|Stopped after/i.test(result.stderr)
}

/**
 * @typedef {{
 *   options: ReturnType<typeof parseLinuxArgs>, runner: import('./install-core.mjs').Runner, log: (line: string) => void
 * }} LinuxContext
 */

/**
 * @param {string} host @param {import('./install-core.mjs').Source} source @param {LinuxContext} ctx
 * @returns {Promise<{ status: 'pass' | 'fail' | 'off', outcome: string }>}
 */
export async function installOnLinux(host, source, { runner, log }) {
  const row = (/** @type {'PASS' | 'FAIL' | 'SKIP'} */ status, /** @type {string} */ phase, /** @type {string} */ detail) => log(`${status} ${host}: ${phase} - ${detail}`)
  const shell = /** @type {const} */ ({ shell: 'bash' })
  let phase = 'preflight'
  let tmp = ''
  const phases = async () => {
    const first = await runner.run(host, PREFLIGHT, shell)
    if (isMachineOff(first)) {
      row('SKIP', phase, 'the machine does not answer')
      return { status: /** @type {const} */ ('off'), outcome: NOT_VERIFIED_OFF }
    }
    if (first.code !== 0) throw new Error(lastLines(first))
    const info = parseValues(first.stdout)
    if (isWorkFolder(info['TMP'] ?? '')) tmp = info['TMP'] ?? ''
    row('PASS', phase, checkPreflight(info, 'Linux'))

    phase = 'sync'
    const app = await syncSource(runner, host, source, tmp, shell)
    row('PASS', phase, `commit ${source.head.slice(0, 7)}`)

    phase = 'build'
    const built = await mustRun(runner, host, `${buildScript(app, tmp, '--linux AppImage')}
BUILT="$(find ${quote(`${app}/release`)} -maxdepth 1 -type f -name '*.AppImage' | head -n 1)"
[ -n "$BUILT" ] || exit 33
echo "BUILT=$BUILT"`, { ...shell, timeoutMs: BUILD_MS })
    if (!built['BUILT']) throw new Error('the build made no AppImage')
    row('PASS', phase, 'an AppImage with its own web build')

    phase = 'install'
    const done = await mustRun(runner, host, `cd ${quote(app)} || exit 61
node scripts/lib/linux-install.mjs ${quote(built['BUILT'])} ${quote(`${app}/packages/app/dist/icon-512.png`)} || exit 62`, shell)
    const target = done['TARGET'] ?? ''
    if (!target.endsWith(`/${APPIMAGE}`) || !done['ENTRY']) throw new Error('the install named no AppImage and no desktop entry')
    row('PASS', phase, `${target}, desktop entry ${done['ENTRY']}, backup ${done['BACKUP']}`)

    phase = 'launch check'
    const launched = await mustRun(runner, host, `${DESKTOP_SESSION}
cd ${quote(app)} || exit 71
node scripts/lib/linux-launch.mjs ${quote(target)} ${quote(tmp)}`, shell)
    if (launched['LAUNCH'] !== 'ready') throw new Error('the app did not report that it is ready')
    row('PASS', phase, launched['DETAIL'] ?? 'ready')
    return { status: /** @type {const} */ ('pass'), outcome: `PASS - ${target} from commit ${source.head.slice(0, 7)}` }
  }
  /** @type {Awaited<ReturnType<typeof installOnLinux>>} */
  let result
  try {
    result = await phases()
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error)
    row('FAIL', phase, detail)
    result = { status: 'fail', outcome: `FAIL - ${phase}: ${detail}` }
  }
  if (tmp) {
    const cleaned = await runner.run(host, removeFolderScript(tmp), shell)
    row(cleaned.code === 0 ? 'PASS' : 'FAIL', 'cleanup', cleaned.code === 0 ? 'removed the temp folder' : lastLines(cleaned))
    if (cleaned.code !== 0 && result.status === 'pass') result = { status: 'fail', outcome: `FAIL - cleanup: the temp folder ${tmp} stays` }
  }
  return result
}

/** The lines of --dry-run for one machine. @param {string} host */
export function linuxPlan(host) {
  return [
    `Linux machine "${host}" over SSH:`,
    '  preflight: check that it answers, then node and pnpm, and make a temp folder',
    '  sync: send and clone a git bundle of HEAD',
    '  build: pnpm install, the web app, the desktop shell, electron-builder --linux AppImage',
    `  install: ~/Applications/${APPIMAGE} with one backup, the icon and ~/.local/share/applications/x-starter.desktop`,
    '  launch check: start the app in check mode with temp data, wait for its ready line, stop it',
    '  cleanup: remove the temp folder',
  ]
}

/**
 * Install on each Linux machine and print one RESULT line for each. Gives the exit code.
 * @param {LinuxContext & { linux: string[], root: string }} ctx
 */
export async function installLinux(ctx) {
  const { options, runner, log } = ctx
  const hosts = pickHosts(options.hosts, ctx.linux)
  if (options.dryRun) {
    for (const host of hosts) {
      for (const line of linuxPlan(host)) log(line)
      log(resultLine(host, 'dry run, nothing changed'))
    }
    return 0
  }
  const source = await makeSource(runner, ctx.root)
  log(`Source: commit ${source.head.slice(0, 7)}.${source.changes > 0 ? ' The working tree has changes. They are not in this build.' : ''}`)
  const seen = new Set()
  try {
    for (const host of hosts) {
      const result = await installOnLinux(host, source, ctx)
      log(resultLine(host, result.outcome))
      seen.add(result.status)
    }
  } finally {
    await runner.run(LOCAL, removeFolderScript(source.folder))
  }
  if (seen.has('fail')) return EXIT_FAIL
  return seen.has('off') ? EXIT_OFF : 0
}
