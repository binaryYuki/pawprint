import { Check, ChevronDown } from 'lucide-react'
import { Select as Primitive } from 'radix-ui'
import type { ComponentProps } from 'react'
import { cn } from '@/lib/utils'

const field =
  'h-9 rounded-md border border-slate-7 bg-surface px-3 shadow-xs text-sm text-slate-12 transition-colors placeholder:text-slate-10 hover:border-slate-8 focus-visible:border-blue-8 focus-visible:outline-1 focus-visible:outline-offset-0'

export function Input({ className, ...props }: ComponentProps<'input'>) {
  return <input className={cn(field, className)} {...props} />
}

/** A select that submits with its form under `name`. */
export function Select({
  name,
  defaultValue,
  options,
  'aria-label': ariaLabel,
  className,
}: {
  name: string
  defaultValue: string
  options: { value: string; label: string }[]
  'aria-label'?: string
  className?: string
}) {
  return (
    <Primitive.Root name={name} defaultValue={defaultValue}>
      <Primitive.Trigger
        aria-label={ariaLabel}
        className={cn(field, 'inline-flex items-center justify-between gap-2', className)}
      >
        <Primitive.Value />
        <Primitive.Icon>
          <ChevronDown className="size-4 text-slate-11" />
        </Primitive.Icon>
      </Primitive.Trigger>
      <Primitive.Portal>
        <Primitive.Content
          position="popper"
          sideOffset={4}
          className="z-50 min-w-(--radix-select-trigger-width) animate-fade rounded-md border border-slate-6 bg-surface p-1 shadow-lg"
        >
          <Primitive.Viewport>
            {options.map((o) => (
              <Primitive.Item
                key={o.value}
                value={o.value}
                className="flex cursor-default items-center justify-between gap-3 rounded px-2 py-1.5 text-sm outline-none select-none data-highlighted:bg-slate-4"
              >
                <Primitive.ItemText>{o.label}</Primitive.ItemText>
                <Primitive.ItemIndicator>
                  <Check className="size-3.5 text-blue-11" />
                </Primitive.ItemIndicator>
              </Primitive.Item>
            ))}
          </Primitive.Viewport>
        </Primitive.Content>
      </Primitive.Portal>
    </Primitive.Root>
  )
}
