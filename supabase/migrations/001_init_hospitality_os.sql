-- KoraStay Hospitality OS — Supabase (PostgreSQL) Migration
-- Enforces strict multi-tenant isolation (property_id), role-based RLS,
-- server-derived order integrity, and Supabase Realtime publications (zero polling).

create extension if not exists "pgcrypto";

-- =========================================================================
-- 1. ENUMS
-- =========================================================================
create type property_type as enum ('hotel', 'shortlet');
create type staff_role as enum (
  'owner',
  'reception',
  'kitchen',
  'bar',
  'housekeeping',
  'security',
  'maintenance'
);
create type unit_status as enum ('available', 'occupied', 'dirty', 'maintenance');
create type menu_station as enum ('kitchen', 'bar', 'extras');
create type station_ticket_status as enum ('new', 'preparing', 'ready', 'delivered');
create type request_target_role as enum ('housekeeping', 'maintenance', 'reception', 'security');
create type request_status as enum ('pending', 'in_progress', 'done');
create type request_priority as enum ('normal', 'high', 'urgent');
create type visitor_pass_status as enum ('expected', 'inside', 'exited');
create type visitor_type as enum ('guest', 'delivery', 'contractor');
create type hardware_event_type as enum (
  'card_insert',
  'card_remove',
  'door_unlock',
  'staff_checkin',
  'denied'
);

-- =========================================================================
-- 2. CORE MULTI-TENANT TABLES
-- =========================================================================
create table if not exists public.properties (
  id text primary key default gen_random_uuid()::text,
  name text not null,
  slug text not null unique,
  location text not null default '',
  type property_type not null default 'hotel',
  wifi_ssid text not null default '',
  wifi_password text not null default '',
  checkout_default_time text not null default '12:00 PM',
  accent_color text not null default '#0F5C52',
  tagline text not null default '',
  whatsapp_fallback text not null default '',
  phone_number text not null default '',
  google_review_url text not null default '',
  plan_tier text not null default 'Launch',
  guide_blocks jsonb not null default '[]'::jsonb,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.staff_users (
  id uuid primary key references auth.users(id) on delete cascade,
  property_id text not null references public.properties(id) on delete cascade,
  email text not null unique,
  full_name text not null,
  role staff_role not null,
  phone text not null default '',
  rfid_card_uid text not null default '',
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create index if not exists idx_staff_property_role on public.staff_users(property_id, role);

create table if not exists public.units (
  id text primary key default gen_random_uuid()::text,
  property_id text not null references public.properties(id) on delete cascade,
  label text not null,
  slug text not null,
  category text not null default 'Standard Room',
  floor text not null default 'Floor 1',
  status unit_status not null default 'available',
  is_dnd boolean not null default false,
  wifi_override_ssid text,
  wifi_override_password text,
  nfc_card_uid text not null default '',
  esp_device_id text not null default '',
  esp_online boolean not null default false,
  esp_last_seen timestamptz,
  power_on boolean not null default false,
  unique (property_id, slug)
);

create index if not exists idx_units_property on public.units(property_id);

create table if not exists public.guests_stays (
  id text primary key default gen_random_uuid()::text,
  property_id text not null references public.properties(id) on delete cascade,
  unit_id text not null references public.units(id) on delete cascade,
  guest_name text not null,
  phone text not null default '',
  rfid_card_uid text not null default '',
  check_in_at timestamptz not null default now(),
  check_out_at timestamptz not null,
  nightly_rate numeric(12, 2) not null default 0,
  is_active boolean not null default true
);

create index if not exists idx_stays_active_unit on public.guests_stays(property_id, unit_id) where is_active = true;

create table if not exists public.menu_items (
  id text primary key default gen_random_uuid()::text,
  property_id text not null references public.properties(id) on delete cascade,
  station menu_station not null,
  name text not null,
  category text not null default 'Mains',
  description text not null default '',
  price numeric(12, 2) not null check (price >= 0),
  prep_minutes integer not null default 15 check (prep_minutes > 0),
  image_key text,
  is_available boolean not null default true
);

create index if not exists idx_menu_property_station on public.menu_items(property_id, station);

create table if not exists public.orders (
  id text primary key default gen_random_uuid()::text,
  order_number text not null,
  property_id text not null references public.properties(id) on delete cascade,
  unit_id text not null references public.units(id) on delete cascade,
  unit_label text not null,
  guest_name text not null default 'In-Room Guest',
  guest_note text not null default '',
  station_status jsonb not null default '{}'::jsonb,
  total_amount numeric(12, 2) not null check (total_amount >= 0),
  is_paid boolean not null default false,
  payment_method text not null default 'room_folio',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_orders_property_created on public.orders(property_id, created_at desc);

create table if not exists public.order_items (
  id text primary key default gen_random_uuid()::text,
  order_id text not null references public.orders(id) on delete cascade,
  property_id text not null references public.properties(id) on delete cascade,
  menu_item_id text not null references public.menu_items(id),
  station menu_station not null,
  name text not null,
  unit_price numeric(12, 2) not null check (unit_price >= 0),
  quantity integer not null check (quantity > 0 and quantity <= 20),
  note text
);

create index if not exists idx_order_items_station on public.order_items(property_id, station, order_id);

create table if not exists public.service_requests (
  id text primary key default gen_random_uuid()::text,
  property_id text not null references public.properties(id) on delete cascade,
  unit_id text not null references public.units(id) on delete cascade,
  unit_label text not null,
  target_role request_target_role not null,
  category text not null,
  note text not null default '',
  priority request_priority not null default 'normal',
  status request_status not null default 'pending',
  is_emergency boolean not null default false,
  assigned_to text,
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);

create index if not exists idx_requests_property_role on public.service_requests(property_id, target_role, status);

create table if not exists public.visitor_passes (
  id text primary key default gen_random_uuid()::text,
  property_id text not null references public.properties(id) on delete cascade,
  unit_id text not null references public.units(id) on delete cascade,
  unit_label text not null,
  visitor_name text not null,
  visitor_type visitor_type not null default 'guest',
  phone text not null default '',
  code text not null check (code ~ '^[0-9]{4}$'),
  status visitor_pass_status not null default 'expected',
  created_by text not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  checked_in_at timestamptz,
  checked_out_at timestamptz
);

create index if not exists idx_passes_property_code on public.visitor_passes(property_id, code);

create table if not exists public.hardware_events (
  id text primary key default gen_random_uuid()::text,
  property_id text not null references public.properties(id) on delete cascade,
  unit_id text not null references public.units(id) on delete cascade,
  unit_label text not null,
  device_id text not null,
  card_uid text not null,
  actor_name text not null default 'Unknown',
  event_type hardware_event_type not null,
  note text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists idx_hw_property_created on public.hardware_events(property_id, created_at desc);

-- =========================================================================
-- 3. TRUSTED AUTH HELPER FUNCTIONS (SECURITY DEFINER)
-- =========================================================================
create or replace function public.current_staff_property_id()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select property_id
  from public.staff_users
  where id = auth.uid() and is_active = true
  limit 1;
$$;

create or replace function public.current_staff_role()
returns staff_role
language sql
stable
security definer
set search_path = public
as $$
  select role
  from public.staff_users
  where id = auth.uid() and is_active = true
  limit 1;
$$;

-- =========================================================================
-- 4. ROW LEVEL SECURITY (DENY-BY-DEFAULT)
-- =========================================================================
alter table public.properties enable row level security;
alter table public.staff_users enable row level security;
alter table public.units enable row level security;
alter table public.guests_stays enable row level security;
alter table public.menu_items enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;
alter table public.service_requests enable row level security;
alter table public.visitor_passes enable row level security;
alter table public.hardware_events enable row level security;

-- Properties: staff read own tenant; only owner updates
create policy "staff read own property" on public.properties
  for select to authenticated
  using (id = public.current_staff_property_id());

create policy "owner updates own property" on public.properties
  for update to authenticated
  using (id = public.current_staff_property_id() and public.current_staff_role() = 'owner')
  with check (id = public.current_staff_property_id() and public.current_staff_role() = 'owner');

-- Staff users: staff read own profile; owner manages own property staff
create policy "staff read self or owner reads tenant" on public.staff_users
  for select to authenticated
  using (
    id = auth.uid()
    or (property_id = public.current_staff_property_id() and public.current_staff_role() = 'owner')
  );

create policy "owner manages tenant staff" on public.staff_users
  for all to authenticated
  using (property_id = public.current_staff_property_id() and public.current_staff_role() = 'owner')
  with check (property_id = public.current_staff_property_id() and public.current_staff_role() = 'owner');

-- Units: staff read own tenant; owner/reception/housekeeping/maintenance update scoped fields
create policy "staff read tenant units" on public.units
  for select to authenticated
  using (property_id = public.current_staff_property_id());

create policy "ops update tenant units" on public.units
  for update to authenticated
  using (
    property_id = public.current_staff_property_id()
    and public.current_staff_role() in ('owner', 'reception', 'housekeeping', 'maintenance')
  )
  with check (property_id = public.current_staff_property_id());

create policy "owner inserts tenant units" on public.units
  for insert to authenticated
  with check (
    property_id = public.current_staff_property_id()
    and public.current_staff_role() = 'owner'
  );

-- Guest stays: strictly owner & reception (PII protection)
create policy "desk and owner manage stays" on public.guests_stays
  for all to authenticated
  using (
    property_id = public.current_staff_property_id()
    and public.current_staff_role() in ('owner', 'reception')
  )
  with check (
    property_id = public.current_staff_property_id()
    and public.current_staff_role() in ('owner', 'reception')
  );

-- Menu items: tenant staff read; owner/kitchen/bar toggle their own station
create policy "staff read tenant menu" on public.menu_items
  for select to authenticated
  using (property_id = public.current_staff_property_id());

create policy "station toggles menu availability" on public.menu_items
  for update to authenticated
  using (
    property_id = public.current_staff_property_id()
    and (
      public.current_staff_role() = 'owner'
      or public.current_staff_role()::text = station::text
    )
  )
  with check (property_id = public.current_staff_property_id());

-- Orders: owner/reception see all; kitchen/bar only see orders containing their station items
create policy "role scoped orders read" on public.orders
  for select to authenticated
  using (
    property_id = public.current_staff_property_id()
    and (
      public.current_staff_role() in ('owner', 'reception')
      or (public.current_staff_role() = 'kitchen' and station_status ? 'kitchen')
      or (public.current_staff_role() = 'bar' and station_status ? 'bar')
    )
  );

create policy "role scoped orders update" on public.orders
  for update to authenticated
  using (
    property_id = public.current_staff_property_id()
    and public.current_staff_role() in ('owner', 'reception', 'kitchen', 'bar')
  )
  with check (property_id = public.current_staff_property_id());

-- Order items: strictly station-isolated for kitchen and bar
create policy "role scoped order items read" on public.order_items
  for select to authenticated
  using (
    property_id = public.current_staff_property_id()
    and (
      public.current_staff_role() in ('owner', 'reception')
      or public.current_staff_role()::text = station::text
    )
  );

-- Service requests: owner & reception see all; other roles only see their own queue (+ emergency for security)
create policy "role scoped requests read" on public.service_requests
  for select to authenticated
  using (
    property_id = public.current_staff_property_id()
    and (
      public.current_staff_role() in ('owner', 'reception')
      or public.current_staff_role()::text = target_role::text
      or (is_emergency = true and public.current_staff_role() = 'security')
    )
  );

create policy "role scoped requests update" on public.service_requests
  for update to authenticated
  using (
    property_id = public.current_staff_property_id()
    and (
      public.current_staff_role() in ('owner', 'reception')
      or public.current_staff_role()::text = target_role::text
      or (is_emergency = true and public.current_staff_role() = 'security')
    )
  )
  with check (property_id = public.current_staff_property_id());

-- Visitor passes: strictly owner, reception, security
create policy "gate roles manage visitor passes" on public.visitor_passes
  for all to authenticated
  using (
    property_id = public.current_staff_property_id()
    and public.current_staff_role() in ('owner', 'reception', 'security')
  )
  with check (
    property_id = public.current_staff_property_id()
    and public.current_staff_role() in ('owner', 'reception', 'security')
  );

-- Hardware events: strictly owner & security (inserted by ESP32 Edge Function via service_role)
create policy "owner and security read hardware events" on public.hardware_events
  for select to authenticated
  using (
    property_id = public.current_staff_property_id()
    and public.current_staff_role() in ('owner', 'security')
  );

-- Note: Public guest NFC actions (no login) MUST go through your server/Edge Function
-- using the service_role key so guests never receive direct table access, and order totals
-- are always calculated server-side from public.menu_items.

-- =========================================================================
-- 5. SUPABASE REALTIME PUBLICATION (NO POLLING)
-- =========================================================================
alter publication supabase_realtime add table
  public.units,
  public.menu_items,
  public.orders,
  public.order_items,
  public.service_requests,
  public.visitor_passes,
  public.hardware_events;
