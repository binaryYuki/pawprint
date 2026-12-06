import { useState } from 'react'
import { formatCount } from '@/lib/format'
import { cn } from '@/lib/utils'
import { Tooltip } from './ui/tooltip'

export interface Column {
  /** What the readout says while this column is hovered. */
  tip: string
  /** Bar height, 0-100. */
  height: number
  /** A CSS colour for the bar; a muted stub when absent. */
  color?: string
}

/**
 * One bar per column. The whole column is the hover target, so a day with a
 * sliver of a bar is as easy to read as a tall one; its tip shows in the
 * readout slot the caller places with `children`.
 */
export function BarChart({
  columns,
  label,
  from,
  children,
}: {
  columns: Column[]
  /** Accessible name of the chart. */
  label: string
  /** Caption under the first column. */
  from: string
  /** Renders the chart's heading row around the live readout. */
  children: (readout: string) => React.ReactNode
}) {
  const [hovered, setHovered] = useState<number | null>(null)
  const readout = hovered === null ? '' : (columns[hovered]?.tip ?? '')
  return (
    <>
      {children(readout)}
      <div
        role="img"
        aria-label={label}
        className="mt-4 flex h-24 gap-px"
        onPointerLeave={() => setHovered(null)}
      >
        {columns.map((c, i) => (
          <div
            key={i}
            onPointerEnter={() => setHovered(i)}
            className="flex h-full flex-1 items-end rounded-sm hover:bg-slate-4"
          >
            <div
              className={cn('w-full rounded-sm', !c.color && 'bg-slate-5')}
              style={{ height: c.height + '%', background: c.color }}
            />
          </div>
        ))}
      </div>
      <div className="mt-1 flex justify-between text-xs text-slate-10">
        <span>{from}</span>
        <span>今天</span>
      </div>
    </>
  )
}

/** Ranked "label ... count" rows, each over a proportional bar. */
export function BarList({
  rows,
  color,
  empty = '没有数据',
}: {
  rows: { label: string; count: number }[]
  /** Tailwind background class of the bars. */
  color: string
  empty?: string
}) {
  if (!rows.length) return <p className="text-sm text-slate-10">{empty}</p>
  const max = Math.max(...rows.map((r) => r.count), 1)
  return (
    <ul className="space-y-2 text-sm">
      {rows.map((r) => (
        <li key={r.label}>
          <div className="flex items-baseline justify-between gap-3">
            <Tooltip content={r.label}>
              <span className="truncate">{r.label}</span>
            </Tooltip>
            <span className="shrink-0 text-slate-11">{formatCount(r.count)}</span>
          </div>
          <div className="mt-1.5 h-1 rounded-full bg-slate-4">
            <div
              className={cn('h-1 rounded-full', color)}
              style={{ width: Math.max(2, (r.count / max) * 100).toFixed(1) + '%' }}
            />
          </div>
        </li>
      ))}
    </ul>
  )
}

/** A line through daily values. With one point there is no line to draw, so
 *  a dot stands in. */
export function Sparkline({ values, color }: { values: number[]; color: string }) {
  const min = Math.min(...values)
  const max = Math.max(...values)
  const y = (v: number) => (max === min ? 15 : 27 - ((v - min) / (max - min)) * 24)
  const x = (i: number) => (values.length === 1 ? 50 : (i / (values.length - 1)) * 100)
  return (
    <svg viewBox="0 0 100 30" preserveAspectRatio="none" aria-hidden="true" className="mt-3 h-8 w-full">
      {values.length === 1 ? (
        <circle cx="50" cy="15" r="2" style={{ fill: color }} />
      ) : values.length > 1 ? (
        <polyline
          points={values.map((v, i) => x(i).toFixed(2) + ',' + y(v).toFixed(2)).join(' ')}
          fill="none"
          strokeWidth="1.5"
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
          style={{ stroke: color }}
        />
      ) : null}
    </svg>
  )
}
