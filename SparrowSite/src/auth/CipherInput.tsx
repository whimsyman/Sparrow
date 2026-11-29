import { useEffect, useRef } from 'react'

interface Props {
  value: string
  onChange(v: string): void
  onComplete?(v: string): void
  disabled?: boolean
  autoFocus?: boolean
}

/** Six-digit TOTP entry. Submits itself when the sixth digit lands. */
export function CipherInput({ value, onChange, onComplete, disabled, autoFocus = true }: Props) {
  const ref = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (autoFocus) ref.current?.focus()
  }, [autoFocus])

  return (
    <div className="relative">
      <input
        ref={ref}
        className="field text-center text-[26px] tracking-[0.7em] pl-[0.7em] py-3 tabular-nums"
        inputMode="numeric"
        autoComplete="one-time-code"
        aria-label="Six-digit cipher"
        placeholder="······"
        maxLength={6}
        value={value}
        disabled={disabled}
        onChange={(e) => {
          const v = e.target.value.replace(/\D/g, '').slice(0, 6)
          onChange(v)
          if (v.length === 6) onComplete?.(v)
        }}
      />
    </div>
  )
}
