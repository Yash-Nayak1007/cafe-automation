export function StatCard({
  label,
  value,
  subtext,
  icon: Icon,
  tone = 'default',
  className = '',
}) {
  const iconBg =
    tone === 'accent'
      ? 'bg-[#ffedd5] text-[#9c4a11] dark:bg-[#3d210d] dark:text-[#fdba74]'
      : tone === 'success'
        ? 'bg-[#dcfce7] text-[#15803d] dark:bg-[#143522] dark:text-[#86efac]'
        : tone === 'warning'
          ? 'bg-[#fef3c7] text-[#b45309] dark:bg-[#3a280c] dark:text-[#fcd34d]'
          : 'bg-[#f6efe4] text-[#6d472c] dark:bg-[#2d2119] dark:text-[#dbc2a3]'

  return (
    <div
      className={`rounded-2xl border border-[#e5d5c1] dark:border-[#433227] bg-white dark:bg-[#221913] p-4 sm:p-5 shadow-xs ${className}`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-wider text-[#845a3a] dark:text-[#bc9e82]">
            {label}
          </p>
          <p className="mt-1.5 text-2xl font-bold text-[#27160c] dark:text-[#f6efe4] truncate">
            {value}
          </p>
          {subtext && (
            <p className="mt-1 text-xs text-[#6d472c] dark:text-[#d6c2b0]">{subtext}</p>
          )}
        </div>
        {Icon && (
          <div className={`rounded-xl p-2.5 shrink-0 ${iconBg}`}>
            <Icon className="h-5 w-5" aria-hidden="true" />
          </div>
        )}
      </div>
    </div>
  )
}
