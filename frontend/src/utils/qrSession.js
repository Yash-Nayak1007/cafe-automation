const QR_SESSION_KEY = 'cafe_qr_context'

export function saveQrSessionContext({ type, id, tableNo }) {
  try {
    if (!id) return
    const existing = loadQrSessionContext()
    const resolvedTable =
      tableNo !== undefined && tableNo !== null && String(tableNo).trim() !== ''
        ? String(tableNo).trim()
        : existing && existing.type === type && String(existing.id) === String(id)
          ? existing.tableNo || ''
          : ''
    sessionStorage.setItem(
      QR_SESSION_KEY,
      JSON.stringify({
        type,
        id: String(id),
        tableNo: resolvedTable,
        updatedAt: new Date().toISOString(),
      }),
    )
  } catch {
    // Ignore sessionStorage errors
  }
}

export function loadQrSessionContext() {
  try {
    const raw = sessionStorage.getItem(QR_SESSION_KEY)
    if (!raw) return null
    return JSON.parse(raw)
  } catch {
    return null
  }
}

export function clearQrSessionContext() {
  try {
    sessionStorage.removeItem(QR_SESSION_KEY)
  } catch {
    // Ignore sessionStorage errors
  }
}

/**
 * Parse and validate a scanned QR payload belongs to this app (/c/:cafeId, /s/:stallId, or /fc/:foodCourtId).
 */
export function parseAppQrUrl(rawText) {
  const trimmed = (rawText || '').trim()
  if (!trimmed) {
    return { valid: false, error: 'Empty QR code scanned.' }
  }

  let parsedUrl
  try {
    if (trimmed.startsWith('/')) {
      parsedUrl = new URL(trimmed, window.location.origin)
    } else if (/^(?:c|s|fc)\/\d+/i.test(trimmed)) {
      parsedUrl = new URL(`/${trimmed}`, window.location.origin)
    } else {
      parsedUrl = new URL(trimmed)
    }
  } catch {
    return { valid: false, error: 'Scanned QR code is not a valid URL or app link.' }
  }

  const configuredFrontend = (import.meta.env?.VITE_FRONTEND_URL || '').trim().replace(/\/$/, '')
  const allowedOrigins = new Set([window.location.origin, 'https://localhost', 'capacitor://localhost'])
  if (configuredFrontend) {
    try {
      allowedOrigins.add(new URL(configuredFrontend).origin)
    } catch {
      // ignore invalid env
    }
  }

  const isLocalHost =
    parsedUrl.hostname === 'localhost' || parsedUrl.hostname === '127.0.0.1'
  const currentIsLocal =
    window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1'

  if (!allowedOrigins.has(parsedUrl.origin) && !(isLocalHost && currentIsLocal)) {
    return {
      valid: false,
      error: `This QR belongs to an external domain (${parsedUrl.origin}) and is not part of this ordering app.`,
    }
  }

  const table = parsedUrl.searchParams.get('table') || parsedUrl.searchParams.get('table_no') || ''

  const cafeMatch = parsedUrl.pathname.match(/^\/c\/(\d+)(?:\/menu)?\/?$/i)
  if (cafeMatch) {
    const cafeId = cafeMatch[1]
    const route = `/c/${cafeId}/menu${table ? `?table=${encodeURIComponent(table)}` : ''}`
    return { valid: true, type: 'cafe', id: cafeId, table, route }
  }

  const stallMatch = parsedUrl.pathname.match(/^\/s\/(\d+)(?:\/menu)?\/?$/i)
  if (stallMatch) {
    const stallId = stallMatch[1]
    const route = `/s/${stallId}${table ? `?table=${encodeURIComponent(table)}` : ''}`
    return { valid: true, type: 'stall', id: stallId, table, route }
  }

  const fcMatch = parsedUrl.pathname.match(/^\/fc\/(\d+)(?:\/menu)?\/?$/i)
  if (fcMatch) {
    const foodCourtId = fcMatch[1]
    const route = `/fc/${foodCourtId}${table ? `?table=${encodeURIComponent(table)}` : ''}`
    return { valid: true, type: 'foodcourt', id: foodCourtId, table, route }
  }

  return {
    valid: false,
    error:
      'Unrecognized QR route. Expected a Cafe (/c/:id/menu), Stall (/s/:id), or Food Court (/fc/:id) link.',
  }
}
