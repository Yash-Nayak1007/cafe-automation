import { useState } from 'react'
import { ExternalLink, Receipt, Save, XCircle } from 'lucide-react'
import toast from 'react-hot-toast'
import { Link } from 'react-router-dom'
import {
  Badge,
  Button,
  ConfirmDialog,
  Drawer,
  Input,
  Select,
} from '../index'
import { parseApiError } from '../../utils/apiErrors'
import { formatCurrency, formatDateTime } from '../../utils/formatters'
import {
  canStaffCancelOrder,
  ORDER_STATUS_META,
  PAYMENT_STATUS_META,
} from '../../utils/orderHelpers'

function OrderDetailContent({
  onClose,
  order,
  roleApi,
  currency,
  onUpdated,
}) {
  const [paymentStatus, setPaymentStatus] = useState(order.payment_status || 'pending')
  const [paymentMethod, setPaymentMethod] = useState(order.payment_method || '')
  const [tableNo, setTableNo] = useState(order.table_no || '')
  const [customerName, setCustomerName] = useState(order.customer_name || '')
  const [customerPhone, setCustomerPhone] = useState(order.customer_phone || '')

  const [busyAction, setBusyAction] = useState('')
  const [cancelOpen, setCancelOpen] = useState(false)
  const [fieldErrors, setFieldErrors] = useState({})

  const statusMeta = ORDER_STATUS_META[order.status] || {
    label: order.status,
    tone: 'neutral',
  }
  const payMeta = PAYMENT_STATUS_META[order.payment_status] || {
    label: order.payment_status,
    tone: 'neutral',
  }

  const handleStatusTransition = async (nextStatus) => {
    setBusyAction('status')
    try {
      const res = await roleApi.updateOrderStatus(order.order_id, { status: nextStatus })
      toast.success(`Order #${order.order_id} updated to ${nextStatus}`)
      onUpdated?.(res.order)
    } catch (err) {
      toast.error(parseApiError(err, 'Failed to update order status').message)
    } finally {
      setBusyAction('')
    }
  }

  const handleSavePayment = async (e) => {
    e.preventDefault()
    setBusyAction('payment')
    setFieldErrors({})
    try {
      const res = await roleApi.updateOrderPayment(order.order_id, {
        payment_status: paymentStatus,
        payment_method: paymentMethod.trim() || null,
      })
      toast.success('Payment updated')
      onUpdated?.(res.order)
    } catch (err) {
      const parsed = parseApiError(err, 'Failed to update payment')
      toast.error(parsed.message)
      setFieldErrors(parsed.fieldErrors)
    } finally {
      setBusyAction('')
    }
  }

  const handleSaveCustomerInfo = async (e) => {
    e.preventDefault()
    setBusyAction('info')
    setFieldErrors({})
    try {
      const res = await roleApi.updateOrder(order.order_id, {
        table_no: tableNo.trim() || null,
        customer_name: customerName.trim() || null,
        customer_phone: customerPhone.trim() || null,
        payment_method: paymentMethod.trim() || null,
      })
      toast.success('Order details updated')
      onUpdated?.(res.order)
    } catch (err) {
      const parsed = parseApiError(err, 'Failed to update order details')
      toast.error(parsed.message)
      setFieldErrors(parsed.fieldErrors)
    } finally {
      setBusyAction('')
    }
  }

  const handleCancelOrder = async () => {
    setBusyAction('cancel')
    try {
      const res = await roleApi.cancelOrder(order.order_id)
      toast.success(`Order #${order.order_id} cancelled`)
      setCancelOpen(false)
      onUpdated?.(res.order)
    } catch (err) {
      toast.error(parseApiError(err, 'Failed to cancel order').message)
    } finally {
      setBusyAction('')
    }
  }

  return (
    <>
      <Drawer
        open
        onClose={onClose}
        title={`Order #${order.order_id}`}
        subtitle={`Created ${formatDateTime(order.created_at)}`}
        width="lg"
        footer={
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Link
              to={`/c/${order.cafe_id}/orders/${order.order_id}/bill`}
              target="_blank"
              rel="noreferrer"
            >
              <Button
                variant="outline"
                size="sm"
                leftIcon={<Receipt className="h-4 w-4" />}
                rightIcon={<ExternalLink className="h-3.5 w-3.5" />}
              >
                Open Printable Bill
              </Button>
            </Link>

            {canStaffCancelOrder(order.status) && (
              <Button
                variant="danger"
                size="sm"
                loading={busyAction === 'cancel'}
                onClick={() => setCancelOpen(true)}
                leftIcon={<XCircle className="h-4 w-4" />}
              >
                Cancel Order
              </Button>
            )}
          </div>
        }
      >
        <div className="space-y-6">
          <div className="rounded-[12px] border border-[var(--surface-border)] bg-[var(--surface-bg)] p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone={statusMeta.tone} dot>
                {statusMeta.label}
              </Badge>
              <Badge tone={payMeta.tone}>{payMeta.label}</Badge>
              {order.razorpay_payment_id && (
                <Badge tone="info">RZP: {order.razorpay_payment_id}</Badge>
              )}
            </div>

            {statusMeta.nextStatus && (
              <Button
                size="sm"
                loading={busyAction === 'status'}
                onClick={() => handleStatusTransition(statusMeta.nextStatus)}
              >
                {statusMeta.nextLabel}
              </Button>
            )}
          </div>

          <div className="space-y-2.5">
            <h3 className="text-sm font-bold uppercase tracking-wider text-[var(--text-muted)]">
              Items ({order.items?.length || 0})
            </h3>
            <div className="rounded-[12px] border border-[var(--surface-border)] divide-y divide-[var(--surface-border)]">
              {(order.items || []).map((item) => (
                <div key={item.order_item_id} className="p-3.5 flex justify-between gap-3 text-sm">
                  <div>
                    <p className="font-bold">
                      {item.quantity} × {item.item_name_snapshot}
                      {item.variant_snapshot ? ` (${item.variant_snapshot})` : ''}
                    </p>
                    {item.addons?.length > 0 && (
                      <p className="text-xs text-[var(--text-muted)]">
                        +{' '}
                        {item.addons
                          .map((a) => `${a.name_snapshot} (${formatCurrency(a.price_snapshot, currency)})`)
                          .join(', ')}
                      </p>
                    )}
                    {item.notes && (
                      <p className="text-xs italic text-[var(--bb-primary)] mt-0.5">
                        Note: “{item.notes}”
                      </p>
                    )}
                  </div>
                  <span className="font-bold whitespace-nowrap">
                    {formatCurrency(item.line_total, currency)}
                  </span>
                </div>
              ))}
            </div>

            <div className="rounded-[10px] bg-[var(--surface-bg)] border border-[var(--surface-border)] p-3.5 space-y-1 text-sm">
              <div className="flex justify-between">
                <span>Subtotal</span>
                <span>{formatCurrency(order.subtotal, currency)}</span>
              </div>
              {Number(order.discount_amount) > 0 && (
                <div className="flex justify-between text-[#15803d] dark:text-[#86efac] font-semibold">
                  <span>Discount ({order.discount_code})</span>
                  <span>-{formatCurrency(order.discount_amount, currency)}</span>
                </div>
              )}
              <div className="flex justify-between">
                <span>Tax</span>
                <span>{formatCurrency(order.tax, currency)}</span>
              </div>
              <div className="flex justify-between font-bold text-base border-t border-[var(--surface-border)] pt-1.5">
                <span>Total</span>
                <span>{formatCurrency(order.total, currency)}</span>
              </div>
            </div>
          </div>

          <form
            onSubmit={handleSavePayment}
            className="rounded-[12px] border border-[var(--surface-border)] bg-[var(--surface-card)] p-4 space-y-3"
          >
            <h3 className="text-sm font-bold">Payment Settlement</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Select
                label="Payment Status"
                value={paymentStatus}
                onChange={(e) => setPaymentStatus(e.target.value)}
                error={fieldErrors.payment_status}
              >
                <option value="pending">Pending</option>
                <option value="paid">Paid</option>
                <option value="failed">Failed</option>
              </Select>
              <Select
                label="Payment Method"
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value)}
                error={fieldErrors.payment_method}
              >
                <option value="">Unspecified</option>
                <option value="cash">Cash</option>
                <option value="upi">UPI</option>
                <option value="card">Card</option>
                <option value="counter">Counter</option>
                <option value="razorpay">Razorpay</option>
              </Select>
            </div>
            <div className="flex justify-end">
              <Button
                type="submit"
                size="sm"
                loading={busyAction === 'payment'}
                leftIcon={<Save className="h-4 w-4" />}
              >
                Update Payment
              </Button>
            </div>
          </form>

          <form
            onSubmit={handleSaveCustomerInfo}
            className="rounded-[12px] border border-[var(--surface-border)] bg-[var(--surface-card)] p-4 space-y-3"
          >
            <h3 className="text-sm font-bold">Guest & Table Details</h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <Input
                label="Table #"
                value={tableNo}
                onChange={(e) => setTableNo(e.target.value)}
                placeholder="Counter"
                error={fieldErrors.table_no}
              />
              <Input
                label="Guest Name"
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                error={fieldErrors.customer_name}
              />
              <Input
                label="Guest Phone"
                value={customerPhone}
                onChange={(e) => setCustomerPhone(e.target.value)}
                error={fieldErrors.customer_phone}
              />
            </div>
            <div className="flex justify-end">
              <Button
                type="submit"
                variant="secondary"
                size="sm"
                loading={busyAction === 'info'}
                leftIcon={<Save className="h-4 w-4" />}
              >
                Save Guest Details
              </Button>
            </div>
          </form>
        </div>
      </Drawer>

      <ConfirmDialog
        open={cancelOpen}
        onClose={() => setCancelOpen(false)}
        onConfirm={handleCancelOrder}
        loading={busyAction === 'cancel'}
        title={`Cancel Order #${order.order_id}?`}
        message="Cancelled orders cannot be reopened and are excluded from active revenue."
        confirmLabel="Confirm Cancel"
      />
    </>
  )
}

export function OrderDetailDrawer({
  open,
  onClose,
  order,
  roleApi,
  currency = 'INR',
  onUpdated,
}) {
  if (!open || !order) return null
  return (
    <OrderDetailContent
      key={`${order.order_id}-${order.updated_at || order.status}-${order.payment_status}`}
      onClose={onClose}
      order={order}
      roleApi={roleApi}
      currency={currency}
      onUpdated={onUpdated}
    />
  )
}
