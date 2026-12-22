import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  DoorOpen,
  KeyRound,
  LogIn,
  LogOut,
  Search,
  ShieldAlert,
} from 'lucide-react';
import type {
  HardwareEvent,
  Property,
  ServiceRequest,
  Unit,
  VisitorPass,
} from '../shared/types.ts';
import { api } from '../lib/api.ts';
import { formatClock, formatRelativeTime } from '../lib/format.ts';

interface SecurityDashboardProps {
  property: Property;
  units: Unit[];
  passes: VisitorPass[];
  requests: ServiceRequest[];
  hardwareEvents: HardwareEvent[];
  onToast: (title: string, body: string, severity?: 'info' | 'success' | 'warning' | 'critical') => void;
}

export function SecurityDashboard({
  property,
  units,
  passes,
  requests,
  hardwareEvents,
  onToast,
}: SecurityDashboardProps) {
  const [pinQuery, setPinQuery] = useState('');
  const [passFilter, setPassFilter] = useState<'all' | 'expected' | 'inside' | 'exited'>('all');
  const [visitorName, setVisitorName] = useState('');
  const [unitId, setUnitId] = useState(units[0]?.id ?? '');
  const [visitorType, setVisitorType] = useState<VisitorPass['visitor_type']>('delivery');
  const [busy, setBusy] = useState(false);

  const activeEmergencies = useMemo(
    () => requests.filter((r) => r.is_emergency && r.status !== 'done'),
    [requests]
  );

  const filteredPasses = useMemo(() => {
    return passes.filter((p) => {
      if (passFilter !== 'all' && p.status !== passFilter) return false;
      if (pinQuery.trim()) {
        const q = pinQuery.trim().toLowerCase();
        return (
          p.code.includes(q) ||
          p.visitor_name.toLowerCase().includes(q) ||
          p.unit_label.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [passes, passFilter, pinQuery]);

  async function resolveEmergency(req: ServiceRequest) {
    setBusy(true);
    try {
      await api.updateRequest(req.id, 'done');
      onToast('Emergency Resolved', `${req.unit_label} alert cleared.`, 'success');
    } catch (err) {
      onToast('Failed to clear', err instanceof Error ? err.message : 'Error', 'critical');
    } finally {
      setBusy(false);
    }
  }

  async function handlePassStatus(pass: VisitorPass, status: VisitorPass['status']) {
    setBusy(true);
    try {
      await api.updatePass(pass.id, status);
      onToast(
        status === 'inside' ? 'Visitor Admitted' : 'Visitor Exited',
        `${pass.visitor_name} · ${pass.unit_label}`,
        'success'
      );
    } catch (err) {
      onToast('Update failed', err instanceof Error ? err.message : 'Error', 'critical');
    } finally {
      setBusy(false);
    }
  }

  async function handleQuickGatePass(e: React.FormEvent) {
    e.preventDefault();
    if (!visitorName.trim() || !unitId) return;
    setBusy(true);
    try {
      const created = await api.createStaffPass({
        unit_id: unitId,
        visitor_name: visitorName.trim(),
        visitor_type: visitorType,
      });
      setVisitorName('');
      onToast('Pass Logged', `PIN ${created.code} issued for ${created.unit_label}.`, 'success');
    } catch (err) {
      onToast('Failed to create pass', err instanceof Error ? err.message : 'Error', 'critical');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-7xl px-4 pb-16 pt-6 sm:px-6 lg:px-8">
      {/* Flashing Emergency Alert Banner */}
      {activeEmergencies.length > 0 && (
        <div className="animate-emergency mb-6 rounded-2xl border border-red-400 p-5 text-white shadow-lg">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <ShieldAlert className="h-7 w-7 shrink-0" />
              <div>
                <p className="font-display text-lg font-bold">
                  EMERGENCY ALERT — {activeEmergencies.map((e) => e.unit_label).join(', ')}
                </p>
                <p className="mt-0.5 text-sm text-red-100">
                  {activeEmergencies[0].note || 'Guest pressed Emergency Help inside room.'}
                </p>
              </div>
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={() => resolveEmergency(activeEmergencies[0])}
              className="min-h-[44px] rounded-xl bg-white px-5 text-sm font-bold text-[#B91C1C] hover:bg-red-50"
            >
              Respond & Clear Alert
            </button>
          </div>
        </div>
      )}

      <div className="border-b border-[#E5E7EB] pb-5">
        <h1 className="font-display text-2xl font-semibold tracking-tight text-[#111827]">
          Security & Gate Command
        </h1>
        <p className="mt-1 text-sm text-[#64748B]">
          {property.name} · 4-digit PIN gate verification, panic alerts, and live ESP32 door scan logs
        </p>
      </div>

      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Visitor & Delivery Gate Passes */}
        <section className="space-y-4 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#64748B]" />
              <input
                value={pinQuery}
                onChange={(e) => setPinQuery(e.target.value)}
                placeholder="Verify 4-digit PIN, rider name, or room..."
                className="h-11 w-full rounded-xl border border-[#D1D5DB] bg-white pl-9 pr-3 text-sm focus:border-[#0F5C52] focus:outline-none"
              />
            </div>

            <div className="inline-flex rounded-lg border border-[#E5E7EB] bg-white p-1">
              {(['all', 'expected', 'inside', 'exited'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setPassFilter(st)}
                  className={`min-h-[34px] rounded-md px-3 text-xs font-medium capitalize ${
                    passFilter === st ? 'bg-[#111827] text-white' : 'text-[#475569]'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-3">
            {filteredPasses.length === 0 ? (
              <div className="rounded-xl border border-[#E5E7EB] bg-white p-8 text-center text-sm text-[#64748B]">
                No visitor or delivery passes match your search.
              </div>
            ) : (
              filteredPasses.map((pass) => (
                <div
                  key={pass.id}
                  className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#E5E7EB] bg-white p-4"
                >
                  <div className="flex items-center gap-4">
                    <div className="flex h-14 w-20 flex-col items-center justify-center rounded-lg bg-[#EBF4F2] font-mono text-lg font-bold tracking-wider text-[#0F5C52] tabular-nums">
                      {pass.code}
                    </div>
                    <div>
                      <p className="text-sm font-semibold text-[#111827]">{pass.visitor_name}</p>
                      <p className="mt-0.5 text-xs text-[#475569]">
                        {pass.unit_label} · {pass.visitor_type} · Expires {formatClock(pass.expires_at)}
                      </p>
                      <p className="mt-0.5 text-xs font-medium capitalize text-[#64748B]">
                        Status:{' '}
                        <span
                          className={
                            pass.status === 'inside'
                              ? 'text-[#15803D]'
                              : pass.status === 'expected'
                              ? 'text-[#B45309]'
                              : 'text-[#64748B]'
                          }
                        >
                          {pass.status}
                        </span>
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    {pass.status === 'expected' && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handlePassStatus(pass, 'inside')}
                        className="flex min-h-[42px] items-center gap-1.5 rounded-lg bg-[#0F5C52] px-4 text-xs font-semibold text-white hover:bg-[#0B473F]"
                      >
                        <LogIn className="h-4 w-4" />
                        Allow Entry
                      </button>
                    )}
                    {pass.status === 'inside' && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handlePassStatus(pass, 'exited')}
                        className="flex min-h-[42px] items-center gap-1.5 rounded-lg border border-[#D1D5DB] bg-white px-4 text-xs font-semibold text-[#111827] hover:bg-[#F8FAFC]"
                      >
                        <LogOut className="h-4 w-4" />
                        Mark Exited
                      </button>
                    )}
                    {pass.status === 'exited' && (
                      <span className="flex items-center gap-1 text-xs font-medium text-[#64748B]">
                        <CheckCircle2 className="h-4 w-4 text-[#15803D]" />
                        Logged Out
                      </span>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Quick Gate Pass Form */}
          <form
            onSubmit={handleQuickGatePass}
            className="rounded-xl border border-[#E5E7EB] bg-white p-5"
          >
            <h2 className="font-display text-sm font-semibold text-[#111827]">
              Log Walk-In Delivery or Visitor at Gate
            </h2>
            <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
              <input
                required
                value={visitorName}
                onChange={(e) => setVisitorName(e.target.value)}
                placeholder="Name / Rider plate"
                className="h-10 rounded-lg border border-[#D1D5DB] px-3 text-sm focus:border-[#0F5C52] focus:outline-none"
              />
              <select
                value={unitId}
                onChange={(e) => setUnitId(e.target.value)}
                className="h-10 rounded-lg border border-[#D1D5DB] bg-white px-3 text-sm focus:border-[#0F5C52] focus:outline-none"
              >
                {units.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.label}
                  </option>
                ))}
              </select>
              <button
                type="submit"
                disabled={busy}
                className="h-10 rounded-lg bg-[#111827] px-4 text-xs font-semibold text-white hover:bg-[#1F2937]"
              >
                Issue Gate Pass
              </button>
            </div>
            <div className="mt-2 flex gap-2">
              {(['delivery', 'guest', 'contractor'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setVisitorType(t)}
                  className={`rounded-md px-2.5 py-1 text-xs capitalize ${
                    visitorType === t ? 'bg-[#EBF4F2] font-semibold text-[#0F5C52]' : 'text-[#64748B]'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>
          </form>
        </section>

        {/* Right: ESP32 Door & RFID Access Log */}
        <section className="lg:col-span-5">
          <div className="rounded-xl border border-[#E5E7EB] bg-white">
            <div className="flex items-center justify-between border-b border-[#E5E7EB] px-5 py-4">
              <div>
                <h2 className="font-display text-base font-semibold text-[#111827]">
                  Live ESP32 Door & RFID Log
                </h2>
                <p className="text-xs text-[#64748B]">
                  Real-time webhook stream from room readers
                </p>
              </div>
              <DoorOpen className="h-5 w-5 text-[#0F5C52]" />
            </div>

            <div className="divide-y divide-[#F1F5F9]">
              {hardwareEvents.length === 0 ? (
                <p className="p-6 text-center text-sm text-[#64748B]">
                  No door or RFID scan events yet.
                </p>
              ) : (
                hardwareEvents.slice(0, 14).map((ev) => {
                  const denied = ev.event_type === 'denied';
                  return (
                    <div
                      key={ev.id}
                      className={`px-5 py-3.5 ${denied ? 'bg-[#FEF2F2]' : ''}`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <p
                          className={`flex items-center gap-1.5 text-sm font-semibold ${
                            denied ? 'text-[#B91C1C]' : 'text-[#111827]'
                          }`}
                        >
                          {denied ? (
                            <AlertTriangle className="h-4 w-4 shrink-0" />
                          ) : (
                            <KeyRound className="h-3.5 w-3.5 shrink-0 text-[#0F5C52]" />
                          )}
                          {ev.unit_label} · {ev.event_type.replace('_', ' ')}
                        </p>
                        <span className="font-mono text-[11px] text-[#64748B] tabular-nums">
                          {formatRelativeTime(ev.created_at)}
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs text-[#334155]">
                        {ev.actor_name} · <span className="font-mono">{ev.card_uid}</span>
                      </p>
                      <p className="mt-0.5 text-xs text-[#64748B]">{ev.note}</p>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
