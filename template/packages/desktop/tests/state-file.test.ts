import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { defaultState, loadState, parseState, saveState, STATE_VERSION, type WindowState } from '../src/main/state-file'

const folders: string[] = []
afterEach(() => {
  for (const folder of folders.splice(0)) rmSync(folder, { recursive: true, force: true })
})

function stateFile(text?: string): string {
  const folder = mkdtempSync(path.join(os.tmpdir(), 'x-starter-state-'))
  folders.push(folder)
  const file = path.join(folder, 'window-state.json')
  if (text !== undefined) writeFileSync(file, text)
  return file
}

const kept: WindowState = { version: 1, width: 900, height: 600, x: 40, y: -20, color: '#09090b' }
const quiet = () => undefined

describe('window state file', () => {
  it('starts at version 1', () => {
    expect(STATE_VERSION).toBe(1)
    expect(defaultState().version).toBe(1)
  })

  it('gives the defaults for a missing file and creates no file', () => {
    const file = stateFile()
    expect(loadState(file, quiet)).toEqual(defaultState())
    expect(existsSync(file)).toBe(false)
  })

  it('keeps size, position and theme color', () => {
    const file = stateFile()
    saveState(file, kept)
    expect(loadState(file, quiet)).toEqual(kept)
    expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual(kept)
    expect(existsSync(`${file}.tmp`)).toBe(false)
  })

  it('converts an older file with no version', () => {
    const file = stateFile(JSON.stringify({ width: 900, height: 600, x: 40, y: -20, color: '#09090b' }))
    expect(loadState(file, quiet)).toEqual(kept)
    expect(parseState('{"version":0,"color":"#09090b"}')).toEqual({ ...defaultState(), color: '#09090b' })
  })

  it('converts a file of an unknown version', () => {
    for (const version of [7, '1', null]) {
      expect(parseState(JSON.stringify({ ...kept, version, extra: true })), String(version)).toEqual(kept)
    }
  })

  it('gives the default for each wrong field and keeps the other fields', () => {
    const state = parseState(JSON.stringify({ version: 1, width: 10, height: 700, x: 1.5, y: 20, color: 'url(file)' }))
    expect(state).toEqual({ ...defaultState(), height: 700 })
    // A position needs both numbers.
    expect(parseState('{"x":10}')).toEqual(defaultState())
  })

  it('gives the defaults for a broken file and keeps that file', () => {
    for (const text of ['{ "width": 9', '', 'null', '[1]', '"text"']) {
      const file = stateFile(text)
      expect(loadState(file, quiet), text).toEqual(defaultState())
      expect(existsSync(file)).toBe(false)
      expect(readFileSync(`${file}.broken`, 'utf8')).toBe(text)
    }
  })

  it('never replaces an earlier broken file', () => {
    const file = stateFile('first')
    loadState(file, quiet)
    writeFileSync(file, 'second')
    loadState(file, quiet)
    writeFileSync(file, 'third')
    const warnings: string[] = []
    loadState(file, (line) => warnings.push(line))
    expect(['.broken', '.broken-2', '.broken-3'].map((end) => readFileSync(file + end, 'utf8'))).toEqual(['first', 'second', 'third'])
    expect(warnings).toEqual(['The window state was broken. It is kept as window-state.json.broken-3.'])
  })
})
