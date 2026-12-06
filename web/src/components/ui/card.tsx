import type { ComponentProps } from 'react'
import { cn } from '@/lib/utils'

export function Card({ className, ...props }: ComponentProps<'div'>) {
  return <div className={cn('rounded-xl border border-slate-6 bg-surface shadow-xs', className)} {...props} />
}

/** The quiet heading of a card. */
export function CardTitle({ className, ...props }: ComponentProps<'h3'>) {
  return <h3 className={cn('text-sm font-medium text-slate-11', className)} {...props} />
}

/** A card holding one headline number. */
export function Stat({
  label,
  hint,
  className,
  children,
  ...props
}: ComponentProps<'div'> & { label: React.ReactNode; hint?: React.ReactNode }) {
  return (
    <Card className={cn('p-4', className)} {...props}>
      <CardTitle>{label}</CardTitle>
      <div className="mt-2 text-[1.7rem] leading-9 font-semibold tracking-tight">{children}</div>
      {hint ? <div className="mt-1 text-xs text-slate-10">{hint}</div> : null}
    </Card>
  )
}

/** What a section shows when it has nothing to show. */
export function Empty({ className, ...props }: ComponentProps<'div'>) {
  return (
    <div
      className={cn('rounded-xl border border-dashed border-slate-7 px-6 py-10 text-center text-sm text-slate-11', className)}
      {...props}
    />
  )
}
