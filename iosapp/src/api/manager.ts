import { apiRequest } from '@/api/client';
import { createScopedMenuApi } from '@/api/menu';
import { createScopedOrdersApi } from '@/api/orders';
import type { OrderStatus, OrdersListResponse, ShiftSummaryResponse } from '@/types/api';

const scopedOrders = createScopedOrdersApi('/manager');
const scopedMenu = createScopedMenuApi('/manager');

export const managerApi = {
  ...scopedOrders,
  ...scopedMenu,

  getShiftSummary(): Promise<ShiftSummaryResponse> {
    return apiRequest<ShiftSummaryResponse>('/manager/shift-summary');
  },

  getOrdersQueue(params: {
    status?: OrderStatus | '';
    limit?: number;
    offset?: number;
  } = {}): Promise<OrdersListResponse> {
    return apiRequest<OrdersListResponse>('/manager/orders/queue', {
      query: {
        status: params.status || undefined,
        limit: params.limit,
        offset: params.offset,
      },
    });
  },
};
