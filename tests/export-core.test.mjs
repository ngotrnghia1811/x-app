// The pure rules of "pnpm export:public". The words here are fake: alice, her paths, her host and a documentation address.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { dropReason, findHits, isBinary, isImage, licenseText, parseScrub, patchReadme, scrubName, scrubText, summaryLine } from '../scripts/lib/export-core.mjs'

const OWNER = { login: 'alice-gh', email: '1+alice-gh@users.noreply.example.org' }
const rules = (extra = {}) => parseScrub({
  owner: OWNER,
  replace: {
    '/Users/alice': '/Users/you',
    'alice@example.org': 'you@example.com',
    'Alice-Mac': 'my-mac',
    '10.9.8.7': '192.0.2.7',
    '10.9.8.70': '192.0.2.70',
    alice: 'you',
    'alice-pc': 'my-pc',
  },
  scan: ['10.9.'],
  keep: ['https://github.com/alice-gh/', 'Copyright (c) 2026 alice-gh'],
  ...extra,
})

describe('the scrub file', () => {
  it('turns the file into rules and lists the scan words in lower case', () => {
    const { words } = rules()
    for (const word of ['/users/alice', 'alice@example.org', 'alice-mac', 'alice', '10.9.']) assert.ok(words.includes(word), word)
    assert.equal(words.length, 8)
  })

  it('stops on a wrong file', () => {
    for (const [json, message] of [
      [[], /one JSON object/],
      [{ owner: OWNER, replace: [] }, /"replace" must be an object/],
      [{ owner: OWNER, scan: 'x' }, /lists of text/],
      [{ owner: OWNER, replace: { a: 1 } }, /text only/],
      [{ replace: {} }, /"owner"/],
      [{ owner: { login: 'a' }, replace: {} }, /"owner"/],
      [{ owner: OWNER, replace: { '': 'x' } }, /empty word/],
      [{ owner: OWNER, replace: { Alice: 'a', alice: 'b' } }, /twice/],
    ]) assert.throws(() => parseScrub(json), message)
  })
})

describe('scrubText', () => {
  it('replaces the longest word first, so a path wins over the name in it', () => {
    const { text } = scrubText('see /Users/alice/code and alice@example.org, then alice-pc', rules())
    assert.equal(text, 'see /Users/you/code and you@example.com, then my-pc')
  })

  it('keeps a number that is the start of a longer number whole', () => {
    assert.equal(scrubText('10.9.8.7 and 10.9.8.70', rules()).text, '192.0.2.7 and 192.0.2.70')
  })

  it('ignores the case of a word and writes the placeholder as given', () => {
    assert.equal(scrubText('ALICE-MAC.local, Alice-Mac, alice-mac', rules()).text, 'my-mac.local, my-mac, my-mac')
  })

  it('replaces in one pass, so a placeholder is never replaced again', () => {
    const loop = parseScrub({ owner: OWNER, replace: { a: 'b', b: 'c' } })
    assert.equal(scrubText('ab', loop).text, 'bc')
  })

  it('leaves the text of the keep list as it is, also inside a longer line', () => {
    const line = 'Copyright (c) 2026 alice-gh and https://github.com/alice-gh/x-app by alice'
    assert.equal(scrubText(line, rules()).text, 'Copyright (c) 2026 alice-gh and https://github.com/alice-gh/x-app by you')
  })

  it('counts each replacement by word', () => {
    const { counts } = scrubText('alice alice /Users/alice', rules())
    assert.deepEqual([...counts], [['alice', 2], ['/users/alice', 1]])
  })

  it('changes nothing when the file has no replace word', () => {
    const none = parseScrub({ owner: OWNER })
    assert.equal(scrubText('alice', none).text, 'alice')
  })

  it('scrubs a file name and a folder name', () => {
    assert.equal(scrubName('docs/alice-notes/alice.md', rules()), 'docs/you-notes/you.md')
    assert.equal(scrubName('docs/plain.md', rules()), 'docs/plain.md')
  })
})

describe('findHits', () => {
  it('finds a word with any case and gives the line', () => {
    assert.deepEqual(findHits('fine\nthe ALICE line\nfine', rules()), [{ line: 2, word: 'alice' }])
  })

  it('finds a word from the scan list that has no placeholder', () => {
    assert.deepEqual(findHits('host 10.9.1.1', rules()), [{ line: 1, word: '10.9.' }])
  })

  it('does not count the text of the keep list', () => {
    assert.deepEqual(findHits('Copyright (c) 2026 alice-gh\nhttps://github.com/alice-gh/x-app', rules()), [])
    assert.equal(findHits('https://github.com/alice-gh/x-app and alice', rules()).length, 1)
  })

  it('finds nothing in a clean text', () => {
    assert.deepEqual(findHits('nothing\nto see', rules()), [])
  })
})

describe('isBinary and isImage', () => {
  it('treats a file with a zero byte as binary', () => {
    assert.equal(isBinary(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00])), true)
  })

  it('treats a byte that UTF-8 does not allow as binary, so a rewrite cannot break the file', () => {
    assert.equal(isBinary(Buffer.from([0x61, 0xff, 0x62])), true)
  })

  it('treats UTF-8 text as text', () => {
    assert.equal(isBinary(Buffer.from('plain text, 日本語 and é')), false)
  })

  it('names the image files for the report', () => {
    for (const file of ['a.png', 'b/c.JPG', 'd.jpeg', 'e.gif', 'f.webp', 'g.pdf']) assert.equal(isImage(file), true, file)
    for (const file of ['a.svg', 'b.ts', 'png']) assert.equal(isImage(file), false, file)
  })
})

describe('dropReason', () => {
  it('drops the agent and run folders at the root', () => {
    for (const file of ['.opencode/a.yaml', '.opencode-v2/x', 'check-logs/last-run/a.log', 'issues/1.json', 'release/app.zip', '.tls/cert.pem']) {
      assert.notEqual(dropReason(file), null, file)
    }
  })

  it('keeps a source folder that has the same name below the root', () => {
    for (const file of ['packages/editor/src/issues/list.ts', 'packages/hub/release/notes.ts', 'docs/check-logs.md']) assert.equal(dropReason(file), null, file)
  })

  it('drops dependency and research folders at any depth', () => {
    for (const file of ['node_modules/a/b.js', 'packages/app/node_modules/a.js', 'docs/pplx-research-reports/r.md', 'x/.opencode/pplx-research-reports/r.md']) {
      assert.notEqual(dropReason(file), null, file)
    }
  })

  it('drops env files but keeps .env.example', () => {
    for (const file of ['.env', 'packages/hub/.env', '.env.local', '.env.production']) assert.notEqual(dropReason(file), null, file)
    assert.equal(dropReason('.env.example'), null)
  })

  it('drops key files', () => {
    for (const file of ['a.pem', 'certs/b.KEY', 'c.p12', 'd.pfx']) assert.notEqual(dropReason(file), null, file)
  })

  it('drops a token file but keeps source code that has "token" in its name', () => {
    for (const file of ['token.json', 'secrets/github-token', 'auth.token', 'tokens.txt', 'notes/token-efficiency.md']) assert.notEqual(dropReason(file), null, file)
    for (const file of ['src/ui/tokens.ts', 'src/ui/tokens.test.ts', 'ui/tokens.css', 'drive/token-store.ts', 'a/Token.tsx', 'b/token.mjs']) assert.equal(dropReason(file), null, file)
  })

  it('keeps ordinary files', () => {
    for (const file of ['README.md', 'package.json', 'packages/app/src/main.ts', 'AGENTS.md', 'CHANGES.md', 'docs/adr/0001.md']) assert.equal(dropReason(file), null, file)
  })
})

describe('patchReadme', () => {
  it('adds the License section and the family line at the end', () => {
    const out = patchReadme('# x-demo\n\nText.\n', 'x-demo', 'alice-gh')
    assert.equal(out, '# x-demo\n\nText.\n\n## License\n\nMIT. See LICENSE.\n\nPart of the x-app family: https://github.com/alice-gh/x-app\n')
  })

  it('gives the same text when it runs again', () => {
    const once = patchReadme('# x-demo\n\nText.\n\n\n', 'x-demo', 'alice-gh')
    assert.equal(patchReadme(once, 'x-demo', 'alice-gh'), once)
    assert.equal(once.split('## License').length, 2)
  })

  it('replaces an old License section where it stands and keeps the sections after it', () => {
    const old = '# x\n\n## License\n\nThis repository does not include a license file.\n\n## More\n\nMore text.\n'
    const out = patchReadme(old, 'x-demo', 'alice-gh')
    assert.equal(out, '# x\n\n## License\n\nMIT. See LICENSE.\n\nPart of the x-app family: https://github.com/alice-gh/x-app\n\n## More\n\nMore text.\n')
    assert.ok(!out.includes('does not include'))
  })

  it('gives x-app no family line and fills <owner> in its repo list', () => {
    const out = patchReadme('# x-app\n\n- https://github.com/<owner>/x-editor\n', 'x-app', 'alice-gh')
    assert.equal(out, '# x-app\n\n- https://github.com/alice-gh/x-editor\n\n## License\n\nMIT. See LICENSE.\n')
  })

  it('leaves <owner> in the README of another app', () => {
    assert.ok(patchReadme('use <owner> here\n', 'x-demo', 'alice-gh').includes('use <owner> here'))
  })
})

describe('licenseText and summaryLine', () => {
  it('writes the standard MIT text with the owner line', () => {
    const text = licenseText('alice-gh')
    assert.ok(text.startsWith('MIT License\n\nCopyright (c) 2026 alice-gh\n\nPermission is hereby granted, free of charge'))
    assert.ok(text.endsWith('SOFTWARE.\n'))
  })

  it('shortens the commit and counts the files', () => {
    const line = summaryLine({ name: 'x-demo', sha: '0123456789abcdef', copied: 5, dropped: 2, changed: 1, replacements: 3, hits: 0, images: 1 })
    assert.equal(line, 'x-demo (0123456): copied 5, dropped 2, scrubbed 1 files with 3 replacements, hits left 0, images 1')
  })
})
