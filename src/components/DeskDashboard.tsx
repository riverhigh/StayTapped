import React, { useMemo, useState } from 'react';
import {
  BellOff,
  CheckCircle2,
  ExternalLink,
  KeyRound,
  LogIn,
  LogOut,
  Receipt,
  UserCheck,
  X,
} from 'lucide-react';
import type {
  GuestStay,
  Order,
  Property,
  ServiceRequest,
  Unit,
  UnitStatus,
} from '../shared/types.ts';
import { api } from '../lib/api.ts';
import {
  formatClock,
  formatNaira,
  formatRelativeTime,
  getCombinedOrderStatus,
  getUnitStatusMeta,
} from '../lib/format.ts';

interface DeskDashboardProps {
  property: Property;
  units: Unit[];
  stays: GuestStay[];
  orders: Order[];
  requests: ServiceRequest[];
  onOpenGuestRoom: (propertySlug: string, unitSlug: string) => void;
  onToast: (title: string, body: string, severity?: 'info' | 'success' | 'warning' | 'critical') => void;
}

type DeskFilter = 'all' | 'available' | 'occupied' | 'dirty' | 'dnd' | 'maintenance';
type DeskSubTab = 'grid' | 'folio';

export function DeskDashboard({
  property,
  units,
  stays,
  orders,
  requests,
  onOpenGuestRoom,
  onToast,
}: DeskDashboardProps) {
  const [subTab, setSubTab] = useState<DeskSubTab>('grid');
  const [filter, setFilter] = useState<DeskFilter>('all');
  const [selectedUnitId, setSelectedUnitId] = useState<string | null>(units[0]?.id ?? null);
  const [requestRoleFilter, setRequestRoleFilter] = useState<string>('all');
  const [busy, setBusy] = useState(false);

  // Check-in form state
  const [guestName, setGuestName] = useState('');
  const [guestPhone, setGuestPhone] = useState('');
  const [rfidUid, setRfidUid] = useState('');
  const [checkOutHours, setCheckOutHours] = useState('24');

  const selectedUnit = units.find((u) => u.id === selectedUnitId) ?? units[0];
  const activeStayForSelected = selectedUnit
    ? stays.find((s) => s.unit_id === selectedUnit.id && s.is_active)
    : undefined;

  const filteredUnits = useMemo(() => {
    return units.filter((u) => {
      if (filter === 'all') return true;
      if (filter === 'dnd') return u.is_dnd;
      return u.status === filter;
    });
  }, [units, filter]);

  const counts = useMemo(() => {
    return {
      total: units.length,
      available: units.filter((u) => u.status === 'available' && !u.is_dnd).length,
      occupied: units.filter((u) => u.status === 'occupied').length,
      dirty: units.filter((u) => u.status === 'dirty').length,
      dnd: units.filter((u) => u.is_dnd).length,
      maintenance: units.filter((u) => u.status === 'maintenance').length,
    };
  }, [units]);

  const unitUnpaidMap = useMemo(() => {
    const map: Record<string, number> = {};
    for (const o of orders) {
      if (!o.is_paid) {
        map[o.unit_id] = (map[o.unit_id] || 0) + o.total_amount;
      }
    }
    return map;
  }, [orders]);

  const visibleRequests = useMemo(() => {
    return requests.filter((r) => {
      if (requestRoleFilter !== 'all' && r.target_role !== requestRoleFilter) return false;
      return true;
    });
  }, [requests, requestRoleFilter]);

  const totalUnpaidFolio = useMemo(
    () => orders.filter((o) => !o.is_paid).reduce((sum, o) => sum + o.total_amount, 0),
    [orders]
  );

  async function handleCheckIn(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedUnit || !guestName.trim()) return;
    setBusy(true);
    try {
      const checkOutIso = new Date(Date.now() + Number(checkOutHours) * 3_600_000).toISOString();
      await api.checkIn({
        unit_id: selectedUnit.id,
        guest_name: guestName.trim(),
        phone: guestPhone.trim(),
        rfid_card_uid: rfidUid.trim(),
        check_out_at: checkOutIso,
      });
      setGuestName('');
      setGuestPhone('');
      setRfidUid('');
      onToast('Guest Checked In', `${selectedUnit.label} marked Occupied.`, 'success');
    } catch (err) {
      onToast('Check-in failed', err instanceof Error ? err.message : 'Error', 'critical');
    } finally {
      setBusy(false);
    }
  }

  async function handleCheckOut(settleFolio: boolean) {
    if (!activeStayForSelected || !selectedUnit) return;
    setBusy(true);
    try {
      await api.checkOut(activeStayForSelected.id, {
        settle_folio: settleFolio,
      });
      onToast(
        'Check-Out Complete',
        `${selectedUnit.label} moved to Needs Cleaning for Housekeeping.`,
        'warning'
      );
    } catch (err) {
      onToast('Check-out failed', err instanceof Error ? err.message : 'Error', 'critical');
    } finally {
      setBusy(false);
    }
  }

  async function handleQuickStatus(unitId: string, status: UnitStatus) {
    setBusy(true);
    try {
      await api.updateUnit(unitId, { status });
      onToast('Room Updated', `Status changed to ${status}.`, 'info');
    } catch (err) {
      onToast('Update failed', err instanceof Error ? err.message : 'Error', 'critical');
    } finally {
      setBusy(false);
    }
  }

  async function handleRequestAction(reqId: string, status: ServiceRequest['status']) {
    setBusy(true);
    try {
      await api.updateRequest(reqId, status);
    } catch (err) {
      onToast('Failed to update', err instanceof Error ? err.message : 'Error', 'critical');
    } finally {
      setBusy(false);
    }
  }

  async function handleTogglePaid(order: Order) {
    setBusy(true);
    try {
      await api.updateOrderFolio(order.id, !order.is_paid);
      onToast(
        order.is_paid ? 'Moved back to Unpaid' : 'Folio Paid',
        `Order ${order.order_number} updated.`,
        'success'
      );
    } catch (err) {
      onToast('Update failed', err instanceof Error ? err.message : 'Error', 'critical');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-7xl px-4 pb-16 pt-6 sm:px-6 lg:px-8">
      {/* Header & Metrics Row */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#E5E7EB] pb-5">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-[#111827]">
            Reception Front Desk
          </h1>
          <p className="mt-1 text-sm text-[#64748B]">
            {property.name} · Live room grid, check-in/out, requests, and room folios
          </p>
        </div>

        <div className="inline-flex rounded-lg border border-[#E5E7EB] bg-white p-1">
          <button
            type="button"
            onClick={() => setSubTab('grid')}
            className={`min-h-[38px] rounded-md px-4 text-sm font-medium transition-colors whitespace-nowrap ${
              subTab === 'grid' ? 'bg-[#0F5C52] text-white' : 'text-[#475569] hover:text-[#111827]'
            }`}
          >
            Room Grid & Feed
          </button>
          <button
            type="button"
            onClick={() => setSubTab('folio')}
            className={`flex min-h-[38px] items-center gap-1.5 rounded-md px-4 text-sm font-medium transition-colors whitespace-nowrap ${
              subTab === 'folio' ? 'bg-[#0F5C52] text-white' : 'text-[#475569] hover:text-[#111827]'
            }`}
          >
            <Receipt className="h-4 w-4" />
            Room Folios ({formatNaira(totalUnpaidFolio)})
          </button>
        </div>
      </div>

      {/* Compact Summary Strip */}
      <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {[
          { label: 'Total Rooms', value: counts.total, color: 'text-[#111827]' },
          { label: 'Available', value: counts.available, color: 'text-[#15803D]' },
          { label: 'Occupied', value: counts.occupied, color: 'text-[#1D4ED8]' },
          { label: 'Needs Cleaning', value: counts.dirty, color: 'text-[#B45309]' },
          { label: 'Do Not Disturb', value: counts.dnd, color: 'text-[#B91C1C]' },
          { label: 'Maintenance', value: counts.maintenance, color: 'text-[#B91C1C]' },
        ].map((stat) => (
          <div key={stat.label} className="rounded-xl border border-[#E5E7EB] bg-white px-4 py-3">
            <p className="text-xs text-[#64748B]">{stat.label}</p>
            <p className={`mt-1 font-mono text-2xl font-semibold tabular-nums ${stat.color}`}>
              {stat.value}
            </p>
          </div>
        ))}
      </div>

      {subTab === 'grid' ? (
        <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Left: Room Grid */}
          <div className="lg:col-span-8">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap gap-1 rounded-lg border border-[#E5E7EB] bg-white p-1">
                {([
                  ['all', 'All'],
                  ['available', 'Available'],
                  ['occupied', 'Occupied'],
                  ['dirty', 'Dirty'],
                  ['dnd', 'DND'],
                  ['maintenance', 'Maintenance'],
                ] as Array<[DeskFilter, string]>).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setFilter(id)}
                    className={`min-h-[34px] rounded-md px-3 text-xs font-medium transition-colors whitespace-nowrap ${
                      filter === id
                        ? 'bg-[#111827] text-white'
                        : 'text-[#475569] hover:bg-[#F3F4F6]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
              {filteredUnits.map((unit) => {
                const meta = getUnitStatusMeta(unit.status, unit.is_dnd);
                const stay = stays.find((s) => s.unit_id === unit.id && s.is_active);
                const tabAmount = unitUnpaidMap[unit.id] || 0;
                const isSelected = selectedUnit?.id === unit.id;

                return (
                  <button
                    key={unit.id}
                    type="button"
                    onClick={() => setSelectedUnitId(unit.id)}
                    className={`flex min-h-[112px] flex-col justify-between rounded-xl border p-3.5 text-left transition-colors ${meta.bg} ${
                      isSelected ? 'border-[#0F5C52] ring-2 ring-[#0F5C52]/20' : meta.border
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="font-mono text-sm font-bold text-[#111827] tabular-nums">
                        {unit.label.replace('Room ', '')}
                      </span>
                      {unit.is_dnd && <BellOff className="h-4 w-4 text-[#B91C1C]" />}
                    </div>

                    <div className="my-1 min-w-0">
                      <p className={`text-xs font-semibold ${meta.text}`}>{meta.shortLabel}</p>
                      <p className="mt-0.5 truncate text-xs text-[#334155]">
                        {stay ? stay.guest_name : unit.category}
                      </p>
                    </div>

                    <div className="flex items-center justify-between text-[11px] text-[#475569]">
                      <span className="font-mono tabular-nums">
                        {tabAmount > 0 ? formatNaira(tabAmount) : '₦0 tab'}
                      </span>
                      <span>{unit.power_on ? 'Power ON' : 'Idle'}</span>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Unified Live Request Feed */}
            <div className="mt-8 rounded-xl border border-[#E5E7EB] bg-white">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E5E7EB] px-5 py-4">
                <div>
                  <h2 className="font-display text-base font-semibold text-[#111827]">
                    Unified Request Feed
                  </h2>
                  <p className="text-xs text-[#64748B]">
                    All guest requests, maintenance faults, and late checkout asks
                  </p>
                </div>
                <select
                  value={requestRoleFilter}
                  onChange={(e) => setRequestRoleFilter(e.target.value)}
                  className="h-9 rounded-lg border border-[#D1D5DB] bg-white px-3 text-xs font-medium text-[#111827]"
                >
                  <option value="all">All Departments</option>
                  <option value="housekeeping">Housekeeping</option>
                  <option value="maintenance">Maintenance</option>
                  <option value="reception">Reception</option>
                  <option value="security">Security</option>
                </select>
              </div>
              <div className="divide-y divide-[#F1F5F9]">
                {visibleRequests.length === 0 ? (
                  <p className="p-6 text-center text-sm text-[#64748B]">
                    No requests matching this filter.
                  </p>
                ) : (
                  visibleRequests.slice(0, 12).map((req) => (
                    <div
                      key={req.id}
                      className={`flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 ${
                        req.is_emergency && req.status !== 'done' ? 'bg-[#FEF2F2]' : ''
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-[#111827]">
                          {req.unit_label} · {req.category}
                          {req.is_emergency ? ' (Emergency)' : ''}
                        </p>
                        <p className="text-xs text-[#64748B]">
                          {req.target_role} · {formatRelativeTime(req.created_at)}
                          {req.note ? ` · ${req.note}` : ''}
                        </p>
                      </div>

                      <div className="flex items-center gap-2">
                        {req.status !== 'done' ? (
                          <>
                            {req.status === 'pending' && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => handleRequestAction(req.id, 'in_progress')}
                                className="min-h-[34px] rounded-lg border border-[#E5E7EB] px-3 text-xs font-medium text-[#334155] hover:bg-[#F8FAFC]"
                              >
                                Acknowledge
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleRequestAction(req.id, 'done')}
                              className="min-h-[34px] rounded-lg bg-[#0F5C52] px-3 text-xs font-medium text-white hover:bg-[#0B473F]"
                            >
                              Mark Done
                            </button>
                          </>
                        ) : (
                          <span className="flex items-center gap-1 text-xs font-medium text-[#15803D]">
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Done
                          </span>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>

          {/* Right: Selected Room Inspector & Check-In / Check-Out */}
          <aside className="lg:col-span-4">
            {selectedUnit ? (
              <div className="sticky top-20 rounded-xl border border-[#E5E7EB] bg-white p-5">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-xs font-medium text-[#64748B]">
                      {selectedUnit.floor} · {selectedUnit.category}
                    </p>
                    <h2 className="mt-0.5 font-display text-xl font-semibold text-[#111827]">
                      {selectedUnit.label}
                    </h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => onOpenGuestRoom(property.slug, selectedUnit.slug)}
                    className="flex min-h-[36px] items-center gap-1 rounded-lg border border-[#E5E7EB] px-2.5 text-xs font-medium text-[#0F5C52] hover:bg-[#EBF4F2]"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    Guest View
                  </button>
                </div>

                <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-[#475569] border-b border-[#E5E7EB] pb-4">
                  <span className="font-semibold text-[#111827]">
                    {getUnitStatusMeta(selectedUnit.status, selectedUnit.is_dnd).label}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono">NFC {selectedUnit.nfc_card_uid}</span>
                </div>

                {activeStayForSelected ? (
                  <div className="mt-4 space-y-4">
                    <div className="rounded-xl bg-[#F8FAFC] p-4">
                      <div className="flex items-center gap-2 text-xs font-medium text-[#0F5C52]">
                        <UserCheck className="h-4 w-4" />
                        Active Guest Stay
                      </div>
                      <p className="mt-1.5 text-base font-semibold text-[#111827]">
                        {activeStayForSelected.guest_name}
                      </p>
                      <p className="mt-0.5 text-xs text-[#475569]">
                        {activeStayForSelected.phone} · Out {formatClock(activeStayForSelected.check_out_at)}
                      </p>
                      <p className="mt-2 flex items-center gap-1.5 font-mono text-xs text-[#334155]">
                        <KeyRound className="h-3.5 w-3.5 text-[#64748B]" />
                        RFID Key: {activeStayForSelected.rfid_card_uid}
                      </p>
                    </div>

                    <div className="flex items-center justify-between text-sm">
                      <span className="text-[#475569]">Unpaid Room Service</span>
                      <span className="font-mono font-semibold text-[#111827] tabular-nums">
                        {formatNaira(unitUnpaidMap[selectedUnit.id] || 0)}
                      </span>
                    </div>

                    <div className="space-y-2">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleCheckOut(true)}
                        className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-[#0F5C52] text-sm font-semibold text-white hover:bg-[#0B473F]"
                      >
                        <LogOut className="h-4 w-4" />
                        Settle Tab & Check Out
                      </button>
                      {(unitUnpaidMap[selectedUnit.id] || 0) > 0 && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleCheckOut(false)}
                          className="flex min-h-[40px] w-full items-center justify-center rounded-lg border border-[#E5E7EB] text-xs font-medium text-[#334155] hover:bg-[#F8FAFC]"
                        >
                          Check Out (Keep Balance Open)
                        </button>
                      )}
                    </div>
                  </div>
                ) : (
                  <form onSubmit={handleCheckIn} className="mt-4 space-y-3">
                    <div className="flex items-center gap-2 text-xs font-medium text-[#111827]">
                      <LogIn className="h-4 w-4 text-[#0F5C52]" />
                      Check In New Guest
                    </div>
                    <input
                      required
                      value={guestName}
                      onChange={(e) => setGuestName(e.target.value)}
                      placeholder="Guest full name"
                      className="h-10 w-full rounded-lg border border-[#D1D5DB] px-3 text-sm focus:border-[#0F5C52] focus:outline-none"
                    />
                    <input
                      value={guestPhone}
                      onChange={(e) => setGuestPhone(e.target.value)}
                      placeholder="Phone (+234...)"
                      className="h-10 w-full rounded-lg border border-[#D1D5DB] px-3 text-sm focus:border-[#0F5C52] focus:outline-none"
                    />
                    <div className="grid grid-cols-2 gap-2.5">
                      <input
                        value={rfidUid}
                        onChange={(e) => setRfidUid(e.target.value)}
                        placeholder="RFID UID (optional)"
                        className="h-10 w-full rounded-lg border border-[#D1D5DB] px-3 font-mono text-xs focus:border-[#0F5C52] focus:outline-none"
                      />
                      <select
                        value={checkOutHours}
                        onChange={(e) => setCheckOutHours(e.target.value)}
                        className="h-10 w-full rounded-lg border border-[#D1D5DB] bg-white px-2.5 text-xs focus:border-[#0F5C52] focus:outline-none"
                      >
                        <option value="24">1 Night (24h)</option>
                        <option value="48">2 Nights (48h)</option>
                        <option value="72">3 Nights (72h)</option>
                        <option value="168">7 Nights</option>
                      </select>
                    </div>
                    <button
                      type="submit"
                      disabled={busy || selectedUnit.status === 'maintenance'}
                      className="flex min-h-[44px] w-full items-center justify-center rounded-lg bg-[#0F5C52] text-sm font-semibold text-white hover:bg-[#0B473F] disabled:opacity-50"
                    >
                      Assign Guest & Activate Room
                    </button>
                  </form>
                )}

                <div className="mt-5 border-t border-[#E5E7EB] pt-4">
                  <p className="text-xs font-medium text-[#64748B]">Quick Room Status Override</p>
                  <div className="mt-2 grid grid-cols-2 gap-2">
                    {(['available', 'dirty', 'maintenance'] as UnitStatus[]).map((st) => (
                      <button
                        key={st}
                        type="button"
                        disabled={busy}
                        onClick={() => handleQuickStatus(selectedUnit.id, st)}
                        className="min-h-[36px] rounded-lg border border-[#E5E7EB] px-2.5 text-xs font-medium capitalize text-[#334155] hover:bg-[#F8FAFC]"
                      >
                        {st === 'available' ? 'Set Ready' : st === 'dirty' ? 'Needs Clean' : 'Maintenance'}
                      </button>
                    ))}
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => api.updateUnit(selectedUnit.id, { is_dnd: !selectedUnit.is_dnd })}
                      className="min-h-[36px] rounded-lg border border-[#E5E7EB] px-2.5 text-xs font-medium text-[#334155] hover:bg-[#F8FAFC]"
                    >
                      {selectedUnit.is_dnd ? 'Clear DND' : 'Set DND'}
                    </button>
                  </div>
                </div>
              </div>
            ) : null}
          </aside>
        </div>
      ) : (
        /* ROOM BILL / FOLIO TRACKER */
        <div className="mt-6 overflow-hidden rounded-xl border border-[#E5E7EB] bg-white">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-[#E5E7EB] bg-[#F8FAFC] text-xs font-medium text-[#64748B]">
                <tr>
                  <th className="px-5 py-3.5">Order</th>
                  <th className="px-5 py-3.5">Room / Guest</th>
                  <th className="px-5 py-3.5">Combined Items (Kitchen + Bar)</th>
                  <th className="px-5 py-3.5">Fulfillment</th>
                  <th className="px-5 py-3.5 text-right">Amount</th>
                  <th className="px-5 py-3.5">Payment</th>
                  <th className="px-5 py-3.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9]">
                {orders.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-5 py-10 text-center text-sm text-[#64748B]">
                      No room-service orders yet.
                    </td>
                  </tr>
                ) : (
                  orders.map((order) => (
                    <tr key={order.id} className="hover:bg-[#F8FAFC]">
                      <td className="px-5 py-3.5 font-mono text-xs font-semibold text-[#111827]">
                        {order.order_number}
                      </td>
                      <td className="px-5 py-3.5">
                        <div className="font-semibold text-[#111827]">{order.unit_label}</div>
                        <div className="text-xs text-[#64748B]">{order.guest_name}</div>
                      </td>
                      <td className="px-5 py-3.5 text-xs text-[#334155]">
                        {order.items.map((i) => `${i.quantity}× ${i.name}`).join(', ')}
                      </td>
                      <td className="px-5 py-3.5 text-xs font-medium text-[#334155]">
                        {getCombinedOrderStatus(order)}
                      </td>
                      <td className="px-5 py-3.5 text-right font-mono font-semibold text-[#111827] tabular-nums">
                        {formatNaira(order.total_amount)}
                      </td>
                      <td className="px-5 py-3.5">
                        <span
                          className={`text-xs font-semibold ${
                            order.is_paid ? 'text-[#15803D]' : 'text-[#B45309]'
                          }`}
                        >
                          {order.is_paid ? 'Paid' : 'Unpaid Tab'}
                        </span>
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleTogglePaid(order)}
                          className="min-h-[34px] rounded-lg border border-[#E5E7EB] px-3 text-xs font-medium text-[#111827] hover:bg-white"
                        >
                          {order.is_paid ? 'Mark Unpaid' : 'Mark Paid'}
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
