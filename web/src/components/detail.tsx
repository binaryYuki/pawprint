import { X } from 'lucide-react'
import { Dialog } from 'radix-ui'
import type { ReactNode } from 'react'
import { CopyButton } from './copy'
import { Button } from './ui/button'

/** Indents JSON for reading; anything that does not parse is shown as is. */
function pretty(json: string) {
  try {
    return JSON.stringify(JSON.parse(json), null, 2)
  } catch {
    return json
  }
}

/**
 * One report in full: its named fields, then the JSON the browser sent.
 * Everything in it is untrusted and rendered as text.
 */
export function Detail({
  title,
  fields,
  blocks,
  onClose,
}: {
  title: string
  /** Label and value; rows with an empty value are left out. */
  fields: [string, ReactNode][]
  /** Longer JSON values, each under its own heading. */
  blocks?: [string, string | undefined][]
  onClose: () => void
}) {
  return (
    <Dialog.Root open onOpenChange={(open) => !open && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 animate-fade bg-black/40 backdrop-blur-[2px] dark:bg-black/60" />
        <Dialog.Content
          aria-describedby={undefined}
          className="fixed top-1/2 left-1/2 z-50 flex max-h-[85vh] w-[min(44rem,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2 animate-fade flex-col rounded-xl border border-slate-6 bg-surface shadow-2xl"
        >
          <div className="flex items-center justify-between gap-3 border-b border-slate-6 px-5 py-3">
            <Dialog.Title className="truncate font-semibold">{title}</Dialog.Title>
            <Dialog.Close asChild>
              <Button variant="ghost" size="icon" aria-label="关闭">
                <X />
              </Button>
            </Dialog.Close>
          </div>
          <div className="space-y-5 overflow-y-auto px-5 py-4 text-sm">
            <dl className="grid grid-cols-[7rem_1fr] gap-x-4 gap-y-2">
              {fields
                .filter(([, value]) => value !== undefined && value !== null && value !== '' && value !== 0)
                .map(([label, value]) => (
                  <div key={label} className="contents">
                    <dt className="text-slate-11">{label}</dt>
                    <dd className="min-w-0 break-all">{value}</dd>
                  </div>
                ))}
            </dl>
            {(blocks ?? []).map(([label, json]) =>
              json ? (
                <div key={label}>
                  <div className="mb-1.5 flex items-center justify-between gap-3">
                    <h3 className="text-sm font-medium text-slate-11">{label}</h3>
                    <CopyButton text={pretty(json)} />
                  </div>
                  <pre className="max-h-72 overflow-auto rounded-md border border-slate-6 bg-canvas p-3 font-mono text-xs leading-relaxed">
                    {pretty(json)}
                  </pre>
                </div>
              ) : null,
            )}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
