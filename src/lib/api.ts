import type {
  AuthStatusResponse,
  AuthUser,
  DashboardView,
  GuestBootstrapPayload,
  HardwareEvent,
  MenuStation,
  Order,
  Plan,
  Property,
  PublicTenantSitePayload,
  RequestStatus,
  RoleSnapshotPayload,
  StaffRole,
  StaffUser,
  StationTicketStatus,
  SubscriptionStatus,
  SuperAdminSnapshotPayload,
  TenantModuleKey,
  TenantWebsiteCms,
  Unit,
  UnitStatus,
  VisitorPass,
  VisitorPassStatus,
} from '../shared/types.ts';

let sessionToken: string | null = null;
let activeTenantId: string | null = null;

export function setAuthToken(token: string | null) {
  sessionToken = token;
}

export function setActiveTenantHeader(tenantId: string | null) {
  activeTenantId = tenantId;
}

export function getActiveTenantHeader(): string | null {
  return activeTenantId;
}

async function requestJson<T>(url: string, options?: RequestInit, requireAuth = false): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options?.headers as Record<string, string>) || {}),
  };
  if (sessionToken) {
    headers['Authorization'] = `Bearer ${sessionToken}`;
  } else if (requireAuth) {
    throw new Error('Authentication required. Please sign in.');
  }
  if (activeTenantId && requireAuth) {
    headers['X-Tenant-Id'] = activeTenantId;
  }

  const res = await fetch(url, { ...options, headers });
  if (!res.ok) {
    const errBody = await res.json().catch(() => ({ error: 'Request failed' }));
    const err = new Error(errBody.error || `HTTP ${res.status}`) as Error & { status?: number };
    err.status = res.status;
    throw err;
  }
  return res.json() as Promise<T>;
}

export const api = {
  // Public Tenant Website & Guest NFC
  getPublicSite: (propertySlug: string) =>
    requestJson<PublicTenantSitePayload>(`/api/public/site/${encodeURIComponent(propertySlug)}`),

  getGuestView: (propertySlug: string, unitSlug: string) =>
    requestJson<GuestBootstrapPayload>(
      `/api/public/guest/${encodeURIComponent(propertySlug)}/${encodeURIComponent(unitSlug)}`
    ),

  setGuestDnd: (propertySlug: string, unitSlug: string, is_dnd: boolean) =>
    requestJson<GuestBootstrapPayload>(
      `/api/public/guest/${encodeURIComponent(propertySlug)}/${encodeURIComponent(unitSlug)}/dnd`,
      { method: 'PATCH', body: JSON.stringify({ is_dnd }) }
    ),

  createGuestRequest: (
    propertySlug: string,
    unitSlug: string,
    payload: { category: string; note?: string }
  ) =>
    requestJson<{ guest_payload: GuestBootstrapPayload }>(
      `/api/public/guest/${encodeURIComponent(propertySlug)}/${encodeURIComponent(unitSlug)}/requests`,
      { method: 'POST', body: JSON.stringify(payload) }
    ),

  createGuestOrder: (
    propertySlug: string,
    unitSlug: string,
    payload: {
      guest_note?: string;
      items: Array<{ menu_item_id: string; quantity: number }>;
    }
  ) =>
    requestJson<{ order: Order; guest_payload: GuestBootstrapPayload }>(
      `/api/public/guest/${encodeURIComponent(propertySlug)}/${encodeURIComponent(unitSlug)}/orders`,
      { method: 'POST', body: JSON.stringify(payload) }
    ),

  createGuestPass: (
    propertySlug: string,
    unitSlug: string,
    payload: { visitor_name: string; visitor_type: VisitorPass['visitor_type']; phone?: string }
  ) =>
    requestJson<{ pass: VisitorPass; guest_payload: GuestBootstrapPayload }>(
      `/api/public/guest/${encodeURIComponent(propertySlug)}/${encodeURIComponent(unitSlug)}/passes`,
      { method: 'POST', body: JSON.stringify(payload) }
    ),

  // Auth & SSE Tickets
  getAuthStatus: () => requestJson<AuthStatusResponse>('/api/auth/status'),

  setupSuperAdmin: (payload: { email?: string; password: string }) =>
    requestJson<{ token: string; user: AuthUser }>('/api/auth/setup', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  login: (payload: { email: string; password: string }) =>
    requestJson<{ token: string; user: AuthUser }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  logout: () =>
    requestJson<{ ok: boolean }>('/api/auth/logout', { method: 'POST' }, true),

  issueSseTicket: (view: Exclude<DashboardView, 'guest'>) =>
    requestJson<{ ticket: string }>(
      '/api/auth/sse-ticket',
      { method: 'POST', body: JSON.stringify({ view }) },
      true
    ),

  getRoleSnapshot: (view: Exclude<DashboardView, 'guest' | 'super-admin'>) =>
    requestJson<RoleSnapshotPayload>(
      `/api/staff/snapshot/${encodeURIComponent(view)}`,
      undefined,
      true
    ),

  // Super Admin Platform APIs
  getSuperSnapshot: () =>
    requestJson<SuperAdminSnapshotPayload>('/api/super/snapshot', undefined, true),

  createTenant: (payload: {
    name: string;
    slug: string;
    location: string;
    type: 'hotel' | 'shortlet';
    plan_id: string;
    owner_name: string;
    owner_email: string;
    owner_password: string;
  }) =>
    requestJson<Property>('/api/super/tenants', { method: 'POST', body: JSON.stringify(payload) }, true),

  updateTenant: (
    id: string,
    payload: {
      plan_id?: string;
      apply_plan_modules?: boolean;
      enabled_modules?: TenantModuleKey[];
      subscription_status?: SubscriptionStatus;
      is_active?: boolean;
    }
  ) =>
    requestJson<Property>(
      `/api/super/tenants/${encodeURIComponent(id)}`,
      { method: 'PATCH', body: JSON.stringify(payload) },
      true
    ),

  updatePlan: (
    id: string,
    payload: Partial<Pick<Plan, 'name' | 'description' | 'monthly_price' | 'max_units' | 'enabled_modules'>> & {
      sync_tenants?: boolean;
    }
  ) =>
    requestJson<Plan>(
      `/api/super/plans/${encodeURIComponent(id)}`,
      { method: 'PATCH', body: JSON.stringify(payload) },
      true
    ),

  // Protected Role Mutations
  updateUnit: (id: string, payload: Partial<Pick<Unit, 'status' | 'is_dnd'>>) =>
    requestJson<Unit>(
      `/api/units/${encodeURIComponent(id)}`,
      { method: 'PATCH', body: JSON.stringify(payload) },
      true
    ),

  checkIn: (payload: {
    unit_id: string;
    guest_name: string;
    phone?: string;
    rfid_card_uid?: string;
    check_out_at?: string;
  }) =>
    requestJson('/api/stays/checkin', { method: 'POST', body: JSON.stringify(payload) }, true),

  checkOut: (stayId: string, payload?: { settle_folio?: boolean }) =>
    requestJson(
      `/api/stays/${encodeURIComponent(stayId)}/checkout`,
      { method: 'POST', body: JSON.stringify(payload || {}) },
      true
    ),

  updateStationStatus: (orderId: string, station: MenuStation, status: StationTicketStatus) =>
    requestJson<{ ok: boolean }>(
      `/api/orders/${encodeURIComponent(orderId)}/station/${encodeURIComponent(station)}`,
      { method: 'PATCH', body: JSON.stringify({ status }) },
      true
    ),

  updateOrderFolio: (orderId: string, is_paid: boolean) =>
    requestJson<{ ok: boolean }>(
      `/api/orders/${encodeURIComponent(orderId)}/folio`,
      { method: 'PATCH', body: JSON.stringify({ is_paid }) },
      true
    ),

  toggleMenuItem: (id: string, is_available: boolean) =>
    requestJson(
      `/api/menu/${encodeURIComponent(id)}`,
      { method: 'PATCH', body: JSON.stringify({ is_available }) },
      true
    ),

  updateRequest: (id: string, status: RequestStatus) =>
    requestJson(
      `/api/requests/${encodeURIComponent(id)}`,
      { method: 'PATCH', body: JSON.stringify({ status }) },
      true
    ),

  createStaffPass: (payload: {
    unit_id: string;
    visitor_name: string;
    visitor_type?: VisitorPass['visitor_type'];
    phone?: string;
  }) =>
    requestJson<VisitorPass>(
      '/api/passes',
      { method: 'POST', body: JSON.stringify(payload) },
      true
    ),

  updatePass: (id: string, status: VisitorPassStatus) =>
    requestJson<VisitorPass>(
      `/api/passes/${encodeURIComponent(id)}`,
      { method: 'PATCH', body: JSON.stringify({ status }) },
      true
    ),

  // Owner Admin & Tenant CMS
  updateProperty: (payload: Partial<Property>) =>
    requestJson<Property>(
      '/api/admin/property',
      { method: 'PATCH', body: JSON.stringify(payload) },
      true
    ),

  updateCms: (payload: {
    slug?: string;
    is_website_published?: boolean;
    website_cms?: TenantWebsiteCms;
  }) =>
    requestJson<Property>(
      '/api/admin/cms',
      { method: 'PATCH', body: JSON.stringify(payload) },
      true
    ),

  bulkCreateUnits: (payload: {
    prefix: string;
    start: number;
    end: number;
    category: string;
    floor: string;
  }) =>
    requestJson<{ created: Unit[] }>(
      '/api/admin/units/bulk',
      { method: 'POST', body: JSON.stringify(payload) },
      true
    ),

  createStaff: (payload: {
    full_name: string;
    email: string;
    password: string;
    role: StaffRole;
    phone?: string;
    rfid_card_uid?: string;
  }) =>
    requestJson<StaffUser>(
      '/api/admin/staff',
      { method: 'POST', body: JSON.stringify(payload) },
      true
    ),

  updateStaff: (
    id: string,
    payload: { is_active?: boolean; rfid_card_uid?: string }
  ) =>
    requestJson<StaffUser>(
      `/api/admin/staff/${encodeURIComponent(id)}`,
      { method: 'PATCH', body: JSON.stringify(payload) },
      true
    ),

  resetDemo: () =>
    requestJson<{ ok: boolean }>('/api/admin/reset-demo', { method: 'POST' }, true),

  simulateHardwareEvent: (payload: {
    unit_id: string;
    event_type: HardwareEvent['event_type'];
    card_uid: string;
  }) =>
    requestJson<HardwareEvent>(
      '/api/admin/hardware/simulate',
      { method: 'POST', body: JSON.stringify(payload) },
      true
    ),
};

export type { UnitStatus };
