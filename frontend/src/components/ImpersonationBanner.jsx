import { ArrowLeft, ShieldAlert } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { Button } from './ui/Button'
import { useAuthStore } from '../store/authStore'

export function ImpersonationBanner() {
  const navigate = useNavigate()
  const { isImpersonating, cafe, user, exitImpersonation } = useAuthStore()

  if (!isImpersonating) return null

  const handleExit = () => {
    const hasSuperAdmin = exitImpersonation()
    navigate(hasSuperAdmin ? '/superadmin/cafes' : '/superadmin/login', { replace: true })
  }

  return (
    <div
      role="status"
      className="no-print flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-card)] border border-[#fde68a] bg-[#fef3c7] dark:bg-[#33240c] dark:border-[#78350f] px-4 py-2.5 text-sm text-[#92400e] dark:text-[#fcd34d]"
    >
      <div className="flex items-center gap-2 min-w-0">
        <ShieldAlert className="h-4 w-4 shrink-0" aria-hidden="true" />
        <p className="font-semibold truncate">
          Viewing as {cafe?.name || user?.email || 'Cafe Owner'} (temporary support session)
        </p>
      </div>
      <Button
        size="sm"
        variant="secondary"
        leftIcon={<ArrowLeft className="h-3.5 w-3.5" />}
        onClick={handleExit}
      >
        Exit
      </Button>
    </div>
  )
}
