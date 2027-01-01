import { useId } from 'react'

const BASE_INPUT_CLASSES =
  'w-full rounded-[var(--radius-control)] border bg-[var(--surface-card)] px-3.5 py-2 text-sm text-[var(--text-primary)] placeholder-[var(--text-muted)] transition-colors disabled:opacity-60 disabled:cursor-not-allowed'

export function FormField({
  label,
  required = false,
  error,
  hint,
  htmlFor,
  children,
  className = '',
}) {
  return (
    <div className={`space-y-1.5 ${className}`}>
      {label && (
        <label
          htmlFor={htmlFor}
          className="block text-xs sm:text-sm font-semibold text-[var(--text-primary)]"
        >
          {label}
          {required && <span className="ml-1 text-[#dc2626]" aria-hidden="true">*</span>}
        </label>
      )}
      {children}
      {error ? (
        <p className="text-xs font-medium text-[#dc2626] dark:text-[#fca5a5]" role="alert">
          {error}
        </p>
      ) : (
        hint && <p className="text-xs text-[var(--text-secondary)]">{hint}</p>
      )}
    </div>
  )
}

export function Input({
  label,
  required,
  error,
  hint,
  id,
  className = '',
  containerClassName = '',
  ...props
}) {
  const autoId = useId()
  const inputId = id || autoId
  const borderClass = error
    ? 'border-[#dc2626] dark:border-[#f87171]'
    : 'border-[var(--surface-border-strong)] focus:border-[var(--bb-primary)]'

  return (
    <FormField
      label={label}
      required={required}
      error={error}
      hint={hint}
      htmlFor={inputId}
      className={containerClassName}
    >
      <input
        id={inputId}
        aria-invalid={Boolean(error)}
        className={`${BASE_INPUT_CLASSES} ${borderClass} min-h-[40px] ${className}`}
        {...props}
      />
    </FormField>
  )
}

export function Select({
  label,
  required,
  error,
  hint,
  id,
  children,
  className = '',
  containerClassName = '',
  ...props
}) {
  const autoId = useId()
  const selectId = id || autoId
  const borderClass = error
    ? 'border-[#dc2626] dark:border-[#f87171]'
    : 'border-[var(--surface-border-strong)] focus:border-[var(--bb-primary)]'

  return (
    <FormField
      label={label}
      required={required}
      error={error}
      hint={hint}
      htmlFor={selectId}
      className={containerClassName}
    >
      <select
        id={selectId}
        aria-invalid={Boolean(error)}
        className={`${BASE_INPUT_CLASSES} ${borderClass} min-h-[40px] ${className}`}
        {...props}
      >
        {children}
      </select>
    </FormField>
  )
}

export function Textarea({
  label,
  required,
  error,
  hint,
  id,
  rows = 3,
  className = '',
  containerClassName = '',
  ...props
}) {
  const autoId = useId()
  const areaId = id || autoId
  const borderClass = error
    ? 'border-[#dc2626] dark:border-[#f87171]'
    : 'border-[var(--surface-border-strong)] focus:border-[var(--bb-primary)]'

  return (
    <FormField
      label={label}
      required={required}
      error={error}
      hint={hint}
      htmlFor={areaId}
      className={containerClassName}
    >
      <textarea
        id={areaId}
        rows={rows}
        aria-invalid={Boolean(error)}
        className={`${BASE_INPUT_CLASSES} ${borderClass} ${className}`}
        {...props}
      />
    </FormField>
  )
}
