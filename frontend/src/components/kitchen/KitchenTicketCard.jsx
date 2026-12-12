import { CheckCircle2, Clock, Flame, Utensils, XCircle } from 'lucide-react'
import { Badge, Button } from '../index'
import { formatTime, getElapsedMinutes } from '../../utils/formatters'
import { ORDER_STATUS_META, PAYMENT_STATUS_META } from '../../utils/orderHelpers'

function getElapsedStyle(minutes) {
  if (minutes >= 20) {
    return {
      badge: 'bg-[#fee2e2] text-[#991b1b] border-[#fca5a5] dark:bg-[#3c1518] dark:text-[#fca5a5] dark:border-[#7f1d1d]',
      border: 'border-[#dc2626]',
    }
  }
  if (minutes >= 10) {
    return {
      badge: 'bg-[#fef3c7] text-[#92400e] border-[#fcd34d] dark:bg-[#3a280c] dark:text-[#fcd34d] dark:border-[#78350f]',
      border: 'border-[#d97706]',
    }
  }
  return {
    badge: 'bg-[#dcfce7] text-[#166534] border-[#86efac] dark:bg-[#143522] dark:text-[#86efac] dark:border-[#166534]',
    border: 'border-[#e5d5c1] dark:border-[#433227]',
  }
}

export function KitchenTicketCard({
  order,
  nowMs,
  isNew = false,
  busy = false,
  onAdvanceStatus,
  onCancelOrder,
}) {
  const elapsedMin = getElapsedMinutes(order.created_at, nowMs)
  const elapsedStyle = getElapsedStyle(elapsedMin)
  const statusMeta = ORDER_STATUS_META[order.status] || {
    label: order.status,
    tone: 'neutral',
  }
  const payMeta = PAYMENT_STATUS_META[order.payment_status] || {
    label: order.payment_status,
    tone: 'neutral',
  }

  const nextIcon =
    order.status === 'pending' ? (
      <Flame className="h-5 w-5" />
    ) : order.status === 'preparing' ? (
      <CheckCircle2 className="h-5 w-5" />
    ) : (
      <Utensils className="h-5 w-5" />
    )

  return (
    <article
      className={`flex flex-col justify-between rounded-2xl border-2 bg-white dark:bg-[#221913] shadow-sm overflow-hidden transition-all ${
        isNew
          ? 'border-[#b85d19] ring-4 ring-[#b85d19]/30'
          : elapsedStyle.border
      }`}
    >
      {/* Ticket Header */}
      <div className="p-4 border-b border-[#efe5d8] dark:border-[#362820] bg-[#fcf9f4] dark:bg-[#1b130e] space-y-2">
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xl font-black tracking-tight text-[#27160c] dark:text-[#f6efe4]">
                #{order.order_id}
              </span>
              <span className="rounded-lg bg-[#27160c] dark:bg-[#f6efe4] text-white dark:text-[#27160c] px-2.5 py-0.5 text-sm font-bold">
                {order.table_no ? `Table ${order.table_no}` : 'Counter'}
              </span>
              {isNew && <Badge tone="accent">NEW</Badge>}
            </div>
            <p className="mt-1 text-xs font-medium text-[#6d472c] dark:text-[#d6c2b0]">
              {order.customer_name || 'Guest'} • {formatTime(order.created_at)}
            </p>
          </div>

          <div
            className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-1 text-xs font-bold shrink-0 ${elapsedStyle.badge}`}
            title={`Elapsed ${elapsedMin} minute(s)`}
          >
            <Clock className="h-3.5 w-3.5" aria-hidden="true" />
            {elapsedMin}m
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <Badge tone={statusMeta.tone} dot>
            {statusMeta.label}
          </Badge>
          <Badge tone={payMeta.tone}>{payMeta.label}</Badge>
        </div>
      </div>

      {/* Ticket Items */}
      <div className="flex-1 p-4 space-y-3">
        {(order.items || []).map((item) => (
          <div
            key={item.order_item_id}
            className="rounded-xl bg-[#fcf9f4] dark:bg-[#1a130e] border border-[#efe5d8] dark:border-[#362820] p-3 space-y-1"
          >
            <div className="flex items-start gap-2.5">
              <span className="inline-flex h-7 min-w-[28px] items-center justify-center rounded-lg bg-[#9c4a11] text-white text-sm font-extrabold px-1.5 shrink-0">
                {item.quantity}
              </span>
              <div className="min-w-0">
                <p className="font-bold text-base leading-snug text-[#27160c] dark:text-[#f6efe4]">
                  {item.item_name_snapshot}
                </p>
                {item.variant_snapshot && (
                  <p className="text-xs font-semibold text-[#9c4a11] dark:text-[#fdba74]">
                    {item.variant_snapshot}
                  </p>
                )}
              </div>
            </div>

            {item.addons?.length > 0 && (
              <ul className="pl-9 space-y-0.5 text-xs font-medium text-[#553520] dark:text-[#ebdcca]">
                {item.addons.map((addon) => (
                  <li key={addon.id}>+ {addon.name_snapshot}</li>
                ))}
              </ul>
            )}

            {item.notes && (
              <p className="ml-9 rounded-lg bg-[#fef3c7] dark:bg-[#3a280c] px-2.5 py-1.5 text-xs font-bold text-[#92400e] dark:text-[#fcd34d]">
                NOTE: {item.notes}
              </p>
            )}
          </div>
        ))}
      </div>

      {/* One-Tap Action Footer */}
      <div className="p-3.5 border-t border-[#efe5d8] dark:border-[#362820] bg-[#fcf9f4] dark:bg-[#1b130e] flex items-center gap-2">
        {statusMeta.nextStatus && (
          <Button
            className="flex-1"
            size="lg"
            variant={order.status === 'ready' ? 'success' : 'primary'}
            loading={busy}
            onClick={() => onAdvanceStatus(order.order_id, statusMeta.nextStatus)}
            leftIcon={nextIcon}
          >
            {statusMeta.nextLabel}
          </Button>
        )}

        <Button
          variant="outline"
          size="lg"
          disabled={busy}
          onClick={() => onCancelOrder(order)}
          aria-label={`Cancel order #${order.order_id}`}
          className="text-[#b91c1c] border-[#fca5a5] hover:bg-[#fee2e2] dark:border-[#7f1d1d] dark:text-[#fca5a5] dark:hover:bg-[#3c1518]"
        >
          <XCircle className="h-5 w-5" />
        </Button>
      </div>
    </article>
  )
}
