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
      className={`rounded-[var(--radius-card)] border border-dashed border-[var(--surface-border-strong)] bg-[var(--surface-card)] px-6 py-10 text-center ${className}`}
    >
      <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-[var(--bb-primary-soft)] text-[var(--bb-primary)]">
        <Icon className="h-6 w-6" aria-hidden="true" />
      </div>
      <h3 className="text-base font-bold text-[var(--text-primary)]">{title}</h3>
      {description && (
        <p className="mx-auto mt-1 max-w-md text-sm text-[var(--text-secondary)]">
          {description}
        </p>
      )}
      {action && <div className="mt-5 flex justify-center">{action}</div>}
    </div>
  )
}
