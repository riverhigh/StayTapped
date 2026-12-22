export type PropertyType = 'hotel' | 'shortlet';

export type StaffRole =
  | 'super_admin'
  | 'owner'
  | 'reception'
  | 'kitchen'
  | 'bar'
  | 'housekeeping'
  | 'security'
  | 'maintenance';

export type TenantModuleKey =
  | 'guest'
  | 'desk'
  | 'kitchen'
  | 'bar'
  | 'housekeeping'
  | 'security'
  | 'maintenance'
  | 'website'
  | 'hardware';

export type SubscriptionStatus = 'active' | 'trial' | 'suspended';

export type DashboardView =
  | 'guest'
  | 'desk'
  | 'kitchen'
  | 'bar'
  | 'housekeeping'
  | 'security'
  | 'maintenance'
  | 'admin'
  | 'super-admin';

export type UnitStatus = 'available' | 'occupied' | 'dirty' | 'maintenance';

export type MenuStation = 'kitchen' | 'bar' | 'extras';

export type StationTicketStatus = 'new' | 'preparing' | 'ready' | 'delivered';

export type RequestTargetRole = 'housekeeping' | 'maintenance' | 'reception' | 'security';

export type RequestStatus = 'pending' | 'in_progress' | 'done';

export type RequestPriority = 'normal' | 'high' | 'urgent';

export type VisitorPassStatus = 'expected' | 'inside' | 'exited';

export type HardwareEventType =
  | 'card_insert'
  | 'card_remove'
  | 'door_unlock'
  | 'staff_checkin'
  | 'denied';

export interface GuideBlock {
  title: string;
  body: string;
}

export interface CmsHighlight {
  title: string;
  description: string;
}

export interface TenantWebsiteCms {
  hero_eyebrow: string;
  hero_headline: string;
  hero_subheadline: string;
  hero_image_key: 'suite' | 'jollof' | 'cocktail' | 'bottle';
  cta_label: string;
  cta_url: string;
  about_title: string;
  about_body: string;
  address: string;
  check_in_time: string;
  highlights: CmsHighlight[];
  booking_email: string;
  instagram_url: string;
}

export interface Plan {
  id: string;
  name: string;
  slug: string;
  monthly_price: number;
  max_units: number;
  description: string;
  enabled_modules: TenantModuleKey[];
}

export interface Property {
  id: string;
  name: string;
  slug: string;
  location: string;
  type: PropertyType;
  wifi_ssid: string;
  wifi_password: string;
  checkout_default_time: string;
  accent_color: string;
  tagline: string;
  whatsapp_fallback: string;
  phone_number: string;
  google_review_url: string;
  plan_id: string;
  plan_tier: string;
  subscription_status: SubscriptionStatus;
  enabled_modules: TenantModuleKey[];
  is_website_published: boolean;
  website_cms: TenantWebsiteCms;
  guide_blocks: GuideBlock[];
  is_active: boolean;
}

/** Public-safe property metadata shown on the landing portal */
export interface PublicPropertyDirectoryItem {
  id: string;
  name: string;
  slug: string;
  location: string;
  type: PropertyType;
  tagline: string;
  plan_name: string;
  is_website_published: boolean;
  sample_units: Array<{ label: string; slug: string; category: string }>;
}

/** Public Tenant Website Payload (NO Wi-Fi passwords, NO guest PII, NO staff data) */
export interface PublicTenantSitePayload {
  property: {
    id: string;
    name: string;
    slug: string;
    location: string;
    type: PropertyType;
    checkout_default_time: string;
    phone_number: string;
    whatsapp_fallback: string;
    google_review_url: string;
    guide_blocks: GuideBlock[];
  };
  cms: TenantWebsiteCms;
  room_categories: Array<{
    category: string;
    total_units: number;
    available_units: number;
    nightly_rate: number;
    sample_unit_slug: string;
  }>;
  featured_menu: Array<{
    id: string;
    station: MenuStation;
    name: string;
    category: string;
    description: string;
    price: number;
    image_key?: string;
  }>;
}

/** Internal record persisted server-side (contains salted scrypt hash — NEVER sent to clients) */
export interface StaffUserRecord {
  id: string;
  property_id: string | null;
  email: string;
  full_name: string;
  role: StaffRole;
  phone: string;
  rfid_card_uid: string;
  password_hash: string | null;
  is_active: boolean;
  created_at: string;
}

/** Public-safe staff DTO returned to Owner Admin / Super Admin only */
export interface StaffUser {
  id: string;
  property_id: string | null;
  email: string;
  full_name: string;
  role: StaffRole;
  phone: string;
  rfid_card_uid: string;
  has_password: boolean;
  is_active: boolean;
}

export interface AuthUser {
  id: string;
  property_id: string | null;
  property_name: string;
  property_slug: string;
  email: string;
  full_name: string;
  role: StaffRole;
  enabled_modules: TenantModuleKey[];
}

export interface AuthStatusResponse {
  setup_required: boolean;
  env_passcode_configured: boolean;
  properties: PublicPropertyDirectoryItem[];
  plans: Plan[];
}

export interface Unit {
  id: string;
  property_id: string;
  label: string;
  slug: string;
  category: string;
  floor: string;
  nightly_rate?: number;
  status: UnitStatus;
  is_dnd: boolean;
  wifi_override_ssid?: string;
  wifi_override_password?: string;
  nfc_card_uid: string;
  esp_device_id: string;
  esp_online: boolean;
  esp_last_seen?: string;
  power_on: boolean;
}

export interface GuestStay {
  id: string;
  property_id: string;
  unit_id: string;
  guest_name: string;
  phone: string;
  rfid_card_uid: string;
  check_in_at: string;
  check_out_at: string;
  nightly_rate: number;
  is_active: boolean;
}

export interface MenuItem {
  id: string;
  property_id: string;
  station: MenuStation;
  name: string;
  category: string;
  description: string;
  price: number;
  prep_minutes: number;
  image_key?: string;
  is_available: boolean;
}

export interface OrderItem {
  id: string;
  order_id: string;
  menu_item_id: string;
  station: MenuStation;
  name: string;
  unit_price: number;
  quantity: number;
  note?: string;
}

export interface StationFulfillment {
  status: StationTicketStatus;
  updated_at: string;
}

export interface Order {
  id: string;
  order_number: string;
  property_id: string;
  unit_id: string;
  unit_label: string;
  guest_name: string;
  guest_note: string;
  items: OrderItem[];
  station_status: Partial<Record<MenuStation, StationFulfillment>>;
  total_amount: number;
  is_paid: boolean;
  payment_method?: 'room_folio' | 'transfer' | 'card' | 'cash';
  created_at: string;
  updated_at: string;
}

export interface ServiceRequest {
  id: string;
  property_id: string;
  unit_id: string;
  unit_label: string;
  target_role: RequestTargetRole;
  category: string;
  note: string;
  priority: RequestPriority;
  status: RequestStatus;
  is_emergency?: boolean;
  assigned_to?: string;
  created_at: string;
  resolved_at?: string;
}

export interface VisitorPass {
  id: string;
  property_id: string;
  unit_id: string;
  unit_label: string;
  visitor_name: string;
  visitor_type: 'guest' | 'delivery' | 'contractor';
  phone: string;
  code: string;
  status: VisitorPassStatus;
  created_by: string;
  created_at: string;
  expires_at: string;
  checked_in_at?: string;
  checked_out_at?: string;
}

export interface HardwareEvent {
  id: string;
  property_id: string;
  unit_id: string;
  unit_label: string;
  device_id: string;
  card_uid: string;
  actor_name: string;
  event_type: HardwareEventType;
  note: string;
  created_at: string;
}

export interface HospitalityStore {
  plans: Plan[];
  properties: Property[];
  staff_users: StaffUserRecord[];
  units: Unit[];
  guests_stays: GuestStay[];
  menu_items: MenuItem[];
  orders: Order[];
  service_requests: ServiceRequest[];
  visitor_passes: VisitorPass[];
  hardware_events: HardwareEvent[];
}

export interface GuestBootstrapPayload {
  property: Pick<
    Property,
    | 'id'
    | 'name'
    | 'slug'
    | 'location'
    | 'type'
    | 'wifi_ssid'
    | 'wifi_password'
    | 'checkout_default_time'
    | 'accent_color'
    | 'tagline'
    | 'whatsapp_fallback'
    | 'phone_number'
    | 'google_review_url'
    | 'guide_blocks'
  >;
  unit: Pick<
    Unit,
    | 'id'
    | 'property_id'
    | 'label'
    | 'slug'
    | 'category'
    | 'floor'
    | 'status'
    | 'is_dnd'
    | 'wifi_override_ssid'
    | 'wifi_override_password'
  >;
  active_stay: {
    guest_first_name: string;
    check_out_at: string;
  } | null;
  menu_items: MenuItem[];
  orders: Order[];
  requests: ServiceRequest[];
  passes: VisitorPass[];
}

export interface SuperAdminTenantSummary {
  property: Property;
  plan_name: string;
  monthly_price: number;
  unit_count: number;
  occupied_count: number;
  staff_count: number;
  open_requests: number;
  order_revenue: number;
  esp_online_count: number;
  owner_email: string;
}

export interface SuperAdminSnapshotPayload {
  plans: Plan[];
  tenants: SuperAdminTenantSummary[];
  platform_summary: {
    total_tenants: number;
    active_tenants: number;
    total_units: number;
    total_staff: number;
    monthly_recurring_revenue: number;
    total_room_service_revenue: number;
  };
}

export interface RoleSnapshotPayload {
  view: Exclude<DashboardView, 'guest' | 'super-admin'>;
  property: Property;
  plan?: Plan;
  units?: Unit[];
  stays?: GuestStay[];
  menu_items?: MenuItem[];
  orders?: Order[];
  requests?: ServiceRequest[];
  passes?: VisitorPass[];
  staff?: StaffUser[];
  hardware_events?: HardwareEvent[];
  active_emergencies: Array<{ id: string; unit_label: string; note: string; created_at: string }>;
  summary?: {
    occupancy_rate: number;
    occupied_units: number;
    total_units: number;
    open_requests: number;
    room_service_revenue: number;
    total_orders: number;
    esp_online_count: number;
  };
}

export interface ScopedRealtimeEvent {
  type:
    | 'snapshot'
    | 'new_order'
    | 'order_status'
    | 'new_request'
    | 'request_updated'
    | 'emergency_alert'
    | 'visitor_pass'
    | 'hardware_event'
    | 'unit_updated'
    | 'menu_updated'
    | 'site_updated'
    | 'platform_updated';
  title: string;
  body: string;
  severity: 'info' | 'warning' | 'critical' | 'success';
  timestamp: string;
  guest_payload?: GuestBootstrapPayload;
  role_payload?: RoleSnapshotPayload;
  site_payload?: PublicTenantSitePayload;
  super_payload?: SuperAdminSnapshotPayload;
}
