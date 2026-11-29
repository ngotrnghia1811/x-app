// @ts-check
// Put a built app into a folder and keep one backup (guideline section 10). Adapted from x-habit scripts/install-mac.mjs.
// The install scripts run this file on the target machine, from the clone of the commit:
//   node scripts/lib/bundle-install.mjs <built app> <folder> <installed name>
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

/**
 * True when Node started this file. WHY realpath: the temp folder of a Mac is behind a link.
 * @param {string} url import.meta.url of the file
 */
export function isMain(url) {
  return Boolean(process.argv[1]) && fs.realpathSync(String(process.argv[1])) === fileURLToPath(url)
}

// WHY ditto on the Mac: it keeps the links and the file flags of an app folder.
const FILE_OPS = {
  copy: (/** @type {string} */ from, /** @type {string} */ to) =>
    process.platform === 'darwin' ? void execFileSync('ditto', [from, to]) : fs.cpSync(from, to, { recursive: true, verbatimSymlinks: true }),
  rename: (/** @type {string} */ from, /** @type {string} */ to) => fs.renameSync(from, to),
}

/** @param {string} file */
const remove = (file) => fs.rmSync(file, { recursive: true, force: true })

/**
 * Copy `built` next to the target, back up the old app, then move the new app into place.
 * There is one backup, <name>.previous. The new backup is made first. The older one goes only after the new app is in place.
 * A failed step puts the old app and the older backup back.
 * @param {string} built @param {string} folder @param {string} name for example "x-starter.app"
 * @param {typeof FILE_OPS} [ops] a test gives steps that fail
 */
export function installApp(built, folder, name, ops = FILE_OPS) {
  const target = path.join(folder, name)
  const staging = `${target}.installing`
  const previous = `${target}.previous`
  const older = `${previous}.older`
  fs.mkdirSync(folder, { recursive: true })
  // A run that stopped half way can leave the older backup aside. Keep it when it is the only backup.
  if (fs.existsSync(older)) {
    if (fs.existsSync(previous)) remove(older)
    else ops.rename(older, previous)
  }
  remove(staging)
  let backedUp = false
  try {
    ops.copy(built, staging)
    try {
      if (fs.existsSync(target)) {
        if (fs.existsSync(previous)) ops.rename(previous, older)
        ops.rename(target, previous)
        backedUp = true
      }
      ops.rename(staging, target)
    } catch (error) {
      if (backedUp) ops.rename(previous, target)
      if (fs.existsSync(older)) ops.rename(older, previous)
      throw error
    }
    remove(older)
  } finally {
    remove(staging)
  }
  return { target, backup: backedUp ? previous : 'none' }
}

if (isMain(import.meta.url)) {
  const [built, folder, name] = process.argv.slice(2)
  if (!built || !folder || !name || !fs.existsSync(built)) {
    console.error('Usage: node scripts/lib/bundle-install.mjs <built app> <folder> <installed name>')
    process.exit(2)
  }
  const done = installApp(built, folder, name)
  console.log(`TARGET=${done.target}\nBACKUP=${done.backup}`)
}
