const TONE_CLASSES = {
  neutral:
    'bg-[#ebe1d8] text-[#3d2415] border-[#d6c2b0] dark:bg-[#35271f] dark:text-[#ebdcca] dark:border-[#554032]',
  success:
    'bg-[#dcfce7] text-[#166534] border-[#86efac] dark:bg-[#143522] dark:text-[#86efac] dark:border-[#166534]',
  warning:
    'bg-[#fef3c7] text-[#92400e] border-[#fcd34d] dark:bg-[#3a280c] dark:text-[#fcd34d] dark:border-[#78350f]',
  danger:
    'bg-[#fee2e2] text-[#991b1b] border-[#fca5a5] dark:bg-[#3c1518] dark:text-[#fca5a5] dark:border-[#7f1d1d]',
  info:
    'bg-[#dbeafe] text-[#1e40af] border-[#93c5fd] dark:bg-[#162742] dark:text-[#93c5fd] dark:border-[#1e3a8a]',
  accent:
    'bg-[#ffedd5] text-[#9a3412] border-[#fdba74] dark:bg-[#3d210d] dark:text-[#fdba74] dark:border-[#9a3412]',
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
