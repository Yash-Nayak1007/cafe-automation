import { useId } from 'react'

const BASE_INPUT_CLASSES =
  'w-full rounded-xl border bg-white dark:bg-[#1a130e] px-3.5 py-2.5 text-sm text-[#27160c] dark:text-[#f6efe4] placeholder-[#9f7958] dark:placeholder-[#845a3a] transition-colors disabled:opacity-60 disabled:cursor-not-allowed'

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
          className="block text-sm font-semibold text-[#3d2415] dark:text-[#ebdcca]"
        >
          {label}
          {required && <span className="ml-1 text-[#b91c1c]" aria-hidden="true">*</span>}
        </label>
      )}
      {children}
      {error ? (
        <p className="text-xs font-medium text-[#b91c1c] dark:text-[#fca5a5]" role="alert">
          {error}
        </p>
      ) : (
        hint && <p className="text-xs text-[#845a3a] dark:text-[#bc9e82]">{hint}</p>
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
    : 'border-[#dbc2a3] dark:border-[#433227] focus:border-[#9c4a11] dark:focus:border-[#b85d19]'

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
        className={`${BASE_INPUT_CLASSES} ${borderClass} min-h-[42px] ${className}`}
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
    : 'border-[#dbc2a3] dark:border-[#433227] focus:border-[#9c4a11] dark:focus:border-[#b85d19]'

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
        className={`${BASE_INPUT_CLASSES} ${borderClass} min-h-[42px] ${className}`}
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
    : 'border-[#dbc2a3] dark:border-[#433227] focus:border-[#9c4a11] dark:focus:border-[#b85d19]'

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
