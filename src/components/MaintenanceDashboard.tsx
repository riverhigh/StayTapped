import React, { useMemo, useState } from 'react';
import { CheckCircle2, Play, Wrench } from 'lucide-react';
import type { Property, ServiceRequest } from '../shared/types.ts';
import { api } from '../lib/api.ts';
import { formatRelativeTime } from '../lib/format.ts';

interface MaintenanceDashboardProps {
  property: Property;
  requests: ServiceRequest[];
  onToast: (title: string, body: string, severity?: 'info' | 'success' | 'warning' | 'critical') => void;
}

export function MaintenanceDashboard({
  property,
  requests,
  onToast,
}: MaintenanceDashboardProps) {
  const [showResolved, setShowResolved] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const tickets = useMemo(() => {
    const priorityRank = { urgent: 0, high: 1, normal: 2 };
    return requests
      .filter((r) => r.target_role === 'maintenance')
      .filter((r) => (showResolved ? true : r.status !== 'done'))
      .sort((a, b) => priorityRank[a.priority] - priorityRank[b.priority]);
  }, [requests, showResolved]);

  async function updateStatus(ticket: ServiceRequest, status: ServiceRequest['status']) {
    setBusyId(ticket.id);
    try {
      await api.updateRequest(ticket.id, status);
      onToast(
        status === 'done' ? 'Fault Resolved' : 'Ticket Inspecting',
        status === 'done'
          ? `${ticket.unit_label} returned to Ready on Reception grid.`
          : `${ticket.unit_label} marked in progress.`,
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
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#E5E7EB] pb-5">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-[#111827]">
            Maintenance & Facility Queue
          </h1>
          <p className="mt-1 text-sm text-[#64748B]">
            {property.name} · Fault tickets only — marking Fixed notifies Reception automatically
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowResolved((v) => !v)}
          className="min-h-[40px] rounded-lg border border-[#E5E7EB] bg-white px-4 text-xs font-medium text-[#334155] hover:bg-[#F8FAFC]"
        >
          {showResolved ? 'Hide Fixed Tickets' : 'Show Fixed History'}
        </button>
      </div>

      <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-2">
        {tickets.length === 0 ? (
          <div className="col-span-full rounded-xl border border-[#E5E7EB] bg-white p-10 text-center text-sm text-[#64748B]">
            No open maintenance or facility faults.
          </div>
        ) : (
          tickets.map((ticket) => (
            <article
              key={ticket.id}
              className="flex flex-col justify-between rounded-xl border border-[#E5E7EB] bg-white p-5"
            >
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-xs font-medium text-[#64748B]">
                      {ticket.priority.toUpperCase()} Priority · {formatRelativeTime(ticket.created_at)}
                    </p>
                    <h2 className="mt-1 flex items-center gap-2 font-display text-lg font-semibold text-[#111827]">
                      <Wrench className="h-4 w-4 text-[#B45309]" />
                      {ticket.unit_label} — {ticket.category}
                    </h2>
                  </div>
                  <span
                    className={`text-xs font-semibold capitalize ${
                      ticket.status === 'done'
                        ? 'text-[#15803D]'
                        : ticket.status === 'in_progress'
                        ? 'text-[#B45309]'
                        : 'text-[#B91C1C]'
                    }`}
                  >
                    {ticket.status === 'in_progress'
                      ? 'Inspecting'
                      : ticket.status === 'done'
                      ? 'Fixed'
                      : 'Open'}
                  </span>
                </div>

                <p className="mt-2 text-sm text-[#475569]">
                  {ticket.note || 'Reported via Guest Concierge NFC card.'}
                </p>
                {ticket.assigned_to && (
                  <p className="mt-2 text-xs text-[#64748B]">Technician: {ticket.assigned_to}</p>
                )}
              </div>

              {ticket.status !== 'done' ? (
                <div className="mt-5 flex gap-2.5">
                  {ticket.status === 'pending' && (
                    <button
                      type="button"
                      disabled={busyId === ticket.id}
                      onClick={() => updateStatus(ticket, 'in_progress')}
                      className="flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-[#D1D5DB] text-sm font-medium text-[#111827] hover:bg-[#F8FAFC]"
                    >
                      <Play className="h-4 w-4" />
                      Inspecting
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={busyId === ticket.id}
                    onClick={() => updateStatus(ticket, 'done')}
                    className="flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#0F5C52] text-sm font-semibold text-white hover:bg-[#0B473F]"
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    Mark Fixed
                  </button>
                </div>
              ) : (
                <p className="mt-4 text-xs font-medium text-[#15803D]">
                  Room cleared & Reception notified.
                </p>
              )}
            </article>
          ))
        )}
      </div>
    </div>
  );
}
