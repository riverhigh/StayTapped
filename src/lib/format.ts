import type { MenuItem, Order, UnitStatus } from '../shared/types.ts';

export const MENU_IMAGE_MAP: Record<string, string> = {
  jollof: '/src/assets/images/food_jollof_rice_1797964559803.jpg',
  suya: '/src/assets/images/food_suya_platter_1797964561268.jpg',
  cocktail: '/src/assets/images/drink_cocktail_bar_1797964561036.jpg',
  bottle: '/src/assets/images/drink_chilled_bottle_1797964561033.jpg',
};

export const HERO_SUITE_IMAGE = '/src/assets/images/hotel_suite_hero_1797964558391.jpg';

export function formatNaira(amount: number): string {
  return `₦${Math.round(amount).toLocaleString('en-NG')}`;
}

export function formatElapsed(isoString: string, nowMs: number = Date.now()): string {
  const diffSec = Math.max(0, Math.floor((nowMs - new Date(isoString).getTime()) / 1000));
  if (diffSec < 60) return `${diffSec}s`;
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) {
    const secs = diffSec % 60;
    return `${mins}m ${String(secs).padStart(2, '0')}s`;
  }
  const hrs = Math.floor(mins / 60);
  return `${hrs}h ${mins % 60}m`;
}

export function formatRelativeTime(isoString: string, nowMs: number = Date.now()): string {
  const diffMin = Math.max(0, Math.floor((nowMs - new Date(isoString).getTime()) / 60000));
  if (diffMin < 1) return 'Just now';
  if (diffMin < 60) return `${diffMin}m ago`;
  const hrs = Math.floor(diffMin / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}

export function formatClock(isoString: string): string {
  return new Date(isoString).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export function formatShortDateTime(isoString: string): string {
  const d = new Date(isoString);
  return `${d.toLocaleDateString([], { month: 'short', day: 'numeric' })} · ${d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
}

export function getUnitStatusMeta(status: UnitStatus, isDnd: boolean) {
  if (isDnd) {
    return {
      label: 'Do Not Disturb',
      shortLabel: 'DND Lock',
      bg: 'bg-[#FEF2F2]',
      border: 'border-[#FECACA]',
      text: 'text-[#B91C1C]',
      dot: 'bg-[#B91C1C]',
    };
  }
  switch (status) {
    case 'available':
      return {
        label: 'Available',
        shortLabel: 'Ready',
        bg: 'bg-[#F0FDF4]',
        border: 'border-[#BBF7D0]',
        text: 'text-[#15803D]',
        dot: 'bg-[#15803D]',
      };
    case 'occupied':
      return {
        label: 'Occupied',
        shortLabel: 'Occupied',
        bg: 'bg-[#EFF6FF]',
        border: 'border-[#BFDBFE]',
        text: 'text-[#1D4ED8]',
        dot: 'bg-[#1D4ED8]',
      };
    case 'dirty':
      return {
        label: 'Needs Cleaning',
        shortLabel: 'Clean Needed',
        bg: 'bg-[#FFFBEB]',
        border: 'border-[#FDE68A]',
        text: 'text-[#B45309]',
        dot: 'bg-[#B45309]',
      };
    case 'maintenance':
      return {
        label: 'Maintenance',
        shortLabel: 'Out of Order',
        bg: 'bg-[#FEF2F2]',
        border: 'border-[#FECACA]',
        text: 'text-[#B91C1C]',
        dot: 'bg-[#B91C1C]',
      };
  }
}

export function getCombinedOrderStatus(order: Order): string {
  const entries = Object.values(order.station_status).filter(Boolean);
  if (entries.length === 0) return 'Received';
  if (entries.every((e) => e!.status === 'delivered')) return 'Delivered';
  if (entries.every((e) => e!.status === 'ready' || e!.status === 'delivered')) return 'On the Way';
  if (entries.some((e) => e!.status === 'preparing' || e!.status === 'ready')) return 'Preparing';
  return 'Order Received';
}

export function getMenuImage(item: MenuItem): string | undefined {
  return item.image_key ? MENU_IMAGE_MAP[item.image_key] : undefined;
}
