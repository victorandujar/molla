// Editing an order from the owner's panel, against a real PostgreSQL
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
  'an edited order changes the bake count, the totals and the kneading sheet',
  { skip },
  async () => {
    process.env.DATABASE_URL = url;
    const db = postgres(url!, { max: 1 });
    const store = await import('../src/lib/store');
    const amasado = await import('../src/lib/amasado');
    const { weeklyCyclePlan } = await import('../src/lib/domain');
    const { AppError } = await import('../src/lib/messages');
    try {
      await db`TRUNCATE referrals, email_sends, order_items, orders, subscriptions, customers, bakes CASCADE`;
      await db`INSERT INTO products(id,name,price) VALUES ('clasica','La de cada semana',500) ON CONFLICT(id) DO UPDATE SET price=EXCLUDED.price`;
      const plan = weeklyCyclePlan();
      await db`INSERT INTO bakes(id,number,pickup_date,deadline,opens_at,capacity,status,pickup_window) VALUES ('hornada-040','040',${plan.pickupAt},${plan.deadline},${new Date(Date.now() - 3600000)},4,'OPEN','de 12:00 a 13:00')`;
      const base = {
        bakeId: 'hornada-040',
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
        source: 'whatsapp' as const,
        delivery: 'pickup' as const,
        town: '',
        address: '',
      };
      const ana = await store.reserve({
        ...base,
        requestId: randomUUID(),
        name: 'Ana',
        quantity: 2,
        lang: 'es',
      });
      await store.reserve({
        ...base,
        requestId: randomUUID(),
        name: 'Biel',
        quantity: 2,
        lang: 'es',
      });
      assert.equal((await store.currentBake()).reserved, 4);

      // A loaf less and a sourdough more, after the close: same loaves.
      await db`UPDATE bakes SET status='CLOSED' WHERE id='hornada-040'`;
      const edit = (changes: Record<string, unknown>) =>
        store.editOrder(ana.id, {
          ...base,
          requestId: randomUUID(),
          name: 'Ana',
          quantity: 1,
          lang: 'es',
          ...changes,
        } as Parameters<typeof store.editOrder>[1]);
      const swapped = await edit({ sourdough: 1, croissant: 2 });
      assert.equal(swapped!.code, ana.code);
      assert.equal(swapped!.quantity, 2);
      assert.deepEqual(
        swapped!.items!.map((i) => [i.product, i.quantity]),
        [
          ['clasica', 1],
          ['masa-madre', 1],
          ['croissant', 2],
        ],
      );
      assert.equal(
        swapped!.total,
        swapped!.items!.reduce((n, i) => n + i.unitPrice * i.quantity, 0),
      );
      // The loaf she already had keeps the price it was sold at.
      assert.equal(swapped!.items![0]!.unitPrice, ana.items![0]!.unitPrice);

      // The oven is full: one more loaf does not fit, and nothing changes.
      await assert.rejects(
        edit({ quantity: 2, sourdough: 1 }),
        (e) => e instanceof AppError && e.key === 'capacity',
      );

      // One loaf less frees its place everywhere.
      const smaller = await edit({ quantity: 0, sourdough: 1 });
      assert.equal(smaller!.quantity, 1);
      const [bake] = await store.listBakes();
      assert.equal(bake!.reserved, 3);
      assert.equal(bake!.pastryReserved, 0);
      const [panel] = (await store.ordersForBake('hornada-040')).filter(
        (o) => o.id === ana.id,
      );
      assert.equal(panel!.quantity, 1);
      assert.equal(panel!.total, smaller!.total);
      const sheet = await amasado.production(
        (await amasado.bakeById('hornada-040'))!,
      );
      assert.deepEqual(sheet.counts, { clasica: 2, 'masa-madre': 1 });
      assert.deepEqual(sheet.doubtful, []);

      // Home delivery with a new phone; then back to pickup.
      const home = await edit({
        quantity: 1,
        sourdough: 0,
        delivery: 'home',
        town: 'sant-boi',
        address: 'Carrer Major 1',
        notes: 'Porteria',
        phone: '699999999',
      });
      assert.equal(home!.phone, '699999999');
      assert.equal(home!.delivery?.address, 'Carrer Major 1');
      const pickup = await edit({});
      assert.equal(pickup!.delivery, undefined);
      assert.equal(pickup!.pickupWindow, 'de 12:00 a 13:00');

      // A cancelled order is not edited.
      await store.setOrderStatus(ana.id, 'CANCELLED');
      assert.equal(await edit({}), null);
    } finally {
      await db.end();
    }
  },
);
