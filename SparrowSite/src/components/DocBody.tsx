import Markdown from 'react-markdown'
import remarkBreaks from 'remark-breaks'
import remarkGfm from 'remark-gfm'
import { markdownRedacted } from '../lib/docs'

/** Stable pseudo-random bar width so a redaction keeps its size between renders. */
function barWidth(seed: string) {
  let h = 0
  for (const c of seed) h = (h * 31 + c.charCodeAt(0)) | 0
  return 4 + (Math.abs(h) % 9)
}

/**
 * Markdown document body with redaction. Hidden spans ([[X]]) render as black bars.
 * Spans visible at the reader's tier render highlighted, with who else can see them.
 */
export function DocBody({ body }: { body: string }) {
  let n = 0
  return (
    <div className="prose-doc">
      <Markdown
        remarkPlugins={[remarkGfm, remarkBreaks]}
        components={{
          code({ children, className }) {
            const text = String(children)
            if (!className && text === '⟦X⟧') {
              const w = barWidth(`${n++}`)
              return (
                <span
                  className="inline-block align-middle bg-ink h-[1.05em] mx-[1px] select-none"
                  style={{ width: `${w}ch` }}
                  title="Redacted above your clearance"
                  aria-label="Redacted"
                  role="img"
                />
              )
            }
            const w = !className && text.match(/^⟦D\|([\s\S]*)⟧$/)
            if (w) {
              return (
                <span
                  className="inline-block align-baseline bg-ink text-panel font-mono text-[10.5px] leading-[1.5] px-1.5 mx-[1px] uppercase tracking-[0.06em] select-none"
                  title="Withheld at declassification"
                >
                  {w[1]}
                </span>
              )
            }
            const m = !className && text.match(/^⟦R:([a-z]+)\|([\s\S]*)⟧$/)
            if (m) {
              return (
                <mark
                  className="bg-seal/25 text-seal-ink px-[2px] border-b border-dotted border-seal-ink/60"
                  title={`Redacted for readers below ${m[1].toUpperCase()}`}
                >
                  {m[2]}
                </mark>
              )
            }
            return <code className={className}>{children}</code>
          },
        }}
      >
        {markdownRedacted(body)}
      </Markdown>
    </div>
  )
}
