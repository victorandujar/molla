// A business order noted from the owner's panel, against a real PostgreSQL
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
  'a business order takes business prices, no delivery fee, and keeps them when edited',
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
      await db`INSERT INTO bakes(id,number,pickup_date,deadline,opens_at,capacity,status,pickup_window) VALUES ('hornada-041','041',${plan.pickupAt},${plan.deadline},${new Date(Date.now() - 3600000)},60,'OPEN','de 12:00 a 13:00')`;
      const base = {
        bakeId: 'hornada-041',
        email: '',
        phone: '612345678',
        name: 'Cafè del Mercat',
        sourdough: 2,
        banana: 0,
        croissant: 10,
        pain: 0,
        product: 'clasica' as const,
        quantity: 14,
        pickup: 'yes' as const,
        privacy: 'yes' as const,
        news: false,
        ref: '',
        website: '',
        source: 'instagram' as const,
        delivery: 'home' as const,
        town: 'cornella',
        address: 'Carrer Major 1',
        lang: 'es' as const,
      };

      // Only the panel may note one.
      await assert.rejects(
        store.reserve({ ...base, requestId: randomUUID(), business: true }),
        (e) => e instanceof AppError && e.key === 'invalid',
      );

      const order = await store.reserve(
        { ...base, requestId: randomUUID(), business: true },
        undefined,
        { owner: true },
      );
      assert.equal(order.business, true);
      assert.equal(order.shipping, 0);
      // 14 × 3,50 + 2 × 4,00 + 10 × 1,60
      assert.equal(order.total, 14 * 350 + 2 * 400 + 10 * 160);
      const [row] =
        await db`SELECT count(*)::int AS n FROM order_items WHERE order_id=${order.id} AND unit_price IN (350,400,160)`;
      assert.equal(row!.n, 3);

      // Edited as a customer: web prices and the delivery fee come back.
      const edit = (changes: Record<string, unknown>) =>
        store.editOrder(order.id, {
          ...base,
          requestId: randomUUID(),
          ...changes,
        } as Parameters<typeof store.editOrder>[1]);
      const customer = await edit({ quantity: 2, sourdough: 0, croissant: 0 });
      assert.equal(customer!.business, undefined);
      assert.ok(customer!.items!.every((i) => i.unitPrice > 350));
      // And back to business: business prices again, no fee.
      const again = await edit({ business: true });
      assert.equal(again!.business, true);
      assert.equal(again!.shipping, 0);
      assert.equal(again!.total, 14 * 350 + 2 * 400 + 10 * 160);
    } finally {
      await db.end();
    }
  },
);
