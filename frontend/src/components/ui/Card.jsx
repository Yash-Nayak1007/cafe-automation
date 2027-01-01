export function Card({ children, className = '', padding = 'md', ...props }) {
  const paddingClass =
    padding === 'none'
      ? ''
      : padding === 'sm'
        ? 'p-4'
        : padding === 'lg'
          ? 'p-6'
          : 'p-5'

  return (
    <div
      className={`rounded-[var(--radius-card)] border border-[var(--surface-border)] bg-[var(--surface-card)] shadow-[var(--shadow-card)] ${paddingClass} ${className}`}
      {...props}
    >
      {children}
    </div>
  )
}
