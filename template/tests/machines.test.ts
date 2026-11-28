import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { checkDir, ROOT } from '../scripts/lib/check-lib.mjs'
import { loadMachines } from '../scripts/lib/machines.mjs'

const good = { hubHost: 'hub-box.local', macs: ['laptop'], linux: [], lanInterface: 'lan0' }

function write(data: unknown) {
  const file = path.join(checkDir('machines'), 'machines.json')
  fs.writeFileSync(file, typeof data === 'string' ? data : JSON.stringify(data))
  return file
}

describe('machines file', () => {
  it('names the missing file and the example file', () => {
    const file = path.join(checkDir('machines'), 'machines.json')
    expect(() => loadMachines(file)).toThrow(`${file} is missing. Copy machines.example.json to machines.json`)
  })

  it('names a missing field', () => {
    const { lanInterface: _, ...rest } = good
    expect(() => loadMachines(write(rest))).toThrow('no text in the field "lanInterface"')
    expect(() => loadMachines(write({ ...good, linux: undefined }))).toThrow('no list in the field "linux"')
  })

  it('refuses bad JSON', () => {
    expect(() => loadMachines(write('{ hubHost'))).toThrow(/is not valid JSON/)
  })

  it('refuses the placeholders of the example file', () => {
    expect(() => loadMachines(path.join(ROOT, 'machines.example.json'))).toThrow(/still holds the placeholder <hub-host>\.local in the field "hubHost"/)
  })

  it('loads a good file', () => {
    expect(loadMachines(write(good))).toEqual(good)
  })
})
