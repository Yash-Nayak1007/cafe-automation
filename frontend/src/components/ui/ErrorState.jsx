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
      className={`rounded-2xl border border-[#fca5a5] dark:border-[#7f1d1d] bg-[#fef2f2] dark:bg-[#2c1215] px-6 py-8 text-center ${className}`}
    >
      <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-[#fee2e2] dark:bg-[#3c1518] text-[#b91c1c] dark:text-[#fca5a5]">
        <AlertCircle className="h-6 w-6" aria-hidden="true" />
      </div>
      <h3 className="text-base font-bold text-[#7f1d1d] dark:text-[#fecaca]">{title}</h3>
      <p className="mx-auto mt-1 max-w-md text-sm text-[#991b1b] dark:text-[#fca5a5]">{message}</p>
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
