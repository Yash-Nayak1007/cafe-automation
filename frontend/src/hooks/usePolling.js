import { useCallback, useEffect, useRef, useState } from 'react'

/**
 * Run an async callback immediately (optional) and on a fixed interval.
 */
export function usePolling(callback, intervalMs = 7000, { enabled = true, immediate = true } = {}) {
  const savedCallback = useRef(callback)
  const [isRefreshing, setIsRefreshing] = useState(false)
  const [lastUpdated, setLastUpdated] = useState(null)

  useEffect(() => {
    savedCallback.current = callback
  }, [callback])

  const refreshNow = useCallback(async () => {
    setIsRefreshing(true)
    try {
      await savedCallback.current()
      setLastUpdated(new Date())
    } finally {
      setIsRefreshing(false)
    }
  }, [])

  useEffect(() => {
    if (!enabled) return undefined

    let active = true
    const run = async () => {
      if (!active) return
      setIsRefreshing(true)
      try {
        await savedCallback.current()
        if (active) setLastUpdated(new Date())
      } finally {
        if (active) setIsRefreshing(false)
      }
    }

    if (immediate) {
      run()
    }

    const timer = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
        return
      }
      run()
    }, intervalMs)

    return () => {
      active = false
      clearInterval(timer)
    }
  }, [enabled, immediate, intervalMs])

  return { isRefreshing, lastUpdated, refreshNow }
}
