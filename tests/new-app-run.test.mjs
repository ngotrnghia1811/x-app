import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { describe, it } from 'node:test'
import { DOC_FILES, nameForms, usedBlocks } from '../scripts/lib/new-app-logic.mjs'
import { busyPortOf, copyTemplate, createApp, KIT_GUIDELINE, KIT_ROOT, renameTree, startRepo } from '../scripts/lib/new-app-run.mjs'
import { filesOf, git, gitEnv, hashOf, listenOnFreePort, tempFolder } from './helpers.mjs'

// WHY at the top: no test of this file may change the guideline of the kit. The last test compares the hash.
const REAL_HASH = hashOf(KIT_GUIDELINE)
const free = async () => null
const write = (file, text, mode) => {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, text, mode === undefined ? undefined : { mode })
}
const read = (...parts) => fs.readFileSync(path.join(...parts), 'utf8')

/** A temp copy of the guideline of the kit, so that new-app writes its row there. */
function guidelineCopy() {
  const file = path.join(tempFolder(), 'guideline.md')
  fs.copyFileSync(KIT_GUIDELINE, file)
  return file
}

/** A small kit in a temp folder: a template and the docs. */
function smallKit({ config = 'export const PORT_BLOCK = 17100\n' } = {}) {
  const root = path.join(tempFolder(), 'x-app')
  write(path.join(root, 'template', 'AGENTS.md'), '# x-starter\n\nabout\n\n## Docs\n\n- Copied in by new-app.\n')
  write(path.join(root, 'template', '.gitignore'), 'node_modules/\n')
  write(path.join(root, 'template', 'packages', 'hub', 'src', 'config.ts'), config)
  for (const doc of DOC_FILES) write(path.join(root, 'docs', doc), fs.readFileSync(path.join(KIT_ROOT, 'docs', doc), 'utf8'))
  return root
}

describe('the listen test', () => {
  // WHY two holders: on macOS each of the two test addresses sees only one of these two listeners.
  for (const host of ['127.0.0.1', '0.0.0.0']) {
    it(`finds a program that listens on ${host}`, async () => {
      const holder = await listenOnFreePort(host)
      try {
        assert.notEqual(await busyPortOf(holder.block), null)
      } finally {
        await holder.close()
      }
      assert.notEqual(await busyPortOf(holder.block), holder.port)
    })
  }

  it('makes new-app skip a busy block with one line', async () => {
    const holder = await listenOnFreePort('127.0.0.1')
    const lines = []
    // The table of this copy uses every block below the one of the holder.
    const used = []
    for (let block = 17100; block < holder.block; block += 10) used.push(block)
    const file = guidelineCopy()
    fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace('| none stated |', `| ${used.join(', ')} |`))
    try {
      const app = await createApp({ name: 'x-busy', dest: path.join(tempFolder(), 'x-busy'), guideline: file, root: smallKit(), env: gitEnv(), print: (line) => lines.push(line) })
      assert.ok(app.block > holder.block, `${app.block} > ${holder.block}`)
      assert.match(lines[0] ?? '', new RegExp(`^Skip block ${holder.block}: a program on this machine listens on port \\d+\\.$`))
    } finally {
      await holder.close()
    }
  })
})

describe('the copy and the rename', () => {
  it('copies the files without the excluded ones and keeps the run bit', () => {
    const from = tempFolder()
    const kept = ['package.json', '.gitignore', 'machines.example.json', 'scripts/dev/cleanenv.sh', 'packages/app/src/main.ts']
    const left = [
      'machines.json', '.env', '.env.local', 'run.log', '.DS_Store', '.git/config', '.tls/fixture.txt', 'packages/hub/.tls/fixture.txt',
      'node_modules/a/index.js', 'packages/app/node_modules/a.js', 'packages/app/dist/a.js', 'packages/app/dist.next/a.js', 'dist.old/a.js',
      'check-logs/a.txt', 'release/a.txt', 'issues/a.txt', '.opencode-v2/a.txt',
    ]
    for (const file of [...kept, ...left]) write(path.join(from, file), 'text', file.endsWith('.sh') ? 0o755 : undefined)
    const to = path.join(tempFolder(), 'copy')
    copyTemplate(from, to)
    assert.deepEqual(filesOf(to).sort(), [...kept].sort())
    assert.ok(fs.statSync(path.join(to, 'scripts', 'dev', 'cleanenv.sh')).mode & 0o100)
    assert.ok(!fs.existsSync(path.join(to, '.git')))
  })

  it('renames the text files of each folder and keeps a binary file', () => {
    const folder = tempFolder()
    write(path.join(folder, 'a', 'b', 'c.ts'), "const a = 'x-starter'\n")
    const binary = Buffer.from('x-starter\u0000X_STARTER')
    fs.writeFileSync(path.join(folder, 'a', 'icon.bin'), binary)
    renameTree(folder, nameForms('x-notes'))
    assert.equal(read(folder, 'a', 'b', 'c.ts'), "const a = 'x-notes'\n")
    assert.deepEqual(fs.readFileSync(path.join(folder, 'a', 'icon.bin')), binary)
  })
})

describe('the new repo', () => {
  const app = () => {
    const folder = tempFolder()
    write(path.join(folder, 'a.txt'), 'a')
    return folder
  }

  it('has one commit on main, no remote and a neutral author when git has none', () => {
    const folder = app()
    const env = gitEnv()
    startRepo(folder, 'x-notes', env)
    assert.equal(git(folder, env, 'log', '--format=%s|%an <%ae>|%cn <%ce>'), 'chore: start x-notes from the x-app template|x-app <x-app@localhost>|x-app <x-app@localhost>')
    assert.equal(git(folder, env, 'branch', '--show-current'), 'main')
    assert.equal(git(folder, env, 'remote'), '')
    assert.equal(git(folder, env, 'status', '--porcelain'), '')
    // The neutral name is for the one commit only.
    assert.equal(read(env.GIT_CONFIG_GLOBAL), '')
    assert.doesNotMatch(read(folder, '.git', 'config'), /x-app|\[user\]/)
  })

  it('uses the name and email that git has', () => {
    const folder = app()
    const env = gitEnv({ name: 'Kit User', email: 'kit-user@localhost' })
    startRepo(folder, 'x-notes', env)
    assert.equal(git(folder, env, 'log', '--format=%an <%ae>'), 'Kit User <kit-user@localhost>')
  })

  it('commits in the new folder also when GIT_DIR names another repo', () => {
    const other = tempFolder()
    const env = gitEnv()
    git(other, env, 'init', '-q', '-b', 'main')
    const folder = app()
    startRepo(folder, 'x-notes', { ...env, GIT_DIR: path.join(other, '.git'), GIT_WORK_TREE: other })
    assert.equal(git(folder, env, 'rev-list', '--count', 'HEAD'), '1')
    assert.throws(() => git(other, env, 'rev-parse', '--verify', 'HEAD'))
  })
})

describe('a full run', () => {
  it('makes the app from the template of the kit', async () => {
    const guideline = guidelineCopy()
    const before = read(guideline)
    const folder = path.join(tempFolder(), 'x-demo')
    const env = gitEnv()
    const app = await createApp({ name: 'x-demo', dest: folder, target: 'Demo', guideline, env, busyPort: free })

    assert.deepEqual({ title: app.title, folder: app.folder }, { title: 'X Demo', folder })
    assert.ok(app.block >= 17100 && !usedBlocks(before).has(app.block), String(app.block))
    assert.match(read(folder, 'packages', 'hub', 'src', 'config.ts'), new RegExp(`^export const PORT_BLOCK = ${app.block}$`, 'm'))
    const row = `| x-demo | ${app.block + 7} / ${app.block + 8} | none |`
    assert.equal(read(guideline).split('\n').filter((line) => line === row).length, 1)
    assert.equal(read(folder, 'docs', 'x-app-guideline.md').split('\n').filter((line) => line === row).length, 1)
    // The docs are copies. Only the guideline gets the row.
    assert.equal(read(folder, 'docs', 'x-app-guideline.md').replace(`${row}\n`, ''), read(KIT_GUIDELINE))
    for (const doc of ['replacement-method.md', 'question-bank.md']) assert.equal(read(folder, 'docs', doc), read(KIT_ROOT, 'docs', doc))
    assert.deepEqual(fs.readdirSync(path.join(folder, 'docs')).sort(), [...DOC_FILES].sort())

    const files = filesOf(folder)
    assert.ok(files.length > 100, String(files.length))
    const stale = files.filter((file) => !file.startsWith(`docs${path.sep}`) && /x-starter|X_STARTER|X Starter|xStarter|X-Starter/.test(`${file}\n${read(folder, file)}`))
    assert.deepEqual(stale, [])
    assert.deepEqual(files.filter((file) => /(^|\/)(node_modules|dist|check-logs|machines\.json)(\/|$)/.test(file)), [])
    assert.equal(JSON.parse(read(folder, 'package.json')).name, 'x-demo')
    assert.equal(JSON.parse(read(folder, 'packages', 'app', 'package.json')).name, '@x-demo/app')
    assert.equal(JSON.parse(read(folder, 'packages', 'desktop', 'package.json')).productName, 'X Demo')
    assert.deepEqual(read(folder, 'README.md').split('\n').slice(0, 3), ['# x-demo', '', 'x-demo replaces Demo.'])
    assert.deepEqual(read(folder, 'AGENTS.md').split('\n').slice(0, 3), ['# x-demo', '', 'x-demo replaces Demo.'])

    assert.equal(git(folder, env, 'log', '--format=%s'), 'chore: start x-demo from the x-app template')
    assert.equal(git(folder, env, 'status', '--porcelain'), '')
    assert.equal(git(folder, env, 'remote'), '')
    assert.equal(git(folder, env, 'ls-files').split('\n').length, files.length)
    assert.match(git(folder, env, 'ls-files', '-s', 'scripts/dev/cleanenv.sh'), /^100755 /)
    // A filled machines file stays out of git (Q-A 9.4).
    write(path.join(folder, 'machines.json'), '{}\n')
    assert.equal(git(folder, env, 'status', '--porcelain'), '')
  })

  it('uses the folder next to the kit and the guideline of the kit by default', async () => {
    const root = smallKit()
    const app = await createApp({ name: 'x-notes', title: 'Paper Notes', root, env: gitEnv(), busyPort: free })
    assert.equal(app.folder, path.join(path.dirname(root), 'x-notes'))
    assert.equal(app.guidelineFile, path.join(root, 'docs', 'x-app-guideline.md'))
    assert.match(read(app.guidelineFile), /^\| x-notes \| 171\d7 \/ 171\d8 \| none \|$/m)
    assert.equal(app.title, 'Paper Notes')
    assert.equal(read(app.folder, 'README.md').split('\n')[2], 'x-notes replaces <target app>.')
  })

  it('stops when the folder exists, also as an empty folder, a file or a broken link', async () => {
    const guideline = guidelineCopy()
    const base = tempFolder()
    fs.mkdirSync(path.join(base, 'empty'))
    write(path.join(base, 'file'), 'keep')
    fs.symlinkSync(path.join(base, 'nowhere'), path.join(base, 'link'))
    for (const name of ['empty', 'file', 'link']) {
      await assert.rejects(createApp({ name: 'x-notes', dest: path.join(base, name), guideline, busyPort: free }), /exists already/, name)
    }
    assert.deepEqual(fs.readdirSync(path.join(base, 'empty')), [])
    assert.equal(read(base, 'file'), 'keep')
    assert.equal(hashOf(guideline), REAL_HASH)
  })

  it('refuses a folder inside x-app', async () => {
    const root = smallKit()
    for (const dest of [path.join(root, 'x-notes'), path.join(root, 'template', 'x-notes')]) {
      await assert.rejects(createApp({ name: 'x-notes', dest, root, busyPort: free }), /is inside x-app/)
      assert.ok(!fs.existsSync(dest))
    }
  })

  it('checks the name, the title and the target before it makes anything', async () => {
    const guideline = guidelineCopy()
    const dest = path.join(tempFolder(), 'app')
    await assert.rejects(createApp({ name: 'x-starter', dest, guideline }), /skeleton itself/)
    await assert.rejects(createApp({ name: 'x-notes', title: 'a"b', dest, guideline }), /no display name/)
    await assert.rejects(createApp({ name: 'x-notes', target: ' ', dest, guideline }), /on one line/)
    assert.ok(!fs.existsSync(dest))
    assert.equal(hashOf(guideline), REAL_HASH)
  })

  it('removes the new folder and keeps the guideline when a step fails', async () => {
    const root = smallKit({ config: 'no port line\n' })
    const guideline = path.join(root, 'docs', 'x-app-guideline.md')
    const dest = path.join(tempFolder(), 'x-notes')
    await assert.rejects(createApp({ name: 'x-notes', dest, root, env: gitEnv(), busyPort: free }), /no line/)
    assert.ok(!fs.existsSync(dest))
    assert.equal(hashOf(guideline), REAL_HASH)
  })

  it('left the guideline of the kit unchanged', () => {
    assert.equal(hashOf(KIT_GUIDELINE), REAL_HASH)
  })
})
