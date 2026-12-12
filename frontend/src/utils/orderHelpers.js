export const ORDER_STATUS_FLOW = ['pending', 'preparing', 'ready', 'served']

export const ORDER_STATUS_META = {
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
}

export const PAYMENT_STATUS_META = {
  pending: { label: 'Payment Pending', tone: 'warning' },
  paid: { label: 'Paid', tone: 'success' },
  failed: { label: 'Payment Failed', tone: 'danger' },
}

export function getNextOrderStatus(currentStatus) {
  return ORDER_STATUS_META[currentStatus]?.nextStatus ?? null
}

export function canStaffCancelOrder(status) {
  return status !== 'served' && status !== 'cancelled'
}

export function canCustomerCancelOrder(status) {
  return status === 'pending'
}
