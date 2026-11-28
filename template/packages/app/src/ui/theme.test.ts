import { describe, expect, it } from 'vitest'
import { clampUiScale, shownTheme, themeChoice, uiScaleText } from './theme.ts'

describe('theme and UI scale (guideline 5)', () => {
  it('keeps the UI scale from 80% to 150% in steps of 10%', () => {
    expect(clampUiScale(0.5)).toBe(0.8)
    expect(clampUiScale(2)).toBe(1.5)
    expect(clampUiScale(1.23)).toBe(1.2)
    expect(clampUiScale(Number.NaN)).toBe(1)
    expect(clampUiScale('big')).toBe(1)
    expect(uiScaleText(1.3)).toBe('130%')
  })

  it('reads only Light, Dark and System', () => {
    expect(themeChoice('dark')).toBe('dark')
    expect(themeChoice('light')).toBe('light')
    expect(themeChoice('sepia')).toBe('system')
    expect(themeChoice(null)).toBe('system')
  })

  it('follows the device with System', () => {
    expect(shownTheme('system', true)).toBe('dark')
    expect(shownTheme('system', false)).toBe('light')
    expect(shownTheme('light', true)).toBe('light')
  })
})
