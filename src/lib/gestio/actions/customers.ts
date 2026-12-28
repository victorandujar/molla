// Actions about people rather than one order: their pa fix, the list of
// those who pay by card, and who gets no more emails.
import { clearPrepay } from '../../store';
import { allowEmails, stopEmails } from '../../email-admin';
import {
  applyToOpenOrder,
  clearSkips,
  setSubscriptionStatus,
  skipNext,
  subscriptionById,
  updateSubscription,
} from '../../subscriptions';
import { subscriptionSchema } from '../../domain';
import { AppError } from '../../messages';
import { after, issue } from '../../http';
import { sendConfirmation, sendSubscriptionChanged } from '../../email';
import { field, fields, type Action } from './types';

// Pause, resume or cancel a pa fix for a customer who asked by phone.
export const sub: Action = async (form) => {
  const to = field(form, 'to');
  let ok = false;
  if (to === 'PAUSED' || to === 'ACTIVE' || to === 'CANCELLED') {
    const target = await subscriptionById(field(form, 'sub'));
    if (target) ok = !!(await setSubscriptionStatus(target.token, to));
  }
  return { ok, query: { subdone: ok ? to : 'none' }, hash: 'panfijo' };
};

// Skip the next delivery, or stop skipping it.
export const subSkip: Action = async (form) => {
  const target = await subscriptionById(field(form, 'sub'));
  const clear = field(form, 'to') === 'clear';
  const ok = target?.status === 'ACTIVE';
  if (ok) await (clear ? clearSkips(target.token) : skipNext(target.token));
  return {
    ok,
    query: { subdone: ok ? (clear ? 'UNSKIPPED' : 'SKIPPED') : 'none' },
    hash: 'panfijo',
  };
};

// Change a pa fix. The change is kept even when this week's order cannot
// follow it (no room left): then it starts with the next one, and it says so.
export const subEdit: Action = async (form) => {
  const id = field(form, 'sub');
  const before = await subscriptionById(id);
  const failed = (why: string) => ({
    ok: false,
    query: { subdone: why, subid: id },
    hash: 'panfijo',
  });
  if (!before) return failed('none');
  const parsed = subscriptionSchema.safeParse({
    ...fields(form),
    payment: field(form, 'payment') || before.payment || 'cash',
    // Accepted by the customer when signing up.
    terms: 'yes',
    privacy: 'yes',
    website: '',
    source: undefined,
    lang: before.lang,
  });
  if (!parsed.success) return failed(issue(parsed.error, 'invalid'));
  const done = await updateSubscription(id, parsed.data);
  if (!done) return failed('none');
  let result = 'EDITED';
  if (field(form, 'apply') === 'yes')
    try {
      const { kind, order } = await applyToOpenOrder(done.before, done.sub);
      if (kind === 'updated') result = 'EDITED_OPEN';
      if (kind === 'placed') {
        result = 'EDITED_PLACED';
        if (order) after(sendConfirmation(order));
      }
      if (kind === 'cancelled') result = 'EDITED_CANCELLED';
    } catch (e) {
      if (!(e instanceof AppError)) throw e;
      result = 'EDITED_NEXT';
    }
  if (field(form, 'notify') === 'yes') after(sendSubscriptionChanged(done.sub));
  return { ok: true, query: { subdone: result }, hash: 'panfijo' };
};

export const prepayClear: Action = async (form) => {
  await clearPrepay(field(form, 'phone'));
  return { ok: true, query: { done: 'PREPAY_CLEARED' }, hash: 'tarjeta' };
};

// Someone asked not to get emails any more, or a stop noted by mistake is
// undone.
export const emails =
  (stop: boolean): Action =>
  async (form) => {
    const email = field(form, 'email');
    const ok = stop ? await stopEmails(email) : await allowEmails(email);
    return {
      ok,
      query: {
        mail: ok ? (stop ? 'stopped' : 'allowed') : 'bad',
        who: email.trim().toLowerCase(),
      },
      hash: 'emails',
    };
  };
