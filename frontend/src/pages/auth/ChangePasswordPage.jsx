import { useState } from 'react'
import { ArrowLeft, KeyRound } from 'lucide-react'
import toast from 'react-hot-toast'
import { useNavigate } from 'react-router-dom'
import { authApi } from '../../api'
import { Button, Input, ThemeToggle } from '../../components'
import { useDocumentTitle } from '../../hooks/useDocumentTitle'
import { useAuthStore } from '../../store/authStore'
import { parseApiError } from '../../utils/apiErrors'
import { getHomeRouteForRole, getPortalConfig } from '../../utils/roleRouting'

export function ChangePasswordPage() {
  useDocumentTitle('Change Password')
  const navigate = useNavigate()
  const { activePortal, user, cafe } = useAuthStore()

  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [formError, setFormError] = useState('')
  const [fieldErrors, setFieldErrors] = useState({})

  const handleBack = () => {
    const portalHome = getPortalConfig(activePortal)?.homeRoute
    navigate(portalHome || getHomeRouteForRole(user?.role, cafe))
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    setFormError('')
    const nextErrors = {}
    if (!currentPassword) nextErrors.current_password = 'Current password is required'
    if (!newPassword || newPassword.length < 6) {
      nextErrors.new_password = 'New password must be at least 6 characters'
    }
    if (newPassword !== confirmPassword) {
      nextErrors.confirm_password = 'Passwords do not match'
    }
    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors)
      return
    }

    setFieldErrors({})
    setSubmitting(true)

    try {
      await authApi.changePassword({
        current_password: currentPassword,
        new_password: newPassword,
      })
      toast.success('Password updated successfully')
      setCurrentPassword('')
      setNewPassword('')
      setConfirmPassword('')
      handleBack()
    } catch (err) {
      const parsed = parseApiError(err, 'Unable to change password')
      setFormError(parsed.message)
      setFieldErrors(parsed.fieldErrors)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#fcf9f4] dark:bg-[#16100c] text-[#27160c] dark:text-[#f6efe4]">
      <header className="flex items-center justify-between px-6 py-4 max-w-4xl w-full mx-auto">
        <Button
          variant="outline"
          size="sm"
          onClick={handleBack}
          leftIcon={<ArrowLeft className="h-4 w-4" />}
        >
          Back to Portal
        </Button>
        <ThemeToggle />
      </header>

      <main className="flex-1 flex items-center justify-center px-4 py-8">
        <div className="w-full max-w-md rounded-2xl border border-[#e5d5c1] dark:border-[#433227] bg-white dark:bg-[#221913] p-6 sm:p-8 shadow-lg">
          <div className="mb-6">
            <div className="inline-flex items-center gap-2 rounded-full bg-[#f6efe4] dark:bg-[#2d2119] px-3 py-1 text-xs font-semibold text-[#9c4a11] dark:text-[#fdba74]">
              <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
              Account Security
            </div>
            <h1 className="mt-3 text-2xl font-bold tracking-tight">Change Password</h1>
            <p className="mt-1 text-sm text-[#6d472c] dark:text-[#d6c2b0]">
              Signed in as {user?.email}
            </p>
          </div>

          {formError && (
            <div
              role="alert"
              className="mb-4 rounded-xl border border-[#fca5a5] bg-[#fef2f2] dark:border-[#7f1d1d] dark:bg-[#3c1518] px-4 py-3 text-sm font-medium text-[#991b1b] dark:text-[#fca5a5]"
            >
              {formError}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4" noValidate>
            <Input
              label="Current Password"
              type="password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              error={fieldErrors.current_password}
              required
            />
            <Input
              label="New Password"
              type="password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="Minimum 6 characters"
              error={fieldErrors.new_password}
              required
            />
            <Input
              label="Confirm New Password"
              type="password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              error={fieldErrors.confirm_password}
              required
            />

            <div className="flex items-center justify-end gap-2 pt-2">
              <Button variant="ghost" onClick={handleBack}>
                Cancel
              </Button>
              <Button type="submit" loading={submitting}>
                Update Password
              </Button>
            </div>
          </form>
        </div>
      </main>
    </div>
  )
}
