// @ts-check
// The helpers of scripts/install-hub-service.sh:
//   node scripts/lib/hub-service.mjs port <config.ts>
//   node scripts/lib/hub-service.mjs plist <template> <label> <node> <tsx file> <repo> <log>
import fs from 'node:fs'
import { pathToFileURL } from 'node:url'
import { isMain } from './bundle-install.mjs'
import { readHubPorts } from './mac-phases.mjs'

/** @param {string} value */
const xml = (value) => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')

/**
 * Fill each __NAME__ of the template. A name with no value is an error.
 * @param {string} template @param {Record<string, string>} values
 */
export function renderPlist(template, values) {
  return template.replace(/__([A-Z]+)__/g, (_, name) => {
    const value = values[name]
    if (!value) throw new Error(`the plist template has no value for __${name}__`)
    return xml(value)
  })
}

if (isMain(import.meta.url)) {
  const [command, file = '', LABEL = '', NODE = '', tsx = '', REPO = '', LOG = ''] = process.argv.slice(2)
  if (command === 'port') console.log(readHubPorts(fs.readFileSync(file, 'utf8')).http)
  else if (command === 'plist') process.stdout.write(renderPlist(fs.readFileSync(file, 'utf8'), { LABEL, NODE, TSX: tsx && pathToFileURL(tsx).href, REPO, LOG }))
  else {
    console.error('Usage: node scripts/lib/hub-service.mjs port|plist ...')
    process.exit(2)
  }
}
