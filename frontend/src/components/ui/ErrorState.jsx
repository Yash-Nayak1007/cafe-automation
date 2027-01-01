import { AlertCircle, RefreshCw } from 'lucide-react'
import { Button } from './Button'

export function ErrorState({
  title = 'Unable to load data',
  message = 'An unexpected error occurred.',
  onRetry,
  retryLabel = 'Try Again',
  className = '',
}) {
  return (
    <div
      role="alert"
      className={`rounded-[var(--radius-card)] border border-[#fecaca] dark:border-[#7f1d1d] bg-[#fef2f2] dark:bg-[#2c1215] px-6 py-8 text-center ${className}`}
    >
      <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-[#fee2e2] dark:bg-[#3c1518] text-[#dc2626] dark:text-[#fca5a5]">
        <AlertCircle className="h-6 w-6" aria-hidden="true" />
      </div>
      <h3 className="text-base font-bold text-[#991b1b] dark:text-[#fecaca]">{title}</h3>
      <p className="mx-auto mt-1 max-w-md text-sm text-[#b91c1c] dark:text-[#fca5a5]">{message}</p>
      {onRetry && (
        <div className="mt-4 flex justify-center">
          <Button
            variant="outline"
            size="sm"
            onClick={onRetry}
            leftIcon={<RefreshCw className="h-4 w-4" />}
          >
            {retryLabel}
          </Button>
        </div>
      )}
    </div>
  )
}
