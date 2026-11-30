// The owner's view of the emails: who got each kind lately, who is on the
// list, and a stop for anyone who asks not to be emailed any more.
import { demo, sql, useDemo } from './store';

export type EmailKind =
  | 'confirmation'
  | 'reminder'
  | 'open'
  | 'last'
  | 'campaign'
  | 'thanks'
  | 'pafix'
  | 'reward';
export type SentEmail = { email: string; at: string; ref: string };
export type Subscriber = {
  email: string;
  confirmed: boolean;
  since: string;
  lang: string;
  source: string;
};
export type EmailOverview = {
  sent: Record<EmailKind, SentEmail[]>;
  list: Subscriber[];
  stopped: { email: string; at: string }[];
};

const normal = (email: string) => email.trim().toLowerCase();
// Enough to catch a typo; the address is never emailed from here.
export const looksLikeEmail = (email: string) =>
  /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normal(email)) && email.length <= 254;

const empty = (): Record<EmailKind, SentEmail[]> => ({
  confirmation: [],
  reminder: [],
  open: [],
  last: [],
  campaign: [],
  thanks: [],
  pafix: [],
  reward: [],
});
const iso = (d: unknown) => new Date(d as string).toISOString();

export async function emailOverview(days = 28): Promise<EmailOverview> {
  if (useDemo())
    return demo((d) => ({
      sent: empty(),
      list: d.waitlist.map((s) => ({
        email: s.email,
        confirmed: !!s.confirmedAt,
        since: s.subscribedAt,
        lang: s.lang || 'es',
        source: s.source,
      })),
      stopped: (d.optouts || []).map((o) => ({ email: o.email, at: o.at })),
    }));
  const since = new Date(Date.now() - days * 86400000);
  const [sends, confirmations, reminders, list, stopped] = await Promise.all([
    sql!`SELECT kind, ref, email, sent_at FROM email_sends
      WHERE sent_at >= ${since} AND kind IN ('open','last','campaign','thanks','pafix','reward')
      ORDER BY sent_at DESC`,
    // Orders keep their emails' status in the snapshot; no-email orders
    // (phone-only) never get one.
    sql!`SELECT c.email, o.code, o.created_at FROM orders o JOIN customers c ON c.id=o.customer_id
      WHERE o.created_at >= ${since} AND o.snapshot->>'emailStatus'='SENT'
      ORDER BY o.created_at DESC`,
    sql!`SELECT c.email, o.code, o.reminder_sent_at FROM orders o JOIN customers c ON c.id=o.customer_id
      WHERE o.reminder_sent_at >= ${since}
      ORDER BY o.reminder_sent_at DESC`,
    sql!`SELECT email, confirmed_at, subscribed_at, lang, source FROM waitlist_subscribers
      ORDER BY (confirmed_at IS NULL), subscribed_at DESC`,
    sql!`SELECT email, created_at FROM email_optouts ORDER BY created_at DESC`,
  ]);
  const sent = empty();
  for (const r of sends)
    sent[r.kind as EmailKind]?.push({
      email: r.email as string,
      at: iso(r.sent_at),
      ref: r.ref as string,
    });
  for (const r of confirmations)
    sent.confirmation.push({
      email: r.email as string,
      at: iso(r.created_at),
      ref: r.code as string,
    });
  for (const r of reminders)
    sent.reminder.push({
      email: r.email as string,
      at: iso(r.reminder_sent_at),
      ref: r.code as string,
    });
  return {
    sent,
    list: list.map((r) => ({
      email: r.email as string,
      confirmed: !!r.confirmed_at,
      since: iso(r.subscribed_at),
      lang: r.lang as string,
      source: r.source as string,
    })),
    stopped: stopped.map((r) => ({
      email: r.email as string,
      at: iso(r.created_at),
    })),
  };
}

// Someone asked not to be emailed: off the list and off every automatic
// email from now on. Returns false for an address that does not look valid.
export async function stopEmails(raw: string) {
  if (!looksLikeEmail(raw)) return false;
  const email = normal(raw);
  if (useDemo())
    return demo((d) => {
      d.waitlist = d.waitlist.filter((s) => s.email !== email);
      d.optouts ||= [];
      if (!d.optouts.some((o) => o.email === email))
        d.optouts.push({ email, at: new Date().toISOString() });
      return true;
    });
  await sql!.begin(async (tx) => {
    await tx`INSERT INTO email_optouts (email) VALUES (${email}) ON CONFLICT DO NOTHING`;
    await tx`DELETE FROM waitlist_subscribers WHERE email=${email}`;
  });
  return true;
}

// Undo a stop noted by mistake. They are not put back on the list: that
// needs their own sign-up.
export async function allowEmails(raw: string) {
  const email = normal(raw);
  if (useDemo())
    return demo((d) => {
      const before = (d.optouts || []).length;
      d.optouts = (d.optouts || []).filter((o) => o.email !== email);
      return d.optouts.length < before;
    });
  const rows =
    await sql!`DELETE FROM email_optouts WHERE email=${email} RETURNING email`;
  return rows.length > 0;
}
