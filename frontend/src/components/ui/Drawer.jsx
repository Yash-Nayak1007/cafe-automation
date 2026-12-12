import { useEffect } from 'react'
import { X } from 'lucide-react'

const WIDTH_CLASSES = {
  sm: 'max-w-sm',
  md: 'max-w-md',
  lg: 'max-w-xl',
  xl: 'max-w-2xl',
}

export function Drawer({
  open,
  onClose,
  title,
  subtitle,
  children,
  footer,
  side = 'right',
  width = 'md',
}) {
  useEffect(() => {
    if (!open) return undefined
    const handleKey = (e) => {
      if (e.key === 'Escape') onClose?.()
    }
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  }, [open, onClose])

  if (!open) return null

  const alignment = side === 'left' ? 'justify-start' : 'justify-end'

  return (
    <div
      className={`fixed inset-0 z-50 flex ${alignment} bg-black/55 backdrop-blur-[2px]`}
      role="dialog"
      aria-modal="true"
      aria-labelledby={title ? 'drawer-title' : undefined}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose?.()
      }}
    >
      <div
        className={`relative w-full ${
          WIDTH_CLASSES[width] || WIDTH_CLASSES.md
        } h-full flex flex-col bg-white dark:bg-[#221913] border-l border-[#e5d5c1] dark:border-[#433227] shadow-2xl`}
      >
        <div className="flex items-start justify-between gap-4 px-5 py-4 border-b border-[#e5d5c1] dark:border-[#433227]">
          <div className="min-w-0">
            {title && (
              <h2
                id="drawer-title"
                className="text-lg font-bold text-[#27160c] dark:text-[#f6efe4] truncate"
              >
                {title}
              </h2>
            )}
            {subtitle && (
              <p className="mt-0.5 text-sm text-[#6d472c] dark:text-[#d6c2b0]">{subtitle}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close drawer"
            className="rounded-lg p-1.5 text-[#6d472c] hover:bg-[#f6efe4] dark:text-[#d6c2b0] dark:hover:bg-[#2d2119] cursor-pointer shrink-0"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4">{children}</div>

        {footer && (
          <div className="px-5 py-4 border-t border-[#e5d5c1] dark:border-[#433227] bg-[#fcf9f4] dark:bg-[#1b130e]">
            {footer}
          </div>
        )}
      </div>
    </div>
  )
}
