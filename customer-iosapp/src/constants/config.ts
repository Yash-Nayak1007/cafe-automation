const rawApiUrl = (process.env.EXPO_PUBLIC_API_URL ?? '').trim().replace(/\/+$/, '');

export const API_BASE_URL = rawApiUrl;
export const IS_API_CONFIGURED = rawApiUrl.length > 0;

export const REQUEST_TIMEOUT_MS = 25_000;
export const COLD_START_TIMEOUT_MS = 55_000;
export const SLOW_REQUEST_THRESHOLD_MS = 3_500;
export const ORDER_POLL_INTERVAL_MS = 6_000;
export const DISPLAY_POLL_INTERVAL_MS = 5_000;
