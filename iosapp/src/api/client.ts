import {
  API_BASE_URL,
  COLD_START_TIMEOUT_MS,
  IS_API_CONFIGURED,
  REQUEST_TIMEOUT_MS,
  SLOW_REQUEST_THRESHOLD_MS,
} from '@/constants/config';

export type FieldErrors = Record<string, string>;

export class ApiClientError extends Error {
  status: number | null;
  fieldErrors: FieldErrors;
  code: string | null;
  details: unknown;
  isNetworkError: boolean;
  isTimeout: boolean;
  isUnauthorized: boolean;
  isColdStartLikely: boolean;

  constructor(params: {
    message: string;
    status?: number | null;
    fieldErrors?: FieldErrors;
    code?: string | null;
    details?: unknown;
    isNetworkError?: boolean;
    isTimeout?: boolean;
    isColdStartLikely?: boolean;
  }) {
    super(params.message);
    this.name = 'ApiClientError';
    this.status = params.status ?? null;
    this.fieldErrors = params.fieldErrors ?? {};
    this.code = params.code ?? null;
    this.details = params.details;
    this.isNetworkError = Boolean(params.isNetworkError);
    this.isTimeout = Boolean(params.isTimeout);
    this.isUnauthorized = this.status === 401;
    this.isColdStartLikely = Boolean(params.isColdStartLikely);
  }
}

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  query?: Record<string, string | number | boolean | undefined | null>;
  headers?: Record<string, string>;
  tokenOverride?: string | null;
  skipAuth?: boolean;
  skipUnauthorizedHandler?: boolean;
  timeoutMs?: number;
  retryOnColdStart?: boolean;
  maxRetries?: number;
}

type TokenGetter = () => string | null;
type UnauthorizedHandler = (message: string) => void;
type ServerWakeListener = (waking: boolean) => void;

let authTokenGetter: TokenGetter = () => null;
let unauthorizedHandler: UnauthorizedHandler | null = null;
let serverWakeListener: ServerWakeListener | null = null;
let activeWakeSignals = 0;

export function configureApiClient(handlers: {
  getToken: TokenGetter;
  onUnauthorized: UnauthorizedHandler;
  onServerWakingChange?: ServerWakeListener;
}): void {
  authTokenGetter = handlers.getToken;
  unauthorizedHandler = handlers.onUnauthorized;
  serverWakeListener = handlers.onServerWakingChange ?? null;
}

function beginWakeSignal(): () => void {
  let signaled = false;
  return () => {
    if (signaled) return;
    signaled = true;
    activeWakeSignals += 1;
    if (activeWakeSignals === 1) {
      serverWakeListener?.(true);
    }
  };
}

function endWakeSignal(didSignal: boolean): void {
  if (!didSignal) return;
  activeWakeSignals = Math.max(0, activeWakeSignals - 1);
  if (activeWakeSignals === 0) {
    serverWakeListener?.(false);
  }
}

function flattenDetails(
  obj: Record<string, unknown>,
  prefix: string,
  target: FieldErrors,
): void {
  for (const [key, value] of Object.entries(obj)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (Array.isArray(value)) {
      const text = value
        .map((item) => (typeof item === 'string' ? item : JSON.stringify(item)))
        .join(', ');
      if (text) {
        target[path] = text;
        if (!prefix) target[key] = text;
      }
    } else if (value && typeof value === 'object') {
      flattenDetails(value as Record<string, unknown>, path, target);
    } else if (typeof value === 'string') {
      target[path] = value;
    }
  }
}

function parseErrorPayload(
  status: number,
  rawBody: unknown,
  fallbackMessage: string,
): ApiClientError {
  if (!rawBody || typeof rawBody !== 'object') {
    const coldStartGateway = status === 502 || status === 503 || status === 504;
    return new ApiClientError({
      status,
      message: coldStartGateway
        ? 'The BiteByte server is waking up. Please try again in a few seconds.'
        : fallbackMessage,
      isColdStartLikely: coldStartGateway,
    });
  }

  const record = rawBody as Record<string, unknown>;
  const details = record.details;
  const fieldErrors: FieldErrors = {};
  let code: string | null = null;

  if (details && typeof details === 'object' && !Array.isArray(details)) {
    const detailObj = details as Record<string, unknown>;
    if (typeof detailObj.code === 'string') {
      code = detailObj.code;
    }
    flattenDetails(detailObj, '', fieldErrors);
  }

  let message =
    typeof record.error === 'string' && record.error.trim().length > 0
      ? record.error
      : fallbackMessage;

  const firstFieldMsg = Object.values(fieldErrors).find(Boolean);
  if (message === 'Validation failed' && firstFieldMsg) {
    message = firstFieldMsg;
  } else if (Array.isArray(details) && details.length > 0) {
    message = `${message}: ${details.join(', ')}`;
  }

  return new ApiClientError({
    status,
    message,
    fieldErrors,
    code,
    details,
    isColdStartLikely: status === 502 || status === 503 || status === 504,
  });
}

function buildUrl(
  path: string,
  query?: Record<string, string | number | boolean | undefined | null>,
): string {
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  const base = `${API_BASE_URL}${normalizedPath}`;
  if (!query) return base;

  const search = new URLSearchParams();
  for (const [key, val] of Object.entries(query)) {
    if (val !== undefined && val !== null && val !== '') {
      search.append(key, String(val));
    }
  }
  const qs = search.toString();
  return qs ? `${base}?${qs}` : base;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isColdStartStatus(status: number): boolean {
  return status === 502 || status === 503 || status === 504;
}

export async function apiRequest<T>(
  path: string,
  options: RequestOptions = {},
): Promise<T> {
  if (!IS_API_CONFIGURED) {
    throw new ApiClientError({
      message:
        'EXPO_PUBLIC_API_URL is not configured. Check iosapp/.env or eas.json.',
      isNetworkError: true,
    });
  }

  const method = options.method ?? 'GET';
  const url = buildUrl(path, options.query);
  const canRetryColdStart =
    options.retryOnColdStart ?? method === 'GET';
  const maxRetries = canRetryColdStart ? (options.maxRetries ?? (method === 'GET' ? 2 : 1)) : 0;

  let attempt = 0;
  let didSignalWake = false;
  const triggerWake = beginWakeSignal();

  try {
    while (true) {
      attempt += 1;
      const timeoutMs =
        attempt > 1
          ? Math.max(options.timeoutMs ?? REQUEST_TIMEOUT_MS, COLD_START_TIMEOUT_MS)
          : (options.timeoutMs ?? REQUEST_TIMEOUT_MS);

      const controller = new AbortController();
      let timedOut = false;

      const slowTimer = setTimeout(() => {
        didSignalWake = true;
        triggerWake();
      }, SLOW_REQUEST_THRESHOLD_MS);

      const timeoutTimer = setTimeout(() => {
        timedOut = true;
        controller.abort();
      }, timeoutMs);

      const headers: Record<string, string> = {
        Accept: 'application/json',
        ...(options.headers ?? {}),
      };

      if (options.body !== undefined && !headers['Content-Type']) {
        headers['Content-Type'] = 'application/json';
      }

      const token = options.tokenOverride ?? (options.skipAuth ? null : authTokenGetter());
      if (token && !headers.Authorization) {
        headers.Authorization = `Bearer ${token}`;
      }

      try {
        const response = await fetch(url, {
          method,
          headers,
          body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
          signal: controller.signal,
        });

        clearTimeout(slowTimer);
        clearTimeout(timeoutTimer);

        const rawText = await response.text();
        let parsedBody: unknown = null;
        if (rawText) {
          try {
            parsedBody = JSON.parse(rawText);
          } catch {
            parsedBody = null;
          }
        }

        if (response.ok) {
          return (parsedBody ?? {}) as T;
        }

        if (
          isColdStartStatus(response.status) &&
          attempt <= maxRetries
        ) {
          didSignalWake = true;
          triggerWake();
          await sleep(attempt === 1 ? 1500 : 3000);
          continue;
        }

        const apiError = parseErrorPayload(
          response.status,
          parsedBody,
          `Request failed (${response.status})`,
        );

        if (
          apiError.isUnauthorized &&
          !options.skipUnauthorizedHandler &&
          Boolean(token)
        ) {
          unauthorizedHandler?.(apiError.message);
        }

        throw apiError;
      } catch (err) {
        clearTimeout(slowTimer);
        clearTimeout(timeoutTimer);

        if (err instanceof ApiClientError) {
          throw err;
        }

        const isAbort =
          timedOut ||
          (err instanceof Error && err.name === 'AbortError');

        if (attempt <= maxRetries) {
          didSignalWake = true;
          triggerWake();
          await sleep(attempt === 1 ? 1200 : 2500);
          continue;
        }

        if (isAbort) {
          throw new ApiClientError({
            message:
              'The server took too long to respond (Render cold start or slow network). Please try again.',
            isNetworkError: true,
            isTimeout: true,
            isColdStartLikely: true,
          });
        }

        throw new ApiClientError({
          message:
            'Unable to reach the BiteByte server. Please check your internet connection and retry.',
          isNetworkError: true,
          isColdStartLikely: false,
        });
      }
    }
  } finally {
    endWakeSignal(didSignalWake);
  }
}
