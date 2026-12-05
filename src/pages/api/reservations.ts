import type { APIRoute } from 'astro';
import { guard, body, json, langOf, error, issue, after } from '../../lib/http';
import { hasMailbox, reservationSchema } from '../../lib/domain';
import { reserve } from '../../lib/store';
import { sendConfirmation, notifyOwner } from '../../lib/email';
import { optInFromOrder } from '../../lib/funnel';
import { AppError } from '../../lib/messages';
import { cardEnabled } from '../../lib/payments';
import { checkoutFor, orderView } from '../../lib/checkout';
export const POST: APIRoute = async (ctx) => {
  const lang = langOf(ctx);
  try {
    const denied = await guard(ctx, 'reservation');
    if (denied) return denied;
    const raw = await body(ctx);
    const result = reservationSchema.safeParse(raw);
    if (!result.success)
      return error(lang, issue(result.error, 'invalid'), 400);
    if (result.data.payment === 'card' && !cardEnabled())
      return error(lang, 'cardUnavailable', 409);
    const order = await reserve({ ...result.data, lang });
    // The buyer ticked "tell me when each bake opens".
    if (result.data.news && hasMailbox(order.email))
      after(
        optInFromOrder(order.email, order.source, lang).catch((e) =>
          console.error(
            'Checkout opt-in failed',
            e instanceof Error ? e.message : e,
          ),
        ),
      );
    // Paying by card: the order waits, holding its loaves, while the buyer
    // pays at Mollie. Its emails go out once it is paid (checkout.ts).
    if (order.status === 'PENDING_PAYMENT') {
      const checkoutUrl = await checkoutFor(
        order,
        ctx,
        (raw as { returnPath?: unknown }).returnPath,
      );
      return json({ id: order.id, payment: { checkoutUrl } }, 201);
    }
    // Emails go out after the response; they never roll back a confirmed
    // order, and the daily job retries a failed confirmation.
    after(Promise.all([sendConfirmation(order), notifyOwner(order)]));
    return json(orderView(order), 201);
  } catch (e) {
    if (e instanceof AppError) return error(lang, e.key, e.status);
    console.error('Reservation failed', e instanceof Error ? e.message : e);
    return error(lang, 'reservationFailed', 503);
  }
};
