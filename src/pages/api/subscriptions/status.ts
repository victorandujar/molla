import type { APIRoute } from 'astro';
import { clientIp, json, langOf } from '../../../lib/http';
import { rateLimit } from '../../../lib/store';
import { openOrderOf, subscriptionByToken } from '../../../lib/subscriptions';
import { syncSetup } from '../../../lib/standing-card';
import { subscriptionView } from '../../../lib/checkout';
// The sign-up page asks here when the customer comes back from authorising
// the card. It reads Mollie too, so the pa fix starts even when the webhook
// has not arrived. The private token proves it is theirs.
export const GET: APIRoute = async (ctx) => {
  const token = ctx.url.searchParams.get('t') || '';
  if (!/^[0-9a-f-]{36}$/i.test(token)) return json({ state: 'missing' }, 404);
  if (!(await rateLimit(`subscription-status|${clientIp(ctx)}`, 60)))
    return json({ state: 'busy' }, 429);
  try {
    const sub = await subscriptionByToken(token);
    if (!sub) return json({ state: 'missing' }, 404);
    const state = await syncSetup(sub);
    if (state !== 'ready') return json({ state });
    const now = (await subscriptionByToken(token))!;
    const open = await openOrderOf(now);
    return json({
      state,
      subscription: subscriptionView(now, open?.order ?? null, langOf(ctx)),
    });
  } catch (e) {
    console.error(
      'Subscription status failed',
      e instanceof Error ? e.message : e,
    );
    return json({ state: 'pending' }, 503);
  }
};
