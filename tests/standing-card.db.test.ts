// The pa fix by card against a real PostgreSQL and a stand-in for Mollie
// (no request leaves this machine): TEST_DATABASE_URL=postgres://… npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import postgres from 'postgres';

const url = process.env.TEST_DATABASE_URL;
const skip = url
  ? false
  : 'Define TEST_DATABASE_URL para probar con PostgreSQL';
const day = 86400000;

test(
  'pa fix by card: authorise, order, change, charge once at the close, revoke',
  { skip },
  async () => {
    process.env.DATABASE_URL = url;
    process.env.MOLLIE_API_KEY = 'test_abcdefghijklmnopqrstuvwxyz1234';
    delete process.env.RESEND_API_KEY;
    const db = postgres(url!, { max: 1 });
    // ---- Mollie, in memory
    type Pay = Record<string, unknown> & { id: string; status: string };
    const pays = new Map<string, Pay>();
    const calls: string[] = [];
    let mode: 'ok' | 'lost' | 'declined' | 'refused' = 'ok';
    const real = globalThis.fetch;
    globalThis.fetch = async (input, init) => {
      const { pathname } = new URL(String(input));
      const path = pathname.replace('/v2', '');
      const method = init?.method || 'GET';
      calls.push(`${method} ${path}`);
      const body = init?.body ? JSON.parse(String(init.body)) : {};
      const reply = (data: unknown, status = 200) =>
        new Response(status === 204 ? null : JSON.stringify(data), { status });
      if (method === 'POST' && path === '/customers')
        return reply({ id: 'cst_1' }, 201);
      if (method === 'POST' && path === '/payments') {
        const recurring = body.sequenceType === 'recurring';
        if (recurring && mode === 'refused')
          return reply({ status: 422, detail: 'no mandate' }, 422);
        const pay: Pay = {
          ...body,
          id: `tr_${pays.size + 1}abc`,
          status: recurring
            ? mode === 'declined'
              ? 'failed'
              : 'paid'
            : 'open',
          paidAt: new Date().toISOString(),
          _links: { checkout: { href: 'https://www.mollie.com/checkout/x' } },
        };
        pays.set(pay.id, pay);
        // Charged, but the answer never arrives.
        if (recurring && mode === 'lost') throw new TypeError('fetch failed');
        return reply(pay, 201);
      }
      if (path === '/customers/cst_1/payments')
        return reply({ _embedded: { payments: [...pays.values()] } });
      if (path.startsWith('/customers/cst_1/mandates/')) {
        if (method === 'DELETE') return reply(null, 204);
        return reply({
          id: path.split('/').pop(),
          status: 'valid',
          details: { cardLabel: 'Visa', cardNumber: '4242' },
        });
      }
      const pay = pays.get(path.split('/').pop()!);
      return pay ? reply(pay) : reply({ detail: 'not found' }, 404);
    };
    const recurring = () =>
      [...pays.values()].filter((p) => p.sequenceType === 'recurring');

    const subs = await import('../src/lib/subscriptions');
    const store = await import('../src/lib/store');
    const cardFix = await import('../src/lib/standing-card');
    const { weeklyCyclePlan } = await import('../src/lib/domain');
    try {
      await db`TRUNCATE order_items, orders, subscriptions, customers, bakes CASCADE`;
      await db`INSERT INTO products(id,name,price) VALUES ('clasica','La de cada semana',500),('banana','Banana bread',1500),('banana-mitad','Banana bread · mitad',800) ON CONFLICT(id) DO UPDATE SET price=EXCLUDED.price`;
      const plan = weeklyCyclePlan();
      const bakeDay =
        new Intl.DateTimeFormat('en-GB', {
          timeZone: 'Europe/Madrid',
          weekday: 'short',
        }).format(new Date(plan.pickupAt)) === 'Wed'
          ? ('wed' as const)
          : ('sat' as const);
      const other = bakeDay === 'wed' ? ('sat' as const) : ('wed' as const);
      const bake = async () => {
        await db`DELETE FROM bakes`;
        await db`INSERT INTO bakes(id,number,pickup_date,deadline,opens_at,capacity,status) VALUES ('hornada-010','010',${plan.pickupAt},${plan.deadline},${new Date(Date.now() - day)},8,'OPEN')`;
      };
      await bake();
      const input = {
        name: 'Ana Prueba',
        email: 'ana@example.com',
        phone: '612345678',
        quantity: 1,
        banana: 0,
        extras: {},
        frequency: 'weekly' as const,
        delivery: 'pickup' as const,
        town: '',
        address: '',
        terms: 'yes' as const,
        privacy: 'yes' as const,
        website: '',
        source: 'direct' as const,
        lang: 'es' as const,
        day: bakeDay,
        payment: 'card' as const,
      };
      const ctx = { url: new URL('https://molla.test/es/pan-fijo') };
      const back = new URL('https://molla.test/es/pan-fijo?alta=x');
      const fresh = async (id: string) => (await subs.subscriptionById(id))!;
      const orderOf = async (id: string) =>
        (
          await db`SELECT snapshot, status FROM orders WHERE subscription_id=${id} ORDER BY created_at DESC LIMIT 1`
        )[0]!;
      const authorise = async (id: string) => {
        await cardFix.cardSetupFor(await fresh(id), ctx, back);
        const setup = pays.get((await fresh(id)).setupPaymentId!)!;
        Object.assign(setup, { status: 'paid', mandateId: `mdt_${setup.id}` });
        return cardFix.syncSetup(await fresh(id));
      };

      // Signing up places nothing until the card is authorised, for 0 €.
      const a = await subs.createSubscription(input);
      assert.equal(a.status, 'PENDING');
      const link = await cardFix.cardSetupFor(a, ctx, back);
      assert.match(link, /mollie\.com/);
      const setup = pays.get((await fresh(a.id)).setupPaymentId!)!;
      assert.deepEqual(setup.amount, { currency: 'EUR', value: '0.00' });
      assert.equal(setup.sequenceType, 'first');
      assert.equal(await cardFix.syncSetup(await fresh(a.id)), 'pending');
      assert.equal((await db`SELECT 1 FROM orders`).length, 0);
      assert.equal(
        (await subs.setSubscriptionStatus(a.token, 'ACTIVE'))!.sub.status,
        'PENDING',
      );

      // A card that fails leaves it waiting, with nothing ordered.
      setup.status = 'failed';
      assert.equal(await cardFix.syncSetup(await fresh(a.id)), 'failed');
      assert.equal((await fresh(a.id)).status, 'PENDING');

      // Authorised: webhook and return page at once start it only once.
      await cardFix.cardSetupFor(await fresh(a.id), ctx, back);
      const again = pays.get((await fresh(a.id)).setupPaymentId!)!;
      Object.assign(again, { status: 'paid', mandateId: 'mdt_first' });
      const waiting = await fresh(a.id);
      await Promise.all([
        cardFix.syncSetup(waiting),
        cardFix.syncSetup(waiting),
      ]);
      let sub = await fresh(a.id);
      assert.equal(sub.status, 'ACTIVE');
      assert.equal(sub.cardLabel, 'Visa ···· 4242');
      assert.equal((await db`SELECT 1 FROM orders`).length, 1);
      let row = await orderOf(a.id);
      assert.equal(row.status, 'CONFIRMED');
      assert.deepEqual(row.snapshot.payment, { method: 'card', status: 'DUE' });

      // The owner changes it from the panel: this week's order follows.
      const edit = { ...input, quantity: 2, banana: 1 };
      let done = (await subs.updateSubscription(a.id, edit))!;
      assert.equal(
        (await subs.applyToOpenOrder(done.before, done.sub)).kind,
        'updated',
      );
      row = await orderOf(a.id);
      assert.equal(row.snapshot.total, 1800);
      assert.equal(row.snapshot.payment.method, 'card');
      // No room for four loaves in a full bake: the change stays for later.
      await db`UPDATE bakes SET capacity=2`;
      done = (await subs.updateSubscription(a.id, { ...edit, quantity: 4 }))!;
      await assert.rejects(subs.applyToOpenOrder(done.before, done.sub));
      assert.equal((await fresh(a.id)).quantity, 4);
      assert.equal((await orderOf(a.id)).snapshot.total, 1800);
      await db`UPDATE bakes SET capacity=8`;
      // Moving to the other day cancels the open order.
      done = (await subs.updateSubscription(a.id, { ...edit, day: other }))!;
      assert.equal(
        (await subs.applyToOpenOrder(done.before, done.sub)).kind,
        'cancelled',
      );
      assert.equal((await orderOf(a.id)).status, 'CANCELLED');

      // Charged once when the bake closes, never before.
      const b = await subs.createSubscription({
        ...input,
        email: 'bea@example.com',
      });
      assert.equal(await authorise(b.id), 'ready');
      assert.equal((await cardFix.runChargeJob()).paid, 0);
      assert.equal(recurring().length, 0);
      const close = () =>
        db`UPDATE bakes SET deadline=now() - interval '1 minute'`;
      await close();
      const both = await Promise.all([
        cardFix.runChargeJob(),
        cardFix.runChargeJob(),
      ]);
      assert.equal(both[0].paid + both[1].paid, 1);
      assert.equal(recurring().length, 1);
      assert.equal((recurring()[0]!.amount as { value: string }).value, '5.00');
      row = await orderOf(b.id);
      assert.equal(row.snapshot.payment.status, 'PAID');
      assert.equal(row.snapshot.payment.id, recurring()[0]!.id);

      // Charged but the answer was lost: the next try finds that charge.
      const again2 = async (email: string) => {
        await db`UPDATE bakes SET deadline=${plan.deadline}`;
        const s = await subs.createSubscription({ ...input, email });
        assert.equal(await authorise(s.id), 'ready');
        await close();
        return s;
      };
      const c = await again2('cesc@example.com');
      mode = 'lost';
      assert.equal((await cardFix.runChargeJob()).errors, 1);
      mode = 'ok';
      const total = recurring().length;
      assert.equal((await cardFix.runChargeJob()).paid, 0); // still claimed
      await db`UPDATE orders SET snapshot=jsonb_set(snapshot,'{payment,claimedAt}','"2020-01-01T00:00:00Z"') WHERE subscription_id=${c.id}`;
      assert.equal((await cardFix.runChargeJob()).paid, 1);
      assert.equal(recurring().length, total);

      // Declined by the bank, or refused by Mollie: paid on delivery.
      for (const [how, email] of [
        ['declined', 'dina@example.com'],
        ['refused', 'eva@example.com'],
      ] as const) {
        const d = await again2(email);
        mode = how;
        assert.equal((await cardFix.runChargeJob()).failed, 1);
        mode = 'ok';
        row = await orderOf(d.id);
        assert.equal(row.status, 'CONFIRMED');
        assert.deepEqual(
          [row.snapshot.payment.method, row.snapshot.payment.failed],
          ['cash', true],
        );
      }

      // Ending it lets go of the card at Mollie.
      sub = await fresh(a.id);
      await subs.setSubscriptionStatus(sub.token, 'CANCELLED');
      assert.equal((await cardFix.runChargeJob()).revoked, 1);
      assert.ok(calls.includes('DELETE /customers/cst_1/mandates/mdt_first'));
      assert.equal((await fresh(a.id)).mandateId, null);

      // The voucher: the 4th loaf goes at 0 € on its own, once.
      await db`UPDATE bakes SET deadline=${plan.deadline}`;
      await db`TRUNCATE order_items, orders, subscriptions, customers CASCADE`;
      const v = await subs.createSubscription({
        ...input,
        quantity: 4,
        email: 'vale@example.com',
      });
      await authorise(v.id);
      assert.equal((await orderOf(v.id)).snapshot.total, 1500);
      done = (await subs.updateSubscription(v.id, {
        ...input,
        quantity: 4,
        email: 'vale@example.com',
        payment: 'cash',
      }))!;
      await subs.applyToOpenOrder(done.before, done.sub);
      assert.equal((await orderOf(v.id)).snapshot.payment.method, 'cash');

      // A sign-up nobody finished is deleted after two days.
      const z = await subs.createSubscription({
        ...input,
        email: 'zoe@example.com',
      });
      await db`UPDATE subscriptions SET created_at=now() - interval '3 days' WHERE id=${z.id}`;
      await store.cleanup();
      assert.equal(await subs.subscriptionById(z.id), null);
    } finally {
      globalThis.fetch = real;
      delete process.env.MOLLIE_API_KEY;
      await db.end();
      await store.sql?.end();
    }
  },
);
