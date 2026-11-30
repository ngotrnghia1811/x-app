import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { describe, it } from 'node:test'
import {
  addPortRow, checkName, checkTarget, checkTitle, chooseBlock, defaultTitle, editAgents, goalLine, isExcluded,
  nameForms, newReadme, nextSteps, renameText, setPortBlock, usedBlocks,
} from '../scripts/lib/new-app-logic.mjs'

const KIT_ROOT = path.resolve(import.meta.dirname, '..')
const KIT_GUIDELINE = path.join(KIT_ROOT, 'docs', 'x-app-guideline.md')

const GUIDE = [
  'Ports:',
  '',
  '- Each app owns one port block of ten ports.',
  '',
  '| App | Hub HTTP / HTTPS | Other ports in use |',
  '|---|---|---|',
  '| x-editor | 17017 / 17018 | UDP 21027, free ports for tests |',
  '| x-pdf | 17027 / 17028 | 17047, 17110 |',
  '| x-browser | no hub | none stated |',
  '| x-40000 | no hub | none stated |',
  '',
  'Machines:',
  '',
  '| Not | a port table |',
  '|---|---|',
  '| 30000 | 30000 |',
].join('\n')

describe('app names', () => {
  it('accepts names with x-, lowercase letters, digits and single hyphens', () => {
    for (const name of ['x-notes', 'x-a', 'x-1', 'x-my-notes', 'x-2do', 'x-starter-pro']) assert.equal(checkName(name), name)
  })

  it('refuses every other name', () => {
    const refused = ['', 'x', 'x-', 'notes', 'xnotes', 'X-notes', 'x-Notes', 'x_notes', 'x--notes', 'x-notes--b', 'x-notes-', 'x-no tes', 'x-notes/..', '../x-notes', 'x-notes\n', 'x-nöte', 'x-a.b']
    for (const name of refused) assert.throws(() => checkName(name), /is no app name/, JSON.stringify(name))
  })

  it('refuses the skeleton name', () => {
    assert.throws(() => checkName('x-starter'), /is the skeleton itself/)
  })

  it('makes the five forms and the default title', () => {
    assert.deepEqual(nameForms('x-notes'), { name: 'x-notes', env: 'X_NOTES', title: 'X Notes', camel: 'xNotes', dashed: 'X-Notes' })
    assert.deepEqual(nameForms('x-my-notes-2'), { name: 'x-my-notes-2', env: 'X_MY_NOTES_2', title: 'X My Notes 2', camel: 'xMyNotes2', dashed: 'X-My-Notes-2' })
    assert.equal(defaultTitle('x-2do'), 'X 2do')
    assert.equal(nameForms('x-notes', 'Paper Notes').title, 'Paper Notes')
  })

  it('accepts a plain title and refuses one that breaks code', () => {
    for (const title of ['X Notes', 'N', 'Café 2.0', 'My_Notes-2.']) assert.equal(checkTitle(title), title)
    for (const title of ['', ' X', 'X ', "Bob's Notes", 'A "B"', 'A <B>', 'A & B', 'A\\B', 'A\nB', '$A']) {
      assert.throws(() => checkTitle(title), /is no display name/, JSON.stringify(title))
    }
  })

  it('takes a target on one line', () => {
    assert.equal(checkTarget('  Notion '), 'Notion')
    for (const target of ['', '  ', 'a\nb']) assert.throws(() => checkTarget(target), /on one line/, JSON.stringify(target))
  })
})

describe('the renamer', () => {
  const forms = nameForms('x-notes')

  it('replaces all three forms where the skeleton uses them', () => {
    const before = [
      '"name": "x-starter", "@x-starter/app", appId app.x-starter.desktop',
      'X_STARTER_DATA_DIR __X_STARTER_VERSION__ X_STARTER_*',
      "'X Starter' <title>X Starter</title> The X Starter app",
      'x-starter://app/ x-starter.AppImage x-starter-install.XXXXXX x-starter:window-color --x-starter-hub-port=1',
    ].join('\n')
    const after = [
      '"name": "x-notes", "@x-notes/app", appId app.x-notes.desktop',
      'X_NOTES_DATA_DIR __X_NOTES_VERSION__ X_NOTES_*',
      "'X Notes' <title>X Notes</title> The X Notes app",
      'x-notes://app/ x-notes.AppImage x-notes-install.XXXXXX x-notes:window-color --x-notes-hub-port=1',
    ].join('\n')
    assert.equal(renameText(before, forms), after)
  })

  it('leaves a form inside a longer word alone', () => {
    const words = 'max-starter x-starterkit x-starter2 2x-starter MAX_STARTER X_STARTERS TeX Starter X Starterly'
    assert.equal(renameText(words, forms), words)
  })

  it('leaves other spellings alone', () => {
    const words = 'x-Starter X-STARTER x_starter XStarter xstarter x-STARTER'
    assert.equal(renameText(words, forms), words)
  })

  it('replaces the camel form in code and the dashed form in a test text (Q-A 10.3)', () => {
    assert.equal(renameText('window.xStarterDesktop xStarterPresented xStarter', forms), 'window.xNotesDesktop xNotesPresented xNotes')
    assert.equal(renameText("it.each(['', 'X-Starter', 'X-Starter-Pro'])", forms), "it.each(['', 'X-Notes', 'X-Notes-Pro'])")
    assert.equal(renameText('xStarter x-starter X-Starter', nameForms('x-my-notes')), 'xMyNotes x-my-notes X-My-Notes')
  })

  it('leaves a camel form inside a longer word alone', () => {
    const words = 'xStarterkit xStarter2 axStarter maxStarter'
    assert.equal(renameText(words, forms), words)
  })

  it('renames in one pass', () => {
    assert.equal(renameText('x-starter X Starter', nameForms('x-starter-pro', 'X Starter Pro')), 'x-starter-pro X Starter Pro')
  })

  it('takes a title with a dollar sign as plain text', () => {
    assert.equal(renameText('X Starter', { ...forms, title: 'a$&b' }), 'a$&b')
  })
})

describe('the copy filter', () => {
  const ignored = fs.readFileSync(path.join(KIT_ROOT, 'template', '.gitignore'), 'utf8').split('\n').map((line) => line.trim()).filter(Boolean)

  it('leaves out everything that the template .gitignore names', () => {
    assert.ok(ignored.length > 8)
    // "*.log" and ".env.*" are patterns, so the test names one file of each.
    for (const entry of ignored) assert.equal(isExcluded(entry.replace(/\/$/, '').replace('*', 'one')), true, entry)
  })

  it('leaves out the machines file and each TLS folder', () => {
    for (const entry of ['node_modules', 'dist', 'check-logs', 'release', '.opencode-v2', 'machines.json', '.tls', '.git']) assert.equal(isExcluded(entry), true, entry)
  })

  it('names the machines file in the template .gitignore, so that every new app ignores it (Q-A 10.3)', () => {
    assert.equal(ignored.filter((line) => line === 'machines.json').length, 1)
  })

  it('keeps the files of the app', () => {
    for (const entry of ['machines.example.json', '.gitignore', 'package.json', 'cleanenv.sh', 'distance.ts', 'catalog', 'log.mjs', 'pnpm-lock.yaml']) assert.equal(isExcluded(entry), false, entry)
  })
})

describe('the port table', () => {
  it('marks the block of each port of the table, also of the third column', () => {
    assert.deepEqual([...usedBlocks(GUIDE)].sort((a, b) => a - b), [17010, 17020, 17040, 17110, 21020])
  })

  it('reads the table of the guideline of the kit', () => {
    const used = usedBlocks(fs.readFileSync(KIT_GUIDELINE, 'utf8'))
    for (const block of [17010, 17020, 17030, 17090, 21020]) assert.ok(used.has(block), String(block))
  })

  it('refuses a guideline with no port table', () => {
    assert.throws(() => usedBlocks('no table'), /no port table/)
    assert.throws(() => usedBlocks('Ports:\n\n| Name | Ports |\n|---|---|\n| a | 1 |'), /no port table/)
  })

  it('adds a row at the end of the table and changes nothing else', () => {
    const next = addPortRow(GUIDE, 'x-notes', 17120)
    assert.equal(next, GUIDE.replace('| x-40000 | no hub | none stated |\n', '| x-40000 | no hub | none stated |\n| x-notes | 17127 / 17128 | none |\n'))
    assert.ok(usedBlocks(next).has(17120))
  })
})

describe('the port block', () => {
  it('starts at 17100 and skips the blocks of the table', async () => {
    const seen = []
    const block = await chooseBlock(new Set([17100, 17110]), async (b) => {
      seen.push(b)
      return null
    })
    assert.equal(block, 17120)
    assert.deepEqual(seen, [17120])
  })

  it('skips a busy block and prints one line for it', async () => {
    const lines = []
    const block = await chooseBlock(new Set(), async (b) => (b === 17100 ? 17105 : null), (line) => lines.push(line))
    assert.equal(block, 17110)
    assert.deepEqual(lines, ['Skip block 17100: a program on this machine listens on port 17105.'])
  })

  it('stops after the last port', async () => {
    const asked = []
    await assert.rejects(chooseBlock(new Set(), async (b) => asked.push(b), () => {}, 65500), /no free port block from 65500 up/)
    assert.deepEqual(asked, [65500, 65510, 65520])
  })

  it('writes the block into the one config line', () => {
    const config = '// block\nexport const PORT_BLOCK = 17100\nexport const DEFAULT_HTTP_PORT = PORT_BLOCK + 7\n'
    assert.equal(setPortBlock(config, 17230), config.replace('17100', '17230'))
    assert.throws(() => setPortBlock('export const PORT = 1\n', 17230), /no line/)
  })

  it('finds the line in the config of the template', () => {
    const config = fs.readFileSync(path.join(KIT_ROOT, 'template', 'packages', 'hub', 'src', 'config.ts'), 'utf8')
    assert.match(setPortBlock(config, 17990), /^export const PORT_BLOCK = 17990$/m)
  })
})

describe('the texts of the new app', () => {
  it('writes the goal line with or without a target', () => {
    assert.equal(goalLine('x-notes', 'Notion'), 'x-notes replaces Notion.')
    assert.equal(goalLine('x-notes'), 'x-notes replaces <target app>.')
  })

  it('writes a README with the goal as the first line after the title', () => {
    const lines = newReadme('x-notes', 'Notion').split('\n')
    assert.deepEqual(lines.slice(0, 3), ['# x-notes', '', 'x-notes replaces Notion.'])
    const body = lines.slice(3).join('\n')
    for (const word of ['pnpm install', 'pnpm machines', 'scripts/dev/cleanenv.sh pnpm typecheck && scripts/dev/cleanenv.sh pnpm test', '`docs/`']) assert.ok(body.includes(word), word)
    assert.ok(!body.includes('intake'))
  })

  it('names the intake step in a README with no target', () => {
    const readme = newReadme('x-notes')
    assert.match(readme, /^# x-notes\n\nx-notes replaces <target app>\.\nThe intake step of `docs\/replacement-method\.md` fills in the target app\.\n/)
  })

  const template = () => renameText(fs.readFileSync(path.join(KIT_ROOT, 'template', 'AGENTS.md'), 'utf8'), nameForms('x-notes'))

  it('turns AGENTS.md of the template into the one of the new app', () => {
    const text = editAgents(template(), 'x-notes', 'Notion')
    assert.deepEqual(text.split('\n').slice(0, 5), ['# x-notes', '', 'x-notes replaces Notion.', '', '## Never'])
    assert.ok(!text.includes('skeleton'))
    assert.ok(!text.includes('Copied in by new-app'))
    assert.equal(text.split('Copied from the x-app kit').length - 1, 3)
    // Every rule after the first section stays.
    const rules = template().slice(template().indexOf('## Never')).replaceAll('Copied in by new-app', 'Copied from the x-app kit')
    assert.ok(text.endsWith(rules))
  })

  it('fails when AGENTS.md of the template lost the text that it edits', () => {
    assert.throws(() => editAgents('# a\n\n## Never\n', 'x-notes'), /no section heading or no text/)
    assert.throws(() => editAgents('# a\nCopied in by new-app\n', 'x-notes'), /no section heading or no text/)
  })

  it('prints the next steps and quotes a folder with a space', () => {
    assert.equal(nextSteps('/tmp/x-notes')[1], '  cd /tmp/x-notes')
    assert.equal(nextSteps("/tmp/my apps/o'x")[1], "  cd '/tmp/my apps/o'\\''x'")
    const text = nextSteps('/tmp/x-notes').join('\n')
    assert.match(text, /pnpm install\n.*pnpm machines.*\n.*cleanenv\.sh pnpm typecheck && scripts\/dev\/cleanenv\.sh pnpm test\n.*docs\/replacement-method\.md/)
  })
})
