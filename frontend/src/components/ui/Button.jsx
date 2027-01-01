import { Loader2 } from 'lucide-react'

const VARIANT_CLASSES = {
  primary:
    'bg-[var(--bb-primary)] hover:bg-[var(--bb-primary-hover)] active:bg-[var(--bb-primary-active)] text-white shadow-xs border border-transparent',
  secondary:
    'bg-[var(--surface-muted)] hover:bg-[#e5ecee] dark:hover:bg-[#273338] text-[var(--text-primary)] border border-[var(--surface-border)]',
  outline:
    'bg-[var(--surface-card)] hover:bg-[var(--surface-bg)] text-[var(--text-primary)] border border-[var(--surface-border-strong)]',
  ghost:
    'bg-transparent hover:bg-[var(--surface-muted)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] border border-transparent',
  danger:
    'bg-[#dc2626] hover:bg-[#b91c1c] text-white border border-transparent shadow-xs',
  success:
    'bg-[#16a34a] hover:bg-[#15803d] text-white border border-transparent shadow-xs',
}

const SIZE_CLASSES = {
  sm: 'px-3 py-1.5 text-xs rounded-[10px] min-h-[34px]',
  md: 'px-4 py-2 text-sm rounded-[10px] min-h-[40px]',
  lg: 'px-5 py-2.5 text-sm sm:text-base rounded-[10px] min-h-[46px]',
  icon: 'p-2 rounded-[10px] min-h-[40px] min-w-[40px]',
}

export function Button({
  children,
  variant = 'primary',
  size = 'md',
  loading = false,
  disabled = false,
  type = 'button',
  className = '',
  leftIcon,
  rightIcon,
  ...props
}) {
  const isDisabled = disabled || loading

  return (
    <button
      type={type}
      disabled={isDisabled}
      className={`inline-flex items-center justify-center gap-2 font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer ${
        VARIANT_CLASSES[variant] || VARIANT_CLASSES.primary
      } ${SIZE_CLASSES[size] || SIZE_CLASSES.md} ${className}`}
      {...props}
    >
      {loading ? <Loader2 className="h-4 w-4 animate-spin shrink-0" aria-hidden="true" /> : leftIcon}
      {children}
      {!loading && rightIcon}
    </button>
  )
}
