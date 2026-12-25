import { apiRequest } from '@/api/client';
import type {
  OrderResponse,
  OrdersListResponse,
  OrderStatus,
  PaymentStatus,
} from '@/types/api';

export type StaffApiPrefix = '/manager' | '/owner' | '/stall';

export interface ListOrdersParams {
  status?: OrderStatus | '';
  payment_status?: PaymentStatus | '';
  table_no?: string;
  customer_phone?: string;
  limit?: number;
  offset?: number;
}

export interface UpdateOrderDetailsPayload {
  table_no?: string | null;
  customer_name?: string | null;
  customer_phone?: string | null;
  payment_method?: string | null;
}

export interface UpdateOrderPaymentPayload {
  payment_status: PaymentStatus;
  payment_method?: string | null;
}

export function createScopedOrdersApi(prefix: StaffApiPrefix) {
  return {
    listOrders(params: ListOrdersParams = {}): Promise<OrdersListResponse> {
      return apiRequest<OrdersListResponse>(`${prefix}/orders`, {
        query: {
          status: params.status || undefined,
          payment_status: params.payment_status || undefined,
          table_no: params.table_no?.trim() || undefined,
          customer_phone: params.customer_phone?.trim() || undefined,
          limit: params.limit,
          offset: params.offset,
        },
      });
    },

    getOrder(orderId: number): Promise<OrderResponse> {
      return apiRequest<OrderResponse>(`${prefix}/orders/${orderId}`);
    },

    updateOrder(
      orderId: number,
      payload: UpdateOrderDetailsPayload,
    ): Promise<OrderResponse> {
      return apiRequest<OrderResponse>(`${prefix}/orders/${orderId}`, {
        method: 'PATCH',
        body: payload,
      });
    },

    updateOrderStatus(
      orderId: number,
      status: OrderStatus,
    ): Promise<OrderResponse> {
      return apiRequest<OrderResponse>(`${prefix}/orders/${orderId}/status`, {
        method: 'PATCH',
        body: { status },
      });
    },

    updateOrderPayment(
      orderId: number,
      payload: UpdateOrderPaymentPayload,
    ): Promise<OrderResponse> {
      return apiRequest<OrderResponse>(`${prefix}/orders/${orderId}/payment`, {
        method: 'PATCH',
        body: payload,
      });
    },

    cancelOrder(orderId: number): Promise<OrderResponse> {
      return apiRequest<OrderResponse>(`${prefix}/orders/${orderId}/cancel`, {
        method: 'POST',
        body: {},
      });
    },
  };
}
