import { readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

// The hub imports no code of packages/app (guideline 4.2).
// WHY: x-habit imported app code into its hub. Each change of that code then needed a hub restart.

const SRC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'src')
const APP = path.resolve(SRC, '..', '..', 'app')

// The import specifiers of a source text: static imports, exports from, and import().
export function specifiers(source: string): string[] {
  const found: string[] = []
  const pattern = /(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s+)['"]([^'"]+)['"]/g
  for (let match = pattern.exec(source); match; match = pattern.exec(source)) found.push(match[1] as string)
  return found
}

// The specifiers of one file that reach into packages/app.
export function appImports(file: string, source: string): string[] {
  return specifiers(source).filter((specifier) => {
    if (specifier === '@x-starter/app' || specifier.startsWith('@x-starter/app/')) return true
    if (!specifier.startsWith('.')) return false
    const target = path.resolve(path.dirname(file), specifier)
    return target === APP || target.startsWith(APP + path.sep)
  })
}

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name)
    return entry.isDirectory() ? sourceFiles(full) : entry.name.endsWith('.ts') ? [full] : []
  })
}

describe('hub imports no app code', () => {
  it('finds an import of the app in a sample', () => {
    const file = path.join(SRC, 'sample.ts')
    expect(appImports(file, `import { x } from '../../app/src/data/doc'`)).toEqual(['../../app/src/data/doc'])
    expect(appImports(file, `export * from "../../app/src/a"`)).toEqual(['../../app/src/a'])
    expect(appImports(file, `const m = await import('../../app/src/a')`)).toEqual(['../../app/src/a'])
    expect(appImports(file, `import '@x-starter/app/src/a'`)).toEqual(['@x-starter/app/src/a'])
    expect(appImports(file, `import { ROOM_NAME } from './room-name'\nimport ws from 'ws'`)).toEqual([])
  })

  it('has no import of packages/app in any file of src', () => {
    const files = sourceFiles(SRC)
    expect(files.length).toBeGreaterThan(10)
    const hits = files.flatMap((file) => appImports(file, readFileSync(file, 'utf8')).map((specifier) => `${path.relative(SRC, file)}: ${specifier}`))
    expect(hits).toEqual([])
  })

  it('lists no app package in package.json', () => {
    const pkg = JSON.parse(readFileSync(path.join(SRC, '..', 'package.json'), 'utf8')) as { dependencies?: Record<string, string> }
    expect(Object.keys(pkg.dependencies ?? {}).filter((name) => name.startsWith('@x-starter/'))).toEqual([])
  })
})
