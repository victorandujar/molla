import type { APIRoute } from 'astro';
import { clientIp, json } from '../../../lib/http';
import { orderForPayment, rateLimit } from '../../../lib/store';
import { orderView, syncPayment } from '../../../lib/checkout';
// The page the buyer comes back to after paying asks here. It reads the
// payment from Mollie too, so the order is confirmed even when the webhook
// has not arrived (or cannot: local, a protected preview). The order's
// private token proves it is theirs.
const uuid = /^[0-9a-f-]{36}$/i;
export const GET: APIRoute = async (ctx) => {
  const id = ctx.url.searchParams.get('order') || '';
  const token = ctx.url.searchParams.get('t') || '';
  if (!uuid.test(id) || !uuid.test(token))
    return json({ state: 'missing' }, 404);
  if (!(await rateLimit(`payment-status|${clientIp(ctx)}`, 60)))
    return json({ state: 'busy' }, 429);
  try {
    let order = await orderForPayment(id, token);
    if (!order) return json({ state: 'missing' }, 404);
    if (order.status === 'PENDING_PAYMENT')
      order = { ...(await syncPayment(order)), paymentId: order.paymentId };
    const state =
      order.status === 'PENDING_PAYMENT'
        ? 'pending'
        : order.payment?.status === 'PAID' && order.status !== 'CANCELLED'
          ? 'paid'
          : order.status === 'CANCELLED'
            ? 'failed'
            : 'paid';
    return json({ state, order: state === 'paid' ? orderView(order) : null });
  } catch (e) {
    console.error('Payment status failed', e instanceof Error ? e.message : e);
    return json({ state: 'pending' }, 503);
  }
};
