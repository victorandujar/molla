// The pa fix paid by card, from the sign-up to each delivery: authorising
// the card at Mollie, starting the pa fix, charging every order when its
// bake closes, and letting go of the card when it ends. Skipping a week
// before the close therefore never needs a refund.
import type { APIContext } from 'astro';
import type { Order, Subscription } from './domain';
import { brand } from './config';
import { AppError } from './messages';
import { after } from './http';
import {
  attachPayment,
  chargesDue,
  claimCharge,
  currentBake,
  orderForPayment,
  setOrderMethod,
  settleCharge,
} from './store';
import {
  activateCard,
  attachSetup,
  dropSetup,
  forgetMandate,
  mandatesToRevoke,
  openOrderOf,
  placeForSubscription,
  subscriptionByToken,
} from './subscriptions';
import {
  cardLabelOf,
  chargeMandate,
  createCustomer,
  createSetupPayment,
  findCharge,
  getMandate,
  getPayment,
  outcome,
  PaymentError,
  revokeMandate,
  simulated,
  type MolliePayment,
} from './payments';
import { refundIfPaid, webhookUrl } from './checkout';
import {
  notifyOwnerChargeFailed,
  notifyOwnerSubscription,
  sendChargeFailed,
  sendConfirmation,
  sendSubscriptionWelcome,
} from './email';
import { dayInSentence } from './email-templates';

const log = (what: string, e: unknown) =>
  console.error(what, e instanceof Error ? e.message : e);

// The link where the customer authorises the card. `back` is a page of this
// site; Mollie sends the customer there afterwards.
export async function cardSetupFor(
  sub: Subscription,
  ctx: Pick<APIContext, 'url'>,
  back: URL,
): Promise<string> {
  if (simulated()) {
    // The local demo stands in for Mollie: authorising is one click away.
    await attachSetup(sub.id, 'cst_demo', `tr_demo${sub.id.slice(0, 8)}`);
    return `/api/payments/demo?sub=${sub.token}&back=${encodeURIComponent(back.href)}`;
  }
  try {
    const customerId =
      sub.mollieCustomerId || (await createCustomer(sub.name, sub.email));
    const payment = await createSetupPayment({
      subscriptionId: sub.id,
      customerId,
      lang: sub.lang,
      redirectUrl: back.href,
      webhookUrl: webhookUrl(ctx.url.origin),
    });
    await attachSetup(sub.id, customerId, payment.id);
    return payment.checkoutUrl;
  } catch (e) {
    log('Card setup failed', e);
    throw new AppError('paymentFailed', 502);
  }
}

// Places the first order if the open bake is of its day and has room, and
// sends the welcome. Once per pa fix: at sign-up, or when its card is ready.
export async function startSubscription(
  sub: Subscription,
): Promise<Order | null> {
  let first: Order | null = null;
  try {
    const placed = await placeForSubscription(sub, await currentBake());
    if (placed.kind === 'placed') first = placed.order;
  } catch {
    /* No open bake yet: the weekly job places the first order. */
  }
  after(
    Promise.all([
      sendSubscriptionWelcome(
        sub,
        first ? dayInSentence(first.pickupDate, sub.lang) : '',
      ),
      first ? sendConfirmation(first) : null,
      notifyOwnerSubscription(sub),
    ]),
  );
  return first;
}

async function cardReady(
  sub: Subscription,
  paymentId: string,
  mandateId: string,
  label: string,
) {
  const done = await activateCard(sub.id, paymentId, mandateId, label);
  if (!done) return;
  if (done.started) await startSubscription(done.sub);
  else {
    // A running pa fix that now pays by card: so does this week's order.
    const open = await openOrderOf(done.sub);
    if (open) await setOrderMethod(open.order.id, 'card');
  }
  if (
    done.oldMandate &&
    done.oldMandate !== mandateId &&
    sub.mollieCustomerId &&
    !simulated()
  )
    await revokeMandate(sub.mollieCustomerId, done.oldMandate).catch((e) =>
      log('Revoking the old card failed', e),
    );
}

export type SetupState = 'pending' | 'ready' | 'failed';
// Reads the authorisation from Mollie and applies it: the webhook and the
// return page both end here.
export async function syncSetup(sub: Subscription): Promise<SetupState> {
  const id = sub.setupPaymentId;
  if (!id)
    return sub.status !== 'PENDING' && sub.mandateId ? 'ready' : 'failed';
  if (simulated()) return 'pending';
  const payment = await getPayment(id);
  if (payment.metadata?.subscriptionId !== sub.id) return 'failed';
  const result = outcome(payment.status);
  if (result === 'open') return 'pending';
  if (result === 'failed') {
    await dropSetup(sub.id, id);
    return 'failed';
  }
  if (!payment.mandateId || !sub.mollieCustomerId) return 'pending';
  const mandate = await getMandate(sub.mollieCustomerId, payment.mandateId);
  if (mandate.status === 'invalid') {
    await dropSetup(sub.id, id);
    return 'failed';
  }
  await cardReady(sub, id, mandate.id, cardLabelOf(mandate));
  return 'ready';
}
// The local demo's stand-in for Mollie saying yes or no.
export async function simulateSetup(sub: Subscription, ok: boolean) {
  if (!sub.setupPaymentId) return;
  if (ok)
    await cardReady(sub, sub.setupPaymentId, 'mdt_demo', 'Visa ···· 4242');
  else await dropSetup(sub.id, sub.setupPaymentId);
}

// ---- Charging ---------------------------------------------------------------

export async function applyCharge(order: Order, payment: MolliePayment) {
  if (payment.metadata?.orderId !== order.id) return 'open';
  const result = outcome(payment.status);
  if (result === 'open') return 'open';
  await finishCharge(order.id, result, payment.paidAt);
  return result;
}
async function finishCharge(
  orderId: string,
  result: 'paid' | 'failed',
  paidAt?: string,
) {
  const settled = await settleCharge(orderId, result, paidAt);
  if (settled?.change === 'refund')
    await refundIfPaid(settled.order, 'lateRefunded');
  if (settled?.change === 'failed' && settled.order.status !== 'CANCELLED')
    after(
      Promise.all([
        sendChargeFailed(settled.order),
        notifyOwnerChargeFailed(settled.order),
      ]),
    );
}

async function chargeOne(id: string): Promise<'paid' | 'failed' | 'open'> {
  const current = await orderForPayment(id);
  if (current?.paymentId && current.payment?.status === 'PENDING')
    return simulated()
      ? 'open'
      : applyCharge(current, await getPayment(current.paymentId));
  const claimed = await claimCharge(id);
  if (!claimed) return 'open';
  const { order, retry } = claimed;
  // The owner's discount covers it all: nothing to charge.
  if (order.total <= 0 || simulated()) {
    await finishCharge(id, 'paid');
    return 'paid';
  }
  const sub = await subscriptionByToken(order.subscription!.token);
  if (!sub?.mandateId || !sub.mollieCustomerId) {
    await finishCharge(id, 'failed');
    return 'failed';
  }
  try {
    const payment =
      (retry ? await findCharge(sub.mollieCustomerId, id) : null) ??
      (await chargeMandate({
        orderId: id,
        code: order.code,
        totalCents: order.total,
        customerId: sub.mollieCustomerId,
        mandateId: sub.mandateId,
        webhookUrl: webhookUrl(brand.site || ''),
      }));
    await attachPayment(id, payment.id);
    return await applyCharge(order, payment);
  } catch (e) {
    // Mollie says no (the card expired or was withdrawn): pay on delivery.
    // Anything else (no answer, Mollie down) is tried again by the next job.
    if (e instanceof PaymentError && [404, 410, 422].includes(e.status)) {
      log('Card charge refused', e);
      await finishCharge(id, 'failed');
      return 'failed';
    }
    throw e;
  }
}

// Every order whose bake has closed. One failing never stops the rest.
export async function runChargeJob() {
  const result = { paid: 0, failed: 0, open: 0, errors: 0, revoked: 0 };
  for (const id of await chargesDue())
    try {
      result[await chargeOne(id)]++;
    } catch (e) {
      log('Card charge failed', e);
      result.errors++;
    }
  for (const sub of await mandatesToRevoke())
    try {
      if (!simulated() && sub.mollieCustomerId)
        await revokeMandate(sub.mollieCustomerId, sub.mandateId!);
      await forgetMandate(sub.id);
      result.revoked++;
    } catch (e) {
      log('Revoking a card failed', e);
      result.errors++;
    }
  return result;
}
