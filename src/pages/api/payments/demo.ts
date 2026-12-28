import type { APIRoute } from 'astro';
import { isDemo } from '../../../lib/config';
import {
  attachPayment,
  orderForPayment,
  settlePayment,
} from '../../../lib/store';
import { simulateSetup } from '../../../lib/standing-card';
import { subscriptionByToken } from '../../../lib/subscriptions';
import { afterSettled, safeReturnPath } from '../../../lib/checkout';
// Local demo only: stands in for Mollie's checkout, paying at once (or
// failing, with `fail=1`), then goes back to the page like Mollie does.
export const GET: APIRoute = async ({ url }) => {
  if (!isDemo) return new Response(null, { status: 404 });
  // The card of a pa fix, authorised at once.
  const sub = await subscriptionByToken(url.searchParams.get('sub') || '');
  if (sub) {
    const to = new URL(url.searchParams.get('back') || '/', url.origin);
    if (to.origin !== url.origin) return new Response(null, { status: 404 });
    await simulateSetup(sub, !url.searchParams.get('fail'));
    return new Response(null, { status: 303, headers: { Location: to.href } });
  }
  const order = await orderForPayment(
    url.searchParams.get('order') || '',
    url.searchParams.get('t') || '',
  );
  const back = new URL(url.searchParams.get('back') || '/', url.origin);
  if (!order || back.origin !== url.origin)
    return new Response(null, { status: 404 });
  if (order.status === 'PENDING_PAYMENT') {
    await attachPayment(order.id, `tr_demo${order.code.replace(/\W/g, '')}`);
    const settled = await settlePayment(
      order.id,
      url.searchParams.get('fail') ? 'failed' : 'paid',
    );
    if (settled) await afterSettled(settled.order, settled.change);
  }
  const to = new URL(safeReturnPath(back.pathname), url.origin);
  to.search = back.search;
  // Not Response.redirect: its headers are immutable and the middleware
  // adds its own.
  return new Response(null, { status: 303, headers: { Location: to.href } });
};
