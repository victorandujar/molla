import type { APIRoute } from 'astro';
import { guard, body, json, langOf, error, issue } from '../../lib/http';
import { standingExtras, subscriptionSchema, withPlan } from '../../lib/domain';
import { createSubscription } from '../../lib/subscriptions';
import { cardSetupFor, startSubscription } from '../../lib/standing-card';
import { safeReturnPath, subscriptionView } from '../../lib/checkout';
import { cardEnabled } from '../../lib/payments';
import { AppError } from '../../lib/messages';

// Joining a "pa fix". Paid on delivery, it starts at once: the first order
// is placed right away when the open bake has room. By card, the customer
// goes to Mollie to authorise the card and it starts on the way back.
export const POST: APIRoute = async (ctx) => {
  const lang = langOf(ctx);
  try {
    const denied = await guard(ctx, 'subscription');
    if (denied) return denied;
    const form = await body(ctx);
    const result = subscriptionSchema.safeParse(withPlan(form));
    if (!result.success)
      return error(lang, issue(result.error, 'invalid'), 400);
    if (result.data.payment === 'card' && !cardEnabled())
      return error(lang, 'cardUnavailable', 409);
    // A bread off the menu for now, still on a page left open.
    if (standingExtras.some((e) => !e.available && result.data.extras[e.field]))
      return error(lang, 'productUnavailable', 409);
    const sub = await createSubscription({ ...result.data, lang });
    if (sub.status === 'PENDING') {
      const back = new URL(safeReturnPath(form.returnPath), ctx.url.origin);
      back.searchParams.set('alta', sub.token);
      return json({ checkoutUrl: await cardSetupFor(sub, ctx, back) }, 201);
    }
    // A repeated request of a card sign-up already running.
    const first = sub.payment === 'card' ? null : await startSubscription(sub);
    return json(subscriptionView(sub, first, lang), 201);
  } catch (e) {
    if (e instanceof AppError) return error(lang, e.key, e.status);
    console.error('Subscription failed', e instanceof Error ? e.message : e);
    return error(lang, 'reservationFailed', 503);
  }
};
