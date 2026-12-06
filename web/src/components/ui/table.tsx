import type { ComponentProps } from 'react'
import { cn } from '@/lib/utils'

/** A fixed-layout table that scrolls sideways when the page is narrow. */
export function Table({ className, ...props }: ComponentProps<'table'>) {
  return (
    // `relative` keeps absolutely positioned cell content (screen-reader text)
    // inside the scroller, so it cannot widen the page.
    // Long tables scroll inside their card, under a header that stays put.
    <div className="relative max-h-[32rem] overflow-auto">
      <table className={cn('w-full table-fixed text-left text-sm', className)} {...props} />
    </div>
  )
}

export function Th({ className, ...props }: ComponentProps<'th'>) {
  return (
    <th
      scope="col"
      className={cn('sticky top-0 z-10 border-y border-slate-6 bg-slate-2 px-4 py-2 text-xs font-medium text-slate-11 dark:bg-slate-3', className)}
      {...props}
    />
  )
}

export function Tr({ className, ...props }: ComponentProps<'tr'>) {
  return (
    <tr
      className={cn('border-b border-slate-6 transition-colors last:border-b-0 hover:bg-slate-2 dark:hover:bg-slate-3', className)}
      {...props}
    />
  )
}

export function Td({ className, ...props }: ComponentProps<'td'>) {
  return <td className={cn('px-4 py-2', className)} {...props} />
}
