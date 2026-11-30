// Plain-text layout helpers for terminal output.

export const WIDTH = 78

export function pad(s: string, n: number): string {
  return s.length >= n ? s.slice(0, n) : s + ' '.repeat(n - s.length)
}

export function padStart(s: string, n: number): string {
  return s.length >= n ? s : ' '.repeat(n - s.length) + s
}

/** Fixed-width table. Column widths fit their content (capped). */
export function table(rows: string[][], header?: string[], max = 48): string[] {
  const all = header ? [header, ...rows] : rows
  const cols = Math.max(0, ...all.map((r) => r.length))
  const widths = Array.from({ length: cols }, (_, c) => Math.min(max, Math.max(0, ...all.map((r) => (r[c] ?? '').length))))
  const line = (r: string[]) =>
    r
      .map((cell, c) => (c === r.length - 1 ? cell : pad(cell ?? '', widths[c])))
      .join('  ')
      .trimEnd()
  const out: string[] = []
  if (header) {
    out.push(line(header))
    out.push(widths.map((w) => '─'.repeat(w)).join('  '))
  }
  for (const r of rows) out.push(line(r))
  return out
}

/** Boxed header block, used for document and record headers. */
export function box(lines: string[], width = WIDTH): string[] {
  const inner = width - 4
  return [
    '┌' + '─'.repeat(width - 2) + '┐',
    ...lines.map((l) => '│ ' + pad(l, inner) + ' │'),
    '└' + '─'.repeat(width - 2) + '┘',
  ]
}

export function rule(label = '', width = WIDTH): string {
  if (!label) return '─'.repeat(width)
  const l = `── ${label} `
  return l + '─'.repeat(Math.max(0, width - l.length))
}

/** Word-wrap a paragraph to the terminal width. */
export function wrap(text: string, width = WIDTH): string[] {
  const out: string[] = []
  for (const para of text.split('\n')) {
    if (para.length <= width) {
      out.push(para)
      continue
    }
    const indent = para.match(/^\s*([-*>]\s+|\d+\.\s+)?/)?.[0] ?? ''
    let line = ''
    for (const word of para.split(/\s+/)) {
      if (!word) continue
      if ((line + ' ' + word).trim().length > width) {
        out.push(line)
        line = ' '.repeat(indent.length) + word
      } else line = line ? `${line} ${word}` : word
    }
    if (line) out.push(line)
  }
  return out
}

/** Simple glob: * and ? only, case-insensitive. */
export function glob(pattern: string): RegExp {
  const re = pattern.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.')
  return new RegExp(`^${re}$`, 'i')
}

export function bytes(n: number): string {
  return n < 1024 ? `${n}B` : `${(n / 1024).toFixed(1)}K`
}

const SCRAMBLE = '█▓▒░#%&@$*+=?/\\<>ΞΣΔ0123456789ABCDEF'
export function scramble(s: string, keep: number): string {
  let out = ''
  for (let i = 0; i < s.length; i++) {
    const c = s[i]
    out += i < keep || c === ' ' ? c : SCRAMBLE[Math.floor(Math.random() * SCRAMBLE.length)]
  }
  return out
}
