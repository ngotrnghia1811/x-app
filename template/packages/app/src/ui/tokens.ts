// Pure helpers for the theme tests: read the token blocks of style.css and measure contrast.
// The contrast math is WCAG 2 (pattern of x-pdf packages/editor/src/app/themes.ts).

export const THEMES = ['light', 'dark'] as const
export type ThemeName = (typeof THEMES)[number]

// The selector of each theme block in src/style.css. `:root` is the Light theme.
const SELECTORS: Record<ThemeName, string> = { light: ':root', dark: ':root[data-theme="dark"]' }

// Text tokens on surface tokens. Each pair must reach 4.5:1 in each theme (guideline 5).
export const TEXT_PAIRS: ReadonlyArray<readonly [text: string, surface: string]> = [
  ...['--tx', '--mu', '--ac', '--neg'].flatMap((text) => ['--bg', '--sf', '--sf2'].map((surface) => [text, surface] as const)),
  ['--acx', '--ac'],
  ['--bg', '--tx'],
]
export const MIN_CONTRAST = 4.5

// The custom properties of each theme block, in the order of the file.
export function themeTokens(css: string): Record<ThemeName, Map<string, string>> {
  const plain = css.replace(/\/\*[\s\S]*?\*\//g, '')
  const out = {} as Record<ThemeName, Map<string, string>>
  for (const theme of THEMES) {
    const tokens = new Map<string, string>()
    // WHY the exact selector before "{": `:root { --ctl }` and `:root[data-theme="dark"]` are other blocks.
    for (const block of blocksOf(plain, SELECTORS[theme])) {
      for (const match of block.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) tokens.set(match[1] as string, (match[2] as string).trim())
    }
    out[theme] = tokens
  }
  return out
}

// The body of each block whose selector is exactly `selector`.
function blocksOf(css: string, selector: string): string[] {
  const bodies: string[] = []
  for (const match of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if ((match[1] as string).trim() === selector) bodies.push(match[2] as string)
  }
  return bodies
}

// The color tokens: the tokens that hold one #rrggbb value.
export function colorTokens(tokens: Map<string, string>): Map<string, string> {
  return new Map([...tokens].filter(([, value]) => /^#[0-9a-f]{6}$/i.test(value)))
}

export function luminance(hex: string): number {
  const channel = (start: number): number => {
    const value = parseInt(hex.slice(start, start + 2), 16) / 255
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5)
}

export function contrast(a: string, b: string): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number]
  return (light + 0.05) / (dark + 0.05)
}
