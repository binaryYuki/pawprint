import { Link } from '@tanstack/react-router'
import { LogOut, Monitor, Moon, Sun } from 'lucide-react'
import type { ReactNode } from 'react'
import { setTheme, useTheme, type Theme } from '@/lib/theme'
import { cn } from '@/lib/utils'
import { Button } from './ui/button'
import { Tooltip } from './ui/tooltip'

export function Logo({ className }: { className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className={cn('size-6', className)}>
      <rect width="24" height="24" rx="6" className="fill-blue-9" />
      <path d="M7 16v-3M12 16V8M17 16v-5" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" />
    </svg>
  )
}

const THEMES: { value: Theme; label: string; icon: typeof Sun }[] = [
  { value: 'light', label: '浅色', icon: Sun },
  { value: 'dark', label: '深色', icon: Moon },
  { value: 'system', label: '跟随系统', icon: Monitor },
]

function ThemeToggle() {
  const theme = useTheme()
  return (
    <div role="radiogroup" aria-label="主题" className="flex rounded-full border border-slate-6 bg-slate-3 p-0.5">
      {THEMES.map(({ value, label, icon: Icon }) => (
        <Tooltip key={value} content={label} side="bottom">
          <button
            type="button"
            role="radio"
            aria-checked={theme === value}
            aria-label={label}
            onClick={() => setTheme(value)}
            className={cn(
              'grid size-6 place-items-center rounded-full text-slate-10 transition-colors hover:text-slate-12',
              theme === value && 'bg-surface text-slate-12 shadow-sm',
            )}
          >
            <Icon className="size-3.5" />
          </button>
        </Tooltip>
      ))}
    </div>
  )
}

/** The signed-in user and the way out; nothing when sign-in is off. */
function UserMenu({ user }: { user: string | undefined }) {
  if (!user) return null
  return (
    <form method="post" action="/auth/logout" className="flex shrink-0 items-center gap-1 text-sm text-slate-11">
      <span className="hidden max-w-56 truncate sm:inline" title={user}>
        {user}
      </span>
      <Tooltip content="退出登录" side="bottom">
        <Button type="submit" variant="ghost" size="icon" aria-label="退出登录">
          <LogOut />
        </Button>
      </Tooltip>
    </form>
  )
}

/** The frame of every page: a bar that stays put, then the content. `crumb`
 *  names where we are beneath the home link. */
export function Page({
  user,
  crumb,
  children,
}: {
  user?: string
  crumb?: ReactNode
  children: ReactNode
}) {
  return (
    <>
      <header className="sticky top-0 z-30 border-b border-slate-6 bg-canvas/80 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-6xl items-center gap-3 px-5">
          <Link to="/" className="flex shrink-0 items-center gap-2 rounded font-semibold tracking-tight">
            <Logo />
            ReportD
          </Link>
          {crumb ? (
            <>
              <span aria-hidden="true" className="text-slate-8">
                /
              </span>
              <div className="flex min-w-0 items-center gap-2">{crumb}</div>
            </>
          ) : null}
          <div className="ml-auto flex shrink-0 items-center gap-3">
            <ThemeToggle />
            <UserMenu user={user} />
          </div>
        </div>
      </header>
      <div className="mx-auto max-w-6xl px-5 py-8 sm:py-10">{children}</div>
    </>
  )
}

/** A titled block of a page, with an optional note opposite the title. `id`
 *  makes it a target of the in-page navigation. */
export function Section({
  id,
  title,
  note,
  children,
}: {
  id?: string
  title: string
  note?: ReactNode
  children: ReactNode
}) {
  return (
    <section id={id} aria-label={title} className="scroll-mt-32">
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-x-4">
        <h2 className="text-base font-semibold">{title}</h2>
        {note ? <p className="text-xs text-slate-10">{note}</p> : null}
      </div>
      {children}
    </section>
  )
}

/** Placeholder blocks while a section's data loads. */
export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden="true" className={cn('animate-pulse rounded-xl bg-slate-3', className ?? 'h-24')} />
}
