import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  deliveryTowns,
  deliveryWindow,
  deliveryZones,
  eveningWindow,
  isWednesday,
  slotWindow,
  orderWindow,
  townById,
  townsInZone,
  windowHours,
  windowFor,
} from '../src/lib/delivery';
import { reservationSchema } from '../src/lib/domain';
import { isMessageKey } from '../src/lib/messages';

// 2026-11-18 is a Wednesday, 2026-11-21 a Saturday (Madrid time).
const wednesday = '2026-11-18T12:00:00+01:00';
const saturday = '2026-11-21T12:00:00+01:00';

test('the evening round only exists on Wednesdays', () => {
  assert.equal(isWednesday(wednesday), true);
  assert.equal(isWednesday(saturday), false);
  // Late on Tuesday in UTC is already Wednesday in Madrid.
  assert.equal(isWednesday('2026-11-17T23:30:00Z'), true);
  assert.equal(slotWindow('evening', wednesday), eveningWindow);
  assert.equal(slotWindow('midday', wednesday), deliveryWindow);
  assert.equal(slotWindow('evening', saturday), deliveryWindow);
  assert.equal(windowHours(eveningWindow), 'de 18 a 20 h');
  assert.ok(isMessageKey('slot'));
});

test('pickup in Sant Boi has the evening round on Wednesdays too', () => {
  const bakeWindow = 'de 12:00 a 13:00';
  assert.equal(
    orderWindow('evening', wednesday, false, bakeWindow),
    eveningWindow,
  );
  assert.equal(orderWindow('midday', wednesday, false, bakeWindow), bakeWindow);
  assert.equal(orderWindow('evening', saturday, false, bakeWindow), bakeWindow);
  assert.equal(
    orderWindow('evening', wednesday, true, bakeWindow),
    eveningWindow,
  );
  assert.equal(
    orderWindow('midday', saturday, true, bakeWindow),
    deliveryWindow,
  );
});

test('an order defaults to midday and accepts the evening slot', () => {
  const base = {
    requestId: crypto.randomUUID(),
    bakeId: 'bake-1',
    name: 'Ana',
    phone: '612 345 678',
    quantity: 1,
    privacy: 'yes',
    delivery: 'home',
    town: 'sant-boi',
    address: 'Carrer Major 1',
  };
  assert.equal(reservationSchema.parse(base).slot, 'midday');
  assert.equal(
    reservationSchema.parse({ ...base, slot: 'evening' }).slot,
    'evening',
  );
  assert.equal(
    reservationSchema.safeParse({ ...base, slot: 'night' }).success,
    false,
  );
});

test('delivery zones: 22 Baix Llobregat towns in three zones plus Barcelona', () => {
  const ids = deliveryTowns.map((t) => t.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.deepEqual(
    deliveryZones.map((z) => townsInZone(z).length),
    [7, 8, 7, 1],
  );
  assert.equal(townById('barcelona')?.zone, 4);
  for (const id of [
    'sant-boi',
    'sant-just',
    'sant-joan',
    'sant-feliu',
    'santa-coloma',
    'sant-vicenc',
  ])
    assert.ok(townById(id), id);
  assert.equal(townById('gava')?.zone, 2);
  assert.equal(townById('castelldefels'), undefined);
});

test('la franja de recogida, en inglés con el reloj', () => {
  assert.equal(windowFor('de 12:00 a 13:00', 'en'), '12:00–13:00');
  assert.equal(windowFor('de 12:00 a 13:00', 'es'), 'de 12:00 a 13:00');
  assert.equal(windowFor('de 12:00 a 13:00', 'ca'), 'de 12:00 a 13:00');
  assert.equal(windowFor('12:00–14:00', 'en'), '12:00–14:00');
  assert.equal(windowFor('', 'en'), '');
});
