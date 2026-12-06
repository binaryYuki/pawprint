import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

/** A row of mutually exclusive choices, one of which is always picked. */
export function Segmented<T extends string>({
  value,
  onChange,
  options,
  label,
  className,
}: {
  value: T
  onChange: (value: T) => void
  options: { value: T; label: ReactNode }[]
  /** Accessible name of the group. */
  label: string
  className?: string
}) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className={cn('inline-flex rounded-lg border border-slate-6 bg-slate-3 p-0.5', className)}
    >
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          onClick={() => onChange(o.value)}
          className={cn(
            'rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap text-slate-11 transition-colors hover:text-slate-12',
            o.value === value && 'bg-surface text-slate-12 shadow-sm',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}
