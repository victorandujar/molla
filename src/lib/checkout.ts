// Card payment of an order, from the checkout link to the refund. Glues the
// order store, Mollie (payments.ts) and the emails together.
import type { APIContext } from 'astro';
import {
  orderItems,
  paidOnline,
  type Order,
  type Subscription,
} from './domain';
import { dayInSentence, manageUrl } from './email-templates';
import { brand, isDemo } from './config';
import {
  attachPayment,
  orderForPayment,
  setPaymentStatus,
  settlePayment,
  type PaymentOrder,
} from './store';
import {
  createPayment,
  getPayment,
  outcome,
  refundPayment,
  simulated,
} from './payments';
import { notifyOwner, notifyOwnerPayment, sendConfirmation } from './email';
import { after } from './http';
import { AppError, type Lang } from './messages';

const log = (what: string, e: unknown) =>
  console.error(what, e instanceof Error ? e.message : e);

// Only paths of this site: the page the order was made on (never `//host`,
// which a browser reads as another site).
export const safeReturnPath = (path: unknown) =>
  typeof path === 'string' && /^\/(?!\/)[a-z0-9/-]{0,80}$/.test(path)
    ? path
    : '/';

const returnUrl = (origin: string, path: unknown, o: Order) => {
  const url = new URL(safeReturnPath(path), origin);
  url.searchParams.set('pago', o.id);
  url.searchParams.set('t', o.cancelToken!);
  return url.href;
};
// Mollie only calls public HTTPS addresses.
export const webhookUrl = (origin: string) =>
  /^https:\/\//.test(origin) && !/localhost|127\.0\.0\.1/.test(origin)
    ? `${origin}/api/payments/webhook`
    : undefined;

// The checkout link of a card order waiting to be paid. A repeated request
// (a double click, a reload) gets the payment already open, not a new one.
export async function checkoutFor(
  order: Order,
  ctx: Pick<APIContext, 'url'>,
  path: unknown,
): Promise<string> {
  const origin = ctx.url.origin;
  const back = returnUrl(origin, path, order);
  if (simulated())
    // The local demo stands in for Mollie: "paying" is one click away.
    return `/api/payments/demo?order=${order.id}&t=${order.cancelToken}&back=${encodeURIComponent(back)}`;
  const stored = await orderForPayment(order.id);
  if (stored?.paymentId) {
    try {
      const open = await getPayment(stored.paymentId);
      const href = open._links?.checkout?.href;
      if (outcome(open.status) === 'open' && href) return href;
    } catch (e) {
      log('Reading the open payment failed', e);
    }
  }
  try {
    const payment = await createPayment({
      orderId: order.id,
      code: order.code,
      totalCents: order.total,
      lang: order.lang || 'es',
      redirectUrl: back,
      webhookUrl: webhookUrl(origin),
    });
    await attachPayment(order.id, payment.id);
    return payment.checkoutUrl;
  } catch (e) {
    log('Creating the payment failed', e);
    // Without a checkout the order cannot be paid: give its loaves back.
    await settlePayment(order.id, 'failed').catch((err) =>
      log('Releasing the unpaid order failed', err),
    );
    throw new AppError('paymentFailed', 502);
  }
}

// Reads the payment from Mollie and applies it: the webhook and the return
// page both end here. Emails go out once, when the order is confirmed.
export async function syncPayment(order: PaymentOrder): Promise<Order> {
  if (!order.paymentId || simulated()) return order;
  const payment = await getPayment(order.paymentId);
  // A payment that is not this order's is ignored.
  if (payment.metadata?.orderId !== order.id) return order;
  const result = outcome(payment.status);
  if (result === 'open') return order;
  const settled = await settlePayment(order.id, result, payment.paidAt);
  if (!settled) return order;
  await afterSettled(settled.order, settled.change);
  return settled.order;
}

export async function afterSettled(
  order: Order,
  change: 'confirmed' | 'cancelled' | 'refund' | 'none',
) {
  if (change === 'confirmed')
    after(Promise.all([sendConfirmation(order), notifyOwner(order)]));
  if (change === 'refund') {
    const refunded = await refundIfPaid(order, 'lateRefunded');
    return refunded;
  }
  return order;
}

// A paid order that is cancelled (by the customer, by the owner, or because
// it was paid too late) gets its money back through Mollie. If Mollie
// refuses, the owner is told to refund it by hand.
export async function refundIfPaid(
  order: Order,
  notice: 'refunded' | 'lateRefunded' = 'refunded',
): Promise<Order> {
  if (!paidOnline(order) || !order.payment?.id) return order;
  let status: 'REFUNDED' | 'REFUND_FAILED' = 'REFUNDED';
  if (!simulated())
    try {
      await refundPayment(order.payment.id, order.total);
    } catch (e) {
      log('Refund failed', e);
      status = 'REFUND_FAILED';
    }
  await setPaymentStatus(order.id, status);
  const updated = { ...order, payment: { ...order.payment, status } };
  after(
    notifyOwnerPayment(
      updated,
      status === 'REFUND_FAILED' ? 'refundFailed' : notice,
    ),
  );
  return updated;
}

// What the confirmation on the page shows: right after ordering, or after
// paying by card.
export const orderView = (order: Order) => ({
  id: order.id,
  code: order.code,
  // For the WhatsApp confirmation, which signs with it.
  name: order.name,
  quantity: order.quantity,
  items: orderItems(order).map(({ name, quantity }) => ({ name, quantity })),
  total: order.total,
  shipping: order.shipping ?? 0,
  pickupDate: order.pickupDate,
  pickupAddress: order.pickupAddress,
  pickupWindow: order.pickupWindow,
  delivery: order.delivery,
  firstOrder: !!order.firstOrder,
  referralCode: order.referralCode || '',
  invited: !!order.invited,
  referralGifts: order.referralGifts || 0,
  contact: brand.contact,
  demo: isDemo,
  payment: order.payment?.method || 'cash',
  paid: order.payment?.status === 'PAID',
});

// What the sign-up page shows once a pa fix is running.
export const subscriptionView = (
  sub: Subscription,
  first: Order | null,
  lang: Lang,
) => ({
  manage: manageUrl(sub.token, lang).replace(/^https?:\/\/[^/]+/, ''),
  firstDay: first ? dayInSentence(first.pickupDate, lang) : '',
  firstWindow: first?.pickupWindow ?? '',
  firstCode: first?.code ?? '',
  total: first?.total ?? 0,
  card: sub.payment === 'card' ? sub.cardLabel || '' : '',
  demo: isDemo,
});
