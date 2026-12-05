// Actions about people rather than one order: their pa fix, the list of
// those who pay by card, and who gets no more emails.
import { clearPrepay } from '../../store';
import { allowEmails, stopEmails } from '../../email-admin';
import { listSubscriptions, setSubscriptionStatus } from '../../subscriptions';
import { field, type Action } from './types';

// Pause, resume or cancel a pa fix for a customer who asked by phone.
export const sub: Action = async (form) => {
  const to = field(form, 'to');
  let ok = false;
  if (to === 'PAUSED' || to === 'ACTIVE' || to === 'CANCELLED') {
    const target = (await listSubscriptions()).find(
      (s) => s.id === field(form, 'sub'),
    );
    if (target) ok = !!(await setSubscriptionStatus(target.token, to));
  }
  return { ok, query: { subdone: ok ? to : 'none' }, hash: 'panfijo' };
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
