/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  LogOut,
  ShieldAlert,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type {
  AuthStatusResponse,
  AuthUser,
  DashboardView,
  GuestBootstrapPayload,
  PublicTenantSitePayload,
  RoleSnapshotPayload,
  ScopedRealtimeEvent,
  StaffRole,
  SuperAdminSnapshotPayload,
  TenantModuleKey,
} from './shared/types.ts';
import {
  api,
  getActiveTenantHeader,
  setActiveTenantHeader,
  setAuthToken,
} from './lib/api.ts';
import { playChime } from './lib/audio.ts';
import { LandingPage } from './components/LandingPage.tsx';
import { TenantWebsitePage } from './components/TenantWebsitePage.tsx';
import { SuperAdminDashboard } from './components/SuperAdminDashboard.tsx';
import { AuthGate, ForbiddenView } from './components/AuthGate.tsx';
import { GuestDashboard } from './components/GuestDashboard.tsx';
import { DeskDashboard } from './components/DeskDashboard.tsx';
import { KitchenBarDashboard } from './components/KitchenBarDashboard.tsx';
import { HousekeepingDashboard } from './components/HousekeepingDashboard.tsx';
import { SecurityDashboard } from './components/SecurityDashboard.tsx';
import { MaintenanceDashboard } from './components/MaintenanceDashboard.tsx';
import { AdminDashboard } from './components/AdminDashboard.tsx';

interface ToastItem {
  id: string;
  title: string;
  body: string;
  severity: 'info' | 'success' | 'warning' | 'critical';
}

type TenantStaffView = Exclude<DashboardView, 'guest' | 'super-admin'>;

const STAFF_ROUTES: TenantStaffView[] = [
  'desk',
  'kitchen',
  'bar',
  'housekeeping',
  'security',
  'maintenance',
  'admin',
];

const RESERVED_SINGLE_SLUGS = new Set([
  'login',
  'logout',
  'super-admin',
  'superadmin',
  'api',
  'assets',
  'static',
  'public',
  'supabase',
  ...STAFF_ROUTES,
]);

const ROLE_DEFAULT_PATH: Record<StaffRole, string> = {
  super_admin: '/super-admin',
  owner: '/admin',
  reception: '/desk',
  kitchen: '/kitchen',
  bar: '/bar',
  housekeeping: '/housekeeping',
  security: '/security',
  maintenance: '/maintenance',
};

const VIEW_LABELS: Record<TenantStaffView, string> = {
  desk: 'Desk',
  kitchen: 'Kitchen',
  bar: 'Bar',
  housekeeping: 'Housekeeping',
  security: 'Security',
  maintenance: 'Maintenance',
  admin: 'Admin',
};

type ParsedRoute =
  | { kind: 'home' }
  | { kind: 'login' }
  | { kind: 'super-admin' }
  | { kind: 'staff'; view: TenantStaffView }
  | { kind: 'site'; propertySlug: string }
  | { kind: 'guest'; propertySlug: string; unitSlug: string }
  | { kind: 'not_found' };

function parsePathname(pathname: string): ParsedRoute {
  const clean = pathname.replace(/\/+$/, '') || '/';
  if (clean === '/') return { kind: 'home' };
  if (clean === '/login') return { kind: 'login' };
  if (clean === '/super-admin') return { kind: 'super-admin' };
  const parts = clean.slice(1).split('/');
  if (parts.length === 1 && STAFF_ROUTES.includes(parts[0] as TenantStaffView)) {
    return { kind: 'staff', view: parts[0] as TenantStaffView };
  }
  if (parts.length === 1 && parts[0] && !RESERVED_SINGLE_SLUGS.has(parts[0].toLowerCase())) {
    return { kind: 'site', propertySlug: parts[0] };
  }
  if (parts.length === 2 && parts[0] && parts[1]) {
    return { kind: 'guest', propertySlug: parts[0], unitSlug: parts[1] };
  }
  return { kind: 'not_found' };
}

function isRolePermitted(role: StaffRole, view: TenantStaffView): boolean {
  if (role === 'super_admin' || role === 'owner') return true;
  return ROLE_DEFAULT_PATH[role] === `/${view}`;
}

export default function App() {
  const [pathname, setPathname] = useState<string>(() => window.location.pathname);
  const [authStatus, setAuthStatus] = useState<AuthStatusResponse | null>(null);
  const [currentUser, setCurrentUser] = useState<AuthUser | null>(null);
  const [loadingBoot, setLoadingBoot] = useState(true);

  const [sitePayload, setSitePayload] = useState<PublicTenantSitePayload | null>(null);
  const [siteError, setSiteError] = useState<string | null>(null);

  const [guestPayload, setGuestPayload] = useState<GuestBootstrapPayload | null>(null);
  const [guestError, setGuestError] = useState<string | null>(null);

  const [superPayload, setSuperPayload] = useState<SuperAdminSnapshotPayload | null>(null);
  const [superError, setSuperError] = useState<string | null>(null);

  const [rolePayload, setRolePayload] = useState<RoleSnapshotPayload | null>(null);
  const [roleError, setRoleError] = useState<string | null>(null);

  const [inspectedTenantId, setInspectedTenantId] = useState<string | null>(() =>
    getActiveTenantHeader()
  );

  const [soundEnabled, setSoundEnabled] = useState(true);
  const [connected, setConnected] = useState(false);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const soundRef = useRef(soundEnabled);
  soundRef.current = soundEnabled;

  const navigate = useCallback((nextPath: string) => {
    if (window.location.pathname !== nextPath) {
      window.history.pushState({}, '', nextPath);
    }
    setPathname(nextPath);
    setSiteError(null);
    setGuestError(null);
    setRoleError(null);
    setSuperError(null);
  }, []);

  useEffect(() => {
    const onPopState = () => setPathname(window.location.pathname);
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const pushToast = useCallback(
    (
      title: string,
      body: string,
      severity: 'info' | 'success' | 'warning' | 'critical' = 'info'
    ) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      setToasts((prev) => [{ id, title, body, severity }, ...prev].slice(0, 4));
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 4800);
    },
    []
  );

  const refreshAuthStatus = useCallback(async () => {
    try {
      const status = await api.getAuthStatus();
      setAuthStatus(status);
    } catch {
      // Keep UI usable
    } finally {
      setLoadingBoot(false);
    }
  }, []);

  useEffect(() => {
    refreshAuthStatus();
  }, [refreshAuthStatus]);

  const route = useMemo(() => parsePathname(pathname), [pathname]);

  // 1. Public Tenant Website Route (/:propertySlug) — live via SSE (NO POLLING)
  useEffect(() => {
    if (route.kind !== 'site') {
      setSitePayload(null);
      return;
    }

    let cancelled = false;
    setSiteError(null);
    api
      .getPublicSite(route.propertySlug)
      .then((data) => {
        if (!cancelled) setSitePayload(data);
      })
      .catch((err) => {
        if (!cancelled) {
          setSiteError(err instanceof Error ? err.message : 'Property website not found.');
        }
      });

    const es = new EventSource(`/api/public/site-events/${encodeURIComponent(route.propertySlug)}`);
    es.onopen = () => {
      if (!cancelled) setConnected(true);
    };
    es.onerror = () => {
      if (!cancelled) setConnected(false);
    };
    es.onmessage = (event) => {
      try {
        const msg = JSON.parse(event.data) as ScopedRealtimeEvent;
        if (msg.site_payload && !cancelled) {
          setSitePayload(msg.site_payload);
        }
      } catch {
        // Ignore keep-alive
      }
    };

    return () => {
      cancelled = true;
      es.close();
    };
  }, [route]);

  // 2. Public Guest NFC Route (/:propertySlug/:unitSlug) — single-room SSE (NO POLLING)
  useEffect(() => {
    if (route.kind !== 'guest') {
      setGuestPayload(null);
      return;
    }

    let cancelled = false;
    setGuestError(null);
    api
      .getGuestView(route.propertySlug, route.unitSlug)
      .then((data) => {
        if (!cancelled) setGuestPayload(data);
      })
      .catch((err) => {
        if (!cancelled) {
          setGuestError(err instanceof Error ? err.message : 'Room not found.');
        }
      });

    const url = `/api/public/events/${encodeURIComponent(route.propertySlug)}/${encodeURIComponent(route.unitSlug)}`;
    const es = new EventSource(url);
    es.onopen = () => {
      if (!cancelled) setConnected(true);
    };
    es.onerror = () => {
      if (!cancelled) setConnected(false);
    };
    es.onmessage = (event) => {
      try {
        const msg = JSON.parse(event.data) as ScopedRealtimeEvent;
        if (msg.guest_payload && !cancelled) {
          setGuestPayload(msg.guest_payload);
        }
        if (msg.type !== 'snapshot' && !cancelled) {
          pushToast(msg.title, msg.body, msg.severity);
          if (soundRef.current) playChime(msg.severity);
        }
      } catch {
        // Ignore keep-alive
      }
    };

    return () => {
      cancelled = true;
      es.close();
    };
  }, [route, pushToast]);

  // 3. Super Admin Platform Console (/super-admin) — SSE (NO POLLING)
  useEffect(() => {
    if (route.kind !== 'super-admin' || !currentUser || currentUser.role !== 'super_admin') {
      setSuperPayload(null);
      return;
    }

    let cancelled = false;
    let es: EventSource | null = null;
    setSuperError(null);

    async function connectSuperStream() {
      try {
        const [snapshot, ticketRes] = await Promise.all([
          api.getSuperSnapshot(),
          api.issueSseTicket('super-admin'),
        ]);
        if (cancelled) return;
        setSuperPayload(snapshot);

        es = new EventSource(`/api/staff/events?ticket=${encodeURIComponent(ticketRes.ticket)}`);
        es.onopen = () => {
          if (!cancelled) setConnected(true);
        };
        es.onerror = () => {
          if (!cancelled) setConnected(false);
        };
        es.onmessage = (event) => {
          try {
            const msg = JSON.parse(event.data) as ScopedRealtimeEvent;
            if (msg.super_payload && !cancelled) {
              setSuperPayload(msg.super_payload);
            }
            if (msg.type !== 'snapshot' && !cancelled) {
              pushToast(msg.title, msg.body, msg.severity);
              if (soundRef.current) playChime(msg.severity);
            }
          } catch {
            // Ignore malformed message
          }
        };
      } catch (err) {
        if (cancelled) return;
        const status = (err as { status?: number }).status;
        if (status === 401) {
          setAuthToken(null);
          setCurrentUser(null);
          return;
        }
        setSuperError(err instanceof Error ? err.message : 'Unable to load platform console.');
      }
    }

    connectSuperStream();

    return () => {
      cancelled = true;
      es?.close();
    };
  }, [route, currentUser, pushToast]);

  // 4. Protected Tenant Staff Routes — role-scoped snapshot + single-use SSE ticket stream
  useEffect(() => {
    if (route.kind !== 'staff' || !currentUser || !isRolePermitted(currentUser.role, route.view)) {
      setRolePayload(null);
      return;
    }

    const activeView = route.view;
    let cancelled = false;
    let es: EventSource | null = null;
    setRoleError(null);

    async function connectRoleStream() {
      try {
        const [snapshot, ticketRes] = await Promise.all([
          api.getRoleSnapshot(activeView),
          api.issueSseTicket(activeView),
        ]);
        if (cancelled) return;
        setRolePayload(snapshot);

        const tenantQuery =
          currentUser?.role === 'super_admin' && inspectedTenantId
            ? `&tenantId=${encodeURIComponent(inspectedTenantId)}`
            : '';
        es = new EventSource(
          `/api/staff/events?ticket=${encodeURIComponent(ticketRes.ticket)}${tenantQuery}`
        );
        es.onopen = () => {
          if (!cancelled) setConnected(true);
        };
        es.onerror = () => {
          if (!cancelled) setConnected(false);
        };
        es.onmessage = (event) => {
          try {
            const msg = JSON.parse(event.data) as ScopedRealtimeEvent;
            if (msg.role_payload && !cancelled) {
              setRolePayload(msg.role_payload);
            }
            if (msg.type !== 'snapshot' && !cancelled) {
              pushToast(msg.title, msg.body, msg.severity);
              if (soundRef.current) playChime(msg.severity);
            }
          } catch {
            // Ignore malformed message
          }
        };
      } catch (err) {
        if (cancelled) return;
        const status = (err as { status?: number }).status;
        if (status === 401) {
          setAuthToken(null);
          setCurrentUser(null);
          return;
        }
        setRoleError(err instanceof Error ? err.message : 'Unable to load dashboard.');
      }
    }

    connectRoleStream();

    return () => {
      cancelled = true;
      es?.close();
    };
  }, [route, currentUser, inspectedTenantId, pushToast]);

  async function handleSignOut() {
    try {
      await api.logout();
    } catch {
      // Ignore network errors on logout
    }
    setAuthToken(null);
    setActiveTenantHeader(null);
    setInspectedTenantId(null);
    setCurrentUser(null);
    setRolePayload(null);
    setSuperPayload(null);
    refreshAuthStatus();
    navigate('/login');
  }

  function handleAuthenticated(user: AuthUser) {
    setCurrentUser(user);
    setActiveTenantHeader(null);
    setInspectedTenantId(null);
    refreshAuthStatus();
    if (route.kind === 'super-admin' && user.role === 'super_admin') {
      return;
    }
    if (route.kind === 'staff' && isRolePermitted(user.role, route.view)) {
      return;
    }
    navigate(ROLE_DEFAULT_PATH[user.role]);
  }

  function handleInspectTenant(tenantId: string, view: 'admin' | 'desk') {
    setActiveTenantHeader(tenantId);
    setInspectedTenantId(tenantId);
    navigate(`/${view}`);
  }

  function handleBackToSuperAdmin() {
    setActiveTenantHeader(null);
    setInspectedTenantId(null);
    navigate('/super-admin');
  }

  if (loadingBoot) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F6F7F8] p-6">
        <p className="text-sm text-[#64748B]">Loading KoraStay…</p>
      </div>
    );
  }

  // PUBLIC HOME DIRECTORY
  if (route.kind === 'home') {
    return (
      <LandingPage
        properties={authStatus?.properties ?? []}
        plans={authStatus?.plans ?? []}
        onNavigate={navigate}
      />
    );
  }

  // STAFF LOGIN / ONE-TIME SUPER ADMIN SETUP
  if (route.kind === 'login') {
    return (
      <AuthGate
        status={authStatus}
        targetPath="/login"
        onAuthenticated={handleAuthenticated}
        onNavigateHome={() => navigate('/')}
      />
    );
  }

  // PUBLIC TENANT WEBSITE LANDING PAGE (/:propertySlug)
  if (route.kind === 'site') {
    if (siteError) {
      return (
        <div className="flex min-h-screen flex-col items-center justify-center bg-[#F6F7F8] p-6 text-center">
          <h1 className="font-display text-xl font-semibold text-[#111827]">Website Unavailable</h1>
          <p className="mt-2 text-sm text-[#64748B]">{siteError}</p>
          <button
            type="button"
            onClick={() => navigate('/')}
            className="mt-5 min-h-[42px] rounded-xl bg-[#0F5C52] px-5 text-sm font-semibold text-white"
          >
            Return Home
          </button>
        </div>
      );
    }
    if (!sitePayload) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-[#F6F7F8] p-6">
          <p className="text-sm text-[#64748B]">Loading property website…</p>
        </div>
      );
    }
    return (
      <TenantWebsitePage
        payload={sitePayload}
        connected={connected}
        onOpenLogin={() => navigate('/login')}
        onOpenRoom={(unitSlug) => navigate(`/${sitePayload.property.slug}/${unitSlug}`)}
        onNavigateHome={() => navigate('/')}
      />
    );
  }

  // PUBLIC GUEST CONCIERGE (/:propertySlug/:unitSlug)
  if (route.kind === 'guest') {
    if (guestError) {
      return (
        <div className="flex min-h-screen flex-col items-center justify-center bg-[#F6F7F8] p-6 text-center">
          <h1 className="font-display text-xl font-semibold text-[#111827]">Room Not Found</h1>
          <p className="mt-2 text-sm text-[#64748B]">{guestError}</p>
          <button
            type="button"
            onClick={() => navigate('/')}
            className="mt-5 min-h-[42px] rounded-xl bg-[#0F5C52] px-5 text-sm font-semibold text-white"
          >
            Return Home
          </button>
        </div>
      );
    }

    if (!guestPayload) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-[#F6F7F8] p-6">
          <p className="text-sm text-[#64748B]">Opening room concierge…</p>
        </div>
      );
    }

    return (
      <div className="min-h-screen bg-[#F6F7F8]">
        <header className="sticky top-0 z-40 border-b border-[#E5E7EB] bg-white/95 backdrop-blur">
          <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
            <button
              type="button"
              onClick={() => navigate(`/${guestPayload.property.slug}`)}
              className="font-display text-base font-bold tracking-tight text-[#0F5C52] whitespace-nowrap"
            >
              {guestPayload.property.name}
            </button>
            <div className="flex items-center gap-3 text-xs text-[#64748B]">
              <span className="font-medium text-[#111827]">{guestPayload.unit.label}</span>
              <span aria-hidden="true">·</span>
              <span className="flex items-center gap-1.5">
                <span className={`h-1.5 w-1.5 rounded-full ${connected ? 'bg-[#15803D]' : 'bg-[#B45309]'}`} />
                {connected ? 'Live' : 'Connecting'}
              </span>
            </div>
          </div>
        </header>

        <GuestDashboard
          payload={guestPayload}
          onPayloadUpdated={setGuestPayload}
          onToast={pushToast}
        />

        <ToastStack toasts={toasts} onDismiss={(id) => setToasts((p) => p.filter((t) => t.id !== id))} />
      </div>
    );
  }

  // PLATFORM SUPER ADMIN ROUTE (/super-admin)
  if (route.kind === 'super-admin') {
    if (!currentUser) {
      return (
        <AuthGate
          status={authStatus}
          targetPath="/super-admin"
          onAuthenticated={handleAuthenticated}
          onNavigateHome={() => navigate('/')}
        />
      );
    }

    if (currentUser.role !== 'super_admin') {
      return (
        <ForbiddenView
          user={currentUser}
          attemptedPath="/super-admin"
          onGoHomeRole={() => navigate(ROLE_DEFAULT_PATH[currentUser.role])}
          onSignOut={handleSignOut}
        />
      );
    }

    return (
      <div className="min-h-screen bg-[#F6F7F8] text-[#111827]">
        <header className="sticky top-0 z-40 border-b border-[#E5E7EB] bg-white/95 backdrop-blur">
          <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => navigate('/')}
                className="font-display text-lg font-bold tracking-tight text-[#0F5C52] whitespace-nowrap shrink-0"
              >
                KoraStay
              </button>
              <span className="hidden text-xs font-medium text-[#64748B] sm:inline whitespace-nowrap">
                Platform Super Admin
              </span>
            </div>

            <div className="flex items-center gap-2.5 shrink-0">
              <span className="hidden text-xs text-[#475569] sm:inline whitespace-nowrap">
                {currentUser.email}
              </span>
              <span className="hidden items-center gap-1.5 text-[11px] text-[#64748B] md:flex whitespace-nowrap">
                <span className={`h-1.5 w-1.5 rounded-full ${connected ? 'bg-[#15803D]' : 'bg-[#B45309]'}`} />
                {connected ? 'Live' : 'Syncing'}
              </span>
              <button
                type="button"
                onClick={handleSignOut}
                className="flex h-9 items-center gap-1.5 rounded-lg border border-[#E5E7EB] px-3 text-xs font-medium text-[#334155] hover:bg-[#F8FAFC] whitespace-nowrap"
              >
                <LogOut className="h-3.5 w-3.5" />
                Sign Out
              </button>
            </div>
          </div>
        </header>

        {superError ? (
          <div className="mx-auto max-w-md px-4 py-16 text-center">
            <p className="text-sm font-medium text-[#B91C1C]">{superError}</p>
          </div>
        ) : !superPayload ? (
          <div className="flex min-h-[60vh] items-center justify-center p-6">
            <p className="text-sm text-[#64748B]">Loading platform control center…</p>
          </div>
        ) : (
          <SuperAdminDashboard
            snapshot={superPayload}
            onInspectTenant={handleInspectTenant}
            onOpenSite={(slug) => navigate(`/${slug}`)}
            onToast={pushToast}
          />
        )}

        <ToastStack toasts={toasts} onDismiss={(id) => setToasts((p) => p.filter((t) => t.id !== id))} />
      </div>
    );
  }

  // PROTECTED TENANT STAFF ROUTES
  if (route.kind === 'staff') {
    if (!currentUser) {
      return (
        <AuthGate
          status={authStatus}
          targetPath={`/${route.view}`}
          onAuthenticated={handleAuthenticated}
          onNavigateHome={() => navigate('/')}
        />
      );
    }

    if (!isRolePermitted(currentUser.role, route.view)) {
      return (
        <ForbiddenView
          user={currentUser}
          attemptedPath={`/${route.view}`}
          onGoHomeRole={() => navigate(ROLE_DEFAULT_PATH[currentUser.role])}
          onSignOut={handleSignOut}
        />
      );
    }

    const canSwitchDashboards = currentUser.role === 'owner' || currentUser.role === 'super_admin';
    const navRoutes = STAFF_ROUTES.filter((v) => {
      if (v === 'admin' || currentUser.role === 'super_admin') return true;
      return currentUser.enabled_modules.includes(v as TenantModuleKey);
    });
    const activeEmergencies = rolePayload?.active_emergencies ?? [];
    const headerPropertyName = rolePayload?.property.name ?? currentUser.property_name;

    return (
      <div className="min-h-screen bg-[#F6F7F8] text-[#111827]">
        <header className="no-print sticky top-0 z-40 border-b border-[#E5E7EB] bg-white/95 backdrop-blur">
          <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-6 px-4 sm:px-6 lg:px-8">
            <div className="flex items-center gap-3 min-w-0">
              {currentUser.role === 'super_admin' && (
                <button
                  type="button"
                  onClick={handleBackToSuperAdmin}
                  className="flex h-8 items-center gap-1 rounded-lg border border-[#E5E7EB] px-2.5 text-xs font-medium text-[#334155] hover:bg-[#F8FAFC] whitespace-nowrap shrink-0"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  Super Admin
                </button>
              )}
              <button
                type="button"
                onClick={() => navigate('/')}
                className="font-display text-lg font-bold tracking-tight text-[#0F5C52] whitespace-nowrap shrink-0"
              >
                KoraStay
              </button>
              <span className="hidden text-xs text-[#64748B] truncate sm:inline">
                {headerPropertyName}
              </span>
            </div>

            {canSwitchDashboards && (
              <nav className="hidden items-center gap-4 overflow-x-auto lg:flex">
                {navRoutes.map((v) => (
                  <button
                    key={v}
                    type="button"
                    onClick={() => navigate(`/${v}`)}
                    className={`border-b-2 py-4 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                      route.view === v
                        ? 'border-[#0F5C52] text-[#111827]'
                        : 'border-transparent text-[#64748B] hover:text-[#111827]'
                    }`}
                  >
                    {VIEW_LABELS[v]}
                  </button>
                ))}
              </nav>
            )}

            <div className="flex items-center gap-2.5 shrink-0">
              <span className="hidden text-xs text-[#475569] sm:inline whitespace-nowrap">
                {currentUser.full_name} ({currentUser.role})
              </span>
              <span className="hidden items-center gap-1.5 text-[11px] text-[#64748B] md:flex whitespace-nowrap">
                <span className={`h-1.5 w-1.5 rounded-full ${connected ? 'bg-[#15803D]' : 'bg-[#B45309]'}`} />
                {connected ? 'Live' : 'Syncing'}
              </span>
              <button
                type="button"
                onClick={() => setSoundEnabled((v) => !v)}
                aria-label={soundEnabled ? 'Mute alert chimes' : 'Enable alert chimes'}
                className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#E5E7EB] text-[#475569] hover:bg-[#F8FAFC]"
              >
                {soundEnabled ? <Volume2 className="h-4 w-4 text-[#0F5C52]" /> : <VolumeX className="h-4 w-4" />}
              </button>
              <button
                type="button"
                onClick={handleSignOut}
                className="flex h-9 items-center gap-1.5 rounded-lg border border-[#E5E7EB] px-3 text-xs font-medium text-[#334155] hover:bg-[#F8FAFC] whitespace-nowrap"
              >
                <LogOut className="h-3.5 w-3.5" />
                Sign Out
              </button>
            </div>
          </div>

          {canSwitchDashboards && (
            <div className="flex items-center gap-1 overflow-x-auto border-t border-[#F1F5F9] bg-[#FAFAFA] px-4 py-1.5 lg:hidden">
              {navRoutes.map((v) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => navigate(`/${v}`)}
                  className={`min-h-[34px] rounded-lg px-3 text-xs font-medium whitespace-nowrap shrink-0 ${
                    route.view === v ? 'bg-[#0F5C52] text-white' : 'text-[#475569]'
                  }`}
                >
                  {VIEW_LABELS[v]}
                </button>
              ))}
            </div>
          )}
        </header>

        {/* Global Emergency Alert Banner */}
        {activeEmergencies.length > 0 && route.view !== 'security' && (
          <div className="no-print animate-emergency px-4 py-2.5 text-white">
            <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 text-xs sm:text-sm">
              <div className="flex items-center gap-2 font-semibold">
                <ShieldAlert className="h-4 w-4 shrink-0" />
                <span>
                  Emergency alert active in {activeEmergencies.map((e) => e.unit_label).join(', ')}
                </span>
              </div>
              {canSwitchDashboards && (
                <button
                  type="button"
                  onClick={() => navigate('/security')}
                  className="rounded-lg bg-white px-3 py-1 text-xs font-bold text-[#B91C1C]"
                >
                  Open Security
                </button>
              )}
            </div>
          </div>
        )}

        {roleError ? (
          <div className="mx-auto max-w-md px-4 py-16 text-center">
            <div className="rounded-2xl border border-[#E5E7EB] bg-white p-7">
              <h2 className="font-display text-lg font-semibold text-[#111827]">
                Dashboard Unavailable
              </h2>
              <p className="mt-2 text-sm text-[#475569]">{roleError}</p>
              <button
                type="button"
                onClick={() => navigate(ROLE_DEFAULT_PATH[currentUser.role])}
                className="mt-5 min-h-[40px] rounded-xl bg-[#0F5C52] px-5 text-xs font-semibold text-white"
              >
                Return to My Dashboard
              </button>
            </div>
          </div>
        ) : !rolePayload ? (
          <div className="flex min-h-[60vh] items-center justify-center p-6">
            <p className="text-sm text-[#64748B]">Loading {VIEW_LABELS[route.view]}…</p>
          </div>
        ) : (
          <main>
            {route.view === 'desk' && (
              <DeskDashboard
                property={rolePayload.property}
                units={rolePayload.units ?? []}
                stays={rolePayload.stays ?? []}
                orders={rolePayload.orders ?? []}
                requests={rolePayload.requests ?? []}
                onOpenGuestRoom={(pSlug, uSlug) => navigate(`/${pSlug}/${uSlug}`)}
                onToast={pushToast}
              />
            )}

            {route.view === 'kitchen' && (
              <KitchenBarDashboard
                mode="kitchen"
                property={rolePayload.property}
                orders={rolePayload.orders ?? []}
                menuItems={rolePayload.menu_items ?? []}
                onToast={pushToast}
              />
            )}

            {route.view === 'bar' && (
              <KitchenBarDashboard
                mode="bar"
                property={rolePayload.property}
                orders={rolePayload.orders ?? []}
                menuItems={rolePayload.menu_items ?? []}
                onToast={pushToast}
              />
            )}

            {route.view === 'housekeeping' && (
              <HousekeepingDashboard
                property={rolePayload.property}
                units={rolePayload.units ?? []}
                requests={rolePayload.requests ?? []}
                onToast={pushToast}
              />
            )}

            {route.view === 'security' && (
              <SecurityDashboard
                property={rolePayload.property}
                units={rolePayload.units ?? []}
                passes={rolePayload.passes ?? []}
                requests={rolePayload.requests ?? []}
                hardwareEvents={rolePayload.hardware_events ?? []}
                onToast={pushToast}
              />
            )}

            {route.view === 'maintenance' && (
              <MaintenanceDashboard
                property={rolePayload.property}
                requests={rolePayload.requests ?? []}
                onToast={pushToast}
              />
            )}

            {route.view === 'admin' && (
              <AdminDashboard
                property={rolePayload.property}
                units={rolePayload.units ?? []}
                orders={rolePayload.orders ?? []}
                requests={rolePayload.requests ?? []}
                staff={rolePayload.staff ?? []}
                hardwareEvents={rolePayload.hardware_events ?? []}
                isSuperAdmin={currentUser.role === 'super_admin'}
                onOpenSite={(slug) => navigate(`/${slug}`)}
                onResetDemo={async () => {
                  try {
                    await api.resetDemo();
                    pushToast('Sample Data Restored', 'Demo records refreshed safely.', 'info');
                  } catch (err) {
                    pushToast('Reset failed', err instanceof Error ? err.message : 'Error', 'critical');
                  }
                }}
                onToast={pushToast}
              />
            )}
          </main>
        )}

        <ToastStack toasts={toasts} onDismiss={(id) => setToasts((p) => p.filter((t) => t.id !== id))} />
      </div>
    );
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[#F6F7F8] p-6 text-center">
      <h1 className="font-display text-2xl font-semibold text-[#111827]">Page Not Found</h1>
      <p className="mt-2 text-sm text-[#64748B]">The requested route does not exist.</p>
      <button
        type="button"
        onClick={() => navigate('/')}
        className="mt-5 min-h-[42px] rounded-xl bg-[#0F5C52] px-5 text-sm font-semibold text-white"
      >
        Open KoraStay Directory
      </button>
    </div>
  );
}

function ToastStack({
  toasts,
  onDismiss,
}: {
  toasts: ToastItem[];
  onDismiss: (id: string) => void;
}) {
  return (
    <div className="no-print fixed bottom-4 right-4 z-50 flex w-[calc(100%-2rem)] max-w-sm flex-col gap-2">
      {toasts.map((toast) => (
        <div
          key={toast.id}
          className={`flex items-start justify-between gap-3 rounded-xl border p-3.5 shadow-lg ${
            toast.severity === 'critical'
              ? 'border-[#FECACA] bg-[#FEF2F2] text-[#991B1B]'
              : toast.severity === 'success'
              ? 'border-[#BBF7D0] bg-[#F0FDF4] text-[#14532D]'
              : toast.severity === 'warning'
              ? 'border-[#FDE68A] bg-[#FFFBEB] text-[#92400E]'
              : 'border-[#E5E7EB] bg-white text-[#111827]'
          }`}
        >
          <div className="min-w-0">
            <p className="text-xs font-semibold">{toast.title}</p>
            <p className="mt-0.5 text-xs opacity-90">{toast.body}</p>
          </div>
          <button
            type="button"
            onClick={() => onDismiss(toast.id)}
            className="rounded p-0.5 opacity-60 hover:opacity-100"
            aria-label="Dismiss notification"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ))}
    </div>
  );
}
