import { Check } from 'lucide-react'

export function Stepper({ steps, currentStepKey, cancelled = false }) {
  const currentIdx = steps.findIndex((s) => s.key === currentStepKey)

  if (cancelled) {
    return (
      <div className="rounded-[var(--radius-control)] border border-[#fecaca] bg-[#fee2e2] dark:border-[#7f1d1d] dark:bg-[#3b1518] px-4 py-3 text-sm font-semibold text-[#b91c1c] dark:text-[#fca5a5]">
        Order Cancelled — This order is no longer active.
      </div>
    )
  }

  return (
    <ol className="flex items-center justify-between w-full gap-1 sm:gap-2" aria-label="Order progress">
      {steps.map((step, idx) => {
        const isDone = idx < currentIdx || (idx === steps.length - 1 && currentIdx === steps.length - 1)
        const isActive = idx === currentIdx
        const reached = idx <= currentIdx

        return (
          <li key={step.key} className="flex-1 flex flex-col items-center relative">
            {idx > 0 && (
              <div
                aria-hidden="true"
                className={`absolute top-4 right-1/2 w-full h-1 -translate-y-1/2 ${
                  idx <= currentIdx
                    ? 'bg-[var(--bb-primary)]'
                    : 'bg-[var(--surface-border)]'
                }`}
              />
            )}
            <div
              className={`relative z-10 flex h-8 w-8 items-center justify-center rounded-full border-2 text-xs font-bold transition-colors ${
                reached
                  ? 'bg-[var(--bb-primary)] border-[var(--bb-primary)] text-white'
                  : 'bg-[var(--surface-card)] border-[var(--surface-border-strong)] text-[var(--text-secondary)]'
              } ${isActive ? 'ring-4 ring-[#2a9d9f]/25' : ''}`}
            >
              {isDone && !isActive ? <Check className="h-4 w-4" /> : idx + 1}
            </div>
            <span
              className={`mt-2 text-xs text-center font-semibold ${
                reached ? 'text-[var(--text-primary)]' : 'text-[var(--text-muted)]'
              }`}
            >
              {step.label}
            </span>
          </li>
        )
      })}
    </ol>
  )
}
