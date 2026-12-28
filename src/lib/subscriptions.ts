import { randomUUID } from 'node:crypto';
import type postgres from 'postgres';
import { AppError, toLang } from './messages';
import { slotWindow, townById } from './delivery';
import {
  bannetonIds,
  priceFor,
  standingVoucher,
  WEEKLY_LOAF_PRICE_CENTS,
} from './config';
import {
  bakeState,
  bakeStandingDay,
  cleanExtras,
  onCard,
  standingExtras,
  standingLoaves,
  type StandingExtras,
  orderItems,
  cancellable,
  standingDayOf,
  subscriptionAction,
  type Lang,
  type Order,
  type StandingDay,
  type ReservationInput,
  type Subscription,
  type SubscriptionInput,
  type SubscriptionStatus,
} from './domain';
import {
  currentBake,
  demo,
  editOrder,
  reserve,
  setOrderMethod,
  sql,
  useDemo,
  type ActiveBake,
} from './store';

const toSubscription = (r: postgres.Row): Subscription => ({
  id: r.id,
  token: r.token,
  email: r.email,
  name: r.name,
  phone: r.phone,
  lang: r.lang,
  quantity: r.quantity,
  banana: r.banana,
  extras: r.extras ?? {},
  delivery: r.delivery,
  town: r.town,
  address: r.address,
  frequency: r.frequency,
  day: r.day === 'wed' ? 'wed' : 'sat',
  status: r.status,
  skipRemaining: r.skip_remaining,
  lastBakeId: r.last_bake_id,
  payment: r.payment === 'card' ? 'card' : 'cash',
  mollieCustomerId: r.mollie_customer_id ?? null,
  mandateId: r.mollie_mandate_id ?? null,
  cardLabel: r.card_label ?? null,
  setupPaymentId: r.setup_payment_id ?? null,
  source: r.source,
  createdAt: new Date(r.created_at).toISOString(),
  cancelledAt: r.cancelled_at ? new Date(r.cancelled_at).toISOString() : null,
});
const asStatus = (to: SubscriptionStatus) => to;

// Callers that predate the Wednesday pa fix may leave the day out: Saturday.
type NewSubscription = Omit<SubscriptionInput, 'day' | 'payment' | 'extras'> & {
  extras?: StandingExtras;
  day?: StandingDay;
  payment?: 'cash' | 'card';
  lang: Lang;
};
const sameExtras = (a: StandingExtras = {}, b: StandingExtras = {}) =>
  standingExtras.every((e) => (a[e.field] ?? 0) === (b[e.field] ?? 0));
// A double click or a retried request must not create two subscriptions.
const recently = (
  sub: Subscription,
  input: NewSubscription & { day: StandingDay; payment: 'cash' | 'card' },
) =>
  sub.email === input.email &&
  sub.status !== 'CANCELLED' &&
  sub.quantity === input.quantity &&
  sub.banana === input.banana &&
  sameExtras(sub.extras, input.extras) &&
  sub.frequency === input.frequency &&
  standingDayOf(sub) === input.day &&
  (sub.payment ?? 'cash') === input.payment &&
  Date.now() - Date.parse(sub.createdAt) < 600000;

export async function createSubscription(
  request: NewSubscription,
): Promise<Subscription> {
  const input = {
    ...request,
    day: request.day ?? ('sat' as const),
    payment: request.payment ?? ('cash' as const),
    extras: cleanExtras(request.extras),
  };
  const fresh: Subscription = {
    id: randomUUID(),
    token: randomUUID(),
    email: input.email,
    name: input.name,
    phone: input.phone,
    lang: input.lang,
    quantity: input.quantity,
    banana: input.banana,
    extras: input.extras,
    delivery: input.delivery,
    town: input.delivery === 'home' ? input.town : '',
    address: input.delivery === 'home' ? input.address : '',
    frequency: input.frequency,
    day: input.day,
    // By card it starts once the card is authorised (standing-card.ts).
    status: input.payment === 'card' ? 'PENDING' : 'ACTIVE',
    payment: input.payment,
    skipRemaining: 0,
    lastBakeId: null,
    source: input.source,
    createdAt: new Date().toISOString(),
    cancelledAt: null,
  };
  if (useDemo())
    return demo((d) => {
      d.subscriptions ||= [];
      const prior = d.subscriptions.find((s) => recently(s, input));
      if (prior) return prior;
      d.subscriptions.push(fresh);
      return fresh;
    });
  const recent = await sql!`
    SELECT * FROM subscriptions WHERE email=${input.email} AND status!='CANCELLED'
      AND quantity=${input.quantity} AND banana=${input.banana} AND frequency=${input.frequency}
      AND day=${input.day} AND payment=${input.payment} AND created_at > now() - interval '10 minutes'`;
  const prior = recent
    .map(toSubscription)
    .find((s) => sameExtras(s.extras, input.extras));
  if (prior) return prior;
  const [row] = await sql!`
    INSERT INTO subscriptions (id,token,email,name,phone,lang,quantity,banana,extras,delivery,town,address,frequency,day,status,payment,source)
    VALUES (${fresh.id},${fresh.token},${fresh.email},${fresh.name},${fresh.phone},${fresh.lang},${fresh.quantity},${fresh.banana},${sql!.json(input.extras)},${fresh.delivery},${fresh.town},${fresh.address},${fresh.frequency},${input.day},${fresh.status},${input.payment},${fresh.source})
    RETURNING *`;
  return toSubscription(row!);
}

export async function subscriptionByToken(
  token: string,
): Promise<Subscription | null> {
  if (useDemo())
    return demo((d) => d.subscriptions?.find((s) => s.token === token) ?? null);
  const [row] = await sql!`SELECT * FROM subscriptions WHERE token=${token}`;
  return row ? toSubscription(row) : null;
}

// Cancels the orders of a subscription that are still open (before the
// bake's deadline). Past orders and the ones already baked stay as they are.
async function cancelOpenOrders(sub: Subscription): Promise<Order[]> {
  if (useDemo()) {
    const bake = await currentBake();
    return demo((d) =>
      d.orders.filter((o) => {
        if (o.subscription?.token !== sub.token) return false;
        if (!cancellable(o, bake.deadline)) return false;
        o.status = 'CANCELLED';
        return true;
      }),
    );
  }
  const rows = await sql!`
    UPDATE orders o SET status='CANCELLED', snapshot=jsonb_set(o.snapshot,'{status}','"CANCELLED"')
    FROM bakes b
    WHERE o.bake_id=b.id AND o.subscription_id=${sub.id} AND o.status='CONFIRMED' AND b.deadline > now()
    RETURNING o.snapshot`;
  return rows.map((r) => r.snapshot as Order);
}

export type SubscriptionChange = {
  sub: Subscription;
  // Orders cancelled by this change (the open one of this week, if any).
  cancelled: Order[];
};

export async function setSubscriptionStatus(
  token: string,
  to: SubscriptionStatus,
): Promise<SubscriptionChange | null> {
  const sub = await subscriptionByToken(token);
  if (!sub) return null;
  // A cancelled subscription stays cancelled: signing up again is one click.
  // One waiting for its card starts only when the card is authorised.
  if (
    sub.status === 'CANCELLED' ||
    (sub.status === 'PENDING' && to === 'ACTIVE')
  )
    return { sub, cancelled: [] };
  const cancelled = to === 'ACTIVE' ? [] : await cancelOpenOrders(sub);
  if (useDemo())
    return demo((d) => {
      const s = d.subscriptions!.find((s) => s.token === token)!;
      s.status = asStatus(to);
      if (to === 'CANCELLED') s.cancelledAt = new Date().toISOString();
      if (to !== 'ACTIVE') s.skipRemaining = 0;
      return { sub: s, cancelled };
    });
  const [row] = await sql!`
    UPDATE subscriptions SET status=${to},
      cancelled_at=CASE WHEN ${to}='CANCELLED' THEN now() ELSE cancelled_at END,
      skip_remaining=CASE WHEN ${to}='ACTIVE' THEN skip_remaining ELSE 0 END
    WHERE id=${sub.id} AND status!='CANCELLED' RETURNING *`;
  return { sub: toSubscription(row!), cancelled };
}

// "Skip": cancels this week's order if it can still be cancelled; otherwise
// the next bake is skipped when the weekly job runs.
export async function skipNext(
  token: string,
): Promise<SubscriptionChange | null> {
  const sub = await subscriptionByToken(token);
  if (!sub) return null;
  if (sub.status !== 'ACTIVE') return { sub, cancelled: [] };
  const cancelled = await cancelOpenOrders(sub);
  if (cancelled.length) return { sub, cancelled };
  if (useDemo())
    return demo((d) => {
      const s = d.subscriptions!.find((s) => s.token === token)!;
      s.skipRemaining = Math.min(s.skipRemaining + 1, 4);
      return { sub: s, cancelled };
    });
  const [row] = await sql!`
    UPDATE subscriptions SET skip_remaining=LEAST(skip_remaining+1,4)
    WHERE id=${sub.id} RETURNING *`;
  return { sub: toSubscription(row!), cancelled };
}

export async function clearSkips(token: string) {
  if (useDemo())
    return demo((d) => {
      const s = d.subscriptions?.find((s) => s.token === token);
      if (s) s.skipRemaining = 0;
    });
  await sql!`UPDATE subscriptions SET skip_remaining=0 WHERE token=${token}`;
}

// The order of this subscription still open for the active bake, if any.
export async function openOrderOf(
  sub: Subscription,
): Promise<{ order: Order; deadline: string } | null> {
  if (useDemo()) {
    const bake = await currentBake();
    return demo((d) => {
      const order = d.orders.find(
        (o) =>
          o.subscription?.token === sub.token && cancellable(o, bake.deadline),
      );
      return order ? { order, deadline: bake.deadline } : null;
    });
  }
  const [row] = await sql!`
    SELECT o.snapshot, b.deadline FROM orders o JOIN bakes b ON b.id=o.bake_id
    WHERE o.subscription_id=${sub.id} AND o.status='CONFIRMED' AND b.deadline > now()
    ORDER BY b.pickup_date LIMIT 1`;
  return row
    ? {
        order: row.snapshot as Order,
        deadline: new Date(row.deadline).toISOString(),
      }
    : null;
}

// Everyone with a pa fix, for the owner's panel: active first, then paused.
export async function listSubscriptions(): Promise<Subscription[]> {
  const rank = { ACTIVE: 0, PAUSED: 1, PENDING: 2, CANCELLED: 3 };
  const sorted = (list: Subscription[]) =>
    [...list].sort(
      (a, b) =>
        rank[a.status] - rank[b.status] ||
        a.createdAt.localeCompare(b.createdAt),
    );
  if (useDemo()) return demo((d) => sorted(d.subscriptions || []));
  const rows = await sql!`SELECT * FROM subscriptions ORDER BY created_at`;
  return sorted(rows.map(toSubscription));
}

// Loaves a week the active pa fix adds up to: a fortnightly one counts half.
export const weeklyLoaves = (subs: Subscription[]) =>
  subs
    .filter((s) => s.status === 'ACTIVE')
    .reduce(
      (n, s) => n + standingLoaves(s) * (s.frequency === 'weekly' ? 1 : 0.5),
      0,
    );

export type StandingCandidate = {
  name: string;
  phone: string;
  lang: Lang;
  orders: number;
  lastDate: string;
};
const digits = (phone: string) => phone.replace(/\D/g, '').slice(-9);
// People who already got at least one one-off order and have no pa fix (by
// email or phone): the first ones to offer it to. Most recent first.
export async function standingCandidates(): Promise<StandingCandidate[]> {
  if (useDemo())
    return demo((d) => {
      const subs = (d.subscriptions || []).filter(
        (s) => s.status === 'ACTIVE' || s.status === 'PAUSED',
      );
      const taken = (o: Order) =>
        subs.some(
          (s) => s.email === o.email || digits(s.phone) === digits(o.phone),
        );
      const byPhone = new Map<string, StandingCandidate>();
      for (const o of d.orders) {
        if (o.status === 'CANCELLED' || o.subscription) continue;
        if (Date.parse(o.pickupDate) > Date.now() || taken(o)) continue;
        const key = digits(o.phone);
        const prev = byPhone.get(key);
        byPhone.set(key, {
          name: prev?.name ?? o.name,
          phone: o.phone,
          lang: toLang(o.lang),
          orders: (prev?.orders ?? 0) + 1,
          lastDate:
            prev && prev.lastDate > o.pickupDate ? prev.lastDate : o.pickupDate,
        });
      }
      return [...byPhone.values()].sort((a, b) =>
        b.lastDate.localeCompare(a.lastDate),
      );
    });
  const rows = await sql!`
    SELECT c.name, c.phone, MAX(o.snapshot->>'lang') AS lang,
           COUNT(*)::int AS orders, MAX(b.pickup_date) AS last
    FROM orders o
    JOIN customers c ON c.id=o.customer_id
    JOIN bakes b ON b.id=o.bake_id
    WHERE o.status!='CANCELLED' AND o.subscription_id IS NULL
      AND b.pickup_date < now() AND c.phone <> ''
      AND NOT EXISTS (
        SELECT 1 FROM subscriptions s WHERE s.status IN ('ACTIVE','PAUSED')
          AND (s.email=c.email
            OR right(regexp_replace(s.phone,'\D','','g'),9)
             = right(regexp_replace(c.phone,'\D','','g'),9)))
    GROUP BY c.id, c.name, c.phone
    ORDER BY last DESC
    LIMIT 60`;
  return rows.map((r) => ({
    name: r.name as string,
    phone: r.phone as string,
    lang: toLang(r.lang),
    orders: r.orders as number,
    lastDate: new Date(r.last).toISOString(),
  }));
}

export async function subscriptionStats() {
  const all = await listSubscriptions();
  const active = all.filter((s) => s.status === 'ACTIVE');
  return {
    active: active.length,
    paused: all.filter((s) => s.status === 'PAUSED').length,
    loaves: active.reduce((n, s) => n + standingLoaves(s), 0),
    bananaHalves: active.reduce((n, s) => n + s.banana, 0),
  };
}

// ---- Order cancellation by private link --------------------------------

export type OrderLink = { order: Order; deadline: string };
export async function orderByCancelToken(
  token: string,
): Promise<OrderLink | null> {
  if (useDemo()) {
    const bake = await currentBake();
    return demo((d) => {
      const order = d.orders.find((o) => o.cancelToken === token);
      return order ? { order, deadline: bake.deadline } : null;
    });
  }
  const [row] = await sql!`
    SELECT o.snapshot, o.status, b.deadline FROM orders o JOIN bakes b ON b.id=o.bake_id
    WHERE o.cancel_token=${token}`;
  return row
    ? {
        order: { ...(row.snapshot as Order), status: row.status },
        deadline: new Date(row.deadline).toISOString(),
      }
    : null;
}
export type CancelResult = 'cancelled' | 'already' | 'late' | 'missing';
export async function cancelOrder(
  token: string,
): Promise<{ result: CancelResult; order: Order | null }> {
  const link = await orderByCancelToken(token);
  if (!link) return { result: 'missing', order: null };
  const { order, deadline } = link;
  if (order.status === 'CANCELLED') return { result: 'already', order };
  if (!cancellable(order, deadline)) return { result: 'late', order };
  if (useDemo())
    return demo((d) => {
      const o = d.orders.find((o) => o.cancelToken === token)!;
      o.status = 'CANCELLED';
      return { result: 'cancelled' as const, order: o };
    });
  const rows = await sql!`
    UPDATE orders o SET status='CANCELLED', snapshot=jsonb_set(o.snapshot,'{status}','"CANCELLED"')
    FROM bakes b
    WHERE o.bake_id=b.id AND o.cancel_token=${token} AND o.status='CONFIRMED' AND b.deadline > now()
    RETURNING o.snapshot`;
  // Lost a race with the deadline or another click: report what is true now.
  if (!rows.length) return cancelOrderState(token);
  return { result: 'cancelled', order: rows[0]!.snapshot as Order };
}
async function cancelOrderState(token: string) {
  const link = await orderByCancelToken(token);
  if (!link) return { result: 'missing' as const, order: null };
  return {
    result:
      link.order.status === 'CANCELLED'
        ? ('already' as const)
        : ('late' as const),
    order: link.order,
  };
}

// ---- Weekly generation -------------------------------------------------

async function activeSubscriptions(): Promise<Subscription[]> {
  if (useDemo())
    return demo((d) =>
      (d.subscriptions || []).filter((s) => s.status === 'ACTIVE'),
    );
  const rows = await sql!`
    SELECT * FROM subscriptions WHERE status='ACTIVE' ORDER BY created_at`;
  return rows.map(toSubscription);
}
async function lastDelivery(sub: Subscription): Promise<string | null> {
  if (useDemo())
    return demo(
      (d) =>
        d.orders
          .filter(
            (o) =>
              o.subscription?.token === sub.token && o.status !== 'CANCELLED',
          )
          .map((o) => o.pickupDate)
          .sort()
          .at(-1) ?? null,
    );
  const [row] = await sql!`
    SELECT MAX(b.pickup_date) AS last FROM orders o JOIN bakes b ON b.id=o.bake_id
    WHERE o.subscription_id=${sub.id} AND o.status!='CANCELLED'`;
  return row?.last ? new Date(row.last).toISOString() : null;
}
async function markHandled(sub: Subscription, bakeId: string, skipped = false) {
  if (useDemo())
    return demo((d) => {
      const s = d.subscriptions!.find((s) => s.id === sub.id)!;
      s.lastBakeId = bakeId;
      if (skipped) s.skipRemaining = Math.max(0, s.skipRemaining - 1);
    });
  await sql!`
    UPDATE subscriptions SET last_bake_id=${bakeId},
      skip_remaining=CASE WHEN ${skipped} THEN GREATEST(skip_remaining-1,0) ELSE skip_remaining END
    WHERE id=${sub.id}`;
}

const requestFor = (
  sub: Subscription,
  bake: { id: string },
  discount = 0,
): ReservationInput & { lang: Lang } => ({
  requestId: randomUUID(),
  bakeId: bake.id,
  name: sub.name,
  email: sub.email,
  phone: sub.phone,
  quantity: sub.quantity,
  banana: sub.banana,
  croissant: 0,
  pain: 0,
  ...sub.extras,
  product: 'clasica',
  pickup: 'yes',
  privacy: 'yes',
  news: false,
  ref: '',
  website: '',
  discount,
  source: 'pafix',
  delivery: sub.delivery,
  town: sub.town,
  address: sub.address,
  lang: sub.lang,
});
const isDuplicate = (e: unknown) => (e as { code?: string })?.code === '23505';

// By card nobody is at the door to take the voucher off by hand: the 4th
// loaf delivered to this customer goes at 0 € on its own (one, ever).
async function voucherDiscount(sub: Subscription, exceptOrder = '') {
  const loaves = standingLoaves(sub);
  if (!standingVoucher.active || !loaves) return 0;
  let before: number;
  if (useDemo())
    before = await demo((d) =>
      d.orders
        .filter(
          (o) =>
            o.subscription &&
            (o.email === sub.email || o.subscription.token === sub.token) &&
            o.status !== 'CANCELLED' &&
            o.id !== exceptOrder,
        )
        .flatMap(orderItems)
        .filter((i) => bannetonIds.includes(i.product))
        .reduce((n, i) => n + i.quantity, 0),
    );
  else {
    const [row] = await sql!`
      SELECT COALESCE(SUM(i.quantity),0)::int AS n
      FROM orders o JOIN order_items i ON i.order_id=o.id JOIN customers c ON c.id=o.customer_id
      WHERE o.subscription_id IS NOT NULL AND (c.email=${sub.email} OR o.subscription_id=${sub.id})
        AND o.status!='CANCELLED' AND i.product_id IN ${sql!(bannetonIds)} AND o.id::text!=${exceptOrder}`;
    before = row!.n as number;
  }
  if (before >= 4 || before + loaves < 4) return 0;
  // Any loaf counts; the free one is the cheapest of that delivery.
  return Math.min(
    ...(sub.quantity ? [WEEKLY_LOAF_PRICE_CENTS] : []),
    ...standingExtras
      .filter((e) => sub.extras?.[e.field] && bannetonIds.includes(e.product))
      .map((e) => priceFor(e.product)),
  );
}

// ---- Changes by the owner (panel) ---------------------------------------

export type SubscriptionEdit = Pick<
  SubscriptionInput,
  | 'name'
  | 'email'
  | 'phone'
  | 'quantity'
  | 'banana'
  | 'extras'
  | 'frequency'
  | 'day'
  | 'delivery'
  | 'town'
  | 'address'
  | 'payment'
>;
export async function subscriptionById(id: string) {
  if (useDemo())
    return demo((d) => d.subscriptions?.find((s) => s.id === id) ?? null);
  const [row] = await sql!`SELECT * FROM subscriptions WHERE id::text=${id}`;
  return row ? toSubscription(row) : null;
}
export async function updateSubscription(
  id: string,
  input: SubscriptionEdit,
): Promise<{ before: Subscription; sub: Subscription } | null> {
  const found = await subscriptionById(id);
  if (!found || found.status === 'CANCELLED') return null;
  const before = { ...found };
  const home = input.delivery === 'home';
  const change = {
    name: input.name,
    email: input.email,
    phone: input.phone,
    quantity: input.quantity,
    banana: input.banana,
    extras: input.extras,
    frequency: input.frequency,
    day: input.day,
    delivery: input.delivery,
    town: home ? input.town : '',
    address: home ? input.address : '',
    // Only the customer can authorise a card: never without one saved.
    payment:
      input.payment === 'card' && !before.mandateId
        ? (before.payment ?? 'cash')
        : input.payment,
  };
  if (useDemo())
    return demo((d) => {
      const s = d.subscriptions!.find((s) => s.id === id)!;
      Object.assign(s, change);
      return { before, sub: { ...s } };
    });
  const [row] = await sql!`
    UPDATE subscriptions SET ${sql!({ ...change, extras: sql!.json(change.extras) as never })}
    WHERE id=${before.id} AND status!='CANCELLED' RETURNING *`;
  return row ? { before, sub: toSubscription(row) } : null;
}
// Takes a change to the order of this week, if it is still open. Whatever
// the owner added to that order by hand (a croissant, notes) stays.
//  kept: nothing open · updated · placed: a first order on the new day
//  cancelled: it was for the day it no longer has.
export async function applyToOpenOrder(
  before: Subscription,
  sub: Subscription,
): Promise<{
  kind: 'kept' | 'updated' | 'placed' | 'cancelled';
  order?: Order;
}> {
  if (sub.status !== 'ACTIVE') return { kind: 'kept' };
  const open = await openOrderOf(before);
  if (standingDayOf(before) !== standingDayOf(sub)) {
    if (open) await cancelOpenOrders(before);
    const placed = await placeForSubscription(sub, await currentBake());
    return placed.kind === 'placed'
      ? { kind: 'placed', order: placed.order }
      : { kind: open ? 'cancelled' : 'kept' };
  }
  if (!open) return { kind: 'kept' };
  const o = open.order;
  const card = sub.payment === 'card';
  // What the order has beyond the pa fix as it was, plus what it has now.
  const extras: StandingExtras = { ...sub.extras };
  for (const i of orderItems(o)) {
    if (['clasica', 'banana', 'banana-mitad'].includes(i.product)) continue;
    const field = standingExtras.find((e) => e.product === i.product)?.field;
    if (!field) continue;
    const byHand = i.quantity - (before.extras?.[field] ?? 0);
    if (byHand > 0) extras[field] = (extras[field] ?? 0) + byHand;
  }
  const order = await editOrder(o.id, {
    ...requestFor(sub, { id: o.bakeId }),
    ...extras,
    notes: o.delivery?.notes ?? '',
    slot:
      o.delivery && o.pickupWindow === slotWindow('evening', o.pickupDate)
        ? 'evening'
        : 'midday',
    business: !!o.business,
    freeShipping: !!o.freeShipping,
    discount: Math.max(
      o.discount ?? 0,
      card ? await voucherDiscount(sub, o.id) : 0,
    ),
  });
  await setOrderMethod(o.id, card ? 'card' : 'cash');
  return order ? { kind: 'updated', order } : { kind: 'kept' };
}

// ---- The saved card -------------------------------------------------------

export async function attachSetup(
  id: string,
  customerId: string,
  paymentId: string,
) {
  if (useDemo())
    return demo((d) => {
      const s = d.subscriptions?.find((s) => s.id === id);
      if (s)
        Object.assign(s, {
          mollieCustomerId: customerId,
          setupPaymentId: paymentId,
        });
    });
  await sql!`UPDATE subscriptions SET mollie_customer_id=${customerId}, setup_payment_id=${paymentId} WHERE id=${id}`;
}
export async function dropSetup(id: string, paymentId: string) {
  if (useDemo())
    return demo((d) => {
      const s = d.subscriptions?.find((s) => s.id === id);
      if (s?.setupPaymentId === paymentId) s.setupPaymentId = null;
    });
  await sql!`UPDATE subscriptions SET setup_payment_id=NULL WHERE id=${id} AND setup_payment_id=${paymentId}`;
}
// The card is authorised: a waiting sign-up starts, a running one changes
// card. Applies once per setup payment, whoever gets here first (webhook or
// return page). `started`: this call is the one that started it.
export async function activateCard(
  id: string,
  paymentId: string,
  mandateId: string,
  cardLabel: string,
): Promise<{
  sub: Subscription;
  started: boolean;
  oldMandate: string | null;
} | null> {
  if (useDemo())
    return demo((d) => {
      const s = d.subscriptions?.find((s) => s.id === id);
      if (!s || s.setupPaymentId !== paymentId || s.status === 'CANCELLED')
        return null;
      const started = s.status === 'PENDING';
      const oldMandate = s.mandateId ?? null;
      Object.assign(s, {
        mandateId,
        cardLabel,
        payment: 'card',
        setupPaymentId: null,
        ...(started ? { status: 'ACTIVE' } : {}),
      });
      return { sub: { ...s }, started, oldMandate };
    });
  return sql!.begin(async (tx) => {
    const [old] =
      await tx`SELECT * FROM subscriptions WHERE id=${id} FOR UPDATE`;
    if (
      !old ||
      old.setup_payment_id !== paymentId ||
      old.status === 'CANCELLED'
    )
      return null;
    const [row] = await tx`
      UPDATE subscriptions SET mollie_mandate_id=${mandateId}, card_label=${cardLabel},
        payment='card', setup_payment_id=NULL,
        status=CASE WHEN status='PENDING' THEN 'ACTIVE' ELSE status END
      WHERE id=${id} RETURNING *`;
    return {
      sub: toSubscription(row!),
      started: old.status === 'PENDING',
      oldMandate: (old.mollie_mandate_id as string | null) ?? null,
    };
  });
}
// Cards of cancelled pa fix with nothing left to charge: to be revoked.
export async function mandatesToRevoke(): Promise<Subscription[]> {
  if (useDemo())
    return demo((d) =>
      (d.subscriptions || []).filter(
        (s) =>
          s.status === 'CANCELLED' &&
          s.mandateId &&
          !d.orders.some(
            (o) =>
              o.subscription?.token === s.token &&
              o.status !== 'CANCELLED' &&
              onCard(o) &&
              o.payment!.status !== 'PAID',
          ),
      ),
    );
  const rows = await sql!`
    SELECT * FROM subscriptions s WHERE s.status='CANCELLED' AND s.mollie_mandate_id IS NOT NULL
      AND NOT EXISTS (SELECT 1 FROM orders o JOIN bakes b ON b.id=o.bake_id
        WHERE o.subscription_id=s.id AND o.status!='CANCELLED' AND b.pickup_date > now() - interval '3 days'
          AND o.snapshot->'payment'->>'method'='card' AND o.snapshot->'payment'->>'status' IN ('DUE','PENDING'))`;
  return rows.map(toSubscription);
}
export async function forgetMandate(id: string) {
  if (useDemo())
    return demo((d) => {
      const s = d.subscriptions?.find((s) => s.id === id);
      if (s) Object.assign(s, { mandateId: null, cardLabel: null });
    });
  await sql!`UPDATE subscriptions SET mollie_mandate_id=NULL, card_label=NULL WHERE id=${id}`;
}

export type PlaceResult =
  | { kind: 'placed'; order: Order }
  | { kind: 'full' }
  | { kind: 'skip' | 'rest' | 'handled' | 'inactive' | 'otherDay' }
  | { kind: 'failed' };

// Places the order of one subscription for the bake, applying the skip and
// fortnight rules. Safe to repeat: a bake is handled once per subscription.
export async function placeForSubscription(
  sub: Subscription,
  bake: ActiveBake,
): Promise<PlaceResult> {
  const action = subscriptionAction(sub, bake, await lastDelivery(sub));
  if (action === 'skip') {
    await markHandled(sub, bake.id, true);
    return { kind: 'skip' };
  }
  if (action === 'rest') {
    await markHandled(sub, bake.id);
    return { kind: 'rest' };
  }
  if (action !== 'place') return { kind: action };
  try {
    const card = sub.payment === 'card';
    const order = await reserve(
      requestFor(sub, bake, card ? await voucherDiscount(sub) : 0),
      { id: sub.id, token: sub.token, card },
    );
    await markHandled(sub, bake.id);
    return { kind: 'placed', order };
  } catch (e) {
    if (isDuplicate(e)) {
      await markHandled(sub, bake.id);
      return { kind: 'handled' };
    }
    if (
      e instanceof AppError &&
      [
        'capacity',
        'bananaCapacity',
        'pastryCapacity',
        'productUnavailable',
      ].includes(e.key)
    ) {
      await markHandled(sub, bake.id);
      return { kind: 'full' };
    }
    console.error(
      'Subscription order failed',
      sub.id,
      e instanceof Error ? e.message : e,
    );
    return { kind: 'failed' };
  }
}

export type GenerationResult = {
  bakeId: string | null;
  placed: Order[];
  // Subscriptions that did not fit this bake: they are told, not charged.
  full: Subscription[];
  skipped: number;
  rested: number;
  failed: number;
};

// Called right after the weekly cycle opens a bake: subscribers get their
// bread before anyone else can take the loaves.
export async function generateSubscriptionOrders(): Promise<GenerationResult> {
  const result: GenerationResult = {
    bakeId: null,
    placed: [],
    full: [],
    skipped: 0,
    rested: 0,
    failed: 0,
  };
  let bake: ActiveBake;
  try {
    bake = await currentBake();
  } catch {
    return result;
  }
  const state = bakeState(bake, bake.reserved);
  if (state !== 'OPEN' && state !== 'SOLD_OUT') return result;
  // Wednesday and Saturday bakes each serve their own pa fix; other dates
  // (Christmas Thursdays) take one-off orders only.
  if (!bakeStandingDay(bake.pickupDate)) return result;
  result.bakeId = bake.id;
  for (const sub of await activeSubscriptions()) {
    const r = await placeForSubscription(sub, bake);
    if (r.kind === 'placed') result.placed.push(r.order);
    else if (r.kind === 'full') result.full.push(sub);
    else if (r.kind === 'skip') result.skipped++;
    else if (r.kind === 'rest') result.rested++;
    else if (r.kind === 'failed') result.failed++;
  }
  return result;
}

export const townName = (id: string) => townById(id)?.name ?? '';
