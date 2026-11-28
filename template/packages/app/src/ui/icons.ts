// The inline SVG icon set. Copied from x-habit packages/app/src/ui/icons.ts, only the icons that X Starter uses.
// One path per icon, drawn with the stroke in the current text color.

const circle = (x: number, y: number, r: number): string => `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`

const PATHS: Record<string, string> = {
  cog: circle(12, 12, 3) + 'M10 3h4l.6 2.5 2 .9L19 5l2 3.5-1.8 1.8.2 2.4L22 14l-2 3.5-2.5-.7-2 1.4L15 21h-4l-.7-2.5-2.2-.9L6 19l-2-3.5 1.8-1.8-.2-2.4L3 10l2-3.5 2.5.7 2-1.4z',
  undo: 'M9 15L4 10l5-5M4 10h11a5 5 0 0 1 0 10h-3',
  plus: 'M12 5v14M5 12h14',
  more: circle(5, 12, 1) + circle(12, 12, 1) + circle(19, 12, 1),
  trash: 'M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3',
  edit: 'M4 20l4.5-1L19 8.5 15.5 5 5 15.5z',
  tick: 'M4.5 12.5l5 5 10-11',
  x: 'M6 6l12 12M18 6L6 18',
}

export const ICON_NAMES = Object.keys(PATHS)

// The icon button. The label is the hover tip and the accessible name (guideline 5).
// tone: ac (accent), neg (red, delete), amb (amber, revert). No tone: plain.
export interface IbOpts {
  tone?: 'ac' | 'neg' | 'amb'
  id?: string
  testid?: string
  disabled?: boolean
  type?: 'button' | 'submit'
  value?: string
}

export function ibtn(act: string, icon: string, label: string, o: IbOpts = {}): string {
  const attrs = [
    `type="${o.type ?? 'button'}"`,
    `class="ib${o.tone ? ` t-${o.tone}` : ''}"`,
    act ? `data-act="${act}"` : '',
    o.id !== undefined ? `data-id="${esc(o.id)}"` : '',
    o.testid ? `data-testid="${o.testid}"` : '',
    o.value !== undefined ? `value="${esc(o.value)}"` : '',
    `title="${esc(label)}"`,
    `aria-label="${esc(label)}"`,
    o.disabled ? 'disabled' : '',
  ].filter(Boolean).join(' ')
  return `<button ${attrs}>${ic(icon, 16)}</button>`
}

export function ic(name: string, size = 20): string {
  const d = PATHS[name]
  if (d === undefined) throw new Error(`No icon named "${name}"`)
  // WHY rem: the icons follow the UI scale like the text.
  const rem = `${size / 16}rem`
  return `<svg class="ic" viewBox="0 0 24 24" style="width:${rem};height:${rem}" aria-hidden="true"><path d="${d}"/></svg>`
}

export function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c)
}
