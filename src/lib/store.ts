import { randomUUID, randomBytes, createHash } from 'node:crypto';
import postgres from 'postgres';
import {
  bake,
  brand,
  isDemo,
  priceFor,
  productById,
  referralGift,
  standingVoucher,
  BANANA_HALVES_PER_BAKE,
  PASTRY_UNITS_PER_BAKE,
  bannetonIds,
  cocaPieces,
  extraBreadIds,
} from './config';
import { extraBreadName, ui } from './i18n';
import {
  BARCELONA_MINIMUM,
  deliversOn,
  isBarcelona,
  isWednesday,
  shippingFor,
  orderWindow,
  eveningWindow,
  townById,
} from './delivery';
import { AppError } from './messages';
import {
  onCard,
  assertCapacity,
  assertOven,
  bannetonOf,
  cocaOf,
  bananaSplit,
  earlyBakeDeadline,
  earlyBakes,
  earlyBakesOpen,
  isEarlyBakeDate,
  lateBakeOpen,
  ownerCanNote,
  loavesOf,
  orderItems,
  madridIso,
  madridWeekday,
  pickupCode,
  referralCode,
  reminderDue,
  reminderWindowHours,
  weeklyCyclePlan,
  type Lang,
  type Order,
  type OrderItem,
  type ReservationInput,
  type Subscription,
  type BakeState,
  type OrderPayment,
  phoneKey,
} from './domain';
import { PAYMENT_HOLD_MINUTES, cardEnabled } from './payments';
// Exported for subscriptions.ts, which shares this connection and the demo file.
export const sql = process.env.DATABASE_URL
  ? postgres(process.env.DATABASE_URL, {
      max: 2,
      prepare: false,
      connect_timeout: 10,
      idle_timeout: 10,
    })
  : null;
export type Demo = {
  bakeStatus?: BakeState;
  // Tests only: the weekday of the demo bake (3 = Wednesday, 6 = Saturday)
  // instead of whichever is open now.
  bakeDay?: number;
  orders: (Order & {
    reminderSentAt?: string | null;
    paymentExpiresAt?: string | null;
  })[];
  waitlist: {
    email: string;
    token: string;
    confirmToken?: string;
    confirmedAt?: string | null;
    lang?: Lang;
    source: string;
    subscribedAt: string;
  }[];
  limits: Record<string, { count: number; until: number }>;
  events?: Record<string, number>;
  subscriptions?: Subscription[];
  referralCodes?: Record<string, string>;
  optouts?: { email: string; at: string }[];
  prepay?: { phone: string; orderCode: string; at: string }[];
  referrals?: {
    orderId: string;
    referrerEmail: string;
    rewardOrderId?: string | null;
  }[];
};
// Vite may load this module once per route: the write queue lives on
// globalThis so every copy serialises its read-modify-write of the file.
const shared = globalThis as { mollaDemoQueue?: Promise<unknown> };
export async function demo<T>(fn: (data: Demo) => T | Promise<T>): Promise<T> {
  if (!isDemo) throw new Error('Las reservas todavía no están abiertas.');
  const run = (shared.mollaDemoQueue ?? Promise.resolve()).then(async () => {
    const { readFile, mkdir, writeFile, rename } =
      await import('node:fs/promises');
    const path = `${process.cwd()}/.data/demo.json`;
    const read = () =>
      readFile(path, 'utf8').catch((e: NodeJS.ErrnoException) => {
        if (e.code !== 'ENOENT') throw e;
        return '';
      });
    let before = await read();
    let data: Demo = before
      ? JSON.parse(before)
      : { orders: [], waitlist: [], limits: {} };
    let result = await fn(data);
    // The file may change outside this queue (the e2e tests reset it between
    // tests): run again on what it holds now rather than undo that write.
    for (let tries = 0; tries < 3; tries++) {
      const now = await read();
      if (now === before) break;
      before = now;
      data = now ? JSON.parse(now) : { orders: [], waitlist: [], limits: {} };
      result = await fn(data);
    }
    // A read changes nothing: no need to write it back.
    if (before && JSON.stringify(data) === JSON.stringify(JSON.parse(before)))
      return result;
    await mkdir(`${process.cwd()}/.data`, { recursive: true });
    await writeFile(`${path}.tmp`, JSON.stringify(data), { mode: 0o600 });
    await rename(`${path}.tmp`, path);
    return result;
  });
  shared.mollaDemoQueue = run.catch(() => {});
  return run;
}
export const useDemo = () => !sql || isDemo;
const madridDay = (at = new Date()) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' }).format(at);
// `reserved` counts loaves (the bake's capacity); banana bread has its own
// smaller quota, counted in halves, and pastries share one quota of pieces.
export type ActiveBake = typeof bake & {
  reserved: number;
  bananaReserved: number;
  pastryReserved: number;
  // Pieces of pa de coca: outside the bannetons, inside the oven.
  cocaReserved: number;
};
const pastryIds = ['croissant', 'pain-au-chocolat'];
const halvesOf = (i: Pick<OrderItem, 'product' | 'quantity'>) =>
  i.product === 'banana'
    ? i.quantity * 2
    : i.product === 'banana-mitad'
      ? i.quantity
      : 0;
const liveOrders = (d: Demo, bakeId: string) =>
  d.orders.filter((o) => o.bakeId === bakeId && o.status !== 'CANCELLED');
// Loaves in bannetons, from the lines (older orders counted pa de coca in
// `quantity`).
const reservedIn = (d: Demo, bakeId: string) =>
  liveOrders(d, bakeId).reduce(
    (n, o) =>
      n +
      (o.items
        ? o.items
            .filter((i) => bannetonIds.includes(i.product))
            .reduce((m, i) => m + i.quantity, 0)
        : o.quantity),
    0,
  );
const cocaIn = (d: Demo, bakeId: string) =>
  liveOrders(d, bakeId).reduce(
    (n, o) =>
      n +
      (o.items || []).reduce(
        (m, i) => m + cocaPieces(i.product, i.quantity),
        0,
      ),
    0,
  );
const bananaIn = (d: Demo, bakeId: string) =>
  liveOrders(d, bakeId).reduce(
    (n, o) => n + (o.items || []).reduce((m, i) => m + halvesOf(i), 0),
    0,
  );
const pastryIn = (d: Demo, bakeId: string) =>
  liveOrders(d, bakeId).reduce(
    (n, o) =>
      n +
      (o.items || [])
        .filter((i) => pastryIds.includes(i.product))
        .reduce((m, i) => m + i.quantity, 0),
    0,
  );
// The local demo always shows the next bake still taking orders (of the
// requested weekday, when a test asks for one).
const demoDates = (d: Pick<Demo, 'bakeDay'>) => {
  let plan = weeklyCyclePlan();
  while (d.bakeDay !== undefined && madridWeekday(plan.pickupAt) !== d.bakeDay)
    plan = weeklyCyclePlan(new Date(Date.parse(plan.deadline) + 60000));
  return {
    pickupDate: plan.pickupAt,
    deadline: plan.deadline,
    // Open since today, even when a test asks for a later bake day.
    opensAt: madridIso(weeklyCyclePlan().today, '00:00'),
  };
};
// A card order not paid in time gives its loaves back.
const expireDemo = (d: Demo, now = Date.now()) => {
  for (const o of d.orders)
    if (
      o.status === 'PENDING_PAYMENT' &&
      Date.parse(o.paymentExpiresAt || '') < now
    ) {
      o.status = 'CANCELLED';
      o.payment = { ...o.payment!, status: 'FAILED' };
    }
};
const demoBake = (d: Demo): ActiveBake => (
  expireDemo(d),
  {
    ...bake,
    ...demoDates(d),
    status: d.bakeStatus || bake.status,
    reserved: reservedIn(d, bake.id),
    bananaReserved: bananaIn(d, bake.id),
    pastryReserved: pastryIn(d, bake.id),
    cocaReserved: cocaIn(d, bake.id),
  }
);
const reservedSql = sql
  ? sql`COALESCE((SELECT SUM(i.quantity) FROM orders o JOIN order_items i ON i.order_id=o.id WHERE o.bake_id=b.id AND o.status!='CANCELLED' AND i.product_id IN ${sql(bannetonIds)}),0)::int AS reserved,
        COALESCE((SELECT SUM(CASE i.product_id WHEN 'pa_de_coca' THEN i.quantity WHEN 'pa_de_coca_pack' THEN i.quantity*2 ELSE 0 END) FROM orders o JOIN order_items i ON i.order_id=o.id WHERE o.bake_id=b.id AND o.status!='CANCELLED'),0)::int AS coca_reserved,
        COALESCE((SELECT SUM(CASE i.product_id WHEN 'banana' THEN i.quantity*2 WHEN 'banana-mitad' THEN i.quantity ELSE 0 END) FROM orders o JOIN order_items i ON i.order_id=o.id WHERE o.bake_id=b.id AND o.status!='CANCELLED'),0)::int AS banana_reserved,
        COALESCE((SELECT SUM(i.quantity) FROM orders o JOIN order_items i ON i.order_id=o.id WHERE o.bake_id=b.id AND o.status!='CANCELLED' AND i.product_id IN ('croissant','pain-au-chocolat')),0)::int AS pastry_reserved`
  : null;
// The database decides the active bake: the next pickup still taking orders
// (once Thursday's close passes, that is the following week's), else the next
// pickup not yet completed, or the most recent one so the page shows "closed"
// until the next is created.
const activeBakeRow = (db: postgres.Sql) => db`
    SELECT b.*, ${reservedSql!}
    FROM bakes b, LATERAL (SELECT b.status!='COMPLETED' AND b.pickup_date > now() - interval '12 hours' AS upcoming) u
    ORDER BY u.upcoming DESC, (u.upcoming AND b.deadline > now()) DESC, CASE WHEN u.upcoming THEN b.pickup_date END ASC, b.pickup_date DESC
    LIMIT 1`;
const toBake = (b: postgres.Row): ActiveBake => ({
  id: b.id as string,
  number: b.number as string,
  status: b.status as BakeState,
  capacity: b.capacity as number,
  deadline: new Date(b.deadline).toISOString(),
  opensAt: new Date(b.opens_at).toISOString(),
  pickupDate: new Date(b.pickup_date).toISOString(),
  pickupWindow: (b.pickup_window as string | null) || brand.pickupWindow,
  reserved: b.reserved as number,
  bananaReserved: (b.banana_reserved as number) || 0,
  pastryReserved: (b.pastry_reserved as number) || 0,
  cocaReserved: (b.coca_reserved as number) || 0,
});
// Card orders not paid in time give their loaves back. Cheap (a partial
// index), so it runs wherever the stock is read; the payment is then marked
// FAILED. Should Mollie still report it paid, settlePayment takes it back
// if the oven has room, and refunds it if not.
export async function expireUnpaid() {
  if (useDemo()) return demo((d) => expireDemo(d));
  await sql!`
    UPDATE orders SET status='CANCELLED',
      snapshot=jsonb_set(jsonb_set(snapshot,'{status}','"CANCELLED"'),'{payment,status}','"FAILED"')
    WHERE status='PENDING_PAYMENT' AND payment_expires_at < now()`;
}
export async function currentBake(): Promise<ActiveBake> {
  if (useDemo()) return demo(demoBake);
  await expireUnpaid().catch((e) =>
    console.error(
      'Expiring unpaid orders failed',
      e instanceof Error ? e.message : e,
    ),
  );
  let [b] = await activeBakeRow(sql!);
  // Whenever the bake on show is not the one due, is not taking orders or
  // does not close when the calendar says (the cron has not run, or failed,
  // a row was left closed, or the closing day changed), reconcile
  // now: there is never a moment without a bake to reserve.
  const { pickupDate: due, deadline } = weeklyCyclePlan();
  if (
    !b ||
    new Date(b.deadline).getTime() <= Date.now() ||
    new Date(b.deadline).getTime() !== Date.parse(deadline) ||
    !['OPEN', 'SOLD_OUT'].includes(b.status as string) ||
    madridDay(new Date(b.pickup_date)) !== due
  ) {
    try {
      await runWeeklyBakeCycle();
      [b] = await activeBakeRow(sql!);
    } catch (e) {
      console.error(
        'Opening the next bake failed',
        e instanceof Error ? e.message : e,
      );
    }
  }
  if (!b) throw new Error('La próxima hornada todavía se está preparando.');
  return toBake(b);
}
// A bake that takes orders on a page of its own: the one on show or an early
// bake (Christmas). Null for any other id.
export async function bookableBake(id: string): Promise<ActiveBake | null> {
  if (useDemo()) return demo((d) => (id === bake.id ? demoBake(d) : null));
  const [b] =
    await sql!`SELECT b.*, ${reservedSql!} FROM bakes b WHERE b.id=${id}`;
  if (!b) return null;
  const [active] = await activeBakeRow(sql!);
  if (
    active?.id !== b.id &&
    !isEarlyBakeDate(madridDay(new Date(b.pickup_date)))
  )
    return null;
  return toBake(b);
}
// The early bake with this pickup date (Madrid), created if it is due.
export async function earlyBake(date: string): Promise<ActiveBake | null> {
  if (useDemo()) return demo((d) => demoBake(d));
  const find = () =>
    sql!`SELECT b.*, ${reservedSql!} FROM bakes b WHERE (b.pickup_date AT TIME ZONE 'Europe/Madrid')::date=${date}::date ORDER BY b.pickup_date LIMIT 1`;
  let [b] = await find();
  if (!b) {
    await runWeeklyBakeCycle();
    [b] = await find();
  }
  return b ? toBake(b) : null;
}
export async function listBakes(): Promise<ActiveBake[]> {
  if (useDemo()) return demo((d) => [demoBake(d)]);
  const rows =
    await sql!`SELECT b.*, ${reservedSql!} FROM bakes b ORDER BY b.pickup_date DESC LIMIT 12`;
  return rows.map(toBake);
}
// Lines of an order, priced from the catalog and named in the buyer's language.
// `business`: the business price list (config.ts), for an order noted from
// the panel for a café or restaurant.
function itemsFor(
  input: ReservationInput,
  lang: Lang,
  business = false,
): OrderItem[] {
  const names = ui[lang].catalog;
  const { whole, half } = bananaSplit(input.banana);
  const lines: [string, number, string][] = [
    ['clasica', input.quantity, names.loaf],
    ['masa-madre', input.sourdough || 0, names.sourdough],
    ['integral', input.wholegrain || 0, names.wholegrain],
    ...extraBreadIds.map(
      (id) =>
        [id, input[id] || 0, extraBreadName(lang, id)] as [
          string,
          number,
          string,
        ],
    ),
    ['banana', whole, names.bananaWhole],
    ['banana-mitad', half, names.bananaHalf],
    ['croissant', input.croissant, names.croissant],
    ['pain-au-chocolat', input.pain, names.pain],
  ];
  return lines
    .filter(([, quantity]) => quantity > 0)
    .map(([product, quantity, name]) => ({
      product,
      name,
      quantity,
      unitPrice: priceFor(product, business),
    }));
}
const assertBanana = (reserved: number, halves: number) => {
  if (halves > 0 && reserved + halves > BANANA_HALVES_PER_BAKE)
    throw new AppError('bananaCapacity');
};
const assertPastry = (reserved: number, units: number) => {
  if (units > 0 && reserved + units > PASTRY_UNITS_PER_BAKE)
    throw new AppError('pastryCapacity');
};
// The evening round only runs on Wednesdays (home delivery and pickup).
const assertSlot = (
  input: { slot?: string },
  _town: unknown,
  pickupDate: string,
) => {
  if (input.slot === 'evening' && !isWednesday(pickupDate))
    throw new AppError('slot');
};
// Barcelona: Saturdays only, from a minimum order. The owner's panel may
// note any order by hand; a pa fix was checked when it was created.
const assertBarcelona = (
  input: { town?: string },
  town: unknown,
  pickupDate: string,
  subtotal: number,
  opts: { owner?: boolean; standing?: boolean },
) => {
  if (!town || !isBarcelona(input.town!) || opts.owner) return;
  if (!deliversOn(input.town!, pickupDate)) throw new AppError('barcelonaDay');
  if (!opts.standing && subtotal < BARCELONA_MINIMUM)
    throw new AppError('barcelonaMinimum');
};
const subtotalOf = (items: OrderItem[]) =>
  items.reduce((n, i) => n + i.unitPrice * i.quantity, 0);
// Prices come from src/lib/config.ts (what the page shows and the order
// charges). The products table only mirrors them for order_items' foreign
// key, so a row that lags behind (a migration not applied yet) is brought
// in line here instead of losing the order.
async function syncCatalog(tx: postgres.Sql, items: OrderItem[]) {
  const ids = items.map((i) => i.product);
  const rows = await tx`SELECT id, price FROM products WHERE id IN ${tx(ids)}`;
  for (const item of items) {
    const catalog = productById(item.product)?.price ?? item.unitPrice;
    const p = rows.find((r) => r.id === item.product);
    if (p && p.price === catalog) continue;
    const name = productById(item.product)?.name ?? item.name;
    console.warn('Catalog price synced', {
      product: item.product,
      from: p?.price ?? null,
      to: catalog,
    });
    await tx`INSERT INTO products (id, name, price) VALUES (${item.product}, ${name}, ${catalog})
      ON CONFLICT (id) DO UPDATE SET price = EXCLUDED.price`;
  }
}
export async function reserve(
  input: ReservationInput & { lang: Lang },
  // Set when the weekly job places the order of a "pa fix".
  standing?: { id: string; token: string; card?: boolean },
  // Set by the owner's panel to note an order in the bake that closed
  // earlier today (see lateBakeOpen).
  // `owner`: noted from the panel, so a bake the owner closed early still
  // takes it (within capacity).
  opts: { late?: boolean; owner?: boolean } = {},
): Promise<Order> {
  // Only the owner's panel notes a business order.
  if (input.business && !opts.owner) throw new AppError('invalid', 400);
  const business = !!input.business;
  // Only the owner's panel notes a delivery at 0 €.
  if (input.freeShipping && !opts.owner) throw new AppError('invalid', 400);
  if (input.ownerOrder && !opts.owner) throw new AppError('invalid', 400);
  const freeShipping = !!input.freeShipping;
  // So does a discount.
  if (input.discount && !opts.owner && !standing)
    throw new AppError('invalid', 400);
  const discount = input.discount || 0;
  const items = itemsFor(input, input.lang, business);
  // A bread off the menu (config.ts, `available: false`) cannot be ordered
  // from the page; the owner's panel still can.
  if (
    !opts.owner &&
    items.some((i) => productById(i.product)?.available === false)
  )
    throw new AppError('productUnavailable');
  const town = input.delivery === 'home' ? townById(input.town) : undefined;
  const subtotal = subtotalOf(items);
  // A business never pays the delivery fee, nor an early customer the owner
  // marks with «envío 0 €».
  const shipping =
    town && !business && !freeShipping
      ? shippingFor(town.id, subtotal, { standing: !!standing })
      : 0;
  // Never more than what the order costs.
  if (discount > subtotal + shipping) throw new AppError('discount');
  const rules = { owner: opts.owner, standing: !!standing };
  // The owner's panel is always paid on delivery. A pa fix by card is a
  // confirmed order from the start: its card is charged at the bake's close.
  const method = standing?.card
    ? 'card'
    : opts.owner || standing
      ? 'cash'
      : input.payment || 'cash';
  const card = method === 'card' && !standing;
  const payment: OrderPayment = {
    method,
    status: card ? 'PENDING' : 'DUE',
  };
  const holdUntil = card
    ? new Date(Date.now() + PAYMENT_HOLD_MINUTES * 60000).toISOString()
    : null;
  // Whoever did not collect an order (and did not warn) pays by card, when
  // card payment is on.
  const mustPrepay = !card && !opts.owner && !standing && cardEnabled();
  const order: Order = {
    id: randomUUID(),
    code: '',
    requestId: input.requestId,
    bakeId: input.bakeId,
    name: input.name,
    email: input.email,
    phone: input.phone,
    // Loaves of every bread: what the bake's capacity counts.
    quantity: bannetonOf(input),
    product: items[0]!.product,
    productName: items[0]!.name,
    total: subtotal + shipping - discount,
    shipping,
    ...(discount ? { discount } : {}),
    items,
    pickupDate: bake.pickupDate,
    pickupAddress: town
      ? ui[input.lang].reserve.deliveryLabel(town.name)
      : brand.pickupLabel[input.lang],
    pickupWindow: orderWindow(
      input.slot ?? 'midday',
      bake.pickupDate,
      !!town,
      bake.pickupWindow,
    ),
    delivery: town
      ? {
          town: town.name,
          address: input.address,
          ...(input.notes ? { notes: input.notes } : {}),
        }
      : undefined,
    cancelToken: randomUUID(),
    subscription: standing ? { token: standing.token } : undefined,
    source: input.source,
    ...(business ? { business: true } : {}),
    ...(freeShipping ? { freeShipping: true } : {}),
    status: card ? 'PENDING_PAYMENT' : 'CONFIRMED',
    createdAt: new Date().toISOString(),
    payment,
    emailStatus: 'PENDING',
    lang: input.lang,
  };
  if (useDemo())
    return demo((d) => {
      const prior = d.orders.find((o) => o.requestId === input.requestId);
      if (prior) {
        if (prior.email !== input.email) throw new AppError('invalid', 400);
        return prior;
      }
      if (input.bakeId !== bake.id || opts.late)
        throw new AppError('bakeChanged');
      expireDemo(d);
      if (
        mustPrepay &&
        (d.prepay || []).some((p) => p.phone === phoneKey(input.phone))
      )
        throw new AppError('prepayRequired');
      order.pickupDate = demoDates(d).pickupDate;
      assertSlot(input, town, order.pickupDate);
      assertBarcelona(input, town, order.pickupDate, subtotal, rules);
      order.pickupWindow = orderWindow(
        input.slot ?? 'midday',
        order.pickupDate,
        !!town,
        bake.pickupWindow,
      );
      const status = d.bakeStatus || bake.status;
      assertCapacity(
        {
          ...bake,
          ...demoDates(d),
          status: opts.owner && status === 'SOLD_OUT' ? 'OPEN' : status,
        },
        reservedIn(d, bake.id),
        bannetonOf(input),
        Date.now(),
        bannetonOf(input) === 0 && cocaOf(input) > 0,
      );
      assertOven(reservedIn(d, bake.id) + cocaIn(d, bake.id), loavesOf(input));
      assertBanana(bananaIn(d, bake.id), input.banana);
      assertPastry(pastryIn(d, bake.id), input.croissant + input.pain);
      const seen = d.orders.some(
        (o) => o.email === input.email && o.status !== 'CANCELLED',
      );
      order.firstOrder = standingVoucher.active && !seen && !business;
      do order.code = pickupCode(bake.number, randomBytes(4));
      while (d.orders.some((o) => o.code === order.code));
      if (referralGift.active && !business) {
        const codes = (d.referralCodes ||= {});
        const refs = (d.referrals ||= []);
        if (!codes[input.email]) {
          let code;
          do code = referralCode(randomBytes(6));
          while (Object.values(codes).includes(code));
          codes[input.email] = code;
        }
        order.referralCode = codes[input.email];
        const referrer = Object.entries(codes).find(
          ([email, code]) => code === input.ref && email !== input.email,
        )?.[0];
        if (referrer && !seen && !standing) {
          order.invited = true;
          refs.push({ orderId: order.id, referrerEmail: referrer });
        }
        const byId = (id?: string | null) => d.orders.find((o) => o.id === id);
        const earned = refs
          .filter((r) => {
            const friend = byId(r.orderId);
            return (
              r.referrerEmail === input.email &&
              friend?.status !== 'CANCELLED' &&
              Date.parse(friend?.pickupDate || '') < Date.now() &&
              (!r.rewardOrderId ||
                byId(r.rewardOrderId)?.status === 'CANCELLED')
            );
          })
          .slice(0, referralGift.maxPerOrder);
        for (const r of earned) r.rewardOrderId = order.id;
        if (earned.length) order.referralGifts = earned.length;
      }
      d.orders.push({ ...order, paymentExpiresAt: holdUntil });
      return order;
    });
  const result = await sql!.begin(async (tx) => {
    const [b] =
      await tx`SELECT * FROM bakes WHERE id=${input.bakeId} FOR UPDATE`;
    if (!b) throw new AppError('bakeChanged');
    const [prior] =
      await tx`SELECT snapshot FROM orders WHERE request_id=${input.requestId}`;
    if (prior) {
      const previous = prior.snapshot as Order;
      if (previous.email !== input.email) throw new AppError('invalid', 400);
      return previous;
    }
    // Only the bake the page shows accepts orders, even if another is open,
    // and the early bakes (Christmas) on their own page.
    // The owner's panel may note an order in any bake not yet baked: the
    // one closed today or any other the owner picks (Christmas, next week).
    const late =
      opts.late &&
      (lateBakeOpen({
        status: b.status,
        deadline: new Date(b.deadline).toISOString(),
      }) ||
        (!!opts.owner &&
          ownerCanNote({
            status: b.status,
            pickupDate: new Date(b.pickup_date).toISOString(),
          })));
    if (opts.late && !late) throw new AppError('bakeChanged');
    if (
      mustPrepay &&
      (
        await tx`SELECT 1 FROM prepay_required WHERE phone=${phoneKey(input.phone)}`
      ).length
    )
      throw new AppError('prepayRequired');
    // Unpaid card orders of this bake give their loaves back before counting.
    await tx`
      UPDATE orders SET status='CANCELLED',
        snapshot=jsonb_set(jsonb_set(snapshot,'{status}','"CANCELLED"'),'{payment,status}','"FAILED"')
      WHERE bake_id=${input.bakeId} AND status='PENDING_PAYMENT' AND payment_expires_at < now()`;
    const [active] = await activeBakeRow(tx as unknown as postgres.Sql);
    if (
      !late &&
      active?.id !== b.id &&
      !isEarlyBakeDate(madridDay(new Date(b.pickup_date)))
    )
      throw new AppError('bakeChanged');
    const [count] =
      await tx`SELECT COALESCE(SUM(i.quantity) FILTER (WHERE i.product_id IN ${tx(bannetonIds)}),0)::int AS n,
        COALESCE(SUM(CASE i.product_id WHEN 'pa_de_coca' THEN i.quantity WHEN 'pa_de_coca_pack' THEN i.quantity*2 ELSE 0 END),0)::int AS coca,
        COALESCE(SUM(CASE i.product_id WHEN 'banana' THEN i.quantity*2 WHEN 'banana-mitad' THEN i.quantity ELSE 0 END),0)::int AS banana,
        COALESCE(SUM(i.quantity) FILTER (WHERE i.product_id IN ('croissant','pain-au-chocolat')),0)::int AS pastry
        FROM orders o JOIN order_items i ON i.order_id=o.id WHERE o.bake_id=${input.bakeId} AND o.status!='CANCELLED'`;
    // A late order skips the closed state, not the oven's capacity; so does
    // the owner's own order in a bake they closed early (SOLD_OUT).
    const ownerInSoldOut =
      opts.owner &&
      b.status === 'SOLD_OUT' &&
      Date.parse(new Date(b.deadline).toISOString()) > Date.now();
    if (late || ownerInSoldOut) {
      if ((count?.n || 0) + bannetonOf(input) > b.capacity)
        throw new AppError('capacity');
    } else
      assertCapacity(
        {
          status: b.status,
          capacity: b.capacity,
          opensAt: new Date(b.opens_at).toISOString(),
          deadline: new Date(b.deadline).toISOString(),
        },
        count?.n || 0,
        bannetonOf(input),
        Date.now(),
        bannetonOf(input) === 0 && cocaOf(input) > 0,
      );
    assertOven((count?.n || 0) + (count?.coca || 0), loavesOf(input));
    assertBanana(count?.banana || 0, input.banana);
    assertPastry(count?.pastry || 0, input.croissant + input.pain);
    const [seen] =
      await tx`SELECT 1 FROM orders o JOIN customers c ON c.id=o.customer_id WHERE c.email=${input.email} AND o.status!='CANCELLED' LIMIT 1`;
    order.firstOrder = standingVoucher.active && !seen && !business;
    order.pickupDate = new Date(b.pickup_date).toISOString();
    assertSlot(input, town, order.pickupDate);
    assertBarcelona(input, town, order.pickupDate, subtotal, rules);
    order.pickupWindow = orderWindow(
      input.slot ?? 'midday',
      order.pickupDate,
      !!town,
      b.pickup_window || brand.pickupWindow,
    );
    // The bake row is locked, so no concurrent reservation can take the same code.
    do order.code = pickupCode(b.number, randomBytes(4));
    while ((await tx`SELECT 1 FROM orders WHERE code=${order.code}`).length);
    await syncCatalog(tx as unknown as postgres.Sql, items);
    // An existing customer keeps their stored details: anyone can type an
    // email, so a new order must not overwrite someone else's name or phone.
    // Each order snapshot keeps the details given with that order.
    const [customer] =
      await tx`INSERT INTO customers (id,email,name,phone) VALUES (${randomUUID()},${input.email},${input.name},${input.phone}) ON CONFLICT(email) DO UPDATE SET email=customers.email RETURNING id, referral_code`;
    // "Convida un veí": the buyer's own code, the friend who invited them
    // (first order only) and the gifts their delivered friends earned them.
    let referrerId: string | null = null;
    let earned: string[] = [];
    if (referralGift.active && !business) {
      let code = customer!.referral_code as string | null;
      while (!code) {
        const candidate = referralCode(randomBytes(6));
        const [row] =
          await tx`UPDATE customers SET referral_code=${candidate} WHERE id=${customer!.id} AND referral_code IS NULL AND NOT EXISTS (SELECT 1 FROM customers WHERE referral_code=${candidate}) RETURNING referral_code`;
        code = (row?.referral_code as string) || null;
      }
      order.referralCode = code;
      if (input.ref && !seen && !standing) {
        const [referrer] =
          await tx`SELECT id FROM customers WHERE referral_code=${input.ref} AND id!=${customer!.id}`;
        if (referrer) {
          referrerId = referrer.id as string;
          order.invited = true;
        }
      }
      const rows = await tx`
        SELECT r.order_id FROM referrals r
        JOIN orders f ON f.id=r.order_id JOIN bakes fb ON fb.id=f.bake_id
        LEFT JOIN orders ro ON ro.id=r.reward_order_id
        WHERE r.referrer_id=${customer!.id} AND f.status!='CANCELLED' AND fb.pickup_date < now()
          AND (r.reward_order_id IS NULL OR ro.status='CANCELLED')
        ORDER BY r.created_at LIMIT ${referralGift.maxPerOrder}
        FOR UPDATE OF r`;
      earned = rows.map((r) => r.order_id as string);
      if (earned.length) order.referralGifts = earned.length;
    }
    await tx`INSERT INTO orders (id,code,request_id,bake_id,customer_id,snapshot,status,subscription_id,cancel_token,payment_expires_at) VALUES (${order.id},${order.code},${order.requestId},${input.bakeId},${customer!.id},${tx.json(order)},${order.status},${standing?.id ?? null},${order.cancelToken!},${holdUntil})`;
    for (const item of items)
      await tx`INSERT INTO order_items (order_id,product_id,quantity,unit_price) VALUES (${order.id},${item.product},${item.quantity},${item.unitPrice})`;
    if (referrerId)
      await tx`INSERT INTO referrals (order_id, referrer_id) VALUES (${order.id}, ${referrerId})`;
    if (earned.length)
      await tx`UPDATE referrals SET reward_order_id=${order.id} WHERE order_id IN ${tx(earned)}`;
    return order;
  });
  return result as unknown as Order;
}
export async function emailStatus(id: string, status: Order['emailStatus']) {
  if (useDemo())
    return demo((d) => {
      const o = d.orders.find((o) => o.id === id);
      if (o) o.emailStatus = status;
    });
  await sql!`UPDATE orders SET snapshot=jsonb_set(snapshot,'{emailStatus}',${sql!.json(status)}) WHERE id=${id}`;
}
export type AdminOrder = Order & { reminderSentAt: string | null };
export async function ordersForBake(bakeId: string): Promise<AdminOrder[]> {
  if (useDemo())
    return demo((d) =>
      d.orders
        .filter((o) => o.bakeId === bakeId)
        .map((o) => ({ ...o, reminderSentAt: o.reminderSentAt ?? null })),
    );
  const rows =
    await sql!`SELECT snapshot, status, reminder_sent_at FROM orders WHERE bake_id=${bakeId} ORDER BY created_at`;
  return rows.map((r) => ({
    ...(r.snapshot as Order),
    status: r.status,
    reminderSentAt: r.reminder_sent_at
      ? new Date(r.reminder_sent_at).toISOString()
      : null,
  }));
}
// Collected can be undone at the pickup point; a cancelled order stays
// cancelled because its loaves may already belong to someone else.
export async function setOrderStatus(
  id: string,
  to: 'COLLECTED' | 'CANCELLED' | 'CONFIRMED',
) {
  const from = to === 'CONFIRMED' ? 'COLLECTED' : 'CONFIRMED';
  // Returns the updated order (or null if it had already changed), so the
  // caller can tell the customer about a cancellation.
  if (useDemo())
    return demo((d): Order | null => {
      const o = d.orders.find((o) => o.id === id && o.status === from);
      if (o) o.status = to;
      return o ? { ...o } : null;
    });
  const [row] =
    await sql!`UPDATE orders SET status=${to},snapshot=jsonb_set(snapshot,'{status}',${sql!.json(to)}) WHERE id=${id} AND status=${from} RETURNING snapshot`;
  return row ? (row.snapshot as Order) : null;
}
// Moves an order to another bake (an order noted in the wrong one), so it
// stops taking a loaf from the bake it was in. Pickup date and window follow
// the new bake; the code keeps its old number, as the customer already has it.
export async function moveOrder(id: string, toBakeId: string) {
  const follow = (o: Order, pickupDate: string, window: string) => ({
    ...o,
    bakeId: toBakeId,
    pickupDate,
    pickupWindow: orderWindow(
      o.pickupWindow === eveningWindow && isWednesday(o.pickupDate)
        ? 'evening'
        : 'midday',
      pickupDate,
      !!o.delivery,
      window,
    ),
  });
  if (useDemo())
    return demo((d): Order | null => {
      const i = d.orders.findIndex((o) => o.id === id);
      if (i < 0 || toBakeId !== bake.id) return null;
      d.orders[i] = follow(
        d.orders[i]!,
        demoDates(d).pickupDate,
        bake.pickupWindow,
      );
      return d.orders[i]!;
    });
  return sql!.begin(async (tx) => {
    const [b] = await tx`SELECT * FROM bakes WHERE id=${toBakeId}`;
    const [row] =
      await tx`SELECT snapshot FROM orders WHERE id=${id} AND bake_id!=${toBakeId} FOR UPDATE`;
    if (!b || !row) return null;
    const moved = follow(
      row.snapshot as Order,
      new Date(b.pickup_date).toISOString(),
      (b.pickup_window as string | null) || brand.pickupWindow,
    );
    await tx`UPDATE orders SET bake_id=${toBakeId}, snapshot=${tx.json(moved)} WHERE id=${id}`;
    return moved;
  });
}
// The owner stops orders before the scheduled close ("I already have enough
// for this bake"). SOLD_OUT is the state the reconciliation keeps: the shop
// shows the bake as sold out until its usual close, when the next one opens
// as always. Only a bake still taking orders; reopening undoes it before the
// close. Returns whether anything changed.
export async function setBakeTakingOrders(id: string, open: boolean) {
  const [from, to] = open ? ['SOLD_OUT', 'OPEN'] : ['OPEN', 'SOLD_OUT'];
  if (useDemo())
    return demo((d) => {
      const current = d.bakeStatus || bake.status;
      if (id !== bake.id || current !== from) return false;
      if (Date.parse(demoDates(d).deadline) <= Date.now()) return false;
      d.bakeStatus = to as BakeState;
      return true;
    });
  const rows =
    await sql!`UPDATE bakes SET status=${to} WHERE id=${id} AND status=${from} AND deadline > now() RETURNING id`;
  return rows.length > 0;
}
// The owner changes an order by hand (a loaf more or less at the last
// minute, another address, a typo in the phone). Its lines are replaced, so
// the bake's count, the panel and the kneading sheet follow at once; the code,
// the bake and the gifts stay. Lines already in the order keep the price they
// were sold at. Growing still respects the bake's quotas (the oven does not
// get bigger after the close); shrinking always works. No email goes out.
// Returns null when the order does not exist or was cancelled.
export async function editOrder(
  id: string,
  input: ReservationInput,
): Promise<Order | null> {
  const build = (o: Order, pickupDate: string, bakeWindow: string): Order => {
    const lang = o.lang || 'es';
    // Marking it as a business order (or undoing it) prices every line again;
    // otherwise the lines already in it keep their price.
    const business = !!input.business;
    const sold =
      business === !!o.business
        ? new Map(orderItems(o).map((i) => [i.product, i.unitPrice]))
        : new Map<string, number>();
    const items = itemsFor(input, lang, business).map((i) => ({
      ...i,
      unitPrice: sold.get(i.product) ?? i.unitPrice,
    }));
    if (!items.length) throw new AppError('empty');
    const town = input.delivery === 'home' ? townById(input.town) : undefined;
    assertSlot(input, town, pickupDate);
    // The fee follows the edited order, except on orders that never paid one:
    // a pa fix, or an order made before delivery had a fee.
    const subtotal = subtotalOf(items);
    // «Envío 0 €», ticked or unticked in the panel, sets it to 0 or back.
    const freeShipping = !!input.freeShipping;
    const shipping =
      town && o.shipping !== undefined && !business && !freeShipping
        ? shippingFor(town.id, subtotal, { standing: !!o.subscription })
        : 0;
    const kept: Order = { ...o };
    delete kept.delivery;
    if (business) kept.business = true;
    else delete kept.business;
    if (freeShipping) kept.freeShipping = true;
    else delete kept.freeShipping;
    // The discount is set, changed or taken away with the edit.
    const discount = input.discount || 0;
    if (discount > subtotal + shipping) throw new AppError('discount');
    if (discount) kept.discount = discount;
    else delete kept.discount;
    return {
      ...kept,
      name: input.name,
      phone: input.phone,
      email: input.email,
      quantity: bannetonOf(input),
      product: items[0]!.product,
      productName: items[0]!.name,
      total: subtotal + shipping - discount,
      ...(o.shipping !== undefined ? { shipping } : {}),
      items,
      pickupAddress: town
        ? ui[lang].reserve.deliveryLabel(town.name)
        : brand.pickupLabel[lang],
      pickupWindow: orderWindow(
        input.slot ?? 'midday',
        pickupDate,
        !!town,
        bakeWindow,
      ),
      ...(town
        ? {
            delivery: {
              town: town.name,
              address: input.address,
              ...(input.notes ? { notes: input.notes } : {}),
            },
          }
        : {}),
    };
  };
  // Only what grows is checked, against the rest of the bake's orders.
  const assertRoom = (
    before: Order,
    after: Order,
    others: { n: number; banana: number; pastry: number; coca: number },
    capacity: number,
  ) => {
    // From the lines: an older order counted its pa de coca in `quantity`.
    const loaves = (o: Order) =>
      orderItems(o)
        .filter((i) => bannetonIds.includes(i.product))
        .reduce((n, i) => n + i.quantity, 0);
    const coca = (o: Order) =>
      orderItems(o).reduce((n, i) => n + cocaPieces(i.product, i.quantity), 0);
    const halves = (o: Order) =>
      orderItems(o).reduce((n, i) => n + halvesOf(i), 0);
    const pastries = (o: Order) =>
      orderItems(o)
        .filter((i) => pastryIds.includes(i.product))
        .reduce((n, i) => n + i.quantity, 0);
    if (loaves(after) > loaves(before) && others.n + loaves(after) > capacity)
      throw new AppError('capacity');
    if (loaves(after) + coca(after) > loaves(before) + coca(before))
      assertOven(others.n + others.coca, loaves(after) + coca(after));
    if (halves(after) > halves(before))
      assertBanana(others.banana, halves(after));
    if (pastries(after) > pastries(before))
      assertPastry(others.pastry, pastries(after));
  };
  if (useDemo())
    return demo((d): Order | null => {
      const i = d.orders.findIndex(
        (o) => o.id === id && o.status !== 'CANCELLED',
      );
      if (i < 0) return null;
      const before = d.orders[i]!;
      const after = build(
        before,
        before.pickupDate,
        before.delivery ? bake.pickupWindow : before.pickupWindow,
      );
      const rest = { ...d, orders: d.orders.filter((o) => o.id !== id) };
      assertRoom(
        before,
        after,
        {
          n: reservedIn(rest, before.bakeId),
          banana: bananaIn(rest, before.bakeId),
          pastry: pastryIn(rest, before.bakeId),
          coca: cocaIn(rest, before.bakeId),
        },
        bake.capacity,
      );
      d.orders[i] = after;
      return after;
    });
  return sql!.begin(async (tx) => {
    const [row] =
      await tx`SELECT snapshot, bake_id, status FROM orders WHERE id=${id}`;
    if (!row || row.status === 'CANCELLED') return null;
    // Lock the bake first, as a reservation does, then the order.
    const [b] =
      await tx`SELECT * FROM bakes WHERE id=${row.bake_id as string} FOR UPDATE`;
    const [locked] =
      await tx`SELECT snapshot, status FROM orders WHERE id=${id} FOR UPDATE`;
    if (!b || !locked || locked.status === 'CANCELLED') return null;
    const before = {
      ...(locked.snapshot as Order),
      status: locked.status as Order['status'],
    };
    const after = build(
      before,
      new Date(b.pickup_date).toISOString(),
      (b.pickup_window as string | null) || brand.pickupWindow,
    );
    const [others] =
      await tx`SELECT COALESCE(SUM(i.quantity) FILTER (WHERE i.product_id IN ${tx(bannetonIds)}),0)::int AS n,
        COALESCE(SUM(CASE i.product_id WHEN 'pa_de_coca' THEN i.quantity WHEN 'pa_de_coca_pack' THEN i.quantity*2 ELSE 0 END),0)::int AS coca,
        COALESCE(SUM(CASE i.product_id WHEN 'banana' THEN i.quantity*2 WHEN 'banana-mitad' THEN i.quantity ELSE 0 END),0)::int AS banana,
        COALESCE(SUM(i.quantity) FILTER (WHERE i.product_id IN ('croissant','pain-au-chocolat')),0)::int AS pastry
        FROM orders o JOIN order_items i ON i.order_id=o.id
        WHERE o.bake_id=${b.id as string} AND o.status!='CANCELLED' AND o.id!=${id}`;
    assertRoom(
      before,
      after,
      {
        n: others?.n || 0,
        banana: others?.banana || 0,
        pastry: others?.pastry || 0,
        coca: others?.coca || 0,
      },
      b.capacity as number,
    );
    await syncCatalog(tx as unknown as postgres.Sql, after.items!);
    // A new email belongs to another customer: the order follows it.
    let customerId: string | null = null;
    if (after.email !== before.email) {
      const [customer] =
        await tx`INSERT INTO customers (id,email,name,phone) VALUES (${randomUUID()},${after.email},${after.name},${after.phone}) ON CONFLICT(email) DO UPDATE SET email=customers.email RETURNING id`;
      customerId = customer!.id as string;
    }
    await tx`UPDATE orders SET snapshot=${tx.json(after)}${customerId ? tx`, customer_id=${customerId}` : tx``} WHERE id=${id}`;
    await tx`DELETE FROM order_items WHERE order_id=${id}`;
    for (const item of after.items!)
      await tx`INSERT INTO order_items (order_id,product_id,quantity,unit_price) VALUES (${id},${item.product},${item.quantity},${item.unitPrice})`;
    return after;
  });
}
export type WaitlistTokens = { confirm: string; unsubscribe: string };
// Returns tokens when a confirmation email should go out: a new pending
// subscriber, or one still pending an hour after the last email.
export async function joinWaitlist(
  email: string,
  source: string,
  lang: Lang,
  confirmed: boolean,
): Promise<WaitlistTokens | null> {
  const confirm = randomUUID();
  const unsubscribe = randomUUID();
  if (useDemo())
    return demo((d) => {
      const now = new Date();
      const prior = d.waitlist.find((s) => s.email === email);
      if (!prior) {
        d.waitlist.push({
          email,
          source,
          lang,
          token: unsubscribe,
          confirmToken: confirm,
          confirmedAt: confirmed ? now.toISOString() : null,
          subscribedAt: now.toISOString(),
        });
        return confirmed ? null : { confirm, unsubscribe };
      }
      if (
        prior.confirmedAt !== null ||
        Date.parse(prior.subscribedAt) > now.getTime() - 3600000
      )
        return null;
      prior.subscribedAt = now.toISOString();
      return { confirm: prior.confirmToken!, unsubscribe: prior.token };
    });
  const [row] = await sql!`
    INSERT INTO waitlist_subscribers (email,source,consent_version,unsubscribe_token,confirm_token,confirmed_at,lang)
    VALUES (${email},${source},'2026-09-15',${unsubscribe},${confirm},${confirmed ? new Date() : null},${lang})
    ON CONFLICT(email) DO UPDATE SET subscribed_at=now(), lang=EXCLUDED.lang
    WHERE waitlist_subscribers.confirmed_at IS NULL AND waitlist_subscribers.subscribed_at < now() - interval '1 hour'
    RETURNING confirm_token, unsubscribe_token, confirmed_at`;
  if (row?.confirmed_at)
    await sql!`DELETE FROM email_optouts WHERE email=${email}`;
  if (!row || row.confirmed_at) return null;
  return { confirm: row.confirm_token, unsubscribe: row.unsubscribe_token };
}
export async function confirmWaitlist(token: string) {
  if (useDemo())
    return demo((d) => {
      const s = d.waitlist.find((s) => s.confirmToken === token);
      if (s) s.confirmedAt ||= new Date().toISOString();
      return !!s;
    });
  const rows =
    await sql!`UPDATE waitlist_subscribers SET confirmed_at=COALESCE(confirmed_at, now()) WHERE confirm_token=${token} RETURNING email`;
  // Confirming the list is their own new consent: it lifts a stop the owner
  // noted earlier.
  if (rows.length)
    await sql!`DELETE FROM email_optouts WHERE email=${rows[0]!.email as string}`;
  return rows.length > 0;
}
export async function unsubscribe(token: string) {
  if (useDemo())
    return demo((d) => {
      d.waitlist = d.waitlist.filter((s) => s.token !== token);
    });
  await sql!`DELETE FROM waitlist_subscribers WHERE unsubscribe_token=${token}`;
}
export async function waitlistCounts() {
  if (useDemo())
    return demo((d) => ({
      confirmed: d.waitlist.filter((s) => s.confirmedAt !== null).length,
      pending: d.waitlist.filter((s) => s.confirmedAt === null).length,
    }));
  const [r] =
    await sql!`SELECT COUNT(*) FILTER (WHERE confirmed_at IS NOT NULL)::int AS confirmed, COUNT(*) FILTER (WHERE confirmed_at IS NULL)::int AS pending FROM waitlist_subscribers`;
  return { confirmed: r!.confirmed as number, pending: r!.pending as number };
}
// Daily counters only: no visitor identifier, IP or cookie is stored.
export async function recordEvent(event: string, source: string) {
  const day = madridDay();
  if (useDemo())
    return demo((d) => {
      const key = `${day}|${event}|${source}`;
      d.events = { ...d.events, [key]: (d.events?.[key] || 0) + 1 };
    });
  await sql!`INSERT INTO analytics_daily (day,event,source,count) VALUES (${day},${event},${source},1) ON CONFLICT(day,event,source) DO UPDATE SET count=analytics_daily.count+1`;
}
export async function funnel(days = 28) {
  const since = madridDay(new Date(Date.now() - days * 86400000));
  if (useDemo())
    return demo((d) => {
      const totals: Record<string, number> = {};
      for (const [key, n] of Object.entries(d.events || {})) {
        const [day, event] = key.split('|');
        if (day! >= since) totals[event!] = (totals[event!] || 0) + n;
      }
      return totals;
    });
  const rows =
    await sql!`SELECT event, SUM(count)::int AS n FROM analytics_daily WHERE day >= ${since} GROUP BY event`;
  return Object.fromEntries(rows.map((r) => [r.event, r.n])) as Record<
    string,
    number
  >;
}
export async function rateLimit(scopeAndIp: string, limit = 12) {
  const key = createHash('sha256')
    .update(scopeAndIp + '|' + new Date().toISOString().slice(0, 10))
    .digest('hex');
  if (useDemo())
    return demo((d) => {
      const now = Date.now();
      const record = d.limits[key];
      const entry =
        record && record.until > now
          ? record
          : { count: 0, until: now + 600000 };
      entry.count++;
      d.limits[key] = entry;
      return entry.count <= limit;
    });
  const [r] =
    await sql!`INSERT INTO request_limits (key,count,resets_at) VALUES (${key},1,now()+interval '10 minutes') ON CONFLICT(key) DO UPDATE SET count=CASE WHEN request_limits.resets_at<now() THEN 1 ELSE request_limits.count+1 END,resets_at=CASE WHEN request_limits.resets_at<now() THEN now()+interval '10 minutes' ELSE request_limits.resets_at END RETURNING count`;
  return r!.count <= limit;
}
// Daily job helpers. Reminders are claimed before sending so two overlapping
// runs never email the same customer twice.
export async function claimReminders(): Promise<Order[]> {
  if (useDemo())
    return demo((d) =>
      d.orders.filter((o) => {
        if (o.status !== 'CONFIRMED' || o.reminderSentAt) return false;
        if (!reminderDue(o.pickupDate)) return false;
        o.reminderSentAt = new Date().toISOString();
        return true;
      }),
    );
  const rows = await sql!`
    UPDATE orders o SET reminder_sent_at=now() FROM bakes b
    WHERE o.bake_id=b.id AND o.status='CONFIRMED' AND o.reminder_sent_at IS NULL
      AND b.pickup_date > now() AND b.pickup_date <= now() + make_interval(hours => ${reminderWindowHours})
    RETURNING o.snapshot`;
  return rows.map((r) => r.snapshot as Order);
}
export async function releaseReminder(id: string) {
  if (useDemo())
    return demo((d) => {
      const o = d.orders.find((o) => o.id === id);
      if (o) o.reminderSentAt = null;
    });
  await sql!`UPDATE orders SET reminder_sent_at=NULL WHERE id=${id}`;
}
export async function unsentConfirmations(): Promise<Order[]> {
  if (useDemo()) return [];
  const rows = await sql!`
    SELECT o.snapshot FROM orders o JOIN bakes b ON b.id=o.bake_id
    WHERE o.status='CONFIRMED' AND o.snapshot->>'emailStatus' IN ('FAILED','PENDING')
      AND o.created_at < now() - interval '10 minutes' AND b.pickup_date > now()`;
  return rows.map((r) => r.snapshot as Order);
}
export async function cleanup() {
  if (useDemo()) return;
  await sql!`DELETE FROM request_limits WHERE resets_at < now() - interval '1 day'`;
  // A pa fix whose card was never authorised.
  await sql!`DELETE FROM subscriptions s WHERE s.status='PENDING' AND s.created_at < now() - interval '2 days'
    AND NOT EXISTS (SELECT 1 FROM orders o WHERE o.subscription_id=s.id)`;
  // Unconfirmed sign-ups hold an email without consent: drop them after a week.
  await sql!`DELETE FROM waitlist_subscribers WHERE confirmed_at IS NULL AND subscribed_at < now() - interval '7 days'`;
}

const madridClock = (at: Date) =>
  new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Madrid',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(at);

const bakeId = (n: number) => `hornada-${String(n).padStart(3, '0')}`;

export type WeeklyCycleResult = {
  closed: number;
  completed: number;
  created: string | null;
  active: string | null;
};

// Reconciles the weekly lifecycle. An advisory transaction lock and the
// pickup-date lookup make repeated/overlapping cron calls harmless.
export async function runWeeklyBakeCycle(
  now = new Date(),
): Promise<WeeklyCycleResult> {
  if (useDemo())
    return { closed: 0, completed: 0, created: null, active: null };

  return sql!.begin(async (tx) => {
    await tx`SELECT pg_advisory_xact_lock(hashtext('molla-weekly-bake-cycle'))`;
    const closed = await tx`
      UPDATE bakes SET status='CLOSED'
      WHERE deadline <= ${now} AND status IN ('UPCOMING','OPEN','SOLD_OUT')
      RETURNING id`;

    const initialPlan = weeklyCyclePlan(now);
    const startOfToday = madridIso(initialPlan.today, '00:00');
    const completed = await tx`
      UPDATE bakes SET status='COMPLETED'
      WHERE pickup_date < ${startOfToday} AND status!='COMPLETED'
      RETURNING id`;

    // The template for new bakes: the latest weekly one (early bakes aside,
    // so a capacity change on the bake of the week keeps carrying over).
    const earlyDates = earlyBakes.map((e) => e.pickupDate);
    const latestWeekly = async () =>
      (
        await tx`SELECT capacity,pickup_date,pickup_window FROM bakes
          WHERE NOT ((pickup_date AT TIME ZONE 'Europe/Madrid')::date = ANY(${earlyDates}::date[]))
          ORDER BY pickup_date DESC LIMIT 1`
      )[0];
    // Numbers follow the highest one ever used, not the latest pickup, so a
    // bake created out of order can never make the new id collide.
    const nextBakeId = async () => {
      const [max] =
        await tx`SELECT COALESCE(MAX(NULLIF(regexp_replace(number,'[^0-9]','','g'),'')::int),0)::int AS top FROM bakes`;
      let next = Number(max?.top || 0) + 1;
      while ((await tx`SELECT 1 FROM bakes WHERE id=${bakeId(next)}`).length)
        next++;
      return next;
    };
    // Early bakes (Christmas) open on their day, alongside the weekly one.
    for (const early of earlyBakesOpen(now)) {
      const [found] = await tx`
        SELECT 1 FROM bakes
        WHERE (pickup_date AT TIME ZONE 'Europe/Madrid')::date=${early.pickupDate}::date`;
      if (found) continue;
      const template = await latestWeekly();
      const next = await nextBakeId();
      const time = template?.pickup_date
        ? madridClock(new Date(template.pickup_date))
        : madridClock(new Date(bake.pickupDate));
      await tx`
        INSERT INTO bakes(id,number,pickup_date,deadline,opens_at,capacity,status,pickup_window)
        VALUES(
          ${bakeId(next)},${String(next).padStart(3, '0')},
          ${madridIso(early.pickupDate, time)},${earlyBakeDeadline(early.pickupDate)},${now},
          ${Number(template?.capacity || bake.capacity)},'OPEN',
          ${(template?.pickup_window as string | null) || brand.pickupWindow || null}
        )`;
    }

    const [existing] = await tx`
      SELECT id,status,deadline FROM bakes
      WHERE (pickup_date AT TIME ZONE 'Europe/Madrid')::date=${initialPlan.pickupDate}::date
      ORDER BY pickup_date LIMIT 1`;
    if (existing) {
      // The planned bake always takes orders until its scheduled close: a
      // wrong deadline or a stray CLOSED/UPCOMING status would otherwise leave
      // the shop shut. SOLD_OUT is a real state and stays.
      await tx`
        UPDATE bakes SET
          deadline=${initialPlan.deadline},
          status=CASE WHEN status='SOLD_OUT' THEN 'SOLD_OUT' ELSE 'OPEN' END,
          opens_at=LEAST(opens_at,${now})
        WHERE id=${existing.id}`;
      return {
        closed: closed.length,
        completed: completed.length,
        created: null,
        active: existing.id as string,
      };
    }

    const latest = await latestWeekly();
    const next = await nextBakeId();
    const number = String(next).padStart(3, '0');
    const id = bakeId(next);
    const pickupTime = latest?.pickup_date
      ? madridClock(new Date(latest.pickup_date))
      : madridClock(new Date(bake.pickupDate));
    const plan = weeklyCyclePlan(now, pickupTime);
    await tx`
      INSERT INTO bakes(id,number,pickup_date,deadline,opens_at,capacity,status,pickup_window)
      VALUES(
        ${id},${number},${plan.pickupAt},${plan.deadline},${now},
        ${Number(latest?.capacity || bake.capacity)},'OPEN',
        ${(latest?.pickup_window as string | null) || brand.pickupWindow || null}
      )`;
    return {
      closed: closed.length,
      completed: completed.length,
      created: id,
      active: id,
    };
  }) as Promise<WeeklyCycleResult>;
}

// ---- Card payments (Mollie) --------------------------------------------

export type PaymentOrder = Order & { paymentId: string | null };
// The order a payment belongs to, by id. The return page also proves it
// holds the order's private token.
export async function orderForPayment(
  id: string,
  token?: string,
): Promise<PaymentOrder | null> {
  if (useDemo())
    return demo((d) => {
      expireDemo(d);
      const o = d.orders.find(
        (o) => o.id === id && (token === undefined || o.cancelToken === token),
      );
      return o ? { ...o, paymentId: o.payment?.id ?? null } : null;
    });
  const [row] = token
    ? await sql!`SELECT snapshot, status, payment_id FROM orders WHERE id=${id} AND cancel_token=${token}`
    : await sql!`SELECT snapshot, status, payment_id FROM orders WHERE id=${id}`;
  return row
    ? {
        ...(row.snapshot as Order),
        status: row.status,
        paymentId: (row.payment_id as string | null) ?? null,
      }
    : null;
}
export async function attachPayment(orderId: string, paymentId: string) {
  if (useDemo())
    return demo((d) => {
      const o = d.orders.find((o) => o.id === orderId);
      if (o?.payment) o.payment = { ...o.payment, id: paymentId };
    });
  await sql!`UPDATE orders SET payment_id=${paymentId},
    snapshot=jsonb_set(snapshot,'{payment,id}',${sql!.json(paymentId)})
    WHERE id=${orderId}`;
}
export async function setPaymentStatus(
  orderId: string,
  status: OrderPayment['status'],
) {
  if (useDemo())
    return demo((d) => {
      const o = d.orders.find((o) => o.id === orderId);
      if (o?.payment) o.payment = { ...o.payment, status };
    });
  await sql!`UPDATE orders SET snapshot=jsonb_set(snapshot,'{payment,status}',${sql!.json(status)})
    WHERE id=${orderId} AND snapshot ? 'payment'`;
}
// The outcome of charging a pa fix order. Refused: it is paid on delivery
// instead, so the bread is still made. Repeating it is harmless.
export async function settleCharge(
  orderId: string,
  result: 'paid' | 'failed',
  paidAt?: string,
): Promise<{ order: Order; change: 'paid' | 'failed' | 'refund' } | null> {
  const next = (o: Order) => {
    const open =
      o.payment?.method === 'card' &&
      ['DUE', 'PENDING'].includes(o.payment.status);
    if (!open) return null;
    const payment: OrderPayment =
      result === 'paid'
        ? {
            method: 'card',
            status: 'PAID',
            ...(o.payment?.id ? { id: o.payment.id } : {}),
            paidAt: paidAt || new Date().toISOString(),
          }
        : { method: 'cash', status: 'DUE', failed: true };
    return {
      order: { ...o, payment },
      change:
        result === 'failed'
          ? ('failed' as const)
          : o.status === 'CANCELLED'
            ? ('refund' as const)
            : ('paid' as const),
    };
  };
  if (useDemo())
    return demo((d) => {
      const i = d.orders.findIndex((o) => o.id === orderId);
      const settled = i < 0 ? null : next(d.orders[i]!);
      if (settled) d.orders[i] = settled.order;
      return settled;
    });
  return sql!.begin(async (tx) => {
    const [row] =
      await tx`SELECT snapshot, status FROM orders WHERE id=${orderId} FOR UPDATE`;
    const settled = row
      ? next({ ...(row.snapshot as Order), status: row.status })
      : null;
    if (settled)
      await tx`UPDATE orders SET snapshot=${tx.json(settled.order)} WHERE id=${orderId}`;
    return settled;
  });
}
// Orders of a pa fix by card whose bake has closed and are not charged yet,
// up to three days after the delivery (then the owner sees to them).
export async function chargesDue(): Promise<string[]> {
  if (useDemo()) {
    const { deadline } = await currentBake();
    if (Date.parse(deadline) > Date.now()) return [];
    return demo((d) =>
      d.orders
        .filter(
          (o) =>
            o.subscription &&
            (o.status === 'CONFIRMED' || o.status === 'COLLECTED') &&
            onCard(o) &&
            o.payment!.status !== 'PAID',
        )
        .map((o) => o.id),
    );
  }
  const rows = await sql!`
    SELECT o.id FROM orders o JOIN bakes b ON b.id=o.bake_id
    WHERE o.subscription_id IS NOT NULL AND o.status IN ('CONFIRMED','COLLECTED')
      AND o.snapshot->'payment'->>'method'='card'
      AND o.snapshot->'payment'->>'status' IN ('DUE','PENDING')
      AND b.deadline <= now() AND b.pickup_date > now() - interval '3 days'
    ORDER BY o.created_at`;
  return rows.map((r) => r.id as string);
}
// Takes the charge of one order, so two overlapping jobs never charge it
// twice. `retry`: an earlier try ended without an answer, and Mollie must be
// asked whether it went through before charging again.
export async function claimCharge(
  orderId: string,
): Promise<{ order: Order; retry: boolean } | null> {
  const claim = (o: Order) => {
    const p = o.payment;
    if (p?.method !== 'card' || o.status === 'CANCELLED') return null;
    const stale =
      p.status === 'PENDING' &&
      !p.id &&
      Date.now() - Date.parse(p.claimedAt || '') > 10 * 60000;
    if (p.status !== 'DUE' && !stale) return null;
    const order: Order = {
      ...o,
      payment: {
        ...p,
        status: 'PENDING',
        claimedAt: new Date().toISOString(),
      },
    };
    return { order, retry: stale };
  };
  if (useDemo())
    return demo((d) => {
      const i = d.orders.findIndex((o) => o.id === orderId);
      const claimed = i < 0 ? null : claim(d.orders[i]!);
      if (claimed) d.orders[i] = claimed.order;
      return claimed;
    });
  return sql!.begin(async (tx) => {
    const [row] =
      await tx`SELECT snapshot, status FROM orders WHERE id=${orderId} FOR UPDATE`;
    const claimed = row
      ? claim({ ...(row.snapshot as Order), status: row.status })
      : null;
    if (claimed)
      await tx`UPDATE orders SET snapshot=${tx.json(claimed.order)} WHERE id=${orderId}`;
    return claimed;
  });
}
// The pa fix order still open changes how it is paid.
export async function setOrderMethod(orderId: string, method: 'card' | 'cash') {
  const payment: OrderPayment = { method, status: 'DUE' };
  if (useDemo())
    return demo((d) => {
      const o = d.orders.find((o) => o.id === orderId);
      if (o?.payment?.status === 'DUE') o.payment = payment;
    });
  await sql!`UPDATE orders SET snapshot=jsonb_set(snapshot,'{payment}',${sql!.json(payment)})
    WHERE id=${orderId} AND snapshot->'payment'->>'status'='DUE'`;
}
export type Settled = {
  order: Order;
  // confirmed: just paid. cancelled: not paid. refund: paid after its hold
  // ran out and the oven is full, so the money goes back. none: nothing new.
  change: 'confirmed' | 'cancelled' | 'refund' | 'none';
};
// Applies what Mollie says to the order. Repeating it is harmless.
export async function settlePayment(
  orderId: string,
  result: 'paid' | 'failed',
  paidAt?: string,
): Promise<Settled | null> {
  const paid = (o: Order): Order => ({
    ...o,
    status: 'CONFIRMED',
    payment: {
      ...o.payment!,
      status: 'PAID',
      paidAt: paidAt || new Date().toISOString(),
    },
  });
  if (useDemo())
    return demo((d): Settled | null => {
      const i = d.orders.findIndex((o) => o.id === orderId);
      if (i < 0) return null;
      const o = d.orders[i]!;
      if (o.payment?.status === 'PAID' || o.status === 'COLLECTED')
        return { order: o, change: 'none' };
      if (result === 'failed') {
        if (o.status !== 'PENDING_PAYMENT') return { order: o, change: 'none' };
        o.status = 'CANCELLED';
        o.payment = { ...o.payment!, status: 'FAILED' };
        return { order: o, change: 'cancelled' };
      }
      if (o.status === 'CANCELLED') {
        // Paid after its hold ran out: back in if the oven still has room.
        const rest = { ...d, orders: d.orders.filter((x) => x.id !== o.id) };
        if (reservedIn(rest, o.bakeId) + o.quantity > bake.capacity) {
          o.payment = { ...o.payment!, status: 'PAID', paidAt };
          return { order: o, change: 'refund' };
        }
      }
      d.orders[i] = { ...paid(o), paymentExpiresAt: null };
      return { order: d.orders[i]!, change: 'confirmed' };
    });
  return sql!.begin(async (tx) => {
    const [peek] = await tx`SELECT bake_id FROM orders WHERE id=${orderId}`;
    if (!peek) return null;
    // Lock the bake first, as a reservation does, then the order.
    const [b] =
      await tx`SELECT capacity FROM bakes WHERE id=${peek.bake_id as string} FOR UPDATE`;
    const [row] =
      await tx`SELECT snapshot, status FROM orders WHERE id=${orderId} FOR UPDATE`;
    if (!row) return null;
    const o = { ...(row.snapshot as Order), status: row.status } as Order;
    if (o.payment?.status === 'PAID' || o.status === 'COLLECTED')
      return { order: o, change: 'none' as const };
    if (result === 'failed') {
      if (o.status !== 'PENDING_PAYMENT')
        return { order: o, change: 'none' as const };
      const failed: Order = {
        ...o,
        status: 'CANCELLED',
        payment: { ...o.payment!, status: 'FAILED' },
      };
      await tx`UPDATE orders SET status='CANCELLED', snapshot=${tx.json(failed)} WHERE id=${orderId}`;
      return { order: failed, change: 'cancelled' as const };
    }
    if (o.status === 'CANCELLED') {
      const [count] =
        await tx`SELECT COALESCE(SUM(i.quantity) FILTER (WHERE i.product_id IN ${tx(bannetonIds)}),0)::int AS n
          FROM orders x JOIN order_items i ON i.order_id=x.id
          WHERE x.bake_id=${peek.bake_id as string} AND x.status!='CANCELLED' AND x.id!=${orderId}`;
      if ((count?.n || 0) + o.quantity > (b?.capacity as number)) {
        const refund: Order = {
          ...o,
          payment: { ...o.payment!, status: 'PAID', paidAt },
        };
        await tx`UPDATE orders SET snapshot=${tx.json(refund)} WHERE id=${orderId}`;
        return { order: refund, change: 'refund' as const };
      }
    }
    const confirmed = paid(o);
    await tx`UPDATE orders SET status='CONFIRMED', payment_expires_at=NULL, snapshot=${tx.json(confirmed)} WHERE id=${orderId}`;
    return { order: confirmed, change: 'confirmed' as const };
  }) as Promise<Settled | null>;
}

// ---- Customers who pay by card from now on -------------------------------

export type PrepayEntry = { phone: string; orderCode: string; at: string };
// The owner notes that an order was not collected (nor warned about): that
// phone can only order paying by card from then on.
export async function requirePrepay(phone: string, orderCode: string) {
  const key = phoneKey(phone);
  if (useDemo())
    return demo((d) => {
      const list = (d.prepay ||= []);
      if (!list.some((p) => p.phone === key))
        list.push({ phone: key, orderCode, at: new Date().toISOString() });
    });
  await sql!`INSERT INTO prepay_required (phone, order_code) VALUES (${key}, ${orderCode}) ON CONFLICT (phone) DO NOTHING`;
}
export async function clearPrepay(phone: string) {
  const key = phone.includes('@') ? phone : phoneKey(phone);
  if (useDemo())
    return demo((d) => {
      d.prepay = (d.prepay || []).filter((p) => p.phone !== key);
    });
  await sql!`DELETE FROM prepay_required WHERE phone=${key}`;
}
export async function prepayList(): Promise<PrepayEntry[]> {
  if (useDemo()) return demo((d) => [...(d.prepay || [])]);
  const rows =
    await sql!`SELECT phone, order_code, created_at FROM prepay_required ORDER BY created_at DESC`;
  return rows.map((r) => ({
    phone: r.phone as string,
    orderCode: (r.order_code as string | null) || '',
    at: new Date(r.created_at).toISOString(),
  }));
}
