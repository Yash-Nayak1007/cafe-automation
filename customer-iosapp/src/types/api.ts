export type OutletType = 'cafe' | 'stall';
export type OrderStatus = 'pending' | 'preparing' | 'ready' | 'served' | 'cancelled';
export type PaymentStatus = 'pending' | 'paid' | 'failed';
export type PaymentMode = 'online' | 'counter';

export interface PublicFoodCourtRef {
  food_court_id: number;
  name: string;
  slug: string;
}

export interface PublicCafe {
  cafe_id: number;
  food_court_id: number | null;
  outlet_type: OutletType;
  token_prefix: string;
  name: string;
  slug: string;
  phone: string | null;
  address: string | null;
  cuisine: string | null;
  logo_url: string | null;
  is_open: boolean;
  status: string;
  currency: string;
  tax_percent: number;
  online_incentive_type: 'none' | 'percent' | 'flat';
  online_incentive_value: number;
  online_incentive_cap: number | null;
  prioritise_paid_orders: boolean;
  table_valid?: boolean;
  table_message?: string;
  food_court?: PublicFoodCourtRef;
}

export interface PublicFoodCourt {
  food_court_id: number;
  name: string;
  slug: string;
  address: string | null;
  logo_url: string | null;
  contact_phone: string | null;
  contact_email: string | null;
  is_active: boolean;
  table_valid?: boolean;
  table_message?: string;
  stalls?: PublicCafe[];
}

export interface ItemVariant {
  variant_id: number;
  item_id: number;
  label: string;
  price: number;
  is_default: boolean;
}

export interface Addon {
  addon_id: number;
  group_id: number;
  name: string;
  price: number;
  is_available: boolean;
}

export interface AddonGroup {
  group_id: number;
  cafe_id: number;
  name: string;
  min_select: number;
  max_select: number;
  addons?: Addon[];
}

export interface MenuItem {
  item_id: number;
  cafe_id: number;
  category_id: number | null;
  category_name: string | null;
  name: string;
  description: string | null;
  base_price: number;
  image_url: string | null;
  is_veg: boolean;
  is_available: boolean;
  is_deleted: boolean;
  prep_time_min: number | null;
  available_from: string | null;
  available_to: string | null;
  within_schedule?: boolean;
  schedule_status?: string;
  availability_status?: string;
  is_orderable?: boolean;
  variants?: ItemVariant[];
  addon_groups?: AddonGroup[];
}

export interface CustomerMenuCategory {
  category_id: number;
  cafe_id: number;
  name: string;
  display_order: number;
  is_active: boolean;
  items: MenuItem[];
}

export interface FoodCourtStallMenu {
  cafe_id: number;
  outlet_type: OutletType;
  token_prefix: string;
  name: string;
  slug: string;
  cuisine: string | null;
  logo_url: string | null;
  is_open: boolean;
  currency: string;
  tax_percent: number;
  online_incentive_type: 'none' | 'percent' | 'flat';
  online_incentive_value: number;
  online_incentive_cap: number | null;
  categories: CustomerMenuCategory[];
}

export interface CafesListResponse {
  cafes: PublicCafe[];
  total: number;
  limit: number;
  offset: number;
}

export interface CafeDetailsResponse {
  cafe: PublicCafe;
}

export interface CafeMenuResponse {
  cafe: PublicCafe;
  categories: CustomerMenuCategory[];
}

export interface FoodCourtsListResponse {
  food_courts: PublicFoodCourt[];
  total: number;
  limit: number;
  offset: number;
}

export interface FoodCourtDetailsResponse {
  food_court: PublicFoodCourt;
}

export interface FoodCourtMenuResponse {
  food_court: PublicFoodCourt;
  stalls: FoodCourtStallMenu[];
}

export interface OrderItemInput {
  item_id: number;
  variant_id?: number | null;
  addon_ids?: number[];
  quantity: number;
  notes?: string | null;
}

export interface OrderQuoteRequest {
  items: OrderItemInput[];
  discount_code?: string | null;
  payment_mode?: PaymentMode | null;
}

export interface QuoteLineAddon {
  addon_id: number;
  name: string;
  price: number;
}

export interface QuoteLineItem {
  item_id: number;
  item_name: string;
  variant_id: number | null;
  variant_label: string | null;
  unit_price: number;
  addons: QuoteLineAddon[];
  addons_total: number;
  effective_unit_price: number;
  quantity: number;
  notes: string | null;
  line_total: number;
}

export interface OrderQuote {
  cafe_id: number;
  cafe_name?: string;
  cuisine?: string | null;
  currency: string;
  items: QuoteLineItem[];
  subtotal: number;
  discount_code: string | null;
  discount_amount: number;
  online_discount_amount: number;
  potential_online_discount: number;
  discounted_subtotal: number;
  tax_percent: number;
  tax: number;
  total: number;
  online_total: number;
  counter_total: number;
  online_savings: number;
  payment_mode: PaymentMode;
  online_incentive: {
    type: 'none' | 'percent' | 'flat';
    value: number;
    cap: number | null;
  };
}

export interface OrderQuoteResponse {
  quote: OrderQuote;
}

export interface CustomerOrderCreateRequest extends OrderQuoteRequest {
  cafe_id?: number;
  table_no?: string | null;
  customer_name?: string | null;
  customer_phone?: string | null;
  payment_method?: string | null;
}

export interface FoodCourtStallQuoteInput {
  cafe_id: number;
  discount_code?: string | null;
  items: OrderItemInput[];
}

export interface FoodCourtQuoteRequest {
  stalls: FoodCourtStallQuoteInput[];
  payment_mode?: PaymentMode | null;
}

export interface FoodCourtQuote {
  food_court_id: number;
  currency: string;
  subtotal: number;
  discount_amount: number;
  online_discount_amount: number;
  tax: number;
  total: number;
  online_total: number;
  counter_total: number;
  online_savings: number;
  stalls: OrderQuote[];
}

export interface FoodCourtQuoteResponse {
  quote: FoodCourtQuote;
}

export interface FoodCourtOrderCreateRequest extends FoodCourtQuoteRequest {
  table_no?: string | null;
  customer_name?: string | null;
  customer_phone?: string | null;
  payment_method?: string | null;
}

export interface OrderItemAddon {
  id: number;
  order_item_id: number;
  addon_id: number | null;
  name_snapshot: string;
  price_snapshot: number;
}

export interface OrderItem {
  order_item_id: number;
  order_id: number;
  item_id: number | null;
  variant_id: number | null;
  item_name_snapshot: string;
  variant_snapshot: string | null;
  unit_price_snapshot: number;
  addons_total: number;
  effective_unit_price: number;
  line_total: number;
  quantity: number;
  notes: string | null;
  addons: OrderItemAddon[];
}

export interface Order {
  order_id: number;
  cafe_id: number;
  fc_order_id: number | null;
  table_no: string | null;
  token_date: string | null;
  token_no: number | null;
  token_label: string | null;
  pickup_code?: string | null;
  customer_name: string | null;
  customer_phone: string | null;
  status: OrderStatus;
  subtotal: number;
  discount_amount: number;
  online_discount_amount: number;
  discount_code: string | null;
  tax: number;
  total: number;
  payment_status: PaymentStatus;
  payment_method: string | null;
  payment_mode: PaymentMode;
  razorpay_order_id: string | null;
  razorpay_payment_id: string | null;
  ready_at: string | null;
  handed_over_at: string | null;
  handed_over_by: number | null;
  created_at: string | null;
  updated_at: string | null;
  items?: OrderItem[];
}

export interface FoodCourtSubOrder extends Order {
  cafe_name: string;
  cafe_slug: string | null;
  cuisine: string | null;
  currency: string;
}

export interface FoodCourtOrder {
  fc_order_id: number;
  food_court_id: number;
  food_court_name: string | null;
  table_no: string | null;
  customer_name: string | null;
  customer_phone: string | null;
  subtotal: number;
  discount_amount: number;
  tax: number;
  total: number;
  payment_status: PaymentStatus;
  payment_method: string | null;
  razorpay_order_id: string | null;
  razorpay_payment_id: string | null;
  status: OrderStatus;
  created_at: string | null;
  updated_at: string | null;
  sub_orders: FoodCourtSubOrder[];
  ready_stalls: Array<{
    order_id: number;
    cafe_id: number;
    cafe_name: string;
    token_label: string | null;
  }>;
}

export interface OrderResponse {
  order: Order;
}

export interface OrdersListResponse {
  orders: Order[];
  total: number;
  limit: number;
  offset: number;
}

export interface FoodCourtOrderResponse {
  food_court_order: FoodCourtOrder;
}

export interface FoodCourtOrdersListResponse {
  orders: FoodCourtOrder[];
  total: number;
  limit: number;
  offset: number;
}

export interface RazorpayGatewayStatus {
  provider: string;
  configured: boolean;
  mock_mode: boolean;
  live_checkout_ready: boolean;
  environment: string;
  webhook_configured?: boolean;
}

export interface RazorpayGatewayStatusResponse {
  gateway: RazorpayGatewayStatus;
}

export interface RazorpayPaymentData {
  order_id?: number;
  cafe_id?: number;
  fc_order_id?: number;
  food_court_id?: number;
  razorpay_order_id: string;
  razorpay_key_id: string;
  amount: number;
  currency: string;
  gateway_order?: {
    id: string;
    entity: string;
    amount: number;
    currency: string;
    receipt: string;
    status: string;
    mock_mode?: boolean;
  };
}

export interface RazorpayPaymentResponse {
  payment: RazorpayPaymentData;
}

export interface ReadyDisplayToken {
  order_id: number;
  cafe_id: number;
  token_label: string;
  token_no: number | null;
  ready_at: string | null;
}

export interface FoodCourtDisplayResponse {
  food_court: {
    food_court_id: number;
    name: string;
    logo_url: string | null;
  };
  stalls: Array<{
    cafe_id: number;
    name: string;
    logo_url: string | null;
    token_prefix: string;
    is_open: boolean;
    ready_tokens: ReadyDisplayToken[];
  }>;
  ready_orders: ReadyDisplayToken[];
}
