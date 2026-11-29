import { useEffect, useState } from 'react'
import { dtg } from '../../lib/format'

export function ZuluClock() {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 1000)
    return () => clearInterval(t)
  }, [])
  return (
    <time className="font-mono text-[11.5px] text-ink-2 tabular-nums" dateTime={now.toISOString()}>
      {dtg(now)}
    </time>
  )
}
