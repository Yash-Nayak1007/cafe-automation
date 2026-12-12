/**
 * Extract human-readable error messages and per-field Marshmallow validation errors
 * from Axios error responses returned by the Flask backend.
 */
export function parseApiError(error, fallbackMessage = 'Something went wrong. Please try again.') {
  const status = error?.response?.status ?? null
  const data = error?.response?.data

  if (!data || typeof data !== 'object') {
    if (error?.message === 'Network Error') {
      return {
        status,
        message: 'Unable to reach the server. Please verify the backend is running.',
        fieldErrors: {},
      }
    }
    return {
      status,
      message: error?.message || fallbackMessage,
      fieldErrors: {},
    }
  }

  const fieldErrors = {}
  const details = data.details

  if (details && typeof details === 'object' && !Array.isArray(details)) {
    flattenDetails(details, '', fieldErrors)
  }

  let message = data.error || fallbackMessage
  const firstFieldMessages = Object.values(fieldErrors).filter(Boolean)
  if (message === 'Validation failed' && firstFieldMessages.length > 0) {
    message = firstFieldMessages[0]
  } else if (Array.isArray(details) && details.length > 0) {
    message = `${message}: ${details.join(', ')}`
  }

  return {
    status,
    message,
    fieldErrors,
  }
}

function flattenDetails(obj, prefix, target) {
  for (const [key, value] of Object.entries(obj)) {
    const path = prefix ? `${prefix}.${key}` : key
    if (Array.isArray(value)) {
      const text = value
        .map((item) => (typeof item === 'string' ? item : JSON.stringify(item)))
        .join(', ')
      if (text) {
        target[path] = text
        if (!prefix) {
          target[key] = text
        }
      }
    } else if (value && typeof value === 'object') {
      flattenDetails(value, path, target)
    } else if (typeof value === 'string') {
      target[path] = value
    }
  }
}
