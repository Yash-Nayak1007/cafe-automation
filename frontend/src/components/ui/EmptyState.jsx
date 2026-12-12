import { Coffee } from 'lucide-react'

export function EmptyState({
  icon: Icon = Coffee,
  title = 'Nothing here yet',
  description,
  action,
  className = '',
}) {
  return (
    <div
      className={`rounded-2xl border border-dashed border-[#dbc2a3] dark:border-[#433227] bg-white/70 dark:bg-[#221913]/70 px-6 py-12 text-center ${className}`}
    >
      <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-[#f6efe4] dark:bg-[#2d2119] text-[#9c4a11] dark:text-[#fdba74]">
        <Icon className="h-6 w-6" aria-hidden="true" />
      </div>
      <h3 className="text-base font-bold text-[#27160c] dark:text-[#f6efe4]">{title}</h3>
      {description && (
        <p className="mx-auto mt-1 max-w-md text-sm text-[#6d472c] dark:text-[#d6c2b0]">
          {description}
        </p>
      )}
      {action && <div className="mt-5 flex justify-center">{action}</div>}
    </div>
  )
}
