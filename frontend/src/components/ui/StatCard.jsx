import { MoreVertical } from 'lucide-react'

const ICON_TONE_CLASSES = {
  accent: 'bg-[var(--bb-primary-soft)] text-[var(--bb-primary)]',
  success: 'bg-[#dcfce7] text-[#16a34a] dark:bg-[#123321] dark:text-[#86efac]',
  warning: 'bg-[#fef3c7] text-[#d97706] dark:bg-[#33240c] dark:text-[#fcd34d]',
  info: 'bg-[#e0f2fe] text-[#0284c7] dark:bg-[#12293d] dark:text-[#7dd3fc]',
  default: 'bg-[var(--bb-primary-soft)] text-[var(--bb-primary)]',
}

export function StatCard({
  label,
  value,
  subtext,
  subValue,
  icon: Icon,
  tone = 'accent',
  trendTone = 'neutral',
  className = '',
}) {
  const resolvedSub = subtext ?? subValue
  const iconBg = ICON_TONE_CLASSES[tone] || ICON_TONE_CLASSES.accent
  const subColor =
    trendTone === 'positive'
      ? 'text-[#059669] dark:text-[#6ee7b7]'
      : 'text-[var(--text-secondary)]'

  return (
    <div
      className={`rounded-[var(--radius-card)] border border-[var(--surface-border)] bg-[var(--surface-card)] p-4 sm:p-5 shadow-[var(--shadow-card)] ${className}`}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          {Icon && (
            <div
              className={`flex h-9 w-9 items-center justify-center rounded-full shrink-0 ${iconBg}`}
            >
              <Icon className="h-4 w-4" aria-hidden="true" />
            </div>
          )}
          <p className="text-xs sm:text-sm font-medium text-[var(--text-secondary)] truncate">
            {label}
          </p>
        </div>
        <MoreVertical
          className="h-4 w-4 text-[var(--text-muted)] shrink-0 opacity-60"
          aria-hidden="true"
        />
      </div>

      <p className="mt-3 text-2xl font-bold tracking-tight text-[var(--text-primary)] tabular-nums truncate">
        {value}
      </p>

      {resolvedSub && (
        <p className={`mt-1.5 text-xs font-medium truncate ${subColor}`}>{resolvedSub}</p>
      )}
    </div>
  )
}
