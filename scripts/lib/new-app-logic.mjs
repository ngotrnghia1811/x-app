// @ts-check
// The pure rules of "pnpm new-app" (Q-A 9.3, Q-A 9.4). No file work and no network here.

// The five forms of the skeleton name in template/ (Q-A 4.2, Q-A 9.3, Q-A 10.3).
// "camel" is the name in code (xStarterDesktop). "dashed" is the name in a test text (X-Starter).
const SKELETON = { name: 'x-starter', env: 'X_STARTER', title: 'X Starter', camel: 'xStarter', dashed: 'X-Starter' }
export const FIRST_BLOCK = 17100
export const DOC_FILES = ['x-app-guideline.md', 'replacement-method.md', 'question-bank.md']
export const COMMIT_SUBJECT = (/** @type {string} */ name) => `chore: start ${name} from the x-app template`

// ---- Names ----

/** @param {string} name */
export function checkName(name) {
  if (name === SKELETON.name) throw new Error(`${name} is the skeleton itself. Pick another name.`)
  if (!/^x-[a-z0-9]+(?:-[a-z0-9]+)*$/.test(name)) {
    throw new Error(`"${name}" is no app name. Start with "x-", then use lowercase letters, digits and single hyphens, for example x-notes.`)
  }
  return name
}

/** "x-my-notes" gives "X My Notes". @param {string} name */
export function defaultTitle(name) {
  return ['X', ...name.slice(2).split('-').map((word) => word.charAt(0).toUpperCase() + word.slice(1))].join(' ')
}

/** @param {string} title */
export function checkTitle(title) {
  // WHY so strict: the title lands in code strings, JSON and HTML. A quote or a bracket would break the new app.
  if (!/^[\p{L}\p{N}](?:[\p{L}\p{N} ._-]*[\p{L}\p{N}._-])?$/u.test(title)) {
    throw new Error(`"${title}" is no display name. Use letters, digits, spaces, dots, hyphens and underscores.`)
  }
  return title
}

/** @param {string} target the app that the new app replaces */
export function checkTarget(target) {
  // WHY one line: the target is part of the goal line.
  if (target.trim() === '' || /[\r\n]/.test(target)) throw new Error('--target needs the name of an app on one line.')
  return target.trim()
}

/** @param {string} name @param {string} [title] */
export function nameForms(name, title = defaultTitle(name)) {
  const words = name.slice(2).split('-').map((word) => word.charAt(0).toUpperCase() + word.slice(1))
  return { name, env: name.toUpperCase().replaceAll('-', '_'), title, camel: `x${words.join('')}`, dashed: ['X', ...words].join('-') }
}

/**
 * Replace the five skeleton forms in one pass, so that a new text is never renamed again.
 * WHY the borders: a form inside a longer word, such as "max-starter" or "x-starterkit", is another word.
 * A hyphen, a dot or an underscore is a border, as in "x-starter-shell" and "__X_STARTER_VERSION__".
 * The camel form may continue with a capital letter, as in "xStarterDesktop", but not with a small letter, as in "xStarterkit".
 * @param {string} text @param {ReturnType<typeof nameForms>} forms
 */
export function renameText(text, forms) {
  const whole = [SKELETON.name, SKELETON.env, SKELETON.title, SKELETON.dashed].join('|')
  const pattern = new RegExp(`(?<![A-Za-z0-9])(?:(?:${whole})(?![A-Za-z0-9])|${SKELETON.camel}(?![a-z0-9]))`, 'g')
  const byForm = new Map([
    [SKELETON.name, forms.name], [SKELETON.env, forms.env], [SKELETON.title, forms.title], [SKELETON.dashed, forms.dashed], [SKELETON.camel, forms.camel],
  ])
  return text.replace(pattern, (found) => byForm.get(found) ?? found)
}

// ---- Copy ----

// WHY the whole list of template/.gitignore: build output, logs and secrets of the kit never reach a new app.
// "machines.json" holds the machines of the person who runs the kit, so pnpm machines writes a new one (Q-A 9.4).
const EXCLUDED = new Set(['node_modules', 'dist', 'dist.next', 'dist.old', 'release', 'check-logs', 'issues', '.tls', '.env', '.opencode-v2', '.DS_Store', '.git', 'machines.json'])

/** True when the copy leaves out a file or folder with this name. @param {string} entry */
export function isExcluded(entry) {
  return EXCLUDED.has(entry) || entry.startsWith('.env.') || entry.endsWith('.log')
}

// ---- Port blocks (docs/x-app-guideline.md section 3) ----

/** The lines of a guideline text and the place of its port table. @param {string} guideline */
function portTable(guideline) {
  const lines = guideline.split('\n')
  const title = lines.findIndex((line) => line.trim() === 'Ports:')
  const header = title < 0 ? -1 : lines.findIndex((line, i) => i > title && line.startsWith('|'))
  if (header < 0 || !/^\|\s*App\s*\|/.test(lines[header] ?? '')) throw new Error('the guideline has no port table: a line "Ports:", then a table with the column "App"')
  let end = header
  while (lines[end]?.startsWith('|')) end += 1
  // WHY +2: the header row and the line of dashes hold no app.
  return { lines, rows: lines.slice(header + 2, end), end }
}

/** The blocks of ten that the port table uses. @param {string} guideline */
export function usedBlocks(guideline) {
  /** @type {Set<number>} */
  const used = new Set()
  for (const row of portTable(guideline).rows) {
    // WHY not the first column: an app name can hold digits.
    const ports = row.split('|').slice(2).join('|').match(/\d+/g) ?? []
    for (const port of ports.map(Number)) if (port >= 1 && port <= 65535) used.add(port - (port % 10))
  }
  return used
}

/** The guideline text with the row of a new app at the end of the port table. @param {string} guideline @param {string} name @param {number} block */
export function addPortRow(guideline, name, block) {
  const { lines, end } = portTable(guideline)
  return lines.toSpliced(end, 0, `| ${name} | ${block + 7} / ${block + 8} | none |`).join('\n')
}

/**
 * The first block from FIRST_BLOCK that the table does not use and where no program listens.
 * @param {Set<number>} used
 * @param {(block: number) => Promise<number | null>} busyPort gives a port of the block that is taken, or null
 * @param {(line: string) => void} [print]
 * @param {number} [first]
 */
export async function chooseBlock(used, busyPort, print = () => {}, first = FIRST_BLOCK) {
  for (let block = first; block + 9 <= 65535; block += 10) {
    if (used.has(block)) continue
    const port = await busyPort(block)
    if (port === null) return block
    print(`Skip block ${block}: a program on this machine listens on port ${port}.`)
  }
  throw new Error(`no free port block from ${first} up`)
}

/** The hub config text with the port block of the new app. @param {string} config @param {number} block */
export function setPortBlock(config, block) {
  const line = /^export const PORT_BLOCK = \d+$/m
  if (!line.test(config)) throw new Error('packages/hub/src/config.ts has no line "export const PORT_BLOCK = <number>"')
  return config.replace(line, `export const PORT_BLOCK = ${block}`)
}

// ---- Texts of the new app ----

/** @param {string} name @param {string} [target] */
export const goalLine = (name, target) => `${name} replaces ${target ?? '<target app>'}.`

/**
 * AGENTS.md of the new app. The lines between the title and the first section describe the skeleton, so they go.
 * @param {string} text AGENTS.md of the template after the rename @param {string} name @param {string} [target]
 */
export function editAgents(text, name, target) {
  const lines = text.split('\n')
  const section = lines.findIndex((line) => line.startsWith('## '))
  const copied = 'Copied in by new-app'
  if (section < 0 || !text.includes(copied)) throw new Error(`template/AGENTS.md has no section heading or no text "${copied}"`)
  return [`# ${name}`, '', goalLine(name, target), '', ...lines.slice(section)].join('\n').replaceAll(copied, 'Copied from the x-app kit')
}

/** @param {string} name @param {string} [target] */
export function newReadme(name, target) {
  return [
    `# ${name}`,
    '',
    goalLine(name, target),
    ...(target === undefined ? ['The intake step of `docs/replacement-method.md` fills in the target app.'] : []),
    '',
    // WHY "pnpm machines" and not "setup": "pnpm setup" is a command of pnpm that changes the shell file of the user (Q-A 10.2).
    '- Start with `pnpm install`, then `pnpm machines`.',
    '- Check with `scripts/dev/cleanenv.sh pnpm typecheck && scripts/dev/cleanenv.sh pnpm test`.',
    '- Read the rules and the method in `docs/`.',
    '',
  ].join('\n')
}

/** @param {string} folder */
export function nextSteps(folder) {
  const quoted = /^[A-Za-z0-9_/.-]+$/.test(folder) ? folder : `'${folder.replaceAll("'", "'\\''")}'`
  return [
    'Next steps:',
    `  cd ${quoted}`,
    '  pnpm install',
    '  pnpm machines      (writes machines.json from your answers)',
    '  scripts/dev/cleanenv.sh pnpm typecheck && scripts/dev/cleanenv.sh pnpm test',
    'Then follow docs/replacement-method.md.',
  ]
}
