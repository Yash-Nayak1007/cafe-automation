import { Moon, Sun } from 'lucide-react'
import { useThemeStore } from '../../store/themeStore'

export function ThemeToggle({ className = '' }) {
  const { theme, toggleTheme } = useThemeStore()
  const isDark = theme === 'dark'

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
      title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
      className={`inline-flex items-center justify-center rounded-[var(--radius-control)] border border-[var(--surface-border)] bg-[var(--surface-card)] p-2 text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-muted)] min-h-[38px] min-w-[38px] cursor-pointer ${className}`}
    >
      {isDark ? <Sun className="h-4 w-4 text-[#f59e0b]" /> : <Moon className="h-4 w-4" />}
    </button>
  )
}
