import React, {
  createContext,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { AppState, type AppStateStatus, Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';

import { ApiClientError, authApi, configureApiClient } from '@/api';
import { type AppPortal, resolvePortalForUser } from '@/constants/roles';
import type { Cafe, User } from '@/types/api';

const TOKEN_STORAGE_KEY = 'bitebyte_jwt_token';
const PROFILE_STORAGE_KEY = 'bitebyte_session_profile';

export type AuthStatus =
  | 'bootstrapping'
  | 'authenticated'
  | 'unauthenticated'
  | 'connection_error';

interface StoredProfile {
  user: User;
  cafe: Cafe | null;
}

export interface AuthContextValue {
  status: AuthStatus;
  token: string | null;
  user: User | null;
  cafe: Cafe | null;
  portal: AppPortal | null;
  serverWaking: boolean;
  authNotice: string | null;
  bootstrapError: string | null;
  signIn: (email: string, password: string) => Promise<AppPortal>;
  signOut: (notice?: string | null) => Promise<void>;
  retryBootstrap: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  updateCafe: (cafe: Cafe) => Promise<void>;
  clearAuthNotice: () => void;
}

export const AuthContext = createContext<AuthContextValue | undefined>(undefined);

async function storageGet(key: string): Promise<string | null> {
  try {
    if (Platform.OS === 'web') {
      return typeof window !== 'undefined' ? window.localStorage.getItem(key) : null;
    }
    return await SecureStore.getItemAsync(key);
  } catch {
    return null;
  }
}

async function storageSet(key: string, value: string): Promise<void> {
  if (Platform.OS === 'web') {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(key, value);
    }
    return;
  }
  await SecureStore.setItemAsync(key, value, {
    keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
  });
}

async function storageDelete(key: string): Promise<void> {
  try {
    if (Platform.OS === 'web') {
      if (typeof window !== 'undefined') {
        window.localStorage.removeItem(key);
      }
      return;
    }
    await SecureStore.deleteItemAsync(key);
  } catch {
    // Ignore secure store delete errors during cleanup
  }
}

async function saveSingleSession(
  token: string,
  user: User,
  cafe: Cafe | null,
): Promise<void> {
  await storageSet(TOKEN_STORAGE_KEY, token);
  await storageSet(PROFILE_STORAGE_KEY, JSON.stringify({ user, cafe }));
}

async function clearStoredSession(): Promise<void> {
  await Promise.all([
    storageDelete(TOKEN_STORAGE_KEY),
    storageDelete(PROFILE_STORAGE_KEY),
  ]);
}

async function readStoredSession(): Promise<{
  token: string | null;
  profile: StoredProfile | null;
}> {
  const [token, rawProfile] = await Promise.all([
    storageGet(TOKEN_STORAGE_KEY),
    storageGet(PROFILE_STORAGE_KEY),
  ]);
  if (!token) {
    return { token: null, profile: null };
  }
  if (!rawProfile) {
    return { token, profile: null };
  }
  try {
    const parsed = JSON.parse(rawProfile) as StoredProfile;
    return { token, profile: parsed };
  } catch {
    return { token, profile: null };
  }
}

const UNSUPPORTED_ROLE_MSG =
  'This app is for Cafe & Stall staff only. Please use the BiteByte web portal for Platform Admin or Food Court Manager accounts.';

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [status, setStatus] = useState<AuthStatus>('bootstrapping');
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [cafe, setCafe] = useState<Cafe | null>(null);
  const [portal, setPortal] = useState<AppPortal | null>(null);
  const [serverWaking, setServerWaking] = useState(false);
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [bootstrapError, setBootstrapError] = useState<string | null>(null);

  const tokenRef = useRef<string | null>(null);
  const statusRef = useRef<AuthStatus>('bootstrapping');
  const handlingUnauthorizedRef = useRef(false);
  const lastVerifiedAtRef = useRef<number>(0);

  const applyAuthenticatedState = useCallback(
    (nextToken: string, nextUser: User, nextCafe: Cafe | null, nextPortal: AppPortal) => {
      tokenRef.current = nextToken;
      statusRef.current = 'authenticated';
      lastVerifiedAtRef.current = Date.now();
      setToken(nextToken);
      setUser(nextUser);
      setCafe(nextCafe);
      setPortal(nextPortal);
      setBootstrapError(null);
      setAuthNotice(null);
      setStatus('authenticated');
    },
    [],
  );

  const applyUnauthenticatedState = useCallback((notice: string | null = null) => {
    tokenRef.current = null;
    statusRef.current = 'unauthenticated';
    setToken(null);
    setUser(null);
    setCafe(null);
    setPortal(null);
    setBootstrapError(null);
    setAuthNotice(notice);
    setStatus('unauthenticated');
  }, []);

  const signOut = useCallback(
    async (notice: string | null = null) => {
      await clearStoredSession();
      applyUnauthenticatedState(notice);
    },
    [applyUnauthenticatedState],
  );

  const handleUnauthorized = useCallback(
    (message: string) => {
      if (handlingUnauthorizedRef.current) return;
      handlingUnauthorizedRef.current = true;
      const notice =
        message && !message.toLowerCase().includes('missing')
          ? `${message}. Please sign in again.`
          : 'Your session has expired. Please sign in again.';

      void signOut(notice).finally(() => {
        handlingUnauthorizedRef.current = false;
      });
    },
    [signOut],
  );

  useEffect(() => {
    configureApiClient({
      getToken: () => tokenRef.current,
      onUnauthorized: handleUnauthorized,
      onServerWakingChange: setServerWaking,
    });
  }, [handleUnauthorized]);

  const verifyTokenAndHydrate = useCallback(
    async (candidateToken: string, fallbackProfile: StoredProfile | null) => {
      try {
        const me = await authApi.getMe(candidateToken);
        const resolvedPortal = resolvePortalForUser(me.user, me.cafe);
        if (!resolvedPortal) {
          await clearStoredSession();
          applyUnauthenticatedState(UNSUPPORTED_ROLE_MSG);
          return;
        }
        await saveSingleSession(candidateToken, me.user, me.cafe);
        applyAuthenticatedState(candidateToken, me.user, me.cafe, resolvedPortal);
      } catch (err) {
        if (err instanceof ApiClientError && (err.status === 401 || err.status === 403)) {
          await clearStoredSession();
          const notice =
            err.status === 401
              ? 'Your session has expired. Please sign in again.'
              : err.message;
          applyUnauthenticatedState(notice);
          return;
        }

        // Preserve stored JWT when Render is sleeping or device is briefly offline.
        tokenRef.current = candidateToken;
        if (fallbackProfile?.user) {
          setUser(fallbackProfile.user);
          setCafe(fallbackProfile.cafe ?? null);
        }
        const message =
          err instanceof Error
            ? err.message
            : 'Unable to reach BiteByte server. Please retry.';
        statusRef.current = 'connection_error';
        setBootstrapError(message);
        setStatus('connection_error');
      }
    },
    [applyAuthenticatedState, applyUnauthenticatedState],
  );

  const runBootstrap = useCallback(async () => {
    statusRef.current = 'bootstrapping';
    setStatus('bootstrapping');
    setBootstrapError(null);

    const { token: storedToken, profile } = await readStoredSession();
    if (!storedToken) {
      applyUnauthenticatedState(null);
      return;
    }

    tokenRef.current = storedToken;
    await verifyTokenAndHydrate(storedToken, profile);
  }, [applyUnauthenticatedState, verifyTokenAndHydrate]);

  useEffect(() => {
    void runBootstrap();
  }, [runBootstrap]);

  // Re-validate active session gently when app returns to foreground after >= 60s
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (nextState: AppStateStatus) => {
      if (
        nextState === 'active' &&
        statusRef.current === 'authenticated' &&
        tokenRef.current &&
        Date.now() - lastVerifiedAtRef.current >= 60_000
      ) {
        void authApi
          .getMe(tokenRef.current)
          .then(async (me) => {
            const resolvedPortal = resolvePortalForUser(me.user, me.cafe);
            if (!resolvedPortal) {
              await signOut(UNSUPPORTED_ROLE_MSG);
              return;
            }
            if (tokenRef.current) {
              await saveSingleSession(tokenRef.current, me.user, me.cafe);
              applyAuthenticatedState(tokenRef.current, me.user, me.cafe, resolvedPortal);
            }
          })
          .catch(() => {
            // 401 is handled globally by apiRequest's unauthorizedHandler;
            // transient network errors are ignored during background resume.
          });
      }
    });
    return () => subscription.remove();
  }, [applyAuthenticatedState, signOut]);

  const signIn = useCallback(
    async (email: string, password: string): Promise<AppPortal> => {
      const response = await authApi.login({
        email: email.trim().toLowerCase(),
        password,
      });

      const resolvedPortal = resolvePortalForUser(response.user, response.cafe);
      if (!resolvedPortal) {
        throw new ApiClientError({
          status: 403,
          message: UNSUPPORTED_ROLE_MSG,
        });
      }

      // Enforce strictly one active session on device by overwriting SecureStore
      await saveSingleSession(response.access_token, response.user, response.cafe);
      applyAuthenticatedState(
        response.access_token,
        response.user,
        response.cafe,
        resolvedPortal,
      );
      return resolvedPortal;
    },
    [applyAuthenticatedState],
  );

  const retryBootstrap = useCallback(async () => {
    await runBootstrap();
  }, [runBootstrap]);

  const refreshProfile = useCallback(async () => {
    const activeToken = tokenRef.current;
    if (!activeToken) return;
    const me = await authApi.getMe(activeToken);
    const resolvedPortal = resolvePortalForUser(me.user, me.cafe);
    if (!resolvedPortal) {
      await signOut(UNSUPPORTED_ROLE_MSG);
      return;
    }
    await saveSingleSession(activeToken, me.user, me.cafe);
    applyAuthenticatedState(activeToken, me.user, me.cafe, resolvedPortal);
  }, [applyAuthenticatedState, signOut]);

  const updateCafe = useCallback(
    async (nextCafe: Cafe) => {
      setCafe(nextCafe);
      if (user) {
        await storageSet(PROFILE_STORAGE_KEY, JSON.stringify({ user, cafe: nextCafe }));
      }
    },
    [user],
  );

  const clearAuthNotice = useCallback(() => {
    setAuthNotice(null);
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      status,
      token,
      user,
      cafe,
      portal,
      serverWaking,
      authNotice,
      bootstrapError,
      signIn,
      signOut,
      retryBootstrap,
      refreshProfile,
      updateCafe,
      clearAuthNotice,
    }),
    [
      status,
      token,
      user,
      cafe,
      portal,
      serverWaking,
      authNotice,
      bootstrapError,
      signIn,
      signOut,
      retryBootstrap,
      refreshProfile,
      updateCafe,
      clearAuthNotice,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
