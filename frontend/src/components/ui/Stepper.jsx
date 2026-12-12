import { Check } from 'lucide-react'

export function Stepper({ steps, currentStepKey, cancelled = false }) {
  const currentIdx = steps.findIndex((s) => s.key === currentStepKey)

  if (cancelled) {
    return (
      <div className="rounded-xl border border-[#fca5a5] bg-[#fee2e2] dark:border-[#7f1d1d] dark:bg-[#3c1518] px-4 py-3 text-sm font-semibold text-[#991b1b] dark:text-[#fca5a5]">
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
                    ? 'bg-[#9c4a11] dark:bg-[#b85d19]'
                    : 'bg-[#ebdcca] dark:bg-[#433227]'
                }`}
              />
            )}
            <div
              className={`relative z-10 flex h-8 w-8 items-center justify-center rounded-full border-2 text-xs font-bold transition-colors ${
                reached
                  ? 'bg-[#9c4a11] border-[#9c4a11] text-white dark:bg-[#b85d19] dark:border-[#b85d19]'
                  : 'bg-white border-[#dbc2a3] text-[#6d472c] dark:bg-[#221913] dark:border-[#554032] dark:text-[#d6c2b0]'
              } ${isActive ? 'ring-4 ring-[#b85d19]/25' : ''}`}
            >
              {isDone && !isActive ? <Check className="h-4 w-4" /> : idx + 1}
            </div>
            <span
              className={`mt-2 text-xs text-center font-semibold ${
                reached
                  ? 'text-[#27160c] dark:text-[#f6efe4]'
                  : 'text-[#845a3a] dark:text-[#9f7958]'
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
