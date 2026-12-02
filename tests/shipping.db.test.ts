// The delivery fee on real orders, against a real PostgreSQL (empties the
// orders tables):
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
  'orders carry the delivery fee; Barcelona only on Saturdays, from 15 €',
  { skip },
  async () => {
    process.env.DATABASE_URL = url;
    const db = postgres(url!, { max: 1 });
    const store = await import('../src/lib/store');
    const { weeklyCyclePlan, madridWeekday } =
      await import('../src/lib/domain');
    const { AppError } = await import('../src/lib/messages');
    const code = async (p: Promise<unknown>) => {
      try {
        await p;
        return 'ok';
      } catch (e) {
        return e instanceof AppError ? e.key : String(e);
      }
    };
    try {
      await db`TRUNCATE referrals, email_sends, order_items, orders, subscriptions, customers, bakes CASCADE`;
      await db`INSERT INTO products(id,name,price) VALUES ('clasica','La de cada semana',500),('banana','Banana bread',1500),('banana-mitad','Banana bread · mitad',800) ON CONFLICT(id) DO UPDATE SET price=EXCLUDED.price`;
      const plan = weeklyCyclePlan();
      await db`INSERT INTO bakes(id,number,pickup_date,deadline,opens_at,capacity,status,pickup_window) VALUES ('hornada-050','050',${plan.pickupAt},${plan.deadline},${new Date(Date.now() - 3600000)},25,'OPEN','de 12:00 a 13:00')`;
      const saturday = madridWeekday(plan.pickupAt) === 6;
      const base = {
        bakeId: 'hornada-050',
        email: '',
        phone: '612345678',
        sourdough: 0,
        banana: 0,
        croissant: 0,
        pain: 0,
        product: 'clasica' as const,
        pickup: 'yes' as const,
        privacy: 'yes' as const,
        news: false,
        ref: '',
        website: '',
        source: 'direct' as const,
        delivery: 'home' as const,
        address: 'Carrer Major 1',
        lang: 'es' as const,
      };
      const order = (over: Record<string, unknown>) =>
        store.reserve({
          ...base,
          requestId: randomUUID(),
          name: 'Ana',
          quantity: 1,
          town: 'sant-boi',
          ...over,
        } as Parameters<typeof store.reserve>[0]);

      // Zone 1: 5 € + 1 € of delivery.
      const near = await order({});
      assert.equal(near.shipping, 100);
      assert.equal(near.total, 600);
      const [row] = await db`SELECT snapshot FROM orders WHERE id=${near.id}`;
      assert.equal((row!.snapshot as { total: number }).total, 600);
      // Zone 2: 1,50 €; from 20 € it is free.
      assert.equal((await order({ town: 'gava' })).total, 650);
      const big = await order({ town: 'gava', quantity: 4 });
      assert.equal(big.shipping, 0);
      assert.equal(big.total, 2000);
      // Pickup never pays delivery.
      const pickup = await order({ delivery: 'pickup', town: '' });
      assert.equal(pickup.shipping, 0);
      assert.equal(pickup.total, 500);

      // Barcelona: below the minimum, never; on a Wednesday, never.
      if (saturday) {
        assert.equal(
          await code(order({ town: 'barcelona', quantity: 2 })),
          'barcelonaMinimum',
        );
        const bcn = await order({ town: 'barcelona', quantity: 3 });
        assert.equal(bcn.shipping, 350);
        assert.equal(bcn.total, 1850);
        const bcnFree = await order({ town: 'barcelona', quantity: 7 });
        assert.equal(bcnFree.shipping, 0);
      } else {
        assert.equal(
          await code(order({ town: 'barcelona', quantity: 3 })),
          'barcelonaDay',
        );
      }
      // The owner's panel may note any Barcelona order by hand.
      const owner = await store.reserve(
        {
          ...base,
          requestId: randomUUID(),
          name: 'Biel',
          quantity: 1,
          town: 'barcelona',
        },
        undefined,
        { owner: true },
      );
      assert.equal(owner.shipping, 350);

      // A pa fix delivery is free.
      const subs = await import('../src/lib/subscriptions');
      const sub = await subs.createSubscription({
        name: 'Cesc Prova',
        email: 'cesc@example.com',
        phone: '612345678',
        quantity: 1,
        banana: 0,
        frequency: 'weekly',
        day: 'sat',
        delivery: 'home',
        town: 'gava',
        address: 'Carrer Major 1',
        terms: 'yes',
        privacy: 'yes',
        website: '',
        source: 'direct',
        lang: 'ca',
      });
      const standing = await store.reserve(
        {
          ...base,
          requestId: randomUUID(),
          name: 'Cesc',
          quantity: 1,
          town: 'gava',
        },
        { id: sub.id, token: sub.token },
      );
      assert.equal(standing.shipping, 0);
      assert.equal(standing.total, 500);

      // Editing follows the fee: up to 20 € it becomes free, to pickup too.
      const edit = (id: string, over: Record<string, unknown>) =>
        store.editOrder(id, {
          ...base,
          requestId: randomUUID(),
          name: 'Ana',
          quantity: 1,
          town: 'sant-boi',
          ...over,
        } as Parameters<typeof store.editOrder>[1]);
      const grown = await edit(near.id, { quantity: 4 });
      assert.equal(grown!.shipping, 0);
      assert.equal(grown!.total, 2000);
      const moved = await edit(near.id, { quantity: 1, town: 'el-prat' });
      assert.equal(moved!.total, 650);
      const collected = await edit(near.id, { delivery: 'pickup', town: '' });
      assert.equal(collected!.shipping, 0);
      assert.equal(collected!.total, 500);
      // A pa fix stays free after an edit.
      assert.equal((await edit(standing.id, { town: 'gava' }))!.shipping, 0);
      // An order from before the fee stays free after an edit.
      await db`UPDATE orders SET snapshot = snapshot - 'shipping' WHERE id=${pickup.id}`;
      const legacy = await edit(pickup.id, { town: 'gava' });
      assert.equal(legacy!.shipping, undefined);
      assert.equal(legacy!.total, 500);
    } finally {
      await db.end();
      await store.sql?.end();
    }
  },
);
