import type { ComponentProps } from 'react'
import { cn } from '@/lib/utils'

/** An inline message: `error` for something that went wrong, else a note. */
export function Alert({
  tone = 'note',
  className,
  ...props
}: ComponentProps<'p'> & { tone?: 'note' | 'error' }) {
  return (
    <p
      role={tone === 'error' ? 'alert' : 'status'}
      className={cn(
        'rounded-md border px-3 py-2 text-sm',
        tone === 'error' ? 'border-red-6 bg-red-3 text-red-11' : 'border-slate-6 bg-slate-3 text-slate-12',
        className,
      )}
      {...props}
    />
  )
}
