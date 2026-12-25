import { apiRequest } from '@/api/client';
import type {
  FoodCourtDetailsResponse,
  FoodCourtDisplayResponse,
  FoodCourtMenuResponse,
  FoodCourtOrderCreateRequest,
  FoodCourtOrderResponse,
  FoodCourtOrdersListResponse,
  FoodCourtQuoteRequest,
  FoodCourtQuoteResponse,
  FoodCourtsListResponse,
  RazorpayGatewayStatusResponse,
  RazorpayPaymentResponse,
} from '@/types/api';

export const foodCourtApi = {
  listFoodCourts(params?: {
    search?: string;
    limit?: number;
    offset?: number;
  }): Promise<FoodCourtsListResponse> {
    return apiRequest<FoodCourtsListResponse>('/foodcourt', {
      query: params,
    });
  },

  getFoodCourt(
    foodCourtId: number,
    tableNo?: string | null,
  ): Promise<FoodCourtDetailsResponse> {
    return apiRequest<FoodCourtDetailsResponse>(`/foodcourt/${foodCourtId}`, {
      query: { table: tableNo ?? undefined },
    });
  },

  getMenu(
    foodCourtId: number,
    params?: {
      cafe_id?: number;
      is_veg?: boolean;
      available_only?: boolean;
      search?: string;
    },
  ): Promise<FoodCourtMenuResponse> {
    return apiRequest<FoodCourtMenuResponse>(
      `/foodcourt/${foodCourtId}/menu`,
      { query: params },
    );
  },

  quoteOrder(
    foodCourtId: number,
    payload: FoodCourtQuoteRequest,
  ): Promise<FoodCourtQuoteResponse> {
    return apiRequest<FoodCourtQuoteResponse>(
      `/foodcourt/${foodCourtId}/orders/quote`,
      {
        method: 'POST',
        body: payload,
        retryOnColdStart: true,
        maxRetries: 1,
      },
    );
  },

  createOrder(
    foodCourtId: number,
    payload: FoodCourtOrderCreateRequest,
  ): Promise<FoodCourtOrderResponse> {
    return apiRequest<FoodCourtOrderResponse>(
      `/foodcourt/${foodCourtId}/orders`,
      {
        method: 'POST',
        body: payload,
        retryOnColdStart: false,
      },
    );
  },

  lookupOrders(
    foodCourtId: number,
    params: {
      customer_phone?: string;
      table_no?: string;
      limit?: number;
      offset?: number;
    },
  ): Promise<FoodCourtOrdersListResponse> {
    return apiRequest<FoodCourtOrdersListResponse>(
      `/foodcourt/${foodCourtId}/orders`,
      { query: params },
    );
  },

  getOrder(
    foodCourtId: number,
    fcOrderId: number,
  ): Promise<FoodCourtOrderResponse> {
    return apiRequest<FoodCourtOrderResponse>(
      `/foodcourt/${foodCourtId}/orders/${fcOrderId}`,
    );
  },

  cancelOrder(
    foodCourtId: number,
    fcOrderId: number,
    payload?: { order_id?: number; cafe_id?: number },
  ): Promise<FoodCourtOrderResponse> {
    return apiRequest<FoodCourtOrderResponse>(
      `/foodcourt/${foodCourtId}/orders/${fcOrderId}/cancel`,
      {
        method: 'POST',
        body: payload ?? {},
        retryOnColdStart: false,
      },
    );
  },

  cancelStallOrder(
    foodCourtId: number,
    fcOrderId: number,
    orderId: number,
  ): Promise<FoodCourtOrderResponse> {
    return apiRequest<FoodCourtOrderResponse>(
      `/foodcourt/${foodCourtId}/orders/${fcOrderId}/stalls/${orderId}/cancel`,
      {
        method: 'POST',
        retryOnColdStart: false,
      },
    );
  },

  getReadyDisplay(foodCourtId: number): Promise<FoodCourtDisplayResponse> {
    return apiRequest<FoodCourtDisplayResponse>(
      `/foodcourt/${foodCourtId}/display`,
    );
  },

  getRazorpayStatus(): Promise<RazorpayGatewayStatusResponse> {
    return apiRequest<RazorpayGatewayStatusResponse>(
      '/foodcourt/payments/razorpay/status',
    );
  },

  createRazorpayOrder(
    foodCourtId: number,
    fcOrderId: number,
  ): Promise<RazorpayPaymentResponse> {
    return apiRequest<RazorpayPaymentResponse>(
      `/foodcourt/${foodCourtId}/payments/razorpay/order`,
      {
        method: 'POST',
        body: { fc_order_id: fcOrderId },
        retryOnColdStart: false,
      },
    );
  },

  verifyRazorpayPayment(
    foodCourtId: number,
    payload: {
      fc_order_id: number;
      razorpay_order_id: string;
      razorpay_payment_id: string;
      razorpay_signature: string;
    },
  ): Promise<FoodCourtOrderResponse> {
    return apiRequest<FoodCourtOrderResponse>(
      `/foodcourt/${foodCourtId}/payments/razorpay/verify`,
      {
        method: 'POST',
        body: payload,
        retryOnColdStart: false,
      },
    );
  },

  recordRazorpayFailure(
    foodCourtId: number,
    payload: {
      fc_order_id: number;
      razorpay_order_id?: string | null;
      reason?: string | null;
    },
  ): Promise<FoodCourtOrderResponse> {
    return apiRequest<FoodCourtOrderResponse>(
      `/foodcourt/${foodCourtId}/payments/razorpay/failed`,
      {
        method: 'POST',
        body: payload,
        retryOnColdStart: false,
      },
    );
  },
};
