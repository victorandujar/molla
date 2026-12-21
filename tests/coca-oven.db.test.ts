// Pa de coca takes no banneton: it stays out of the bake's capacity and counts
// only in the oven's total (OVEN_MAX_BREADS). The owner's own orders have no
// per-order caps. Against a real PostgreSQL (empties the orders tables):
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
  'pa de coca is outside the 25 bannetons, inside the 30 of the oven',
  { skip },
  async () => {
    process.env.DATABASE_URL = url;
    const db = postgres(url!, { max: 1 });
    const store = await import('../src/lib/store');
    const { weeklyCyclePlan, reservationSchema } =
      await import('../src/lib/domain');
    const { AppError } = await import('../src/lib/messages');
    try {
      await db`TRUNCATE referrals, email_sends, order_items, orders, subscriptions, customers, bakes CASCADE`;
      const plan = weeklyCyclePlan();
      await db`INSERT INTO bakes(id,number,pickup_date,deadline,opens_at,capacity,status,pickup_window) VALUES ('hornada-050','050',${plan.pickupAt},${plan.deadline},${new Date(Date.now() - 3600000)},25,'OPEN','de 12:00 a 13:00')`;
      const base = {
        bakeId: 'hornada-050',
        email: '',
        phone: '612345670',
        name: 'Clienta',
        sourdough: 0,
        banana: 0,
        croissant: 0,
        pain: 0,
        product: 'clasica' as const,
        quantity: 0,
        pickup: 'yes' as const,
        privacy: 'yes' as const,
        news: false,
        ref: '',
        website: '',
        source: 'instagram' as const,
        delivery: 'pickup' as const,
        town: '',
        address: '',
        lang: 'es' as const,
      };
      const owner = { owner: true };
      const full = (e: unknown) =>
        e instanceof AppError && e.key === 'capacity';

      // The owner notes 12 loaves at once: no per-order cap of 6.
      const parsed = reservationSchema.safeParse({
        ...base,
        requestId: randomUUID(),
        quantity: '12',
        pickup: 'yes',
        news: '',
        ownerOrder: 'yes',
      });
      assert.ok(parsed.success);
      // A customer still has the cap of 6.
      assert.equal(
        reservationSchema.safeParse({
          ...base,
          requestId: randomUUID(),
          quantity: '5',
          kalamata: '3',
          pickup: 'yes',
          news: '',
        }).success,
        false,
      );
      // And the page cannot claim to be the owner.
      await assert.rejects(
        store.reserve({
          ...base,
          requestId: randomUUID(),
          quantity: 1,
          ownerOrder: true,
        }),
        (e: unknown) => e instanceof AppError && e.key === 'invalid',
      );
      await store.reserve(
        { ...base, requestId: randomUUID(), quantity: 12, ownerOrder: true },
        undefined,
        owner,
      );
      // 3 kalamata, 1 sourdough and 6 pa de coca in one order: 16 bannetons.
      await store.reserve(
        {
          ...base,
          requestId: randomUUID(),
          kalamata: 3,
          sourdough: 1,
          pa_de_coca: 6,
          ownerOrder: true,
        },
        undefined,
        owner,
      );
      let [bake] = await store.listBakes();
      assert.equal(bake!.reserved, 16);
      assert.equal(bake!.cocaReserved, 6);
      // 8 bannetons more: 24 of 25, and the oven full at 30.
      await store.reserve(
        { ...base, requestId: randomUUID(), quantity: 8, ownerOrder: true },
        undefined,
        owner,
      );
      [bake] = await store.listBakes();
      assert.equal(bake!.reserved + bake!.cocaReserved, 30);
      // A banneton is free, but the oven is not; nor for one more coca.
      for (const more of [{ quantity: 1 }, { pa_de_coca: 1 }])
        await assert.rejects(
          store.reserve(
            { ...base, requestId: randomUUID(), ...more, ownerOrder: true },
            undefined,
            owner,
          ),
          full,
        );

      // Another bake: 25 bannetons full, and still 5 pieces of coca.
      await db`TRUNCATE order_items, orders CASCADE`;
      await store.reserve(
        { ...base, requestId: randomUUID(), quantity: 25, ownerOrder: true },
        undefined,
        owner,
      );
      await assert.rejects(
        store.reserve(
          { ...base, requestId: randomUUID(), quantity: 1, ownerOrder: true },
          undefined,
          owner,
        ),
        full,
      );
      await store.reserve(
        {
          ...base,
          requestId: randomUUID(),
          pa_de_coca: 1,
          pa_de_coca_pack: 2,
          ownerOrder: true,
        },
        undefined,
        owner,
      );
      await assert.rejects(
        store.reserve(
          { ...base, requestId: randomUUID(), pa_de_coca: 1, ownerOrder: true },
          undefined,
          owner,
        ),
        full,
      );
    } finally {
      await db.end();
    }
  },
);
