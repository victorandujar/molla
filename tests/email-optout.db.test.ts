// Stopping someone's emails from the owner's panel, against a real
// PostgreSQL (empties the orders and list tables):
//   TEST_DATABASE_URL=postgres://… npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import postgres from 'postgres';

const url = process.env.TEST_DATABASE_URL;
const skip = url
  ? false
  : 'Define TEST_DATABASE_URL para probar con PostgreSQL';

test(
  'a stopped email leaves the list and gets no automatic email',
  { skip },
  async () => {
    process.env.DATABASE_URL = url;
    const db = postgres(url!, { max: 1 });
    const funnel = await import('../src/lib/funnel');
    const admin = await import('../src/lib/email-admin');
    try {
      await db`TRUNCATE referrals, email_sends, order_items, orders, subscriptions, customers, bakes, waitlist_subscribers, email_optouts CASCADE`;
      const join = (email: string) =>
        db`INSERT INTO waitlist_subscribers (email,source,consent_version,unsubscribe_token,confirm_token,confirmed_at,lang)
          VALUES (${email},'web','test',${randomUUID()},${randomUUID()},now(),'es')`;
      await join('ana@example.com');
      await join('biel@example.com');

      // Ana asks the baker by WhatsApp; the address is typed with capitals.
      assert.equal(await admin.stopEmails('  Ana@Example.com '), true);
      assert.equal(await admin.stopEmails('not an email'), false);

      // Bake open and campaigns: only Biel.
      await db`INSERT INTO bakes(id,number,pickup_date,deadline,opens_at,capacity,status) VALUES ('hornada-060','060',now() + interval '3 days',now() + interval '1 day',now() - interval '1 hour',25,'OPEN')`;
      const open = await funnel.claimBroadcast('open', 'hornada-060', 10);
      assert.deepEqual(
        open.map((r) => r.email),
        ['biel@example.com'],
      );
      const campaign = await funnel.claimCampaign('xmas', undefined, 10);
      assert.deepEqual(
        campaign.map((r) => r.email),
        ['biel@example.com'],
      );

      // Follow-ups after a delivered order: not for Ana.
      await db`INSERT INTO bakes(id,number,pickup_date,deadline,opens_at,capacity,status) VALUES ('hornada-059','059',now() - interval '1 day',now() - interval '3 days',now() - interval '6 days',25,'COMPLETED')`;
      for (const email of ['ana@example.com', 'biel@example.com']) {
        const customer = randomUUID();
        await db`INSERT INTO customers (id,email,name,phone) VALUES (${customer},${email},'Nom','612345678')`;
        const id = randomUUID();
        await db`INSERT INTO orders (id,code,request_id,bake_id,customer_id,snapshot,status,cancel_token)
          VALUES (${id},${'059-' + email.slice(0, 4).toUpperCase()},${randomUUID()},'hornada-059',${customer},${db.json({ id, email, emailStatus: 'SENT', pickupDate: new Date().toISOString() })},'CONFIRMED',${randomUUID()})`;
      }
      assert.deepEqual(
        (await funnel.deliveredOrders()).map((d) => d.order.email),
        ['biel@example.com'],
      );

      // The panel shows who got what, the list and the stop.
      const overview = await admin.emailOverview();
      assert.deepEqual(
        overview.sent.open.map((r) => r.email),
        ['biel@example.com'],
      );
      assert.equal(overview.sent.confirmation.length, 2);
      assert.deepEqual(
        overview.list.map((s) => s.email),
        ['biel@example.com'],
      );
      assert.deepEqual(
        overview.stopped.map((s) => s.email),
        ['ana@example.com'],
      );

      // Her own tick at checkout is new consent: it lifts the stop.
      await funnel.optInFromOrder('ana@example.com', 'web', 'es');
      assert.equal((await admin.emailOverview()).stopped.length, 0);

      // And a stop noted by mistake can be undone.
      await admin.stopEmails('biel@example.com');
      assert.equal(await admin.allowEmails('biel@example.com'), true);
      assert.equal(await admin.allowEmails('biel@example.com'), false);
    } finally {
      await db.end();
    }
  },
);
