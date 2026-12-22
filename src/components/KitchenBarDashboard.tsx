import React, { useEffect, useMemo, useState } from 'react';
import { Check, Clock, Flame, Split, Utensils, Wine } from 'lucide-react';
import type { MenuItem, Order, Property, StationTicketStatus } from '../shared/types.ts';
import { api } from '../lib/api.ts';
import { formatElapsed } from '../lib/format.ts';

interface KitchenBarDashboardProps {
  mode: 'kitchen' | 'bar';
  property: Property;
  orders: Order[];
  menuItems: MenuItem[];
  onToast: (title: string, body: string, severity?: 'info' | 'success' | 'warning' | 'critical') => void;
}

export function KitchenBarDashboard({
  mode,
  property,
  orders,
  menuItems,
  onToast,
}: KitchenBarDashboardProps) {
  const [nowMs, setNowMs] = useState(Date.now());
  const [showDelivered, setShowDelivered] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const otherStation = mode === 'kitchen' ? 'bar' : 'kitchen';
  const stationTitle = mode === 'kitchen' ? 'Kitchen Display System' : 'Bar & Lounge Queue';
  const stationSubtitle =
    mode === 'kitchen'
      ? 'Food orders only — drinks and towel requests never clutter this screen.'
      : 'Drinks, cocktails, bottles, mixers, and ice — synced with split food orders.';
  const prepLabel = mode === 'kitchen' ? 'Preparing' : 'Pouring';
  const startLabel = mode === 'kitchen' ? 'Start Cooking' : 'Start Pouring';
  const readyLabel = mode === 'kitchen' ? 'Ready for Delivery' : 'Ready at Bar';

  const stationOrders = useMemo(() => {
    return orders.filter((order) => {
      const hasStation = Boolean(order.station_status[mode]);
      if (!hasStation) return false;
      const st = order.station_status[mode]!.status;
      if (!showDelivered && st === 'delivered') return false;
      return true;
    });
  }, [orders, mode, showDelivered]);

  const stationMenu = useMemo(
    () => menuItems.filter((m) => m.station === mode),
    [menuItems, mode]
  );

  async function advance(order: Order, nextStatus: StationTicketStatus) {
    setBusyId(order.id);
    try {
      await api.updateStationStatus(order.id, mode, nextStatus);
      onToast(
        `${order.unit_label} Updated`,
        `${mode === 'kitchen' ? 'Kitchen' : 'Bar'} ticket moved to ${nextStatus}.`,
        nextStatus === 'ready' ? 'success' : 'info'
      );
    } catch (err) {
      onToast('Update failed', err instanceof Error ? err.message : 'Error', 'critical');
    } finally {
      setBusyId(null);
    }
  }

  async function toggle86(item: MenuItem) {
    try {
      await api.toggleMenuItem(item.id, !item.is_available);
      onToast(
        !item.is_available ? 'Item Available Again' : "86'd / Sold Out",
        `${item.name} updated on guest NFC menus.`,
        !item.is_available ? 'success' : 'warning'
      );
    } catch (err) {
      onToast('Toggle failed', err instanceof Error ? err.message : 'Error', 'critical');
    }
  }

  const columns: Array<{ status: StationTicketStatus; title: string; accent: string }> = [
    { status: 'new', title: 'New Tickets', accent: 'text-amber-400' },
    { status: 'preparing', title: prepLabel, accent: 'text-sky-400' },
    { status: 'ready', title: 'Ready for Pickup', accent: 'text-emerald-400' },
  ];

  return (
    <div className="min-h-[calc(100vh-116px)] bg-[#0B1220] text-[#F1F5F9]">
      <div className="mx-auto max-w-7xl px-4 pb-16 pt-6 sm:px-6 lg:px-8">
        {/* Station Header */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-5">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-slate-800 text-teal-300">
              {mode === 'kitchen' ? <Utensils className="h-5 w-5" /> : <Wine className="h-5 w-5" />}
            </div>
            <div>
              <h1 className="font-display text-2xl font-semibold tracking-tight text-white">
                {stationTitle}
              </h1>
              <p className="text-xs text-slate-400">
                {property.name} · {stationSubtitle}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setShowDelivered((v) => !v)}
            className="min-h-[40px] rounded-lg border border-slate-700 bg-slate-900 px-4 text-xs font-medium text-slate-200 transition-colors hover:bg-slate-800"
          >
            {showDelivered ? 'Hide Delivered' : 'Show Delivered History'}
          </button>
        </div>

        {/* 3-Column High-Contrast Ticket Board */}
        <div className="mt-6 grid grid-cols-1 gap-5 lg:grid-cols-3">
          {columns.map((col) => {
            const colTickets = stationOrders.filter(
              (o) => o.station_status[mode]?.status === col.status
            );
            return (
              <div key={col.status} className="space-y-4">
                <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
                  <h2 className={`font-display text-sm font-semibold tracking-wide ${col.accent}`}>
                    {col.title}
                  </h2>
                  <span className="font-mono text-xs text-slate-400 tabular-nums">
                    {colTickets.length}
                  </span>
                </div>

                {colTickets.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-slate-800 bg-slate-900/50 p-6 text-center text-xs text-slate-500">
                    No tickets in {col.title.toLowerCase()}.
                  </div>
                ) : (
                  colTickets.map((order) => {
                    const myItems = order.items.filter((i) => i.station === mode);
                    const otherState = order.station_status[otherStation];
                    const elapsedSec = Math.floor(
                      (nowMs - new Date(order.created_at).getTime()) / 1000
                    );
                    const isLate = elapsedSec > 900 && col.status !== 'ready';

                    return (
                      <article
                        key={order.id}
                        className={`rounded-xl border p-5 ${
                          isLate
                            ? 'border-red-500/60 bg-slate-900'
                            : 'border-slate-800 bg-slate-900'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <p className="font-display text-xl font-bold text-white">
                              {order.unit_label}
                            </p>
                            <p className="font-mono text-xs text-slate-400">
                              {order.order_number} · {order.guest_name}
                            </p>
                          </div>
                          <div
                            className={`flex items-center gap-1 font-mono text-sm font-semibold tabular-nums ${
                              isLate ? 'text-red-400' : 'text-amber-300'
                            }`}
                          >
                            <Clock className="h-3.5 w-3.5" />
                            {formatElapsed(order.created_at, nowMs)}
                          </div>
                        </div>

                        {otherState && (
                          <div className="mt-3 flex items-center gap-1.5 rounded-lg bg-slate-800/80 px-3 py-2 text-xs text-slate-300">
                            <Split className="h-3.5 w-3.5 text-teal-400 shrink-0" />
                            <span>
                              Split Order · {otherStation === 'kitchen' ? 'Kitchen' : 'Bar'} is{' '}
                              <strong className="capitalize text-white">{otherState.status}</strong>
                            </span>
                          </div>
                        )}

                        <ul className="mt-4 space-y-2 border-t border-slate-800 pt-3">
                          {myItems.map((item) => (
                            <li key={item.id} className="flex items-start gap-2.5 text-sm">
                              <span className="font-mono font-bold text-teal-300 tabular-nums">
                                {item.quantity}×
                              </span>
                              <span className="font-medium text-white">{item.name}</span>
                            </li>
                          ))}
                        </ul>

                        {order.guest_note && (
                          <div className="mt-3 rounded-lg bg-amber-500/10 px-3 py-2 text-xs text-amber-200 border border-amber-500/20">
                            Note: {order.guest_note}
                          </div>
                        )}

                        <div className="mt-5">
                          {col.status === 'new' && (
                            <button
                              type="button"
                              disabled={busyId === order.id}
                              onClick={() => advance(order, 'preparing')}
                              className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-amber-500 text-sm font-bold text-slate-950 transition-colors hover:bg-amber-400"
                            >
                              <Flame className="h-4 w-4" />
                              {startLabel}
                            </button>
                          )}
                          {col.status === 'preparing' && (
                            <button
                              type="button"
                              disabled={busyId === order.id}
                              onClick={() => advance(order, 'ready')}
                              className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 text-sm font-bold text-slate-950 transition-colors hover:bg-emerald-400"
                            >
                              <Check className="h-4 w-4" />
                              {readyLabel}
                            </button>
                          )}
                          {col.status === 'ready' && (
                            <button
                              type="button"
                              disabled={busyId === order.id}
                              onClick={() => advance(order, 'delivered')}
                              className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl border border-slate-600 bg-slate-800 text-sm font-semibold text-white transition-colors hover:bg-slate-700"
                            >
                              Mark Picked Up / Delivered
                            </button>
                          )}
                        </div>
                      </article>
                    );
                  })
                )}
              </div>
            );
          })}
        </div>

        {/* Quick 86 / Sold Out Toggle Bar */}
        <section className="mt-10 rounded-2xl border border-slate-800 bg-slate-900 p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-base font-semibold text-white">
                Quick 86 / Sold Out Controls
              </h2>
              <p className="text-xs text-slate-400">
                Tap an item to immediately disable or re-enable it on every guest’s NFC room menu.
              </p>
            </div>
          </div>
          <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {stationMenu.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => toggle86(item)}
                className={`flex min-h-[48px] items-center justify-between gap-3 rounded-xl border px-4 py-2.5 text-left transition-colors ${
                  item.is_available
                    ? 'border-slate-700 bg-slate-800/70 text-white hover:border-teal-400'
                    : 'border-red-500/40 bg-red-950/40 text-red-200 hover:border-red-400'
                }`}
              >
                <span className="truncate text-sm font-medium">{item.name}</span>
                <span
                  className={`text-xs font-semibold whitespace-nowrap ${
                    item.is_available ? 'text-emerald-400' : 'text-red-400'
                  }`}
                >
                  {item.is_available ? 'In Stock' : 'Sold Out (86)'}
                </span>
              </button>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
