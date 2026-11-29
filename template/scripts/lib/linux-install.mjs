// @ts-check
// Install a built AppImage with its icon and desktop entry (guideline section 10). Adapted from x-editor scripts/lib/install-core.mjs.
// install-linux runs this file on the Linux machine, from the clone of the commit:
//   node scripts/lib/linux-install.mjs <built AppImage> <icon.png>
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { installApp, isMain } from './bundle-install.mjs'

export const APPIMAGE = 'x-starter.AppImage'

/** The folders of the user. @param {string} home */
export function linuxPaths(home) {
  const share = path.join(home, '.local', 'share')
  return {
    folder: path.join(home, 'Applications'),
    entry: path.join(share, 'applications', 'x-starter.desktop'),
    icon: path.join(share, 'icons', 'hicolor', '512x512', 'apps', 'x-starter.png'),
  }
}

/**
 * The text of the desktop entry. WHY the quotes and escapes: the Exec line allows a path with a space this way.
 * @param {string} program @param {string} icon
 */
export function desktopEntry(program, icon) {
  const exec = program.replace(/["`$\\]/g, '\\$&').replaceAll('%', '%%')
  return `[Desktop Entry]
Type=Application
Name=X Starter
Exec="${exec}"
Icon=${icon}
Terminal=false
Categories=Utility;
StartupWMClass=x-starter
`
}

/**
 * Put the AppImage, the icon and the entry into the folders of the user. One backup of the old AppImage stays.
 * @param {string} built @param {string} iconSource @param {string} home
 */
export function installAppImage(built, iconSource, home) {
  const paths = linuxPaths(home)
  fs.chmodSync(built, 0o755)
  const { target, backup } = installApp(built, paths.folder, APPIMAGE)
  fs.mkdirSync(path.dirname(paths.icon), { recursive: true })
  fs.copyFileSync(iconSource, paths.icon)
  fs.mkdirSync(path.dirname(paths.entry), { recursive: true })
  fs.writeFileSync(paths.entry, desktopEntry(target, paths.icon))
  return { target, backup, entry: paths.entry, icon: paths.icon }
}

if (isMain(import.meta.url)) {
  const [built, icon] = process.argv.slice(2)
  if (!built || !icon || !fs.existsSync(built) || !fs.existsSync(icon)) {
    console.error('Usage: node scripts/lib/linux-install.mjs <built AppImage> <icon.png>')
    process.exit(2)
  }
  const done = installAppImage(built, icon, os.homedir())
  console.log(`TARGET=${done.target}\nBACKUP=${done.backup}\nENTRY=${done.entry}`)
}
