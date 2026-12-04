// Paying by card against a real PostgreSQL (empties the orders tables):
//   TEST_DATABASE_URL=postgres://… npm test
// Mollie itself is not called: these tests drive the order through what
// checkout.ts does with Mollie's answer (settlePayment).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import postgres from 'postgres';

const url = process.env.TEST_DATABASE_URL;
const skip = url
  ? false
  : 'Define TEST_DATABASE_URL para probar con PostgreSQL';

test(
  'card orders hold their loaves until paid, expire, come back or refund',
  { skip },
  async () => {
    process.env.DATABASE_URL = url;
    // Card payment is offered when a key is set.
    process.env.MOLLIE_API_KEY = 'test_dummydummydummydummy';
    const db = postgres(url!, { max: 1 });
    const store = await import('../src/lib/store');
    const { weeklyCyclePlan } = await import('../src/lib/domain');
    const { AppError } = await import('../src/lib/messages');
    try {
      await db`TRUNCATE referrals, email_sends, order_items, orders, subscriptions, customers, bakes, prepay_required CASCADE`;
      await db`INSERT INTO products(id,name,price) VALUES ('clasica','La de cada semana',500) ON CONFLICT(id) DO UPDATE SET price=EXCLUDED.price`;
      const plan = weeklyCyclePlan();
      await db`INSERT INTO bakes(id,number,pickup_date,deadline,opens_at,capacity,status,pickup_window) VALUES ('hornada-060','060',${plan.pickupAt},${plan.deadline},${new Date(Date.now() - 3600000)},3,'OPEN','de 12:00 a 13:00')`;
      const order = (
        payment: 'card' | 'bizum' | 'cash',
        quantity = 1,
        phone = '612345678',
      ) =>
        store.reserve({
          requestId: randomUUID(),
          bakeId: 'hornada-060',
          name: 'Ana',
          email: '',
          phone,
          quantity,
          banana: 0,
          croissant: 0,
          pain: 0,
          product: 'clasica',
          pickup: 'yes',
          privacy: 'yes',
          news: false,
          ref: '',
          website: '',
          source: 'direct',
          delivery: 'pickup',
          town: '',
          address: '',
          lang: 'es',
          payment,
        });
      const statusOf = async (id: string) =>
        (await db`SELECT status FROM orders WHERE id=${id}`)[0]!.status;

      // Card: waits, holding its loaf; paid: confirmed.
      const a = await order('card');
      assert.equal(a.status, 'PENDING_PAYMENT');
      assert.deepEqual(a.payment, { method: 'card', status: 'PENDING' });
      assert.equal((await store.currentBake()).reserved, 1);
      await store.attachPayment(a.id, 'tr_testA1');
      const paid = await store.settlePayment(
        a.id,
        'paid',
        '2026-12-04T10:00:00Z',
      );
      assert.equal(paid?.change, 'confirmed');
      assert.equal(paid?.order.payment?.status, 'PAID');
      assert.equal(paid?.order.payment?.id, 'tr_testA1');
      assert.equal(await statusOf(a.id), 'CONFIRMED');
      // Mollie repeats itself: nothing changes.
      assert.equal((await store.settlePayment(a.id, 'paid'))?.change, 'none');
      assert.equal((await store.settlePayment(a.id, 'failed'))?.change, 'none');

      // Bizum is paid on delivery: confirmed straight away.
      const b = await order('bizum');
      assert.equal(b.status, 'CONFIRMED');
      assert.deepEqual(b.payment, { method: 'bizum', status: 'DUE' });

      // Not paid: cancelled, the loaf back.
      const c = await order('card');
      assert.equal((await store.currentBake()).reserved, 3);
      assert.equal(
        (await store.settlePayment(c.id, 'failed'))?.change,
        'cancelled',
      );
      assert.equal(await statusOf(c.id), 'CANCELLED');
      assert.equal((await store.currentBake()).reserved, 2);

      // The hold runs out: the loaf goes back to the shop.
      const d = await order('card');
      await db`UPDATE orders SET payment_expires_at=now() - interval '1 minute' WHERE id=${d.id}`;
      assert.equal((await store.currentBake()).reserved, 2);
      assert.equal(await statusOf(d.id), 'CANCELLED');
      // …and paid late with room left: taken back.
      const late = await store.settlePayment(d.id, 'paid');
      assert.equal(late?.change, 'confirmed');
      assert.equal(await statusOf(d.id), 'CONFIRMED');
      assert.equal((await store.currentBake()).reserved, 3);

      // Paid late on a full bake: refunded, not taken back.
      const e = await order('cash', 1, '600111222').catch((x) => x);
      assert.ok(e instanceof AppError && e.key === 'capacity');
      await db`UPDATE bakes SET capacity=4 WHERE id='hornada-060'`;
      const f = await order('card');
      await db`UPDATE orders SET payment_expires_at=now() - interval '1 minute' WHERE id=${f.id}`;
      await store.expireUnpaid();
      await order('cash', 1, '600111222');
      const full = await store.settlePayment(f.id, 'paid');
      assert.equal(full?.change, 'refund');
      assert.equal(await statusOf(f.id), 'CANCELLED');

      // Not collected: that phone orders by card only from now on.
      await store.requirePrepay('+34 612 345 678', a.code);
      await assert.rejects(
        order('cash', 1, '612345678'),
        (x) => x instanceof AppError && x.key === 'prepayRequired',
      );
      assert.equal((await store.prepayList()).length, 1);
      await store.clearPrepay('612 345 678');
      assert.equal((await store.prepayList()).length, 0);

      // The kneading sheet leaves unpaid orders out.
      await db`UPDATE bakes SET capacity=10 WHERE id='hornada-060'`;
      const g = await order('card');
      const amasado = await import('../src/lib/amasado');
      const sheet = await amasado.production(
        (await amasado.bakeById('hornada-060'))!,
      );
      // a, b, d and the cash order: g, unpaid, does not count yet.
      assert.equal(sheet.counts.clasica, 4);
      assert.equal(g.status, 'PENDING_PAYMENT');
    } finally {
      await db.end();
      delete process.env.MOLLIE_API_KEY;
    }
  },
);
