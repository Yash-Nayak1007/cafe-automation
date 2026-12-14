import { forwardRef } from 'react'
import { formatCurrency, formatDateTime } from '../../utils/formatters'

/**
 * Pure hex-styled receipt component so html2canvas captures cleanly without oklch issues.
 */
export const BillReceipt = forwardRef(function BillReceipt({ cafe, order }, ref) {
  if (!order) return null

  const currency = cafe?.currency || 'INR'

  return (
    <div
      ref={ref}
      style={{
        backgroundColor: '#ffffff',
        color: '#1f140e',
        borderColor: '#d9c5ae',
      }}
      className="print-container mx-auto max-w-xl rounded-2xl border p-6 sm:p-8 shadow-md font-sans"
    >
      {/* Cafe Header */}
      <div
        style={{ borderBottomColor: '#e5d5c1' }}
        className="border-b pb-5 text-center space-y-1"
      >
        <p
          style={{ color: '#9c4a11' }}
          className="text-xs font-bold uppercase tracking-widest"
        >
          Tax Invoice & Order Bill
        </p>
        <h1 style={{ color: '#1f140e' }} className="text-2xl font-bold">
          {cafe?.name || `Cafe #${order.cafe_id}`}
        </h1>
        {cafe?.address && (
          <p style={{ color: '#5c4331' }} className="text-xs">
            {cafe.address}
          </p>
        )}
        {cafe?.phone && (
          <p style={{ color: '#5c4331' }} className="text-xs">
            Tel: {cafe.phone}
          </p>
        )}
      </div>

      {/* Prominent Token & Pickup Code */}
      {(order.token_label || order.pickup_code) && (
        <div
          style={{
            borderColor: '#d9c5ae',
            backgroundColor: '#fcf9f4',
          }}
          className="mt-4 rounded-xl border p-4 grid grid-cols-2 gap-4 text-center"
        >
          <div>
            <span style={{ color: '#845a3a' }} className="block text-[11px] font-bold uppercase tracking-wider">
              Order Token
            </span>
            <span style={{ color: '#27160c' }} className="text-2xl font-black tracking-wide">
              {order.token_label || `#${order.order_id}`}
            </span>
          </div>
          {order.pickup_code && (
            <div style={{ borderLeftColor: '#e5d5c1' }} className="border-l pl-4">
              <span style={{ color: '#845a3a' }} className="block text-[11px] font-bold uppercase tracking-wider">
                Pickup Code
              </span>
              <span style={{ color: '#9c4a11' }} className="text-2xl font-black tracking-widest">
                {order.pickup_code}
              </span>
              <span style={{ color: '#6d472c' }} className="block text-[10px]">
                Show this code at the counter
              </span>
            </div>
          )}
        </div>
      )}

      {/* Order Metadata */}
      <div
        style={{ borderBottomColor: '#e5d5c1', color: '#3d2415' }}
        className="grid grid-cols-2 gap-3 border-b py-4 text-xs sm:text-sm"
      >
        <div>
          <span style={{ color: '#845a3a' }} className="block text-xs">
            Order ID
          </span>
          <span className="font-bold">#{order.order_id}</span>
        </div>
        <div className="text-right">
          <span style={{ color: '#845a3a' }} className="block text-xs">
            Date & Time
          </span>
          <span className="font-semibold">{formatDateTime(order.created_at)}</span>
        </div>
        <div>
          <span style={{ color: '#845a3a' }} className="block text-xs">
            Customer
          </span>
          <span className="font-semibold">
            {order.customer_name || 'Walk-in Guest'}
            {order.customer_phone ? ` (${order.customer_phone})` : ''}
          </span>
        </div>
        <div className="text-right">
          <span style={{ color: '#845a3a' }} className="block text-xs">
            Table / Service
          </span>
          <span className="font-semibold">
            {order.table_no ? `Table ${order.table_no}` : 'Counter / Takeaway'}
          </span>
        </div>
        <div>
          <span style={{ color: '#845a3a' }} className="block text-xs">
            Order Status
          </span>
          <span className="font-bold uppercase">{order.status}</span>
        </div>
        <div className="text-right">
          <span style={{ color: '#845a3a' }} className="block text-xs">
            Payment Status
          </span>
          <span
            style={{
              color:
                order.payment_status === 'paid'
                  ? '#15803d'
                  : order.payment_status === 'failed'
                    ? '#b91c1c'
                    : '#92400e',
            }}
            className="font-bold uppercase"
          >
            {order.payment_status}
            {order.payment_method ? ` (${order.payment_method})` : ''}
          </span>
        </div>
        {order.razorpay_payment_id && (
          <div className="col-span-2">
            <span style={{ color: '#845a3a' }} className="block text-xs">
              Transaction Reference
            </span>
            <span className="font-mono text-xs font-semibold">{order.razorpay_payment_id}</span>
          </div>
        )}
      </div>

      {/* Items Table */}
      <div className="py-4">
        <table className="w-full text-left border-collapse text-sm">
          <thead>
            <tr
              style={{ borderBottomColor: '#e5d5c1', color: '#6d472c' }}
              className="border-b text-xs uppercase"
            >
              <th className="py-2 pr-2 font-bold">Item</th>
              <th className="py-2 px-2 font-bold text-center">Qty</th>
              <th className="py-2 pl-2 font-bold text-right">Amount</th>
            </tr>
          </thead>
          <tbody>
            {(order.items || []).map((item) => (
              <tr
                key={item.order_item_id}
                style={{ borderBottomColor: '#f3eadf' }}
                className="border-b align-top"
              >
                <td className="py-3 pr-2">
                  <p style={{ color: '#1f140e' }} className="font-semibold">
                    {item.item_name_snapshot}
                    {item.variant_snapshot ? ` (${item.variant_snapshot})` : ''}
                  </p>
                  <p style={{ color: '#6d472c' }} className="text-xs">
                    Unit: {formatCurrency(item.unit_price_snapshot, currency)}
                  </p>
                  {item.addons?.length > 0 && (
                    <ul style={{ color: '#6d472c' }} className="mt-1 space-y-0.5 text-xs">
                      {item.addons.map((addon) => (
                        <li key={addon.id}>
                          + {addon.name_snapshot} ({formatCurrency(addon.price_snapshot, currency)})
                        </li>
                      ))}
                    </ul>
                  )}
                  {item.notes && (
                    <p style={{ color: '#845a3a' }} className="mt-1 text-xs italic">
                      Note: {item.notes}
                    </p>
                  )}
                </td>
                <td className="py-3 px-2 text-center font-semibold">{item.quantity}</td>
                <td className="py-3 pl-2 text-right font-semibold whitespace-nowrap">
                  {formatCurrency(item.line_total, currency)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Totals */}
      <div
        style={{ borderTopColor: '#e5d5c1' }}
        className="border-t pt-4 space-y-2 text-sm"
      >
        <div className="flex justify-between" style={{ color: '#5c4331' }}>
          <span>Subtotal</span>
          <span>{formatCurrency(order.subtotal, currency)}</span>
        </div>
        {Number(order.discount_amount) > 0 && (
          <div className="flex justify-between" style={{ color: '#15803d' }}>
            <span>
              Discount {order.discount_code ? `(${order.discount_code})` : ''}
            </span>
            <span>-{formatCurrency(order.discount_amount, currency)}</span>
          </div>
        )}
        {Number(order.online_discount_amount) > 0 && (
          <div className="flex justify-between" style={{ color: '#15803d' }}>
            <span>Online Payment Incentive</span>
            <span>-{formatCurrency(order.online_discount_amount, currency)}</span>
          </div>
        )}
        <div className="flex justify-between" style={{ color: '#5c4331' }}>
          <span>
            Tax{cafe?.tax_percent != null ? ` (${cafe.tax_percent}%)` : ''}
          </span>
          <span>{formatCurrency(order.tax, currency)}</span>
        </div>
        <div
          style={{ borderTopColor: '#d9c5ae', color: '#1f140e' }}
          className="flex justify-between border-t pt-3 text-lg font-bold"
        >
          <span>Grand Total</span>
          <span>{formatCurrency(order.total, currency)}</span>
        </div>
      </div>

      <p
        style={{ color: '#845a3a' }}
        className="mt-6 text-center text-xs"
      >
        Thank you for visiting {cafe?.name || 'our cafe'}!
      </p>
    </div>
  )
})
