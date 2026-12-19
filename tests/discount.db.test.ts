// «Envío 0 €» and discounts noted from the owner's panel, against a real
// PostgreSQL (empties the orders tables):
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
  'only the panel gives free delivery or a discount, and editing sets or takes them away',
  { skip },
  async () => {
    process.env.DATABASE_URL = url;
    const db = postgres(url!, { max: 1 });
    const store = await import('../src/lib/store');
    const { weeklyCyclePlan } = await import('../src/lib/domain');
    const { AppError } = await import('../src/lib/messages');
    try {
      await db`TRUNCATE referrals, email_sends, order_items, orders, subscriptions, customers, bakes CASCADE`;
      const plan = weeklyCyclePlan();
      await db`INSERT INTO bakes(id,number,pickup_date,deadline,opens_at,capacity,status,pickup_window) VALUES ('hornada-042','042',${plan.pickupAt},${plan.deadline},${new Date(Date.now() - 3600000)},60,'OPEN','de 12:00 a 13:00')`;
      const base = {
        bakeId: 'hornada-042',
        email: '',
        phone: '612345670',
        name: 'Primera Clienta',
        sourdough: 0,
        banana: 0,
        croissant: 0,
        pain: 0,
        product: 'clasica' as const,
        quantity: 1,
        pickup: 'yes' as const,
        privacy: 'yes' as const,
        news: false,
        ref: '',
        website: '',
        source: 'instagram' as const,
        delivery: 'home' as const,
        town: 'sant-boi',
        address: 'Carrer Major 1',
        lang: 'es' as const,
      };
      const invalid = (e: unknown) =>
        e instanceof AppError && e.key === 'invalid';

      // Never from the page.
      await assert.rejects(
        store.reserve({ ...base, requestId: randomUUID(), freeShipping: true }),
        invalid,
      );
      await assert.rejects(
        store.reserve({ ...base, requestId: randomUUID(), discount: 100 }),
        invalid,
      );
      // Never more than the order costs (5 € of bread + 1 € of delivery).
      await assert.rejects(
        store.reserve(
          { ...base, requestId: randomUUID(), discount: 601 },
          undefined,
          { owner: true },
        ),
        (e) => e instanceof AppError && e.key === 'discount',
      );

      const order = await store.reserve(
        { ...base, requestId: randomUUID(), freeShipping: true, discount: 100 },
        undefined,
        { owner: true },
      );
      assert.equal(order.shipping, 0);
      assert.equal(order.freeShipping, true);
      assert.equal(order.discount, 100);
      assert.equal(order.total, 400);

      const edit = (changes: Record<string, unknown>) =>
        store.editOrder(order.id, {
          ...base,
          requestId: randomUUID(),
          ...changes,
        } as Parameters<typeof store.editOrder>[1]);
      // Without them: the usual fee, no discount.
      const plain = await edit({});
      assert.equal(plain!.shipping, 100);
      assert.equal(plain!.freeShipping, undefined);
      assert.equal(plain!.discount, undefined);
      assert.equal(plain!.total, 600);
      // Back on, with another amount.
      const again = await edit({ freeShipping: true, discount: 250 });
      assert.equal(again!.shipping, 0);
      assert.equal(again!.total, 250);
      const [row] =
        await db`SELECT snapshot->>'total' AS total FROM orders WHERE id=${order.id}`;
      assert.equal(row!.total, '250');
    } finally {
      await db.end();
    }
  },
);
