// @ts-check
// check:template. Make the sample app x-sample from template/ in a temp folder with the real new-app command.
// Then install it and run its checks (Q-A 9.4). The browsers of those checks are headless.
// Run it as: ./template/scripts/dev/cleanenv.sh pnpm check:template
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createReporter, logFileFor } from '../template/scripts/lib/check-lib.mjs'
import { COMMIT_SUBJECT, DOC_FILES } from './lib/new-app-logic.mjs'
import { KIT_GUIDELINE, KIT_ROOT } from './lib/new-app-run.mjs'

// WHY 890 s: a check script ends within 900 s (guideline section 9), its cleanup too.
const LIMIT_MS = 890_000
const NAME = 'x-sample'
const OLD_NAMES = /x-starter|X_STARTER|X Starter|xStarter|X-Starter/
// WHY: the check reads no git config, so no hook and no signing prompt of the user runs.
const GIT_ENV = { ...process.env, GIT_CONFIG_GLOBAL: os.devNull, GIT_CONFIG_NOSYSTEM: '1' }

const logFile = logFileFor(process.argv[1] ?? 'check-template.mjs', KIT_ROOT)
// WHY: an output file of an older failed run must not pass as one of this run.
fs.mkdirSync(path.dirname(logFile), { recursive: true })
for (const file of fs.readdirSync(path.dirname(logFile))) {
  if (/^check-template-.*\.txt$/.test(file)) fs.rmSync(path.join(path.dirname(logFile), file))
}
const reporter = createReporter({ logFile })
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'x-app-check-template-'))
const sample = path.join(work, NAME)

/** @type {Set<number>} the process groups of the running commands */
const running = new Set()
// WHY here: the temp folder goes away and each command stops, also when the script dies.
process.on('exit', () => {
  for (const pid of running) {
    try {
      process.kill(-pid, 'SIGTERM')
    } catch {
      // The group is gone already.
    }
  }
  fs.rmSync(work, { recursive: true, force: true, maxRetries: 5 })
})
for (const [signal, code] of /** @type {const} */ ([['SIGINT', 130], ['SIGTERM', 143], ['SIGHUP', 129]])) process.on(signal, () => process.exit(code))
setTimeout(() => {
  reporter.report('FAIL', 'time limit', `the check ran longer than ${LIMIT_MS / 1000} s`)
  process.exit(reporter.finish())
}, LIMIT_MS).unref()

/**
 * Run a command in its own process group and keep all its output.
 * @param {string} command @param {string[]} args @param {{ cwd?: string, env?: NodeJS.ProcessEnv }} [options]
 * @returns {Promise<{ code: number | null, output: string, seconds: number }>}
 */
function run(command, args, { cwd = sample, env = process.env } = {}) {
  const start = Date.now()
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd, env, detached: true, stdio: ['ignore', 'pipe', 'pipe'] })
    if (child.pid) running.add(child.pid)
    let output = ''
    for (const stream of [child.stdout, child.stderr]) stream.setEncoding('utf8').on('data', (text) => (output += text))
    child.on('error', reject)
    child.on('close', (code) => {
      if (child.pid) running.delete(child.pid)
      resolve({ code, output, seconds: Math.round((Date.now() - start) / 1000) })
    })
  })
}

class Skip extends Error {}

/**
 * One row of the report. WHY "blocker": a step that cannot run is a SKIP, and a SKIP counts as a failure.
 * @param {string} name @param {string} blocker why the step cannot run, or '' @param {() => Promise<string> | string} check
 */
async function step(name, blocker, check) {
  try {
    if (blocker) throw new Skip(blocker)
    reporter.report('PASS', name, await check())
    return true
  } catch (err) {
    reporter.report(err instanceof Skip ? 'SKIP' : 'FAIL', name, err instanceof Error ? err.message : String(err))
    return false
  }
}

/** The error of a failed command. The full output goes to a file, because the temp folder goes away. @param {string} name @param {Awaited<ReturnType<typeof run>>} result */
function failed(name, result) {
  const file = path.join(path.dirname(logFile), `check-template-${name.replaceAll(':', '-')}.txt`)
  fs.writeFileSync(file, result.output)
  const lines = result.output.split('\n').filter((line) => /FAIL|SKIP|ERR|rror/.test(line))
  return new Error(`exit code ${result.code}. ${lines.slice(0, 3).join(' | ')} Full output: ${path.relative(KIT_ROOT, file)}`)
}

/** @param {string[]} args */
async function git(...args) {
  const result = await run('git', args, { env: GIT_ENV })
  if (result.code !== 0) throw failed('git', result)
  return result.output.trim()
}

/** Every file below the sample, as a path from it. @param {string} [below] @returns {string[]} */
function filesOf(below = '') {
  return fs.readdirSync(path.join(sample, below), { withFileTypes: true }).flatMap((entry) => {
    const name = path.join(below, entry.name)
    if (entry.name === '.git') return []
    return entry.isDirectory() ? filesOf(name) : [name]
  })
}

let block = 0
const made = await step('new-app', '', async () => {
  const guideline = path.join(work, 'x-app-guideline.md')
  fs.copyFileSync(KIT_GUIDELINE, guideline)
  const args = [path.join(KIT_ROOT, 'scripts', 'new-app.mjs'), NAME, '--dest', sample, '--target', 'Sample', '--guideline', guideline]
  const result = await run(process.execPath, args, { cwd: KIT_ROOT, env: GIT_ENV })
  if (result.code !== 0) throw failed('new-app', result)
  block = Number(/^Port block (\d+):/m.exec(result.output)?.[1])
  if (!block) throw failed('new-app', result)
  return `made ${NAME} with a temp guideline copy, printed port block ${block}`
})
const noSample = made ? '' : 'new-app did not pass'

await step('names', noSample, () => {
  const docs = DOC_FILES.map((doc) => path.join('docs', doc))
  const files = filesOf().filter((file) => !docs.includes(file))
  const stale = files.filter((file) => OLD_NAMES.test(`${file}\n${fs.readFileSync(path.join(sample, file), 'utf8')}`))
  if (stale.length > 0) throw new Error(`the old name is left in ${stale.join(', ')}`)
  return `no skeleton name in ${files.length} files outside the 3 docs (5 spellings)`
})
await step('docs', noSample, () => {
  const missing = DOC_FILES.filter((doc) => !fs.existsSync(path.join(sample, 'docs', doc)))
  if (missing.length > 0) throw new Error(`missing in docs/: ${missing.join(', ')}`)
  return DOC_FILES.join(', ')
})
await step('machines file', noSample, async () => {
  if (fs.existsSync(path.join(sample, 'machines.json'))) throw new Error('machines.json exists, but only pnpm machines writes it')
  const ignored = await run('git', ['check-ignore', '--quiet', 'machines.json'], { env: GIT_ENV })
  if (ignored.code !== 0) throw new Error('git does not ignore machines.json in the sample')
  return 'machines.json does not exist, and git ignores it'
})
await step('port block', noSample, () => {
  const config = fs.readFileSync(path.join(sample, 'packages', 'hub', 'src', 'config.ts'), 'utf8')
  const written = Number(/^export const PORT_BLOCK = (\d+)$/m.exec(config)?.[1])
  if (written !== block) throw new Error(`config.ts holds ${written}, new-app printed ${block}`)
  return `PORT_BLOCK is ${written}`
})
await step('first commit', noSample, async () => {
  const subjects = await git('log', '--format=%s')
  if (subjects !== COMMIT_SUBJECT(NAME)) throw new Error(`the commits are "${subjects}"`)
  return `one commit "${subjects}"`
})

const installed = await step('install', noSample, async () => {
  // WHY frozen: the sample uses the lockfile of the template, so nothing new is resolved.
  const result = await run('pnpm', ['install', '--frozen-lockfile', '--prefer-offline'])
  if (result.code !== 0) throw failed('install', result)
  const [, reused = '?', downloaded = '?'] = [...result.output.matchAll(/reused (\d+), downloaded (\d+)/g)].at(-1) ?? []
  return `${reused} packages from the pnpm store, ${downloaded} downloaded, ${result.seconds} s`
})
for (const script of ['typecheck', 'test', 'check:app', 'check:sync']) {
  await step(script, installed ? '' : 'install did not pass', async () => {
    const result = await run(path.join(sample, 'scripts', 'dev', 'cleanenv.sh'), ['pnpm', script])
    if (result.code !== 0) {
      const error = failed(script, result)
      // WHY these words: a browser check installs a missing browser itself. These lines show that it got no browser.
      if (!/the browser did not launch|playwright install|Executable doesn't exist/.test(result.output)) throw error
      throw new Skip(`a Playwright browser is missing or did not start. ${error.message}`)
    }
    const tests = [...result.output.matchAll(/Tests\s+(\d+) passed/g)].reduce((sum, match) => sum + Number(match[1]), 0)
    const rows = result.output.match(/^PASS /gm)?.length ?? 0
    const counted = script === 'test' ? `${tests} tests passed, ` : rows > 0 ? `${rows} PASS rows, ` : ''
    return `exit 0, ${counted}${result.seconds} s`
  })
}
await step('clean tree', noSample, async () => {
  const status = await git('status', '--porcelain')
  if (status !== '') throw new Error(`git status shows: ${status.replaceAll('\n', ' | ')}`)
  return 'git status is empty after the checks'
})

process.exit(reporter.finish())
