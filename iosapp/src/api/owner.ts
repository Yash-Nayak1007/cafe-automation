import { apiRequest } from '@/api/client';
import { createScopedMenuApi } from '@/api/menu';
import { createScopedOrdersApi } from '@/api/orders';
import type {
  Cafe,
  CafeUpdatePayload,
  MessageResponse,
  OwnerDashboardResponse,
  StaffCreatePayload,
  StaffListResponse,
  StaffRole,
  StaffUpdatePayload,
  SubscriptionResponse,
  TopItemsResponse,
  User,
} from '@/types/api';

const scopedOrders = createScopedOrdersApi('/owner');
const scopedMenu = createScopedMenuApi('/owner');

export const ownerApi = {
  ...scopedOrders,
  ...scopedMenu,

  getDashboard(): Promise<OwnerDashboardResponse> {
    return apiRequest<OwnerDashboardResponse>('/owner/dashboard');
  },

  getTopItems(params: { days?: number; limit?: number } = {}): Promise<TopItemsResponse> {
    return apiRequest<TopItemsResponse>('/owner/analytics/top-items', {
      query: params,
    });
  },

  getSubscription(): Promise<SubscriptionResponse> {
    return apiRequest<SubscriptionResponse>('/owner/subscription');
  },

  getCafe(): Promise<{ cafe: Cafe }> {
    return apiRequest<{ cafe: Cafe }>('/owner/cafe');
  },

  updateCafe(payload: CafeUpdatePayload): Promise<{ cafe: Cafe }> {
    return apiRequest<{ cafe: Cafe }>('/owner/cafe', {
      method: 'PATCH',
      body: payload,
    });
  },

  listStaff(params: {
    role?: StaffRole | '';
    is_active?: boolean;
    search?: string;
    limit?: number;
    offset?: number;
  } = {}): Promise<StaffListResponse> {
    return apiRequest<StaffListResponse>('/owner/staff', {
      query: {
        role: params.role || undefined,
        is_active: params.is_active,
        search: params.search?.trim() || undefined,
        limit: params.limit,
        offset: params.offset,
      },
    });
  },

  createStaff(payload: StaffCreatePayload): Promise<{ user: User }> {
    return apiRequest<{ user: User }>('/owner/staff', {
      method: 'POST',
      body: payload,
    });
  },

  updateStaff(
    userId: number,
    payload: StaffUpdatePayload,
  ): Promise<{ user: User }> {
    return apiRequest<{ user: User }>(`/owner/staff/${userId}`, {
      method: 'PATCH',
      body: payload,
    });
  },

  deleteStaff(userId: number): Promise<MessageResponse> {
    return apiRequest<MessageResponse>(`/owner/staff/${userId}`, {
      method: 'DELETE',
    });
  },
};
