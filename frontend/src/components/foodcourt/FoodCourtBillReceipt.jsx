import { forwardRef } from 'react'
import { formatCurrency, formatDateTime } from '../../utils/formatters'

/**
 * Pure hex-styled combined bill receipt for Food Court multi-stall orders.
 */
export const FoodCourtBillReceipt = forwardRef(function FoodCourtBillReceipt(
  { foodCourt, fcOrder },
  ref,
) {
  if (!fcOrder) return null
  const currency = fcOrder.sub_orders?.[0]?.currency || 'INR'

  return (
    <div
      ref={ref}
      style={{
        backgroundColor: '#ffffff',
        color: '#111827',
        borderColor: '#e4e9ec',
      }}
      className="print-container mx-auto max-w-2xl rounded-[12px] border p-6 sm:p-8 shadow-md font-sans"
    >
      {/* Header */}
      <div
        style={{ borderBottomColor: '#e4e9ec' }}
        className="border-b pb-5 text-center space-y-1"
      >
        <p style={{ color: '#2a9d9f' }} className="text-xs font-bold uppercase tracking-widest">
          Bite Byte • Food Court Combined Invoice
        </p>
        <h1 style={{ color: '#111827' }} className="text-2xl font-bold">
          {foodCourt?.name || fcOrder.food_court_name || `Food Court #${fcOrder.food_court_id}`}
        </h1>
        {foodCourt?.address && (
          <p style={{ color: '#64748b' }} className="text-xs">
            {foodCourt.address}
          </p>
        )}
        {foodCourt?.contact_phone && (
          <p style={{ color: '#64748b' }} className="text-xs">
            Tel: {foodCourt.contact_phone}
          </p>
        )}
      </div>

      {/* Metadata */}
      <div
        style={{ borderBottomColor: '#e4e9ec', color: '#111827' }}
        className="grid grid-cols-2 gap-3 border-b py-4 text-xs sm:text-sm"
      >
        <div>
          <span style={{ color: '#64748b' }} className="block text-xs">
            Combined Order ID
          </span>
          <span className="font-bold">#FC-{fcOrder.fc_order_id}</span>
        </div>
        <div className="text-right">
          <span style={{ color: '#64748b' }} className="block text-xs">
            Date &amp; Time
          </span>
          <span className="font-semibold">{formatDateTime(fcOrder.created_at)}</span>
        </div>
        <div>
          <span style={{ color: '#64748b' }} className="block text-xs">
            Customer
          </span>
          <span className="font-semibold">
            {fcOrder.customer_name || 'Walk-in Guest'}
            {fcOrder.customer_phone ? ` (${fcOrder.customer_phone})` : ''}
          </span>
        </div>
        <div className="text-right">
          <span style={{ color: '#64748b' }} className="block text-xs">
            Table / Service
          </span>
          <span className="font-semibold">
            {fcOrder.table_no ? `Table ${fcOrder.table_no}` : 'Counter / Takeaway'}
          </span>
        </div>
        <div>
          <span style={{ color: '#64748b' }} className="block text-xs">
            Order Status
          </span>
          <span className="font-bold uppercase">{fcOrder.status}</span>
        </div>
        <div className="text-right">
          <span style={{ color: '#64748b' }} className="block text-xs">
            Payment Status
          </span>
          <span
            style={{
              color:
                fcOrder.payment_status === 'paid'
                  ? '#15803d'
                  : fcOrder.payment_status === 'failed'
                    ? '#b91c1c'
                    : '#b45309',
            }}
            className="font-bold uppercase"
          >
            {fcOrder.payment_status}
            {fcOrder.payment_method ? ` (${fcOrder.payment_method})` : ''}
          </span>
        </div>
        {fcOrder.razorpay_payment_id && (
          <div className="col-span-2">
            <span style={{ color: '#64748b' }} className="block text-xs">
              Transaction Reference
            </span>
            <span className="font-mono text-xs font-semibold">{fcOrder.razorpay_payment_id}</span>
          </div>
        )}
      </div>

      {/* Grouped by Stall */}
      <div className="py-4 space-y-5">
        {(fcOrder.sub_orders || []).map((sub) => (
          <div
            key={sub.order_id}
            style={{ borderColor: '#e4e9ec', backgroundColor: '#f7f9fa' }}
            className="rounded-[10px] border p-4 space-y-2"
          >
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 style={{ color: '#111827' }} className="font-bold text-sm">
                  {sub.cafe_name || `Stall #${sub.cafe_id}`}
                </h2>
                <p style={{ color: '#64748b' }} className="text-xs">
                  Token: <strong>{sub.token_label || `#${sub.order_id}`}</strong>
                  {sub.pickup_code ? (
                    <>
                      {' '}• Pickup Code: <strong style={{ color: '#2a9d9f' }}>{sub.pickup_code}</strong>{' '}
                      <span>(Show at counter)</span>
                    </>
                  ) : null}{' '}
                  • Status: {sub.status.toUpperCase()}
                </p>
              </div>
              <span style={{ color: '#2a9d9f' }} className="text-sm font-bold">
                {formatCurrency(sub.total, sub.currency || currency)}
              </span>
            </div>

            <table className="w-full text-left border-collapse text-xs sm:text-sm">
              <thead>
                <tr
                  style={{ borderBottomColor: '#e4e9ec', color: '#64748b' }}
                  className="border-b text-[11px] uppercase"
                >
                  <th className="py-1.5 pr-2 font-bold">Item</th>
                  <th className="py-1.5 px-2 font-bold text-center">Qty</th>
                  <th className="py-1.5 pl-2 font-bold text-right">Amount</th>
                </tr>
              </thead>
              <tbody>
                {(sub.items || []).map((item) => (
                  <tr
                    key={item.order_item_id}
                    style={{ borderBottomColor: '#f1f5f6' }}
                    className="border-b align-top"
                  >
                    <td className="py-2 pr-2">
                      <p style={{ color: '#111827' }} className="font-semibold">
                        {item.item_name_snapshot}
                        {item.variant_snapshot ? ` (${item.variant_snapshot})` : ''}
                      </p>
                      {item.addons?.length > 0 && (
                        <p style={{ color: '#64748b' }} className="text-xs">
                          + {item.addons.map((a) => a.name_snapshot).join(', ')}
                        </p>
                      )}
                      {item.notes && (
                        <p style={{ color: '#2a9d9f' }} className="text-xs italic">
                          Note: {item.notes}
                        </p>
                      )}
                    </td>
                    <td className="py-2 px-2 text-center font-semibold">{item.quantity}</td>
                    <td className="py-2 pl-2 text-right font-semibold whitespace-nowrap">
                      {formatCurrency(item.line_total, sub.currency || currency)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            <div className="pt-2 space-y-0.5 text-xs" style={{ color: '#64748b' }}>
              <div className="flex justify-between">
                <span>Stall Subtotal</span>
                <span>{formatCurrency(sub.subtotal, sub.currency || currency)}</span>
              </div>
              {Number(sub.discount_amount) > 0 && (
                <div className="flex justify-between" style={{ color: '#16a34a' }}>
                  <span>Discount ({sub.discount_code})</span>
                  <span>-{formatCurrency(sub.discount_amount, sub.currency || currency)}</span>
                </div>
              )}
              {Number(sub.online_discount_amount) > 0 && (
                <div className="flex justify-between" style={{ color: '#16a34a' }}>
                  <span>Online Payment Incentive</span>
                  <span>
                    -{formatCurrency(sub.online_discount_amount, sub.currency || currency)}
                  </span>
                </div>
              )}
              <div className="flex justify-between">
                <span>Stall Tax</span>
                <span>{formatCurrency(sub.tax, sub.currency || currency)}</span>
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Combined Totals */}
      <div
        style={{ borderTopColor: '#e4e9ec' }}
        className="border-t pt-4 space-y-2 text-sm"
      >
        <div className="flex justify-between" style={{ color: '#64748b' }}>
          <span>Combined Subtotal</span>
          <span>{formatCurrency(fcOrder.subtotal, currency)}</span>
        </div>
        {Number(fcOrder.discount_amount) > 0 && (
          <div className="flex justify-between" style={{ color: '#16a34a' }}>
            <span>Combined Discounts</span>
            <span>-{formatCurrency(fcOrder.discount_amount, currency)}</span>
          </div>
        )}
        <div className="flex justify-between" style={{ color: '#64748b' }}>
          <span>Combined Tax</span>
          <span>{formatCurrency(fcOrder.tax, currency)}</span>
        </div>
        <div
          style={{ borderTopColor: '#d3dce0', color: '#111827' }}
          className="flex justify-between border-t pt-3 text-lg font-bold"
        >
          <span>Grand Total</span>
          <span>{formatCurrency(fcOrder.total, currency)}</span>
        </div>
      </div>

      <p style={{ color: '#64748b' }} className="mt-6 text-center text-xs">
        Thank you for dining at {foodCourt?.name || 'Bite Byte Food Court'}!
      </p>
    </div>
  )
})
