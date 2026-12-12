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
      <div className="rounded-2xl border border-[#e5d5c1] dark:border-[#433227] bg-white dark:bg-[#221913] p-4 space-y-3">
        {Array.from({ length: 5 }).map((_, i) => (
          <Skeleton key={i} className="h-12 w-full rounded-xl" />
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
    <div className="rounded-2xl border border-[#e5d5c1] dark:border-[#433227] bg-white dark:bg-[#221913] overflow-hidden shadow-xs">
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-[#e5d5c1] dark:border-[#433227] bg-[#f6efe4] dark:bg-[#2a1f18]">
              {columns.map((col) => (
                <th
                  key={col.key}
                  className={`px-4 py-3 text-xs font-bold uppercase tracking-wider text-[#6d472c] dark:text-[#d6c2b0] whitespace-nowrap ${
                    col.headerClassName || ''
                  }`}
                >
                  {col.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-[#efe5d8] dark:divide-[#362820]">
            {rows.map((row, idx) => (
              <tr
                key={rowKey(row, idx)}
                onClick={onRowClick ? () => onRowClick(row) : undefined}
                className={`${
                  onRowClick
                    ? 'cursor-pointer hover:bg-[#fcf9f4] dark:hover:bg-[#2a1f18]/80'
                    : ''
                } transition-colors`}
              >
                {columns.map((col) => (
                  <td
                    key={col.key}
                    className={`px-4 py-3 text-sm text-[#27160c] dark:text-[#f6efe4] ${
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
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-t border-[#e5d5c1] dark:border-[#433227] bg-[#fcf9f4] dark:bg-[#1b130e]">
          <p className="text-xs text-[#6d472c] dark:text-[#d6c2b0]">
            Showing <span className="font-semibold">{pagination.offset + 1}</span>–
            <span className="font-semibold">
              {Math.min(pagination.offset + rows.length, pagination.total)}
            </span>{' '}
            of <span className="font-semibold">{pagination.total}</span>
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
            <span className="text-xs font-medium text-[#553520] dark:text-[#d6c2b0]">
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
