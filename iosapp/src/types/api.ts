export type UserRole = 'owner' | 'manager' | 'staff' | 'food_court_manager' | 'admin';
export type StaffRole = 'owner' | 'manager' | 'staff';
export type OutletType = 'cafe' | 'stall';
export type CafeStatus = 'pending_approval' | 'active' | 'suspended' | 'rejected' | 'deleted';
export type OnlineIncentiveType = 'none' | 'percent' | 'flat';

export type OrderStatus = 'pending' | 'preparing' | 'ready' | 'served' | 'cancelled';
export type PaymentStatus = 'pending' | 'paid' | 'failed';
export type PaymentMode = 'online' | 'counter';

export interface User {
  user_id: number;
  cafe_id: number | null;
  food_court_id: number | null;
  name: string;
  email: string;
  role: UserRole;
  platform_role: string | null;
  is_active: boolean;
  last_login_at: string | null;
  created_at: string | null;
}

export interface Cafe {
  cafe_id: number;
  food_court_id: number | null;
  outlet_type: OutletType;
  token_prefix: string;
  name: string;
  slug: string;
  owner_name: string;
  phone: string | null;
  email: string | null;
  address: string | null;
  cuisine: string | null;
  logo_url: string | null;
  currency: string;
  tax_percent: number;
  is_active: boolean;
  is_open: boolean;
  status: CafeStatus;
  block_customer_orders: boolean;
  online_incentive_type: OnlineIncentiveType;
  online_incentive_value: number;
  online_incentive_cap: number | null;
  prioritise_paid_orders: boolean;
  suspended_at: string | null;
  suspension_reason: string | null;
  deleted_at: string | null;
  retention_until: string | null;
  approved_at: string | null;
  feature_overrides: Record<string, unknown>;
  created_at: string | null;
}

export interface FoodCourt {
  food_court_id: number;
  name: string;
  slug: string;
  address: string | null;
  logo_url: string | null;
  contact_phone: string | null;
  contact_email: string | null;
  is_active: boolean;
  created_at: string | null;
}

export interface HealthResponse {
  status: 'ok' | 'error';
  database: 'connected' | 'disconnected';
  error?: string;
}

export interface LoginRequest {
  email: string;
  password: string;
}

export interface LoginResponse {
  access_token: string;
  token_type: 'Bearer';
  user: User;
  cafe: Cafe | null;
  food_court: FoodCourt | null;
}

export interface MeResponse {
  user: User;
  cafe: Cafe | null;
  food_court: FoodCourt | null;
  impersonated: boolean;
  impersonated_by: number | null;
}

export interface RefreshResponse {
  access_token: string;
  token_type: 'Bearer';
  user: User;
}

export interface ChangePasswordRequest {
  current_password: string;
  new_password: string;
}

export interface MessageResponse {
  message: string;
}

export interface Announcement {
  announcement_id: number;
  title: string;
  message: string;
  severity: 'info' | 'warning' | 'critical';
  target_audience: 'all' | 'cafes' | 'food_courts' | 'staff';
  is_active: boolean;
  starts_at: string | null;
  ends_at: string | null;
  created_by: number | null;
  created_at: string | null;
}

export interface AnnouncementsResponse {
  announcements: Announcement[];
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

export interface OrdersListResponse {
  orders: Order[];
  total: number;
  limit: number;
  offset: number;
}

export interface OrderResponse {
  order: Order;
}

export interface Category {
  category_id: number;
  cafe_id: number;
  name: string;
  display_order: number;
  is_active: boolean;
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
  created_at: string | null;
  updated_at: string | null;
}

export interface ShiftSummaryResponse {
  cafe_id: number;
  open_tickets: {
    total: number;
    pending: number;
    preparing: number;
    ready: number;
    orders: Order[];
  };
  unpaid_bills: {
    count: number;
    total_amount: number;
    orders: Order[];
  };
  today: {
    completed_count: number;
    cancelled_count: number;
    revenue: number;
  };
  out_of_stock: {
    items_count: number;
    addons_count: number;
    items: Array<{
      item_id: number;
      name: string;
      category_id: number | null;
    }>;
    addons: Array<{
      addon_id: number;
      name: string;
      group_id: number;
    }>;
  };
}

export interface StallQueueResponse {
  pending: Order[];
  preparing: Order[];
  ready: Order[];
  prioritise_paid_orders: boolean;
}

export interface StallPickupVerifyResponse {
  verified: boolean;
  requires_payment_collection: boolean;
  order: Order;
}

export interface StallTodayResponse {
  date: string;
  stall: Cafe;
  summary: {
    order_count: number;
    active_count: number;
    served_count: number;
    cancelled_count: number;
    total_sales: number;
    paid_count: number;
    paid_sales: number;
    online_count: number;
    counter_count: number;
    counter_collected_sales: number;
    counter_pending_sales: number;
  };
}

export interface CategoriesListResponse {
  categories: Category[];
  total: number;
  limit: number;
  offset: number;
}

export interface CategoryPayload {
  name: string;
  display_order?: number;
  is_active?: boolean;
}

export interface MenuItemsListResponse {
  menu_items: MenuItem[];
  total: number;
  limit: number;
  offset: number;
}

export interface MenuItemPayload {
  category_id: number;
  name: string;
  description?: string | null;
  base_price: number;
  image_url?: string | null;
  is_veg?: boolean;
  is_available?: boolean;
  prep_time_min?: number | null;
  available_from?: string | null;
  available_to?: string | null;
}

export interface VariantPayload {
  label: string;
  price: number;
  is_default?: boolean;
}

export interface AddonGroupsListResponse {
  addon_groups: AddonGroup[];
  total: number;
  limit: number;
  offset: number;
}

export interface AddonGroupPayload {
  name: string;
  min_select?: number;
  max_select?: number;
}

export interface AddonPayload {
  name: string;
  price?: number;
  is_available?: boolean;
}

export interface OwnerDashboardResponse {
  cafe_id: number;
  orders: {
    total: number;
    active: number;
    pending: number;
    preparing: number;
    ready: number;
    served: number;
    cancelled: number;
    unpaid: number;
    today_total: number;
  };
  revenue: {
    currency: string;
    total_revenue: number;
    paid_revenue: number;
    pending_payment_amount: number;
    today_revenue: number;
  };
  menu: {
    total_categories: number;
    active_categories: number;
    total_items: number;
    available_items: number;
    out_of_stock_items: number;
    out_of_stock_addons: number;
  };
  staff: {
    total_users: number;
    active_users: number;
    owners: number;
    managers: number;
    staff: number;
  };
  discounts: {
    total: number;
    active: number;
  };
}

export interface TopItemEntry {
  item_id: number | null;
  item_name: string;
  quantity_sold: number;
  order_count: number;
  revenue: number;
}

export interface TopItemsResponse {
  days: number;
  limit: number;
  top_items: TopItemEntry[];
}

export interface SubscriptionPlan {
  plan_id: number;
  name: string;
  slug: string;
  description: string | null;
  price_monthly: number;
  price_yearly: number;
  limits: Record<string, number>;
  feature_flags: Record<string, boolean>;
  trial_days: number;
  commission_percent: number;
  is_active: boolean;
}

export interface SubscriptionInfo {
  subscription_id: number;
  cafe_id: number;
  cafe_name: string | null;
  plan_id: number;
  billing_cycle: 'monthly' | 'yearly';
  status: 'trial' | 'active' | 'past_due' | 'expired' | 'cancelled';
  trial_ends_at: string | null;
  current_period_start: string | null;
  current_period_end: string | null;
  grace_until: string | null;
  commission_percent: number;
  coupon_code: string | null;
  discount_percent: number;
  failed_payment_count: number;
  cancelled_at: string | null;
  plan?: SubscriptionPlan;
}

export interface SubscriptionResponse {
  subscription: SubscriptionInfo | null;
  is_read_only: boolean;
}

export interface StaffListResponse {
  users: User[];
  total: number;
  limit: number;
  offset: number;
}

export interface StaffCreatePayload {
  name: string;
  email: string;
  password: string;
  role: StaffRole;
  is_active?: boolean;
}

export interface StaffUpdatePayload {
  name?: string;
  email?: string;
  password?: string;
  role?: StaffRole;
  is_active?: boolean;
}

export interface CafeUpdatePayload {
  name?: string;
  slug?: string;
  owner_name?: string;
  phone?: string | null;
  email?: string | null;
  address?: string | null;
  cuisine?: string | null;
  currency?: string;
  tax_percent?: number;
  is_active?: boolean;
  is_open?: boolean;
  online_incentive_type?: OnlineIncentiveType;
  online_incentive_value?: number;
  online_incentive_cap?: number | null;
  prioritise_paid_orders?: boolean;
}
