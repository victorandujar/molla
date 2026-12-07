import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  BARCELONA_MINIMUM,
  FREE_SHIPPING_BAIX,
  FREE_SHIPPING_BARCELONA,
  baixTowns,
  deliveryArea,
  deliversOn,
  euros,
  isBarcelona,
  isSaturday,
  shippingFor,
  shippingShort,
  shippingSummary,
} from '../src/lib/delivery';
import { subscriptionSchema } from '../src/lib/domain';
import { isMessageKey, messages } from '../src/lib/messages';
import { shippingNote } from '../src/lib/email-templates';
import type { Order } from '../src/lib/domain';

// 2026-11-18 is a Wednesday, 2026-11-21 a Saturday (Madrid time).
const wednesday = '2026-11-18T12:00:00+01:00';
const saturday = '2026-11-21T12:00:00+01:00';

test('the fee depends on the zone', () => {
  assert.equal(shippingFor('sant-boi', 500), 100); // zone 1
  assert.equal(shippingFor('gava', 500), 150); // zone 2
  assert.equal(shippingFor('el-prat', 500), 150); // zone 3
  assert.equal(shippingFor('barcelona', 1500), 350);
  assert.equal(shippingFor('castelldefels', 500), 0); // not a town of ours
});

test('delivery is free from 20 € (35 € in Barcelona) and for a pa fix', () => {
  assert.equal(shippingFor('gava', FREE_SHIPPING_BAIX - 1), 150);
  assert.equal(shippingFor('gava', FREE_SHIPPING_BAIX), 0);
  assert.equal(shippingFor('barcelona', FREE_SHIPPING_BARCELONA - 1), 350);
  assert.equal(shippingFor('barcelona', FREE_SHIPPING_BARCELONA), 0);
  assert.equal(shippingFor('sant-boi', 500, { standing: true }), 0);
  assert.equal(shippingFor('barcelona', 1500, { standing: true }), 0);
});

test('Barcelona: Saturdays only, from 10 €', () => {
  assert.equal(BARCELONA_MINIMUM, 1000);
  assert.equal(isBarcelona('barcelona'), true);
  assert.equal(isBarcelona('sant-boi'), false);
  assert.equal(isSaturday(saturday), true);
  assert.equal(isSaturday(wednesday), false);
  // Friday 23:30 UTC is already Saturday in Madrid.
  assert.equal(isSaturday('2026-11-20T23:30:00Z'), true);
  assert.equal(deliversOn('barcelona', saturday), true);
  assert.equal(deliversOn('barcelona', wednesday), false);
  assert.equal(deliversOn('sant-boi', wednesday), true);
  for (const key of ['barcelonaDay', 'barcelonaMinimum']) {
    assert.ok(isMessageKey(key));
    // The minimum in the message is the one the server enforces.
    if (key === 'barcelonaMinimum')
      for (const lang of ['es', 'ca', 'en'] as const)
        assert.match(messages[lang][key], /10/);
  }
});

test('the Baix Llobregat count leaves Barcelona out', () => {
  assert.equal(baixTowns.length, 22);
  assert.equal(deliveryArea.es, '22 poblaciones del Baix Llobregat');
});

test('fees in copy come from the same numbers', () => {
  assert.equal(euros(100), '1 €');
  assert.equal(euros(150), '1,50 €');
  assert.equal(euros(350, 'en'), '€3.50');
  assert.equal(shippingShort('es'), 'envío desde 1 €, gratis desde 20 €');
  for (const lang of ['es', 'ca', 'en'] as const) {
    const s = shippingSummary(lang);
    for (const price of ['1', '1[,.]50', '3[,.]50', '20', '35', '10'])
      assert.match(s, new RegExp(price), `${lang}: ${price}`);
  }
});

test('a Barcelona pa fix is Saturday-only and from 10 € per delivery', () => {
  const base = {
    name: 'Ana Prueba',
    email: 'ana@example.com',
    phone: '612345678',
    quantity: 3,
    delivery: 'home',
    town: 'barcelona',
    address: 'Carrer de Sants 1',
    terms: 'yes',
    privacy: 'yes',
  };
  assert.equal(subscriptionSchema.safeParse(base).success, true);
  const wed = subscriptionSchema.safeParse({ ...base, day: 'wed' });
  assert.equal(wed.success, false);
  assert.equal(wed.error?.issues[0]?.message, 'barcelonaDay');
  // 1 loaf = 5 €, below the 10 € minimum.
  const small = subscriptionSchema.safeParse({ ...base, quantity: 1 });
  assert.equal(small.success, false);
  assert.equal(small.error?.issues[0]?.message, 'barcelonaMinimum');
  // 2 loaves = 10 €: enough.
  assert.equal(
    subscriptionSchema.safeParse({ ...base, quantity: 2 }).success,
    true,
  );
  // 2 loaves + a whole banana bread = 25 €.
  assert.equal(
    subscriptionSchema.safeParse({ ...base, quantity: 2, banana: 2 }).success,
    true,
  );
  // The Baix Llobregat keeps Wednesday and any size.
  assert.equal(
    subscriptionSchema.safeParse({
      ...base,
      town: 'sant-boi',
      quantity: 1,
      day: 'wed',
    }).success,
    true,
  );
});

test('emails say what the delivery cost', () => {
  const order = {
    delivery: { town: 'Gavà' },
    shipping: 150,
    lang: 'es',
  } as Order;
  // money() writes a no-break space before the euro sign.
  assert.match(shippingNote(order), /^ \(envío 1,50\s€\)$/);
  assert.equal(shippingNote({ ...order, shipping: 0 }), ' (envío gratis)');
  assert.equal(
    shippingNote({ ...order, lang: 'ca', shipping: 0 }),
    ' (enviament gratis)',
  );
  // Pickup, and orders from before the fee, say nothing.
  assert.equal(shippingNote({ ...order, delivery: undefined }), '');
  assert.equal(shippingNote({ ...order, shipping: undefined }), '');
});
