import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { colorTokens, contrast, MIN_CONTRAST, TEXT_PAIRS, THEMES, themeTokens } from './tokens.ts'

// The tests read the real style file. There is no copy of the tokens to keep in step.
const css = readFileSync(new URL('../style.css', import.meta.url), 'utf8')
const tokens = themeTokens(css)

describe('theme tokens (guideline 5)', () => {
  it('reads tokens from each theme block', () => {
    for (const theme of THEMES) expect(colorTokens(tokens[theme]).size).toBeGreaterThan(5)
  })

  it('gives each theme every token of the Light theme, and no other token', () => {
    const light = [...tokens.light.keys()].sort()
    for (const theme of THEMES) expect([...tokens[theme].keys()].sort(), theme).toEqual(light)
  })

  it('gives each token of the text pairs a color in each theme', () => {
    for (const theme of THEMES) {
      const colors = colorTokens(tokens[theme])
      for (const [text, surface] of TEXT_PAIRS) {
        expect(colors.has(text), `${theme} ${text}`).toBe(true)
        expect(colors.has(surface), `${theme} ${surface}`).toBe(true)
      }
    }
  })
})

describe('contrast (guideline 5)', () => {
  it('measures black on white as 21 to 1', () => {
    expect(contrast('#000000', '#ffffff')).toBeCloseTo(21, 5)
    expect(contrast('#ffffff', '#000000')).toBeCloseTo(21, 5)
    expect(contrast('#777777', '#777777')).toBeCloseTo(1, 5)
  })

  it('keeps each text and surface pair at 4.5 to 1 or more in each theme', () => {
    const low: string[] = []
    for (const theme of THEMES) {
      const colors = colorTokens(tokens[theme])
      for (const [text, surface] of TEXT_PAIRS) {
        const ratio = contrast(colors.get(text) ?? '#000000', colors.get(surface) ?? '#000000')
        if (ratio < MIN_CONTRAST) low.push(`${theme}: ${text} on ${surface} is ${ratio.toFixed(2)}`)
      }
    }
    expect(low).toEqual([])
  })
})
