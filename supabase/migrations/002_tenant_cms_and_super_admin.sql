-- KoraStay Hospitality OS — Migration 002
-- Adds Tenant Website CMS, SaaS Plans, Module Entitlements, and Platform Super Admin role.

-- 1. Extend staff_role enum with super_admin
alter type staff_role add value if not exists 'super_admin';

-- 2. Allow platform super_admin users to have null property_id
alter table public.staff_users alter column property_id drop not null;

-- 3. SaaS Plans table
create table if not exists public.plans (
  id text primary key,
  name text not null,
  slug text not null unique,
  monthly_price numeric(12, 2) not null check (monthly_price >= 0),
  max_units integer not null default 20 check (max_units > 0),
  description text not null default '',
  enabled_modules text[] not null default array[
    'guest', 'desk', 'housekeeping', 'website'
  ]::text[],
  created_at timestamptz not null default now()
);

-- 4. Extend properties with plan, subscription status, module flags, and Website CMS JSON
alter table public.properties
  add column if not exists plan_id text references public.plans(id),
  add column if not exists subscription_status text not null default 'active'
    check (subscription_status in ('active', 'trial', 'suspended')),
  add column if not exists enabled_modules text[] not null default array[
    'guest', 'desk', 'housekeeping', 'website'
  ]::text[],
  add column if not exists is_website_published boolean not null default true,
  add column if not exists website_cms_json jsonb not null default '{}'::jsonb;

create index if not exists idx_properties_plan on public.properties(plan_id);
create index if not exists idx_properties_slug_published on public.properties(slug) where is_website_published = true and is_active = true;

-- 5. Enable RLS on plans (read-only for authenticated, managed by super_admin)
alter table public.plans enable row level security;

create or replace function public.is_super_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.staff_users
    where id = auth.uid()
      and role = 'super_admin'
      and is_active = true
  );
$$;

create policy "super admin manages plans" on public.plans
  for all to authenticated
  using (public.is_super_admin())
  with check (public.is_super_admin());

create policy "authenticated read plans" on public.plans
  for select to authenticated
  using (true);

create policy "super admin manages all properties" on public.properties
  for all to authenticated
  using (public.is_super_admin())
  with check (public.is_super_admin());

create policy "super admin manages all staff" on public.staff_users
  for all to authenticated
  using (public.is_super_admin())
  with check (public.is_super_admin());

-- Public landing pages should be served via a backend route / Edge Function
-- returning strictly public CMS fields, room categories, and available menu items
-- (never exposing Wi-Fi passwords, guest stays, or RFID identifiers).

alter publication supabase_realtime add table public.plans, public.properties;
