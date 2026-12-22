import type {
  DashboardView,
  GuestBootstrapPayload,
  HospitalityStore,
  Order,
  Property,
  PublicPropertyDirectoryItem,
  PublicTenantSitePayload,
  RoleSnapshotPayload,
  StaffUser,
  StaffUserRecord,
  SuperAdminSnapshotPayload,
  Unit,
} from '../src/shared/types.ts';

export function sanitizeExternalUrl(raw: string | undefined): string {
  if (!raw) return '';
  try {
    const parsed = new URL(raw);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return '';
  } catch {
    return '';
  }
}

export function stripStaffSecrets(record: StaffUserRecord): StaffUser {
  return {
    id: record.id,
    property_id: record.property_id,
    email: record.email,
    full_name: record.full_name,
    role: record.role,
    phone: record.phone,
    rfid_card_uid: record.rfid_card_uid,
    has_password: Boolean(record.password_hash),
    is_active: record.is_active,
  };
}

export function projectPropertyDirectory(store: HospitalityStore): PublicPropertyDirectoryItem[] {
  return store.properties
    .filter((p) => p.is_active && p.subscription_status !== 'suspended')
    .map((prop) => {
      const units = store.units.filter((u) => u.property_id === prop.id);
      const preferred = units.find((u) => u.slug === 'room-204') || units[0];
      const secondary = units.find((u) => u.id !== preferred?.id);
      const sample = [preferred, secondary].filter(Boolean) as Unit[];
      const plan = store.plans.find((pl) => pl.id === prop.plan_id);
      return {
        id: prop.id,
        name: prop.name,
        slug: prop.slug,
        location: prop.location,
        type: prop.type,
        tagline: prop.tagline,
        plan_name: plan?.name || 'Launch',
        is_website_published:
          prop.is_website_published && prop.enabled_modules.includes('website'),
        sample_units: sample.map((u) => ({
          label: u.label,
          slug: u.slug,
          category: u.category,
        })),
      };
    });
}

/**
 * Public Tenant Website Landing Page payload (/:propertySlug).
 * Strictly strips Wi-Fi passwords, guest names/phones, staff records, and hardware logs.
 */
export function projectTenantWebsite(
  store: HospitalityStore,
  property: Property
): PublicTenantSitePayload {
  const units = store.units.filter((u) => u.property_id === property.id);
  const categoryMap = new Map<
    string,
    { category: string; total: number; available: number; rate: number; sampleSlug: string }
  >();

  for (const u of units) {
    const existing = categoryMap.get(u.category);
    const rate = u.nightly_rate || 145000;
    if (!existing) {
      categoryMap.set(u.category, {
        category: u.category,
        total: 1,
        available: u.status === 'available' ? 1 : 0,
        rate,
        sampleSlug: u.slug,
      });
    } else {
      existing.total += 1;
      if (u.status === 'available') existing.available += 1;
      if (rate < existing.rate) existing.rate = rate;
    }
  }

  const featuredMenu = store.menu_items
    .filter((m) => m.property_id === property.id && m.is_available)
    .slice(0, 6)
    .map((m) => ({
      id: m.id,
      station: m.station,
      name: m.name,
      category: m.category,
      description: m.description,
      price: m.price,
      image_key: m.image_key,
    }));

  return {
    property: {
      id: property.id,
      name: property.name,
      slug: property.slug,
      location: property.location,
      type: property.type,
      checkout_default_time: property.checkout_default_time,
      phone_number: property.phone_number,
      whatsapp_fallback: property.whatsapp_fallback,
      google_review_url: sanitizeExternalUrl(property.google_review_url),
      guide_blocks: property.guide_blocks,
    },
    cms: {
      ...property.website_cms,
      cta_url: sanitizeExternalUrl(property.website_cms.cta_url),
      instagram_url: sanitizeExternalUrl(property.website_cms.instagram_url),
    },
    room_categories: Array.from(categoryMap.values()).map((c) => ({
      category: c.category,
      total_units: c.total,
      available_units: c.available,
      nightly_rate: c.rate,
      sample_unit_slug: c.sampleSlug,
    })),
    featured_menu: featuredMenu,
  };
}

/**
 * Strictly scopes the Guest NFC Concierge view to ONE single room.
 */
export function projectGuestView(
  store: HospitalityStore,
  property: Property,
  unit: Unit
): GuestBootstrapPayload {
  const activeStay = store.guests_stays.find(
    (s) => s.property_id === property.id && s.unit_id === unit.id && s.is_active
  );
  const firstName = activeStay?.guest_name.split(' ')[0] || '';

  return {
    property: {
      id: property.id,
      name: property.name,
      slug: property.slug,
      location: property.location,
      type: property.type,
      wifi_ssid: property.wifi_ssid,
      wifi_password: property.wifi_password,
      checkout_default_time: property.checkout_default_time,
      accent_color: property.accent_color,
      tagline: property.tagline,
      whatsapp_fallback: property.whatsapp_fallback,
      phone_number: property.phone_number,
      google_review_url: sanitizeExternalUrl(property.google_review_url),
      guide_blocks: property.guide_blocks,
    },
    unit: {
      id: unit.id,
      property_id: unit.property_id,
      label: unit.label,
      slug: unit.slug,
      category: unit.category,
      floor: unit.floor,
      status: unit.status,
      is_dnd: unit.is_dnd,
      wifi_override_ssid: unit.wifi_override_ssid,
      wifi_override_password: unit.wifi_override_password,
    },
    active_stay: activeStay
      ? { guest_first_name: firstName, check_out_at: activeStay.check_out_at }
      : null,
    menu_items: store.menu_items.filter((m) => m.property_id === property.id),
    orders: store.orders.filter(
      (o) => o.property_id === property.id && o.unit_id === unit.id
    ),
    requests: store.service_requests.filter(
      (r) => r.property_id === property.id && r.unit_id === unit.id
    ),
    passes: store.visitor_passes.filter(
      (p) => p.property_id === property.id && p.unit_id === unit.id
    ),
  };
}

function projectOrderForStation(order: Order, station: 'kitchen' | 'bar'): Order {
  return {
    ...order,
    items: order.items.filter((i) => i.station === station),
    total_amount: order.items
      .filter((i) => i.station === station)
      .reduce((s, i) => s + i.unit_price * i.quantity, 0),
  };
}

export function projectSuperAdminSnapshot(store: HospitalityStore): SuperAdminSnapshotPayload {
  const tenants = store.properties.map((prop) => {
    const plan = store.plans.find((pl) => pl.id === prop.plan_id);
    const propUnits = store.units.filter((u) => u.property_id === prop.id);
    const propStaff = store.staff_users.filter((s) => s.property_id === prop.id);
    const propOrders = store.orders.filter((o) => o.property_id === prop.id);
    const propRequests = store.service_requests.filter((r) => r.property_id === prop.id);
    const owner = propStaff.find((s) => s.role === 'owner');
    return {
      property: prop,
      plan_name: plan?.name || 'Custom',
      monthly_price: plan?.monthly_price || 0,
      unit_count: propUnits.length,
      occupied_count: propUnits.filter((u) => u.status === 'occupied').length,
      staff_count: propStaff.filter((s) => s.is_active).length,
      open_requests: propRequests.filter((r) => r.status !== 'done').length,
      order_revenue: propOrders.reduce((s, o) => s + o.total_amount, 0),
      esp_online_count: propUnits.filter((u) => u.esp_online).length,
      owner_email: owner?.email || 'unassigned',
    };
  });

  return {
    plans: store.plans,
    tenants,
    platform_summary: {
      total_tenants: tenants.length,
      active_tenants: tenants.filter(
        (t) => t.property.is_active && t.property.subscription_status !== 'suspended'
      ).length,
      total_units: tenants.reduce((s, t) => s + t.unit_count, 0),
      total_staff: tenants.reduce((s, t) => s + t.staff_count, 0),
      monthly_recurring_revenue: tenants
        .filter((t) => t.property.is_active && t.property.subscription_status === 'active')
        .reduce((s, t) => s + t.monthly_price, 0),
      total_room_service_revenue: tenants.reduce((s, t) => s + t.order_revenue, 0),
    },
  };
}

export function projectRoleSnapshot(
  store: HospitalityStore,
  propertyId: string,
  view: Exclude<DashboardView, 'guest' | 'super-admin'>
): RoleSnapshotPayload {
  const property = store.properties.find((p) => p.id === propertyId);
  if (!property) {
    throw new Error('Property tenant not found');
  }
  const plan = store.plans.find((pl) => pl.id === property.plan_id);
  const propUnits = store.units.filter((u) => u.property_id === propertyId);
  const propOrders = store.orders.filter((o) => o.property_id === propertyId);
  const propRequests = store.service_requests.filter((r) => r.property_id === propertyId);

  const activeEmergencies = propRequests
    .filter((r) => r.is_emergency && r.status !== 'done')
    .map((r) => ({
      id: r.id,
      unit_label: r.unit_label,
      note: r.note,
      created_at: r.created_at,
    }));

  if (view === 'kitchen') {
    return {
      view,
      property,
      plan,
      menu_items: store.menu_items.filter(
        (m) => m.property_id === propertyId && m.station === 'kitchen'
      ),
      orders: propOrders
        .filter((o) => Boolean(o.station_status.kitchen))
        .map((o) => projectOrderForStation(o, 'kitchen')),
      active_emergencies: activeEmergencies,
    };
  }

  if (view === 'bar') {
    return {
      view,
      property,
      plan,
      menu_items: store.menu_items.filter(
        (m) => m.property_id === propertyId && m.station === 'bar'
      ),
      orders: propOrders
        .filter((o) => Boolean(o.station_status.bar))
        .map((o) => projectOrderForStation(o, 'bar')),
      active_emergencies: activeEmergencies,
    };
  }

  if (view === 'housekeeping') {
    return {
      view,
      property,
      plan,
      units: propUnits,
      requests: propRequests.filter((r) => r.target_role === 'housekeeping'),
      active_emergencies: activeEmergencies,
    };
  }

  if (view === 'maintenance') {
    return {
      view,
      property,
      plan,
      units: propUnits.map((u) => ({ ...u, nfc_card_uid: '' })),
      requests: propRequests.filter((r) => r.target_role === 'maintenance'),
      active_emergencies: activeEmergencies,
    };
  }

  if (view === 'security') {
    return {
      view,
      property,
      plan,
      units: propUnits.map((u) => ({ ...u, wifi_override_password: undefined })),
      passes: store.visitor_passes.filter((p) => p.property_id === propertyId),
      requests: propRequests.filter((r) => r.is_emergency || r.target_role === 'security'),
      hardware_events: store.hardware_events.filter((h) => h.property_id === propertyId),
      active_emergencies: activeEmergencies,
    };
  }

  if (view === 'desk') {
    return {
      view,
      property,
      plan,
      units: propUnits,
      stays: store.guests_stays.filter((s) => s.property_id === propertyId),
      orders: propOrders,
      requests: propRequests,
      active_emergencies: activeEmergencies,
    };
  }

  const occupied = propUnits.filter((u) => u.status === 'occupied').length;
  return {
    view: 'admin',
    property,
    plan,
    units: propUnits,
    stays: store.guests_stays.filter((s) => s.property_id === propertyId),
    menu_items: store.menu_items.filter((m) => m.property_id === propertyId),
    orders: propOrders,
    requests: propRequests,
    staff: store.staff_users
      .filter((s) => s.property_id === propertyId)
      .map(stripStaffSecrets),
    hardware_events: store.hardware_events.filter((h) => h.property_id === propertyId),
    active_emergencies: activeEmergencies,
    summary: {
      occupancy_rate: propUnits.length > 0 ? Math.round((occupied / propUnits.length) * 100) : 0,
      occupied_units: occupied,
      total_units: propUnits.length,
      open_requests: propRequests.filter((r) => r.status !== 'done').length,
      room_service_revenue: propOrders.reduce((s, o) => s + o.total_amount, 0),
      total_orders: propOrders.length,
      esp_online_count: propUnits.filter((u) => u.esp_online).length,
    },
  };
}
