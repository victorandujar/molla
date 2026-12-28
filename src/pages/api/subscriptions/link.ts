import type { APIRoute } from 'astro';
import { after, body, error, guard, json, langOf } from '../../../lib/http';
import { standingLinkSchema } from '../../../lib/domain';
import { rateLimit } from '../../../lib/store';
import { liveSubscriptionsOf } from '../../../lib/subscriptions';
import { sendManageLink } from '../../../lib/email';
import { AppError } from '../../../lib/messages';

// «¿Ya tienes Pan fijo?»: emails the private link to whoever has one. The
// answer never says whether the address has a pa fix, and one address gets a
// few emails at most, whoever asks.
export const POST: APIRoute = async (ctx) => {
  const lang = langOf(ctx);
  try {
    const denied = await guard(ctx, 'manage-link', 6);
    if (denied) return denied;
    const r = standingLinkSchema.safeParse(await body(ctx));
    if (!r.success) return error(lang, 'email', 400);
    const { email } = r.data;
    if (await rateLimit(`manage-link-to|${email}`, 3)) {
      const subs = await liveSubscriptionsOf(email);
      after(Promise.all(subs.map(sendManageLink)));
    }
    return json({ ok: true });
  } catch (e) {
    if (e instanceof AppError) return error(lang, e.key, e.status);
    console.error('Manage link failed', e instanceof Error ? e.message : e);
    return error(lang, 'reservationFailed', 503);
  }
};
