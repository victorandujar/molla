// Closing a bake early from the owner's panel, against a real PostgreSQL
// (empties the orders tables):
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
  'a bake closed early takes no web orders, stays closed and can reopen',
  { skip },
  async () => {
    process.env.DATABASE_URL = url;
    const db = postgres(url!, { max: 1 });
    const store = await import('../src/lib/store');
    const { weeklyCyclePlan, bakeState } = await import('../src/lib/domain');
    const { AppError } = await import('../src/lib/messages');
    try {
      await db`TRUNCATE referrals, email_sends, order_items, orders, subscriptions, customers, bakes CASCADE`;
      await db`INSERT INTO products(id,name,price) VALUES ('clasica','La de cada semana',500) ON CONFLICT(id) DO UPDATE SET price=EXCLUDED.price`;
      const plan = weeklyCyclePlan();
      await db`INSERT INTO bakes(id,number,pickup_date,deadline,opens_at,capacity,status,pickup_window) VALUES ('hornada-050','050',${plan.pickupAt},${plan.deadline},${new Date(Date.now() - 3600000)},25,'OPEN','de 12:00 a 13:00')`;
      const order = (owner = false) =>
        store.reserve(
          {
            requestId: randomUUID(),
            bakeId: 'hornada-050',
            name: 'Ana',
            email: '',
            phone: '612345678',
            quantity: 1,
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
          },
          undefined,
          { owner },
        );
      await order();

      assert.equal(await store.setBakeTakingOrders('hornada-050', false), true);
      // Twice does nothing.
      assert.equal(await store.setBakeTakingOrders('hornada-050', false), false);
      // The shop still shows this bake, sold out: a visit does not reopen it.
      const shown = await store.currentBake();
      assert.equal(shown.id, 'hornada-050');
      assert.equal(bakeState(shown, shown.reserved), 'SOLD_OUT');
      await assert.rejects(
        order(),
        (e) => e instanceof AppError && e.key === 'capacity',
      );
      // The owner can still note one by hand.
      await order(true);
      assert.equal((await store.currentBake()).reserved, 2);

      assert.equal(await store.setBakeTakingOrders('hornada-050', true), true);
      assert.equal(
        bakeState(await store.currentBake(), 0),
        'OPEN',
      );
      await order();

      // After its close it can no longer be reopened (nor closed).
      await db`UPDATE bakes SET status='SOLD_OUT', deadline=now() - interval '1 minute' WHERE id='hornada-050'`;
      assert.equal(await store.setBakeTakingOrders('hornada-050', true), false);
    } finally {
      await db.end();
    }
  },
);
