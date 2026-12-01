// "pnpm export:public --history" on a temp git repo with 8 commits. The words here are fake: alice, her paths, her host and a documentation address.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { describe, it } from 'node:test'
import { findHits, parseScrub } from '../scripts/lib/export-core.mjs'
import { KIT_ROOT } from '../scripts/lib/export-run.mjs'
import { git, gitEnv, tempFolder } from './helpers.mjs'

const OWNER = { login: 'alice-gh', email: '1+alice-gh@users.noreply.example.org' }
const SCRUB = {
  owner: OWNER,
  replace: { '/Users/alice': '/Users/you', 'alice@example.org': 'you@example.com', 'Alice Real': 'You', 'Alice-Mac': 'my-mac', '10.9.8.7': '192.0.2.7', alice: 'you', 'alice-pc': 'my-pc' },
  scan: ['10.9.'],
  keep: ['https://github.com/alice-gh/', 'Copyright (c) 2026 alice-gh'],
}
const rules = parseScrub(SCRUB)
// Pictures hold a zero byte. They hold no scrub word.
const bin = (...tail) => Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x00, ...tail])
const [LOGO1, LOGO2, LOGO3, LOGO4, OLD] = [bin(1), bin(2), bin(3), bin(4), bin(9)]

const env = { ...gitEnv({ name: 'Source Author', email: 'source@example.org' }), GIT_OPTIONAL_LOCKS: '0' }
// A run takes about one second. The timeout turns a hang into a failure.
const run = (...args) => spawnSync(process.execPath, [path.join(KIT_ROOT, 'scripts', 'export-public.mjs'), ...args], { env, encoding: 'utf8', timeout: 60_000 })
const writeScrub = (extra = {}) => {
  const file = path.join(tempFolder(), 'scrub.json')
  fs.writeFileSync(file, JSON.stringify({ ...SCRUB, ...extra }))
  return file
}

/** Write files in a repo. A value of null removes the file. */
function put(repo, files) {
  for (const [file, content] of Object.entries(files)) {
    const full = path.join(repo, file)
    if (content === null) fs.rmSync(full)
    else {
      fs.mkdirSync(path.dirname(full), { recursive: true })
      fs.writeFileSync(full, content)
    }
  }
}

/** A commit of everything with fake authors and a fixed zone for each number n. */
function commit(repo, n, message, files = {}) {
  put(repo, files)
  git(repo, env, 'add', '-A', '-f')
  const when = `2026-01-0${n}T10:00:00 +0${n}00`
  const stamp = { GIT_AUTHOR_NAME: 'Alice Real', GIT_AUTHOR_EMAIL: 'alice@example.org', GIT_AUTHOR_DATE: when, GIT_COMMITTER_NAME: 'Committer Two', GIT_COMMITTER_EMAIL: 'two@example.org', GIT_COMMITTER_DATE: `2026-01-0${n}T20:30:00 +0${n}30` }
  git(repo, { ...env, ...stamp }, 'commit', '-q', '--allow-empty', '-m', message)
  return git(repo, env, 'rev-parse', 'HEAD')
}

/**
 * A source with 8 commits: c3 and c8 change only a dropped folder, a branch and a merge, a binary file that changes three times,
 * a binary file that is deleted, and no README in the first commit.
 */
function makeSource(sources, name = 'x-demo') {
  const repo = path.join(sources, name)
  fs.mkdirSync(repo, { recursive: true })
  git(repo, env, 'init', '-q', '-b', 'main')
  const c = {}
  c[1] = commit(repo, 1, 'first: alice sets up /Users/alice/x', { 'src/main.ts': 'export const HOST = "alice-pc"\n', 'logo.png': LOGO1, 'old.bin': OLD })
  c[2] = commit(repo, 2, 'add the readme', {
    'README.md': '# x-demo\n\nPath /Users/alice/x, mail alice@example.org, host Alice-Mac.local, address 10.9.8.7.\n\n## License\n\nThis repository does not include a license file.\n',
    'logo.png': LOGO2, 'src/main.ts': 'export const HOST = "alice-pc"\nexport const N = 2\n', '.opencode/a.yaml': 'owner: alice\n',
  })
  c[3] = commit(repo, 3, 'agent notes only', { '.opencode/b.yaml': 'owner: alice\n' })
  c[4] = commit(repo, 4, 'drop the old file', { 'old.bin': null, 'docs/guide.md': 'Guide by alice\n' })
  git(repo, env, 'checkout', '-q', '-b', 'feature')
  c[5] = commit(repo, 5, 'feature work', { 'src/feature.ts': 'export const F = 1\n' })
  git(repo, env, 'checkout', '-q', 'main')
  c[6] = commit(repo, 6, 'new logo', { 'logo.png': LOGO3, 'src/main.ts': 'export const HOST = "my"\n' })
  const stamp = { GIT_AUTHOR_NAME: 'Alice Real', GIT_AUTHOR_EMAIL: 'alice@example.org', GIT_AUTHOR_DATE: '2026-01-07T10:00:00 +0700', GIT_COMMITTER_NAME: 'Alice Real', GIT_COMMITTER_EMAIL: 'alice@example.org', GIT_COMMITTER_DATE: '2026-01-07T10:00:00 +0700' }
  git(repo, { ...env, ...stamp }, 'merge', '-q', '--no-ff', '-m', 'Merge feature of alice', 'feature')
  c[7] = git(repo, env, 'rev-parse', 'HEAD')
  c[8] = commit(repo, 8, 'run data only', { 'check-logs/x.log': 'alice\n' })
  git(repo, env, 'tag', 'v1')
  return { repo, c }
}

/** The source folder state that a read must not change. */
function sourceState(repo) {
  const files = (folder) => fs.readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(folder, entry.name)
    return entry.isDirectory() ? files(full) : [`${path.relative(repo, full)}:${fs.statSync(full).size}:${fs.statSync(full).mtimeMs}`]
  })
  return { head: git(repo, env, 'rev-parse', 'HEAD'), status: git(repo, env, 'status', '--porcelain'), refs: git(repo, env, 'for-each-ref'), files: files(path.join(repo, '.git')).sort() }
}

const lines = (text) => text.split('\n').filter((line) => line !== '')
const treeFiles = (copy, commitId) => lines(git(copy, env, 'ls-tree', '-r', '--name-only', commitId))
const commitsOf = (copy) => lines(git(copy, env, 'rev-list', '--reverse', '--topo-order', 'HEAD'))

describe('the export-public command with --history', () => {
  it('keeps the scrubbed history, drops what it must and leaves the source as it was', () => {
    const sources = tempFolder()
    const { repo, c } = makeSource(sources)
    const before = sourceState(repo)
    const out = path.join(tempFolder(), 'hist')

    const result = run('--history', '--src', sources, '--out', out, '--scrub', writeScrub(), '--only', 'x-demo')

    assert.equal(result.status, 0, result.stderr)
    assert.match(result.stdout, new RegExp(`^x-demo \\(${c[8].slice(0, 7)}\\): source commits 8, new commits 6, pruned 2, files dropped 3, binary paths replaced 1, binary paths dropped 1, blobs scanned \\d+, hits left 0, secret-like findings 0, time [\\d.]+ s$`, 'm'))
    assert.match(result.stdout, /^ {2}binary dropped: old\.bin$/m)
    assert.match(result.stdout, /^ {2}binary replaced by its newest version: logo\.png$/m)
    assert.match(result.stdout, /^ {2}not published: 1 tags, 1 other branches, 0 other refs$/m)
    assert.match(result.stdout, /^ {2}no old copy$/m)
    assert.match(result.stdout, new RegExp(`source HEAD at start: ${c[8].slice(0, 7)}$`, 'm'))
    assert.match(result.stdout, new RegExp(`source HEAD at end: ${c[8].slice(0, 7)}$`, 'm'))
    assert.match(result.stdout, /made .*x-demo with 6 commits/)

    const copy = path.join(out, 'x-demo')
    const ids = commitsOf(copy)
    assert.equal(ids.length, 6)
    assert.equal(git(copy, env, 'rev-parse', '--abbrev-ref', 'HEAD'), 'main')
    assert.equal(git(copy, env, 'status', '--porcelain'), '')
    assert.deepEqual(fs.readdirSync(out), ['x-demo'])
    // One merge. Its parents are two new commits.
    assert.equal(lines(git(copy, env, 'rev-list', '--merges', 'HEAD')).length, 1)
    // The owner is author and committer. The dates and zones of the source stay.
    assert.deepEqual([...new Set(lines(git(copy, env, 'log', '--format=%an|%ae|%cn|%ce')))], [`${OWNER.login}|${OWNER.email}|${OWNER.login}|${OWNER.email}`])
    const keptOld = [c[1], c[2], c[4], c[5], c[6], c[7]]
    const dates = (folder, list) => list.map((id) => git(folder, env, 'log', '-1', '--date=raw', '--format=%ad|%cd', id)).sort()
    assert.deepEqual(dates(copy, ids), dates(repo, keptOld))
    for (const id of ids) {
      const files = treeFiles(copy, id)
      // LICENSE in every commit. No agent folder and no run data.
      assert.ok(files.includes('LICENSE'), id)
      assert.ok(files.every((file) => !file.startsWith('.opencode') && !file.startsWith('check-logs') && file !== 'old.bin'), id)
      // The README of each commit has the license section. The first commit has no README.
      if (files.includes('README.md')) assert.ok(git(copy, env, 'show', `${id}:README.md`).endsWith('## License\n\nMIT. See LICENSE.\n\nPart of the x-app family: https://github.com/alice-gh/x-app'), id)
    }
    assert.equal(treeFiles(copy, ids[0]).includes('README.md'), false)
    // The picture is the newest version in every commit that has it.
    const newest = git(repo, env, 'rev-parse', `${c[8]}:logo.png`)
    for (const id of ids) assert.equal(git(copy, env, 'rev-parse', `${id}:logo.png`), newest, id)
    // A text file keeps its own old versions, scrubbed.
    assert.equal(git(copy, env, 'show', `${ids[0]}:src/main.ts`), 'export const HOST = "my-pc"')
    assert.equal(git(copy, env, 'show', `${ids[0]}:LICENSE`).split('\n')[2], 'Copyright (c) 2026 alice-gh')
    // Zero scrub hits in every blob, name and message.
    for (const id of ids) {
      assert.deepEqual(findHits(git(copy, env, 'log', '-1', '--format=%B', id), rules), [], id)
      for (const file of treeFiles(copy, id)) {
        assert.deepEqual(findHits(file, rules), [], file)
        assert.deepEqual(findHits(spawnSync('git', ['show', `${id}:${file}`], { cwd: copy, env, encoding: 'latin1' }).stdout, rules), [], `${id}:${file}`)
      }
    }
    assert.equal(git(copy, env, 'log', '--format=%s', '--reverse').split('\n')[0], 'first: you sets up /Users/you/x')
    // The source: same HEAD, same status, same refs, same .git files.
    assert.deepEqual(sourceState(repo), before)
  })

  it('makes the same tip tree as the snapshot mode', () => {
    const sources = tempFolder()
    makeSource(sources)
    const scrub = writeScrub()
    const snap = path.join(tempFolder(), 'snap')
    const hist = path.join(tempFolder(), 'hist')

    assert.equal(run('--src', sources, '--out', snap, '--scrub', scrub, '--only', 'x-demo').status, 0)
    assert.equal(run('--history', '--src', sources, '--out', hist, '--scrub', scrub, '--only', 'x-demo').status, 0)

    assert.equal(git(path.join(hist, 'x-demo'), env, 'rev-parse', 'HEAD^{tree}'), git(path.join(snap, 'x-demo'), env, 'rev-parse', 'HEAD^{tree}'))
  })

  it('gives the same commit ids on a second run and keeps the old ids when the source grows', () => {
    const sources = tempFolder()
    const { repo } = makeSource(sources)
    const scrub = writeScrub()
    const a = path.join(tempFolder(), 'a')
    const b = path.join(tempFolder(), 'b')
    assert.equal(run('--history', '--src', sources, '--out', a, '--scrub', scrub, '--only', 'x-demo').status, 0)
    assert.equal(run('--history', '--src', sources, '--out', b, '--scrub', scrub, '--only', 'x-demo').status, 0)
    const first = git(path.join(a, 'x-demo'), env, 'rev-parse', 'HEAD')
    assert.equal(git(path.join(b, 'x-demo'), env, 'rev-parse', 'HEAD'), first)
    assert.equal(git(path.join(a, 'x-demo'), env, 'rev-list', 'HEAD'), git(path.join(b, 'x-demo'), env, 'rev-list', 'HEAD'))

    // The output has an origin. A new source commit then gives a plain push, and the origin stays.
    const copy = path.join(b, 'x-demo')
    git(copy, env, 'remote', 'add', 'origin', 'https://example.org/alice-gh/x-demo.git')
    commit(repo, 9, 'more code by alice', { 'src/more.ts': 'export const M = 1\n' })
    const plain = run('--history', '--src', sources, '--out', b, '--scrub', scrub, '--only', 'x-demo')
    assert.equal(plain.status, 0, plain.stderr)
    assert.match(plain.stdout, new RegExp(`^ {2}old tip ${first.slice(0, 7)} is in the new history: yes, a plain push works$`, 'm'))
    git(copy, env, 'merge-base', '--is-ancestor', first, 'HEAD')
    assert.equal(git(copy, env, 'remote', 'get-url', 'origin'), 'https://example.org/alice-gh/x-demo.git')
    assert.equal(git(copy, env, 'remote'), 'origin')

    // A new picture at HEAD changes the id of every commit that has the picture. A plain push cannot work.
    const grown = git(copy, env, 'rev-parse', 'HEAD')
    commit(repo, 9, 'new picture', { 'logo.png': LOGO4 })
    const forced = run('--history', '--src', sources, '--out', b, '--scrub', scrub, '--only', 'x-demo')
    assert.equal(forced.status, 0, forced.stderr)
    assert.match(forced.stdout, new RegExp(`^ {2}old tip ${grown.slice(0, 7)} is in the new history: no, a force push is needed$`, 'm'))
    assert.equal(git(copy, env, 'remote', 'get-url', 'origin'), 'https://example.org/alice-gh/x-demo.git')
  })

  it('writes nothing in a dry run and prints the plan', () => {
    const sources = tempFolder()
    const { repo } = makeSource(sources)
    const before = sourceState(repo)
    const out = path.join(tempFolder(), 'hist')

    const result = run('--history', '--dry-run', '--src', sources, '--out', out, '--scrub', writeScrub(), '--only', 'x-demo')

    assert.equal(result.status, 0, result.stderr)
    assert.equal(fs.existsSync(out), false)
    assert.match(result.stdout, /source commits 8, new commits 6, pruned 2, files dropped 3, binary paths replaced 1, binary paths dropped 1, blobs scanned \d+, hits left 0/)
    assert.match(result.stdout, /^ {2}binary dropped: old\.bin$/m)
    assert.match(result.stdout, /^ {2}dropped: 2 x run data or agent folder \.opencode$/m)
    assert.match(result.stdout, /^ {2}\d+ x alice$/m)
    assert.match(result.stdout, /^Dry run: nothing was written\.$/m)
    assert.deepEqual(sourceState(repo), before)
  })

  it('stops on a word in an OLD commit, lists it and keeps the old copy', () => {
    const sources = tempFolder()
    const { repo } = makeSource(sources)
    const out = path.join(tempFolder(), 'hist')
    assert.equal(run('--history', '--src', sources, '--out', out, '--scrub', writeScrub(), '--only', 'x-demo').status, 0)
    const copy = path.join(out, 'x-demo')
    const tip = git(copy, env, 'rev-parse', 'HEAD')
    // A new scan word. It is in an old file version, an old message and in no file at the tip.
    commit(repo, 9, 'tip has nothing', { 'src/main.ts': 'export const HOST = "none"\n' })
    git(repo, env, 'commit', '-q', '--amend', '-m', 'tip has nothing')

    const result = run('--history', '--src', sources, '--out', out, '--scrub', writeScrub({ scan: ['10.9.', 'guide by', 'first:'] }), '--only', 'x-demo')

    assert.equal(result.status, 1)
    assert.match(result.stderr, /x-demo: 2 scrub word\(s\) and 0 other problem\(s\) are left\. The old copy stays as it was\./)
    assert.match(result.stderr, /^ {2}[0-9a-f]{7} docs\/guide\.md:1 guide by$/m)
    // The id names a commit of the source repo, because the new repo is removed.
    const hit = /^ {2}([0-9a-f]{7}) docs\/guide\.md:1 guide by$/m.exec(result.stderr)
    assert.match(git(repo, env, 'show', `${hit?.[1]}:docs/guide.md`), /guide by/i)
    assert.match(result.stderr, /^ {2}[0-9a-f]{7} \(message\):1 first:$/m)
    assert.equal(git(copy, env, 'rev-parse', 'HEAD'), tip)
    assert.deepEqual(fs.readdirSync(out), ['x-demo'])
  })

  it('stops when a binary file holds a scrub word, and when a name differs only in the scrub', () => {
    const sources = tempFolder()
    const { repo } = makeSource(sources)
    commit(repo, 9, 'photo', { 'photo.png': Buffer.concat([bin(5), Buffer.from('alice')]) })
    const out = path.join(tempFolder(), 'hist')
    const scrub = writeScrub()

    const result = run('--history', '--src', sources, '--out', out, '--scrub', scrub, '--only', 'x-demo')

    assert.equal(result.status, 1)
    assert.match(result.stderr, /^ {2}[0-9a-f]{7} photo\.png \(binary\) alice$/m)
    assert.equal(fs.existsSync(path.join(out, 'x-demo')), false)

    // Two names become one after the scrub.
    const second = tempFolder()
    const other = makeSource(second).repo
    commit(other, 9, 'twins', { 'alice-a.txt': 'a\n', 'you-a.txt': 'b\n' })
    const clash = run('--history', '--src', second, '--out', path.join(tempFolder(), 'h'), '--scrub', scrub, '--only', 'x-demo')
    assert.equal(clash.status, 1)
    assert.match(clash.stderr, /you-a\.txt and another file get the same name you-a\.txt after the scrub/)
  })

  it('reports secret-like text with its kind, place and length, and never the value', () => {
    const sources = tempFolder()
    const { repo } = makeSource(sources)
    // The kit holds no key, so the test builds the fake values.
    const secret = `GOCSPX-${'a1'.repeat(14)}`
    commit(repo, 9, 'test key', { 'tests/key.test.ts': `const key = "${secret}"\nconst other = "AKIA${'B'.repeat(16)}"\n` })
    const out = path.join(tempFolder(), 'hist')

    const result = run('--history', '--src', sources, '--out', out, '--scrub', writeScrub(), '--only', 'x-demo')

    assert.equal(result.status, 0, result.stderr)
    assert.match(result.stdout, /secret-like findings 2/)
    // The id is the source commit that holds the file.
    const id = git(repo, env, 'rev-parse', '--short=7', 'HEAD')
    assert.match(result.stdout, new RegExp(`^ {2}secret-like: google client secret in source commit ${id} tests/key\\.test\\.ts:1, length ${secret.length}$`, 'm'))
    assert.match(result.stdout, new RegExp(`^ {2}secret-like: aws access key in source commit ${id} tests/key\\.test\\.ts:2, length 20$`, 'm'))
    assert.equal(result.stdout.includes(secret), false)
    assert.equal(result.stderr.includes(secret), false)
  })

  it('copies an empty file and an empty commit message', () => {
    const sources = tempFolder()
    const { repo } = makeSource(sources)
    commit(repo, 9, 'empty file', { 'src/empty.ts': '' })
    put(repo, { 'src/n.ts': 'export const N = 1\n' })
    git(repo, env, 'add', '-A', '-f')
    git(repo, env, 'commit', '-q', '--allow-empty-message', '-m', '')
    const out = path.join(tempFolder(), 'hist')

    const result = run('--history', '--src', sources, '--out', out, '--scrub', writeScrub(), '--only', 'x-demo')

    assert.equal(result.status, 0, `${result.stderr} (signal ${result.signal})`)
    const copy = path.join(out, 'x-demo')
    assert.equal(git(copy, env, 'show', 'HEAD:src/empty.ts'), '')
    assert.equal(git(copy, env, 'log', '-1', '--format=%B'), '')
    assert.equal(git(copy, env, 'rev-list', '--count', 'HEAD'), '8')
  })

  it('stops on a wrong call with exit code 1', () => {
    const sources = tempFolder()
    const { repo } = makeSource(sources)
    const scrub = writeScrub()
    for (const [args, message] of [
      [['--history', '--src', sources, '--out', tempFolder(), '--scrub', scrub, '--only', 'x-none'], /is no git repo with a commit/],
      [['--history', '--src', sources, '--out', tempFolder(), '--scrub', scrub, '--only', 'Bad Name'], /is no app name/],
      [['--history', '--src', sources, '--out', path.join(repo, 'pub'), '--scrub', scrub, '--only', 'x-demo'], /must be two folders that do not hold each other/],
    ]) {
      const result = run(...args)
      assert.equal(result.status, 1, args.join(' '))
      assert.match(result.stderr, message)
    }
    assert.equal(fs.existsSync(path.join(repo, 'pub')), false)
  })
})
