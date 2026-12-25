import { apiRequest } from '@/api/client';
import { createScopedOrdersApi } from '@/api/orders';
import type {
  Cafe,
  OrderResponse,
  StallPickupVerifyResponse,
  StallQueueResponse,
  StallTodayResponse,
} from '@/types/api';

const scopedStall = createScopedOrdersApi('/stall');

export const stallApi = {
  ...scopedStall,

  getOrdersQueue(): Promise<StallQueueResponse> {
    return apiRequest<StallQueueResponse>('/stall/orders/queue');
  },

  verifyPickup(payload: {
    token_label: string;
    pickup_code: string;
  }): Promise<StallPickupVerifyResponse> {
    return apiRequest<StallPickupVerifyResponse>('/stall/orders/verify-pickup', {
      method: 'POST',
      body: payload,
    });
  },

  handoverOrder(orderId: number): Promise<OrderResponse> {
    return apiRequest<OrderResponse>(`/stall/orders/${orderId}/handover`, {
      method: 'PATCH',
      body: {},
    });
  },

  getToday(): Promise<StallTodayResponse> {
    return apiRequest<StallTodayResponse>('/stall/today');
  },

  updateCafe(payload: { is_open?: boolean }): Promise<{ cafe: Cafe }> {
    return apiRequest<{ cafe: Cafe }>('/stall/cafe', {
      method: 'PATCH',
      body: payload,
    });
  },
};
