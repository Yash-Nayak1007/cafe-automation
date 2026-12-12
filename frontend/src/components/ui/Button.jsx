import { Loader2 } from 'lucide-react'

const VARIANT_CLASSES = {
  primary:
    'bg-[#9c4a11] hover:bg-[#7c390d] text-white shadow-sm border border-transparent dark:bg-[#b85d19] dark:hover:bg-[#9c4a11]',
  secondary:
    'bg-[#f6efe4] hover:bg-[#ebdcca] text-[#27160c] border border-[#dbc2a3] dark:bg-[#2d2119] dark:hover:bg-[#3d2d23] dark:text-[#f6efe4] dark:border-[#554032]',
  outline:
    'bg-transparent hover:bg-[#f6efe4] text-[#553520] border border-[#bc9e82] dark:hover:bg-[#2d2119] dark:text-[#ebdcca] dark:border-[#6d472c]',
  ghost:
    'bg-transparent hover:bg-[#f6efe4] text-[#553520] border border-transparent dark:hover:bg-[#2d2119] dark:text-[#ebdcca]',
  danger:
    'bg-[#b91c1c] hover:bg-[#991b1b] text-white border border-transparent shadow-sm',
  success:
    'bg-[#15803d] hover:bg-[#166534] text-white border border-transparent shadow-sm',
}

const SIZE_CLASSES = {
  sm: 'px-3 py-1.5 text-xs rounded-lg min-h-[34px]',
  md: 'px-4 py-2 text-sm rounded-xl min-h-[42px]',
  lg: 'px-5 py-3 text-base rounded-xl min-h-[48px]',
  icon: 'p-2 rounded-xl min-h-[40px] min-w-[40px]',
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
