const TONE_CLASSES = {
  neutral:
    'bg-[#f1f5f6] text-[#334155] border-[#dce3e6] dark:bg-[#1e272b] dark:text-[#cbd5e1] dark:border-[#334147]',
  success:
    'bg-[#dcfce7] text-[#15803d] border-[#bbf7d0] dark:bg-[#123321] dark:text-[#86efac] dark:border-[#166534]',
  warning:
    'bg-[#fef3c7] text-[#b45309] border-[#fde68a] dark:bg-[#33240c] dark:text-[#fcd34d] dark:border-[#78350f]',
  danger:
    'bg-[#fee2e2] text-[#b91c1c] border-[#fecaca] dark:bg-[#3b1518] dark:text-[#fca5a5] dark:border-[#7f1d1d]',
  info:
    'bg-[#e0f2fe] text-[#0369a1] border-[#bae6fd] dark:bg-[#12293d] dark:text-[#7dd3fc] dark:border-[#1e40af]',
  accent:
    'bg-[var(--bb-primary-soft)] text-[var(--bb-primary-active)] border-[var(--bb-primary-border)] dark:text-[#6bd0d2]',
}

export function Badge({ children, tone = 'neutral', className = '', dot = false }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold tracking-tight ${
        TONE_CLASSES[tone] || TONE_CLASSES.neutral
      } ${className}`}
    >
      {dot && <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden="true" />}
      {children}
    </span>
  )
}
