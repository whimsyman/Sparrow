/** A solid bar where content exists but is above the reader's clearance. */
export function Redacted({ chars = 14, label = 'Redacted — above clearance' }: { chars?: number; label?: string }) {
  return (
    <span
      title={label}
      aria-label={label}
      className="inline-block align-middle bg-black h-[1.05em] select-none"
      style={{ width: `${chars * 0.6}em` }}
    />
  )
}
