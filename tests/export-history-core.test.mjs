// The pure rules of "pnpm export:public --history". The words here are fake: alice, her paths, her host and a documentation address.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { parseScrub } from '../scripts/lib/export-core.mjs'
import { blobId, diffTrees, dropReasons, fastForwardLine, findSecrets, historySummaryLine, makePlanner, parseCommit, parseLsTree, treeKey } from '../scripts/lib/export-history-core.mjs'
import { scanHistory } from '../scripts/lib/export-history-run.mjs'

const OWNER = { login: 'alice-gh', email: '1+alice-gh@users.noreply.example.org' }
const rules = parseScrub({
  owner: OWNER,
  replace: { '/Users/alice': '/Users/you', 'alice@example.org': 'you@example.com', '10.9.8.7': '192.0.2.7', alice: 'you', 'alice-pc': 'my-pc' },
  scan: ['10.9.'],
  keep: ['https://github.com/alice-gh/'],
})

const ID = {
  readme: 'a'.repeat(40),
  code: 'b'.repeat(40),
  logoOld: 'c'.repeat(40),
  logoNew: 'd'.repeat(40),
  gone: 'e'.repeat(40),
  text: 'f'.repeat(40),
}
// The planner gets the id of a file from idOf. Here it is "<kind>:<old id>".
const idOf = (kind, oid) => `${kind}:${oid}`
const planner = (extra = {}) => makePlanner({
  rules,
  binary: new Set([ID.logoOld, ID.logoNew, ID.gone]),
  head: new Map([['logo.png', ID.logoNew], ['notes.txt', ID.text]]),
  idOf,
  ...extra,
})
const entry = (path, oid, mode = '100644', type = 'blob') => ({ mode, type, oid, path })

describe('git text formats', () => {
  it('gives the same blob id as git', () => {
    // The id of the text "hello\n" in git.
    assert.equal(blobId(Buffer.from('hello\n')), 'ce013625030ba8dba906f756967f9e9ca394464a')
    assert.equal(blobId(Buffer.alloc(0)), 'e69de29bb2d1d6434b8b29ae775ad8c2e48c5391')
  })

  it('reads "git ls-tree -r -z" with spaces and non-ASCII letters in a name', () => {
    const buffer = Buffer.from(`100644 blob ${ID.code}\tsrc/my file.ts\x00160000 commit ${ID.text}\tlib/sub\x00100644 blob ${ID.readme}\tdocs/é.md\x00`)
    assert.deepEqual(parseLsTree(buffer), [
      { mode: '100644', type: 'blob', oid: ID.code, path: 'src/my file.ts' },
      { mode: '160000', type: 'commit', oid: ID.text, path: 'lib/sub' },
      { mode: '100644', type: 'blob', oid: ID.readme, path: 'docs/é.md' },
    ])
    assert.deepEqual(parseLsTree(Buffer.alloc(0)), [])
  })

  it('stops on a file name that is not UTF-8 text', () => {
    assert.throws(() => parseLsTree(Buffer.concat([Buffer.from(`100644 blob ${ID.code}\t`), Buffer.from([0xff, 0xfe]), Buffer.from('\0')])), /not UTF-8/)
  })

  it('reads a raw commit with two parents, a signature and a message', () => {
    const raw = [
      `tree ${'1'.repeat(40)}`,
      `parent ${'2'.repeat(40)}`,
      `parent ${'3'.repeat(40)}`,
      'author Alice A <alice@example.org> 1700000000 +0700',
      'committer Bob B <bob@example.org> 1700000100 -0500',
      'gpgsig -----BEGIN PGP SIGNATURE-----',
      ' ',
      ' abc',
      ' -----END PGP SIGNATURE-----',
      '',
      'feat: first line',
      '',
      'body of alice',
      '',
    ].join('\n')
    const commit = parseCommit(Buffer.from(raw))
    assert.equal(commit.tree, '1'.repeat(40))
    assert.deepEqual(commit.parents, ['2'.repeat(40), '3'.repeat(40)])
    assert.deepEqual(commit.author, { name: 'Alice A', email: 'alice@example.org', date: '1700000000 +0700' })
    assert.deepEqual(commit.committer, { name: 'Bob B', email: 'bob@example.org', date: '1700000100 -0500' })
    assert.equal(commit.message, 'feat: first line\n\nbody of alice\n')
  })

  it('stops on an unknown encoding, a binary message and a commit without a person', () => {
    const head = `tree ${'1'.repeat(40)}\nauthor A <a@example.org> 1 +0000\ncommitter A <a@example.org> 1 +0000\n`
    assert.throws(() => parseCommit(Buffer.from(`${head}encoding ISO-8859-1\n\nx\n`)), /encoding ISO-8859-1/)
    assert.doesNotThrow(() => parseCommit(Buffer.from(`${head}encoding UTF-8\n\nx\n`)))
    assert.throws(() => parseCommit(Buffer.concat([Buffer.from(`${head}\n`), Buffer.from([0x61, 0x00, 0x62])])), /not UTF-8/)
    assert.throws(() => parseCommit(Buffer.from(`tree ${'1'.repeat(40)}\n\nx\n`)), /no tree, author or committer/)
  })
})

describe('the plan of one commit', () => {
  it('keeps text, scrubs the file name and adds the LICENSE', () => {
    const { files, dropped } = planner()([entry('src/alice-pc.ts', ID.code), entry('README.md', ID.readme), entry('notes.txt', ID.text)])
    assert.deepEqual([...files.keys()].sort(), ['LICENSE', 'README.md', 'notes.txt', 'src/my-pc.ts'])
    assert.deepEqual(files.get('src/my-pc.ts'), { mode: '100644', kind: 'text', oid: ID.code, id: `text:${ID.code}` })
    assert.equal(files.get('README.md')?.kind, 'readme')
    assert.equal(files.get('LICENSE')?.kind, 'license')
    assert.deepEqual(dropped, [])
  })

  it('drops the private folders and keeps a reason for each', () => {
    const { files, dropped } = planner()([entry('.opencode/a.yaml', ID.code), entry('check-logs/x.log', ID.code), entry('src/a.ts', ID.code), entry('.env', ID.code)])
    assert.deepEqual([...files.keys()].sort(), ['LICENSE', 'src/a.ts'])
    assert.deepEqual(dropped.map((one) => one.path), ['.opencode/a.yaml', 'check-logs/x.log', '.env'])
    assert.ok(dropped.every((one) => one.reason !== ''))
  })

  it('swaps an old binary file for its newest version', () => {
    const { files, binaryReplaced, binaryDropped } = planner()([entry('logo.png', ID.logoOld)])
    assert.deepEqual(files.get('logo.png'), { mode: '100644', kind: 'binary', oid: ID.logoNew, id: `binary:${ID.logoNew}` })
    assert.deepEqual(binaryReplaced, ['logo.png'])
    assert.deepEqual(binaryDropped, [])
  })

  it('keeps the newest binary file as it is and does not list it as replaced', () => {
    const { files, binaryReplaced } = planner()([entry('logo.png', ID.logoNew)])
    assert.equal(files.get('logo.png')?.oid, ID.logoNew)
    assert.deepEqual(binaryReplaced, [])
  })

  it('drops a binary file that is gone at HEAD or that is text at HEAD', () => {
    const { files, binaryDropped } = planner()([entry('old.bin', ID.gone), entry('notes.txt', ID.logoOld)])
    assert.deepEqual([...files.keys()], ['LICENSE'])
    assert.deepEqual(binaryDropped, ['old.bin', 'notes.txt'])
  })

  it('lists a submodule and drops it, and keeps a link as text', () => {
    const { files, submodules } = planner()([entry('lib/sub', ID.text, '160000', 'commit'), entry('current', ID.code, '120000')])
    assert.deepEqual(submodules, ['lib/sub'])
    assert.deepEqual(files.get('current'), { mode: '120000', kind: 'symlink', oid: ID.code, id: `symlink:${ID.code}` })
    assert.equal(files.has('lib/sub'), false)
  })

  it('replaces an old LICENSE with the new one', () => {
    const { files } = planner()([entry('LICENSE', ID.code), entry('a.ts', ID.code)])
    assert.equal(files.get('LICENSE')?.kind, 'license')
  })

  it('stops when two names become one or a file becomes a folder', () => {
    assert.throws(() => planner()([entry('alice-a.txt', ID.code), entry('you-a.txt', ID.text)]), /get the same name you-a\.txt/)
    assert.throws(() => planner()([entry('you', ID.code), entry('alice/x.ts', ID.text)]), /you is a file and a folder/)
  })
})

describe('trees', () => {
  const a = new Map([['x.ts', { mode: '100644', id: '1' }], ['y.ts', { mode: '100644', id: '2' }]])

  it('gives the same key for the same files in any order', () => {
    const b = new Map([['y.ts', { mode: '100644', id: '2' }], ['x.ts', { mode: '100644', id: '1' }]])
    assert.equal(treeKey(a), treeKey(b))
  })

  it('gives another key when a path, a mode or an id changes', () => {
    const keys = new Set([
      treeKey(a),
      treeKey(new Map([['x.ts', { mode: '100755', id: '1' }], ['y.ts', { mode: '100644', id: '2' }]])),
      treeKey(new Map([['x.ts', { mode: '100644', id: '9' }], ['y.ts', { mode: '100644', id: '2' }]])),
      treeKey(new Map([['z.ts', { mode: '100644', id: '1' }], ['y.ts', { mode: '100644', id: '2' }]])),
    ])
    assert.equal(keys.size, 4)
  })

  it('lists the paths where two trees differ', () => {
    const left = new Map([['a', '100644 1'], ['b', '100644 2'], ['c', '100644 3']])
    const right = new Map([['a', '100644 1'], ['b', '100644 9'], ['d', '100644 4']])
    assert.deepEqual(diffTrees(left, right), ['b', 'c', 'd'])
    assert.deepEqual(diffTrees(left, left), [])
  })
})

describe('secret-like text', () => {
  // The kit holds no key. The test builds each fake value from parts.
  const fake = {
    'google client secret': `GOCSPX-${'a1'.repeat(14)}`,
    'google api key': `AIza${'B'.repeat(35)}`,
    'anthropic key': `sk-ant-${'c'.repeat(30)}`,
    'github token': `ghp_${'D'.repeat(36)}`,
    'slack token': `xoxb-${'1234567890-'.repeat(2)}abc`,
    // The match ends at the words PRIVATE KEY.
    'private key': `${'-'.repeat(5)}BEGIN RSA PRIVATE KEY`,
    'google client id': `${'1'.repeat(12)}-${'abcdef'.repeat(5)}.apps.googleusercontent.com`,
    'aws access key': `AKIA${'Z'.repeat(16)}`,
  }

  it('finds each kind with its line and length', () => {
    for (const [kind, value] of Object.entries(fake)) {
      assert.deepEqual(findSecrets(`first line\nconst k = "${value}"\n`), [{ kind, line: 2, length: value.length }], kind)
    }
  })

  it('finds nothing in plain text and keeps no value in the answer', () => {
    assert.deepEqual(findSecrets('const key = "not a key"\nAKIA-short\nAIza123'), [])
    assert.equal(JSON.stringify(findSecrets(`x ${fake['aws access key']}`)).includes('AKIA'), false)
  })
})

describe('the report', () => {
  it('counts the drop reasons, the biggest first', () => {
    const dropped = new Map([['a', 'r2'], ['b', 'r1'], ['c', 'r1'], ['d', 'r3']])
    assert.deepEqual(dropReasons(dropped), [['r1', 2], ['r2', 1], ['r3', 1]])
    assert.deepEqual(dropReasons(new Map()), [])
  })

  it('says if a plain push works', () => {
    const tip = '0123456789abcdef'
    assert.equal(fastForwardLine({ oldTip: null, inNew: false, isAncestor: false }), 'no old copy')
    assert.equal(fastForwardLine({ oldTip: tip, inNew: true, isAncestor: true }), 'old tip 0123456 is in the new history: yes, a plain push works')
    assert.equal(fastForwardLine({ oldTip: tip, inNew: false, isAncestor: false }), 'old tip 0123456 is in the new history: no, a force push is needed')
    assert.equal(fastForwardLine({ oldTip: tip, inNew: true, isAncestor: false }), 'old tip 0123456 is in the new history: no, a force push is needed')
  })

  it('writes one summary line for each app', () => {
    const line = historySummaryLine({ name: 'x-demo', sha: '0123456789', sourceCommits: 8, newCommits: 6, pruned: 2, dropped: 3, binaryReplaced: 1, binaryDropped: 1, blobsScanned: 20, hits: 0, secrets: 2, seconds: 1.26 })
    assert.equal(line, 'x-demo (0123456): source commits 8, new commits 6, pruned 2, files dropped 3, binary paths replaced 1, binary paths dropped 1, blobs scanned 20, hits left 0, secret-like findings 2, time 1.3 s')
  })
})

describe('the scan of a whole history', () => {
  // Two parts, so that the scan of the kit itself finds no key in this file.
  const FAKE_KEY = `${'GOCSPX'}-abc123`
  const blobs = new Map([
    ['t1', Buffer.from('plain text\n')],
    ['t2', Buffer.from('a line\nthe host is alice-pc\n')],
    ['b1', Buffer.concat([Buffer.from([0, 1, 2]), Buffer.from('at 10.9.8.7 here')])],
    ['b2', Buffer.from([0, 9, 9])],
    ['t3', Buffer.from(`key ${FAKE_KEY}\n`)],
  ])
  const readBlobs = (ids, each) => ids.forEach((id) => each(id, blobs.get(id)))

  it('lists a hit in a message, a name, a text blob and a binary blob, and reads each blob once', () => {
    const seen = []
    const scan = scanHistory({
      rules,
      readBlobs: (ids, each) => { seen.push(...ids); readBlobs(ids, each) },
      commits: [
        { short: 'aaaaaaa', message: 'work of alice\n', files: new Map([['src/a.ts', 't1'], ['docs/alice.md', 't2'], ['img/p.png', 'b1']]) },
        { short: 'bbbbbbb', message: 'clean\n', files: new Map([['src/a.ts', 't1'], ['docs/alice.md', 't2'], ['img/p.png', 'b1']]) },
      ],
    })
    assert.deepEqual(scan.leftovers.sort(), [
      'aaaaaaa (message):1 alice',
      'aaaaaaa docs/alice.md (file name) alice',
      'aaaaaaa docs/alice.md:2 alice',
      'aaaaaaa docs/alice.md:2 alice-pc',
      'aaaaaaa img/p.png (binary) 10.9.',
      'aaaaaaa img/p.png (binary) 10.9.8.7',
    ].sort())
    assert.deepEqual(seen.sort(), ['b1', 't1', 't2'])
    assert.equal(scan.blobsScanned, 3)
    assert.equal(scan.binaryPaths, 1)
    assert.deepEqual(scan.problems, [])
  })

  it('reports a secret-like text with kind, place and length but not the value', () => {
    const scan = scanHistory({ rules, readBlobs, commits: [{ short: 'ccccccc', message: 'ok\n', files: new Map([['tests/k.ts', 't3']]) }] })
    assert.deepEqual(scan.secrets, [{ kind: 'google client secret', short: 'ccccccc', path: 'tests/k.ts', line: 1, length: FAKE_KEY.length }])
    assert.deepEqual(scan.leftovers, [])
  })

  it('makes a problem when a binary path has two versions', () => {
    const scan = scanHistory({
      rules,
      readBlobs,
      commits: [
        { short: 'aaaaaaa', message: 'one\n', files: new Map([['img/p.png', 'b1']]) },
        { short: 'bbbbbbb', message: 'two\n', files: new Map([['img/p.png', 'b2']]) },
      ],
    })
    assert.deepEqual(scan.problems, ['img/p.png has 2 versions and more than one is binary'])
  })
})
