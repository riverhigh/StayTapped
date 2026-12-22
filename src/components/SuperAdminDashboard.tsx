import React, { useState } from 'react';
import {
  Building2,
  Check,
  ExternalLink,
  Layers,
  Plus,
  Save,
  ShieldCheck,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import type {
  Plan,
  SubscriptionStatus,
  SuperAdminSnapshotPayload,
  SuperAdminTenantSummary,
  TenantModuleKey,
} from '../shared/types.ts';
import { api } from '../lib/api.ts';
import { formatNaira } from '../lib/format.ts';

interface SuperAdminDashboardProps {
  snapshot: SuperAdminSnapshotPayload;
  onInspectTenant: (tenantId: string, view: 'admin' | 'desk') => void;
  onOpenSite: (slug: string) => void;
  onToast: (title: string, body: string, severity?: 'info' | 'success' | 'warning' | 'critical') => void;
}

const ALL_MODULES: Array<{ key: TenantModuleKey; label: string }> = [
  { key: 'guest', label: 'Guest NFC' },
  { key: 'desk', label: 'Desk' },
  { key: 'kitchen', label: 'Kitchen' },
  { key: 'bar', label: 'Bar' },
  { key: 'housekeeping', label: 'Housekeeping' },
  { key: 'security', label: 'Security' },
  { key: 'maintenance', label: 'Maintenance' },
  { key: 'website', label: 'Website CMS' },
  { key: 'hardware', label: 'ESP32 RFID' },
];

type SuperTab = 'tenants' | 'plans';

export function SuperAdminDashboard({
  snapshot,
  onInspectTenant,
  onOpenSite,
  onToast,
}: SuperAdminDashboardProps) {
  const [tab, setTab] = useState<SuperTab>('tenants');
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [busy, setBusy] = useState(false);

  // Create Tenant form
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [location, setLocation] = useState('Victoria Island, Lagos');
  const [propType, setPropType] = useState<'hotel' | 'shortlet'>('hotel');
  const [planId, setPlanId] = useState(snapshot.plans[1]?.id ?? snapshot.plans[0]?.id ?? '');
  const [ownerName, setOwnerName] = useState('');
  const [ownerEmail, setOwnerEmail] = useState('');
  const [ownerPassword, setOwnerPassword] = useState('');

  const { platform_summary: kpis, tenants, plans } = snapshot;

  async function handleCreateTenant(e: React.FormEvent) {
    e.preventDefault();
    if (ownerPassword.length < 8) {
      onToast('Password too short', 'Owner password must be at least 8 characters.', 'warning');
      return;
    }
    setBusy(true);
    try {
      const created = await api.createTenant({
        name: name.trim(),
        slug: slug.trim() || name.trim(),
        location: location.trim(),
        type: propType,
        plan_id: planId || plans[0]?.id || '',
        owner_name: ownerName.trim(),
        owner_email: ownerEmail.trim(),
        owner_password: ownerPassword,
      });
      setName('');
      setSlug('');
      setOwnerName('');
      setOwnerEmail('');
      setOwnerPassword('');
      setShowCreateForm(false);
      onToast('Tenant Provisioned', `${created.name} is live at /${created.slug}.`, 'success');
    } catch (err) {
      onToast('Could not create tenant', err instanceof Error ? err.message : 'Error', 'critical');
    } finally {
      setBusy(false);
    }
  }

  async function handleChangePlan(summary: SuperAdminTenantSummary, nextPlanId: string) {
    setBusy(true);
    try {
      await api.updateTenant(summary.property.id, {
        plan_id: nextPlanId,
        apply_plan_modules: true,
      });
      onToast('Plan Switched', `${summary.property.name} modules synced to new plan.`, 'success');
    } catch (err) {
      onToast('Update failed', err instanceof Error ? err.message : 'Error', 'critical');
    } finally {
      setBusy(false);
    }
  }

  async function handleStatusChange(summary: SuperAdminTenantSummary, status: SubscriptionStatus) {
    setBusy(true);
    try {
      await api.updateTenant(summary.property.id, { subscription_status: status });
      onToast(
        status === 'suspended' ? 'Tenant Suspended' : 'Subscription Updated',
        `${summary.property.name} is now ${status}.`,
        status === 'suspended' ? 'warning' : 'success'
      );
    } catch (err) {
      onToast('Update failed', err instanceof Error ? err.message : 'Error', 'critical');
    } finally {
      setBusy(false);
    }
  }

  async function handleToggleModule(summary: SuperAdminTenantSummary, mod: TenantModuleKey) {
    const current = summary.property.enabled_modules;
    const next = current.includes(mod)
      ? current.filter((m) => m !== mod)
      : [...current, mod];
    setBusy(true);
    try {
      await api.updateTenant(summary.property.id, { enabled_modules: next });
    } catch (err) {
      onToast('Module update failed', err instanceof Error ? err.message : 'Error', 'critical');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-7xl px-4 pb-16 pt-6 sm:px-6 lg:px-8">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#E5E7EB] pb-5">
        <div>
          <p className="flex items-center gap-1.5 text-xs font-medium text-[#0F5C52]">
            <ShieldCheck className="h-3.5 w-3.5" />
            Platform Super Admin
          </p>
          <h1 className="mt-1 font-display text-2xl font-semibold tracking-tight text-[#111827]">
            Tenants, Dashboards & SaaS Plans
          </h1>
          <p className="mt-1 text-sm text-[#64748B]">
            Provision properties, toggle per-tenant dashboard modules, and manage subscription tiers live.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowCreateForm((v) => !v)}
          className="flex min-h-[42px] items-center gap-2 rounded-xl bg-[#0F5C52] px-5 text-sm font-semibold text-white hover:bg-[#0B473F] whitespace-nowrap"
        >
          {showCreateForm ? <X className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
          {showCreateForm ? 'Close Form' : 'New Tenant Property'}
        </button>
      </div>

      {/* Platform KPIs */}
      <div className="mt-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-xl border border-[#E5E7EB] bg-white p-4">
          <p className="text-xs text-[#64748B]">Active Tenants</p>
          <p className="mt-1 font-mono text-2xl font-semibold text-[#111827] tabular-nums">
            {kpis.active_tenants}/{kpis.total_tenants}
          </p>
          <p className="mt-0.5 text-xs text-[#64748B]">Hotels & shortlet agencies</p>
        </div>
        <div className="rounded-xl border border-[#E5E7EB] bg-white p-4">
          <p className="text-xs text-[#64748B]">Monthly Recurring Revenue</p>
          <p className="mt-1 font-mono text-2xl font-semibold text-[#0F5C52] tabular-nums">
            {formatNaira(kpis.monthly_recurring_revenue)}
          </p>
          <p className="mt-0.5 text-xs text-[#64748B]">Active subscriptions</p>
        </div>
        <div className="rounded-xl border border-[#E5E7EB] bg-white p-4">
          <p className="text-xs text-[#64748B]">Total Managed Units</p>
          <p className="mt-1 font-mono text-2xl font-semibold text-[#111827] tabular-nums">
            {kpis.total_units}
          </p>
          <p className="mt-0.5 text-xs text-[#64748B]">{kpis.total_staff} active staff logins</p>
        </div>
        <div className="rounded-xl border border-[#E5E7EB] bg-white p-4">
          <p className="text-xs text-[#64748B]">Room-Service Volume</p>
          <p className="mt-1 font-mono text-2xl font-semibold text-[#111827] tabular-nums">
            {formatNaira(kpis.total_room_service_revenue)}
          </p>
          <p className="mt-0.5 text-xs text-[#64748B]">Across all tenants</p>
        </div>
      </div>

      {/* Create Tenant Form */}
      {showCreateForm && (
        <form
          onSubmit={handleCreateTenant}
          className="mt-6 rounded-2xl border border-[#0F5C52]/30 bg-white p-6"
        >
          <h2 className="font-display text-lg font-semibold text-[#111827]">
            Provision New Tenant Property
          </h2>
          <p className="mt-1 text-xs text-[#64748B]">
            Creates the tenant, public website slug, 2 starter units with NFC/QR routes, and Owner account.
          </p>

          <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <label className="text-xs font-medium text-[#475569]">
              Property Name
              <input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Lekki Pearl Suites"
                className="mt-1 h-10 w-full rounded-lg border border-[#D1D5DB] px-3 text-sm text-[#111827]"
              />
            </label>
            <label className="text-xs font-medium text-[#475569]">
              Website Slug
              <input
                value={slug}
                onChange={(e) => setSlug(e.target.value)}
                placeholder="lekki-pearl"
                className="mt-1 h-10 w-full rounded-lg border border-[#D1D5DB] px-3 font-mono text-xs text-[#111827]"
              />
            </label>
            <label className="text-xs font-medium text-[#475569]">
              Location
              <input
                required
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                className="mt-1 h-10 w-full rounded-lg border border-[#D1D5DB] px-3 text-sm text-[#111827]"
              />
            </label>
            <label className="text-xs font-medium text-[#475569]">
              Property Type
              <select
                value={propType}
                onChange={(e) => setPropType(e.target.value as 'hotel' | 'shortlet')}
                className="mt-1 h-10 w-full rounded-lg border border-[#D1D5DB] bg-white px-3 text-sm"
              >
                <option value="hotel">Boutique Hotel</option>
                <option value="shortlet">Shortlet Agency</option>
              </select>
            </label>
            <label className="text-xs font-medium text-[#475569]">
              Subscription Plan
              <select
                value={planId}
                onChange={(e) => setPlanId(e.target.value)}
                className="mt-1 h-10 w-full rounded-lg border border-[#D1D5DB] bg-white px-3 text-sm"
              >
                {plans.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({formatNaira(p.monthly_price)}/mo)
                  </option>
                ))}
              </select>
            </label>
            <label className="text-xs font-medium text-[#475569]">
              Owner Full Name
              <input
                required
                value={ownerName}
                onChange={(e) => setOwnerName(e.target.value)}
                placeholder="Adaeze Okafor"
                className="mt-1 h-10 w-full rounded-lg border border-[#D1D5DB] px-3 text-sm text-[#111827]"
              />
            </label>
            <label className="text-xs font-medium text-[#475569]">
              Owner Email
              <input
                required
                type="email"
                value={ownerEmail}
                onChange={(e) => setOwnerEmail(e.target.value)}
                placeholder="owner@lekkipearl.ng"
                className="mt-1 h-10 w-full rounded-lg border border-[#D1D5DB] px-3 text-sm text-[#111827]"
              />
            </label>
            <label className="text-xs font-medium text-[#475569]">
              Owner Password (min 8 chars)
              <input
                required
                type="password"
                minLength={8}
                value={ownerPassword}
                onChange={(e) => setOwnerPassword(e.target.value)}
                placeholder="••••••••"
                className="mt-1 h-10 w-full rounded-lg border border-[#D1D5DB] px-3 text-sm text-[#111827]"
              />
            </label>
          </div>

          <div className="mt-5 flex justify-end gap-2.5">
            <button
              type="button"
              onClick={() => setShowCreateForm(false)}
              className="min-h-[40px] rounded-lg border border-[#D1D5DB] px-4 text-xs font-medium text-[#334155] hover:bg-[#F8FAFC]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[#0F5C52] px-5 text-xs font-semibold text-white hover:bg-[#0B473F] disabled:opacity-50"
            >
              <Plus className="h-3.5 w-3.5" />
              Create Tenant
            </button>
          </div>
        </form>
      )}

      {/* Sub Tabs */}
      <div className="mt-6 flex flex-wrap gap-1 rounded-xl border border-[#E5E7EB] bg-white p-1.5 max-w-md">
        <button
          type="button"
          onClick={() => setTab('tenants')}
          className={`flex min-h-[40px] flex-1 items-center justify-center gap-2 rounded-lg px-4 text-sm font-medium transition-colors whitespace-nowrap ${
            tab === 'tenants' ? 'bg-[#0F5C52] text-white' : 'text-[#475569] hover:bg-[#F3F4F6]'
          }`}
        >
          <Building2 className="h-4 w-4" />
          Tenants & Modules
        </button>
        <button
          type="button"
          onClick={() => setTab('plans')}
          className={`flex min-h-[40px] flex-1 items-center justify-center gap-2 rounded-lg px-4 text-sm font-medium transition-colors whitespace-nowrap ${
            tab === 'plans' ? 'bg-[#0F5C52] text-white' : 'text-[#475569] hover:bg-[#F3F4F6]'
          }`}
        >
          <Layers className="h-4 w-4" />
          Plans & Pricing
        </button>
      </div>

      {/* TAB 1: TENANTS & PER-TENANT DASHBOARD ENTITLEMENTS */}
      {tab === 'tenants' && (
        <div className="mt-6 space-y-5">
          {tenants.map((summary) => {
            const p = summary.property;
            return (
              <div
                key={p.id}
                className="rounded-2xl border border-[#E5E7EB] bg-white p-6"
              >
                <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#F1F5F9] pb-4">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <h2 className="font-display text-lg font-semibold text-[#111827]">
                        {p.name}
                      </h2>
                      <span
                        className={`text-xs font-semibold capitalize ${
                          p.subscription_status === 'active'
                            ? 'text-[#15803D]'
                            : p.subscription_status === 'trial'
                            ? 'text-[#1D4ED8]'
                            : 'text-[#B91C1C]'
                        }`}
                      >
                        {p.subscription_status}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-[#64748B]">
                      {p.type === 'shortlet' ? 'Shortlet Agency' : 'Boutique Hotel'} · {p.location} ·{' '}
                      <span className="font-mono">/{p.slug}</span> · Owner: {summary.owner_email}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {p.is_website_published && p.enabled_modules.includes('website') && (
                      <button
                        type="button"
                        onClick={() => onOpenSite(p.slug)}
                        className="flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[#E5E7EB] px-3 text-xs font-medium text-[#334155] hover:bg-[#F8FAFC] whitespace-nowrap"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                        Open Site
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onInspectTenant(p.id, 'desk')}
                      className="min-h-[36px] rounded-lg border border-[#E5E7EB] px-3 text-xs font-medium text-[#334155] hover:bg-[#F8FAFC] whitespace-nowrap"
                    >
                      Open Desk
                    </button>
                    <button
                      type="button"
                      onClick={() => onInspectTenant(p.id, 'admin')}
                      className="min-h-[36px] rounded-lg bg-[#0F5C52] px-3.5 text-xs font-semibold text-white hover:bg-[#0B473F] whitespace-nowrap"
                    >
                      Manage Admin & CMS
                    </button>
                  </div>
                </div>

                {/* Metrics & Controls */}
                <div className="mt-4 grid grid-cols-2 gap-4 md:grid-cols-6">
                  <div>
                    <p className="text-[11px] text-[#64748B]">Units</p>
                    <p className="mt-0.5 font-mono text-sm font-semibold text-[#111827] tabular-nums">
                      {summary.occupied_count}/{summary.unit_count} occupied
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-[#64748B]">Staff & Open Tasks</p>
                    <p className="mt-0.5 font-mono text-sm font-semibold text-[#111827] tabular-nums">
                      {summary.staff_count} staff · {summary.open_requests} open
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-[#64748B]">Order Revenue</p>
                    <p className="mt-0.5 font-mono text-sm font-semibold text-[#111827] tabular-nums">
                      {formatNaira(summary.order_revenue)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-[#64748B]">ESP32 Online</p>
                    <p className="mt-0.5 font-mono text-sm font-semibold text-[#111827] tabular-nums">
                      {summary.esp_online_count}/{summary.unit_count}
                    </p>
                  </div>

                  <label className="text-[11px] font-medium text-[#64748B]">
                    SaaS Plan
                    <select
                      disabled={busy}
                      value={p.plan_id}
                      onChange={(e) => handleChangePlan(summary, e.target.value)}
                      className="mt-1 h-9 w-full rounded-lg border border-[#D1D5DB] bg-white px-2 text-xs font-medium text-[#111827]"
                    >
                      {plans.map((pl) => (
                        <option key={pl.id} value={pl.id}>
                          {pl.name} ({formatNaira(pl.monthly_price)})
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="text-[11px] font-medium text-[#64748B]">
                    Subscription Status
                    <select
                      disabled={busy}
                      value={p.subscription_status}
                      onChange={(e) =>
                        handleStatusChange(summary, e.target.value as SubscriptionStatus)
                      }
                      className="mt-1 h-9 w-full rounded-lg border border-[#D1D5DB] bg-white px-2 text-xs font-medium text-[#111827]"
                    >
                      <option value="active">Active</option>
                      <option value="trial">Trial</option>
                      <option value="suspended">Suspended</option>
                    </select>
                  </label>
                </div>

                {/* Live Dashboard Module Toggles */}
                <div className="mt-5 border-t border-[#F1F5F9] pt-4">
                  <p className="flex items-center gap-1.5 text-xs font-medium text-[#475569]">
                    <SlidersHorizontal className="h-3.5 w-3.5 text-[#0F5C52]" />
                    Enabled Dashboards & Modules (enforced server-side)
                  </p>
                  <div className="mt-2.5 flex flex-wrap gap-2">
                    {ALL_MODULES.map((m) => {
                      const active = p.enabled_modules.includes(m.key);
                      return (
                        <button
                          key={m.key}
                          type="button"
                          disabled={busy}
                          onClick={() => handleToggleModule(summary, m.key)}
                          className={`flex min-h-[34px] items-center gap-1.5 rounded-lg border px-3 text-xs font-medium transition-colors whitespace-nowrap ${
                            active
                              ? 'border-[#0F5C52] bg-[#EBF4F2] text-[#0F5C52]'
                              : 'border-[#E5E7EB] bg-[#F8FAFC] text-[#64748B] hover:text-[#111827]'
                          }`}
                        >
                          {active && <Check className="h-3.5 w-3.5" />}
                          {m.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* TAB 2: SAAS PLAN EDITOR */}
      {tab === 'plans' && (
        <div className="mt-6 grid grid-cols-1 gap-5 lg:grid-cols-3">
          {plans.map((plan) => (
            <PlanEditorCard key={plan.id} plan={plan} onToast={onToast} />
          ))}
        </div>
      )}
    </div>
  );
}

function PlanEditorCard({
  plan,
  onToast,
}: {
  plan: Plan;
  onToast: (title: string, body: string, severity?: 'info' | 'success' | 'warning' | 'critical') => void;
}) {
  const [name, setName] = useState(plan.name);
  const [description, setDescription] = useState(plan.description);
  const [price, setPrice] = useState(String(plan.monthly_price));
  const [maxUnits, setMaxUnits] = useState(String(plan.max_units));
  const [modules, setModules] = useState<TenantModuleKey[]>(plan.enabled_modules);
  const [syncTenants, setSyncTenants] = useState(true);
  const [busy, setBusy] = useState(false);

  React.useEffect(() => {
    setName(plan.name);
    setDescription(plan.description);
    setPrice(String(plan.monthly_price));
    setMaxUnits(String(plan.max_units));
    setModules(plan.enabled_modules);
  }, [plan]);

  function toggleMod(key: TenantModuleKey) {
    setModules((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
    );
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await api.updatePlan(plan.id, {
        name: name.trim(),
        description: description.trim(),
        monthly_price: Number(price) || 0,
        max_units: Math.max(1, Number(maxUnits) || 1),
        enabled_modules: modules,
        sync_tenants: syncTenants,
      });
      onToast(
        'Plan Saved',
        syncTenants ? `${name} updated and synced to subscribed tenants.` : `${name} updated.`,
        'success'
      );
    } catch (err) {
      onToast('Save failed', err instanceof Error ? err.message : 'Error', 'critical');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      onSubmit={handleSave}
      className="flex flex-col justify-between rounded-2xl border border-[#E5E7EB] bg-white p-6"
    >
      <div className="space-y-3.5">
        <div className="flex items-center justify-between gap-2">
          <span className="font-mono text-xs text-[#64748B]">{plan.slug}</span>
          <span className="font-mono text-sm font-semibold text-[#0F5C52] tabular-nums">
            {formatNaira(Number(price) || 0)}/mo
          </span>
        </div>

        <label className="block text-xs font-medium text-[#475569]">
          Plan Name
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="mt-1 h-10 w-full rounded-lg border border-[#D1D5DB] px-3 text-sm text-[#111827]"
          />
        </label>

        <label className="block text-xs font-medium text-[#475569]">
          Description
          <textarea
            rows={2}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="mt-1 w-full rounded-lg border border-[#D1D5DB] px-3 py-2 text-xs text-[#111827]"
          />
        </label>

        <div className="grid grid-cols-2 gap-3">
          <label className="text-xs font-medium text-[#475569]">
            Monthly Price (₦)
            <input
              type="number"
              min={0}
              value={price}
              onChange={(e) => setPrice(e.target.value)}
              className="mt-1 h-10 w-full rounded-lg border border-[#D1D5DB] px-3 font-mono text-sm tabular-nums"
            />
          </label>
          <label className="text-xs font-medium text-[#475569]">
            Max Units
            <input
              type="number"
              min={1}
              value={maxUnits}
              onChange={(e) => setMaxUnits(e.target.value)}
              className="mt-1 h-10 w-full rounded-lg border border-[#D1D5DB] px-3 font-mono text-sm tabular-nums"
            />
          </label>
        </div>

        <div>
          <p className="text-xs font-medium text-[#475569]">Included Modules</p>
          <div className="mt-2 grid grid-cols-2 gap-1.5">
            {ALL_MODULES.map((m) => {
              const checked = modules.includes(m.key);
              return (
                <label
                  key={m.key}
                  className="flex cursor-pointer items-center gap-2 rounded-lg border border-[#E5E7EB] px-2.5 py-1.5 text-xs text-[#334155]"
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleMod(m.key)}
                    className="h-3.5 w-3.5 accent-[#0F5C52]"
                  />
                  <span>{m.label}</span>
                </label>
              );
            })}
          </div>
        </div>

        <label className="flex cursor-pointer items-center gap-2 pt-1 text-xs text-[#475569]">
          <input
            type="checkbox"
            checked={syncTenants}
            onChange={(e) => setSyncTenants(e.target.checked)}
            className="h-3.5 w-3.5 accent-[#0F5C52]"
          />
          Sync module flags to subscribed properties
        </label>
      </div>

      <button
        type="submit"
        disabled={busy}
        className="mt-5 flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl bg-[#0F5C52] text-sm font-semibold text-white hover:bg-[#0B473F] disabled:opacity-50"
      >
        <Save className="h-4 w-4" />
        Save Plan
      </button>
    </form>
  );
}
