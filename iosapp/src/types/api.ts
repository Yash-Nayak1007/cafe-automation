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
