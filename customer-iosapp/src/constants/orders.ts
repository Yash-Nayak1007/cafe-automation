import type { OrderStatus, PaymentStatus } from '@/types/api';

export type BadgeTone = 'neutral' | 'accent' | 'success' | 'warning' | 'danger' | 'info';

export const ORDER_STATUS_FLOW: OrderStatus[] = [
  'pending',
  'preparing',
  'ready',
  'served',
];

export const ORDER_STATUS_META: Record<
  OrderStatus,
  { label: string; description: string; tone: BadgeTone }
> = {
  pending: {
    label: 'Placed',
    description: 'Order sent to kitchen. You can cancel while pending.',
    tone: 'warning',
  },
  preparing: {
    label: 'Preparing',
    description: 'Freshly cooking your items now.',
    tone: 'info',
  },
  ready: {
    label: 'Ready for Pickup',
    description: 'Your order is ready! Collect it with your token or pickup PIN.',
    tone: 'success',
  },
  served: {
    label: 'Completed',
    description: 'Order has been handed over / served.',
    tone: 'neutral',
  },
  cancelled: {
    label: 'Cancelled',
    description: 'This order was cancelled.',
    tone: 'danger',
  },
};

export const PAYMENT_STATUS_META: Record<
  PaymentStatus,
  { label: string; tone: BadgeTone }
> = {
  pending: { label: 'Pay at Counter', tone: 'warning' },
  paid: { label: 'Paid Online', tone: 'success' },
  failed: { label: 'Payment Failed', tone: 'danger' },
};

export function canCustomerCancelOrder(status: OrderStatus): boolean {
  return status === 'pending';
}

export function formatCurrency(
  amount: number | string | null | undefined,
  currency = 'INR',
): string {
  const numeric = Number(amount ?? 0);
  const safe = Number.isFinite(numeric) ? numeric : 0;
  try {
    return new Intl.NumberFormat(undefined, {
      style: 'currency',
      currency: currency || 'INR',
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(safe);
  } catch {
    return `${currency || 'INR'} ${safe.toFixed(2)}`;
  }
}

export function formatTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleTimeString(undefined, {
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}
