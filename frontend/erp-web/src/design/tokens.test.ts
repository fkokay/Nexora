import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const css = readFileSync(resolve(__dirname, 'tokens.css'), 'utf8')

function block(selector: string): Record<string, string> {
  const start = css.indexOf(`${selector} {`)
  expect(start, `${selector} block exists`).toBeGreaterThanOrEqual(0)
  const body = css.slice(css.indexOf('{', start) + 1, css.indexOf('}', start))
  const out: Record<string, string> = {}
  for (const m of body.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) out[m[1]] = m[2].trim()
  return out
}

const light = block(':root')
const dark = block('html[data-theme="dark"]')

const colorTokens = [
  '--nx-ink', '--nx-ink-2', '--nx-primary', '--nx-primary-strong', '--nx-primary-soft',
  '--nx-canvas', '--nx-page-canvas', '--nx-surface', '--nx-line', '--nx-line-soft', '--nx-text', '--nx-muted',
  '--nx-ok', '--nx-ok-bg', '--nx-warn', '--nx-warn-bg', '--nx-bad', '--nx-bad-bg', '--nx-changed',
  '--nx-primary-on-ink', '--nx-primary-hover', '--nx-on-primary', '--nx-table-head',
]
const otherTokens = [
  '--nx-font', '--nx-font-mono', '--nx-radius-control', '--nx-radius-card',
  '--nx-control-h', '--nx-row-h-dense', '--nx-row-h-comfort',
]

function luminance(hex: string): number {
  const n = parseInt(hex.slice(1), 16)
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const c = v / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

describe('design tokens', () => {
  it('each required token is defined in :root', () => {
    for (const t of [...colorTokens, ...otherTokens]) expect(light[t], t).toBeTruthy()
  })

  it('each color token is redefined under html[data-theme="dark"]', () => {
    for (const t of colorTokens) expect(dark[t], t).toBeTruthy()
  })

  it('light values match the spec', () => {
    expect(light).toMatchObject({
      '--nx-primary': '#1f5fd1',
      '--nx-primary-strong': '#1846a3',
      '--nx-primary-soft': '#e8f0fd',
      '--nx-ink': '#0f1b2d',
      '--nx-ink-2': '#1a2a40',
      '--nx-canvas': 'var(--iceblue)',
      '--nx-surface': '#ffffff',
      '--nx-line': '#dfe3e9',
      '--nx-line-soft': '#eef1f4',
      '--nx-text': '#1b2430',
      '--nx-muted': '#667085',
      '--nx-ok': '#13804b',
      '--nx-ok-bg': '#e5f5ec',
      '--nx-warn': '#b45309',
      '--nx-warn-bg': '#fdf1e1',
      '--nx-bad': '#c4321f',
      '--nx-bad-bg': '#fde9e6',
      '--nx-changed': '#e0a100',
      '--nx-font': '"Segoe UI", Inter, system-ui, sans-serif',
      '--nx-control-h': '31px',
      '--nx-row-h-dense': '30px',
      '--nx-row-h-comfort': '38px',
    })
  })

  it('uses the reference white for light page backgrounds without changing secondary surfaces or dark mode', () => {
    expect(light['--primary-bg-subtle']).toBe('var(--nx-primary-soft)')
    expect(light['--white']).toBe('#fff')
    expect(light['--iceblue']).toBe('#f8fafd')
    expect(css).toContain('--iceblue: oklch(from color-mix(in srgb, var(--primary-bg-subtle) 35%, var(--white)) l calc(c * .7) h);')
    expect(light['--nx-page-canvas']).toBe('var(--white)')
    expect(dark['--nx-canvas']).toBe('#0e1520')
    expect(dark['--nx-page-canvas']).toBe('var(--nx-canvas)')
    const workspace = readFileSync(resolve(__dirname, '..', 'module-workspace.css'), 'utf8')
    expect(workspace).toMatch(/\.main-area > \.content\s*\{[^}]*background:\s*var\(--nx-page-canvas\)/)
  })

  it('legacy --erp-* aliases point at --nx tokens', () => {
    const aliases = [
      '--erp-primary', '--erp-accent', '--erp-color-primary', '--erp-bg', '--erp-surface',
      '--erp-border', '--erp-text', '--erp-canvas', '--erp-ink', '--erp-line',
    ]
    for (const a of aliases) {
      const m = css.match(new RegExp(`${a}\\s*:\\s*([^;]+);`))
      expect(m?.[1].trim(), a).toMatch(/^var\(--nx-[\w-]+\)$/)
    }
  })

  it('text-role legacy aliases never resolve to ink, canvas or surface', () => {
    const globalComponents = readFileSync(resolve(__dirname, '..', 'global-components.css'), 'utf8')
    const textRole = [
      '--erp-ink', '--erp-text', '--erp-muted', '--erp-muted-ink', '--erp-faint-ink', '--erp-text-muted',
      '--erp-subtle', '--erp-color-text', '--erp-color-muted', '--erp-workbench-text', '--erp-workbench-muted',
    ]
    const resolveAlias = (source: string, name: string) =>
      source.match(new RegExp(`${name}\\s*:\\s*([^;]+);`))?.[1].trim()
    for (const a of textRole) {
      expect(resolveAlias(css, a), a).toMatch(/^var\(--nx-(text|muted)\)$/)
    }
    for (const a of ['--credit-ink', '--credit-muted']) {
      expect(resolveAlias(globalComponents, a), a).toMatch(/^var\(--nx-(text|muted)\)$/)
    }
  })

  it('--nx-primary-on-ink is readable on --nx-ink in both themes', () => {
    expect(contrast(light['--nx-primary-on-ink'], light['--nx-ink'])).toBeGreaterThanOrEqual(4.5)
    expect(contrast(dark['--nx-primary-on-ink'], dark['--nx-ink'])).toBeGreaterThanOrEqual(4.5)
  })

  it('--nx-on-primary is readable on --nx-primary and --nx-primary-hover in both themes', () => {
    for (const theme of [light, dark]) {
      expect(contrast(theme['--nx-on-primary'], theme['--nx-primary'])).toBeGreaterThanOrEqual(4.5)
      expect(contrast(theme['--nx-on-primary'], theme['--nx-primary-hover'])).toBeGreaterThanOrEqual(4.5)
    }
  })

  it('--nx-primary-hover is a visibly different fill from --nx-primary', () => {
    for (const theme of [light, dark]) {
      expect(theme['--nx-primary-hover']).not.toBe(theme['--nx-primary'])
      expect(contrast(theme['--nx-primary-hover'], theme['--nx-primary'])).toBeGreaterThanOrEqual(1.2)
    }
  })

  it('dark text/surface pairs meet 4.5:1', () => {
    expect(contrast(dark['--nx-text'], dark['--nx-surface'])).toBeGreaterThanOrEqual(4.5)
    expect(contrast(dark['--nx-muted'], dark['--nx-surface'])).toBeGreaterThanOrEqual(4.5)
    expect(contrast(dark['--nx-primary-strong'], dark['--nx-primary-soft'])).toBeGreaterThanOrEqual(4.5)
  })
})
