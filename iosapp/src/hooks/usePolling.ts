import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, type AppStateStatus } from 'react-native';

interface UsePollingOptions {
  enabled?: boolean;
  immediate?: boolean;
}

/**
 * Foreground-only interval poller that pauses when the iOS app moves to the background
 * and triggers an immediate sync when the app returns to active state.
 */
export function usePolling(
  callback: () => Promise<void> | void,
  intervalMs: number,
  { enabled = true, immediate = true }: UsePollingOptions = {},
) {
  const savedCallback = useRef(callback);
  const inFlightRef = useRef(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);

  useEffect(() => {
    savedCallback.current = callback;
  }, [callback]);

  const execute = useCallback(async () => {
    if (inFlightRef.current) return;
    inFlightRef.current = true;
    setIsRefreshing(true);
    try {
      await savedCallback.current();
      setLastUpdated(new Date());
    } finally {
      inFlightRef.current = false;
      setIsRefreshing(false);
    }
  }, []);

  useEffect(() => {
    if (!enabled) return;

    if (immediate) {
      void execute();
    }

    let timer: ReturnType<typeof setInterval> | null = null;

    const startTimer = () => {
      if (timer) clearInterval(timer);
      timer = setInterval(() => {
        if (AppState.currentState === 'active') {
          void execute();
        }
      }, intervalMs);
    };

    startTimer();

    const sub = AppState.addEventListener('change', (nextState: AppStateStatus) => {
      if (nextState === 'active') {
        void execute();
        startTimer();
      } else if (timer) {
        clearInterval(timer);
        timer = null;
      }
    });

    return () => {
      if (timer) clearInterval(timer);
      sub.remove();
    };
  }, [enabled, execute, immediate, intervalMs]);

  return {
    isRefreshing,
    lastUpdated,
    refreshNow: execute,
  };
}
