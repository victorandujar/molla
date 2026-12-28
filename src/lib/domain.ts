import { z } from 'zod';
import { AppError, type Lang } from './messages';
import { sources } from './sources';
import {
  BARCELONA_MINIMUM,
  deliverySlots,
  isBarcelona,
  townById,
  type DeliverySlot,
} from './delivery';
import {
  BANANA_HALVES_PER_BAKE,
  BREAD_MAX_PER_ORDER,
  OVEN_MAX_BREADS,
  BUSINESS_MAX_PER_PRODUCT,
  LOAF_MAX_PER_ORDER,
  BANANA_HALF_PRICE_CENTS,
  BANANA_WHOLE_PRICE_CENTS,
  WEEKLY_LOAF_PRICE_CENTS,
  PASTRY_MAX_PER_ORDER,
  PASTRY_UNITS_PER_BAKE,
  extraBreadIds,
  breadIds,
  isPack,
  priceFor,
  products,
  standingPlans,
  type ExtraBreadId,
} from './config';
export type { Lang };
const lang = z.enum(['es', 'ca', 'en']).default('es');
// Card is paid when ordering (Mollie); Bizum and cash on delivery.
export const paymentMethods = ['card', 'bizum', 'cash'] as const;
export type PaymentMethod = (typeof paymentMethods)[number];
export type OrderPayment = {
  method: PaymentMethod;
  // DUE: paid on delivery. PENDING: at Mollie. PAID: Mollie confirmed it.
  // FAILED: not paid in time (the order was cancelled). REFUNDED: the order
  // was cancelled after paying and Mollie took the refund; REFUND_FAILED: it
  // did not, and the owner refunds it by hand.
  status: 'DUE' | 'PENDING' | 'PAID' | 'FAILED' | 'REFUNDED' | 'REFUND_FAILED';
  // Mollie's payment id (tr_…).
  id?: string;
  paidAt?: string;
  // Pa fix by card only. `failed`: the card was refused, so this order is
  // paid on delivery instead. `claimedAt`: when its charge was started.
  failed?: boolean;
  claimedAt?: string;
};
// Paid, or about to be charged on its own, by card: nothing to collect at
// the door. A pa fix order by card is DUE until its bake closes.
export const onCard = (o: Pick<Order, 'payment'>) =>
  o.payment?.method === 'card' &&
  ['DUE', 'PENDING', 'PAID'].includes(o.payment.status);
export const paidOnline = (o: Pick<Order, 'payment'>) =>
  o.payment?.method === 'card' && o.payment.status === 'PAID';
// A one-off order may come without an email: the customer is then keyed by
// phone under this reserved domain (RFC 2606), which can never receive mail.
// Every sender checks `hasMailbox` first.
export const NO_MAILBOX_DOMAIN = 'tel.invalid';
// "612 345 678" and "+34 612 345 678" are the same customer.
export const phoneKey = (phone: string) => {
  const digits = phone.replace(/\D/g, '');
  return `${digits.length === 9 ? `34${digits}` : digits}@${NO_MAILBOX_DOMAIN}`;
};
export const hasMailbox = (email: string) =>
  !!email && !email.endsWith(`@${NO_MAILBOX_DOMAIN}`);
// Who orders and where it goes: shared by one-off orders and "pa fix".
const contact = {
  name: z.string().trim().min(2, 'name').max(100, 'name'),
  email: z
    .string()
    .trim()
    .max(254)
    .pipe(z.email('email'))
    .transform((v) => v.toLowerCase()),
  phone: z
    .string()
    .trim()
    .regex(/^\+?[\d\s()-]{9,22}$/, 'phone')
    .refine((v) => {
      const digits = v.replace(/\D/g, '');
      return digits.length >= 9 && digits.length <= 15;
    }, 'phone'),
};
// Home delivery needs a town in the zone and a street address.
const deliveryFields = {
  delivery: z.enum(['home', 'pickup']).default('pickup'),
  town: z.string().default(''),
  address: z.string().trim().max(160, 'address').default(''),
};
// Up to BUSINESS_MAX_PER_PRODUCT for a business order (the owner's panel);
// a customer's order keeps the smaller caps, checked below.
const loafField = () =>
  z.coerce.number().int().min(0).max(BUSINESS_MAX_PER_PRODUCT).default(0);
const pastryField = () =>
  z.coerce.number().int().min(0).max(BUSINESS_MAX_PER_PRODUCT).default(0);
export const reservationSchema = z
  .object({
    requestId: z.uuid(),
    bakeId: z.string().min(1).max(80),
    ...contact,
    // Optional here (not for "pa fix", whose private link goes by email).
    email: z
      .string()
      .trim()
      .max(254)
      .default('')
      .pipe(z.union([z.literal(''), z.email('email')]))
      .transform((v) => v.toLowerCase()),
    // Home delivery only: "if I'm not in, leave it with the porter".
    notes: z.string().trim().max(200, 'notes').default(''),
    // Home delivery only: Wednesday's evening round or the midday one.
    slot: z.enum(deliverySlots).default('midday'),
    // Loaves of the weekly bread (0 when the order is only banana bread).
    quantity: z.coerce.number().int().min(0).max(BUSINESS_MAX_PER_PRODUCT),
    // Sourdough and 60 % wholegrain loaves: same capacity as the weekly one.
    sourdough: loafField(),
    wholegrain: loafField(),
    // Breads with a filling and the milk loaf (config.ts, `extraBreads`):
    // loaves too, in the same oven. One field per bread, named by its id.
    kalamata: loafField(),
    nueces: loafField(),
    'nueces-naranja': loafField(),
    chocolate: loafField(),
    'pasas-pistachos': loafField(),
    'pan-de-leche': loafField(),
    // Pa de coca: the piece and the pack of two.
    pa_de_coca: loafField(),
    pa_de_coca_pack: loafField(),
    // The same five filled breads on the wholegrain dough.
    'kalamata-integral': loafField(),
    'nueces-integral': loafField(),
    'nueces-naranja-integral': loafField(),
    'chocolate-integral': loafField(),
    'pasas-pistachos-integral': loafField(),
    // With sourdough instead of poolish, 1 € more (config.ts).
    'integral-masa-madre': loafField(),
    'kalamata-masa-madre': loafField(),
    'kalamata-integral-masa-madre': loafField(),
    'nueces-masa-madre': loafField(),
    'nueces-integral-masa-madre': loafField(),
    // Banana bread counted in halves: 1 = half, 2 = whole, 3 = whole + half…
    banana: z.coerce.number().int().min(0).max(4).default(0),
    // Pastries by the unit; both share the bake's pastry quota.
    croissant: pastryField(),
    pain: pastryField(),
    // A business (café, restaurant): business prices and bigger caps. Only
    // the owner's panel may set it; reserve() refuses it from the page.
    business: z
      .enum(['yes', ''])
      .default('')
      .transform((v) => v === 'yes'),
    // Delivery at 0 € for an early customer: only the owner's panel may set
    // it; reserve() refuses it from the page.
    freeShipping: z
      .enum(['yes', ''])
      .default('')
      .transform((v) => v === 'yes'),
    // The owner's own order (panel): no per-order caps, only the bake's.
    // reserve() refuses it from the page.
    ownerOrder: z
      .enum(['yes', ''])
      .default('')
      .transform((v) => v === 'yes'),
    // A discount in euros («5», «1,50»), stored in cents. Only the owner's
    // panel may set it; reserve() refuses it from the page.
    discount: z
      .string()
      .trim()
      .max(10)
      .default('')
      .refine((v) => v === '' || /^\d{1,3}([.,]\d{1,2})?$/.test(v), {
        message: 'discount',
      })
      .transform((v) =>
        v ? Math.round(Number(v.replace(',', '.')) * 100) : 0,
      ),
    product: z.literal('clasica').default('clasica'),
    // Only the demo still asks for this tick; live orders state the delivery
    // day as plain text instead of making it another box to tick.
    pickup: z.enum(['yes', '']).default(''),
    privacy: z.literal('yes', { error: 'privacy' }),
    // Optional, unticked by default: the buyer asks for the weekly email.
    news: z
      .enum(['yes', ''])
      .default('')
      .transform((v) => v === 'yes'),
    // A friend's invite code; an invalid one is ignored, never an error.
    ref: z
      .string()
      .max(20)
      .default('')
      .transform((v) => v.trim().toUpperCase())
      .transform((v) => (referralPattern.test(v) ? v : '')),
    website: z.string().max(0).default(''),
    source: z.enum(sources).default('direct'),
    // Older pages (and the owner's panel) send nothing: paid on delivery.
    payment: z.enum(paymentMethods).default('cash'),
    ...deliveryFields,
    lang,
  })
  .refine((o) => loavesOf(o) + o.banana + o.croissant + o.pain > 0, {
    message: 'empty',
    path: ['quantity'],
  })
  // A customer: up to LOAF_MAX_PER_ORDER of each bread, BREAD_MAX_PER_ORDER
  // loaves in all and 12 of each pastry. A business only meets the bake's.
  .refine(
    (o) =>
      o.business ||
      o.ownerOrder ||
      (loavesOf(o) <= BREAD_MAX_PER_ORDER &&
        breadFields(o).every((n) => n <= LOAF_MAX_PER_ORDER) &&
        o.croissant <= 12 &&
        o.pain <= 12),
    {
      message: 'capacity',
      path: ['quantity'],
    },
  )
  .refine((o) => o.delivery === 'pickup' || townById(o.town), {
    message: 'town',
    path: ['town'],
  })
  .refine((o) => o.delivery === 'pickup' || o.address.length >= 5, {
    message: 'address',
    path: ['address'],
  })
  .transform(pairPacks)
  .transform((o) => (o.email ? o : { ...o, email: phoneKey(o.phone) }));
// Pa de coca: two loose pieces are a pack of two, at the pack's price. The
// web, the panel and the server all pair them the same way.
export function pairPacks<T extends ExtraBreadCounts>(o: T): T {
  const out = { ...o };
  for (const id of extraBreadIds) {
    if (!isPack(id)) continue;
    const piece = id.slice(0, -'_pack'.length) as ExtraBreadId;
    const pairs = Math.floor((out[piece] || 0) / 2);
    if (!pairs) continue;
    out[piece] = (out[piece] || 0) - 2 * pairs;
    out[id] = (out[id] || 0) + pairs;
  }
  return out;
}
// Each bread's count in an order.
function breadFields(
  o: {
    quantity: number;
    sourdough?: number;
    wholegrain?: number;
  } & ExtraBreadCounts,
) {
  return [
    o.quantity,
    o.sourdough || 0,
    o.wholegrain || 0,
    ...extraBreadIds.map((id) => o[id] || 0),
  ];
}
// Loaves of every bread in an order: they all take room in the same oven.
export type ExtraBreadCounts = Partial<Record<ExtraBreadId, number>>;
export function loavesOf(
  o: {
    quantity: number;
    sourdough?: number;
    wholegrain?: number;
  } & ExtraBreadCounts,
) {
  return (
    o.quantity +
    (o.sourdough || 0) +
    (o.wholegrain || 0) +
    extraBreadIds.reduce((n, id) => n + (o[id] || 0), 0)
  );
}
// Pieces of pa de coca in an order (a pack is two): no banneton, so they
// stay out of the bake's capacity and count only in the oven's total.
export const cocaOf = (o: ExtraBreadCounts) =>
  (o.pa_de_coca || 0) + 2 * (o.pa_de_coca_pack || 0);
// Loaves that take a banneton: what the bake's capacity counts.
export const bannetonOf = (o: Parameters<typeof loavesOf>[0]) =>
  loavesOf(o) - (o.pa_de_coca || 0) - (o.pa_de_coca_pack || 0);
// The oven: bannetons and pa de coca together, at most OVEN_MAX_BREADS.
export function assertOven(baked: number, adding: number) {
  if (adding > 0 && baked + adding > OVEN_MAX_BREADS)
    throw new AppError('capacity');
}
// Besides the weekly loaf and the banana bread, a pa fix can carry anything
// on the menu: each product with its field in the order form.
export const standingExtras = products
  .filter(
    (p) =>
      p.id !== 'clasica' &&
      [...breadIds, 'croissant', 'pain-au-chocolat'].includes(p.id),
  )
  .map((p) => ({
    product: p.id as string,
    field:
      (
        {
          'masa-madre': 'sourdough',
          integral: 'wholegrain',
          'pain-au-chocolat': 'pain',
        } as Record<string, string>
      )[p.id] ?? p.id,
    available: p.available as boolean,
  })) as { product: string; field: StandingField; available: boolean }[];
export type StandingField =
  'sourdough' | 'wholegrain' | 'croissant' | 'pain' | ExtraBreadId;
export type StandingExtras = Partial<Record<StandingField, number>>;
export type StandingItems = {
  quantity: number;
  banana: number;
  extras?: StandingExtras;
};
// Only what it has, with loose pa de coca pieces paired into packs.
export const cleanExtras = (extras: StandingExtras = {}): StandingExtras => {
  const paired = pairPacks({ ...extras });
  return Object.fromEntries(
    standingExtras
      .filter((e) => (paired[e.field] ?? 0) > 0)
      .map((e) => [e.field, paired[e.field]]),
  );
};
const standingExtraFields = Object.fromEntries(
  standingExtras.map((e) => [
    e.field,
    z.coerce.number().int().min(0).max(4).default(0),
  ]),
) as Record<StandingField, z.ZodDefault<z.ZodCoercedNumber>>;
// Loaves of one delivery that take a banneton (the bake's capacity).
export const standingLoaves = (o: StandingItems) =>
  bannetonOf({ quantity: o.quantity, ...o.extras });
// A standing order: the same bread every week (or every other week).
export const subscriptionSchema = z
  .object({
    ...contact,
    quantity: z.coerce.number().int().min(0).max(4),
    banana: z.coerce.number().int().min(0).max(4).default(0),
    frequency: z.enum(['weekly', 'biweekly']).default('weekly'),
    day: z.enum(['wed', 'sat']).default('sat'),
    // Card: authorised once, charged at each bake's close.
    payment: z.enum(['card', 'cash']).default('cash'),
    ...standingExtraFields,
    ...deliveryFields,
    terms: z.literal('yes', { error: 'terms' }),
    privacy: z.literal('yes', { error: 'privacy' }),
    website: z.string().max(0).default(''),
    source: z.enum(sources).default('direct'),
    lang,
  })
  .transform((o) => {
    const extras: StandingExtras = {};
    const rest: Record<string, unknown> = { ...o };
    for (const { field } of standingExtras) {
      extras[field] = o[field];
      delete rest[field];
    }
    return {
      ...(rest as Omit<typeof o, StandingField>),
      extras: cleanExtras(extras),
    };
  })
  .refine((o) => o.quantity + o.banana + Object.keys(o.extras).length > 0, {
    message: 'empty',
    path: ['quantity'],
  })
  .refine(
    (o) =>
      loavesOf({ quantity: o.quantity, ...o.extras }) <= BREAD_MAX_PER_ORDER,
    { message: 'capacity', path: ['quantity'] },
  )
  .refine((o) => o.delivery === 'pickup' || townById(o.town), {
    message: 'town',
    path: ['town'],
  })
  .refine((o) => o.delivery === 'pickup' || o.address.length >= 5, {
    message: 'address',
    path: ['address'],
  })
  // Barcelona only gets the Saturday round, from the same minimum as a
  // one-off order (the delivery itself is free for a pa fix).
  .refine(
    (o) => o.delivery === 'pickup' || !isBarcelona(o.town) || o.day === 'sat',
    {
      message: 'barcelonaDay',
      path: ['day'],
    },
  )
  .refine(
    (o) =>
      o.delivery === 'pickup' ||
      !isBarcelona(o.town) ||
      standingSubtotal(o) >= BARCELONA_MINIMUM,
    { message: 'barcelonaMinimum', path: ['quantity'] },
  );
// What one "pa fix" delivery costs in products.
export const standingSubtotal = (o: StandingItems) =>
  o.quantity * WEEKLY_LOAF_PRICE_CENTS +
  bananaSplit(o.banana).whole * BANANA_WHOLE_PRICE_CENTS +
  bananaSplit(o.banana).half * BANANA_HALF_PRICE_CENTS +
  standingExtras.reduce(
    (n, e) => n + (o.extras?.[e.field] ?? 0) * priceFor(e.product),
    0,
  );
export type SubscriptionInput = z.infer<typeof subscriptionSchema>;
// A plan card posts its id («2-0»); the server reads the breads from it, so
// it works without JavaScript and ignores the rows of «a tu medida».
export const withPlan = (form: Record<string, unknown>) => {
  const plan = standingPlans.find((p) => p.id === form.plan);
  if (!plan) return form;
  const none = Object.fromEntries(standingExtras.map((e) => [e.field, 0]));
  return {
    ...form,
    ...none,
    ...plan.extras,
    quantity: plan.quantity,
    banana: plan.banana,
  };
};
// PENDING: waiting for the card to be authorised; it places no orders.
export type SubscriptionStatus = 'PENDING' | 'ACTIVE' | 'PAUSED' | 'CANCELLED';
// "Pa fix" runs on the Wednesday or the Saturday bake (one day each).
export type StandingDay = 'wed' | 'sat';
export const standingDayOf = (sub: { day?: StandingDay }): StandingDay =>
  sub.day === 'wed' ? 'wed' : 'sat';
// The pa fix day of a bake: none for Christmas Thursdays or other dates.
export const bakeStandingDay = (pickupDate: string): StandingDay | null => {
  const w = madridWeekday(pickupDate);
  return w === 3 ? 'wed' : w === 6 ? 'sat' : null;
};
export type Subscription = {
  id: string;
  // Private link to manage it; never shown to anyone else.
  token: string;
  email: string;
  name: string;
  phone: string;
  lang: Lang;
  quantity: number;
  banana: number;
  // The rest of the menu. Older demo rows lack it.
  extras?: StandingExtras;
  delivery: 'home' | 'pickup';
  town: string;
  address: string;
  frequency: 'weekly' | 'biweekly';
  // Bake day it belongs to. Older demo rows lack it: they are Saturday ones.
  day?: StandingDay;
  status: SubscriptionStatus;
  // Upcoming bakes the customer asked to skip before they exist.
  skipRemaining: number;
  // How it is paid. Older demo rows lack it: on delivery.
  payment?: 'cash' | 'card';
  // Mollie's ids (cst_…, mdt_…) and what to show of the card («Visa ···· 4242»).
  mollieCustomerId?: string | null;
  mandateId?: string | null;
  cardLabel?: string | null;
  // The 0 € payment that is authorising a card right now.
  setupPaymentId?: string | null;
  // Last bake already handled, so a repeated job never doubles an order.
  lastBakeId: string | null;
  source: string;
  createdAt: string;
  cancelledAt: string | null;
};
// What the weekly job does with a subscription for a given bake.
//  inactive: paused or cancelled · handled: already done for this bake
//  skip: the customer asked to skip it · rest: the off week of a fortnightly
//  place: create the order.
export type SubscriptionAction =
  'inactive' | 'otherDay' | 'handled' | 'skip' | 'rest' | 'place';
export function subscriptionAction(
  sub: Pick<
    Subscription,
    'status' | 'frequency' | 'skipRemaining' | 'lastBakeId' | 'day'
  >,
  bake: { id: string; pickupDate: string },
  // Pickup date of the subscription's latest order that was not cancelled.
  lastDelivery: string | null,
): SubscriptionAction {
  if (sub.status !== 'ACTIVE') return 'inactive';
  // A Wednesday pa fix ignores Saturday bakes and the other way round.
  if (bakeStandingDay(bake.pickupDate) !== standingDayOf(sub))
    return 'otherDay';
  if (sub.lastBakeId === bake.id) return 'handled';
  if (sub.skipRemaining > 0) return 'skip';
  if (
    sub.frequency === 'biweekly' &&
    lastDelivery &&
    Date.parse(bake.pickupDate) - Date.parse(lastDelivery) < 13 * 86400000
  )
    return 'rest';
  return 'place';
}
// An order can be cancelled with its private link until the bake closes.
export const cancellable = (
  o: Pick<Order, 'status'>,
  deadline: string,
  now = Date.now(),
) => o.status === 'CONFIRMED' && now < Date.parse(deadline);
export const waitlistSchema = z.object({
  email: z
    .string()
    .trim()
    .max(254)
    .pipe(z.email('email'))
    .transform((v) => v.toLowerCase()),
  consent: z.literal('yes'),
  website: z.string().max(0).default(''),
  source: z.enum(sources).default('direct'),
  lang,
});
// Asking for the private link of a pa fix.
export const standingLinkSchema = z.object({
  email: waitlistSchema.shape.email,
  website: z.string().max(0).default(''),
});
// Orders built in code (pa fix, tests) may leave the delivery notes and the
// other breads out.
export type ReservationInput = Omit<
  z.infer<typeof reservationSchema>,
  | 'notes'
  | 'sourdough'
  | 'wholegrain'
  | 'slot'
  | 'payment'
  | 'business'
  | 'freeShipping'
  | 'ownerOrder'
  | 'discount'
  | ExtraBreadId
> &
  ExtraBreadCounts & {
    notes?: string;
    // Absent: a customer's order (only the owner's panel notes a business).
    business?: boolean;
    // Absent: the usual delivery fee and no discount (panel only).
    freeShipping?: boolean;
    ownerOrder?: boolean;
    discount?: number;
    // Absent: paid on delivery.
    payment?: PaymentMethod;
    sourdough?: number;
    wholegrain?: number;
    // Absent means midday (the "pa fix" and every Saturday).
    slot?: DeliverySlot;
  };
export type BakeState =
  'UPCOMING' | 'OPEN' | 'SOLD_OUT' | 'CLOSED' | 'COMPLETED';
export function bakeState(
  b: { status: BakeState; opensAt: string; deadline: string; capacity: number },
  reserved: number,
  now = Date.now(),
): BakeState {
  if (b.status === 'COMPLETED') return 'COMPLETED';
  if (b.status === 'CLOSED' || now >= Date.parse(b.deadline)) return 'CLOSED';
  if (b.status === 'UPCOMING' || now < Date.parse(b.opensAt)) return 'UPCOMING';
  if (b.status === 'SOLD_OUT' || reserved >= b.capacity) return 'SOLD_OUT';
  return 'OPEN';
}
// Converts a Madrid wall-clock date and time to an instant, handling CET/CEST.
export function madridIso(date: string, time = '00:00') {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time))
    throw new Error('Usa fechas AAAA-MM-DD y horas HH:MM.');
  const guess = Date.parse(`${date}T${time}:00Z`);
  const offset = (at: number) => {
    const name = new Intl.DateTimeFormat('en-US', {
      timeZone: 'Europe/Madrid',
      timeZoneName: 'longOffset',
    })
      .formatToParts(at)
      .find((p) => p.type === 'timeZoneName')!.value;
    const [, sign, h, m] = /GMT([+-])(\d{2}):(\d{2})/.exec(name) || [];
    return sign ? (sign === '-' ? -1 : 1) * (+h! * 60 + +m!) * 60000 : 0;
  };
  const instant = guess - offset(guess - offset(guess));
  return new Date(instant).toISOString();
}

const madridDate = (at: Date) => {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Europe/Madrid',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(at);
  const value = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((part) => part.type === type)!.value;
  return `${value('year')}-${value('month')}-${value('day')}`;
};
const addCalendarDays = (date: string, days: number) =>
  new Date(Date.parse(`${date}T12:00:00Z`) + days * 86400000)
    .toISOString()
    .slice(0, 10);

// Two bakes a week. Wednesday's closes on Monday at 20:00 and Saturday's on
// Thursday at 20:00; each opens the moment the other one closes, so there is
// always exactly one bake taking orders. Both carry bread, banana bread and
// pastries.
export const bakeDays = [
  { weekday: 3, closesDaysBefore: 2 },
  { weekday: 6, closesDaysBefore: 2 },
] as const;
// Holiday weeks: a bake day moved to another date (pickup dates in Madrid),
// e.g. { '2027-04-07': '2027-04-08' }. Christmas 2026 moves none: the 24th
// and the 31st are early bakes of their own (below), on top of the usual
// Wednesday and Saturday bakes of those weeks.
export const bakeDateOverrides: Record<string, string> = {};
// Special bakes that take orders early, alongside the weekly one: they open
// on `opensOn` (Madrid) and close two days before pickup at 20:00, like a
// Wednesday bake. The weekly cycle shows them on their own page (/nadal) and
// the shop keeps showing the bake of the week.
export const earlyBakes = [
  { pickupDate: '2026-12-24', opensOn: '2026-12-01' },
  { pickupDate: '2026-12-31', opensOn: '2026-12-01' },
] as const;
export const earlyBakeDeadline = (pickupDate: string) =>
  madridIso(addCalendarDays(pickupDate, -2), '20:00');
export const isEarlyBakeDate = (date: string) =>
  earlyBakes.some((e) => e.pickupDate === date);
// Early bakes taking orders at this instant, soonest first.
export const earlyBakesOpen = (now = new Date()) =>
  earlyBakes.filter(
    (e) =>
      madridDate(now) >= e.opensOn &&
      now.getTime() < Date.parse(earlyBakeDeadline(e.pickupDate)),
  );
// Madrid weekday (0 = Sunday) of an instant.
export const madridWeekday = (iso: string) =>
  new Date(`${madridDate(new Date(iso))}T12:00:00Z`).getUTCDay();
export type StockLevel = 'ok' | 'low' | 'out';
// The web says how a product is going, never how many are left: «few left»
// from the last fifth of the batch, «sold out» at zero.
export const stockLevel = (left: number, total: number): StockLevel =>
  left <= 0 ? 'out' : left <= Math.ceil(total * 0.2) ? 'low' : 'ok';
// What the page may know about a bake: a level per product and how much one
// order can still take. The counts stay on the server and in /gestio.
export function publicStock(b: {
  capacity: number;
  reserved: number;
  bananaReserved: number;
  pastryReserved: number;
  cocaReserved?: number;
}) {
  // Bannetons left, and never more than the oven still takes.
  const loaves = Math.max(
    0,
    Math.min(
      b.capacity - b.reserved,
      OVEN_MAX_BREADS - b.reserved - (b.cocaReserved || 0),
    ),
  );
  const halves = Math.max(0, BANANA_HALVES_PER_BAKE - b.bananaReserved);
  const pieces = Math.max(0, PASTRY_UNITS_PER_BAKE - b.pastryReserved);
  return {
    // The three breads share this pool within one order.
    bread: {
      level: stockLevel(loaves, b.capacity),
      max: Math.min(BREAD_MAX_PER_ORDER, loaves),
    },
    banana: {
      level: stockLevel(halves, BANANA_HALVES_PER_BAKE),
      max: Math.min(4, halves),
    },
    // Croissants and pains au chocolat share this pool within one order.
    pastry: {
      level: stockLevel(pieces, PASTRY_UNITS_PER_BAKE),
      max: Math.min(2 * PASTRY_MAX_PER_ORDER, pieces),
    },
  };
}
// The cycle follows Madrid's calendar, not the cron server's UTC day: the
// plan is the earliest bake day whose orders are still open.
export function weeklyCyclePlan(now = new Date(), pickupTime = '12:00') {
  const today = madridDate(now);
  const weekday = new Date(`${today}T12:00:00Z`).getUTCDay();
  const [next] = bakeDays
    .flatMap(({ weekday: day, closesDaysBefore }) =>
      [0, 7].map((week) => {
        const regular = addCalendarDays(
          today,
          ((day - weekday + 7) % 7) + week,
        );
        const pickupDate = bakeDateOverrides[regular] ?? regular;
        const deadline = madridIso(
          addCalendarDays(pickupDate, -closesDaysBefore),
          '20:00',
        );
        return { pickupDate, deadline };
      }),
    )
    .filter((b) => now.getTime() < Date.parse(b.deadline))
    .sort((a, b) => a.pickupDate.localeCompare(b.pickupDate));
  return {
    today,
    weekday,
    pickupDate: next!.pickupDate,
    pickupAt: madridIso(next!.pickupDate, pickupTime),
    deadline: next!.deadline,
  };
}
export function assertCapacity(
  b: Parameters<typeof bakeState>[0],
  reserved: number,
  quantity: number,
  now = Date.now(),
  // An order of only pa de coca needs no banneton: full bannetons do not
  // close the bake for it (the oven's total still counts, assertOven).
  cocaOnly = false,
) {
  if (
    bakeState(b, cocaOnly ? 0 : reserved, now) !== 'OPEN' ||
    reserved + quantity > b.capacity
  )
    throw new AppError('capacity');
}
// A bake whose orders closed earlier today (Madrid) still takes orders the
// owner notes by hand: someone who asked at 21:00 on Monday still gets
// Wednesday's bread. From the next day on, it no longer does.
export function lateBakeOpen(
  b: { status: BakeState; deadline: string },
  now = Date.now(),
) {
  const deadline = Date.parse(b.deadline);
  return (
    b.status !== 'COMPLETED' &&
    deadline <= now &&
    madridDate(new Date(deadline)) === madridDate(new Date(now))
  );
}
// A bake the owner can still note an order in by hand, whatever the shop
// shows: not baked yet, its pickup day today or later (Madrid).
export function ownerCanNote(
  b: { status: BakeState; pickupDate: string },
  now = Date.now(),
) {
  return (
    b.status !== 'COMPLETED' &&
    madridDate(new Date(b.pickupDate)) >= madridDate(new Date(now))
  );
}
// Short pickup code such as 001-K7QM: bake number plus four characters
// without look-alikes (no 0/O, 1/I/L), easy to say out loud or type.
const codeAlphabet = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export function pickupCode(bakeNumber: string, bytes: Uint8Array) {
  const chars = Array.from(bytes.slice(0, 4), (b) => codeAlphabet[b % 31]);
  return `${bakeNumber}-${chars.join('')}`;
}
export const pickupCodePattern = /^\d{3}-[A-Z2-9]{4}$/;
// Personal invite code such as K7QMRT: six characters of the same alphabet.
export const referralPattern = /^[A-HJKMNP-Z2-9]{6}$/;
export const referralCode = (bytes: Uint8Array) =>
  Array.from(bytes.slice(0, 6), (b) => codeAlphabet[b % 31]).join('');
// Halves of banana bread become whole moulds plus, at most, one half.
export const bananaSplit = (halves: number) => ({
  whole: Math.floor(halves / 2),
  half: halves % 2,
});
export type OrderItem = {
  product: string;
  name: string;
  quantity: number;
  unitPrice: number;
};
export type Order = {
  id: string;
  code: string;
  requestId: string;
  bakeId: string;
  name: string;
  email: string;
  phone: string;
  quantity: number;
  product: string;
  productName: string;
  // What the customer pays: the items plus `shipping`.
  total: number;
  // Delivery fee in cents (0 when free). Absent on orders made before the
  // fee existed: those were all free.
  shipping?: number;
  pickupDate: string;
  pickupAddress: string;
  pickupWindow: string;
  source: string;
  // Noted from the panel for a business: business prices, no delivery fee.
  business?: boolean;
  // Delivery at 0 €, set by the owner (early customers who never paid it).
  freeShipping?: boolean;
  // Discount in cents set by the owner, already taken off `total`.
  discount?: number;
  // PENDING_PAYMENT: paying by card, the loaves held until Mollie says paid.
  status: 'PENDING_PAYMENT' | 'CONFIRMED' | 'COLLECTED' | 'CANCELLED';
  createdAt: string;
  // How it is paid. Absent on orders made before the choice existed: those
  // are paid on delivery (cash or Bizum).
  payment?: OrderPayment;
  emailStatus: 'PENDING' | 'SENT' | 'FAILED' | 'DISABLED';
  // Absent on orders created before emails were translated.
  lang?: Lang;
  // Home delivery; absent on pickup orders. The purge removes `address` and
  // `notes`.
  delivery?: { town: string; address?: string; notes?: string };
  // First order of this customer: the baker adds the welcome gift.
  firstOrder?: boolean;
  // Private one-click cancellation link; absent on orders made before it existed.
  cancelToken?: string;
  // "Convida un veí": the buyer's own invite code, whether this first order
  // came through a friend's code (gift croissant) and how many gift
  // croissants it carries for friends this buyer brought.
  referralCode?: string;
  invited?: boolean;
  referralGifts?: number;
  // Set on orders the weekly job placed for a "pa fix": token manages it.
  subscription?: { token: string };
  // Absent on orders created before banana bread could be ordered online:
  // those are `quantity` loaves of `productName`.
  items?: OrderItem[];
  // Owner's panel only: the stop number the baker gave it in this bake's
  // delivery round, and whether its bag is ready.
  routeStop?: number;
  packed?: boolean;
};
export const orderItems = (o: Order): OrderItem[] =>
  o.items?.length
    ? o.items
    : [
        {
          product: o.product,
          name: o.productName,
          quantity: o.quantity,
          unitPrice: o.quantity ? Math.round(o.total / o.quantity) : o.total,
        },
      ];
// "2 × La de cada semana · 1 × Banana bread": one line for subjects and lists.
export const orderSummary = (o: Order, separator = ' · ') =>
  orderItems(o)
    .map((i) => `${i.quantity} × ${i.name}`)
    .join(separator);
// The daily job reminds customers whose pickup falls within the next 30 hours.
export const reminderWindowHours = 30;
export const reminderDue = (pickupIso: string, now = Date.now()) => {
  const left = Date.parse(pickupIso) - now;
  return left > 0 && left <= reminderWindowHours * 3600000;
};
// Spreadsheet apps run cells starting with these characters as formulas.
export const csvCell = (v: unknown) => {
  const text = String(v ?? '');
  return (
    '"' +
    (/^[=+\-@\t\r]/.test(text) ? `'${text}` : text).replaceAll('"', '""') +
    '"'
  );
};

// ---- Automated funnel -------------------------------------------------------
// Which bake days get the weekly emails (opening and last call). Saturday's
// only by default, so subscribers get at most two emails a week;
// NEWSLETTER_DAYS=3,6 adds Wednesday's.
export function newsletterDays(value = process.env.NEWSLETTER_DAYS) {
  const days = (value ?? '6')
    .split(',')
    .map((d) => Number(d.trim()))
    .filter((d) => bakeDays.some((b) => b.weekday === d));
  return days.length ? days : [6];
}
export type BroadcastKind = 'open' | 'last';
// What the funnel may send now for a bake taking orders:
//  open: it opened within the last 36 hours and closes in more than a day;
//  last: it closes within the next 8 hours (the daily run on closing day).
// A sold-out, closed or not-yet-open bake gets nothing.
export function broadcastDue(
  b: {
    status: BakeState;
    opensAt: string;
    deadline: string;
    pickupDate: string;
  },
  now = Date.now(),
  days = newsletterDays(),
): BroadcastKind | null {
  if (b.status !== 'OPEN') return null;
  if (!days.includes(madridWeekday(b.pickupDate))) return null;
  const opens = Date.parse(b.opensAt);
  const left = Date.parse(b.deadline) - now;
  if (now < opens || left <= 0) return null;
  if (left <= 8 * 3600000) return 'last';
  if (now - opens <= 36 * 3600000 && left > 24 * 3600000) return 'open';
  return null;
}
// After-delivery follow-ups, counted over a customer's orders that were not
// cancelled: a thank-you (review, neighbour, weekly email) after the first,
// the "pa fix" offer after the second. Standing orders get neither.
export type FollowupKind = 'thanks' | 'pafix';
export function followupKind(
  orderNumber: number,
  hasSubscription: boolean,
): FollowupKind | null {
  if (orderNumber === 1) return 'thanks';
  if (orderNumber === 2 && !hasSubscription) return 'pafix';
  return null;
}
// The follow-up goes out the day after delivery: between 20 hours and 5 days.
export const followupDue = (pickupIso: string, now = Date.now()) => {
  const since = now - Date.parse(pickupIso);
  return since >= 20 * 3600000 && since <= 5 * 86400000;
};

// Gift croissants an order carries: one if the buyer came invited, plus one
// per friend they brought whose first order has been delivered.
export const giftCroissants = (o: Pick<Order, 'invited' | 'referralGifts'>) =>
  (o.invited ? 1 : 0) + (o.referralGifts || 0);
