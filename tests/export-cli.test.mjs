// The command line of "pnpm export:public". It runs the real script on a temp git repo that holds fake personal words.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { describe, it } from 'node:test'
import { findHits, parseScrub } from '../scripts/lib/export-core.mjs'
import { KIT_ROOT } from '../scripts/lib/export-run.mjs'
import { filesOf, git, gitEnv, tempFolder } from './helpers.mjs'

const OWNER = { login: 'alice-gh', email: '1+alice-gh@users.noreply.example.org' }
const SCRUB = {
  owner: OWNER,
  replace: { '/Users/alice': '/Users/you', 'alice@example.org': 'you@example.com', 'Alice-Mac': 'my-mac', '10.9.8.7': '192.0.2.7', alice: 'you', 'alice-pc': 'my-pc' },
  scan: ['10.9.'],
  keep: ['https://github.com/alice-gh/', 'Copyright (c) 2026 alice-gh'],
}
// A picture holds bytes that a text rewrite would damage. It holds no scrub word.
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0xff, 0xfe])
const FILES = {
  'README.md': '# x-demo\n\nPath /Users/alice/git_repo/x-demo, mail alice@example.org, host Alice-Mac.local, address 10.9.8.7.\n\n## License\n\nThis repository does not include a license file.\n',
  'AGENTS.md': 'Family: https://github.com/alice-gh/x-app and alice\n',
  'src/main.ts': 'export const HOST = "alice-pc"\n',
  'src/tokens.ts': 'export const GAP = 4\n',
  'token.json': '{"value":"not a real token"}\n',
  '.env.example': 'KEY=\n',
  '.env': 'SECRET=not-real\n',
  '.opencode/session.yaml': 'owner: alice\n',
  'check-logs/a.log': 'alice\n',
  'release/app.zip': 'alice\n',
  'node_modules/dep/index.js': 'alice\n',
  'docs/pplx-research-reports/r.md': 'alice\n',
  'docs/alice-notes.md': 'Notes by alice\n',
  'scripts/run.sh': '#!/bin/sh\necho alice\n',
}

const env = gitEnv({ name: 'Source Author', email: 'source@example.org' })
const run = (...args) => spawnSync(process.execPath, [path.join(KIT_ROOT, 'scripts', 'export-public.mjs'), ...args], { env, encoding: 'utf8' })

/** A source repo with one commit. The sources folder holds one folder for each app, as the real layout does. */
function makeSource(sources, name, files = FILES) {
  const repo = path.join(sources, name)
  for (const [file, content] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(repo, file)), { recursive: true })
    fs.writeFileSync(path.join(repo, file), content)
  }
  fs.writeFileSync(path.join(repo, 'img.png'), PNG)
  fs.chmodSync(path.join(repo, 'scripts/run.sh'), 0o755)
  git(repo, env, 'init', '-q', '-b', 'main')
  git(repo, env, 'add', '-A', '-f')
  git(repo, env, 'commit', '-q', '-m', 'first')
  return repo
}

const writeScrub = (extra = {}) => {
  const file = path.join(tempFolder(), 'scrub.json')
  fs.writeFileSync(file, JSON.stringify({ ...SCRUB, ...extra }))
  return file
}

describe('the export-public command', () => {
  it('makes a clean copy with one commit, and leaves the source as it was', () => {
    const sources = tempFolder()
    const repo = makeSource(sources, 'x-demo')
    // Work that is not committed. It must stay out of the copy.
    fs.writeFileSync(path.join(repo, 'later.txt'), 'later alice\n')
    fs.appendFileSync(path.join(repo, 'src/main.ts'), '// not committed\n')
    const before = { head: git(repo, env, 'rev-parse', 'HEAD'), status: git(repo, env, 'status', '--porcelain'), main: fs.readFileSync(path.join(repo, 'src/main.ts'), 'utf8') }
    const out = path.join(tempFolder(), 'pub')

    const result = run('--src', sources, '--out', out, '--scrub', writeScrub(), '--only', 'x-demo')

    assert.equal(result.status, 0, result.stderr)
    assert.match(result.stdout, /^x-demo \([0-9a-f]{7}\): copied 8, dropped 7, scrubbed \d+ files with \d+ replacements, hits left 0, images 1$/m)
    assert.match(result.stdout, /^ {2}image: img\.png$/m)
    const copy = path.join(out, 'x-demo')
    // One commit, the owner as author and committer, branch main, no remote.
    assert.equal(git(copy, env, 'rev-list', '--count', 'HEAD'), '1')
    assert.equal(git(copy, env, 'log', '-1', '--format=%an|%ae|%cn|%ce|%s'), `${OWNER.login}|${OWNER.email}|${OWNER.login}|${OWNER.email}|chore: first public snapshot`)
    assert.equal(git(copy, env, 'rev-parse', '--abbrev-ref', 'HEAD'), 'main')
    assert.equal(git(copy, env, 'remote'), '')
    assert.equal(git(copy, env, 'status', '--porcelain'), '')
    // The files: dropped ones are absent, kept ones are present, names and texts are scrubbed.
    const files = filesOf(copy).sort()
    assert.deepEqual(files, ['.env.example', 'AGENTS.md', 'LICENSE', 'README.md', 'docs/you-notes.md', 'img.png', 'scripts/run.sh', 'src/main.ts', 'src/tokens.ts'])
    assert.equal(git(copy, env, 'ls-files').split('\n').length, files.length)
    assert.equal(fs.readFileSync(path.join(copy, 'src/main.ts'), 'utf8'), 'export const HOST = "my-pc"\n')
    assert.equal(fs.readFileSync(path.join(copy, 'docs/you-notes.md'), 'utf8'), 'Notes by you\n')
    assert.equal(fs.readFileSync(path.join(copy, 'AGENTS.md'), 'utf8'), 'Family: https://github.com/alice-gh/x-app and you\n')
    assert.deepEqual(fs.readFileSync(path.join(copy, 'img.png')), PNG)
    assert.notEqual(fs.statSync(path.join(copy, 'scripts/run.sh')).mode & 0o111, 0)
    // LICENSE and README.
    assert.ok(fs.readFileSync(path.join(copy, 'LICENSE'), 'utf8').startsWith('MIT License\n\nCopyright (c) 2026 alice-gh\n'))
    const readme = fs.readFileSync(path.join(copy, 'README.md'), 'utf8')
    assert.ok(readme.includes('/Users/you/git_repo/x-demo, mail you@example.com, host my-mac.local, address 192.0.2.7.'))
    assert.equal(readme.split('## License').length, 2)
    assert.ok(readme.endsWith('## License\n\nMIT. See LICENSE.\n\nPart of the x-app family: https://github.com/alice-gh/x-app\n'))
    // Zero hits in every file.
    const rules = parseScrub(SCRUB)
    for (const file of files.filter((name) => name !== 'img.png')) assert.deepEqual(findHits(fs.readFileSync(path.join(copy, file), 'utf8'), rules), [], file)
    // The source: the same commit, the same status, the same files.
    assert.equal(git(repo, env, 'rev-parse', 'HEAD'), before.head)
    assert.equal(git(repo, env, 'status', '--porcelain'), before.status)
    assert.equal(fs.readFileSync(path.join(repo, 'src/main.ts'), 'utf8'), before.main)
    assert.equal(fs.existsSync(path.join(repo, 'later.txt')), true)
    // No work folder is left in the output.
    assert.deepEqual(fs.readdirSync(out), ['x-demo'])
  })

  it('gives the same tree when it runs again, and still one commit', () => {
    const sources = tempFolder()
    makeSource(sources, 'x-demo')
    const out = path.join(tempFolder(), 'pub')
    const args = ['--src', sources, '--out', out, '--scrub', writeScrub(), '--only', 'x-demo']

    assert.equal(run(...args).status, 0)
    const copy = path.join(out, 'x-demo')
    const tree = git(copy, env, 'rev-parse', 'HEAD^{tree}')
    assert.equal(run(...args).status, 0)

    assert.equal(git(copy, env, 'rev-parse', 'HEAD^{tree}'), tree)
    assert.equal(git(copy, env, 'rev-list', '--count', 'HEAD'), '1')
  })

  it('writes nothing in a dry run, and prints the count of each word', () => {
    const sources = tempFolder()
    makeSource(sources, 'x-demo')
    const out = path.join(tempFolder(), 'pub')

    const result = run('--src', sources, '--out', out, '--scrub', writeScrub(), '--only', 'x-demo', '--dry-run')

    assert.equal(result.status, 0, result.stderr)
    assert.equal(fs.existsSync(out), false)
    assert.match(result.stdout, /^ {2}\d+ x alice$/m)
    assert.match(result.stdout, /^Dry run: nothing was written\.$/m)
  })

  it('stops on a word that is left, lists file and line, and keeps the old copy', () => {
    const sources = tempFolder()
    const repo = makeSource(sources, 'x-demo')
    const out = path.join(tempFolder(), 'pub')
    assert.equal(run('--src', sources, '--out', out, '--scrub', writeScrub(), '--only', 'x-demo').status, 0)
    const copy = path.join(out, 'x-demo')
    const head = git(copy, env, 'rev-parse', 'HEAD')
    fs.writeFileSync(path.join(repo, 'docs/more.md'), 'line one\nthe word carol is here\n')
    git(repo, env, 'add', '-A')
    git(repo, env, 'commit', '-q', '-m', 'more')

    const result = run('--src', sources, '--out', out, '--scrub', writeScrub({ scan: ['carol'] }), '--only', 'x-demo')

    assert.equal(result.status, 1)
    assert.match(result.stderr, /x-demo: 1 scrub word\(s\) are left\. The old copy stays as it was\./)
    assert.match(result.stderr, /^ {2}docs\/more\.md:2 carol$/m)
    assert.equal(git(copy, env, 'rev-parse', 'HEAD'), head)
    assert.deepEqual(fs.readdirSync(out), ['x-demo'])
  })

  it('stops on a scrub word inside a binary file, because it cannot rewrite the file', () => {
    const sources = tempFolder()
    const repo = makeSource(sources, 'x-demo')
    fs.writeFileSync(path.join(repo, 'photo.png'), Buffer.concat([PNG, Buffer.from('alice')]))
    git(repo, env, 'add', '-A')
    git(repo, env, 'commit', '-q', '-m', 'photo')
    const out = path.join(tempFolder(), 'pub')

    const result = run('--src', sources, '--out', out, '--scrub', writeScrub(), '--only', 'x-demo')

    assert.equal(result.status, 1)
    assert.match(result.stderr, /^ {2}photo\.png \(binary\) alice$/m)
    assert.equal(fs.existsSync(path.join(out, 'x-demo')), false)
  })

  it('stops on a wrong call with exit code 1', () => {
    const sources = tempFolder()
    const repo = makeSource(sources, 'x-demo')
    const scrub = writeScrub()
    for (const [args, message] of [
      [['extra'], /no argument without a flag\.\nUsage: pnpm export:public/],
      [['--bogus'], /Unknown option '--bogus'/],
      [['--src', sources, '--out', tempFolder(), '--scrub', path.join(tempFolder(), 'none.json')], /cannot read the scrub file/],
      [['--src', sources, '--out', tempFolder(), '--scrub', scrub, '--only', 'x-none'], /is no git repo with a commit/],
      [['--src', sources, '--out', tempFolder(), '--scrub', scrub, '--only', 'Bad Name'], /is no app name/],
      [['--src', sources, '--out', path.join(repo, 'pub'), '--scrub', scrub, '--only', 'x-demo'], /must be two folders that do not hold each other/],
      [['--src', sources, '--out', sources, '--scrub', scrub, '--only', 'x-demo'], /must be two folders that do not hold each other/],
    ]) {
      const result = run(...args)
      assert.equal(result.status, 1, args.join(' '))
      assert.match(result.stderr, message)
    }
    assert.equal(fs.existsSync(path.join(repo, 'pub')), false)
    assert.equal(git(repo, env, 'status', '--porcelain'), '')
  })
})
