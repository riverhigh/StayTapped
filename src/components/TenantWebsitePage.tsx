import React from 'react';
import {
  ArrowRight,
  ArrowUpRight,
  Clock,
  ExternalLink,
  Instagram,
  Mail,
  MapPin,
  Phone,
  Smartphone,
  Star,
} from 'lucide-react';
import type { PublicTenantSitePayload, TenantWebsiteCms } from '../shared/types.ts';
import { formatNaira, HERO_SUITE_IMAGE, MENU_IMAGE_MAP } from '../lib/format.ts';
import { ResilientImage } from './ui/ResilientImage.tsx';

interface TenantWebsitePageProps {
  payload: PublicTenantSitePayload;
  connected: boolean;
  onOpenLogin: () => void;
  onOpenRoom: (unitSlug: string) => void;
  onNavigateHome: () => void;
}

function safeHttpUrl(raw?: string): string | null {
  if (!raw || !raw.trim()) return null;
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

function getHeroImage(key: TenantWebsiteCms['hero_image_key']): string {
  if (key === 'suite') return HERO_SUITE_IMAGE;
  return MENU_IMAGE_MAP[key] || HERO_SUITE_IMAGE;
}

export function TenantWebsitePage({
  payload,
  connected,
  onOpenLogin,
  onOpenRoom,
  onNavigateHome,
}: TenantWebsitePageProps) {
  const { property, cms, room_categories, featured_menu } = payload;
  const ctaHref = safeHttpUrl(cms.cta_url);
  const instagramHref = safeHttpUrl(cms.instagram_url);
  const reviewHref = safeHttpUrl(property.google_review_url);
  const whatsappDigits = property.whatsapp_fallback.replace(/[^\d]/g, '');
  const firstRoomSlug = room_categories[0]?.sample_unit_slug;
  const heroSrc = getHeroImage(cms.hero_image_key);

  return (
    <div className="min-h-screen bg-[#F6F7F8] text-[#111827]">
      {/* Sticky Single-Line Navigation */}
      <header className="sticky top-0 z-40 border-b border-[#E5E7EB] bg-white/95 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-6 px-4 sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <span className="truncate font-display text-lg font-bold tracking-tight text-[#0F5C52]">
              {property.name}
            </span>
            <span className="hidden text-xs text-[#64748B] sm:inline whitespace-nowrap">
              {connected ? 'Live availability' : property.location}
            </span>
          </div>

          <nav className="hidden items-center gap-6 text-sm font-medium text-[#475569] md:flex">
            <a href="#rooms" className="hover:text-[#111827] whitespace-nowrap">Suites</a>
            {featured_menu.length > 0 && (
              <a href="#dining" className="hover:text-[#111827] whitespace-nowrap">Dining</a>
            )}
            <a href="#about" className="hover:text-[#111827] whitespace-nowrap">About</a>
            <a href="#contact" className="hover:text-[#111827] whitespace-nowrap">Contact</a>
          </nav>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={onOpenLogin}
              className="hidden min-h-[38px] items-center rounded-lg border border-[#E5E7EB] px-3.5 text-xs font-medium text-[#334155] hover:bg-[#F8FAFC] sm:flex whitespace-nowrap"
            >
              Staff Login
            </button>
            {ctaHref ? (
              <a
                href={ctaHref}
                target="_blank"
                rel="noopener noreferrer"
                className="flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#0F5C52] px-4 text-xs font-semibold text-white hover:bg-[#0B473F] whitespace-nowrap"
              >
                {cms.cta_label || 'Book Direct'}
                <ArrowUpRight className="h-3.5 w-3.5" />
              </a>
            ) : (
              <a
                href="#contact"
                className="flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#0F5C52] px-4 text-xs font-semibold text-white hover:bg-[#0B473F] whitespace-nowrap"
              >
                {cms.cta_label || 'Book Direct'}
                <ArrowRight className="h-3.5 w-3.5" />
              </a>
            )}
          </div>
        </div>
      </header>

      <main>
        {/* Hero Split */}
        <section className="mx-auto max-w-7xl px-4 pb-16 pt-10 sm:px-6 lg:px-8 lg:pt-14">
          <div className="grid grid-cols-1 items-stretch gap-8 lg:grid-cols-12">
            <div className="flex flex-col justify-center lg:col-span-6">
              <p className="text-xs font-medium text-[#0F5C52]">
                {cms.hero_eyebrow}
              </p>
              <h1 className="mt-3 font-display text-3xl font-semibold tracking-tight text-[#111827] sm:text-5xl [text-wrap:balance]">
                {cms.hero_headline}
              </h1>
              <p className="mt-4 max-w-xl text-base leading-relaxed text-[#475569]">
                {cms.hero_subheadline}
              </p>

              <div className="mt-7 flex flex-wrap items-center gap-3">
                {ctaHref ? (
                  <a
                    href={ctaHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex min-h-[46px] items-center gap-2 rounded-xl bg-[#0F5C52] px-6 text-sm font-semibold text-white transition-colors hover:bg-[#0B473F]"
                  >
                    {cms.cta_label || 'Book Direct'}
                    <ArrowUpRight className="h-4 w-4" />
                  </a>
                ) : (
                  <a
                    href="#rooms"
                    className="flex min-h-[46px] items-center gap-2 rounded-xl bg-[#0F5C52] px-6 text-sm font-semibold text-white transition-colors hover:bg-[#0B473F]"
                  >
                    {cms.cta_label || 'Explore Suites'}
                    <ArrowRight className="h-4 w-4" />
                  </a>
                )}

                {firstRoomSlug && (
                  <button
                    type="button"
                    onClick={() => onOpenRoom(firstRoomSlug)}
                    className="flex min-h-[46px] items-center gap-2 rounded-xl border border-[#D1D5DB] bg-white px-5 text-sm font-semibold text-[#111827] transition-colors hover:bg-[#F8FAFC]"
                  >
                    <Smartphone className="h-4 w-4 text-[#0F5C52]" />
                    Preview Room Concierge
                  </button>
                )}
              </div>

              <div className="mt-7 flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-[#E5E7EB] pt-5 text-xs text-[#64748B]">
                <span className="flex items-center gap-1.5">
                  <MapPin className="h-3.5 w-3.5 text-[#0F5C52]" />
                  {cms.address || property.location}
                </span>
                <span className="flex items-center gap-1.5">
                  <Clock className="h-3.5 w-3.5 text-[#0F5C52]" />
                  Check-in {cms.check_in_time || '2:00 PM'} · Checkout {property.checkout_default_time}
                </span>
              </div>
            </div>

            <div className="overflow-hidden rounded-2xl border border-[#E5E7EB] bg-[#0F172A] lg:col-span-6">
              <ResilientImage
                src={heroSrc}
                alt={property.name}
                className="h-72 w-full object-cover lg:h-full lg:min-h-[420px]"
                fallbackLabel={property.name}
              />
            </div>
          </div>
        </section>

        {/* Property Highlights */}
        {cms.highlights.length > 0 && (
          <section className="border-y border-[#E5E7EB] bg-white py-14">
            <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
              <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
                {cms.highlights.map((item, idx) => (
                  <div key={`${item.title}-${idx}`} className="rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] p-5">
                    <h2 className="font-display text-base font-semibold text-[#111827]">
                      {item.title}
                    </h2>
                    <p className="mt-1.5 text-sm leading-relaxed text-[#475569]">
                      {item.description}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </section>
        )}

        {/* Live Rooms & Suites */}
        <section id="rooms" className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-xs font-medium text-[#0F5C52]">Real-Time Inventory</p>
              <h2 className="mt-1 font-display text-2xl font-semibold tracking-tight text-[#111827] sm:text-3xl">
                {property.type === 'shortlet' ? 'Serviced Apartments & Lofts' : 'Rooms & Suites'}
              </h2>
            </div>
            <p className="text-sm text-[#64748B]">
              Availability updates automatically from our front desk.
            </p>
          </div>

          <div className="mt-8 grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
            {room_categories.map((cat) => (
              <div
                key={cat.category}
                className="flex flex-col justify-between overflow-hidden rounded-2xl border border-[#E5E7EB] bg-white"
              >
                <div className="relative h-44 bg-[#0F172A]">
                  <ResilientImage
                    src={HERO_SUITE_IMAGE}
                    alt={cat.category}
                    className="h-full w-full object-cover"
                    fallbackLabel={cat.category}
                  />
                </div>
                <div className="flex flex-1 flex-col justify-between p-5">
                  <div>
                    <div className="flex items-start justify-between gap-3">
                      <h3 className="font-display text-lg font-semibold text-[#111827]">
                        {cat.category}
                      </h3>
                      <span
                        className={`text-xs font-semibold whitespace-nowrap ${
                          cat.available_units > 0 ? 'text-[#15803D]' : 'text-[#B45309]'
                        }`}
                      >
                        {cat.available_units > 0
                          ? `${cat.available_units} available`
                          : 'Booked out'}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-[#64748B]">
                      {cat.total_units} {cat.total_units === 1 ? 'unit' : 'units'} · NFC guest concierge included
                    </p>
                  </div>

                  <div className="mt-5 flex items-center justify-between border-t border-[#F1F5F9] pt-4">
                    <div>
                      <span className="font-mono text-lg font-semibold text-[#111827] tabular-nums">
                        {formatNaira(cat.nightly_rate)}
                      </span>
                      <span className="text-xs text-[#64748B]"> / night</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => onOpenRoom(cat.sample_unit_slug)}
                      className="flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#D1D5DB] px-3.5 text-xs font-semibold text-[#111827] hover:border-[#0F5C52] hover:text-[#0F5C52] whitespace-nowrap"
                    >
                      Room Card
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Featured Dining & Bar */}
        {featured_menu.length > 0 && (
          <section id="dining" className="border-t border-[#E5E7EB] bg-white py-16">
            <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
              <p className="text-xs font-medium text-[#0F5C52]">In-Room Dining & Lounge</p>
              <h2 className="mt-1 font-display text-2xl font-semibold tracking-tight text-[#111827] sm:text-3xl">
                Kitchen & Bar Favorites
              </h2>
              <p className="mt-2 max-w-2xl text-sm text-[#64748B]">
                Guests tap their bedside NFC card to order directly to the Kitchen and Bar screens — no calls required.
              </p>

              <div className="mt-8 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
                {featured_menu.map((item) => {
                  const imgSrc = item.image_key ? MENU_IMAGE_MAP[item.image_key] : undefined;
                  return (
                    <div
                      key={item.id}
                      className="overflow-hidden rounded-2xl border border-[#E5E7EB] bg-[#F8FAFC]"
                    >
                      {imgSrc && (
                        <div className="h-40 bg-[#0F172A]">
                          <ResilientImage
                            src={imgSrc}
                            alt={item.name}
                            className="h-full w-full object-cover"
                            fallbackLabel={item.name}
                          />
                        </div>
                      )}
                      <div className="p-4">
                        <p className="text-[11px] font-medium capitalize text-[#0F5C52]">
                          {item.station} · {item.category}
                        </p>
                        <h3 className="mt-1 font-display text-base font-semibold text-[#111827]">
                          {item.name}
                        </h3>
                        <p className="mt-1 line-clamp-2 text-xs text-[#475569]">
                          {item.description}
                        </p>
                        <p className="mt-3 font-mono text-sm font-semibold text-[#111827] tabular-nums">
                          {formatNaira(item.price)}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </section>
        )}

        {/* About & House Policies */}
        <section id="about" className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 gap-10 lg:grid-cols-12">
            <div className="lg:col-span-6">
              <p className="text-xs font-medium text-[#0F5C52]">About {property.name}</p>
              <h2 className="mt-2 font-display text-2xl font-semibold tracking-tight text-[#111827] sm:text-3xl">
                {cms.about_title}
              </h2>
              <p className="mt-4 text-base leading-relaxed text-[#475569]">
                {cms.about_body}
              </p>
            </div>

            <div className="space-y-3 lg:col-span-6">
              {property.guide_blocks.map((block, idx) => (
                <div
                  key={`${block.title}-${idx}`}
                  className="rounded-xl border border-[#E5E7EB] bg-white p-5"
                >
                  <h3 className="font-display text-sm font-semibold text-[#111827]">
                    {block.title}
                  </h3>
                  <p className="mt-1 text-sm leading-relaxed text-[#475569]">{block.body}</p>
                </div>
              ))}
            </div>
          </div>
        </section>
      </main>

      {/* Contact & Footer */}
      <footer id="contact" className="border-t border-[#E5E7EB] bg-white">
        <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 gap-8 md:grid-cols-12">
            <div className="md:col-span-5">
              <p className="font-display text-xl font-bold tracking-tight text-[#0F5C52]">
                {property.name}
              </p>
              <p className="mt-2 text-sm text-[#475569]">{cms.address || property.location}</p>
              <p className="mt-1 text-xs text-[#64748B]">
                Check-in {cms.check_in_time || '2:00 PM'} · Checkout {property.checkout_default_time}
              </p>
            </div>

            <div className="space-y-2 text-sm text-[#334155] md:col-span-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-[#64748B]">
                Direct Reservations & Desk
              </p>
              <p className="flex items-center gap-2">
                <Phone className="h-4 w-4 text-[#0F5C52]" />
                <span>{property.phone_number}</span>
              </p>
              {cms.booking_email && (
                <p className="flex items-center gap-2">
                  <Mail className="h-4 w-4 text-[#0F5C52]" />
                  <span>{cms.booking_email}</span>
                </p>
              )}
              {whatsappDigits && (
                <a
                  href={`https://wa.me/${whatsappDigits}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-sm font-medium text-[#0F5C52] hover:underline"
                >
                  Chat on WhatsApp
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              )}
            </div>

            <div className="flex flex-col items-start gap-2.5 md:col-span-3 md:items-end">
              {instagramHref && (
                <a
                  href={instagramHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-sm font-medium text-[#334155] hover:text-[#0F5C52]"
                >
                  <Instagram className="h-4 w-4" />
                  Instagram
                </a>
              )}
              {reviewHref && (
                <a
                  href={reviewHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-sm font-medium text-[#334155] hover:text-[#0F5C52]"
                >
                  <Star className="h-4 w-4" />
                  Google Reviews
                </a>
              )}
              <button
                type="button"
                onClick={onOpenLogin}
                className="text-xs font-medium text-[#64748B] hover:text-[#111827]"
              >
                Staff Portal Login
              </button>
              <button
                type="button"
                onClick={onNavigateHome}
                className="text-xs text-[#64748B] hover:text-[#0F5C52]"
              >
                Powered by KoraStay OS
              </button>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}
