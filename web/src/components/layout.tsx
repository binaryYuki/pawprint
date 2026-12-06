import type { ReactNode } from 'react'
import { Button } from './ui/button'

/** The signed-in user and the way out; nothing when sign-in is off. */
export function UserMenu({ user }: { user: string | undefined }) {
  if (!user) return null
  return (
    <form method="post" action="/auth/logout" className="flex shrink-0 items-center gap-3 text-sm text-slate-11">
      <span className="hidden max-w-64 truncate sm:inline" title={user}>
        {user}
      </span>
      <Button type="submit">退出</Button>
    </form>
  )
}

export function Page({ children }: { children: ReactNode }) {
  return <div className="mx-auto max-w-5xl px-5 py-10 sm:py-14">{children}</div>
}

/** A titled block of a page, with an optional note opposite the title. */
export function Section({
  title,
  note,
  children,
}: {
  title: string
  note?: ReactNode
  children: ReactNode
}) {
  return (
    <section aria-label={title}>
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-x-4">
        <h2 className="text-lg font-semibold">{title}</h2>
        {note ? <p className="text-sm text-slate-10">{note}</p> : null}
      </div>
      {children}
    </section>
  )
}

/** Placeholder blocks while a section's data loads. */
export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden="true" className={'animate-pulse rounded-xl bg-slate-3 ' + (className ?? 'h-24')} />
}
