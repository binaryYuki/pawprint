import { cva, type VariantProps } from 'class-variance-authority'
import type { ComponentProps } from 'react'
import { cn } from '@/lib/utils'

const badgeVariants = cva(
  'inline-flex items-center rounded-md border px-1.5 py-0.5 text-xs font-medium whitespace-nowrap',
  {
    variants: {
      tone: {
        neutral: 'border-slate-6 bg-slate-3 text-slate-11',
        green: 'border-green-6 bg-green-3 text-green-11',
        amber: 'border-amber-6 bg-amber-3 text-amber-11',
        red: 'border-red-6 bg-red-3 text-red-11',
        violet: 'border-violet-6 bg-violet-3 text-violet-11',
      },
    },
    defaultVariants: { tone: 'neutral' },
  },
)

export function Badge({
  className,
  tone,
  ...props
}: ComponentProps<'span'> & VariantProps<typeof badgeVariants>) {
  return <span className={cn(badgeVariants({ tone }), className)} {...props} />
}
