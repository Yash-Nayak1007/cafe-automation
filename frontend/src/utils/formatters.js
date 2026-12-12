/**
 * Format a numeric amount using the cafe's ISO currency code (default INR).
 */
export function formatCurrency(amount, currency = 'INR') {
  const numeric = Number(amount ?? 0)
  const safeValue = Number.isFinite(numeric) ? numeric : 0
  const code = (currency || 'INR').toUpperCase()

  try {
    return new Intl.NumberFormat(code === 'INR' ? 'en-IN' : 'en-US', {
      style: 'currency',
      currency: code,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(safeValue)
  } catch {
    return `${code} ${safeValue.toFixed(2)}`
  }
}

/**
 * Format an ISO timestamp into a readable date and time string.
 */
export function formatDateTime(isoString) {
  if (!isoString) return '—'
  const date = new Date(isoString)
  if (Number.isNaN(date.getTime())) return '—'
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date)
}

/**
 * Format an ISO timestamp into short time (e.g., 5:24 PM).
 */
export function formatTime(isoString) {
  if (!isoString) return '—'
  const date = new Date(isoString)
  if (Number.isNaN(date.getTime())) return '—'
  return new Intl.DateTimeFormat(undefined, {
    hour: '2-digit',
    minute: '2-digit',
  }).format(date)
}

/**
 * Format backend HH:MM:SS time strings into HH:MM display.
 */
export function formatScheduleTime(timeStr) {
  if (!timeStr) return ''
  const parts = String(timeStr).split(':')
  if (parts.length < 2) return timeStr
  return `${parts[0].padStart(2, '0')}:${parts[1].padStart(2, '0')}`
}

/**
 * Compute elapsed whole minutes since an ISO timestamp.
 */
export function getElapsedMinutes(isoString, nowMs = Date.now()) {
  if (!isoString) return 0
  const created = new Date(isoString).getTime()
  if (Number.isNaN(created)) return 0
  return Math.max(0, Math.floor((nowMs - created) / 60000))
}

/**
 * Convert an ISO timestamp into a local datetime-local input value (YYYY-MM-DDTHH:mm).
 */
export function toDateTimeLocalValue(isoString) {
  if (!isoString) return ''
  const d = new Date(isoString)
  if (Number.isNaN(d.getTime())) return ''
  const pad = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

/**
 * Convert a datetime-local input value into an ISO UTC string, or null if empty.
 */
export function fromDateTimeLocalValue(localValue) {
  if (!localValue) return null
  const d = new Date(localValue)
  if (Number.isNaN(d.getTime())) return null
  return d.toISOString()
}
