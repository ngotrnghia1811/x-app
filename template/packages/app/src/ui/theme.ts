// Theme and UI scale. Adapted from x-habit packages/app/src/ui/theme.ts and x-pdf ui-scale.ts.
// The theme is one attribute on <html>. The UI scale sets the root font size, so every rem size follows it.
// WHY no CSS zoom: zoom changes pointer coordinates (guideline 5).

export type ThemeChoice = 'light' | 'dark' | 'system'
export const THEME_CHOICES: ReadonlyArray<readonly [ThemeChoice, string]> = [
  ['light', 'Light'],
  ['dark', 'Dark'],
  ['system', 'System'],
]

export const UI_SCALE_MIN = 0.8
export const UI_SCALE_MAX = 1.5
export const UI_SCALE_STEP = 0.1
export const BASE_FONT_PX = 16

const THEME_KEY = 'x-starter.theme'
const SCALE_KEY = 'x-starter.ui-scale'
const DARK_QUERY = '(prefers-color-scheme: dark)'

export function clampUiScale(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 1
  const stepped = Math.round(value / UI_SCALE_STEP) * UI_SCALE_STEP
  return Math.round(Math.min(UI_SCALE_MAX, Math.max(UI_SCALE_MIN, stepped)) * 100) / 100
}

export function uiScaleText(scale: number): string {
  return `${Math.round(scale * 100)}%`
}

export function themeChoice(value: unknown): ThemeChoice {
  return value === 'light' || value === 'dark' ? value : 'system'
}

// The theme that the page shows. System follows the setting of the device.
export function shownTheme(choice: ThemeChoice, deviceDark: boolean): 'light' | 'dark' {
  return choice === 'system' ? (deviceDark ? 'dark' : 'light') : choice
}

// The look of this device. The choice stays in localStorage. It does not sync to other devices.
export class Look {
  choice: ThemeChoice
  scale: number
  private readonly query = window.matchMedia(DARK_QUERY)

  constructor() {
    this.choice = themeChoice(localStorage.getItem(THEME_KEY))
    this.scale = clampUiScale(Number(localStorage.getItem(SCALE_KEY) ?? 1))
    this.query.addEventListener('change', () => this.paint())
    this.paint()
  }

  setTheme(choice: ThemeChoice): void {
    this.choice = choice
    localStorage.setItem(THEME_KEY, choice)
    this.paint()
  }

  setScale(value: number): void {
    this.scale = clampUiScale(value)
    localStorage.setItem(SCALE_KEY, String(this.scale))
    this.paint()
  }

  private paint(): void {
    const root = document.documentElement
    const theme = shownTheme(this.choice, this.query.matches)
    root.dataset.theme = theme
    root.style.colorScheme = theme
    root.style.fontSize = `${BASE_FONT_PX * this.scale}px`
    const color = getComputedStyle(root).getPropertyValue('--ac').trim()
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', color)
  }
}
