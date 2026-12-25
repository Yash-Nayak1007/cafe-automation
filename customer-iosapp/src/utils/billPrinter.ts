import { Platform } from 'react-native';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';

import { formatCurrency, formatDateTime } from '@/constants/orders';
import type { FoodCourtOrder, Order, OrderItem } from '@/types/api';

function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function renderOrderItemsHtml(items: OrderItem[] | undefined, currency: string): string {
  if (!items || items.length === 0) return '';
  return items
    .map((item) => {
      const variant = item.variant_snapshot
        ? ` (${escapeHtml(item.variant_snapshot)})`
        : '';
      const addons =
        item.addons && item.addons.length > 0
          ? `<div class="muted">+ ${item.addons.map((a) => escapeHtml(a.name_snapshot)).join(', ')}</div>`
          : '';
      const notes = item.notes
        ? `<div class="muted">Note: ${escapeHtml(item.notes)}</div>`
        : '';
      return `
        <tr>
          <td>
            <strong>${item.quantity}x ${escapeHtml(item.item_name_snapshot)}${variant}</strong>
            ${addons}
            ${notes}
          </td>
          <td class="num">${escapeHtml(formatCurrency(item.line_total, currency))}</td>
        </tr>
      `;
    })
    .join('');
}

export function buildCafeBillHtml(params: {
  order: Order;
  cafeName: string;
  address?: string | null;
  phone?: string | null;
  currency?: string;
}): string {
  const { order, cafeName, address, phone, currency = 'INR' } = params;
  const rows = renderOrderItemsHtml(order.items, currency);

  return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<style>
  body { font-family: -apple-system, BlinkMacSystemFont, "Helvetica Neue", Arial, sans-serif; padding: 24px; color: #27160C; }
  h1 { margin: 0 0 4px; font-size: 20px; }
  .muted { color: #6D472C; font-size: 12px; }
  .box { border: 1px solid #E5D5C1; border-radius: 10px; padding: 14px; margin-top: 14px; }
  table { width: 100%; border-collapse: collapse; margin-top: 12px; }
  td { padding: 8px 0; border-bottom: 1px solid #F1E6D8; vertical-align: top; font-size: 13px; }
  .num { text-align: right; white-space: nowrap; font-weight: 600; }
  .total td { border-top: 2px solid #9C4A11; border-bottom: none; font-size: 16px; font-weight: 800; padding-top: 12px; }
</style>
</head>
<body>
  <h1>${escapeHtml(cafeName)}</h1>
  ${address ? `<div class="muted">${escapeHtml(address)}</div>` : ''}
  ${phone ? `<div class="muted">Phone: ${escapeHtml(phone)}</div>` : ''}

  <div class="box">
    <div><strong>Order #${order.order_id}</strong>${order.token_label ? ` • Token ${escapeHtml(order.token_label)}` : ''}</div>
    <div class="muted">${escapeHtml(formatDateTime(order.created_at))}${order.table_no ? ` • Table ${escapeHtml(order.table_no)}` : ''}</div>
    ${order.customer_name ? `<div class="muted">Guest: ${escapeHtml(order.customer_name)}${order.customer_phone ? ` (${escapeHtml(order.customer_phone)})` : ''}</div>` : ''}
    <div class="muted">Payment: ${escapeHtml(order.payment_status.toUpperCase())}${order.payment_method ? ` via ${escapeHtml(order.payment_method)}` : ''}</div>
  </div>

  <table>
    <tbody>
      ${rows}
      <tr><td>Subtotal</td><td class="num">${escapeHtml(formatCurrency(order.subtotal, currency))}</td></tr>
      ${order.discount_amount > 0 ? `<tr><td>Promo Discount${order.discount_code ? ` (${escapeHtml(order.discount_code)})` : ''}</td><td class="num">-${escapeHtml(formatCurrency(order.discount_amount, currency))}</td></tr>` : ''}
      ${order.online_discount_amount > 0 ? `<tr><td>Online Payment Savings</td><td class="num">-${escapeHtml(formatCurrency(order.online_discount_amount, currency))}</td></tr>` : ''}
      <tr><td>Tax</td><td class="num">${escapeHtml(formatCurrency(order.tax, currency))}</td></tr>
      <tr class="total"><td>Total</td><td class="num">${escapeHtml(formatCurrency(order.total, currency))}</td></tr>
    </tbody>
  </table>
</body>
</html>`;
}

export function buildFoodCourtBillHtml(params: {
  fcOrder: FoodCourtOrder;
  currency?: string;
}): string {
  const { fcOrder, currency = 'INR' } = params;
  const subSections = (fcOrder.sub_orders ?? [])
    .map((sub) => {
      const rows = renderOrderItemsHtml(sub.items, sub.currency || currency);
      return `
        <div class="box">
          <div><strong>${escapeHtml(sub.cafe_name)}</strong> • Order #${sub.order_id}${sub.token_label ? ` • Token ${escapeHtml(sub.token_label)}` : ''} (${escapeHtml(sub.status.toUpperCase())})</div>
          <table><tbody>${rows}</tbody></table>
        </div>
      `;
    })
    .join('');

  return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<style>
  body { font-family: -apple-system, BlinkMacSystemFont, "Helvetica Neue", Arial, sans-serif; padding: 24px; color: #27160C; }
  h1 { margin: 0 0 4px; font-size: 20px; }
  .muted { color: #6D472C; font-size: 12px; }
  .box { border: 1px solid #E5D5C1; border-radius: 10px; padding: 14px; margin-top: 14px; }
  table { width: 100%; border-collapse: collapse; margin-top: 8px; }
  td { padding: 6px 0; border-bottom: 1px solid #F1E6D8; vertical-align: top; font-size: 13px; }
  .num { text-align: right; white-space: nowrap; font-weight: 600; }
  .total td { border-top: 2px solid #9C4A11; border-bottom: none; font-size: 16px; font-weight: 800; padding-top: 12px; }
</style>
</head>
<body>
  <h1>${escapeHtml(fcOrder.food_court_name || 'Food Court')}</h1>
  <div class="box">
    <div><strong>Food Court Order #FC-${fcOrder.fc_order_id}</strong></div>
    <div class="muted">${escapeHtml(formatDateTime(fcOrder.created_at))}${fcOrder.table_no ? ` • Table ${escapeHtml(fcOrder.table_no)}` : ''}</div>
    ${fcOrder.customer_name ? `<div class="muted">Guest: ${escapeHtml(fcOrder.customer_name)}${fcOrder.customer_phone ? ` (${escapeHtml(fcOrder.customer_phone)})` : ''}</div>` : ''}
    <div class="muted">Payment: ${escapeHtml(fcOrder.payment_status.toUpperCase())}${fcOrder.payment_method ? ` via ${escapeHtml(fcOrder.payment_method)}` : ''}</div>
  </div>
  ${subSections}
  <table>
    <tbody>
      <tr><td>Combined Subtotal</td><td class="num">${escapeHtml(formatCurrency(fcOrder.subtotal, currency))}</td></tr>
      ${fcOrder.discount_amount > 0 ? `<tr><td>Total Discounts</td><td class="num">-${escapeHtml(formatCurrency(fcOrder.discount_amount, currency))}</td></tr>` : ''}
      <tr><td>Tax</td><td class="num">${escapeHtml(formatCurrency(fcOrder.tax, currency))}</td></tr>
      <tr class="total"><td>Grand Total</td><td class="num">${escapeHtml(formatCurrency(fcOrder.total, currency))}</td></tr>
    </tbody>
  </table>
</body>
</html>`;
}

export async function printHtmlBill(html: string): Promise<void> {
  await Print.printAsync({ html });
}

export async function sharePdfBill(html: string): Promise<void> {
  if (Platform.OS === 'web') {
    await Print.printAsync({ html });
    return;
  }
  const file = await Print.printToFileAsync({ html });
  const canShare = await Sharing.isAvailableAsync();
  if (!canShare) {
    throw new Error('Sharing is not available on this device.');
  }
  await Sharing.shareAsync(file.uri, {
    UTI: '.pdf',
    mimeType: 'application/pdf',
    dialogTitle: 'Share BiteByte Receipt PDF',
  });
}
