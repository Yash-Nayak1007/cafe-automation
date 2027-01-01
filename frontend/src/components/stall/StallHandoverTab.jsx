import { useCallback, useEffect, useState } from 'react'
import { CheckCircle2, KeyRound, Search, ShieldCheck, Wallet } from 'lucide-react'
import toast from 'react-hot-toast'
import { stallApi } from '../../api'
import { Badge, Button, Input } from '../index'
import { parseApiError } from '../../utils/apiErrors'
import { formatCurrency } from '../../utils/formatters'

export function StallHandoverTab({ stall, initialTokenLabel = '', onCompleted }) {
  const [tokenInput, setTokenInput] = useState(initialTokenLabel || '')
  const [pickupCode, setPickupCode] = useState('')
  const [readyOrders, setReadyOrders] = useState([])
  const [verifying, setVerifying] = useState(false)
  const [collecting, setCollecting] = useState(false)
  const [handingOver, setHandingOver] = useState(false)
  const [verifyError, setVerifyError] = useState('')
  const [verifiedOrder, setVerifiedOrder] = useState(null)

  const currency = stall?.currency || 'INR'

  const loadReady = useCallback(async () => {
    try {
      const q = await stallApi.getOrdersQueue()
      setReadyOrders(q.ready || [])
    } catch {
      // Ignore secondary refresh error
    }
  }, [])

  useEffect(() => {
    let active = true
    Promise.resolve().then(() => {
      if (active) loadReady()
    })
    return () => {
      active = false
    }
  }, [loadReady])

  const handleVerify = async (e) => {
    e.preventDefault()
    if (!tokenInput.trim() || !pickupCode.trim()) {
      setVerifyError('Enter both token label (e.g. A-001) and the 4-digit customer pickup code.')
      return
    }
    setVerifyError('')
    setVerifying(true)
    try {
      const res = await stallApi.verifyPickup({
        token_label: tokenInput.trim().toUpperCase(),
        pickup_code: pickupCode.trim(),
      })
      setVerifiedOrder(res.order)
      toast.success(`Verified ${res.order?.token_label || `#${res.order?.order_id}`}`)
    } catch (err) {
      setVerifiedOrder(null)
      setVerifyError(parseApiError(err, 'Pickup verification failed').message)
    } finally {
      setVerifying(false)
    }
  }

  const handleCollectPayment = async () => {
    if (!verifiedOrder) return
    setCollecting(true)
    try {
      const res = await stallApi.updateOrderPayment(verifiedOrder.order_id, {
        payment_status: 'paid',
        payment_method: 'counter',
      })
      setVerifiedOrder(res.order)
      toast.success('Counter payment recorded')
    } catch (err) {
      toast.error(parseApiError(err, 'Could not mark payment collected').message)
    } finally {
      setCollecting(false)
    }
  }

  const handleCompleteHandover = async () => {
    if (!verifiedOrder) return
    setHandingOver(true)
    try {
      await stallApi.handoverOrder(verifiedOrder.order_id)
      toast.success(`Handed over ${verifiedOrder.token_label || `#${verifiedOrder.order_id}`}`)
      setVerifiedOrder(null)
      setTokenInput('')
      setPickupCode('')
      setVerifyError('')
      await loadReady()
      onCompleted?.()
    } catch (err) {
      toast.error(parseApiError(err, 'Handover failed').message)
    } finally {
      setHandingOver(false)
    }
  }

  const needsCounterPayment =
    verifiedOrder &&
    verifiedOrder.payment_status !== 'paid' &&
    (verifiedOrder.payment_mode === 'counter' || verifiedOrder.payment_method === 'counter')

  return (
    <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
      <section className="lg:col-span-3 rounded-[12px] border border-[var(--surface-border)] bg-[var(--surface-card)] p-5 sm:p-6 space-y-5 shadow-[var(--shadow-card)]">
        <div>
          <h2 className="text-lg font-bold flex items-center gap-2">
            <KeyRound className="h-5 w-5 text-[var(--bb-primary)]" />
            Verify Token &amp; Pickup Code
          </h2>
          <p className="text-xs text-[var(--text-muted)] mt-1">
            Ask the customer for the 4-digit pickup code shown on their tracking or bill screen.
          </p>
        </div>

        {readyOrders.length > 0 && (
          <div className="space-y-1.5">
            <p className="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">
              Ready Tokens ({readyOrders.length})
            </p>
            <div className="flex flex-wrap gap-2">
              {readyOrders.map((ord) => (
                <button
                  key={ord.order_id}
                  type="button"
                  onClick={() => {
                    setTokenInput(ord.token_label || `#${ord.order_id}`)
                    setVerifiedOrder(null)
                    setVerifyError('')
                  }}
                  className={`rounded-[10px] px-3 py-2 text-xs font-bold border min-h-[40px] cursor-pointer transition-colors ${
                    tokenInput.toUpperCase() === (ord.token_label || '').toUpperCase()
                      ? 'bg-[var(--bb-primary)] text-white border-[var(--bb-primary)]'
                      : 'bg-[var(--surface-bg)] border-[var(--surface-border)] text-[var(--text-primary)] hover:border-[var(--bb-primary)]'
                  }`}
                >
                  {ord.token_label || `#${ord.order_id}`} • {ord.customer_name || 'Guest'}
                </button>
              ))}
            </div>
          </div>
        )}

        {verifyError && (
          <div
            role="alert"
            className="rounded-xl border border-[#fca5a5] bg-[#fef2f2] dark:border-[#7f1d1d] dark:bg-[#3c1518] px-4 py-3 text-sm font-medium text-[#991b1b] dark:text-[#fca5a5]"
          >
            {verifyError}
          </div>
        )}

        <form onSubmit={handleVerify} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input
              label="Token Number / Label"
              placeholder="e.g. A-001"
              value={tokenInput}
              onChange={(e) => setTokenInput(e.target.value.toUpperCase())}
              required
            />
            <Input
              label="4-Digit Pickup Code"
              inputMode="numeric"
              maxLength={4}
              placeholder="e.g. 4829"
              value={pickupCode}
              onChange={(e) => setPickupCode(e.target.value.replace(/\D/g, '').slice(0, 4))}
              required
            />
          </div>
          <Button
            type="submit"
            size="lg"
            loading={verifying}
            className="w-full min-h-[48px]"
            leftIcon={<Search className="h-4 w-4" />}
          >
            Verify Token &amp; Code
          </Button>
        </form>
      </section>

      <section className="lg:col-span-2 rounded-[12px] border border-[var(--surface-border)] bg-[var(--surface-card)] p-5 sm:p-6 space-y-4 shadow-[var(--shadow-card)]">
        <h3 className="text-base font-bold flex items-center gap-2">
          <ShieldCheck className="h-5 w-5 text-[#15803d]" />
          Handover Confirmation
        </h3>

        {!verifiedOrder ? (
          <div className="rounded-[10px] border border-dashed border-[var(--surface-border)] p-6 text-center text-xs text-[var(--text-muted)]">
            Verify a Ready order&apos;s token and 4-digit code to view its items and complete counter
            handover.
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <span className="rounded-[10px] bg-[var(--bb-primary)] text-white px-3 py-1.5 text-lg font-black">
                {verifiedOrder.token_label || `#${verifiedOrder.order_id}`}
              </span>
              <Badge tone={verifiedOrder.payment_status === 'paid' ? 'success' : 'warning'}>
                {verifiedOrder.payment_status === 'paid'
                  ? 'PAID'
                  : `Collect ${formatCurrency(verifiedOrder.total, currency)}`}
              </Badge>
            </div>

            <div className="text-xs text-[var(--text-muted)] space-y-0.5">
              <p>
                Customer: <strong className="text-[var(--text-primary)]">{verifiedOrder.customer_name || 'Guest'}</strong>
              </p>
              <p>Order #{verifiedOrder.order_id} • Total {formatCurrency(verifiedOrder.total, currency)}</p>
            </div>

            <ul className="space-y-1.5 border-t border-b border-[var(--surface-border)] py-3 text-sm">
              {(verifiedOrder.items || []).map((item) => (
                <li key={item.order_item_id} className="flex justify-between">
                  <span>
                    <strong>{item.quantity}×</strong> {item.item_name_snapshot}
                    {item.variant_snapshot ? ` (${item.variant_snapshot})` : ''}
                  </span>
                </li>
              ))}
            </ul>

            {needsCounterPayment ? (
              <div className="space-y-2.5">
                <div className="rounded-xl border border-[#fcd34d] bg-[#fefce8] dark:border-[#78350f] dark:bg-[#2d210b] p-3 text-xs text-[#92400e] dark:text-[#fcd34d]">
                  This is a <strong>Pay at Counter</strong> order. Collect{' '}
                  <strong>{formatCurrency(verifiedOrder.total, currency)}</strong> first before handing over.
                </div>
                <Button
                  size="lg"
                  className="w-full min-h-[48px]"
                  loading={collecting}
                  onClick={handleCollectPayment}
                  leftIcon={<Wallet className="h-4 w-4" />}
                >
                  Collect Payment ({formatCurrency(verifiedOrder.total, currency)})
                </Button>
              </div>
            ) : (
              <Button
                size="lg"
                variant="success"
                className="w-full min-h-[48px]"
                loading={handingOver}
                onClick={handleCompleteHandover}
                leftIcon={<CheckCircle2 className="h-5 w-5" />}
              >
                Confirm &amp; Hand Over Order
              </Button>
            )}
          </div>
        )}
      </section>
    </div>
  )
}
