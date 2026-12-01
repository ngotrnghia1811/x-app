// @ts-check
// "pnpm export:public": make a clean public copy of each app, from its last commit (Q-A 2:1.3, Q-A 2:2.2).
// With --history it keeps the whole scrubbed history of the current branch (Q-A 2:5.2).
// It reads the source repos with git only. It adds no remote and pushes nothing (Q-A 2:1.7).
import path from 'node:path'
import { parseArgs } from 'node:util'
import { APPS, summaryLine } from './lib/export-core.mjs'
import { historySummaryLine } from './lib/export-history-core.mjs'
import { DEFAULT_HISTORY_OUT, exportHistory } from './lib/export-history-run.mjs'
import { DEFAULT_OUT, DEFAULT_SCRUB, DEFAULT_SOURCES, exportApp, readScrub } from './lib/export-run.mjs'

const USAGE = 'Usage: pnpm export:public [--history] [--only <app>] [--out <folder>] [--scrub <file>] [--src <folder>] [--dry-run]'
const TEXT = /** @type {const} */ ({ type: 'string' })
const FLAG = /** @type {const} */ ({ type: 'boolean' })

/** @param {import('./lib/export-core.mjs').Rules} rules @param {{ name: string, sources: string, out: string, dryRun: boolean }} options */
function reportSnapshot(rules, { name, sources, out, dryRun }) {
  const result = exportApp({ name, sources, out, rules, dryRun })
  console.log(summaryLine({ ...result, images: result.images.length }))
  for (const image of result.images) console.log(`  image: ${image}`)
  if (dryRun) for (const [word, count] of [...result.counts].sort((a, b) => b[1] - a[1])) console.log(`  ${count} x ${word}`)
  if (!result.ok) {
    console.error(`${name}: ${result.hits} scrub word(s) are left. ${dryRun ? 'A real run would stop here.' : 'The old copy stays as it was.'}`)
    for (const hit of result.leftovers.slice(0, 50)) console.error(`  ${hit}`)
    if (result.leftovers.length > 50) console.error(`  and ${result.leftovers.length - 50} more`)
  } else if (result.published) {
    console.log(`  made ${result.destination} with 1 commit`)
  }
  return result.ok
}

/** @param {import('./lib/export-core.mjs').Rules} rules @param {{ name: string, sources: string, out: string, dryRun: boolean }} options */
function reportHistory(rules, { name, sources, out, dryRun }) {
  const result = exportHistory({ name, sources, out, rules, dryRun, log: (line) => process.stderr.write(`${line}\n`) })
  const { refs } = result
  console.log(`  source HEAD at start: ${result.sha.slice(0, 7)}`)
  console.log(`  not published: ${refs.tags} tags, ${refs.branches} other branches, ${refs.others} other refs`)
  for (const file of result.binaryReplaced) console.log(`  binary replaced by its newest version: ${file}`)
  for (const file of result.binaryDropped) console.log(`  binary dropped: ${file}`)
  for (const file of result.submodules) console.log(`  submodule dropped: ${file}`)
  for (const [reason, count] of result.dropReasons) console.log(`  dropped: ${count} x ${reason}`)
  if (dryRun) for (const [word, count] of [...result.counts].sort((a, b) => b[1] - a[1])) console.log(`  ${count} x ${word}`)
  console.log(historySummaryLine({ ...result, binaryReplaced: result.binaryReplaced.length, binaryDropped: result.binaryDropped.length, hits: result.leftovers.length, secrets: result.secrets.length }))
  for (const found of result.secrets) console.log(`  secret-like: ${found.kind} in source commit ${found.short} ${found.path}:${found.line}, length ${found.length}`)
  console.log(`  ${result.fastForward}`)
  console.log(`  source HEAD at end: ${result.endSha.slice(0, 7)}${result.endSha === result.sha ? '' : ' (it moved during the run, the run used the HEAD at the start)'}`)
  if (!result.ok) {
    console.error(`${name}: ${result.leftovers.length} scrub word(s) and ${result.problems.length} other problem(s) are left. ${dryRun ? 'A real run would stop here.' : 'The old copy stays as it was.'}`)
    if (result.leftovers.length > 0) console.error('  Each id below is a commit of the source repo.')
    for (const hit of result.leftovers.slice(0, 50)) console.error(`  ${hit}`)
    if (result.leftovers.length > 50) console.error(`  and ${result.leftovers.length - 50} more`)
    for (const problem of result.problems) console.error(`  ${problem}`)
  } else if (result.published) {
    console.log(`  made ${result.destination} with ${result.newCommits} commits`)
  }
  return result.ok
}

try {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: { only: TEXT, out: TEXT, scrub: TEXT, src: TEXT, history: FLAG, 'dry-run': FLAG } })
  if (positionals.length > 0) throw new Error(`no argument without a flag.\n${USAGE}`)
  const dryRun = values['dry-run'] === true
  const history = values.history === true
  const sources = path.resolve(values.src ?? DEFAULT_SOURCES)
  const out = path.resolve(values.out ?? (history ? DEFAULT_HISTORY_OUT : DEFAULT_OUT))
  const rules = readScrub(path.resolve(values.scrub ?? DEFAULT_SCRUB))
  const names = values.only === undefined ? APPS : [values.only]

  let failed = 0
  for (const name of names) {
    try {
      if (!(history ? reportHistory : reportSnapshot)(rules, { name, sources, out, dryRun })) failed += 1
    } catch (err) {
      failed += 1
      console.error(`${name}: ${err instanceof Error ? err.message : String(err)}`)
    }
  }
  if (dryRun) console.log('Dry run: nothing was written.')
  if (failed > 0) process.exitCode = 1
} catch (err) {
  console.error(`export-public: ${err instanceof Error ? err.message : String(err)}`)
  process.exitCode = 1
}
