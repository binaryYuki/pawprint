import { cva, type VariantProps } from 'class-variance-authority'
import { Slot } from 'radix-ui'
import type { ComponentProps } from 'react'
import { cn } from '@/lib/utils'

const buttonVariants = cva(
  'inline-flex shrink-0 items-center justify-center gap-2 rounded-md text-sm font-medium whitespace-nowrap transition-colors disabled:cursor-not-allowed disabled:opacity-50 [&_svg]:size-4 [&_svg]:shrink-0',
  {
    variants: {
      variant: {
        neutral: 'border border-slate-7 bg-surface text-slate-12 shadow-xs hover:border-slate-8 hover:bg-slate-3',
        primary: 'bg-blue-9 text-white shadow-xs hover:bg-blue-10',
        ghost: 'text-slate-11 hover:bg-slate-4 hover:text-slate-12',
        warn: 'border border-amber-7 text-amber-11 hover:bg-amber-3',
        danger: 'border border-red-7 text-red-11 hover:bg-red-3',
        dangerSolid: 'bg-red-9 text-white hover:bg-red-10',
      },
      size: {
        md: 'h-8 px-3',
        lg: 'h-9 px-4',
        sm: 'h-7 px-2 text-xs',
        icon: 'size-7',
      },
    },
    defaultVariants: { variant: 'neutral', size: 'md' },
  },
)

type ButtonProps = ComponentProps<'button'> &
  VariantProps<typeof buttonVariants> & {
    /** Render the child element with the button's look instead of a <button>. */
    asChild?: boolean
  }

export function Button({ className, variant, size, asChild, ...props }: ButtonProps) {
  const Comp = asChild ? Slot.Root : 'button'
  return <Comp className={cn(buttonVariants({ variant, size }), className)} {...props} />
}
