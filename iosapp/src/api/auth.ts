import { apiRequest } from '@/api/client';
import { COLD_START_TIMEOUT_MS } from '@/constants/config';
import type {
  AnnouncementsResponse,
  ChangePasswordRequest,
  HealthResponse,
  LoginRequest,
  LoginResponse,
  MeResponse,
  MessageResponse,
  RefreshResponse,
} from '@/types/api';

export const authApi = {
  getHealth(): Promise<HealthResponse> {
    return apiRequest<HealthResponse>('/health', {
      skipAuth: true,
      timeoutMs: COLD_START_TIMEOUT_MS,
      retryOnColdStart: true,
      maxRetries: 2,
    });
  },

  login(payload: LoginRequest): Promise<LoginResponse> {
    return apiRequest<LoginResponse>('/auth/login', {
      method: 'POST',
      body: payload,
      skipAuth: true,
      skipUnauthorizedHandler: true,
      timeoutMs: COLD_START_TIMEOUT_MS,
      retryOnColdStart: true,
      maxRetries: 1,
    });
  },

  getMe(tokenOverride?: string): Promise<MeResponse> {
    return apiRequest<MeResponse>('/auth/me', {
      tokenOverride,
      timeoutMs: COLD_START_TIMEOUT_MS,
      retryOnColdStart: true,
      maxRetries: 1,
    });
  },

  refreshToken(): Promise<RefreshResponse> {
    return apiRequest<RefreshResponse>('/auth/refresh', {
      method: 'POST',
      body: {},
    });
  },

  changePassword(payload: ChangePasswordRequest): Promise<MessageResponse> {
    return apiRequest<MessageResponse>('/auth/change-password', {
      method: 'POST',
      body: payload,
    });
  },

  getAnnouncements(): Promise<AnnouncementsResponse> {
    return apiRequest<AnnouncementsResponse>('/auth/announcements');
  },
};
