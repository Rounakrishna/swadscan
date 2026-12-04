export type StaffRole = "OWNER" | "MANAGER" | "KITCHEN" | "WAITER";

export type OrderStatus =
  | "PENDING"
  | "CONFIRMED"
  | "PREPARING"
  | "READY"
  | "SERVED"
  | "CANCELLED";

export type DietaryType = "VEG" | "NON_VEG" | "VEGAN";

export interface UserMembership {
  id: string;
  restaurant_id: string;
  restaurant_name: string;
  restaurant_slug: string;
  currency: string;
  currency_symbol: string;
  role: StaffRole;
  is_default: boolean;
  is_active: boolean;
  subscription_status?: "TRIALING" | "ACTIVE" | "EXPIRED" | "PAST_DUE" | "CANCELLED" | "NONE";
}

export interface UserProfile {
  id: string;
  email: string;
  full_name: string;
  phone: string;
  is_platform_admin: boolean;
  is_active: boolean;
  created_at: string;
  memberships: UserMembership[];
}

export interface RestaurantSettings {
  id: string;
  name: string;
  slug: string;
  description: string;
  cuisine_type: string;
  logo_url: string;
  cover_image_url: string;
  primary_color: string;
  currency: string;
  currency_symbol: string;
  tax_rate_percent: string;
  service_charge_percent: string;
  phone: string;
  email: string;
  address: string;
  timezone: string;
  whatsapp_enabled: boolean;
  whatsapp_notify_phone: string;
  is_active: boolean;
  accepting_orders: boolean;
  current_role?: StaffRole;
}

export interface StaffMember {
  id: string;
  restaurant: string;
  user: string;
  email: string;
  full_name: string;
  phone: string;
  role: StaffRole;
  is_active: boolean;
  is_default: boolean;
  created_at: string;
}

export interface AddonOption {
  id: string;
  restaurant: string;
  group: string;
  name: string;
  price_delta: string;
  is_available: boolean;
  sort_order: number;
}

export interface AddonGroup {
  id: string;
  restaurant: string;
  menu_item: string;
  name: string;
  selection_type: "SINGLE" | "MULTI";
  is_required: boolean;
  min_select: number;
  max_select: number;
  sort_order: number;
  options: AddonOption[];
}

export interface MenuItem {
  id: string;
  restaurant: string;
  category: string;
  category_name: string;
  name: string;
  description: string;
  price: string;
  image_url: string;
  dietary_type: DietaryType;
  is_gluten_free: boolean;
  is_spicy: boolean;
  prep_time_minutes: number;
  is_available: boolean;
  sort_order: number;
  addon_groups: AddonGroup[];
}

export interface Category {
  id: string;
  restaurant: string;
  name: string;
  description: string;
  sort_order: number;
  is_active: boolean;
  items_count: number;
}

export interface DiningTable {
  id: string;
  restaurant: string;
  table_number: string;
  section: string;
  capacity: number;
  qr_token: string;
  qr_url: string;
  qr_rotated_at: string;
  is_active: boolean;
}

export interface OrderItemAddonSnapshot {
  id: string;
  addon_option: string | null;
  group_name_snapshot: string;
  addon_name_snapshot: string;
  price_delta_snapshot: string;
}

export interface OrderItemSnapshot {
  id: string;
  menu_item: string | null;
  item_name_snapshot: string;
  unit_price_snapshot: string;
  addons_unit_total: string;
  quantity: number;
  line_total: string;
  notes: string;
  addons: OrderItemAddonSnapshot[];
}

export interface Order {
  id: string;
  restaurant: string;
  restaurant_name: string;
  table: string;
  table_number: string;
  table_section: string;
  order_number: string;
  public_token: string;
  status: OrderStatus;
  customer_name: string;
  customer_phone: string;
  special_instructions: string;
  currency_snapshot: string;
  currency_symbol: string;
  tax_rate_snapshot: string;
  service_charge_rate_snapshot: string;
  subtotal_amount: string;
  tax_amount: string;
  service_charge_amount: string;
  total_amount: string;
  confirmed_at: string | null;
  preparing_at: string | null;
  ready_at: string | null;
  served_at: string | null;
  cancelled_at: string | null;
  cancellation_reason: string;
  items: OrderItemSnapshot[];
  created_at: string;
  updated_at: string;
}

export interface PublicMenuResponse {
  restaurant: {
    id: string;
    name: string;
    slug: string;
    description: string;
    cuisine_type: string;
    logo_url: string;
    cover_image_url: string;
    primary_color: string;
    currency: string;
    currency_symbol: string;
    tax_rate_percent: string;
    service_charge_percent: string;
    accepting_orders: boolean;
    subscription_status?: string;
  };
  table: {
    id: string;
    table_number: string;
    section: string;
    capacity: number;
  };
  categories: Array<{
    id: string;
    name: string;
    description: string;
    sort_order: number;
    items: MenuItem[];
  }>;
}

export interface AuditLogEntry {
  id: string;
  restaurant: string | null;
  restaurant_name: string;
  restaurant_slug: string;
  actor_email_snapshot: string;
  action: string;
  resource_type: string;
  resource_id: string;
  metadata: Record<string, unknown>;
  ip_address: string | null;
  created_at: string;
}

export interface NotificationLogEntry {
  id: string;
  restaurant: string;
  order: string | null;
  order_number?: string;
  channel: string;
  event_type: string;
  recipient: string;
  template_name: string;
  provider_message_id: string;
  status: "PENDING" | "SENT" | "DELIVERED" | "FAILED" | "SKIPPED";
  attempt_count: number;
  error_message: string;
  sent_at: string | null;
  created_at: string;
}

export interface PlanFeatureItem {
  label: string;
  included: boolean;
}

export interface SubscriptionPlan {
  id: string;
  code: string;
  name: string;
  description: string;
  monthly_price: string;
  yearly_price: string;
  trial_days: number;
  max_tables: number;
  max_menu_items: number;
  max_staff: number;
  weekly_scan_limit: number;
  customer_data_enabled: boolean;
  whatsapp_notifications_enabled: boolean;
  kds_enabled: boolean;
  analytics_enabled: boolean;
  is_recommended: boolean;
  is_custom: boolean;
  badge_text: string;
  features: PlanFeatureItem[];
  is_active: boolean;
  sort_order: number;
}

export interface SubscriptionInvoice {
  id: string;
  invoice_number: string;
  plan_name_snapshot: string;
  amount: string;
  currency: string;
  status: "PAID" | "PENDING" | "VOID";
  billing_period_start: string;
  billing_period_end: string;
  created_at: string;
}

export interface RestaurantSubscriptionSummary {
  id: string;
  restaurant: string;
  plan: SubscriptionPlan;
  status: "TRIALING" | "ACTIVE" | "EXPIRED" | "PAST_DUE" | "CANCELLED";
  billing_cycle: "TRIAL" | "MONTHLY" | "YEARLY";
  current_period_start: string;
  current_period_end: string;
  trial_ends_at: string | null;
  cancel_at_period_end: boolean;
  usage: {
    tables: number;
    menu_items: number;
    staff: number;
  };
  invoices: SubscriptionInvoice[];
}

export interface TenantAnalyticsSummary {
  period_days: number;
  total_orders: number;
  completed_orders: number;
  cancelled_orders: number;
  gross_revenue: string;
  average_order_value: string;
  status_breakdown: Array<{ status: OrderStatus; count: number }>;
  daily_revenue: Array<{ date: string; orders: number; revenue: string }>;
  top_items: Array<{ item_name: string; quantity_sold: number; revenue: string }>;
  peak_hours: Array<{ hour: number; orders: number }>;
}

export interface PaginatedResponse<T> {
  count: number;
  next: string | null;
  previous: string | null;
  results: T[];
}
