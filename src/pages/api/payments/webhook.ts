import type { APIRoute } from 'astro';
import { getPayment, isPaymentId, PaymentError } from '../../../lib/payments';
import { orderForPayment } from '../../../lib/store';
import { syncPayment } from '../../../lib/checkout';
import { applyCharge, syncSetup } from '../../../lib/standing-card';
import { subscriptionById } from '../../../lib/subscriptions';
// Mollie calls this with `id=tr_…` whenever a payment changes. The body says
// nothing else: the state is read back from Mollie with the secret key, so
// a forged call changes nothing. An unknown id still answers 200 (Mollie
// would retry otherwise); a failure to read Mollie answers 500 so it retries.
export const POST: APIRoute = async ({ request }) => {
  const text = await request.text();
  if (text.length > 1024) return new Response(null, { status: 413 });
  const id = new URLSearchParams(text).get('id') || '';
  if (!isPaymentId(id)) return new Response(null, { status: 200 });
  try {
    const payment = await getPayment(id);
    const subscriptionId = payment.metadata?.subscriptionId;
    if (subscriptionId) {
      // The card of a pa fix being authorised.
      const sub = await subscriptionById(subscriptionId);
      if (sub?.setupPaymentId === id) await syncSetup(sub);
      return new Response(null, { status: 200 });
    }
    const orderId = payment.metadata?.orderId;
    const order = orderId ? await orderForPayment(orderId) : null;
    if (order && order.paymentId === id)
      // A pa fix delivery charged to its saved card, or a one-off order.
      await (order.subscription
        ? applyCharge(order, payment)
        : syncPayment(order));
    return new Response(null, { status: 200 });
  } catch (e) {
    // Not a payment of this account: nothing to retry.
    if (e instanceof PaymentError && e.status === 404)
      return new Response(null, { status: 200 });
    console.error('Payment webhook failed', e instanceof Error ? e.message : e);
    return new Response(null, { status: 500 });
  }
};
