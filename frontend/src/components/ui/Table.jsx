import { ChevronLeft, ChevronRight } from 'lucide-react'
import { Button } from './Button'
import { Skeleton } from './Skeleton'

export function Table({
  columns,
  rows,
  rowKey = (row, idx) => row.id ?? idx,
  loading = false,
  emptyState = null,
  onRowClick,
  pagination,
}) {
  if (loading) {
    return (
      <div className="rounded-[var(--radius-card)] border border-[var(--surface-border)] bg-[var(--surface-card)] p-4 space-y-3 shadow-[var(--shadow-card)]">
        {Array.from({ length: 5 }).map((_, i) => (
          <Skeleton key={i} className="h-12 w-full rounded-[10px]" />
        ))}
      </div>
    )
  }

  if (!rows || rows.length === 0) {
    return emptyState
  }

  const totalPages = pagination
    ? Math.max(1, Math.ceil((pagination.total || 0) / (pagination.limit || 20)))
    : 1
  const currentPage = pagination
    ? Math.floor((pagination.offset || 0) / (pagination.limit || 20)) + 1
    : 1

  return (
    <div className="rounded-[var(--radius-card)] border border-[var(--surface-border)] bg-[var(--surface-card)] overflow-hidden shadow-[var(--shadow-card)]">
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-[var(--surface-border)] bg-[var(--surface-bg)]">
              {columns.map((col) => (
                <th
                  key={col.key}
                  className={`px-4 py-3 text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)] whitespace-nowrap ${
                    col.headerClassName || ''
                  }`}
                >
                  {col.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--surface-border)]">
            {rows.map((row, idx) => (
              <tr
                key={rowKey(row, idx)}
                onClick={onRowClick ? () => onRowClick(row) : undefined}
                className={`${
                  onRowClick ? 'cursor-pointer hover:bg-[var(--surface-bg)]' : ''
                } transition-colors`}
              >
                {columns.map((col) => (
                  <td
                    key={col.key}
                    className={`px-4 py-3 text-sm text-[var(--text-primary)] ${
                      col.cellClassName || ''
                    }`}
                  >
                    {col.render ? col.render(row) : row[col.key]}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {pagination && pagination.total > pagination.limit && (
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-t border-[var(--surface-border)] bg-[var(--surface-bg)]">
          <p className="text-xs text-[var(--text-secondary)]">
            Showing <span className="font-semibold text-[var(--text-primary)]">{pagination.offset + 1}</span>–
            <span className="font-semibold text-[var(--text-primary)]">
              {Math.min(pagination.offset + rows.length, pagination.total)}
            </span>{' '}
            of <span className="font-semibold text-[var(--text-primary)]">{pagination.total}</span>
          </p>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={pagination.offset <= 0}
              onClick={() =>
                pagination.onPageChange(Math.max(0, pagination.offset - pagination.limit))
              }
              leftIcon={<ChevronLeft className="h-4 w-4" />}
            >
              Prev
            </Button>
            <span className="text-xs font-medium text-[var(--text-secondary)]">
              Page {currentPage} of {totalPages}
            </span>
            <Button
              variant="outline"
              size="sm"
              disabled={pagination.offset + pagination.limit >= pagination.total}
              onClick={() => pagination.onPageChange(pagination.offset + pagination.limit)}
              rightIcon={<ChevronRight className="h-4 w-4" />}
            >
              Next
            </Button>
          </div>
        </div>
      )}
    </div>
  )
}
