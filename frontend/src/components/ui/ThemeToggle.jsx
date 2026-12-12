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
      className={`inline-flex items-center justify-center rounded-xl border border-[#dbc2a3] dark:border-[#433227] bg-white dark:bg-[#221913] p-2 text-[#553520] dark:text-[#f6efe4] hover:bg-[#f6efe4] dark:hover:bg-[#2d2119] min-h-[40px] min-w-[40px] cursor-pointer ${className}`}
    >
      {isDark ? <Sun className="h-4 w-4 text-[#fbbf24]" /> : <Moon className="h-4 w-4" />}
    </button>
  )
}
