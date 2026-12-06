import {
  createSortedRowModel,
  rowSortingFeature,
  sortFn_alphanumeric,
  sortFn_basic,
  tableFeatures,
  useTable,
  type ColumnDef,
  type RowData,
} from '@tanstack/react-table'
import { ArrowDown, ArrowUp } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Table, Td, Th, Tr } from './ui/table'

/** What every table on the dashboard can do: sort its rows in the browser. */
export const features = tableFeatures({
  rowSortingFeature,
  sortedRowModel: createSortedRowModel(),
  sortFns: { basic: sortFn_basic, alphanumeric: sortFn_alphanumeric },
})

export type Features = typeof features

/**
 * A sortable table. `data` and `columns` must be stable between renders
 * (module scope or memoised), or the row model is rebuilt every time.
 */
export function DataTable<T extends RowData>({
  data,
  columns,
  widths,
  onRowClick,
  className,
}: {
  data: T[]
  // Cell values differ per column, so the value type is open here.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  columns: ColumnDef<Features, T, any>[]
  /** Tailwind width class per column id; columns without one share the rest. */
  widths?: Record<string, string>
  /** Makes rows clickable (and reachable by keyboard) to open their detail. */
  onRowClick?: (row: T) => void
  className?: string
}) {
  const table = useTable({ features, columns, data })
  return (
    <Table className={className}>
      <thead>
        {table.getHeaderGroups().map((group) => (
          <tr key={group.id}>
            {group.headers.map((header) => {
              const sorted = header.column.getIsSorted()
              return (
                <Th
                  key={header.id}
                  className={widths?.[header.column.id]}
                  aria-sort={sorted === 'asc' ? 'ascending' : sorted === 'desc' ? 'descending' : undefined}
                >
                  {header.column.getCanSort() ? (
                    <button
                      type="button"
                      onClick={header.column.getToggleSortingHandler()}
                      className="-mx-1 inline-flex items-center gap-1 rounded px-1 hover:text-slate-12"
                    >
                      <table.FlexRender header={header} />
                      {sorted === 'asc' ? (
                        <ArrowUp className="size-3" />
                      ) : sorted === 'desc' ? (
                        <ArrowDown className="size-3" />
                      ) : null}
                    </button>
                  ) : (
                    <table.FlexRender header={header} />
                  )}
                </Th>
              )
            })}
          </tr>
        ))}
      </thead>
      <tbody>
        {table.getRowModel().rows.map((row) => (
          <Tr
            key={row.id}
            className={onRowClick && 'cursor-pointer'}
            tabIndex={onRowClick ? 0 : undefined}
            onClick={onRowClick && (() => onRowClick(row.original))}
            onKeyDown={
              onRowClick &&
              ((e) => {
                if (e.key === 'Enter' && e.target === e.currentTarget) onRowClick(row.original)
              })
            }
          >
            {row.getAllCells().map((cell) => (
              <Td key={cell.id} className={cn('truncate')}>
                <table.FlexRender cell={cell} />
              </Td>
            ))}
          </Tr>
        ))}
      </tbody>
    </Table>
  )
}
