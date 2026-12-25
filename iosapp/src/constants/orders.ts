import type { BadgeTone } from '@/components/ui/Badge';
import type { OrderStatus, PaymentStatus } from '@/types/api';

export interface OrderStatusMeta {
  label: string;
  tone: BadgeTone;
  nextStatus: OrderStatus | null;
  nextLabel: string | null;
}

export const ORDER_STATUS_META: Record<OrderStatus, OrderStatusMeta> = {
  pending: {
    label: 'Pending',
    tone: 'warning',
    nextStatus: 'preparing',
    nextLabel: 'Start Preparing',
  },
  preparing: {
    label: 'Preparing',
    tone: 'info',
    nextStatus: 'ready',
    nextLabel: 'Mark Ready',
  },
  ready: {
    label: 'Ready',
    tone: 'success',
    nextStatus: 'served',
    nextLabel: 'Mark Served',
  },
  served: {
    label: 'Served',
    tone: 'neutral',
    nextStatus: null,
    nextLabel: null,
  },
  cancelled: {
    label: 'Cancelled',
    tone: 'danger',
    nextStatus: null,
    nextLabel: null,
  },
};

export const PAYMENT_STATUS_META: Record<
  PaymentStatus,
  { label: string; tone: BadgeTone }
> = {
  pending: { label: 'Unpaid', tone: 'warning' },
  paid: { label: 'Paid', tone: 'success' },
  failed: { label: 'Failed', tone: 'danger' },
};

export const PAYMENT_METHOD_OPTIONS = [
  { value: '', label: 'Unspecified' },
  { value: 'cash', label: 'Cash' },
  { value: 'upi', label: 'UPI' },
  { value: 'card', label: 'Card' },
  { value: 'counter', label: 'Counter' },
  { value: 'razorpay', label: 'Razorpay' },
] as const;

export function canStaffCancelOrder(status: OrderStatus): boolean {
  return status !== 'served' && status !== 'cancelled';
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

export function getElapsedMinutes(
  iso: string | null | undefined,
  nowMs = Date.now(),
): number {
  if (!iso) return 0;
  const createdMs = new Date(iso).getTime();
  if (Number.isNaN(createdMs)) return 0;
  return Math.max(0, Math.floor((nowMs - createdMs) / 60_000));
}
