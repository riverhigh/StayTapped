import React, { useMemo, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import {
  Cpu,
  ExternalLink,
  Globe,
  Lock,
  Plus,
  Printer,
  RotateCcw,
  Save,
  Trash2,
  Users,
  Wifi,
  Zap,
} from 'lucide-react';
import type {
  CmsHighlight,
  HardwareEvent,
  Order,
  Property,
  ServiceRequest,
  StaffRole,
  StaffUser,
  TenantWebsiteCms,
  Unit,
} from '../shared/types.ts';
import { api } from '../lib/api.ts';
import { formatNaira, formatRelativeTime } from '../lib/format.ts';

interface AdminDashboardProps {
  property: Property;
  units: Unit[];
  orders: Order[];
  requests: ServiceRequest[];
  staff: StaffUser[];
  hardwareEvents: HardwareEvent[];
  onResetDemo: () => void;
  onOpenSite?: (slug: string) => void;
  isSuperAdmin?: boolean;
  onToast: (title: string, body: string, severity?: 'info' | 'success' | 'warning' | 'critical') => void;
}

type AdminTab = 'settings' | 'website' | 'units' | 'staff' | 'hardware';

export function AdminDashboard({
  property,
  units,
  orders,
  requests,
  staff,
  hardwareEvents,
  onResetDemo,
  onOpenSite,
  isSuperAdmin = false,
  onToast,
}: AdminDashboardProps) {
  const [tab, setTab] = useState<AdminTab>('settings');
  const [busy, setBusy] = useState(false);

  const websiteEnabled = isSuperAdmin || property.enabled_modules.includes('website');
  const hardwareEnabled = isSuperAdmin || property.enabled_modules.includes('hardware');

  // Property settings form
  const [wifiSsid, setWifiSsid] = useState(property.wifi_ssid);
  const [wifiPass, setWifiPass] = useState(property.wifi_password);
  const [checkoutTime, setCheckoutTime] = useState(property.checkout_default_time);
  const [whatsapp, setWhatsapp] = useState(property.whatsapp_fallback);
  const [reviewUrl, setReviewUrl] = useState(property.google_review_url);

  // Tenant Website CMS state
  const [siteSlug, setSiteSlug] = useState(property.slug);
  const [sitePublished, setSitePublished] = useState(property.is_website_published);
  const [cms, setCms] = useState<TenantWebsiteCms>(property.website_cms);

  // Keep synced when switching tenant property
  React.useEffect(() => {
    setWifiSsid(property.wifi_ssid);
    setWifiPass(property.wifi_password);
    setCheckoutTime(property.checkout_default_time);
    setWhatsapp(property.whatsapp_fallback);
    setReviewUrl(property.google_review_url);
    setSiteSlug(property.slug);
    setSitePublished(property.is_website_published);
    setCms(property.website_cms);
  }, [property]);

  // Bulk unit form
  const [prefix, setPrefix] = useState(property.type === 'shortlet' ? 'Loft' : 'Room');
  const [rangeStart, setRangeStart] = useState('301');
  const [rangeEnd, setRangeEnd] = useState('304');
  const [bulkCategory, setBulkCategory] = useState('Deluxe King');
  const [bulkFloor, setBulkFloor] = useState('Floor 3');

  // Staff form
  const [staffName, setStaffName] = useState('');
  const [staffEmail, setStaffEmail] = useState('');
  const [staffPassword, setStaffPassword] = useState('');
  const [staffRole, setStaffRole] = useState<StaffRole>('housekeeping');
  const [staffPhone, setStaffPhone] = useState('');
  const [staffRfid, setStaffRfid] = useState('');

  // ESP32 Webhook simulator
  const [simUnitId, setSimUnitId] = useState(units[0]?.id ?? '');
  const [simEventType, setSimEventType] = useState<HardwareEvent['event_type']>('door_unlock');
  const [simCardUid, setSimCardUid] = useState('04:88:HK:21:05');

  const stats = useMemo(() => {
    const occupied = units.filter((u) => u.status === 'occupied').length;
    const occRate = units.length > 0 ? Math.round((occupied / units.length) * 100) : 0;
    const openReqs = requests.filter((r) => r.status !== 'done').length;
    const revenue = orders.reduce((sum, o) => sum + o.total_amount, 0);
    const onlineEsp = units.filter((u) => u.esp_online).length;
    return { occRate, occupied, openReqs, revenue, onlineEsp };
  }, [units, requests, orders]);

  async function handleSaveSettings(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await api.updateProperty({
        wifi_ssid: wifiSsid.trim(),
        wifi_password: wifiPass.trim(),
        checkout_default_time: checkoutTime.trim(),
        whatsapp_fallback: whatsapp.trim(),
        google_review_url: reviewUrl.trim(),
      });
      onToast(
        'Global Settings Live',
        'Every mounted NFC card reflects these updates immediately — no reprinting needed.',
        'success'
      );
    } catch (err) {
      onToast('Save failed', err instanceof Error ? err.message : 'Error', 'critical');
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveCms(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const updated = await api.updateCms({
        slug: siteSlug.trim(),
        is_website_published: sitePublished,
        website_cms: cms,
      });
      setSiteSlug(updated.slug);
      setSitePublished(updated.is_website_published);
      setCms(updated.website_cms);
      onToast(
        'Website Published Live',
        `Public landing page synced at /${updated.slug}.`,
        'success'
      );
    } catch (err) {
      onToast('CMS save failed', err instanceof Error ? err.message : 'Error', 'critical');
    } finally {
      setBusy(false);
    }
  }

  function updateCmsField<K extends keyof TenantWebsiteCms>(field: K, value: TenantWebsiteCms[K]) {
    setCms((prev) => ({ ...prev, [field]: value }));
  }

  function updateHighlight(index: number, patch: Partial<CmsHighlight>) {
    setCms((prev) => ({
      ...prev,
      highlights: prev.highlights.map((h, i) => (i === index ? { ...h, ...patch } : h)),
    }));
  }

  function addHighlight() {
    if (cms.highlights.length >= 6) return;
    setCms((prev) => ({
      ...prev,
      highlights: [...prev.highlights, { title: '', description: '' }],
    }));
  }

  function removeHighlight(index: number) {
    setCms((prev) => ({
      ...prev,
      highlights: prev.highlights.filter((_, i) => i !== index),
    }));
  }

  async function handleBulkAddUnits(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await api.bulkCreateUnits({
        prefix,
        start: Number(rangeStart),
        end: Number(rangeEnd),
        category: bulkCategory,
        floor: bulkFloor,
      });
      onToast('Units Added', `Created ${res.created.length} units with NFC & QR routes.`, 'success');
    } catch (err) {
      onToast('Bulk add failed', err instanceof Error ? err.message : 'Error', 'critical');
    } finally {
      setBusy(false);
    }
  }

  async function handleAddStaff(e: React.FormEvent) {
    e.preventDefault();
    if (!staffName.trim() || !staffEmail.trim() || staffPassword.length < 8) return;
    setBusy(true);
    try {
      await api.createStaff({
        full_name: staffName.trim(),
        email: staffEmail.trim(),
        password: staffPassword,
        role: staffRole,
        phone: staffPhone.trim(),
        rfid_card_uid: staffRfid.trim(),
      });
      setStaffName('');
      setStaffEmail('');
      setStaffPassword('');
      setStaffPhone('');
      setStaffRfid('');
      onToast('Staff Account Created', `${staffEmail} assigned role ${staffRole}.`, 'success');
    } catch (err) {
      onToast('Add staff failed', err instanceof Error ? err.message : 'Error', 'critical');
    } finally {
      setBusy(false);
    }
  }

  async function handleSimulateEspWebhook(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const targetUnit = units.find((u) => u.id === simUnitId) || units[0];
      if (!targetUnit) return;
      await api.simulateHardwareEvent({
        unit_id: targetUnit.id,
        card_uid: simCardUid.trim() || targetUnit.nfc_card_uid,
        event_type: simEventType,
      });
      onToast(
        'Webhook Simulated',
        `${targetUnit.esp_device_id} sent ${simEventType.replace('_', ' ')} live.`,
        simEventType === 'denied' ? 'critical' : 'success'
      );
    } catch (err) {
      onToast('Webhook failed', err instanceof Error ? err.message : 'Error', 'critical');
    } finally {
      setBusy(false);
    }
  }

  const baseUrl =
    typeof window !== 'undefined' ? window.location.origin : 'https://korastay.ng';

  return (
    <div className="mx-auto max-w-7xl px-4 pb-16 pt-6 sm:px-6 lg:px-8">
      <div className="no-print flex flex-wrap items-end justify-between gap-4 border-b border-[#E5E7EB] pb-5">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-[#111827]">
            Owner & GM Admin
          </h1>
          <p className="mt-1 text-sm text-[#64748B]">
            {property.name} · {property.location} · {property.plan_tier}
          </p>
        </div>

        <button
          type="button"
          onClick={onResetDemo}
          className="flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#E5E7EB] bg-white px-3.5 text-xs font-medium text-[#475569] hover:bg-[#F8FAFC]"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          Reset Sample Data
        </button>
      </div>

      {/* KPI Strip */}
      <div className="no-print mt-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-xl border border-[#E5E7EB] bg-white p-4">
          <p className="text-xs text-[#64748B]">Occupancy Rate</p>
          <p className="mt-1 font-mono text-2xl font-semibold text-[#111827] tabular-nums">
            {stats.occRate}%
          </p>
          <p className="mt-0.5 text-xs text-[#64748B]">
            {stats.occupied} of {units.length} units occupied
          </p>
        </div>
        <div className="rounded-xl border border-[#E5E7EB] bg-white p-4">
          <p className="text-xs text-[#64748B]">Open Service Requests</p>
          <p className="mt-1 font-mono text-2xl font-semibold text-[#B45309] tabular-nums">
            {stats.openReqs}
          </p>
          <p className="mt-0.5 text-xs text-[#64748B]">Across all departments</p>
        </div>
        <div className="rounded-xl border border-[#E5E7EB] bg-white p-4">
          <p className="text-xs text-[#64748B]">Room-Service Revenue</p>
          <p className="mt-1 font-mono text-2xl font-semibold text-[#0F5C52] tabular-nums">
            {formatNaira(stats.revenue)}
          </p>
          <p className="mt-0.5 text-xs text-[#64748B]">{orders.length} combined orders</p>
        </div>
        <div className="rounded-xl border border-[#E5E7EB] bg-white p-4">
          <p className="text-xs text-[#64748B]">ESP32 Readers Online</p>
          <p className="mt-1 font-mono text-2xl font-semibold text-[#111827] tabular-nums">
            {stats.onlineEsp}/{units.length}
          </p>
          <p className="mt-0.5 text-xs text-[#64748B]">Webhook endpoint ready</p>
        </div>
      </div>

      {/* Sub-navigation */}
      <div className="no-print mt-6 flex flex-wrap gap-1 rounded-xl border border-[#E5E7EB] bg-white p-1.5">
        {([
          { id: 'settings', label: 'Property & Wi-Fi', icon: Wifi },
          { id: 'website', label: 'Website CMS', icon: Globe },
          { id: 'units', label: 'Bulk Units & QR', icon: Printer },
          { id: 'staff', label: 'Staff & Roles', icon: Users },
          { id: 'hardware', label: 'ESP32 Hardware', icon: Cpu },
        ] as Array<{ id: AdminTab; label: string; icon: React.FC<{ className?: string }> }>).map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`flex min-h-[40px] flex-1 items-center justify-center gap-2 rounded-lg px-4 text-sm font-medium transition-colors whitespace-nowrap ${
                active ? 'bg-[#0F5C52] text-white' : 'text-[#475569] hover:bg-[#F3F4F6]'
              }`}
            >
              <Icon className="h-4 w-4" />
              {item.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: GLOBAL PROPERTY SETTINGS */}
      {tab === 'settings' && (
        <form
          onSubmit={handleSaveSettings}
          className="mt-6 max-w-2xl rounded-xl border border-[#E5E7EB] bg-white p-6"
        >
          <h2 className="font-display text-lg font-semibold text-[#111827]">
            Update Global Wi-Fi & Guest Info
          </h2>
          <p className="mt-1 text-sm text-[#64748B]">
            Changes push live to every mounted NFC Welcome Card without reprinting anything.
          </p>

          <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
            <label className="text-xs font-medium text-[#475569]">
              Wi-Fi Network Name (SSID)
              <input
                value={wifiSsid}
                onChange={(e) => setWifiSsid(e.target.value)}
                className="mt-1 h-11 w-full rounded-lg border border-[#D1D5DB] px-3 font-mono text-sm text-[#111827]"
              />
            </label>
            <label className="text-xs font-medium text-[#475569]">
              Wi-Fi Password
              <input
                value={wifiPass}
                onChange={(e) => setWifiPass(e.target.value)}
                className="mt-1 h-11 w-full rounded-lg border border-[#D1D5DB] px-3 font-mono text-sm text-[#111827]"
              />
            </label>
            <label className="text-xs font-medium text-[#475569]">
              Default Checkout Time
              <input
                value={checkoutTime}
                onChange={(e) => setCheckoutTime(e.target.value)}
                className="mt-1 h-11 w-full rounded-lg border border-[#D1D5DB] px-3 text-sm text-[#111827]"
              />
            </label>
            <label className="text-xs font-medium text-[#475569]">
              WhatsApp Desk Fallback
              <input
                value={whatsapp}
                onChange={(e) => setWhatsapp(e.target.value)}
                className="mt-1 h-11 w-full rounded-lg border border-[#D1D5DB] px-3 font-mono text-sm text-[#111827]"
              />
            </label>
            <label className="sm:col-span-2 text-xs font-medium text-[#475569]">
              Google Review Link
              <input
                value={reviewUrl}
                onChange={(e) => setReviewUrl(e.target.value)}
                className="mt-1 h-11 w-full rounded-lg border border-[#D1D5DB] px-3 text-sm text-[#111827]"
              />
            </label>
          </div>

          <button
            type="submit"
            disabled={busy}
            className="mt-6 flex min-h-[44px] items-center gap-2 rounded-xl bg-[#0F5C52] px-6 text-sm font-semibold text-white hover:bg-[#0B473F]"
          >
            <Save className="h-4 w-4" />
            Save & Push Live
          </button>
        </form>
      )}

      {/* TAB 1B: TENANT WEBSITE LANDING PAGE & CMS */}
      {tab === 'website' && (
        !websiteEnabled ? (
          <div className="mt-6 max-w-xl rounded-xl border border-[#E5E7EB] bg-white p-8 text-center">
            <Lock className="mx-auto h-7 w-7 text-[#64748B]" />
            <h2 className="mt-3 font-display text-lg font-semibold text-[#111827]">
              Website CMS Not Included on Current Plan
            </h2>
            <p className="mt-1 text-sm text-[#64748B]">
              Upgrade {property.name} in Super Admin to enable the public landing page and CMS editor.
            </p>
          </div>
        ) : (
          <form
            onSubmit={handleSaveCms}
            className="mt-6 max-w-4xl space-y-6 rounded-xl border border-[#E5E7EB] bg-white p-6"
          >
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#F1F5F9] pb-4">
              <div>
                <h2 className="font-display text-lg font-semibold text-[#111827]">
                  Public Property Website & CMS
                </h2>
                <p className="mt-1 text-sm text-[#64748B]">
                  Live editorial landing page displaying your brand, rooms, dining highlights, and direct booking links.
                </p>
              </div>
              {onOpenSite && property.is_website_published && (
                <button
                  type="button"
                  onClick={() => onOpenSite(property.slug)}
                  className="flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#D1D5DB] px-3.5 text-xs font-semibold text-[#111827] hover:bg-[#F8FAFC] whitespace-nowrap"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  Open /{property.slug}
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <label className="text-xs font-medium text-[#475569]">
                Website URL Slug
                <div className="mt-1 flex items-center rounded-lg border border-[#D1D5DB] bg-[#F8FAFC]">
                  <span className="pl-3 font-mono text-xs text-[#64748B]">/</span>
                  <input
                    required
                    value={siteSlug}
                    onChange={(e) => setSiteSlug(e.target.value)}
                    className="h-10 w-full rounded-r-lg bg-white px-2 font-mono text-sm text-[#111827] focus:outline-none"
                  />
                </div>
                <span className="mt-1 block text-[11px] text-[#64748B]">
                  Changing this updates both your website URL and NFC room paths.
                </span>
              </label>

              <div className="flex items-center justify-between rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] px-4 py-3">
                <div>
                  <p className="text-xs font-semibold text-[#111827]">Publish Public Website</p>
                  <p className="text-[11px] text-[#64748B]">
                    {sitePublished ? 'Visible to guests and search engines' : 'Hidden in draft mode'}
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={sitePublished}
                  onChange={(e) => setSitePublished(e.target.checked)}
                  className="h-5 w-5 accent-[#0F5C52]"
                />
              </div>

              <label className="text-xs font-medium text-[#475569]">
                Hero Eyebrow
                <input
                  value={cms.hero_eyebrow}
                  onChange={(e) => updateCmsField('hero_eyebrow', e.target.value)}
                  className="mt-1 h-10 w-full rounded-lg border border-[#D1D5DB] px-3 text-sm text-[#111827]"
                />
              </label>

              <label className="text-xs font-medium text-[#475569]">
                Hero Image
                <select
                  value={cms.hero_image_key}
                  onChange={(e) =>
                    updateCmsField('hero_image_key', e.target.value as TenantWebsiteCms['hero_image_key'])
                  }
                  className="mt-1 h-10 w-full rounded-lg border border-[#D1D5DB] bg-white px-3 text-sm text-[#111827]"
                >
                  <option value="suite">Luxury Hotel Suite</option>
                  <option value="jollof">Signature Dining (Jollof)</option>
                  <option value="cocktail">Lounge Cocktail Bar</option>
                  <option value="bottle">Bottle Service Lounge</option>
                </select>
              </label>

              <label className="sm:col-span-2 text-xs font-medium text-[#475569]">
                Hero Headline
                <input
                  required
                  value={cms.hero_headline}
                  onChange={(e) => updateCmsField('hero_headline', e.target.value)}
                  className="mt-1 h-10 w-full rounded-lg border border-[#D1D5DB] px-3 text-sm text-[#111827]"
                />
              </label>

              <label className="sm:col-span-2 text-xs font-medium text-[#475569]">
                Hero Subheadline
                <textarea
                  rows={2}
                  value={cms.hero_subheadline}
                  onChange={(e) => updateCmsField('hero_subheadline', e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#D1D5DB] px-3 py-2 text-sm text-[#111827]"
                />
              </label>

              <label className="text-xs font-medium text-[#475569]">
                Primary CTA Label
                <input
                  value={cms.cta_label}
                  onChange={(e) => updateCmsField('cta_label', e.target.value)}
                  placeholder="Book Direct"
                  className="mt-1 h-10 w-full rounded-lg border border-[#D1D5DB] px-3 text-sm text-[#111827]"
                />
              </label>

              <label className="text-xs font-medium text-[#475569]">
                External Booking URL (optional https://)
                <input
                  value={cms.cta_url}
                  onChange={(e) => updateCmsField('cta_url', e.target.value)}
                  placeholder="https://booking.yourhotel.ng"
                  className="mt-1 h-10 w-full rounded-lg border border-[#D1D5DB] px-3 text-sm text-[#111827]"
                />
              </label>

              <label className="text-xs font-medium text-[#475569]">
                About Section Heading
                <input
                  value={cms.about_title}
                  onChange={(e) => updateCmsField('about_title', e.target.value)}
                  className="mt-1 h-10 w-full rounded-lg border border-[#D1D5DB] px-3 text-sm text-[#111827]"
                />
              </label>

              <label className="text-xs font-medium text-[#475569]">
                Check-In Time
                <input
                  value={cms.check_in_time}
                  onChange={(e) => updateCmsField('check_in_time', e.target.value)}
                  className="mt-1 h-10 w-full rounded-lg border border-[#D1D5DB] px-3 text-sm text-[#111827]"
                />
              </label>

              <label className="sm:col-span-2 text-xs font-medium text-[#475569]">
                About / Story Copy
                <textarea
                  rows={3}
                  value={cms.about_body}
                  onChange={(e) => updateCmsField('about_body', e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#D1D5DB] px-3 py-2 text-sm text-[#111827]"
                />
              </label>

              <label className="text-xs font-medium text-[#475569]">
                Street Address
                <input
                  value={cms.address}
                  onChange={(e) => updateCmsField('address', e.target.value)}
                  className="mt-1 h-10 w-full rounded-lg border border-[#D1D5DB] px-3 text-sm text-[#111827]"
                />
              </label>

              <label className="text-xs font-medium text-[#475569]">
                Reservations Email
                <input
                  type="email"
                  value={cms.booking_email}
                  onChange={(e) => updateCmsField('booking_email', e.target.value)}
                  className="mt-1 h-10 w-full rounded-lg border border-[#D1D5DB] px-3 text-sm text-[#111827]"
                />
              </label>

              <label className="sm:col-span-2 text-xs font-medium text-[#475569]">
                Instagram URL (optional https://)
                <input
                  value={cms.instagram_url}
                  onChange={(e) => updateCmsField('instagram_url', e.target.value)}
                  placeholder="https://instagram.com/yourproperty"
                  className="mt-1 h-10 w-full rounded-lg border border-[#D1D5DB] px-3 text-sm text-[#111827]"
                />
              </label>
            </div>

            {/* Highlights Editor */}
            <div className="border-t border-[#F1F5F9] pt-5">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-semibold text-[#111827]">
                    Property Highlights ({cms.highlights.length}/6)
                  </h3>
                  <p className="text-xs text-[#64748B]">Shown in the editorial grid below your hero.</p>
                </div>
                <button
                  type="button"
                  disabled={cms.highlights.length >= 6}
                  onClick={addHighlight}
                  className="flex min-h-[34px] items-center gap-1 rounded-lg border border-[#D1D5DB] px-3 text-xs font-medium text-[#111827] hover:bg-[#F8FAFC] disabled:opacity-40"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add Highlight
                </button>
              </div>

              <div className="mt-3 space-y-2.5">
                {cms.highlights.map((h, idx) => (
                  <div key={idx} className="flex flex-col gap-2 rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] p-3 sm:flex-row sm:items-center">
                    <input
                      value={h.title}
                      onChange={(e) => updateHighlight(idx, { title: e.target.value })}
                      placeholder="Highlight title"
                      className="h-9 flex-1 rounded-lg border border-[#D1D5DB] bg-white px-3 text-xs font-medium"
                    />
                    <input
                      value={h.description}
                      onChange={(e) => updateHighlight(idx, { description: e.target.value })}
                      placeholder="Short description"
                      className="h-9 flex-[2] rounded-lg border border-[#D1D5DB] bg-white px-3 text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => removeHighlight(idx)}
                      aria-label="Remove highlight"
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#E5E7EB] bg-white text-[#64748B] hover:text-[#B91C1C]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>

            <button
              type="submit"
              disabled={busy}
              className="flex min-h-[44px] items-center gap-2 rounded-xl bg-[#0F5C52] px-6 text-sm font-semibold text-white hover:bg-[#0B473F] disabled:opacity-50"
            >
              <Save className="h-4 w-4" />
              Save & Publish Website
            </button>
          </form>
        )
      )}

      {/* TAB 2: BULK UNITS & PRINTABLE QR SHEET */}
      {tab === 'units' && (
        <div className="mt-6 space-y-6">
          <form
            onSubmit={handleBulkAddUnits}
            className="no-print rounded-xl border border-[#E5E7EB] bg-white p-5"
          >
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <h2 className="font-display text-base font-semibold text-[#111827]">
                  Bulk Add Rooms / Apartments
                </h2>
                <p className="text-xs text-[#64748B]">
                  Generate sequential units with unique NFC & QR concierge routes in one click.
                </p>
              </div>
              <button
                type="button"
                onClick={() => window.print()}
                className="flex min-h-[40px] items-center gap-2 rounded-lg border border-[#D1D5DB] bg-white px-4 text-xs font-semibold text-[#111827] hover:bg-[#F8FAFC]"
              >
                <Printer className="h-4 w-4" />
                Print Backup QR Sheet
              </button>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-6">
              <input
                value={prefix}
                onChange={(e) => setPrefix(e.target.value)}
                placeholder="Prefix (Room)"
                className="h-10 rounded-lg border border-[#D1D5DB] px-3 text-sm"
              />
              <input
                type="number"
                value={rangeStart}
                onChange={(e) => setRangeStart(e.target.value)}
                placeholder="Start"
                className="h-10 rounded-lg border border-[#D1D5DB] px-3 font-mono text-sm"
              />
              <input
                type="number"
                value={rangeEnd}
                onChange={(e) => setRangeEnd(e.target.value)}
                placeholder="End"
                className="h-10 rounded-lg border border-[#D1D5DB] px-3 font-mono text-sm"
              />
              <input
                value={bulkCategory}
                onChange={(e) => setBulkCategory(e.target.value)}
                placeholder="Category"
                className="h-10 rounded-lg border border-[#D1D5DB] px-3 text-sm"
              />
              <input
                value={bulkFloor}
                onChange={(e) => setBulkFloor(e.target.value)}
                placeholder="Floor"
                className="h-10 rounded-lg border border-[#D1D5DB] px-3 text-sm"
              />
              <button
                type="submit"
                disabled={busy}
                className="flex h-10 items-center justify-center gap-1.5 rounded-lg bg-[#0F5C52] px-4 text-xs font-semibold text-white hover:bg-[#0B473F]"
              >
                <Plus className="h-4 w-4" />
                Create Units
              </button>
            </div>
          </form>

          {/* Printable QR Grid */}
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
            {units.map((u) => {
              const url = `${baseUrl}/${property.slug}/${u.slug}`;
              return (
                <div
                  key={u.id}
                  className="flex flex-col items-center rounded-xl border border-[#E5E7EB] bg-white p-5 text-center break-inside-avoid"
                >
                  <p className="text-[11px] font-medium text-[#64748B]">{property.name}</p>
                  <h3 className="mt-0.5 font-display text-lg font-bold text-[#111827]">{u.label}</h3>
                  <div className="my-3 rounded-lg border border-[#E5E7EB] bg-white p-2.5">
                    <QRCodeSVG value={url} size={96} />
                  </div>
                  <p className="text-xs font-medium text-[#0F5C52]">Tap NFC or Scan QR</p>
                  <p className="mt-1 font-mono text-[10px] text-[#64748B]">
                    /{property.slug}/{u.slug}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 3: STAFF & ROLES */}
      {tab === 'staff' && (
        <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-12">
          <form
            onSubmit={handleAddStaff}
            className="rounded-xl border border-[#E5E7EB] bg-white p-5 lg:col-span-4"
          >
            <h2 className="font-display text-base font-semibold text-[#111827]">
              Add Staff Account
            </h2>
            <div className="mt-4 space-y-3">
              <input
                required
                value={staffName}
                onChange={(e) => setStaffName(e.target.value)}
                placeholder="Full name"
                className="h-10 w-full rounded-lg border border-[#D1D5DB] px-3 text-sm"
              />
              <input
                required
                type="email"
                value={staffEmail}
                onChange={(e) => setStaffEmail(e.target.value)}
                placeholder="Work email (e.g. chef@hotel.ng)"
                className="h-10 w-full rounded-lg border border-[#D1D5DB] px-3 text-sm"
              />
              <input
                required
                type="password"
                minLength={8}
                value={staffPassword}
                onChange={(e) => setStaffPassword(e.target.value)}
                placeholder="Initial password (min 8 chars)"
                className="h-10 w-full rounded-lg border border-[#D1D5DB] px-3 text-sm"
              />
              <select
                value={staffRole}
                onChange={(e) => setStaffRole(e.target.value as StaffRole)}
                className="h-10 w-full rounded-lg border border-[#D1D5DB] bg-white px-3 text-sm capitalize"
              >
                {(['reception', 'kitchen', 'bar', 'housekeeping', 'security', 'maintenance', 'owner'] as StaffRole[]).map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
              <input
                value={staffPhone}
                onChange={(e) => setStaffPhone(e.target.value)}
                placeholder="Phone number"
                className="h-10 w-full rounded-lg border border-[#D1D5DB] px-3 text-sm"
              />
              <input
                value={staffRfid}
                onChange={(e) => setStaffRfid(e.target.value)}
                placeholder="Staff RFID UID (optional)"
                className="h-10 w-full rounded-lg border border-[#D1D5DB] px-3 font-mono text-xs"
              />
              <button
                type="submit"
                disabled={busy}
                className="flex min-h-[42px] w-full items-center justify-center rounded-lg bg-[#0F5C52] text-sm font-semibold text-white hover:bg-[#0B473F]"
              >
                Create Staff Member
              </button>
            </div>
          </form>

          <div className="overflow-hidden rounded-xl border border-[#E5E7EB] bg-white lg:col-span-8">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-[#E5E7EB] bg-[#F8FAFC] text-xs font-medium text-[#64748B]">
                <tr>
                  <th className="px-5 py-3">Staff Name</th>
                  <th className="px-5 py-3">Role</th>
                  <th className="px-5 py-3">RFID Card UID</th>
                  <th className="px-5 py-3 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9]">
                {staff.map((member) => (
                  <tr key={member.id}>
                    <td className="px-5 py-3.5">
                      <p className="font-semibold text-[#111827]">{member.full_name}</p>
                      <p className="text-xs text-[#64748B]">
                        {member.email} · {member.has_password ? 'Password set' : 'Unclaimed'}
                      </p>
                    </td>
                    <td className="px-5 py-3.5 capitalize text-[#334155]">{member.role}</td>
                    <td className="px-5 py-3.5 font-mono text-xs text-[#475569]">
                      {member.rfid_card_uid}
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <button
                        type="button"
                        onClick={() => api.updateStaff(member.id, { is_active: !member.is_active })}
                        className={`text-xs font-semibold ${
                          member.is_active ? 'text-[#15803D]' : 'text-[#64748B]'
                        }`}
                      >
                        {member.is_active ? 'Active' : 'Disabled'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 4: ESP32 + RFID HARDWARE MANAGER & WEBHOOK SIMULATOR */}
      {tab === 'hardware' && (
        !hardwareEnabled ? (
          <div className="mt-6 max-w-xl rounded-xl border border-[#E5E7EB] bg-white p-8 text-center">
            <Lock className="mx-auto h-7 w-7 text-[#64748B]" />
            <h2 className="mt-3 font-display text-lg font-semibold text-[#111827]">
              ESP32 RFID Module Not Enabled
            </h2>
            <p className="mt-1 text-sm text-[#64748B]">
              Upgrade {property.name} in Super Admin to connect ESP32/PN532 door readers and energy relays.
            </p>
          </div>
        ) : (
        <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-5">
            <form
              onSubmit={handleSimulateEspWebhook}
              className="rounded-xl border border-[#E5E7EB] bg-white p-5"
            >
              <div className="flex items-center gap-2">
                <Zap className="h-5 w-5 text-[#0F5C52]" />
                <h2 className="font-display text-base font-semibold text-[#111827]">
                  Send Test ESP32 Webhook
                </h2>
              </div>
              <p className="mt-1 text-xs leading-relaxed text-[#64748B]">
                Fires a real HTTP POST to <code className="font-mono text-[#111827]">/api/hardware/event</code> — identical to what your PN532/RC522 room readers send later.
              </p>

              <div className="mt-4 space-y-3">
                <label className="block text-xs font-medium text-[#475569]">
                  Target Room Reader
                  <select
                    value={simUnitId}
                    onChange={(e) => setSimUnitId(e.target.value)}
                    className="mt-1 h-10 w-full rounded-lg border border-[#D1D5DB] bg-white px-3 text-sm"
                  >
                    {units.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.label} ({u.esp_device_id})
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block text-xs font-medium text-[#475569]">
                  Event Type
                  <select
                    value={simEventType}
                    onChange={(e) => setSimEventType(e.target.value as HardwareEvent['event_type'])}
                    className="mt-1 h-10 w-full rounded-lg border border-[#D1D5DB] bg-white px-3 text-sm"
                  >
                    <option value="door_unlock">door_unlock (Guest keycard)</option>
                    <option value="card_insert">card_insert (Energy relay ON)</option>
                    <option value="card_remove">card_remove (Energy relay OFF)</option>
                    <option value="staff_checkin">staff_checkin (Housekeeping entry)</option>
                    <option value="denied">denied (Alert Security immediately)</option>
                  </select>
                </label>

                <label className="block text-xs font-medium text-[#475569]">
                  RFID Card UID
                  <input
                    value={simCardUid}
                    onChange={(e) => setSimCardUid(e.target.value)}
                    className="mt-1 h-10 w-full rounded-lg border border-[#D1D5DB] px-3 font-mono text-xs"
                  />
                </label>

                <button
                  type="submit"
                  disabled={busy}
                  className="flex min-h-[44px] w-full items-center justify-center rounded-lg bg-[#111827] text-sm font-semibold text-white hover:bg-[#1F2937]"
                >
                  Dispatch Hardware Event
                </button>
              </div>
            </form>

            <div className="rounded-xl border border-[#E5E7EB] bg-white p-5">
              <h3 className="text-sm font-semibold text-[#111827]">Recent Webhook Payloads</h3>
              <ul className="mt-3 divide-y divide-[#F1F5F9] text-xs">
                {hardwareEvents.slice(0, 5).map((ev) => (
                  <li key={ev.id} className="py-2.5">
                    <div className="flex justify-between font-medium text-[#111827]">
                      <span>{ev.unit_label} · {ev.event_type}</span>
                      <span className="font-mono text-[#64748B]">{formatRelativeTime(ev.created_at)}</span>
                    </div>
                    <p className="text-[#64748B]">{ev.actor_name}</p>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          <div className="overflow-hidden rounded-xl border border-[#E5E7EB] bg-white lg:col-span-7">
            <div className="border-b border-[#E5E7EB] px-5 py-4">
              <h2 className="font-display text-base font-semibold text-[#111827]">
                Room Reader Fleet ({property.name})
              </h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[#E5E7EB] bg-[#F8FAFC] text-[#64748B]">
                  <tr>
                    <th className="px-4 py-3">Unit</th>
                    <th className="px-4 py-3">ESP32 Device ID</th>
                    <th className="px-4 py-3">Mounted NFC UID</th>
                    <th className="px-4 py-3">Power</th>
                    <th className="px-4 py-3 text-right">Reader Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9]">
                  {units.map((u) => (
                    <tr key={u.id}>
                      <td className="px-4 py-3 font-semibold text-[#111827]">{u.label}</td>
                      <td className="px-4 py-3 font-mono text-[#334155]">{u.esp_device_id}</td>
                      <td className="px-4 py-3 font-mono text-[#64748B]">{u.nfc_card_uid}</td>
                      <td className="px-4 py-3">{u.power_on ? 'ON' : 'Idle'}</td>
                      <td className="px-4 py-3 text-right">
                        <span
                          className={`font-semibold ${
                            u.esp_online ? 'text-[#15803D]' : 'text-[#B91C1C]'
                          }`}
                        >
                          {u.esp_online ? 'Online' : 'Offline'}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
        )
      )}
    </div>
  );
}
