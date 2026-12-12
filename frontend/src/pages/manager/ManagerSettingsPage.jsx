import { useCallback, useEffect, useState } from 'react'
import { Copy, KeyRound, QrCode, Store } from 'lucide-react'
import toast from 'react-hot-toast'
import { Link } from 'react-router-dom'
import { managerApi } from '../../api'
import { Badge, Button, ErrorState, Input, Skeleton } from '../../components'
import { useDocumentTitle } from '../../hooks/useDocumentTitle'
import { parseApiError } from '../../utils/apiErrors'

export function ManagerSettingsPage() {
  useDocumentTitle('Cafe Info & Account')
  const [cafe, setCafe] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [qrTable, setQrTable] = useState('1')

  const loadCafe = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const res = await managerApi.getCafe()
      setCafe(res.cafe)
    } catch (err) {
      setError(parseApiError(err, 'Failed to load cafe details').message)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    let active = true
    Promise.resolve().then(() => {
      if (active) loadCafe()
    })
    return () => {
      active = false
    }
  }, [loadCafe])

  const qrUrl = cafe
    ? `${window.location.origin}/c/${cafe.cafe_id}/menu${qrTable.trim() ? `?table=${encodeURIComponent(qrTable.trim())}` : ''}`
    : ''

  const handleCopyQr = async () => {
    try {
      await navigator.clipboard.writeText(qrUrl)
      toast.success('QR menu link copied')
    } catch {
      toast.error('Unable to copy link')
    }
  }

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Cafe & Account</h1>
        <p className="text-sm text-[#6d472c] dark:text-[#d6c2b0]">
          Read-only cafe profile (editing cafe settings requires an Owner account).
        </p>
      </div>

      {loading ? (
        <Skeleton className="h-48 w-full rounded-2xl" />
      ) : error ? (
        <ErrorState title="Could not load cafe profile" message={error} onRetry={loadCafe} />
      ) : cafe ? (
        <>
          <section className="rounded-2xl border border-[#e5d5c1] dark:border-[#433227] bg-white dark:bg-[#221913] p-5 space-y-4 shadow-xs">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <Store className="h-5 w-5 text-[#9c4a11]" />
                <h2 className="text-lg font-bold">{cafe.name}</h2>
              </div>
              <Badge tone={cafe.is_active ? 'success' : 'danger'}>
                {cafe.is_active ? 'Active' : 'Inactive'}
              </Badge>
            </div>

            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
              <div>
                <dt className="text-xs font-semibold text-[#845a3a] dark:text-[#bc9e82]">Slug</dt>
                <dd className="font-mono font-semibold">{cafe.slug}</dd>
              </div>
              <div>
                <dt className="text-xs font-semibold text-[#845a3a] dark:text-[#bc9e82]">Owner</dt>
                <dd className="font-semibold">{cafe.owner_name}</dd>
              </div>
              <div>
                <dt className="text-xs font-semibold text-[#845a3a] dark:text-[#bc9e82]">Currency & Tax</dt>
                <dd className="font-semibold">
                  {cafe.currency} • {cafe.tax_percent}%
                </dd>
              </div>
              <div>
                <dt className="text-xs font-semibold text-[#845a3a] dark:text-[#bc9e82]">Contact</dt>
                <dd className="font-semibold">
                  {cafe.phone || '—'} • {cafe.email || '—'}
                </dd>
              </div>
              <div className="sm:col-span-2">
                <dt className="text-xs font-semibold text-[#845a3a] dark:text-[#bc9e82]">Address</dt>
                <dd className="font-semibold">{cafe.address || '—'}</dd>
              </div>
            </dl>
          </section>

          <section className="rounded-2xl border border-[#e5d5c1] dark:border-[#433227] bg-white dark:bg-[#221913] p-5 space-y-3 shadow-xs">
            <div className="flex items-center gap-2">
              <QrCode className="h-5 w-5 text-[#9c4a11]" />
              <h2 className="text-lg font-bold">Customer Table QR Link Builder</h2>
            </div>
            <div className="flex flex-col sm:flex-row gap-3 items-end">
              <Input
                label="Table Number"
                value={qrTable}
                onChange={(e) => setQrTable(e.target.value)}
                containerClassName="sm:w-36"
              />
              <Input
                label="Generated Customer URL"
                value={qrUrl}
                readOnly
                containerClassName="flex-1"
              />
              <Button onClick={handleCopyQr} leftIcon={<Copy className="h-4 w-4" />}>
                Copy
              </Button>
            </div>
          </section>
        </>
      ) : null}

      <section className="rounded-2xl border border-[#e5d5c1] dark:border-[#433227] bg-white dark:bg-[#221913] p-5 flex items-center justify-between gap-4 shadow-xs">
        <div>
          <h2 className="font-bold text-base">Account Password</h2>
          <p className="text-xs text-[#6d472c] dark:text-[#d6c2b0]">
            Update your personal login password.
          </p>
        </div>
        <Link to="/change-password">
          <Button variant="outline" leftIcon={<KeyRound className="h-4 w-4" />}>
            Change Password
          </Button>
        </Link>
      </section>
    </div>
  )
}
