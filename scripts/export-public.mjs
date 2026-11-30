// @ts-check
// "pnpm export:public": make a clean public copy of each app, from its last commit (Q-A 2:1.3, Q-A 2:2.2).
// It reads the source repos with git only. It adds no remote and pushes nothing (Q-A 2:1.7).
import path from 'node:path'
import { parseArgs } from 'node:util'
import { APPS, summaryLine } from './lib/export-core.mjs'
import { DEFAULT_OUT, DEFAULT_SCRUB, DEFAULT_SOURCES, exportApp, readScrub } from './lib/export-run.mjs'

const USAGE = 'Usage: pnpm export:public [--only <app>] [--out <folder>] [--scrub <file>] [--src <folder>] [--dry-run]'
const TEXT = /** @type {const} */ ({ type: 'string' })

try {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: { only: TEXT, out: TEXT, scrub: TEXT, src: TEXT, 'dry-run': { type: 'boolean' } } })
  if (positionals.length > 0) throw new Error(`no argument without a flag.\n${USAGE}`)
  const dryRun = values['dry-run'] === true
  const sources = path.resolve(values.src ?? DEFAULT_SOURCES)
  const out = path.resolve(values.out ?? DEFAULT_OUT)
  const rules = readScrub(path.resolve(values.scrub ?? DEFAULT_SCRUB))
  const names = values.only === undefined ? APPS : [values.only]

  let failed = 0
  for (const name of names) {
    try {
      const result = exportApp({ name, sources, out, rules, dryRun })
      console.log(summaryLine({ ...result, images: result.images.length }))
      for (const image of result.images) console.log(`  image: ${image}`)
      if (dryRun) for (const [word, count] of [...result.counts].sort((a, b) => b[1] - a[1])) console.log(`  ${count} x ${word}`)
      if (!result.ok) {
        failed += 1
        console.error(`${name}: ${result.hits} scrub word(s) are left. ${dryRun ? 'A real run would stop here.' : 'The old copy stays as it was.'}`)
        for (const hit of result.leftovers.slice(0, 50)) console.error(`  ${hit}`)
        if (result.leftovers.length > 50) console.error(`  and ${result.leftovers.length - 50} more`)
      } else if (result.published) {
        console.log(`  made ${result.destination} with 1 commit`)
      }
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
