import { useSyncExternalStore } from 'react'

/** What the user picked; `system` follows the device. */
export type Theme = 'system' | 'light' | 'dark'

const KEY = 'theme'
const media = matchMedia('(prefers-color-scheme: dark)')
const listeners = new Set<() => void>()

function read(): Theme {
  try {
    const saved = localStorage.getItem(KEY)
    return saved === 'light' || saved === 'dark' ? saved : 'system'
  } catch {
    return 'system'
  }
}

let current = read()

/** Puts the choice on <html>; the boot script in index.html does the same
 *  before first paint. */
function apply() {
  const dark = current === 'system' ? media.matches : current === 'dark'
  document.documentElement.classList.toggle('dark', dark)
}

export function setTheme(theme: Theme) {
  current = theme
  try {
    if (theme === 'system') localStorage.removeItem(KEY)
    else localStorage.setItem(KEY, theme)
  } catch {
    // Private mode: the choice lasts for this page only.
  }
  apply()
  listeners.forEach((l) => l())
}

media.addEventListener('change', apply)
// Another tab changed it.
addEventListener('storage', (e) => {
  if (e.key !== KEY) return
  current = read()
  apply()
  listeners.forEach((l) => l())
})

export function useTheme() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => current,
  )
}
