import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  Building2,
  Check,
  CheckCircle2,
  ClipboardList,
  Cpu,
  Globe,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Utensils,
  Wine,
  Wrench,
} from 'lucide-react';
import type { Plan, PublicPropertyDirectoryItem, TenantModuleKey } from '../shared/types.ts';
import {
  formatNaira,
  HERO_SUITE_IMAGE,
  MENU_IMAGE_MAP,
} from '../lib/format.ts';
import { ResilientImage } from './ui/ResilientImage.tsx';

interface LandingPageProps {
  properties: PublicPropertyDirectoryItem[];
  plans: Plan[];
  onNavigate: (path: string) => void;
}

const PORTALS = [
  { path: '/desk', label: 'Reception Desk', desc: 'Room grid, check-in/out & folios', role: 'Reception', icon: Building2 },
  { path: '/kitchen', label: 'Kitchen KDS', desc: 'Food-only tickets & Quick 86', role: 'Kitchen', icon: Utensils },
  { path: '/bar', label: 'Bar Queue', desc: 'Drinks, bottles & split sync', role: 'Bar', icon: Wine },
  { path: '/housekeeping', label: 'Housekeeping', desc: 'Clean queue & DND locks', role: 'Housekeeping', icon: Sparkles },
  { path: '/security', label: 'Security & Gate', desc: '4-digit PINs, panic & RFID log', role: 'Security', icon: ShieldCheck },
  { path: '/maintenance', label: 'Maintenance', desc: 'Fault tickets & room release', role: 'Maintenance', icon: Wrench },
  { path: '/admin', label: 'Owner Admin', desc: 'Wi-Fi, CMS, QR sheets & staff', role: 'Owner', icon: ClipboardList },
];

const MODULE_LABELS: Record<TenantModuleKey, string> = {
  guest: 'Guest NFC Room Concierge',
  desk: 'Reception Front Desk & Folios',
  kitchen: 'Kitchen Display System (KDS)',
  bar: 'Bar & Bottle Service Queue',
  housekeeping: 'Housekeeping Mobile Queue & DND',
  security: 'Security Gate Passes & Panic Alerts',
  maintenance: 'Maintenance & Facility Tickets',
  website: 'Public Tenant Website & CMS',
  hardware: 'ESP32 / RFID Hardware Webhooks',
};

const SUPER_ADMIN_TAP_TARGET = 8;
const TAP_RESET_MS = 2500;

export function LandingPage({ properties, plans, onNavigate }: LandingPageProps) {
  const tapCountRef = useRef(0);
  const resetTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Onboarding / Demo request form state
  const [selectedPlanId, setSelectedPlanId] = useState<string>('');
  const [contactName, setContactName] = useState('');
  const [propertyName, setPropertyName] = useState('');
  const [propertyType, setPropertyType] = useState<'hotel' | 'shortlet'>('hotel');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [unitCount, setUnitCount] = useState('16');
  const [formError, setFormError] = useState<string | null>(null);
  const [submittedRef, setSubmittedRef] = useState<string | null>(null);

  useEffect(() => {
    if (!selectedPlanId && plans.length > 0) {
      setSelectedPlanId(plans[1]?.id ?? plans[0].id);
    }
  }, [plans, selectedPlanId]);

  useEffect(() => {
    return () => {
      if (resetTimerRef.current) clearTimeout(resetTimerRef.current);
    };
  }, []);

  function handleLogoTap() {
    tapCountRef.current += 1;
    if (resetTimerRef.current) clearTimeout(resetTimerRef.current);

    if (tapCountRef.current >= SUPER_ADMIN_TAP_TARGET) {
      tapCountRef.current = 0;
      onNavigate('/super-admin');
      return;
    }

    resetTimerRef.current = setTimeout(() => {
      tapCountRef.current = 0;
    }, TAP_RESET_MS);
  }

  function handlePickPlan(planId: string) {
    setSelectedPlanId(planId);
    setSubmittedRef(null);
    const el = document.getElementById('contact');
    if (el) el.scrollIntoView({ behavior: 'smooth' });
  }

  function handleSubmitInquiry(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);

    const trimmedEmail = email.trim();
    const trimmedPhone = phone.trim();
    const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail);
    const phoneDigits = trimmedPhone.replace(/[^\d]/g, '');

    if (!contactName.trim() || !propertyName.trim()) {
      setFormError('Enter your name and property name.');
      return;
    }
    if (!emailOk) {
      setFormError('Enter a valid work email address.');
      return;
    }
    if (phoneDigits.length < 7) {
      setFormError('Enter a valid phone or WhatsApp number.');
      return;
    }

    const refCode = `KS-${Date.now().toString(36).slice(-5).toUpperCase()}`;
    setSubmittedRef(refCode);
  }

  const firstProperty = properties[0];
  const firstUnit = firstProperty?.sample_units[0];
  const selectedPlan = plans.find((p) => p.id === selectedPlanId);

  const mailtoHref = submittedRef
    ? `mailto:hello@korastay.ng?subject=${encodeURIComponent(
        `KoraStay Demo Request (${submittedRef}) - ${propertyName.trim()}`
      )}&body=${encodeURIComponent(
        `Name: ${contactName.trim()}\nProperty: ${propertyName.trim()} (${propertyType})\nUnits: ${unitCount}\nPlan: ${
          selectedPlan?.name ?? 'Custom'
        }\nPhone: ${phone.trim()}\nEmail: ${email.trim()}`
      )}`
    : '#';

  return (
    <div className="min-h-screen bg-[#F6F7F8] text-[#111827]">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-40 border-b border-[#E5E7EB] bg-white/95 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-8 px-4 sm:px-6 lg:px-8">
          <button
            type="button"
            onClick={handleLogoTap}
            className="select-none cursor-default font-display text-lg font-bold tracking-tight text-[#0F5C52] whitespace-nowrap shrink-0"
          >
            KoraStay
          </button>

          <nav className="hidden items-center gap-7 text-sm font-medium text-[#475569] md:flex">
            <a href="#platform" className="transition-colors hover:text-[#111827] whitespace-nowrap shrink-0">
              Platform
            </a>
            <a href="#demos" className="transition-colors hover:text-[#111827] whitespace-nowrap shrink-0">
              Live Demos
            </a>
            <a href="#pricing" className="transition-colors hover:text-[#111827] whitespace-nowrap shrink-0">
              Pricing
            </a>
            <a href="#contact" className="transition-colors hover:text-[#111827] whitespace-nowrap shrink-0">
              Contact
            </a>
          </nav>

          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('/login')}
              className="min-h-[40px] rounded-lg bg-[#0F5C52] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#0B473F] whitespace-nowrap shrink-0"
            >
              Staff Sign In
            </button>
          </div>
        </div>
      </header>

      <main>
        {/* 1. HERO PROPOSITION */}
        <section className="border-b border-[#E5E7EB] bg-white">
          <div className="mx-auto max-w-7xl px-4 pb-16 pt-12 sm:px-6 lg:px-8 lg:pb-20 lg:pt-16">
            <div className="grid grid-cols-1 items-stretch gap-10 lg:grid-cols-12">
              <div className="flex flex-col justify-center lg:col-span-6">
                <p className="text-xs font-medium text-[#0F5C52]">
                  Multi-tenant Hospitality OS · Hotels & Shortlet Agencies
                </p>
                <h1
                  className="mt-4 font-display font-semibold tracking-tight text-[#111827] [text-wrap:balance]"
                  style={{ fontSize: 'clamp(2.25rem, 4vw, 3.5rem)', lineHeight: 1.08 }}
                >
                  Run every room, kitchen, and gate from one live operating system.
                </h1>
                <p className="mt-5 max-w-xl text-base leading-relaxed text-[#475569]">
                  Mount an NFC welcome card in each room so guests get Wi-Fi, request housekeeping, order food, and issue visitor PINs without downloading an app. Every department works from its own dedicated dashboard with live updates.
                </p>
                <div className="mt-8 flex flex-wrap items-center gap-3">
                  <a
                    href="#contact"
                    className="flex min-h-[46px] items-center gap-2 rounded-xl bg-[#0F5C52] px-6 text-sm font-semibold text-white transition-colors hover:bg-[#0B473F] whitespace-nowrap"
                  >
                    Request a Demo
                    <ArrowRight className="h-4 w-4" />
                  </a>
                  {firstProperty && firstUnit && (
                    <button
                      type="button"
                      onClick={() => onNavigate(`/${firstProperty.slug}/${firstUnit.slug}`)}
                      className="flex min-h-[46px] items-center gap-2 rounded-xl border border-[#D1D5DB] bg-white px-5 text-sm font-semibold text-[#111827] transition-colors hover:bg-[#F8FAFC] whitespace-nowrap"
                    >
                      <Smartphone className="h-4 w-4 text-[#0F5C52]" />
                      Try Live Room Card
                    </button>
                  )}
                </div>
              </div>

              <div className="overflow-hidden rounded-2xl border border-[#E5E7EB] bg-[#0F172A] lg:col-span-6">
                <ResilientImage
                  src={HERO_SUITE_IMAGE}
                  alt="Boutique hotel suite running KoraStay NFC guest concierge"
                  className="h-72 w-full object-cover lg:h-full lg:min-h-[420px]"
                  fallbackLabel="KoraStay Hospitality OS"
                />
              </div>
            </div>

            {/* Full-Width Key Operational Facts Strip */}
            <div className="mt-14 grid grid-cols-2 gap-6 border-t border-[#E5E7EB] pt-10 lg:grid-cols-4">
              <div>
                <p className="font-mono text-2xl font-semibold text-[#111827] tabular-nums sm:text-3xl">
                  8 Roles
                </p>
                <p className="mt-1 text-xs leading-relaxed text-[#64748B]">
                  Separate dashboards for Guest, Desk, Kitchen, Bar, Housekeeping, Security, Maintenance, and Owner.
                </p>
              </div>
              <div>
                <p className="font-mono text-2xl font-semibold text-[#111827] tabular-nums sm:text-3xl">
                  0 Apps
                </p>
                <p className="mt-1 text-xs leading-relaxed text-[#64748B]">
                  Guests tap an NTAG213 card or scan the backup QR code straight from any phone browser.
                </p>
              </div>
              <div>
                <p className="font-mono text-2xl font-semibold text-[#111827] tabular-nums sm:text-3xl">
                  1-Tap CMS
                </p>
                <p className="mt-1 text-xs leading-relaxed text-[#64748B]">
                  Every property receives a public website slug synced live with room availability and dining menus.
                </p>
              </div>
              <div>
                <p className="font-mono text-2xl font-semibold text-[#111827] tabular-nums sm:text-3xl">
                  ESP32 Ready
                </p>
                <p className="mt-1 text-xs leading-relaxed text-[#64748B]">
                  Start lean with NFC cards today, then connect RFID door readers and energy relays later.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* 2. ASYMMETRIC CAPABILITIES BENTO */}
        <section id="platform" className="mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <p className="text-xs font-medium text-[#0F5C52]">How KoraStay Works</p>
            <h2 className="mt-2 font-display text-2xl font-semibold tracking-tight text-[#111827] sm:text-4xl [text-wrap:balance]">
              Stop routing every towel, drink, and fault through reception.
            </h2>
            <p className="mt-3 text-base leading-relaxed text-[#475569]">
              Requests go straight to the staff member who handles them, with sound alerts and strict tenant isolation per property.
            </p>
          </div>

          <div className="mt-12 grid grid-cols-1 gap-5 lg:grid-cols-12">
            {/* Marquee Card 01 (Wide) */}
            <div className="flex flex-col justify-between overflow-hidden rounded-2xl border border-[#E5E7EB] bg-white lg:col-span-7">
              <div className="p-7">
                <p className="text-xs font-medium text-[#64748B]">01. Guest Concierge</p>
                <h3 className="mt-2 font-display text-2xl font-semibold text-[#111827]">
                  One tap on the bedside card opens only their room.
                </h3>
                <p className="mt-2 max-w-xl text-sm leading-relaxed text-[#475569]">
                  Guests copy the Wi-Fi password, view house rules or inverter guides, toggle Do Not Disturb, order food and drinks, generate 4-digit gate PINs, or trigger a security panic alert — all scoped strictly to their room URL.
                </p>
              </div>
              <div className="grid grid-cols-2 gap-px border-t border-[#E5E7EB] bg-[#E5E7EB]">
                <div className="relative h-44 bg-[#0F172A]">
                  <ResilientImage
                    src={MENU_IMAGE_MAP.jollof}
                    alt="In-room kitchen order preview"
                    className="h-full w-full object-cover"
                    fallbackLabel="Kitchen Orders"
                  />
                </div>
                <div className="relative h-44 bg-[#0F172A]">
                  <ResilientImage
                    src={MENU_IMAGE_MAP.cocktail}
                    alt="In-room bar cocktail preview"
                    className="h-full w-full object-cover"
                    fallbackLabel="Bar Orders"
                  />
                </div>
              </div>
            </div>

            {/* Marquee Card 02 (Dark KDS Contrast Surface) */}
            <div className="flex flex-col justify-between rounded-2xl bg-[#0B1220] p-7 text-white lg:col-span-5">
              <div>
                <p className="text-xs font-medium text-[#99F6E4]">02. Split-Order Fulfillment</p>
                <h3 className="mt-2 font-display text-2xl font-semibold tracking-tight text-white">
                  Automatic Kitchen and Bar ticket splitting.
                </h3>
                <p className="mt-3 text-sm leading-relaxed text-[#CBD5E1]">
                  When Room 204 orders Jollof Rice and two cocktails in one checkout, the Kitchen screen receives only the food and the Bar screen receives only the drinks — while the Guest and Front Desk track one combined folio.
                </p>
              </div>

              <div className="mt-8 space-y-2.5 border-t border-white/10 pt-5 text-xs">
                <div className="flex items-center justify-between text-[#E2E8F0]">
                  <span>Room 204 · Smoky Jollof & Chicken</span>
                  <span className="font-mono text-[#99F6E4]">Kitchen</span>
                </div>
                <div className="flex items-center justify-between text-[#E2E8F0]">
                  <span>Room 204 · 2× Chapman Spritz</span>
                  <span className="font-mono text-[#FDE68A]">Bar</span>
                </div>
                <div className="flex items-center justify-between text-[#94A3B8]">
                  <span>Quick 86 toggle updates guest menus live</span>
                  <span className="font-mono">Instant</span>
                </div>
              </div>
            </div>

            {/* Capability 03 */}
            <div className="rounded-2xl border border-[#E5E7EB] bg-white p-6 lg:col-span-4">
              <p className="text-xs font-medium text-[#64748B]">03. Rooms & Housekeeping</p>
              <h3 className="mt-2 font-display text-lg font-semibold text-[#111827]">
                Live room grid with Do Not Disturb locks.
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-[#475569]">
                Reception assigns guests, tracks unpaid room tabs, and sees turnover status instantly. Cleaners work from a mobile queue that locks DND rooms so nobody knocks by mistake.
              </p>
            </div>

            {/* Capability 04 */}
            <div className="rounded-2xl border border-[#E5E7EB] bg-white p-6 lg:col-span-4">
              <p className="text-xs font-medium text-[#64748B]">04. Gate & Hardware Layer</p>
              <h3 className="mt-2 font-display text-lg font-semibold text-[#111827]">
                Visitor PIN passes and ESP32 RFID logs.
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-[#475569]">
                Verify delivery riders and guests with expiring 4-digit codes, respond to flashing emergency room alerts, and ingest signed door-reader and power-relay webhooks when you add hardware.
              </p>
            </div>

            {/* Capability 05 */}
            <div className="rounded-2xl border border-[#E5E7EB] bg-white p-6 lg:col-span-4">
              <p className="text-xs font-medium text-[#64748B]">05. Brand Website & CMS</p>
              <h3 className="mt-2 font-display text-lg font-semibold text-[#111827]">
                A direct-booking landing page for every tenant.
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-[#475569]">
                Edit headlines, room highlights, check-in details, and Instagram or booking links inside Owner Admin. Changes publish straight to each property’s dedicated URL slug.
              </p>
            </div>
          </div>
        </section>

        {/* 3. LIVE DEMOS (Proof Adjacent to Capabilities) */}
        <section id="demos" className="border-y border-[#E5E7EB] bg-white py-20">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div className="max-w-2xl">
                <p className="text-xs font-medium text-[#0F5C52]">Interactive Preview</p>
                <h2 className="mt-2 font-display text-2xl font-semibold tracking-tight text-[#111827] sm:text-3xl">
                  Explore live tenant sites and room cards.
                </h2>
                <p className="mt-2 text-sm text-[#475569]">
                  Every guest URL is isolated server-side to a single room. Open a tenant website or jump directly into a bedside NFC card.
                </p>
              </div>
            </div>

            <div className="mt-8 grid grid-cols-1 gap-5 md:grid-cols-2">
              {properties.map((prop) => (
                <div
                  key={prop.id}
                  className="flex flex-col justify-between rounded-2xl border border-[#E5E7EB] bg-[#F8FAFC] p-6"
                >
                  <div>
                    <p className="text-xs text-[#64748B]">
                      {prop.type === 'hotel' ? 'Boutique Hotel' : 'Shortlet Agency'} · {prop.location} · {prop.plan_name}
                    </p>
                    <h3 className="mt-1.5 font-display text-xl font-semibold text-[#111827]">
                      {prop.name}
                    </h3>
                    <p className="mt-1.5 text-sm leading-relaxed text-[#475569]">{prop.tagline}</p>
                  </div>

                  <div className="mt-5 flex flex-wrap gap-2.5 border-t border-[#E5E7EB] pt-5">
                    {prop.is_website_published && (
                      <button
                        type="button"
                        onClick={() => onNavigate(`/${prop.slug}`)}
                        className="flex min-h-[40px] items-center gap-2 rounded-lg bg-[#0F5C52] px-4 text-xs font-semibold text-white transition-colors hover:bg-[#0B473F] whitespace-nowrap"
                      >
                        <Globe className="h-3.5 w-3.5" />
                        Website /{prop.slug}
                      </button>
                    )}
                    {prop.sample_units.map((u) => (
                      <button
                        key={u.slug}
                        type="button"
                        onClick={() => onNavigate(`/${prop.slug}/${u.slug}`)}
                        className="flex min-h-[40px] items-center gap-2 rounded-lg border border-[#D1D5DB] bg-white px-3.5 text-xs font-semibold text-[#111827] transition-colors hover:border-[#0F5C52] hover:text-[#0F5C52] whitespace-nowrap"
                      >
                        <span className="font-mono">/{prop.slug}/{u.slug}</span>
                        <ArrowRight className="h-3.5 w-3.5" />
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>

            {/* Clean Department Portals Directory */}
            <div className="mt-12 border-t border-[#E5E7EB] pt-10">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h3 className="font-display text-base font-semibold text-[#111827]">
                  Dedicated Staff Dashboards (Sign-In Required)
                </h3>
                <p className="text-xs text-[#64748B]">
                  Strictly role-gated on the server — staff only access their own department.
                </p>
              </div>
              <div className="mt-5 grid grid-cols-1 gap-x-8 gap-y-1 sm:grid-cols-2 lg:grid-cols-4">
                {PORTALS.map((portal) => {
                  const Icon = portal.icon;
                  return (
                    <button
                      key={portal.path}
                      type="button"
                      onClick={() => onNavigate(portal.path)}
                      className="flex items-start justify-between gap-3 border-b border-[#F1F5F9] py-3.5 text-left transition-colors hover:border-[#0F5C52]"
                    >
                      <div className="flex items-start gap-2.5 min-w-0">
                        <Icon className="mt-0.5 h-4 w-4 shrink-0 text-[#0F5C52]" />
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-[#111827]">
                            {portal.label}
                          </p>
                          <p className="truncate text-xs text-[#64748B]">{portal.desc}</p>
                        </div>
                      </div>
                      <ArrowRight className="mt-1 h-3.5 w-3.5 shrink-0 text-[#94A3B8]" />
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </section>

        {/* 4. PRICING PLANS (Synced Live From Backend Plans) */}
        <section id="pricing" className="mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:px-8">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="max-w-2xl">
              <p className="text-xs font-medium text-[#0F5C52]">Simple Per-Property Pricing</p>
              <h2 className="mt-2 font-display text-2xl font-semibold tracking-tight text-[#111827] sm:text-3xl">
                Start with NFC welcome cards. Add departments as you grow.
              </h2>
            </div>
            <p className="text-xs text-[#64748B]">
              No per-seat staff fees · Cancel or upgrade anytime
            </p>
          </div>

          {plans.length === 0 ? (
            <p className="mt-10 text-sm text-[#64748B]">Loading current plans…</p>
          ) : (
            <div className="mt-10 grid grid-cols-1 gap-6 lg:grid-cols-3">
              {plans.map((plan, idx) => {
                const isHighlighted = idx === 1;
                return (
                  <div
                    key={plan.id}
                    className={`flex flex-col justify-between rounded-2xl border p-7 ${
                      isHighlighted
                        ? 'border-[#0F5C52] bg-white'
                        : 'border-[#E5E7EB] bg-white'
                    }`}
                  >
                    <div>
                      <div className="flex items-baseline justify-between gap-2">
                        <h3 className="font-display text-xl font-semibold text-[#111827]">
                          {plan.name}
                        </h3>
                        {isHighlighted && (
                          <span className="text-xs font-semibold text-[#0F5C52] whitespace-nowrap">
                            Most Popular
                          </span>
                        )}
                      </div>
                      <p className="mt-2 text-sm leading-relaxed text-[#475569]">
                        {plan.description}
                      </p>

                      <div className="mt-6 flex items-baseline gap-1 border-b border-[#F1F5F9] pb-6">
                        <span className="font-mono text-3xl font-semibold text-[#111827] tabular-nums">
                          {formatNaira(plan.monthly_price)}
                        </span>
                        <span className="text-xs text-[#64748B]">
                          / month · up to {plan.max_units} units
                        </span>
                      </div>

                      <ul className="mt-6 space-y-2.5 text-sm text-[#334155]">
                        {plan.enabled_modules.map((mod) => (
                          <li key={mod} className="flex items-start gap-2.5">
                            <Check className="mt-0.5 h-4 w-4 shrink-0 text-[#0F5C52]" />
                            <span>{MODULE_LABELS[mod]}</span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    <button
                      type="button"
                      onClick={() => handlePickPlan(plan.id)}
                      className={`mt-8 flex min-h-[44px] w-full items-center justify-center rounded-xl text-sm font-semibold transition-colors whitespace-nowrap ${
                        isHighlighted
                          ? 'bg-[#0F5C52] text-white hover:bg-[#0B473F]'
                          : 'border border-[#D1D5DB] bg-white text-[#111827] hover:bg-[#F8FAFC]'
                      }`}
                    >
                      Select {plan.name}
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          <div className="mt-8 flex items-center gap-2.5 text-xs text-[#64748B]">
            <Cpu className="h-4 w-4 shrink-0 text-[#0F5C52]" />
            <span>
              Optional ESP32 + RFID door readers and energy-saver relays plug into the same account later with zero database changes.
            </span>
          </div>
        </section>

        {/* 5. LEAD CAPTURE / ONBOARDING FORM */}
        <section id="contact" className="border-t border-[#E5E7EB] bg-white py-20">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className="grid grid-cols-1 gap-12 lg:grid-cols-12">
              <div className="lg:col-span-5">
                <p className="text-xs font-medium text-[#0F5C52]">Onboarding & Walkthrough</p>
                <h2 className="mt-2 font-display text-2xl font-semibold tracking-tight text-[#111827] sm:text-3xl [text-wrap:balance]">
                  Get your property live in under a day.
                </h2>
                <p className="mt-3 text-sm leading-relaxed text-[#475569]">
                  Tell us about your hotel or shortlet portfolio. We configure your tenant slug, room cards, and Owner account so your staff can start immediately.
                </p>

                <ol className="mt-8 space-y-5 border-t border-[#E5E7EB] pt-6 text-sm">
                  <li>
                    <p className="font-semibold text-[#111827]">01. Configure property & public slug</p>
                    <p className="mt-0.5 text-xs text-[#64748B]">
                      Set your Wi-Fi credentials, room categories, kitchen/bar menus, and website CMS.
                    </p>
                  </li>
                  <li>
                    <p className="font-semibold text-[#111827]">02. Print backup QR sheets & program NFC cards</p>
                    <p className="mt-0.5 text-xs text-[#64748B]">
                      Generate sequential unit routes in one click and stick an NTAG213 card in each room.
                    </p>
                  </li>
                  <li>
                    <p className="font-semibold text-[#111827]">03. Assign department logins</p>
                    <p className="mt-0.5 text-xs text-[#64748B]">
                      Give Reception, Kitchen, Bar, Housekeeping, Security, and Maintenance their own locked screens.
                    </p>
                  </li>
                </ol>
              </div>

              <div className="lg:col-span-7">
                {submittedRef ? (
                  <div className="rounded-2xl border border-[#BBF7D0] bg-[#F0FDF4] p-8">
                    <div className="flex items-center gap-2.5 text-[#15803D]">
                      <CheckCircle2 className="h-5 w-5" />
                      <h3 className="font-display text-lg font-semibold">
                        Demo Brief Prepared ({submittedRef})
                      </h3>
                    </div>
                    <p className="mt-2 text-sm leading-relaxed text-[#14532D]">
                      We prepared your onboarding details for <strong>{propertyName}</strong> ({unitCount} units{selectedPlan ? ` · ${selectedPlan.name} plan` : ''}). Open your email client below to send it straight to our team, or adjust your inquiry.
                    </p>
                    <div className="mt-6 flex flex-wrap gap-3">
                      <a
                        href={mailtoHref}
                        className="flex min-h-[42px] items-center gap-2 rounded-xl bg-[#0F5C52] px-5 text-sm font-semibold text-white hover:bg-[#0B473F]"
                      >
                        Send Onboarding Brief
                        <ArrowRight className="h-4 w-4" />
                      </a>
                      <button
                        type="button"
                        onClick={() => setSubmittedRef(null)}
                        className="min-h-[42px] rounded-xl border border-[#D1D5DB] bg-white px-4 text-sm font-medium text-[#334155] hover:bg-[#F8FAFC]"
                      >
                        Edit Details
                      </button>
                    </div>
                  </div>
                ) : (
                  <form
                    onSubmit={handleSubmitInquiry}
                    className="rounded-2xl border border-[#E5E7EB] bg-[#F8FAFC] p-6 sm:p-8"
                  >
                    <h3 className="font-display text-lg font-semibold text-[#111827]">
                      Schedule a Walkthrough
                    </h3>
                    <p className="mt-1 text-xs text-[#64748B]">
                      Share your room count and preferred tier to receive a tailored setup checklist.
                    </p>

                    {formError && (
                      <p className="mt-4 rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2.5 text-xs font-medium text-[#991B1B]">
                        {formError}
                      </p>
                    )}

                    <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
                      <label className="text-xs font-medium text-[#475569]">
                        Your Full Name
                        <input
                          required
                          value={contactName}
                          onChange={(e) => setContactName(e.target.value)}
                          placeholder="Tunde Adeyemi"
                          className="mt-1 h-11 w-full rounded-lg border border-[#D1D5DB] bg-white px-3 text-sm text-[#111827] focus:border-[#0F5C52] focus:outline-none"
                        />
                      </label>
                      <label className="text-xs font-medium text-[#475569]">
                        Property / Agency Name
                        <input
                          required
                          value={propertyName}
                          onChange={(e) => setPropertyName(e.target.value)}
                          placeholder="Lekki Pearl Suites"
                          className="mt-1 h-11 w-full rounded-lg border border-[#D1D5DB] bg-white px-3 text-sm text-[#111827] focus:border-[#0F5C52] focus:outline-none"
                        />
                      </label>
                      <label className="text-xs font-medium text-[#475569]">
                        Work Email
                        <input
                          required
                          type="email"
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          placeholder="gm@yourhotel.ng"
                          className="mt-1 h-11 w-full rounded-lg border border-[#D1D5DB] bg-white px-3 text-sm text-[#111827] focus:border-[#0F5C52] focus:outline-none"
                        />
                      </label>
                      <label className="text-xs font-medium text-[#475569]">
                        Phone / WhatsApp
                        <input
                          required
                          type="tel"
                          value={phone}
                          onChange={(e) => setPhone(e.target.value)}
                          placeholder="+234 800 000 0000"
                          className="mt-1 h-11 w-full rounded-lg border border-[#D1D5DB] bg-white px-3 text-sm text-[#111827] focus:border-[#0F5C52] focus:outline-none"
                        />
                      </label>
                      <label className="text-xs font-medium text-[#475569]">
                        Property Type
                        <select
                          value={propertyType}
                          onChange={(e) => setPropertyType(e.target.value as 'hotel' | 'shortlet')}
                          className="mt-1 h-11 w-full rounded-lg border border-[#D1D5DB] bg-white px-3 text-sm text-[#111827] focus:border-[#0F5C52] focus:outline-none"
                        >
                          <option value="hotel">Boutique Hotel</option>
                          <option value="shortlet">Shortlet Agency</option>
                        </select>
                      </label>
                      <label className="text-xs font-medium text-[#475569]">
                        Approximate Rooms / Units
                        <input
                          type="number"
                          min={1}
                          max={500}
                          value={unitCount}
                          onChange={(e) => setUnitCount(e.target.value)}
                          className="mt-1 h-11 w-full rounded-lg border border-[#D1D5DB] bg-white px-3 font-mono text-sm text-[#111827] tabular-nums focus:border-[#0F5C52] focus:outline-none"
                        />
                      </label>
                      {plans.length > 0 && (
                        <label className="sm:col-span-2 text-xs font-medium text-[#475569]">
                          Preferred Plan
                          <select
                            value={selectedPlanId}
                            onChange={(e) => setSelectedPlanId(e.target.value)}
                            className="mt-1 h-11 w-full rounded-lg border border-[#D1D5DB] bg-white px-3 text-sm text-[#111827] focus:border-[#0F5C52] focus:outline-none"
                          >
                            {plans.map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.name} ({formatNaira(p.monthly_price)}/mo · up to {p.max_units} units)
                              </option>
                            ))}
                          </select>
                        </label>
                      )}
                    </div>

                    <button
                      type="submit"
                      className="mt-6 flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-[#0F5C52] px-6 text-sm font-semibold text-white transition-colors hover:bg-[#0B473F]"
                    >
                      Request Onboarding Walkthrough
                      <ArrowRight className="h-4 w-4" />
                    </button>
                  </form>
                )}
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Quiet Footer */}
      <footer className="border-t border-[#E5E7EB] bg-[#F6F7F8]">
        <div className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-6 px-4 py-12 sm:px-6 md:flex-row md:items-center lg:px-8">
          <div>
            <p className="font-display text-lg font-bold tracking-tight text-[#0F5C52]">
              KoraStay
            </p>
            <p className="mt-1 text-xs text-[#64748B]">
              Hospitality Operating System for hotels and shortlet agencies across Nigeria & West Africa.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-6 text-xs font-medium text-[#475569]">
            <a href="#platform" className="hover:text-[#111827] whitespace-nowrap">Platform</a>
            <a href="#demos" className="hover:text-[#111827] whitespace-nowrap">Live Demos</a>
            <a href="#pricing" className="hover:text-[#111827] whitespace-nowrap">Pricing</a>
            <a href="#contact" className="hover:text-[#111827] whitespace-nowrap">Contact</a>
            <button
              type="button"
              onClick={() => onNavigate('/login')}
              className="hover:text-[#111827] whitespace-nowrap"
            >
              Staff Sign In
            </button>
          </div>
        </div>
        <div className="border-t border-[#E5E7EB] py-4 text-center text-[11px] text-[#64748B]">
          © {new Date().getFullYear()} KoraStay OS. All rights reserved.
        </div>
      </footer>
    </div>
  );
}
