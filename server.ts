import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import {
  consumeSseTicket,
  createSession,
  getSessionFromToken,
  hashPassword,
  issueSseTicket,
  parseBearerToken,
  revokeSession,
  revokeUserSessions,
  timingSafeStringMatch,
  verifyPassword,
} from './server/auth.ts';
import {
  projectGuestView,
  projectPropertyDirectory,
  projectRoleSnapshot,
  projectSuperAdminSnapshot,
  projectTenantWebsite,
  sanitizeExternalUrl,
  stripStaffSecrets,
} from './server/projections.ts';
import { repository } from './server/repository.ts';
import type {
  AuthUser,
  CmsHighlight,
  DashboardView,
  HardwareEvent,
  HospitalityStore,
  MenuStation,
  Order,
  OrderItem,
  Property,
  RequestStatus,
  RequestTargetRole,
  ScopedRealtimeEvent,
  ServiceRequest,
  StaffRole,
  StaffUserRecord,
  StationTicketStatus,
  SubscriptionStatus,
  TenantModuleKey,
  Unit,
  UnitStatus,
  VisitorPass,
  VisitorPassStatus,
} from './src/shared/types.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

let store: HospitalityStore = repository.load();

const RESERVED_SLUGS = new Set([
  'admin',
  'super-admin',
  'superadmin',
  'desk',
  'kitchen',
  'bar',
  'housekeeping',
  'security',
  'maintenance',
  'login',
  'logout',
  'api',
  'assets',
  'static',
  'public',
  'supabase',
]);

const ROLE_TO_VIEW: Record<StaffRole, Exclude<DashboardView, 'guest'>> = {
  super_admin: 'super-admin',
  owner: 'admin',
  reception: 'desk',
  kitchen: 'kitchen',
  bar: 'bar',
  housekeeping: 'housekeeping',
  security: 'security',
  maintenance: 'maintenance',
};

const VALID_ROLES = new Set<StaffRole>([
  'owner',
  'reception',
  'kitchen',
  'bar',
  'housekeeping',
  'security',
  'maintenance',
]);

const VALID_MODULES = new Set<TenantModuleKey>([
  'guest',
  'desk',
  'kitchen',
  'bar',
  'housekeeping',
  'security',
  'maintenance',
  'website',
  'hardware',
]);

const VALID_UNIT_STATUSES = new Set<UnitStatus>(['available', 'occupied', 'dirty', 'maintenance']);
const VALID_REQUEST_STATUSES = new Set<RequestStatus>(['pending', 'in_progress', 'done']);
const VALID_STATION_STATUSES = new Set<StationTicketStatus>(['new', 'preparing', 'ready', 'delivered']);
const VALID_PASS_STATUSES = new Set<VisitorPassStatus>(['expected', 'inside', 'exited']);
const VALID_SUB_STATUSES = new Set<SubscriptionStatus>(['active', 'trial', 'suspended']);
const VALID_HARDWARE_EVENTS = new Set<HardwareEvent['event_type']>([
  'card_insert',
  'card_remove',
  'door_unlock',
  'staff_checkin',
  'denied',
]);

const GUEST_SAFE_REQUEST_CATEGORIES: Record<string, RequestTargetRole> = {
  'Extra Towels': 'housekeeping',
  'Clean Room': 'housekeeping',
  'Water Refill': 'housekeeping',
  'AC Not Cooling': 'maintenance',
  'TV / Remote': 'maintenance',
  'Lighting': 'maintenance',
  'Plumbing / Shower': 'maintenance',
  'Power / Inverter': 'maintenance',
  'Late Checkout Request': 'reception',
  'Emergency Help Alert': 'security',
};

interface GuestSseClient {
  res: express.Response;
  propertyId: string;
  unitId: string;
}

interface SiteSseClient {
  res: express.Response;
  propertyId: string;
}

interface StaffSseClient {
  res: express.Response;
  sessionId: string;
  propertyId: string | null;
  role: StaffRole;
  view: Exclude<DashboardView, 'guest'>;
}

const guestClients = new Set<GuestSseClient>();
const siteClients = new Set<SiteSseClient>();
const staffClients = new Set<StaffSseClient>();

function canRoleAccessView(role: StaffRole, view: string): view is Exclude<DashboardView, 'guest'> {
  if (role === 'super_admin') {
    return ['super-admin', 'admin', 'desk', 'kitchen', 'bar', 'housekeeping', 'security', 'maintenance'].includes(view);
  }
  if (role === 'owner') {
    return ['desk', 'kitchen', 'bar', 'housekeeping', 'security', 'maintenance', 'admin'].includes(view);
  }
  return ROLE_TO_VIEW[role] === view;
}

function sendSse(res: express.Response, payload: ScopedRealtimeEvent) {
  try {
    res.write(`data: ${JSON.stringify(payload)}\n\n`);
  } catch {
    // Cleanup happens on close
  }
}

interface BroadcastMeta {
  type: ScopedRealtimeEvent['type'];
  propertyId?: string;
  unitId?: string;
  title: string;
  body: string;
  severity: ScopedRealtimeEvent['severity'];
  targetStaffViews: Array<Exclude<DashboardView, 'guest'>>;
  notifyGuest?: boolean;
  notifySite?: boolean;
  allUnits?: boolean;
}

function commitAndBroadcast(meta: BroadcastMeta) {
  repository.save(store);
  const timestamp = new Date().toISOString();

  // Notify authenticated staff & super admin streams
  for (const client of staffClients) {
    if (client.view === 'super-admin') {
      sendSse(client.res, {
        type: meta.targetStaffViews.includes('super-admin') ? meta.type : 'platform_updated',
        title: meta.title,
        body: meta.body,
        severity: meta.severity,
        timestamp,
        super_payload: projectSuperAdminSnapshot(store),
      });
      continue;
    }

    if (!meta.propertyId || client.propertyId !== meta.propertyId) continue;
    const isTargeted =
      meta.targetStaffViews.includes(client.view) || meta.type === 'emergency_alert';
    const rolePayload = projectRoleSnapshot(store, client.propertyId, client.view);
    sendSse(client.res, {
      type: isTargeted ? meta.type : 'snapshot',
      title: meta.title,
      body: meta.body,
      severity: meta.severity,
      timestamp,
      role_payload: rolePayload,
    });
  }

  // Notify matching guest NFC clients
  if (meta.notifyGuest && meta.propertyId) {
    const property = store.properties.find((p) => p.id === meta.propertyId);
    if (property) {
      for (const client of guestClients) {
        if (client.propertyId !== meta.propertyId) continue;
        if (!meta.allUnits && meta.unitId && client.unitId !== meta.unitId) continue;
        const unit = store.units.find((u) => u.id === client.unitId && u.property_id === property.id);
        if (!unit) continue;
        sendSse(client.res, {
          type: meta.type,
          title: meta.title,
          body: meta.body,
          severity: meta.severity,
          timestamp,
          guest_payload: projectGuestView(store, property, unit),
        });
      }
    }
  }

  // Notify matching public tenant website visitors
  if (meta.notifySite && meta.propertyId) {
    const property = store.properties.find((p) => p.id === meta.propertyId);
    if (property && property.is_active && property.is_website_published && property.enabled_modules.includes('website')) {
      const sitePayload = projectTenantWebsite(store, property);
      for (const client of siteClients) {
        if (client.propertyId !== property.id) continue;
        sendSse(client.res, {
          type: 'site_updated',
          title: meta.title,
          body: meta.body,
          severity: 'info',
          timestamp,
          site_payload: sitePayload,
        });
      }
    }
  }
}

function uid(prefix: string) {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

function slugify(input: string) {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function generatePin(): string {
  return String(Math.floor(1000 + Math.random() * 9000));
}

function nextOrderNumber(propertyId: string): string {
  const prop = store.properties.find((p) => p.id === propertyId);
  const prefix = (prop?.slug.slice(0, 2) || 'KS').toUpperCase();
  const count = store.orders.filter((o) => o.property_id === propertyId).length;
  return `${prefix}-${420 + count}`;
}

function isPlatformSetupRequired(): boolean {
  if (process.env.ADMIN_PASSCODE && process.env.ADMIN_PASSCODE.trim().length > 0) {
    return false;
  }
  return !store.staff_users.some(
    (s) => (s.role === 'super_admin' || s.role === 'owner') && Boolean(s.password_hash)
  );
}

function cleanText(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

function isModuleEnabled(property: Property, moduleKey: TenantModuleKey): boolean {
  return property.enabled_modules.includes(moduleKey);
}

function getEffectiveTenantId(req: AuthedRequest): string | null {
  const user = req.staffUser;
  if (!user) return null;
  if (user.role === 'super_admin') {
    const headerId = typeof req.headers['x-tenant-id'] === 'string'
      ? req.headers['x-tenant-id'].trim()
      : '';
    if (headerId && store.properties.some((p) => p.id === headerId)) {
      return headerId;
    }
    return store.properties[0]?.id ?? null;
  }
  return user.property_id;
}

function toAuthUser(record: StaffUserRecord): AuthUser {
  const prop = record.property_id
    ? store.properties.find((p) => p.id === record.property_id)
    : undefined;
  return {
    id: record.id,
    property_id: record.property_id,
    property_name: record.role === 'super_admin' ? 'KoraStay Platform' : prop?.name || 'Property',
    property_slug: prop?.slug || '',
    email: record.email,
    full_name: record.full_name,
    role: record.role,
    enabled_modules:
      record.role === 'super_admin'
        ? Array.from(VALID_MODULES)
        : prop?.enabled_modules || [],
  };
}

interface AuthedRequest extends express.Request {
  staffUser?: StaffUserRecord;
  sessionId?: string;
}

function requireAuth(req: AuthedRequest, res: express.Response, next: express.NextFunction) {
  const token = parseBearerToken(req.headers.authorization);
  const session = getSessionFromToken(token);
  if (!session) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }
  const staff = store.staff_users.find((s) => s.id === session.userId && s.is_active);
  if (!staff || staff.role !== session.role) {
    res.status(401).json({ error: 'Session is no longer valid.' });
    return;
  }
  if (staff.role !== 'super_admin') {
    const prop = store.properties.find((p) => p.id === staff.property_id);
    if (!prop || !prop.is_active || prop.subscription_status === 'suspended') {
      res.status(403).json({ error: 'This property subscription is currently suspended.' });
      return;
    }
  }
  req.staffUser = staff;
  req.sessionId = session.id;
  next();
}

function requireRoles(...allowed: StaffRole[]) {
  return (req: AuthedRequest, res: express.Response, next: express.NextFunction) => {
    const user = req.staffUser;
    if (!user) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (!allowed.includes(user.role)) {
      res.status(403).json({
        error: `Forbidden: requires ${allowed.join(' or ')} role.`,
      });
      return;
    }
    next();
  };
}

function ensureTenantModule(
  req: AuthedRequest,
  res: express.Response,
  moduleKey: TenantModuleKey
): Property | null {
  const tenantId = getEffectiveTenantId(req);
  if (!tenantId) {
    res.status(404).json({ error: 'Property tenant not found.' });
    return null;
  }
  const prop = store.properties.find((p) => p.id === tenantId);
  if (!prop) {
    res.status(404).json({ error: 'Property tenant not found.' });
    return null;
  }
  if (req.staffUser?.role !== 'super_admin' && !isModuleEnabled(prop, moduleKey)) {
    res.status(403).json({
      error: `Module "${moduleKey}" is not enabled on ${prop.name}'s current plan. Contact Super Admin to upgrade.`,
    });
    return null;
  }
  return prop;
}

function resolvePublicProperty(propertySlug: string): Property | null {
  return (
    store.properties.find(
      (p) => p.slug === propertySlug && p.is_active && p.subscription_status !== 'suspended'
    ) || null
  );
}

function resolvePublicUnit(propertySlug: string, unitSlug: string) {
  const property = resolvePublicProperty(propertySlug);
  if (!property) return null;
  const unit = store.units.find((u) => u.property_id === property.id && u.slug === unitSlug);
  if (!unit) return null;
  return { property, unit };
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '512kb' }));

  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    next();
  });

  // =========================================================================
  // 1. PUBLIC DIRECTORY & AUTHENTICATION
  // =========================================================================
  app.get('/api/public/properties', (_req, res) => {
    res.json({ properties: projectPropertyDirectory(store) });
  });

  app.get('/api/auth/status', (_req, res) => {
    res.json({
      setup_required: isPlatformSetupRequired(),
      env_passcode_configured: Boolean(process.env.ADMIN_PASSCODE?.trim()),
      properties: projectPropertyDirectory(store),
      plans: store.plans,
    });
  });

  // One-time first-run Platform Super Admin password claim
  app.post('/api/auth/setup', (req, res) => {
    if (!isPlatformSetupRequired()) {
      res.status(403).json({ error: 'Platform administrator account is already configured.' });
      return;
    }
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const emailInput = cleanText(req.body?.email, 160).toLowerCase();

    if (password.length < 8) {
      res.status(400).json({ error: 'Choose a password of at least 8 characters.' });
      return;
    }

    let superAdmin = store.staff_users.find((s) => s.role === 'super_admin');
    if (!superAdmin) {
      superAdmin = {
        id: 'staff-super',
        property_id: null,
        email: emailInput && emailInput.includes('@') ? emailInput : 'superadmin@korastay.ng',
        full_name: 'Platform Super Admin',
        role: 'super_admin',
        phone: '0800-000-0000',
        rfid_card_uid: '',
        password_hash: null,
        is_active: true,
        created_at: new Date().toISOString(),
      };
      store.staff_users.unshift(superAdmin);
    }

    if (emailInput && emailInput.includes('@')) {
      superAdmin.email = emailInput;
    }
    superAdmin.password_hash = hashPassword(password);
    superAdmin.is_active = true;
    repository.save(store);

    const { token } = createSession(superAdmin);
    res.status(201).json({ token, user: toAuthUser(superAdmin) });
  });

  app.post('/api/auth/login', (req, res) => {
    const email = cleanText(req.body?.email, 160).toLowerCase();
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const envPasscode = process.env.ADMIN_PASSCODE?.trim();

    if (!email || !password) {
      res.status(400).json({ error: 'Email and password are required.' });
      return;
    }

    const user = store.staff_users.find((s) => s.email.toLowerCase() === email);
    if (!user || !user.is_active) {
      res.status(401).json({ error: 'Invalid credentials.' });
      return;
    }

    if (user.role !== 'super_admin') {
      const prop = store.properties.find((p) => p.id === user.property_id);
      if (!prop || !prop.is_active || prop.subscription_status === 'suspended') {
        res.status(403).json({ error: 'This property subscription is currently suspended.' });
        return;
      }
    }

    const matchedEnvAdmin =
      (user.role === 'super_admin' || user.role === 'owner') &&
      Boolean(envPasscode) &&
      timingSafeStringMatch(password, envPasscode!);
    const matchedHash = verifyPassword(password, user.password_hash);

    if (!matchedEnvAdmin && !matchedHash) {
      res.status(401).json({ error: 'Invalid credentials.' });
      return;
    }

    const { token } = createSession(user);
    res.json({ token, user: toAuthUser(user) });
  });

  app.post('/api/auth/logout', (req, res) => {
    revokeSession(parseBearerToken(req.headers.authorization));
    res.json({ ok: true });
  });

  app.get('/api/auth/me', requireAuth, (req: AuthedRequest, res) => {
    res.json({ user: toAuthUser(req.staffUser!) });
  });

  app.post('/api/auth/sse-ticket', requireAuth, (req: AuthedRequest, res) => {
    const requestedView = cleanText(req.body?.view, 32) || ROLE_TO_VIEW[req.staffUser!.role];
    if (!canRoleAccessView(req.staffUser!.role, requestedView)) {
      res.status(403).json({ error: 'You do not have access to that dashboard stream.' });
      return;
    }
    const ticket = issueSseTicket(req.sessionId!, requestedView);
    res.json({ ticket });
  });

  // =========================================================================
  // 2. PUBLIC TENANT WEBSITE LANDING PAGES (/:propertySlug)
  // =========================================================================
  app.get('/api/public/site/:propertySlug', (req, res) => {
    const property = resolvePublicProperty(req.params.propertySlug);
    if (!property || !property.is_website_published || !isModuleEnabled(property, 'website')) {
      res.status(404).json({ error: 'Property website is unavailable or unpublished.' });
      return;
    }
    res.json(projectTenantWebsite(store, property));
  });

  app.get('/api/public/site-events/:propertySlug', (req, res) => {
    const property = resolvePublicProperty(req.params.propertySlug);
    if (!property || !property.is_website_published || !isModuleEnabled(property, 'website')) {
      res.status(404).json({ error: 'Property website unavailable.' });
      return;
    }
    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
    });
    const client: SiteSseClient = { res, propertyId: property.id };
    siteClients.add(client);

    sendSse(res, {
      type: 'snapshot',
      title: 'Connected',
      body: 'Live website updates active.',
      severity: 'info',
      timestamp: new Date().toISOString(),
      site_payload: projectTenantWebsite(store, property),
    });

    const keepAlive = setInterval(() => {
      try {
        res.write(': keep-alive\n\n');
      } catch {
        clearInterval(keepAlive);
        siteClients.delete(client);
      }
    }, 25000);

    req.on('close', () => {
      clearInterval(keepAlive);
      siteClients.delete(client);
    });
  });

  // =========================================================================
  // 3. PUBLIC GUEST NFC ROUTES (/:propertySlug/:unitSlug)
  // =========================================================================
  app.get('/api/public/guest/:propertySlug/:unitSlug', (req, res) => {
    const found = resolvePublicUnit(req.params.propertySlug, req.params.unitSlug);
    if (!found || !isModuleEnabled(found.property, 'guest')) {
      res.status(404).json({ error: 'Room concierge not found or inactive.' });
      return;
    }
    res.json(projectGuestView(store, found.property, found.unit));
  });

  app.get('/api/public/events/:propertySlug/:unitSlug', (req, res) => {
    const found = resolvePublicUnit(req.params.propertySlug, req.params.unitSlug);
    if (!found || !isModuleEnabled(found.property, 'guest')) {
      res.status(404).json({ error: 'Room not found.' });
      return;
    }
    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
    });

    const client: GuestSseClient = { res, propertyId: found.property.id, unitId: found.unit.id };
    guestClients.add(client);

    sendSse(res, {
      type: 'snapshot',
      title: 'Connected',
      body: 'Live room concierge active.',
      severity: 'info',
      timestamp: new Date().toISOString(),
      guest_payload: projectGuestView(store, found.property, found.unit),
    });

    const keepAlive = setInterval(() => {
      try {
        res.write(': keep-alive\n\n');
      } catch {
        clearInterval(keepAlive);
        guestClients.delete(client);
      }
    }, 25000);

    req.on('close', () => {
      clearInterval(keepAlive);
      guestClients.delete(client);
    });
  });

  app.patch('/api/public/guest/:propertySlug/:unitSlug/dnd', (req, res) => {
    const found = resolvePublicUnit(req.params.propertySlug, req.params.unitSlug);
    if (!found) {
      res.status(404).json({ error: 'Room not found.' });
      return;
    }
    found.unit.is_dnd = Boolean(req.body?.is_dnd);
    commitAndBroadcast({
      type: 'unit_updated',
      propertyId: found.property.id,
      unitId: found.unit.id,
      title: found.unit.is_dnd ? `${found.unit.label} · DND ON` : `${found.unit.label} · DND Cleared`,
      body: found.unit.is_dnd ? 'Room locked on Housekeeping queue.' : 'Room open for service.',
      severity: found.unit.is_dnd ? 'warning' : 'info',
      targetStaffViews: ['housekeeping', 'desk', 'admin'],
      notifyGuest: true,
    });
    res.json(projectGuestView(store, found.property, found.unit));
  });

  app.post('/api/public/guest/:propertySlug/:unitSlug/requests', (req, res) => {
    const found = resolvePublicUnit(req.params.propertySlug, req.params.unitSlug);
    if (!found) {
      res.status(404).json({ error: 'Room not found.' });
      return;
    }
    const category = cleanText(req.body?.category, 60);
    const mappedRole = GUEST_SAFE_REQUEST_CATEGORIES[category];
    if (!mappedRole) {
      res.status(400).json({ error: 'Invalid service request category.' });
      return;
    }
    const isEmergency = category === 'Emergency Help Alert';
    const note = cleanText(req.body?.note, 300);

    const request: ServiceRequest = {
      id: uid('req'),
      property_id: found.property.id,
      unit_id: found.unit.id,
      unit_label: found.unit.label,
      target_role: mappedRole,
      category,
      note,
      priority: isEmergency ? 'urgent' : mappedRole === 'maintenance' ? 'high' : 'normal',
      status: 'pending',
      is_emergency: isEmergency,
      created_at: new Date().toISOString(),
    };
    store.service_requests.unshift(request);
    if (category === 'Clean Room') found.unit.status = 'dirty';

    const targetView: Exclude<DashboardView, 'guest'> =
      mappedRole === 'reception' ? 'desk' : mappedRole;

    commitAndBroadcast({
      type: isEmergency ? 'emergency_alert' : 'new_request',
      propertyId: found.property.id,
      unitId: found.unit.id,
      title: isEmergency ? `EMERGENCY · ${found.unit.label}` : `${category} · ${found.unit.label}`,
      body: isEmergency ? note || `Urgent help requested in ${found.unit.label}!` : note || `Routed to ${mappedRole}.`,
      severity: isEmergency ? 'critical' : 'warning',
      targetStaffViews: isEmergency ? ['security', 'desk', 'admin'] : [targetView, 'desk', 'admin'],
      notifyGuest: true,
      notifySite: category === 'Clean Room',
    });
    res.status(201).json({ request, guest_payload: projectGuestView(store, found.property, found.unit) });
  });

  app.post('/api/public/guest/:propertySlug/:unitSlug/orders', (req, res) => {
    const found = resolvePublicUnit(req.params.propertySlug, req.params.unitSlug);
    if (!found) {
      res.status(404).json({ error: 'Room not found.' });
      return;
    }
    const rawItems = req.body?.items;
    if (!Array.isArray(rawItems) || rawItems.length === 0 || rawItems.length > 30) {
      res.status(400).json({ error: 'Provide between 1 and 30 valid menu items.' });
      return;
    }

    const activeStay = store.guests_stays.find(
      (s) => s.property_id === found.property.id && s.unit_id === found.unit.id && s.is_active
    );
    const orderId = uid('ord');
    const orderItems: OrderItem[] = [];
    const stationsPresent = new Set<MenuStation>();
    let total = 0;

    for (const entry of rawItems) {
      const menuItemId = cleanText(entry?.menu_item_id, 64);
      const qty = Math.floor(Number(entry?.quantity));
      if (!menuItemId || !Number.isFinite(qty) || qty < 1 || qty > 20) continue;
      const menuItem = store.menu_items.find(
        (m) => m.id === menuItemId && m.property_id === found.property.id && m.is_available
      );
      if (!menuItem) continue;
      orderItems.push({
        id: uid('oi'),
        order_id: orderId,
        menu_item_id: menuItem.id,
        station: menuItem.station,
        name: menuItem.name,
        unit_price: menuItem.price,
        quantity: qty,
      });
      stationsPresent.add(menuItem.station);
      total += menuItem.price * qty;
    }

    if (orderItems.length === 0) {
      res.status(400).json({ error: 'Selected items are unavailable or sold out.' });
      return;
    }

    const now = new Date().toISOString();
    const stationStatus: Order['station_status'] = {};
    for (const st of stationsPresent) {
      stationStatus[st] = { status: 'new', updated_at: now };
    }

    const newOrder: Order = {
      id: orderId,
      order_number: nextOrderNumber(found.property.id),
      property_id: found.property.id,
      unit_id: found.unit.id,
      unit_label: found.unit.label,
      guest_name: activeStay?.guest_name ?? 'In-Room Guest',
      guest_note: cleanText(req.body?.guest_note, 240),
      items: orderItems,
      station_status: stationStatus,
      total_amount: total,
      is_paid: false,
      payment_method: 'room_folio',
      created_at: now,
      updated_at: now,
    };
    store.orders.unshift(newOrder);

    const targetViews: Array<Exclude<DashboardView, 'guest'>> = ['desk', 'admin'];
    if (stationsPresent.has('kitchen')) targetViews.push('kitchen');
    if (stationsPresent.has('bar')) targetViews.push('bar');

    commitAndBroadcast({
      type: 'new_order',
      propertyId: found.property.id,
      unitId: found.unit.id,
      title: `New Order · ${found.unit.label} (${newOrder.order_number})`,
      body: stationsPresent.has('kitchen') && stationsPresent.has('bar')
        ? 'Split between Kitchen & Bar.'
        : 'Routed to preparation queue.',
      severity: 'warning',
      targetStaffViews: targetViews,
      notifyGuest: true,
    });
    res.status(201).json({ order: newOrder, guest_payload: projectGuestView(store, found.property, found.unit) });
  });

  app.post('/api/public/guest/:propertySlug/:unitSlug/passes', (req, res) => {
    const found = resolvePublicUnit(req.params.propertySlug, req.params.unitSlug);
    if (!found) {
      res.status(404).json({ error: 'Room not found.' });
      return;
    }
    const visitorName = cleanText(req.body?.visitor_name, 80);
    if (!visitorName) {
      res.status(400).json({ error: 'Visitor name required.' });
      return;
    }
    const rawType = cleanText(req.body?.visitor_type, 20);
    const visitorType: VisitorPass['visitor_type'] =
      rawType === 'delivery' || rawType === 'contractor' ? rawType : 'guest';
    const activeStay = store.guests_stays.find(
      (s) => s.property_id === found.property.id && s.unit_id === found.unit.id && s.is_active
    );

    const pass: VisitorPass = {
      id: uid('pass'),
      property_id: found.property.id,
      unit_id: found.unit.id,
      unit_label: found.unit.label,
      visitor_name: visitorName,
      visitor_type: visitorType,
      phone: cleanText(req.body?.phone, 32) || 'Not provided',
      code: generatePin(),
      status: 'expected',
      created_by: activeStay?.guest_name || found.unit.label,
      created_at: new Date().toISOString(),
      expires_at: new Date(Date.now() + 4 * 3_600_000).toISOString(),
    };
    store.visitor_passes.unshift(pass);

    commitAndBroadcast({
      type: 'visitor_pass',
      propertyId: found.property.id,
      unitId: found.unit.id,
      title: `Gate Pass · PIN ${pass.code}`,
      body: `${pass.visitor_name} cleared for ${found.unit.label}.`,
      severity: 'info',
      targetStaffViews: ['security', 'desk', 'admin'],
      notifyGuest: true,
    });
    res.status(201).json({ pass, guest_payload: projectGuestView(store, found.property, found.unit) });
  });

  // =========================================================================
  // 4. AUTHENTICATED SNAPSHOTS & ROLE-FILTERED SSE
  // =========================================================================
  app.get('/api/super/snapshot', requireAuth, requireRoles('super_admin'), (_req, res) => {
    res.json(projectSuperAdminSnapshot(store));
  });

  app.get('/api/staff/snapshot/:view', requireAuth, (req: AuthedRequest, res) => {
    const view = cleanText(req.params.view, 32);
    if (!canRoleAccessView(req.staffUser!.role, view) || view === 'super-admin') {
      res.status(403).json({
        error: `Access restricted: your role (${req.staffUser!.role}) cannot open /${view}.`,
      });
      return;
    }

    const tenantId = getEffectiveTenantId(req);
    const property = tenantId ? store.properties.find((p) => p.id === tenantId) : undefined;
    if (!property) {
      res.status(404).json({ error: 'Property tenant not found.' });
      return;
    }

    // Enforce module entitlement per tenant plan for non-super-admins
    if (view !== 'admin' && req.staffUser!.role !== 'super_admin' && !isModuleEnabled(property, view)) {
      res.status(403).json({
        error: `The ${view} dashboard is not enabled on ${property.name}'s current plan.`,
      });
      return;
    }

    res.json(projectRoleSnapshot(store, property.id, view));
  });

  app.get('/api/staff/events', (req, res) => {
    const ticket = typeof req.query.ticket === 'string' ? req.query.ticket : undefined;
    const verified = consumeSseTicket(ticket);
    if (!verified) {
      res.status(401).json({ error: 'Invalid or expired stream ticket.' });
      return;
    }
    const view = verified.view;
    if (!canRoleAccessView(verified.session.role, view)) {
      res.status(403).json({ error: 'Forbidden stream view.' });
      return;
    }

    const tenantParam =
      verified.session.role === 'super_admin' && typeof req.query.tenantId === 'string'
        ? req.query.tenantId.trim()
        : verified.session.propertyId;

    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
    });

    const client: StaffSseClient = {
      res,
      sessionId: verified.session.id,
      propertyId: view === 'super-admin' ? null : tenantParam || store.properties[0]?.id || null,
      role: verified.session.role,
      view,
    };
    staffClients.add(client);

    if (view === 'super-admin') {
      sendSse(res, {
        type: 'snapshot',
        title: 'Connected',
        body: 'Platform live updates active.',
        severity: 'info',
        timestamp: new Date().toISOString(),
        super_payload: projectSuperAdminSnapshot(store),
      });
    } else if (client.propertyId) {
      sendSse(res, {
        type: 'snapshot',
        title: 'Connected',
        body: 'Zero-polling live updates active.',
        severity: 'info',
        timestamp: new Date().toISOString(),
        role_payload: projectRoleSnapshot(store, client.propertyId, view),
      });
    }

    const keepAlive = setInterval(() => {
      try {
        res.write(': keep-alive\n\n');
      } catch {
        clearInterval(keepAlive);
        staffClients.delete(client);
      }
    }, 25000);

    req.on('close', () => {
      clearInterval(keepAlive);
      staffClients.delete(client);
    });
  });

  // =========================================================================
  // 5. SUPER ADMIN PLATFORM ROUTES (Plans, Tenants, Module Flags)
  // =========================================================================
  app.post('/api/super/tenants', requireAuth, requireRoles('super_admin'), (req, res) => {
    const name = cleanText(req.body?.name, 80);
    const rawSlug = cleanText(req.body?.slug, 60) || name;
    const slug = slugify(rawSlug);
    const location = cleanText(req.body?.location, 80) || 'Lagos, Nigeria';
    const type = req.body?.type === 'shortlet' ? 'shortlet' : 'hotel';
    const planId = cleanText(req.body?.plan_id, 64);
    const ownerName = cleanText(req.body?.owner_name, 80);
    const ownerEmail = cleanText(req.body?.owner_email, 160).toLowerCase();
    const ownerPassword = typeof req.body?.owner_password === 'string' ? req.body.owner_password : '';

    if (!name || !slug) {
      res.status(400).json({ error: 'Property name and URL slug are required.' });
      return;
    }
    if (RESERVED_SLUGS.has(slug)) {
      res.status(400).json({ error: `"/${slug}" is reserved by the platform. Choose another slug.` });
      return;
    }
    if (store.properties.some((p) => p.slug === slug)) {
      res.status(409).json({ error: `A tenant with slug "/${slug}" already exists.` });
      return;
    }
    if (!ownerName || !ownerEmail.includes('@') || ownerPassword.length < 8) {
      res.status(400).json({ error: 'Provide an Owner name, valid email, and 8+ char password.' });
      return;
    }
    if (store.staff_users.some((s) => s.email.toLowerCase() === ownerEmail)) {
      res.status(409).json({ error: 'Owner email is already in use.' });
      return;
    }

    const plan = store.plans.find((p) => p.id === planId) || store.plans[0];
    const propId = uid('prop');
    const newProp: Property = {
      id: propId,
      name,
      slug,
      location,
      type,
      wifi_ssid: `${name.replace(/[^A-Za-z0-9]/g, '').slice(0, 14)}_Guest`,
      wifi_password: 'Welcome2026!',
      checkout_default_time: '12:00 PM',
      accent_color: '#0F5C52',
      tagline: `Refined ${type === 'shortlet' ? 'serviced apartments' : 'boutique stays'} in ${location}.`,
      whatsapp_fallback: '+2348000000000',
      phone_number: '+234 800 000 0000',
      google_review_url: '',
      plan_id: plan.id,
      plan_tier: `${plan.name} (₦${plan.monthly_price.toLocaleString('en-NG')}/mo)`,
      subscription_status: 'active',
      enabled_modules: [...plan.enabled_modules],
      is_website_published: true,
      website_cms: {
        hero_eyebrow: `${location} · ${type === 'shortlet' ? 'Serviced Apartments' : 'Boutique Hotel'}`,
        hero_headline: `Welcome to ${name}.`,
        hero_subheadline: `Modern hospitality with instant room Wi-Fi, digital concierge requests, and seamless guest care in ${location}.`,
        hero_image_key: 'suite',
        cta_label: 'Book Direct',
        cta_url: '',
        about_title: `Stay comfortably at ${name}`,
        about_body: 'Every room features an NFC & QR welcome card connected live to our hospitality team — zero app downloads needed.',
        address: location,
        check_in_time: '2:00 PM',
        booking_email: ownerEmail,
        instagram_url: '',
        highlights: [
          { title: '24/7 Power & High-Speed Wi-Fi', description: 'Reliable connectivity and backup power throughout your stay.' },
          { title: 'Digital Room Concierge', description: 'One tap for housekeeping, dining, or gate passes.' },
        ],
      },
      guide_blocks: [
        { title: 'Check-In & Check-Out', body: 'Check-in starts at 2:00 PM. Checkout is 12:00 PM unless late checkout is approved.' },
      ],
      is_active: true,
    };

    store.properties.push(newProp);

    // Seed 2 starter units so their public site & guest NFC cards work immediately
    for (let i = 1; i <= 2; i++) {
      const label = type === 'shortlet' ? `Suite A${i}` : `Room 10${i}`;
      store.units.push({
        id: `${slug.slice(0, 4)}-u-${i}`,
        property_id: propId,
        label,
        slug: slugify(label),
        category: type === 'shortlet' ? '2-Bed Serviced Loft' : 'Deluxe King',
        floor: 'Floor 1',
        nightly_rate: 150000,
        status: 'available',
        is_dnd: false,
        nfc_card_uid: `04:AA:${i}0:01:0${i}`,
        esp_device_id: `ESP32-${slug.slice(0, 4).toUpperCase()}-0${i}`,
        esp_online: true,
        esp_last_seen: new Date().toISOString(),
        power_on: false,
      });
    }

    store.staff_users.push({
      id: uid('staff'),
      property_id: propId,
      email: ownerEmail,
      full_name: ownerName,
      role: 'owner',
      phone: 'Not provided',
      rfid_card_uid: '',
      password_hash: hashPassword(ownerPassword),
      is_active: true,
      created_at: new Date().toISOString(),
    });

    commitAndBroadcast({
      type: 'platform_updated',
      title: `Tenant Created · ${name}`,
      body: `Live at /${slug} on ${plan.name} plan.`,
      severity: 'success',
      targetStaffViews: ['super-admin'],
    });
    res.status(201).json(newProp);
  });

  app.patch('/api/super/tenants/:id', requireAuth, requireRoles('super_admin'), (req, res) => {
    const property = store.properties.find((p) => p.id === req.params.id);
    if (!property) {
      res.status(404).json({ error: 'Tenant not found.' });
      return;
    }

    if (typeof req.body?.plan_id === 'string') {
      const plan = store.plans.find((pl) => pl.id === req.body.plan_id);
      if (!plan) {
        res.status(400).json({ error: 'Plan not found.' });
        return;
      }
      property.plan_id = plan.id;
      property.plan_tier = `${plan.name} (₦${plan.monthly_price.toLocaleString('en-NG')}/mo)`;
      if (req.body.apply_plan_modules !== false) {
        property.enabled_modules = [...plan.enabled_modules];
      }
    }

    if (Array.isArray(req.body?.enabled_modules)) {
      property.enabled_modules = req.body.enabled_modules.filter((m: unknown) =>
        VALID_MODULES.has(m as TenantModuleKey)
      ) as TenantModuleKey[];
    }

    if (typeof req.body?.subscription_status === 'string') {
      const nextSub = req.body.subscription_status as SubscriptionStatus;
      if (!VALID_SUB_STATUSES.has(nextSub)) {
        res.status(400).json({ error: 'Invalid subscription status.' });
        return;
      }
      property.subscription_status = nextSub;
      if (nextSub === 'suspended') {
        property.is_active = false;
        // Revoke active sessions for suspended tenant staff
        for (const s of store.staff_users) {
          if (s.property_id === property.id) revokeUserSessions(s.id);
        }
      } else {
        property.is_active = true;
      }
    }

    if (req.body?.is_active !== undefined) {
      property.is_active = Boolean(req.body.is_active);
    }

    commitAndBroadcast({
      type: 'platform_updated',
      propertyId: property.id,
      title: `Tenant Updated · ${property.name}`,
      body: `Plan and dashboard entitlements synced.`,
      severity: 'info',
      targetStaffViews: ['super-admin', 'admin'],
      notifySite: true,
    });
    res.json(property);
  });

  app.patch('/api/super/plans/:id', requireAuth, requireRoles('super_admin'), (req, res) => {
    const plan = store.plans.find((p) => p.id === req.params.id);
    if (!plan) {
      res.status(404).json({ error: 'Plan not found.' });
      return;
    }
    if (req.body?.name !== undefined) plan.name = cleanText(req.body.name, 40) || plan.name;
    if (req.body?.description !== undefined) plan.description = cleanText(req.body.description, 180);
    if (req.body?.monthly_price !== undefined) {
      const price = Math.max(0, Number(req.body.monthly_price));
      if (Number.isFinite(price)) plan.monthly_price = price;
    }
    if (req.body?.max_units !== undefined) {
      const maxU = Math.max(1, Math.floor(Number(req.body.max_units)));
      if (Number.isFinite(maxU)) plan.max_units = maxU;
    }
    if (Array.isArray(req.body?.enabled_modules)) {
      plan.enabled_modules = req.body.enabled_modules.filter((m: unknown) =>
        VALID_MODULES.has(m as TenantModuleKey)
      ) as TenantModuleKey[];
    }

    // Keep plan_tier labels fresh on subscribed properties
    for (const p of store.properties) {
      if (p.plan_id === plan.id) {
        p.plan_tier = `${plan.name} (₦${plan.monthly_price.toLocaleString('en-NG')}/mo)`;
        if (req.body?.sync_tenants) {
          p.enabled_modules = [...plan.enabled_modules];
        }
      }
    }

    commitAndBroadcast({
      type: 'platform_updated',
      title: `Plan Updated · ${plan.name}`,
      body: `Pricing and default modules saved.`,
      severity: 'success',
      targetStaffViews: ['super-admin'],
    });
    res.json(plan);
  });

  // =========================================================================
  // 6. TENANT STAFF MUTATION ROUTES (Strict property_id & module checks!)
  // =========================================================================
  app.patch(
    '/api/units/:id',
    requireAuth,
    requireRoles('super_admin', 'owner', 'reception', 'housekeeping', 'maintenance'),
    (req: AuthedRequest, res) => {
      const tenantId = getEffectiveTenantId(req);
      const unit = store.units.find((u) => u.id === req.params.id && u.property_id === tenantId);
      if (!unit) {
        res.status(404).json({ error: 'Unit not found in your property.' });
        return;
      }
      const role = req.staffUser!.role;
      const nextStatus = req.body?.status as UnitStatus | undefined;
      if (nextStatus !== undefined) {
        if (!VALID_UNIT_STATUSES.has(nextStatus)) {
          res.status(400).json({ error: 'Invalid unit status.' });
          return;
        }
        if (role === 'housekeeping' && nextStatus !== 'available' && nextStatus !== 'dirty') {
          res.status(403).json({ error: 'Housekeeping can only mark rooms Ready or Needs Cleaning.' });
          return;
        }
        if (role === 'maintenance' && nextStatus !== 'available' && nextStatus !== 'maintenance') {
          res.status(403).json({ error: 'Maintenance can only mark rooms Ready or Maintenance.' });
          return;
        }
        unit.status = nextStatus;
      }
      if (req.body?.is_dnd !== undefined && (role === 'super_admin' || role === 'owner' || role === 'reception')) {
        unit.is_dnd = Boolean(req.body.is_dnd);
      }
      commitAndBroadcast({
        type: 'unit_updated',
        propertyId: unit.property_id,
        unitId: unit.id,
        title: `${unit.label} Updated`,
        body: `Status: ${unit.status}`,
        severity: unit.status === 'available' ? 'success' : 'info',
        targetStaffViews: ['desk', 'housekeeping', 'maintenance', 'admin'],
        notifyGuest: true,
        notifySite: true,
      });
      res.json(unit);
    }
  );

  app.post(
    '/api/stays/checkin',
    requireAuth,
    requireRoles('super_admin', 'owner', 'reception'),
    (req: AuthedRequest, res) => {
      const property = ensureTenantModule(req, res, 'desk');
      if (!property) return;
      const unitId = cleanText(req.body?.unit_id, 64);
      const guestName = cleanText(req.body?.guest_name, 100);
      const unit = store.units.find((u) => u.id === unitId && u.property_id === property.id);
      if (!unit || !guestName) {
        res.status(400).json({ error: 'Valid unit and guest name required.' });
        return;
      }
      for (const s of store.guests_stays) {
        if (s.property_id === property.id && s.unit_id === unitId && s.is_active) s.is_active = false;
      }
      const stay = {
        id: uid('stay'),
        property_id: property.id,
        unit_id: unitId,
        guest_name: guestName,
        phone: cleanText(req.body?.phone, 32) || 'Not provided',
        rfid_card_uid: cleanText(req.body?.rfid_card_uid, 64) || unit.nfc_card_uid,
        check_in_at: new Date().toISOString(),
        check_out_at:
          typeof req.body?.check_out_at === 'string' && !Number.isNaN(Date.parse(req.body.check_out_at))
            ? req.body.check_out_at
            : new Date(Date.now() + 24 * 3_600_000).toISOString(),
        nightly_rate: Math.max(0, Number(req.body?.nightly_rate) || unit.nightly_rate || 145000),
        is_active: true,
      };
      store.guests_stays.unshift(stay);
      unit.status = 'occupied';
      unit.is_dnd = false;
      unit.power_on = true;

      commitAndBroadcast({
        type: 'unit_updated',
        propertyId: property.id,
        unitId: unit.id,
        title: `Checked In · ${unit.label}`,
        body: `${stay.guest_name} assigned.`,
        severity: 'success',
        targetStaffViews: ['desk', 'security', 'admin'],
        notifyGuest: true,
        notifySite: true,
      });
      res.status(201).json(stay);
    }
  );

  app.post(
    '/api/stays/:id/checkout',
    requireAuth,
    requireRoles('super_admin', 'owner', 'reception'),
    (req: AuthedRequest, res) => {
      const property = ensureTenantModule(req, res, 'desk');
      if (!property) return;
      const stay = store.guests_stays.find((s) => s.id === req.params.id && s.property_id === property.id);
      if (!stay) {
        res.status(404).json({ error: 'Active stay not found.' });
        return;
      }
      stay.is_active = false;
      const unit = store.units.find((u) => u.id === stay.unit_id && u.property_id === property.id);
      if (unit) {
        unit.status = 'dirty';
        unit.is_dnd = false;
        unit.power_on = false;
        if (req.body?.settle_folio) {
          for (const o of store.orders) {
            if (o.property_id === property.id && o.unit_id === unit.id && !o.is_paid) {
              o.is_paid = true;
              o.payment_method = 'card';
            }
          }
        }
        store.service_requests.unshift({
          id: uid('req'),
          property_id: property.id,
          unit_id: unit.id,
          unit_label: unit.label,
          target_role: 'housekeeping',
          category: 'Check-Out Clean',
          note: `Guest ${stay.guest_name} checked out. Reset required.`,
          priority: 'high',
          status: 'pending',
          created_at: new Date().toISOString(),
        });
      }
      commitAndBroadcast({
        type: 'new_request',
        propertyId: property.id,
        unitId: unit?.id,
        title: `Check-Out · ${unit?.label ?? 'Unit'}`,
        body: 'Check-out clean queued for Housekeeping.',
        severity: 'warning',
        targetStaffViews: ['housekeeping', 'desk', 'admin'],
        notifyGuest: true,
        notifySite: true,
      });
      res.json({ ok: true });
    }
  );

  app.patch(
    '/api/orders/:orderId/station/:station',
    requireAuth,
    requireRoles('super_admin', 'owner', 'kitchen', 'bar', 'reception'),
    (req: AuthedRequest, res) => {
      const station = req.params.station as MenuStation;
      const role = req.staffUser!.role;
      if (role === 'kitchen' && station !== 'kitchen') {
        res.status(403).json({ error: 'Kitchen can only update Kitchen tickets.' });
        return;
      }
      if (role === 'bar' && station !== 'bar') {
        res.status(403).json({ error: 'Bar can only update Bar tickets.' });
        return;
      }
      const nextStatus = req.body?.status as StationTicketStatus;
      if (!VALID_STATION_STATUSES.has(nextStatus)) {
        res.status(400).json({ error: 'Invalid station ticket status.' });
        return;
      }
      const tenantId = getEffectiveTenantId(req);
      const order = store.orders.find((o) => o.id === req.params.orderId && o.property_id === tenantId);
      if (!order || !order.station_status[station]) {
        res.status(404).json({ error: 'Ticket not found.' });
        return;
      }
      order.station_status[station] = { status: nextStatus, updated_at: new Date().toISOString() };
      order.updated_at = new Date().toISOString();

      commitAndBroadcast({
        type: 'order_status',
        propertyId: order.property_id,
        unitId: order.unit_id,
        title: `${order.unit_label} · ${station} ${nextStatus}`,
        body: `Order ${order.order_number} updated.`,
        severity: nextStatus === 'ready' ? 'success' : 'info',
        targetStaffViews: ['desk', 'admin', 'kitchen', 'bar'],
        notifyGuest: true,
      });
      res.json({ ok: true });
    }
  );

  app.patch(
    '/api/orders/:orderId/folio',
    requireAuth,
    requireRoles('super_admin', 'owner', 'reception'),
    (req: AuthedRequest, res) => {
      const tenantId = getEffectiveTenantId(req);
      const order = store.orders.find((o) => o.id === req.params.orderId && o.property_id === tenantId);
      if (!order) {
        res.status(404).json({ error: 'Order not found.' });
        return;
      }
      order.is_paid = Boolean(req.body?.is_paid);
      order.updated_at = new Date().toISOString();
      commitAndBroadcast({
        type: 'snapshot',
        propertyId: order.property_id,
        unitId: order.unit_id,
        title: `Folio Updated · ${order.unit_label}`,
        body: `Order ${order.order_number} marked ${order.is_paid ? 'Paid' : 'Unpaid'}.`,
        severity: 'info',
        targetStaffViews: ['desk', 'admin'],
        notifyGuest: true,
      });
      res.json({ ok: true });
    }
  );

  app.patch(
    '/api/menu/:id',
    requireAuth,
    requireRoles('super_admin', 'owner', 'kitchen', 'bar'),
    (req: AuthedRequest, res) => {
      const tenantId = getEffectiveTenantId(req);
      const item = store.menu_items.find((m) => m.id === req.params.id && m.property_id === tenantId);
      if (!item) {
        res.status(404).json({ error: 'Menu item not found.' });
        return;
      }
      const role = req.staffUser!.role;
      if (role !== 'super_admin' && role !== 'owner' && role !== item.station) {
        res.status(403).json({ error: `Only ${item.station} or Owner can toggle this item.` });
        return;
      }
      item.is_available = Boolean(req.body?.is_available);
      commitAndBroadcast({
        type: 'menu_updated',
        propertyId: item.property_id,
        title: item.is_available ? `Back in Stock · ${item.name}` : `86'd / Sold Out · ${item.name}`,
        body: 'Guest menus and public website updated live.',
        severity: item.is_available ? 'success' : 'warning',
        targetStaffViews: [item.station === 'bar' ? 'bar' : 'kitchen', 'admin'],
        notifyGuest: true,
        notifySite: true,
        allUnits: true,
      });
      res.json(item);
    }
  );

  app.patch(
    '/api/requests/:id',
    requireAuth,
    requireRoles('super_admin', 'owner', 'reception', 'housekeeping', 'maintenance', 'security'),
    (req: AuthedRequest, res) => {
      const tenantId = getEffectiveTenantId(req);
      const request = store.service_requests.find((r) => r.id === req.params.id && r.property_id === tenantId);
      if (!request) {
        res.status(404).json({ error: 'Request not found.' });
        return;
      }
      const role = req.staffUser!.role;
      const permitted =
        role === 'super_admin' ||
        role === 'owner' ||
        role === 'reception' ||
        request.target_role === role ||
        (request.is_emergency && role === 'security');
      if (!permitted) {
        res.status(403).json({ error: 'Cannot modify requests for another department.' });
        return;
      }
      const nextStatus = req.body?.status as RequestStatus;
      if (!VALID_REQUEST_STATUSES.has(nextStatus)) {
        res.status(400).json({ error: 'Invalid request status.' });
        return;
      }
      request.status = nextStatus;
      request.assigned_to = req.staffUser!.full_name;
      if (nextStatus === 'done') request.resolved_at = new Date().toISOString();

      const unit = store.units.find((u) => u.id === request.unit_id && u.property_id === request.property_id);
      if (unit && nextStatus === 'done') {
        const cat = request.category.toLowerCase();
        if (request.target_role === 'housekeeping' && (cat.includes('clean') || cat.includes('check-out'))) {
          unit.status = 'available';
        } else if (request.target_role === 'maintenance' && unit.status === 'maintenance') {
          unit.status = 'available';
        }
      }

      commitAndBroadcast({
        type: 'request_updated',
        propertyId: request.property_id,
        unitId: request.unit_id,
        title: `${request.unit_label} · ${request.category} (${nextStatus})`,
        body: `Updated by ${req.staffUser!.full_name}.`,
        severity: nextStatus === 'done' ? 'success' : 'info',
        targetStaffViews: ['desk', 'admin', request.target_role === 'reception' ? 'desk' : request.target_role],
        notifyGuest: true,
        notifySite: nextStatus === 'done',
      });
      res.json(request);
    }
  );

  app.post(
    '/api/passes',
    requireAuth,
    requireRoles('super_admin', 'owner', 'reception', 'security'),
    (req: AuthedRequest, res) => {
      const property = ensureTenantModule(req, res, 'security');
      if (!property) return;
      const unitId = cleanText(req.body?.unit_id, 64);
      const visitorName = cleanText(req.body?.visitor_name, 80);
      const unit = store.units.find((u) => u.id === unitId && u.property_id === property.id);
      if (!unit || !visitorName) {
        res.status(400).json({ error: 'Valid unit and visitor name required.' });
        return;
      }
      const rawType = cleanText(req.body?.visitor_type, 20);
      const visitorType: VisitorPass['visitor_type'] =
        rawType === 'delivery' || rawType === 'contractor' ? rawType : 'guest';
      const pass: VisitorPass = {
        id: uid('pass'),
        property_id: property.id,
        unit_id: unit.id,
        unit_label: unit.label,
        visitor_name: visitorName,
        visitor_type: visitorType,
        phone: cleanText(req.body?.phone, 32) || 'Not provided',
        code: generatePin(),
        status: 'expected',
        created_by: req.staffUser!.full_name,
        created_at: new Date().toISOString(),
        expires_at: new Date(Date.now() + 4 * 3_600_000).toISOString(),
      };
      store.visitor_passes.unshift(pass);
      commitAndBroadcast({
        type: 'visitor_pass',
        propertyId: property.id,
        unitId: unit.id,
        title: `Gate Pass · PIN ${pass.code}`,
        body: `${pass.visitor_name} logged for ${unit.label}.`,
        severity: 'info',
        targetStaffViews: ['security', 'desk', 'admin'],
        notifyGuest: true,
      });
      res.status(201).json(pass);
    }
  );

  app.patch(
    '/api/passes/:id',
    requireAuth,
    requireRoles('super_admin', 'owner', 'reception', 'security'),
    (req: AuthedRequest, res) => {
      const tenantId = getEffectiveTenantId(req);
      const pass = store.visitor_passes.find((p) => p.id === req.params.id && p.property_id === tenantId);
      if (!pass) {
        res.status(404).json({ error: 'Pass not found.' });
        return;
      }
      const status = req.body?.status as VisitorPassStatus;
      if (!VALID_PASS_STATUSES.has(status)) {
        res.status(400).json({ error: 'Invalid status.' });
        return;
      }
      pass.status = status;
      if (status === 'inside') pass.checked_in_at = new Date().toISOString();
      if (status === 'exited') pass.checked_out_at = new Date().toISOString();
      commitAndBroadcast({
        type: 'visitor_pass',
        propertyId: pass.property_id,
        unitId: pass.unit_id,
        title: `Gate Update · ${pass.visitor_name}`,
        body: `${pass.unit_label} marked ${status}.`,
        severity: status === 'inside' ? 'success' : 'info',
        targetStaffViews: ['security', 'desk', 'admin'],
        notifyGuest: true,
      });
      res.json(pass);
    }
  );

  // =========================================================================
  // 7. OWNER ADMIN & TENANT WEBSITE CMS ROUTES
  // =========================================================================
  app.patch(
    '/api/admin/property',
    requireAuth,
    requireRoles('super_admin', 'owner'),
    (req: AuthedRequest, res) => {
      const tenantId = getEffectiveTenantId(req);
      const property = store.properties.find((p) => p.id === tenantId);
      if (!property) {
        res.status(404).json({ error: 'Property not found.' });
        return;
      }
      if (req.body?.wifi_ssid !== undefined) property.wifi_ssid = cleanText(req.body.wifi_ssid, 80);
      if (req.body?.wifi_password !== undefined) property.wifi_password = cleanText(req.body.wifi_password, 80);
      if (req.body?.checkout_default_time !== undefined)
        property.checkout_default_time = cleanText(req.body.checkout_default_time, 40);
      if (req.body?.whatsapp_fallback !== undefined)
        property.whatsapp_fallback = cleanText(req.body.whatsapp_fallback, 32);
      if (req.body?.google_review_url !== undefined) {
        const safe = sanitizeExternalUrl(String(req.body.google_review_url));
        if (!safe && String(req.body.google_review_url).trim()) {
          res.status(400).json({ error: 'Review URL must use https:// or http://.' });
          return;
        }
        property.google_review_url = safe;
      }

      commitAndBroadcast({
        type: 'snapshot',
        propertyId: property.id,
        title: 'Property Settings Updated',
        body: 'Global Wi-Fi and guest info updated live.',
        severity: 'success',
        targetStaffViews: ['admin', 'desk'],
        notifyGuest: true,
        notifySite: true,
        allUnits: true,
      });
      res.json(property);
    }
  );

  // Tenant Website CMS Editor (slug + content + publish toggle)
  app.patch(
    '/api/admin/cms',
    requireAuth,
    requireRoles('super_admin', 'owner'),
    (req: AuthedRequest, res) => {
      const property = ensureTenantModule(req, res, 'website');
      if (!property) return;

      if (typeof req.body?.slug === 'string') {
        const nextSlug = slugify(req.body.slug);
        if (!nextSlug || nextSlug.length < 3) {
          res.status(400).json({ error: 'Website slug must be at least 3 characters.' });
          return;
        }
        if (RESERVED_SLUGS.has(nextSlug)) {
          res.status(400).json({ error: `"/${nextSlug}" is reserved by the platform.` });
          return;
        }
        if (store.properties.some((p) => p.id !== property.id && p.slug === nextSlug)) {
          res.status(409).json({ error: `Slug "/${nextSlug}" is already taken by another property.` });
          return;
        }
        property.slug = nextSlug;
      }

      if (req.body?.is_website_published !== undefined) {
        property.is_website_published = Boolean(req.body.is_website_published);
      }

      const cmsIn = req.body?.website_cms;
      if (cmsIn && typeof cmsIn === 'object') {
        const safeCta = cmsIn.cta_url ? sanitizeExternalUrl(String(cmsIn.cta_url)) : '';
        const safeIg = cmsIn.instagram_url ? sanitizeExternalUrl(String(cmsIn.instagram_url)) : '';
        if (cmsIn.cta_url && String(cmsIn.cta_url).trim() && !safeCta) {
          res.status(400).json({ error: 'CTA URL must start with https:// or http://.' });
          return;
        }
        if (cmsIn.instagram_url && String(cmsIn.instagram_url).trim() && !safeIg) {
          res.status(400).json({ error: 'Instagram URL must start with https:// or http://.' });
          return;
        }

        const heroKey =
          cmsIn.hero_image_key === 'jollof' ||
          cmsIn.hero_image_key === 'cocktail' ||
          cmsIn.hero_image_key === 'bottle'
            ? cmsIn.hero_image_key
            : 'suite';

        const highlights: CmsHighlight[] = Array.isArray(cmsIn.highlights)
          ? cmsIn.highlights
              .slice(0, 6)
              .map((h: Partial<CmsHighlight>) => ({
                title: cleanText(h?.title, 60),
                description: cleanText(h?.description, 180),
              }))
              .filter((h: CmsHighlight) => Boolean(h.title))
          : property.website_cms.highlights;

        property.website_cms = {
          hero_eyebrow: cleanText(cmsIn.hero_eyebrow, 60) || property.website_cms.hero_eyebrow,
          hero_headline: cleanText(cmsIn.hero_headline, 120) || property.website_cms.hero_headline,
          hero_subheadline: cleanText(cmsIn.hero_subheadline, 260) || property.website_cms.hero_subheadline,
          hero_image_key: heroKey,
          cta_label: cleanText(cmsIn.cta_label, 40) || 'Book Direct',
          cta_url: safeCta,
          about_title: cleanText(cmsIn.about_title, 100) || property.website_cms.about_title,
          about_body: cleanText(cmsIn.about_body, 600) || property.website_cms.about_body,
          address: cleanText(cmsIn.address, 140) || property.website_cms.address,
          check_in_time: cleanText(cmsIn.check_in_time, 30) || property.website_cms.check_in_time,
          booking_email: cleanText(cmsIn.booking_email, 120),
          instagram_url: safeIg,
          highlights,
        };
      }

      commitAndBroadcast({
        type: 'site_updated',
        propertyId: property.id,
        title: `Website Updated · /${property.slug}`,
        body: 'Tenant public landing page synced live.',
        severity: 'success',
        targetStaffViews: ['admin', 'super-admin'],
        notifySite: true,
      });
      res.json(property);
    }
  );

  app.post(
    '/api/admin/units/bulk',
    requireAuth,
    requireRoles('super_admin', 'owner'),
    (req: AuthedRequest, res) => {
      const tenantId = getEffectiveTenantId(req);
      const property = store.properties.find((p) => p.id === tenantId);
      if (!property) {
        res.status(404).json({ error: 'Property not found.' });
        return;
      }
      const plan = store.plans.find((pl) => pl.id === property.plan_id);
      const currentCount = store.units.filter((u) => u.property_id === property.id).length;

      const prefix = cleanText(req.body?.prefix, 20) || 'Room';
      const startNum = Math.floor(Number(req.body?.start));
      const endNum = Math.floor(Number(req.body?.end));
      const category = cleanText(req.body?.category, 40) || 'Deluxe King';
      const floor = cleanText(req.body?.floor, 30) || 'Floor 3';

      if (!Number.isFinite(startNum) || !Number.isFinite(endNum) || endNum < startNum || endNum - startNum > 40) {
        res.status(400).json({ error: 'Provide a valid range (up to 40 rooms).' });
        return;
      }

      const created: Unit[] = [];
      for (let n = startNum; n <= endNum; n++) {
        if (plan && req.staffUser?.role !== 'super_admin' && currentCount + created.length >= plan.max_units) {
          break;
        }
        const label = `${prefix} ${n}`;
        const slug = slugify(label);
        if (store.units.some((u) => u.property_id === property.id && u.slug === slug)) continue;
        const hex = (Math.abs(n) % 250).toString(16).toUpperCase().padStart(2, '0');
        const unit: Unit = {
          id: `${property.slug.slice(0, 4)}-u-${slug}`,
          property_id: property.id,
          label,
          slug,
          category,
          floor,
          nightly_rate: 145000,
          status: 'available',
          is_dnd: false,
          nfc_card_uid: `04:E2:${hex}:7A:${hex}`,
          esp_device_id: `ESP32-${property.slug.slice(0, 4).toUpperCase()}-${n}`,
          esp_online: true,
          esp_last_seen: new Date().toISOString(),
          power_on: false,
        };
        store.units.push(unit);
        created.push(unit);
      }

      commitAndBroadcast({
        type: 'unit_updated',
        propertyId: property.id,
        title: `Added ${created.length} units`,
        body: 'Bulk units provisioned with QR & NFC routes.',
        severity: 'success',
        targetStaffViews: ['admin', 'desk', 'housekeeping', 'super-admin'],
        notifySite: true,
      });
      res.status(201).json({ created });
    }
  );

  app.post(
    '/api/admin/staff',
    requireAuth,
    requireRoles('super_admin', 'owner'),
    (req: AuthedRequest, res) => {
      const tenantId = getEffectiveTenantId(req);
      if (!tenantId) {
        res.status(404).json({ error: 'Property not found.' });
        return;
      }
      const fullName = cleanText(req.body?.full_name, 80);
      const email = cleanText(req.body?.email, 160).toLowerCase();
      const password = typeof req.body?.password === 'string' ? req.body.password : '';
      const role = req.body?.role as StaffRole;

      if (!fullName || !email.includes('@') || !VALID_ROLES.has(role)) {
        res.status(400).json({ error: 'Valid name, email, and role required.' });
        return;
      }
      if (password.length < 8) {
        res.status(400).json({ error: 'Password must be at least 8 characters.' });
        return;
      }
      if (store.staff_users.some((s) => s.email.toLowerCase() === email)) {
        res.status(409).json({ error: 'Email already in use.' });
        return;
      }

      const record: StaffUserRecord = {
        id: uid('staff'),
        property_id: tenantId,
        email,
        full_name: fullName,
        role,
        phone: cleanText(req.body?.phone, 32) || 'Not provided',
        rfid_card_uid: cleanText(req.body?.rfid_card_uid, 64),
        password_hash: hashPassword(password),
        is_active: true,
        created_at: new Date().toISOString(),
      };
      store.staff_users.push(record);
      commitAndBroadcast({
        type: 'snapshot',
        propertyId: tenantId,
        title: `Staff Added · ${record.full_name}`,
        body: `Role: ${record.role}`,
        severity: 'success',
        targetStaffViews: ['admin', 'super-admin'],
      });
      res.status(201).json(stripStaffSecrets(record));
    }
  );

  app.patch(
    '/api/admin/staff/:id',
    requireAuth,
    requireRoles('super_admin', 'owner'),
    (req: AuthedRequest, res) => {
      const tenantId = getEffectiveTenantId(req);
      const record = store.staff_users.find((s) => s.id === req.params.id && s.property_id === tenantId);
      if (!record) {
        res.status(404).json({ error: 'Staff member not found.' });
        return;
      }
      if (req.body?.is_active !== undefined) {
        const nextActive = Boolean(req.body.is_active);
        if (record.id === req.staffUser!.id && !nextActive) {
          res.status(400).json({ error: 'You cannot disable your own account.' });
          return;
        }
        record.is_active = nextActive;
        if (!nextActive) revokeUserSessions(record.id);
      }
      if (req.body?.rfid_card_uid !== undefined) {
        record.rfid_card_uid = cleanText(req.body.rfid_card_uid, 64);
      }
      commitAndBroadcast({
        type: 'snapshot',
        propertyId: tenantId || undefined,
        title: `Staff Updated · ${record.full_name}`,
        body: 'Permissions updated.',
        severity: 'info',
        targetStaffViews: ['admin', 'super-admin'],
      });
      res.json(stripStaffSecrets(record));
    }
  );

  app.post(
    '/api/admin/reset-demo',
    requireAuth,
    requireRoles('super_admin', 'owner'),
    (req: AuthedRequest, res) => {
      const currentHash = req.staffUser!.password_hash;
      const currentEmail = req.staffUser!.email;
      const currentId = req.staffUser!.id;
      store = repository.reset();
      const restored = store.staff_users.find((s) => s.id === currentId);
      if (restored) {
        restored.email = currentEmail;
        restored.password_hash = currentHash;
      }
      commitAndBroadcast({
        type: 'platform_updated',
        propertyId: getEffectiveTenantId(req) || undefined,
        title: 'Sample Data Restored',
        body: 'Seed data refreshed while keeping your login active.',
        severity: 'info',
        targetStaffViews: ['super-admin', 'admin', 'desk', 'kitchen', 'bar', 'housekeeping', 'security', 'maintenance'],
        notifyGuest: true,
        notifySite: true,
        allUnits: true,
      });
      res.json({ ok: true });
    }
  );

  function processHardwareEvent(
    propertyId: string,
    unit: Unit,
    cardUid: string,
    eventType: HardwareEvent['event_type'],
    noteOverride?: string
  ) {
    const matchedStaff = store.staff_users.find(
      (s) => s.property_id === propertyId && s.rfid_card_uid && s.rfid_card_uid.toLowerCase() === cardUid.toLowerCase()
    );
    const matchedStay = store.guests_stays.find(
      (s) => s.property_id === propertyId && s.unit_id === unit.id && s.is_active && s.rfid_card_uid.toLowerCase() === cardUid.toLowerCase()
    );
    const actorName = matchedStaff
      ? `${matchedStaff.full_name} (${matchedStaff.role})`
      : matchedStay
      ? `${matchedStay.guest_name} (Guest)`
      : eventType === 'denied'
      ? 'Unregistered Card'
      : 'RFID Cardholder';

    unit.esp_online = true;
    unit.esp_last_seen = new Date().toISOString();
    if (eventType === 'card_insert') unit.power_on = true;
    if (eventType === 'card_remove') unit.power_on = false;

    const hwEvent: HardwareEvent = {
      id: uid('hw'),
      property_id: propertyId,
      unit_id: unit.id,
      unit_label: unit.label,
      device_id: unit.esp_device_id,
      card_uid: cardUid,
      actor_name: actorName,
      event_type: eventType,
      note:
        noteOverride ||
        (eventType === 'staff_checkin'
          ? 'Cleaner entry logged via door reader.'
          : eventType === 'card_insert'
          ? 'Power relay switched ON.'
          : eventType === 'card_remove'
          ? 'Power relay switched OFF.'
          : eventType === 'denied'
          ? 'Unauthorized RFID card rejected.'
          : 'Valid keycard door unlock logged.'),
      created_at: new Date().toISOString(),
    };
    store.hardware_events.unshift(hwEvent);
    if (store.hardware_events.length > 80) store.hardware_events = store.hardware_events.slice(0, 80);

    commitAndBroadcast({
      type: 'hardware_event',
      propertyId,
      unitId: unit.id,
      title: eventType === 'denied' ? `Access Denied · ${unit.label}` : `${unit.label} · ${eventType.replace('_', ' ')}`,
      body: `${actorName} (${unit.esp_device_id})`,
      severity: eventType === 'denied' ? 'critical' : 'info',
      targetStaffViews:
        eventType === 'denied' ? ['security', 'desk', 'admin'] : ['security', 'admin', 'housekeeping'],
    });
    return hwEvent;
  }

  app.post(
    '/api/admin/hardware/simulate',
    requireAuth,
    requireRoles('super_admin', 'owner'),
    (req: AuthedRequest, res) => {
      const property = ensureTenantModule(req, res, 'hardware');
      if (!property) return;
      const unitId = cleanText(req.body?.unit_id, 64);
      const eventType = req.body?.event_type as HardwareEvent['event_type'];
      const cardUid = cleanText(req.body?.card_uid, 64) || '04:00:TEST:01';
      if (!VALID_HARDWARE_EVENTS.has(eventType)) {
        res.status(400).json({ error: 'Invalid hardware event type.' });
        return;
      }
      const unit = store.units.find((u) => u.id === unitId && u.property_id === property.id);
      if (!unit) {
        res.status(404).json({ error: 'Unit not found.' });
        return;
      }
      res.status(201).json(processHardwareEvent(property.id, unit, cardUid, eventType));
    }
  );

  app.post('/api/hardware/event', (req, res) => {
    const expectedSecret = process.env.ESP32_WEBHOOK_SECRET?.trim();
    if (!expectedSecret) {
      res.status(503).json({ error: 'Hardware webhook secret not configured.' });
      return;
    }
    const provided = typeof req.headers['x-device-secret'] === 'string' ? req.headers['x-device-secret'].trim() : '';
    if (!timingSafeStringMatch(provided, expectedSecret)) {
      res.status(401).json({ error: 'Unauthorized device signature.' });
      return;
    }
    const deviceId = cleanText(req.body?.device_id, 64);
    const cardUid = cleanText(req.body?.card_uid, 64);
    const eventType = req.body?.event_type as HardwareEvent['event_type'];
    if (!deviceId || !cardUid || !VALID_HARDWARE_EVENTS.has(eventType)) {
      res.status(400).json({ error: 'device_id, card_uid, and valid event_type required.' });
      return;
    }
    const unit = store.units.find((u) => u.esp_device_id === deviceId);
    if (!unit) {
      res.status(404).json({ error: 'Registered ESP32 device not found.' });
      return;
    }
    const prop = store.properties.find((p) => p.id === unit.property_id);
    if (!prop || !isModuleEnabled(prop, 'hardware')) {
      res.status(403).json({ error: 'Hardware module is disabled for this property.' });
      return;
    }
    res.status(201).json(
      processHardwareEvent(unit.property_id, unit, cardUid, eventType, cleanText(req.body?.note, 160) || undefined)
    );
  });

  app.all('/api/*', (_req, res) => {
    res.status(404).json({ error: 'API route not found.' });
  });

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.join(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const PORT = Number(process.env.PORT) || 3000;
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`KoraStay OS server running at http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
