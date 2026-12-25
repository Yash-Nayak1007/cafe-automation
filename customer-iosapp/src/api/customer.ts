import { apiRequest } from '@/api/client';
import type {
  CafeDetailsResponse,
  CafeMenuResponse,
  CafesListResponse,
  CustomerOrderCreateRequest,
  MenuItem,
  OrderQuoteRequest,
  OrderQuoteResponse,
  OrderResponse,
  OrdersListResponse,
  OutletType,
  RazorpayGatewayStatusResponse,
  RazorpayPaymentResponse,
} from '@/types/api';

export const customerApi = {
  listCafes(params?: {
    search?: string;
    outlet_type?: OutletType | 'all';
    limit?: number;
    offset?: number;
  }): Promise<CafesListResponse> {
    return apiRequest<CafesListResponse>('/customer/cafes', {
      query: {
        search: params?.search,
        outlet_type:
          params?.outlet_type && params.outlet_type !== 'all'
            ? params.outlet_type
            : params?.outlet_type === 'all'
              ? 'all'
              : undefined,
        limit: params?.limit,
        offset: params?.offset,
      },
    });
  },

  getCafe(cafeId: number, tableNo?: string | null): Promise<CafeDetailsResponse> {
    return apiRequest<CafeDetailsResponse>(`/customer/cafes/${cafeId}`, {
      query: { table: tableNo ?? undefined },
    });
  },

  getCafeMenu(
    cafeId: number,
    params?: {
      category_id?: number;
      is_veg?: boolean;
      available_only?: boolean;
      search?: string;
    },
  ): Promise<CafeMenuResponse> {
    return apiRequest<CafeMenuResponse>(`/customer/cafes/${cafeId}/menu`, {
      query: params,
    });
  },

  getMenuItem(cafeId: number, itemId: number): Promise<{ item: MenuItem }> {
    return apiRequest<{ item: MenuItem }>(
      `/customer/cafes/${cafeId}/items/${itemId}`,
    );
  },

  quoteOrder(
    cafeId: number,
    payload: OrderQuoteRequest,
  ): Promise<OrderQuoteResponse> {
    return apiRequest<OrderQuoteResponse>(
      `/customer/cafes/${cafeId}/orders/quote`,
      {
        method: 'POST',
        body: payload,
        retryOnColdStart: true,
        maxRetries: 1,
      },
    );
  },

  createOrder(
    cafeId: number,
    payload: CustomerOrderCreateRequest,
  ): Promise<OrderResponse> {
    return apiRequest<OrderResponse>(`/customer/cafes/${cafeId}/orders`, {
      method: 'POST',
      body: payload,
      retryOnColdStart: false,
    });
  },

  lookupOrders(
    cafeId: number,
    params: {
      customer_phone?: string;
      table_no?: string;
      limit?: number;
      offset?: number;
    },
  ): Promise<OrdersListResponse> {
    return apiRequest<OrdersListResponse>(`/customer/cafes/${cafeId}/orders`, {
      query: params,
    });
  },

  getOrder(cafeId: number, orderId: number): Promise<OrderResponse> {
    return apiRequest<OrderResponse>(
      `/customer/cafes/${cafeId}/orders/${orderId}`,
    );
  },

  cancelOrder(cafeId: number, orderId: number): Promise<OrderResponse> {
    return apiRequest<OrderResponse>(
      `/customer/cafes/${cafeId}/orders/${orderId}/cancel`,
      {
        method: 'POST',
        retryOnColdStart: false,
      },
    );
  },

  getRazorpayStatus(): Promise<RazorpayGatewayStatusResponse> {
    return apiRequest<RazorpayGatewayStatusResponse>(
      '/customer/payments/razorpay/status',
    );
  },

  createRazorpayOrder(
    cafeId: number,
    orderId: number,
  ): Promise<RazorpayPaymentResponse> {
    return apiRequest<RazorpayPaymentResponse>(
      `/customer/cafes/${cafeId}/payments/razorpay/order`,
      {
        method: 'POST',
        body: { order_id: orderId },
        retryOnColdStart: false,
      },
    );
  },

  verifyRazorpayPayment(
    cafeId: number,
    payload: {
      order_id: number;
      razorpay_order_id: string;
      razorpay_payment_id: string;
      razorpay_signature: string;
    },
  ): Promise<OrderResponse> {
    return apiRequest<OrderResponse>(
      `/customer/cafes/${cafeId}/payments/razorpay/verify`,
      {
        method: 'POST',
        body: payload,
        retryOnColdStart: false,
      },
    );
  },

  recordRazorpayFailure(
    cafeId: number,
    payload: {
      order_id: number;
      razorpay_order_id?: string | null;
      reason?: string | null;
    },
  ): Promise<OrderResponse> {
    return apiRequest<OrderResponse>(
      `/customer/cafes/${cafeId}/payments/razorpay/failed`,
      {
        method: 'POST',
        body: payload,
        retryOnColdStart: false,
      },
    );
  },
};
