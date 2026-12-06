import { Check, Copy } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { cn } from '@/lib/utils'
import { Button } from './ui/button'
import { Tooltip } from './ui/tooltip'

/** Writes text to the clipboard; false when the browser refuses. */
async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    // The Clipboard API needs a secure context and a focused page; the old
    // command still works over plain HTTP.
    const area = document.createElement('textarea')
    area.value = text
    area.readOnly = true
    area.className = 'fixed opacity-0'
    document.body.append(area)
    area.select()
    let ok = false
    try {
      ok = document.execCommand('copy')
    } catch {
      // stays false
    }
    area.remove()
    return ok
  }
}

type CopyState = 'idle' | 'copied' | 'failed'

/** Copies on demand and reports the outcome for a moment. */
function useCopy(text: string) {
  const [state, setState] = useState<CopyState>('idle')
  const timer = useRef<number>(undefined)
  useEffect(() => () => clearTimeout(timer.current), [])

  const copy = async () => {
    setState((await copyText(text)) ? 'copied' : 'failed')
    clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setState('idle'), 1200)
  }
  return [state, copy] as const
}

const said = { idle: '', copied: '已复制', failed: '复制失败' } as const

/** Text that copies itself when clicked, confirming in place. */
export function CopyText({
  text,
  display,
  className,
}: {
  text: string
  /** What to show instead of the text, such as a masked form of it. */
  display?: string
  className?: string
}) {
  const [state, copy] = useCopy(text)
  return (
    <Tooltip content={display ? '点击复制完整内容' : '点击复制 ' + text}>
      <button
        type="button"
        onClick={(e) => {
          // Not a click on whatever row or card this sits in.
          e.stopPropagation()
          void copy()
        }}
        className={cn(
          'block max-w-full cursor-copy truncate rounded text-left transition-colors',
          state === 'idle' && 'hover:text-slate-12',
          state === 'copied' && 'text-green-11',
          state === 'failed' && 'text-red-11',
          className,
        )}
      >
        {state === 'idle' ? (display ?? text) : said[state]}
        <span role="status" className="sr-only">
          {said[state]}
        </span>
      </button>
    </Tooltip>
  )
}

/** A small button that copies `text`. */
export function CopyButton({ text, className }: { text: string; className?: string }) {
  const [state, copy] = useCopy(text)
  return (
    <Button size="sm" onClick={copy} className={className}>
      {state === 'copied' ? <Check className="text-green-11" /> : <Copy />}
      <span role="status">{state === 'idle' ? '复制' : said[state]}</span>
    </Button>
  )
}
