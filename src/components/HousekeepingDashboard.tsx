import React, { useMemo, useState } from 'react';
import { BellOff, CheckCircle2, Play, Sparkles } from 'lucide-react';
import type { Property, ServiceRequest, Unit } from '../shared/types.ts';
import { api } from '../lib/api.ts';
import { formatRelativeTime } from '../lib/format.ts';

interface HousekeepingDashboardProps {
  property: Property;
  units: Unit[];
  requests: ServiceRequest[];
  onToast: (title: string, body: string, severity?: 'info' | 'success' | 'warning' | 'critical') => void;
}

export function HousekeepingDashboard({
  property,
  units,
  requests,
  onToast,
}: HousekeepingDashboardProps) {
  const [busyId, setBusyId] = useState<string | null>(null);

  const dndUnits = useMemo(() => units.filter((u) => u.is_dnd), [units]);
  const dirtyUnits = useMemo(() => units.filter((u) => u.status === 'dirty' && !u.is_dnd), [units]);
  const housekeepingRequests = useMemo(
    () => requests.filter((r) => r.target_role === 'housekeeping' && r.status !== 'done'),
    [requests]
  );

  async function markUnitClean(unit: Unit) {
    setBusyId(unit.id);
    try {
      await api.updateUnit(unit.id, { status: 'available' });
      // Resolve open clean requests for this unit
      const openCleans = requests.filter(
        (r) =>
          r.unit_id === unit.id &&
          r.target_role === 'housekeeping' &&
          r.status !== 'done'
      );
      await Promise.all(openCleans.map((r) => api.updateRequest(r.id, 'done')));
      onToast('Clean & Ready', `${unit.label} turned green on Reception desk.`, 'success');
    } catch (err) {
      onToast('Update failed', err instanceof Error ? err.message : 'Error', 'critical');
    } finally {
      setBusyId(null);
    }
  }

  async function updateRequest(req: ServiceRequest, status: ServiceRequest['status']) {
    setBusyId(req.id);
    try {
      await api.updateRequest(req.id, status);
      onToast(
        status === 'done' ? 'Task Complete' : 'Cleaning Started',
        `${req.unit_label} · ${req.category}`,
        status === 'done' ? 'success' : 'info'
      );
    } catch (err) {
      onToast('Update failed', err instanceof Error ? err.message : 'Error', 'critical');
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="mx-auto max-w-6xl px-4 pb-16 pt-6 sm:px-6 lg:px-8">
      <div className="border-b border-[#E5E7EB] pb-5">
        <h1 className="font-display text-2xl font-semibold tracking-tight text-[#111827]">
          Housekeeping Queue
        </h1>
        <p className="mt-1 text-sm text-[#64748B]">
          {property.name} · Mobile-ready turnaround queue with Do Not Disturb locks
        </p>
      </div>

      {/* DND Locked Banner */}
      {dndUnits.length > 0 && (
        <section className="mt-5 rounded-xl border border-[#FECACA] bg-[#FEF2F2] p-4">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#B91C1C]">
            <BellOff className="h-4 w-4 shrink-0" />
            Do Not Disturb — Do Not Knock
          </div>
          <div className="mt-2.5 flex flex-wrap gap-2">
            {dndUnits.map((u) => (
              <span
                key={u.id}
                className="rounded-lg border border-[#FECACA] bg-white px-3 py-1.5 font-mono text-xs font-semibold text-[#991B1B]"
              >
                {u.label} (Locked)
              </span>
            ))}
          </div>
        </section>
      )}

      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Rooms Needing Turnaround */}
        <section>
          <h2 className="font-display text-base font-semibold text-[#111827]">
            Rooms Marked Needs Cleaning ({dirtyUnits.length})
          </h2>
          <div className="mt-3 space-y-3">
            {dirtyUnits.length === 0 ? (
              <div className="rounded-xl border border-[#E5E7EB] bg-white p-6 text-center text-sm text-[#64748B]">
                All vacant rooms are clean and ready.
              </div>
            ) : (
              dirtyUnits.map((unit) => (
                <div
                  key={unit.id}
                  className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#FDE68A] bg-[#FFFBEB] p-5"
                >
                  <div>
                    <p className="font-display text-lg font-semibold text-[#111827]">
                      {unit.label}
                    </p>
                    <p className="text-xs text-[#92400E]">
                      {unit.floor} · {unit.category} · Needs turnaround
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={busyId === unit.id}
                    onClick={() => markUnitClean(unit)}
                    className="flex min-h-[46px] items-center gap-2 rounded-xl bg-[#15803D] px-5 text-sm font-semibold text-white transition-colors hover:bg-[#166534]"
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    Clean & Ready
                  </button>
                </div>
              ))
            )}
          </div>
        </section>

        {/* Guest Linen, Towels & Water Requests */}
        <section>
          <h2 className="font-display text-base font-semibold text-[#111827]">
            Guest Item & Cleaning Requests ({housekeepingRequests.length})
          </h2>
          <div className="mt-3 space-y-3">
            {housekeepingRequests.length === 0 ? (
              <div className="rounded-xl border border-[#E5E7EB] bg-white p-6 text-center text-sm text-[#64748B]">
                No pending towel, water, or cleaning requests.
              </div>
            ) : (
              housekeepingRequests.map((req) => {
                const unitObj = units.find((u) => u.id === req.unit_id);
                const locked = Boolean(unitObj?.is_dnd);
                return (
                  <div
                    key={req.id}
                    className={`rounded-xl border p-5 ${
                      locked
                        ? 'border-[#FECACA] bg-[#FEF2F2]'
                        : 'border-[#E5E7EB] bg-white'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="flex items-center gap-2 font-display text-base font-semibold text-[#111827]">
                          <Sparkles className="h-4 w-4 text-[#0F5C52]" />
                          {req.unit_label} · {req.category}
                        </p>
                        <p className="mt-1 text-xs text-[#475569]">
                          {formatRelativeTime(req.created_at)}
                          {req.note ? ` · ${req.note}` : ''}
                        </p>
                      </div>
                      <span className="text-xs font-medium capitalize text-[#64748B]">
                        {req.status.replace('_', ' ')}
                      </span>
                    </div>

                    {locked ? (
                      <p className="mt-3 flex items-center gap-1.5 text-xs font-semibold text-[#B91C1C]">
                        <BellOff className="h-4 w-4" />
                        Locked: Guest enabled Do Not Disturb
                      </p>
                    ) : (
                      <div className="mt-4 flex gap-2.5">
                        {req.status === 'pending' && (
                          <button
                            type="button"
                            disabled={busyId === req.id}
                            onClick={() => updateRequest(req, 'in_progress')}
                            className="flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-[#D1D5DB] text-sm font-medium text-[#111827] hover:bg-[#F8FAFC]"
                          >
                            <Play className="h-4 w-4" />
                            Started
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={busyId === req.id}
                          onClick={() => updateRequest(req, 'done')}
                          className="flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#0F5C52] text-sm font-semibold text-white hover:bg-[#0B473F]"
                        >
                          <CheckCircle2 className="h-4 w-4" />
                          Complete & Ready
                        </button>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
