// What each screen of the panel needs, loaded in one go. Tables added by a
// later migration are read with a fallback, so a panel deployed before its
// migration still opens.
import {
  currentBake,
  funnel,
  listBakes,
  ordersForBake,
  prepayList,
  waitlistCounts,
  type AdminOrder,
} from '../store';
import { funnelEmailCounts } from '../funnel';
import { emailOverview } from '../email-admin';
import {
  listSubscriptions,
  openOrderOf,
  standingCandidates,
  subscriptionStats,
} from '../subscriptions';
import { phoneKey, type Order } from '../domain';
import { allOrders } from './store';
import { bakeToShow } from './phase';

const log = (what: string) => (e: unknown) => {
  console.error(what, e instanceof Error ? e.message : e);
  return null;
};

// Pending first, then delivered, unpaid and cancelled; by name within.
const statusRank = {
  CONFIRMED: 0,
  COLLECTED: 1,
  PENDING_PAYMENT: 2,
  CANCELLED: 3,
};
const byStatus = (a: AdminOrder, b: AdminOrder) =>
  statusRank[a.status] - statusRank[b.status] || a.name.localeCompare(b.name);

// The bake on show (from ?bake= or the one in progress) and its orders.
export async function loadBake(wanted: string | null) {
  const [bakes, active, prepay] = await Promise.all([
    listBakes(),
    currentBake(),
    prepayList().catch(() => []),
  ]);
  const bake = bakeToShow(bakes, active, wanted);
  const orders = (await ordersForBake(bake.id)).sort(byStatus);
  return {
    bakes,
    active,
    bake,
    orders,
    prepay,
    prepayPhones: new Set(prepay.map((p) => p.phone)),
  };
}
export type BakeData = Awaited<ReturnType<typeof loadBake>>;

// The bake before this one, for the cash-up comparison.
export async function previousOrders(data: BakeData) {
  const earlier = data.bakes
    .filter((b) => b.pickupDate < data.bake.pickupDate)
    .sort((a, b) => b.pickupDate.localeCompare(a.pickupDate))[0];
  return earlier ? ordersForBake(earlier.id) : undefined;
}

export async function loadCustomers() {
  const [orders, prepay, subs] = await Promise.all([
    allOrders(),
    prepayList().catch(() => []),
    listSubscriptions(),
  ]);
  return {
    orders,
    prepay,
    prepayPhones: new Set(prepay.map((p) => p.phone)),
    standingPhones: new Set(
      subs
        .filter((s) => s.status === 'ACTIVE' || s.status === 'PAUSED')
        .map((s) => phoneKey(s.phone)),
    ),
  };
}

export async function loadStanding() {
  const [subs, standing, candidates] = await Promise.all([
    listSubscriptions(),
    subscriptionStats(),
    standingCandidates(),
  ]);
  const open = new Map<string, Order>();
  for (const s of subs.filter((s) => s.status === 'ACTIVE')) {
    const found = await openOrderOf(s);
    if (found) open.set(s.id, found.order);
  }
  return { subs, standing, candidates, open };
}

export async function loadNumbers() {
  const [events, waitlist, standing, sends, emails] = await Promise.all([
    funnel(28),
    waitlistCounts(),
    subscriptionStats(),
    // Before migration 008 the table does not exist: show zeros.
    funnelEmailCounts(28).catch(() => ({}) as Record<string, number>),
    // Before migration 018 the stop list does not exist: hide the section.
    emailOverview().catch(log('Email overview failed')),
  ]);
  return { events, waitlist, standing, sends, emails };
}
