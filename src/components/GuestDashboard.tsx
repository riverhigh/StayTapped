import React, { useMemo, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import {
  AlertTriangle,
  BellOff,
  Check,
  Clock,
  Coffee,
  Copy,
  Droplets,
  ExternalLink,
  KeyRound,
  MessageCircle,
  Minus,
  Phone,
  Plus,
  QrCode,
  Receipt,
  ShieldAlert,
  Sparkles,
  Utensils,
  Wifi,
  Wine,
  Wrench,
  X,
} from 'lucide-react';
import type {
  GuestBootstrapPayload,
  MenuItem,
  VisitorPass,
} from '../shared/types.ts';
import { api } from '../lib/api.ts';
import {
  HERO_SUITE_IMAGE,
  formatClock,
  formatNaira,
  formatRelativeTime,
  getCombinedOrderStatus,
  getMenuImage,
} from '../lib/format.ts';
import { ResilientImage } from './ui/ResilientImage.tsx';

interface GuestDashboardProps {
  payload: GuestBootstrapPayload;
  onPayloadUpdated: (next: GuestBootstrapPayload) => void;
  onToast: (title: string, body: string, severity?: 'info' | 'success' | 'warning' | 'critical') => void;
}

type GuestTab = 'concierge' | 'dining' | 'passes' | 'guide';

const ISSUE_CATEGORIES = ['AC Not Cooling', 'TV / Remote', 'Lighting', 'Plumbing / Shower', 'Power / Inverter'];

export function GuestDashboard({
  payload,
  onPayloadUpdated,
  onToast,
}: GuestDashboardProps) {
  const { property, unit, active_stay, menu_items: menuItems, orders: unitOrders, requests: unitRequests, passes: unitPasses } = payload;
  const [activeTab, setActiveTab] = useState<GuestTab>('concierge');
  const [menuStation, setMenuStation] = useState<'kitchen' | 'bar'>('kitchen');
  const [copiedWifi, setCopiedWifi] = useState(false);
  const [showWifiQr, setShowWifiQr] = useState(false);
  const [showIssueModal, setShowIssueModal] = useState(false);
  const [issueCategory, setIssueCategory] = useState(ISSUE_CATEGORIES[0]);
  const [issueNote, setIssueNote] = useState('');
  const [showEmergencyConfirm, setShowEmergencyConfirm] = useState(false);
  const [cart, setCart] = useState<Record<string, number>>({});
  const [orderNote, setOrderNote] = useState('');
  const [busy, setBusy] = useState(false);

  // Visitor pass form
  const [visitorName, setVisitorName] = useState('');
  const [visitorPhone, setVisitorPhone] = useState('');
  const [visitorType, setVisitorType] = useState<VisitorPass['visitor_type']>('guest');

  const wifiSsid = unit.wifi_override_ssid || property.wifi_ssid;
  const wifiPassword = unit.wifi_override_password || property.wifi_password;
  const wifiQrValue = `WIFI:T:WPA;S:${wifiSsid};P:${wifiPassword};;`;

  const unpaidFolio = useMemo(
    () => unitOrders.filter((o) => !o.is_paid).reduce((sum, o) => sum + o.total_amount, 0),
    [unitOrders]
  );

  const visibleMenu = useMemo(
    () => menuItems.filter((m) => m.station === menuStation),
    [menuItems, menuStation]
  );

  const cartEntries = useMemo(
    () =>
      Object.entries(cart)
        .filter(([, qty]) => qty > 0)
        .map(([id, qty]) => {
          const item = menuItems.find((m) => m.id === id);
          return item ? { item, qty } : null;
        })
        .filter(Boolean) as Array<{ item: MenuItem; qty: number }>,
    [cart, menuItems]
  );

  const cartTotal = useMemo(
    () => cartEntries.reduce((sum, e) => sum + e.item.price * e.qty, 0),
    [cartEntries]
  );

  const hasBothStations = useMemo(() => {
    const set = new Set(cartEntries.map((e) => e.item.station));
    return set.has('kitchen') && set.has('bar');
  }, [cartEntries]);

  async function handleCopyWifi() {
    try {
      await navigator.clipboard.writeText(wifiPassword);
      setCopiedWifi(true);
      onToast('Wi-Fi Password Copied', `Ready to paste for ${wifiSsid}.`, 'success');
      setTimeout(() => setCopiedWifi(false), 2200);
    } catch {
      onToast('Wi-Fi Password', wifiPassword, 'info');
    }
  }

  async function triggerQuickRequest(category: string, note: string) {
    setBusy(true);
    try {
      const res = await api.createGuestRequest(property.slug, unit.slug, { category, note });
      onPayloadUpdated(res.guest_payload);
      onToast('Request Sent', `${category} routed to the right team.`, 'success');
    } catch (err) {
      onToast('Unable to send', err instanceof Error ? err.message : 'Please try again', 'critical');
    } finally {
      setBusy(false);
    }
  }

  async function toggleDnd() {
    setBusy(true);
    try {
      const next = await api.setGuestDnd(property.slug, unit.slug, !unit.is_dnd);
      onPayloadUpdated(next);
      onToast(
        next.unit.is_dnd ? 'Do Not Disturb On' : 'Do Not Disturb Off',
        next.unit.is_dnd ? 'Housekeeping queue locked for your privacy.' : 'Staff may knock for scheduled service.',
        next.unit.is_dnd ? 'warning' : 'success'
      );
    } catch (err) {
      onToast('Failed to update DND', err instanceof Error ? err.message : 'Error', 'critical');
    } finally {
      setBusy(false);
    }
  }

  async function handleSubmitIssue(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await api.createGuestRequest(property.slug, unit.slug, {
        category: issueCategory,
        note: issueNote || `Guest reported ${issueCategory} issue in ${unit.label}.`,
      });
      onPayloadUpdated(res.guest_payload);
      setIssueNote('');
      setShowIssueModal(false);
      onToast('Issue Logged', `Maintenance notified for ${unit.label}.`, 'success');
    } catch (err) {
      onToast('Could not submit issue', err instanceof Error ? err.message : 'Error', 'critical');
    } finally {
      setBusy(false);
    }
  }

  async function handleEmergencyAlert() {
    setBusy(true);
    try {
      const res = await api.createGuestRequest(property.slug, unit.slug, {
        category: 'Emergency Help Alert',
        note: `Urgent assistance requested inside ${unit.label}.`,
      });
      onPayloadUpdated(res.guest_payload);
      setShowEmergencyConfirm(false);
      onToast('Emergency Alert Sent', 'Security & Reception alerted immediately.', 'critical');
    } catch (err) {
      onToast('Alert failed', err instanceof Error ? err.message : 'Call reception directly', 'critical');
    } finally {
      setBusy(false);
    }
  }

  function updateQty(itemId: string, delta: number) {
    setCart((prev) => {
      const next = Math.max(0, (prev[itemId] || 0) + delta);
      if (next === 0) {
        const clone = { ...prev };
        delete clone[itemId];
        return clone;
      }
      return { ...prev, [itemId]: next };
    });
  }

  async function handlePlaceOrder() {
    if (cartEntries.length === 0) return;
    setBusy(true);
    try {
      const res = await api.createGuestOrder(property.slug, unit.slug, {
        guest_note: orderNote,
        items: cartEntries.map((e) => ({ menu_item_id: e.item.id, quantity: e.qty })),
      });
      onPayloadUpdated(res.guest_payload);
      setCart({});
      setOrderNote('');
      onToast(
        `Order ${res.order.order_number} Placed`,
        hasBothStations
          ? 'Food sent to Kitchen KDS and drinks sent to Bar.'
          : 'Sent straight to the preparation team.',
        'success'
      );
      setActiveTab('concierge');
    } catch (err) {
      onToast('Order failed', err instanceof Error ? err.message : 'Try again', 'critical');
    } finally {
      setBusy(false);
    }
  }

  async function handleCreatePass(e: React.FormEvent) {
    e.preventDefault();
    if (!visitorName.trim()) return;
    setBusy(true);
    try {
      const res = await api.createGuestPass(property.slug, unit.slug, {
        visitor_name: visitorName.trim(),
        visitor_type: visitorType,
        phone: visitorPhone.trim(),
      });
      onPayloadUpdated(res.guest_payload);
      setVisitorName('');
      setVisitorPhone('');
      onToast('Gate Pass Ready', `Share PIN ${res.pass.code} with ${res.pass.visitor_name}.`, 'success');
    } catch (err) {
      onToast('Could not create pass', err instanceof Error ? err.message : 'Error', 'critical');
    } finally {
      setBusy(false);
    }
  }

  const checkoutDisplay = active_stay
    ? formatClock(active_stay.check_out_at)
    : property.checkout_default_time;

  return (
    <div className="mx-auto max-w-7xl px-4 pb-24 pt-6 sm:px-6 lg:px-8">
      {/* Room NFC banner (strictly locked to this single unit) */}
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-[#E5E7EB] pb-4">
        <div className="flex flex-wrap items-center gap-2 text-xs text-[#64748B]">
          <span className="font-semibold text-[#111827]">{property.name}</span>
          <span aria-hidden="true">·</span>
          <span className="font-mono text-[#0F5C52]">
            /{property.slug}/{unit.slug}
          </span>
          <span aria-hidden="true">·</span>
          <span>Isolated Room Concierge (no login required)</span>
        </div>
      </div>

      {/* Hero Split (Desktop 2-col, Mobile stacked) */}
      <section className="grid grid-cols-1 items-stretch gap-5 lg:grid-cols-12">
        <div className="relative overflow-hidden rounded-2xl border border-[#E5E7EB] bg-[#0F172A] lg:col-span-7">
          <ResilientImage
            src={HERO_SUITE_IMAGE}
            alt={`${property.name} ${unit.label}`}
            className="h-64 w-full object-cover sm:h-72 lg:h-full lg:min-h-[300px]"
            fallbackLabel={property.name}
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/35 to-black/10" />
          <div className="absolute inset-x-0 bottom-0 p-5 sm:p-6">
            <p className="text-xs font-medium tracking-wide text-white/80">
              {property.name} · {unit.category} · Checkout {checkoutDisplay}
            </p>
            <h1 className="mt-1 font-display text-2xl font-semibold tracking-tight text-white sm:text-4xl [text-wrap:balance]">
              Welcome to {unit.label}
            </h1>
            <p className="mt-1.5 text-sm text-white/85">
              {active_stay?.guest_first_name
                ? `Enjoy your stay, ${active_stay.guest_first_name}.`
                : property.tagline}
            </p>
          </div>
        </div>

        {/* Right Side: Wi-Fi Access + Folio + Emergency */}
        <div className="flex flex-col justify-between gap-4 rounded-2xl border border-[#E5E7EB] bg-white p-5 lg:col-span-5">
          <div>
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-medium text-[#64748B]">Complimentary Wi-Fi</p>
                <p className="mt-1 font-mono text-sm font-semibold text-[#111827]">{wifiSsid}</p>
                <p className="mt-0.5 font-mono text-xs text-[#475569]">
                  Password: <span className="font-semibold text-[#111827]">{wifiPassword}</span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowWifiQr((v) => !v)}
                className="flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#E5E7EB] px-3 text-xs font-medium text-[#334155] transition-colors hover:bg-[#F8FAFC] whitespace-nowrap shrink-0"
              >
                <QrCode className="h-4 w-4" />
                {showWifiQr ? 'Hide QR' : 'Wi-Fi QR'}
              </button>
            </div>

            {showWifiQr && (
              <div className="mt-4 flex items-center gap-4 rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] p-3">
                <div className="rounded-lg bg-white p-2 border border-[#E5E7EB]">
                  <QRCodeSVG value={wifiQrValue} size={78} />
                </div>
                <p className="text-xs leading-relaxed text-[#475569]">
                  Scan with a friend’s phone camera to join <span className="font-medium text-[#111827]">{wifiSsid}</span> instantly without typing.
                </p>
              </div>
            )}

            <button
              type="button"
              onClick={handleCopyWifi}
              className="mt-4 flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-[#0F5C52] px-4 text-sm font-medium text-white transition-colors hover:bg-[#0B473F]"
            >
              {copiedWifi ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
              {copiedWifi ? 'Password Copied' : 'Copy Wi-Fi Password'}
            </button>
          </div>

          <div className="border-t border-[#E5E7EB] pt-4">
            <div className="flex items-center justify-between text-sm">
              <span className="flex items-center gap-2 text-[#475569]">
                <Receipt className="h-4 w-4 text-[#64748B]" />
                Current Room Tab
              </span>
              <span className="font-mono font-semibold text-[#111827] tabular-nums">
                {formatNaira(unpaidFolio)}
              </span>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2.5">
              <a
                href={`https://wa.me/${property.whatsapp_fallback.replace(/[^\d]/g, '')}?text=${encodeURIComponent(`Hello Reception, I am in ${unit.label} (${property.name}).`)}`}
                target="_blank"
                rel="noreferrer"
                className="flex min-h-[42px] items-center justify-center gap-1.5 rounded-lg border border-[#E5E7EB] px-3 text-xs font-medium text-[#111827] transition-colors hover:bg-[#F8FAFC] whitespace-nowrap"
              >
                <MessageCircle className="h-4 w-4 text-[#15803D]" />
                WhatsApp Desk
              </a>
              <button
                type="button"
                onClick={() => setShowEmergencyConfirm(true)}
                className="flex min-h-[42px] items-center justify-center gap-1.5 rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3 text-xs font-semibold text-[#B91C1C] transition-colors hover:bg-[#FEE2E2] whitespace-nowrap"
              >
                <ShieldAlert className="h-4 w-4" />
                Emergency Help
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Segmented Guest Navigation Tabs */}
      <div className="mt-6 flex items-center gap-1 overflow-x-auto rounded-xl border border-[#E5E7EB] bg-white p-1.5">
        {([
          { id: 'concierge', label: 'Room Services', icon: Sparkles },
          { id: 'dining', label: 'Order Food & Bar', icon: Utensils },
          { id: 'passes', label: 'Gate Passes', icon: KeyRound },
          { id: 'guide', label: 'Info & Checkout', icon: Wifi },
        ] as Array<{ id: GuestTab; label: string; icon: React.FC<{ className?: string }> }>).map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          const count = tab.id === 'dining' ? cartEntries.reduce((s, e) => s + e.qty, 0) : 0;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`flex min-h-[42px] flex-1 items-center justify-center gap-2 rounded-lg px-4 text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                active
                  ? 'bg-[#0F5C52] text-white'
                  : 'text-[#475569] hover:bg-[#F3F4F6] hover:text-[#111827]'
              }`}
            >
              <Icon className="h-4 w-4" />
              <span>{tab.label}</span>
              {count > 0 && (
                <span className={`font-mono text-xs tabular-nums ${active ? 'text-white/90' : 'text-[#0F5C52]'}`}>
                  ({count})
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* TAB 1: CONCIERGE & LIVE TRACKER */}
      {activeTab === 'concierge' && (
        <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="lg:col-span-7">
            <h2 className="font-display text-lg font-semibold text-[#111827]">
              Instant Service Requests
            </h2>
            <p className="mt-0.5 text-sm text-[#64748B]">
              Alerts route straight to the right team — no waiting at reception.
            </p>

            <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
              <button
                type="button"
                disabled={busy}
                onClick={() => triggerQuickRequest('Extra Towels', 'Fresh bath towels requested.')}
                className="flex min-h-[96px] flex-col items-start justify-between rounded-xl border border-[#E5E7EB] bg-white p-4 text-left transition-colors hover:border-[#0F5C52]"
              >
                <Sparkles className="h-5 w-5 text-[#0F5C52]" />
                <div>
                  <div className="text-sm font-semibold text-[#111827]">Extra Towels</div>
                  <div className="text-xs text-[#64748B]">Housekeeping</div>
                </div>
              </button>

              <button
                type="button"
                disabled={busy}
                onClick={() => triggerQuickRequest('Clean Room', 'Guest requested room turnaround.')}
                className="flex min-h-[96px] flex-col items-start justify-between rounded-xl border border-[#E5E7EB] bg-white p-4 text-left transition-colors hover:border-[#0F5C52]"
              >
                <Coffee className="h-5 w-5 text-[#0F5C52]" />
                <div>
                  <div className="text-sm font-semibold text-[#111827]">Clean Room</div>
                  <div className="text-xs text-[#64748B]">Make up room</div>
                </div>
              </button>

              <button
                type="button"
                disabled={busy}
                onClick={() => triggerQuickRequest('Water Refill', 'Complimentary bottled water refill.')}
                className="flex min-h-[96px] flex-col items-start justify-between rounded-xl border border-[#E5E7EB] bg-white p-4 text-left transition-colors hover:border-[#0F5C52]"
              >
                <Droplets className="h-5 w-5 text-[#0F5C52]" />
                <div>
                  <div className="text-sm font-semibold text-[#111827]">Water Refill</div>
                  <div className="text-xs text-[#64748B]">Housekeeping</div>
                </div>
              </button>

              <button
                type="button"
                disabled={busy}
                onClick={toggleDnd}
                className={`flex min-h-[96px] flex-col items-start justify-between rounded-xl border p-4 text-left transition-colors ${
                  unit.is_dnd
                    ? 'border-[#B91C1C] bg-[#FEF2F2]'
                    : 'border-[#E5E7EB] bg-white hover:border-[#B91C1C]'
                }`}
              >
                <BellOff className={`h-5 w-5 ${unit.is_dnd ? 'text-[#B91C1C]' : 'text-[#475569]'}`} />
                <div>
                  <div className={`text-sm font-semibold ${unit.is_dnd ? 'text-[#B91C1C]' : 'text-[#111827]'}`}>
                    {unit.is_dnd ? 'DND Active' : 'Do Not Disturb'}
                  </div>
                  <div className={`text-xs ${unit.is_dnd ? 'text-[#991B1B]' : 'text-[#64748B]'}`}>
                    {unit.is_dnd ? 'Tap to unlock room' : 'Locks cleaner queue'}
                  </div>
                </div>
              </button>

              <button
                type="button"
                disabled={busy}
                onClick={() => setShowIssueModal(true)}
                className="flex min-h-[96px] flex-col items-start justify-between rounded-xl border border-[#E5E7EB] bg-white p-4 text-left transition-colors hover:border-[#B45309]"
              >
                <Wrench className="h-5 w-5 text-[#B45309]" />
                <div>
                  <div className="text-sm font-semibold text-[#111827]">Report Issue</div>
                  <div className="text-xs text-[#64748B]">AC, TV, Light, Bath</div>
                </div>
              </button>

              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  triggerQuickRequest('Late Checkout Request', 'Guest requesting extended checkout time.')
                }
                className="flex min-h-[96px] flex-col items-start justify-between rounded-xl border border-[#E5E7EB] bg-white p-4 text-left transition-colors hover:border-[#0F5C52]"
              >
                <Clock className="h-5 w-5 text-[#0F5C52]" />
                <div>
                  <div className="text-sm font-semibold text-[#111827]">Late Checkout</div>
                  <div className="text-xs text-[#64748B]">Notify Front Desk</div>
                </div>
              </button>
            </div>
          </div>

          {/* Right Column: Live Order & Request Tracker */}
          <div className="lg:col-span-5">
            <h2 className="font-display text-lg font-semibold text-[#111827]">
              Live Room Activity
            </h2>
            <p className="mt-0.5 text-sm text-[#64748B]">
              Real-time status from Kitchen, Bar, and Housekeeping.
            </p>

            <div className="mt-4 space-y-3">
              {unitOrders.length === 0 && unitRequests.length === 0 && (
                <div className="rounded-xl border border-[#E5E7EB] bg-white p-6 text-center text-sm text-[#64748B]">
                  No active requests or orders for {unit.label} yet.
                </div>
              )}

              {unitOrders.slice(0, 4).map((order) => (
                <div
                  key={order.id}
                  className="rounded-xl border border-[#E5E7EB] bg-white p-4"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-semibold text-[#111827]">
                        Order {order.order_number} · {getCombinedOrderStatus(order)}
                      </p>
                      <p className="mt-0.5 text-xs text-[#64748B]">
                        {formatRelativeTime(order.created_at)} · {order.is_paid ? 'Paid' : 'On Room Tab'}
                      </p>
                    </div>
                    <span className="font-mono text-sm font-semibold text-[#111827] tabular-nums">
                      {formatNaira(order.total_amount)}
                    </span>
                  </div>
                  <ul className="mt-2.5 space-y-1 border-t border-[#F1F5F9] pt-2.5 text-xs text-[#334155]">
                    {order.items.map((item) => (
                      <li key={item.id} className="flex items-center justify-between gap-2">
                        <span>
                          {item.quantity}× {item.name}
                        </span>
                        <span className="text-[#64748B] capitalize">
                          {item.station}: {order.station_status[item.station]?.status || 'new'}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}

              {unitRequests.slice(0, 4).map((req) => (
                <div
                  key={req.id}
                  className={`rounded-xl border p-4 ${
                    req.is_emergency ? 'border-[#FECACA] bg-[#FEF2F2]' : 'border-[#E5E7EB] bg-white'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-[#111827]">{req.category}</span>
                    <span
                      className={`text-xs font-medium capitalize ${
                        req.status === 'done'
                          ? 'text-[#15803D]'
                          : req.status === 'in_progress'
                          ? 'text-[#B45309]'
                          : 'text-[#64748B]'
                      }`}
                    >
                      {req.status.replace('_', ' ')}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-[#475569]">
                    {req.target_role} · {formatRelativeTime(req.created_at)}
                    {req.note ? ` · ${req.note}` : ''}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: ORDER FOOD & DRINKS */}
      {activeTab === 'dining' && (
        <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="lg:col-span-8">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="inline-flex rounded-lg border border-[#E5E7EB] bg-white p-1">
                <button
                  type="button"
                  onClick={() => setMenuStation('kitchen')}
                  className={`flex min-h-[38px] items-center gap-1.5 rounded-md px-4 text-sm font-medium transition-colors whitespace-nowrap ${
                    menuStation === 'kitchen'
                      ? 'bg-[#111827] text-white'
                      : 'text-[#475569] hover:text-[#111827]'
                  }`}
                >
                  <Utensils className="h-4 w-4" />
                  Kitchen Menu
                </button>
                <button
                  type="button"
                  onClick={() => setMenuStation('bar')}
                  className={`flex min-h-[38px] items-center gap-1.5 rounded-md px-4 text-sm font-medium transition-colors whitespace-nowrap ${
                    menuStation === 'bar'
                      ? 'bg-[#111827] text-white'
                      : 'text-[#475569] hover:text-[#111827]'
                  }`}
                >
                  <Wine className="h-4 w-4" />
                  Bar & Drinks
                </button>
              </div>
              <p className="text-xs text-[#64748B]">
                Pre-tagged to <span className="font-semibold text-[#111827]">{unit.label}</span> · Auto-splits Kitchen & Bar
              </p>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
              {visibleMenu.map((item) => {
                const img = getMenuImage(item);
                const qty = cart[item.id] || 0;
                return (
                  <article
                    key={item.id}
                    className={`flex flex-col overflow-hidden rounded-xl border border-[#E5E7EB] bg-white ${
                      !item.is_available ? 'opacity-65' : ''
                    }`}
                  >
                    {img && (
                      <div className="relative h-40 w-full overflow-hidden bg-[#F1F5F9]">
                        <ResilientImage
                          src={img}
                          alt={item.name}
                          className="h-full w-full object-cover"
                          fallbackLabel={item.name}
                        />
                        {!item.is_available && (
                          <div className="absolute inset-0 flex items-center justify-center bg-black/55 text-xs font-semibold tracking-wide text-white">
                            Sold Out
                          </div>
                        )}
                      </div>
                    )}
                    <div className="flex flex-1 flex-col justify-between p-4">
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <h3 className="text-sm font-semibold text-[#111827]">{item.name}</h3>
                          <span className="font-mono text-sm font-semibold text-[#0F5C52] tabular-nums whitespace-nowrap">
                            {formatNaira(item.price)}
                          </span>
                        </div>
                        <p className="mt-1 text-xs text-[#64748B]">
                          {item.category} · ~{item.prep_minutes} min
                          {!item.is_available ? ' · Currently Sold Out' : ''}
                        </p>
                        <p className="mt-2 text-xs leading-relaxed text-[#475569]">
                          {item.description}
                        </p>
                      </div>

                      <div className="mt-4 flex items-center justify-end">
                        {!item.is_available ? (
                          <span className="text-xs font-medium text-[#B91C1C]">Unavailable</span>
                        ) : qty === 0 ? (
                          <button
                            type="button"
                            onClick={() => updateQty(item.id, 1)}
                            className="flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#0F5C52] px-4 text-xs font-semibold text-[#0F5C52] transition-colors hover:bg-[#0F5C52] hover:text-white"
                          >
                            <Plus className="h-3.5 w-3.5" />
                            Add
                          </button>
                        ) : (
                          <div className="flex items-center gap-2 rounded-lg border border-[#0F5C52] bg-[#EBF4F2] p-1">
                            <button
                              type="button"
                              onClick={() => updateQty(item.id, -1)}
                              className="flex h-8 w-8 items-center justify-center rounded-md bg-white text-[#111827] hover:bg-[#F1F5F9]"
                              aria-label="Decrease quantity"
                            >
                              <Minus className="h-3.5 w-3.5" />
                            </button>
                            <span className="min-w-[20px] text-center font-mono text-sm font-semibold text-[#111827] tabular-nums">
                              {qty}
                            </span>
                            <button
                              type="button"
                              onClick={() => updateQty(item.id, 1)}
                              className="flex h-8 w-8 items-center justify-center rounded-md bg-[#0F5C52] text-white hover:bg-[#0B473F]"
                              aria-label="Increase quantity"
                            >
                              <Plus className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          </div>

          {/* Order Tray */}
          <div className="lg:col-span-4">
            <div className="sticky top-20 rounded-xl border border-[#E5E7EB] bg-white p-5">
              <h3 className="font-display text-base font-semibold text-[#111827]">
                Your {unit.label} Order
              </h3>
              <p className="mt-0.5 text-xs text-[#64748B]">
                Added to your room folio automatically.
              </p>

              {cartEntries.length === 0 ? (
                <p className="mt-6 border-t border-[#F1F5F9] pt-6 text-center text-sm text-[#64748B]">
                  Select items from Kitchen or Bar to start your order.
                </p>
              ) : (
                <>
                  <ul className="mt-4 divide-y divide-[#F1F5F9] border-t border-[#F1F5F9]">
                    {cartEntries.map(({ item, qty }) => (
                      <li key={item.id} className="flex items-center justify-between gap-3 py-3 text-sm">
                        <div className="min-w-0">
                          <p className="truncate font-medium text-[#111827]">
                            {qty}× {item.name}
                          </p>
                          <p className="text-xs capitalize text-[#64748B]">{item.station}</p>
                        </div>
                        <span className="font-mono text-xs font-semibold text-[#111827] tabular-nums">
                          {formatNaira(item.price * qty)}
                        </span>
                      </li>
                    ))}
                  </ul>

                  {hasBothStations && (
                    <p className="mt-2 rounded-lg bg-[#EBF4F2] px-3 py-2 text-xs text-[#0F5C52]">
                      Combined order: food routes to Kitchen KDS and drinks route to Bar automatically.
                    </p>
                  )}

                  <label className="mt-4 block text-xs font-medium text-[#475569]">
                    Kitchen / Bar Notes
                    <textarea
                      value={orderNote}
                      onChange={(e) => setOrderNote(e.target.value)}
                      rows={2}
                      placeholder="e.g., No pepper, extra ice, leave at door"
                      className="mt-1.5 w-full rounded-lg border border-[#D1D5DB] px-3 py-2 text-sm text-[#111827] focus:border-[#0F5C52] focus:outline-none"
                    />
                  </label>

                  <div className="mt-4 flex items-center justify-between border-t border-[#E5E7EB] pt-4 text-sm font-semibold text-[#111827]">
                    <span>Total</span>
                    <span className="font-mono text-base tabular-nums">{formatNaira(cartTotal)}</span>
                  </div>

                  <button
                    type="button"
                    disabled={busy}
                    onClick={handlePlaceOrder}
                    className="mt-4 flex min-h-[46px] w-full items-center justify-center rounded-xl bg-[#0F5C52] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#0B473F] disabled:opacity-50"
                  >
                    Send Order to {unit.label}
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: VISITOR & DELIVERY GATE PASSES */}
      {activeTab === 'passes' && (
        <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-12">
          <form
            onSubmit={handleCreatePass}
            className="rounded-xl border border-[#E5E7EB] bg-white p-5 lg:col-span-5"
          >
            <h2 className="font-display text-lg font-semibold text-[#111827]">
              Create Visitor / Delivery Pass
            </h2>
            <p className="mt-1 text-sm text-[#64748B]">
              Security sees your 4-digit PIN and QR immediately at the gate.
            </p>

            <div className="mt-4 space-y-3">
              <label className="block text-xs font-medium text-[#475569]">
                Visitor or Rider Name
                <input
                  required
                  value={visitorName}
                  onChange={(e) => setVisitorName(e.target.value)}
                  placeholder="e.g., Bolt Rider — Kunle"
                  className="mt-1 h-11 w-full rounded-lg border border-[#D1D5DB] px-3 text-sm text-[#111827] focus:border-[#0F5C52] focus:outline-none"
                />
              </label>

              <div className="grid grid-cols-2 gap-3">
                <label className="block text-xs font-medium text-[#475569]">
                  Pass Type
                  <select
                    value={visitorType}
                    onChange={(e) => setVisitorType(e.target.value as VisitorPass['visitor_type'])}
                    className="mt-1 h-11 w-full rounded-lg border border-[#D1D5DB] bg-white px-3 text-sm text-[#111827] focus:border-[#0F5C52] focus:outline-none"
                  >
                    <option value="guest">Visitor / Guest</option>
                    <option value="delivery">Delivery / Bolt</option>
                    <option value="contractor">Service / Driver</option>
                  </select>
                </label>

                <label className="block text-xs font-medium text-[#475569]">
                  Phone (Optional)
                  <input
                    value={visitorPhone}
                    onChange={(e) => setVisitorPhone(e.target.value)}
                    placeholder="080..."
                    className="mt-1 h-11 w-full rounded-lg border border-[#D1D5DB] px-3 text-sm text-[#111827] focus:border-[#0F5C52] focus:outline-none"
                  />
                </label>
              </div>

              <button
                type="submit"
                disabled={busy}
                className="mt-2 flex min-h-[46px] w-full items-center justify-center rounded-xl bg-[#0F5C52] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#0B473F]"
              >
                Generate 4-Digit Gate Pass
              </button>
            </div>
          </form>

          <div className="space-y-3 lg:col-span-7">
            <h2 className="font-display text-lg font-semibold text-[#111827]">
              Active Passes for {unit.label}
            </h2>
            {unitPasses.length === 0 ? (
              <div className="rounded-xl border border-[#E5E7EB] bg-white p-6 text-center text-sm text-[#64748B]">
                No gate passes generated yet.
              </div>
            ) : (
              unitPasses.map((pass) => (
                <div
                  key={pass.id}
                  className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#E5E7EB] bg-white p-4"
                >
                  <div className="flex items-center gap-4">
                    <div className="rounded-lg border border-[#E5E7EB] bg-white p-2">
                      <QRCodeSVG
                        value={`KORASTAY-PASS:${property.slug}:${unit.slug}:${pass.code}`}
                        size={68}
                      />
                    </div>
                    <div>
                      <p className="font-mono text-2xl font-bold tracking-widest text-[#0F5C52] tabular-nums">
                        {pass.code}
                      </p>
                      <p className="text-sm font-semibold text-[#111827]">{pass.visitor_name}</p>
                      <p className="text-xs text-[#64748B]">
                        {pass.visitor_type} · Status:{' '}
                        <span className="font-semibold capitalize text-[#111827]">{pass.status}</span> · Expires {formatClock(pass.expires_at)}
                      </p>
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* TAB 4: HOTEL INFO, LOCAL GUIDE & FEEDBACK */}
      {activeTab === 'guide' && (
        <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-7">
            <h2 className="font-display text-lg font-semibold text-[#111827]">
              {property.type === 'shortlet' ? 'Apartment Guide & Power Rules' : 'Hotel Guide & Essentials'}
            </h2>
            <div className="divide-y divide-[#E5E7EB] rounded-xl border border-[#E5E7EB] bg-white">
              {property.guide_blocks.map((block, idx) => (
                <div key={idx} className="p-5">
                  <h3 className="text-sm font-semibold text-[#111827]">{block.title}</h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-[#475569]">{block.body}</p>
                </div>
              ))}
            </div>
          </div>

          <div className="space-y-4 lg:col-span-5">
            <div className="rounded-xl border border-[#E5E7EB] bg-white p-5">
              <h3 className="font-display text-base font-semibold text-[#111827]">
                Need the Front Desk?
              </h3>
              <p className="mt-1 text-sm text-[#64748B]">
                Direct contact for {property.name}, {property.location}.
              </p>
              <div className="mt-4 space-y-2.5">
                <a
                  href={`tel:${property.phone_number.replace(/\s+/g, '')}`}
                  className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg border border-[#E5E7EB] text-sm font-medium text-[#111827] hover:bg-[#F8FAFC]"
                >
                  <Phone className="h-4 w-4" />
                  Call {property.phone_number}
                </a>
                <a
                  href={property.google_review_url}
                  target="_blank"
                  rel="noreferrer"
                  className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-[#0F5C52] text-sm font-medium text-white hover:bg-[#0B473F]"
                >
                  <ExternalLink className="h-4 w-4" />
                  Leave a Google Review
                </a>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Report Issue Modal */}
      {showIssueModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={handleSubmitIssue}
            className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-semibold text-[#111827]">
                Report Room Issue
              </h3>
              <button
                type="button"
                onClick={() => setShowIssueModal(false)}
                className="rounded-lg p-1.5 text-[#64748B] hover:bg-[#F1F5F9]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <p className="mt-1 text-sm text-[#64748B]">
              Ticket goes straight to Maintenance for {unit.label}.
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              {ISSUE_CATEGORIES.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setIssueCategory(cat)}
                  className={`min-h-[38px] rounded-lg border px-3 text-xs font-medium transition-colors ${
                    issueCategory === cat
                      ? 'border-[#0F5C52] bg-[#0F5C52] text-white'
                      : 'border-[#E5E7EB] bg-white text-[#334155] hover:bg-[#F8FAFC]'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
            <textarea
              value={issueNote}
              onChange={(e) => setIssueNote(e.target.value)}
              rows={3}
              placeholder="Briefly describe the fault..."
              className="mt-4 w-full rounded-lg border border-[#D1D5DB] p-3 text-sm text-[#111827] focus:border-[#0F5C52] focus:outline-none"
            />
            <div className="mt-4 flex gap-3">
              <button
                type="button"
                onClick={() => setShowIssueModal(false)}
                className="flex-1 min-h-[44px] rounded-lg border border-[#E5E7EB] text-sm font-medium text-[#334155]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="flex-1 min-h-[44px] rounded-lg bg-[#0F5C52] text-sm font-semibold text-white hover:bg-[#0B473F]"
              >
                Send to Maintenance
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Emergency Confirm Modal */}
      {showEmergencyConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-xl">
            <div className="flex items-center gap-3 text-[#B91C1C]">
              <AlertTriangle className="h-6 w-6 shrink-0" />
              <h3 className="font-display text-lg font-semibold">Trigger Emergency Alert?</h3>
            </div>
            <p className="mt-2 text-sm text-[#475569]">
              This immediately triggers a flashing siren alert on the Security Gate and Reception dashboards for <strong className="text-[#111827]">{unit.label}</strong>.
            </p>
            <div className="mt-5 flex gap-3">
              <button
                type="button"
                onClick={() => setShowEmergencyConfirm(false)}
                className="flex-1 min-h-[44px] rounded-lg border border-[#E5E7EB] text-sm font-medium text-[#334155]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={handleEmergencyAlert}
                className="flex-1 min-h-[44px] rounded-lg bg-[#B91C1C] text-sm font-semibold text-white hover:bg-[#991B1B]"
              >
                Send Alert Now
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
