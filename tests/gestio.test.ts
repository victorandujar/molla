import { test } from 'node:test';
import assert from 'node:assert/strict';
import { phoneKey, type Order } from '../src/lib/domain';
import { deliveryTowns } from '../src/lib/delivery';
import {
  MAPS_STOPS_PER_LEG,
  mapsLegs,
  moveStop,
  planRoute,
  routeTownOrder,
} from '../src/lib/gestio/route';
import { bakeMoney, cashUp } from '../src/lib/gestio/money';
import { bakePhase } from '../src/lib/gestio/phase';
import { attention } from '../src/lib/gestio/attention';
import { customersFrom, searchCustomers } from '../src/lib/gestio/customers';
import { doorPayment } from '../src/lib/gestio/format';

let n = 0;
// An order with only what the panel reads; the rest is irrelevant here.
const order = (o: Partial<Order> = {}) =>
  ({
    id: `o${++n}`,
    code: `001-${n}`,
    name: `Persona ${n}`,
    phone: `61234${String(n).padStart(4, '0')}`,
    email: `p${n}@example.com`,
    status: 'CONFIRMED',
    total: 1000,
    shipping: 0,
    pickupWindow: '12:00–14:00',
    pickupDate: '2026-12-12T11:00:00.000Z',
    emailStatus: 'SENT',
    quantity: 1,
    items: [],
    delivery: null,
    payment: { method: 'cash', status: 'DUE' },
    ...o,
  }) as unknown as Order;
const home = (town: string, o: Partial<Order> = {}) =>
  order({
    delivery: { town, address: 'Carrer Major 1', notes: '' },
    ...o,
  } as Partial<Order>);
const card = { method: 'card', status: 'PAID' } as Order['payment'];

test('the default route names every delivery town exactly once', () => {
  assert.equal(new Set(routeTownOrder).size, routeTownOrder.length);
  assert.deepEqual(
    [...routeTownOrder].sort(),
    deliveryTowns.map((t) => t.id).sort(),
  );
});

test('the route groups stops by round, follows the towns and puts hand-placed stops first', () => {
  const boi = home('sant-boi');
  const coloma = home('santa-coloma');
  const placed = home('sant-boi', { routeStop: 0 });
  const evening = home('cornella', { pickupWindow: '19:00–21:00' });
  const pickup = order();
  const cancelled = home('sant-boi', { status: 'CANCELLED' });
  const plan = planRoute([boi, coloma, placed, evening, pickup, cancelled]);
  assert.equal(plan.rounds.length, 2);
  assert.deepEqual(
    plan.rounds[0]!.stops.map((s) => s.id),
    [placed.id, coloma.id, boi.id],
  );
  assert.deepEqual(plan.rounds[1]!.stops, [evening]);
  assert.deepEqual(plan.pickups, [pickup]);
  // Older orders keep the town's name instead of its id.
  const named = home('Sant Boi de Llobregat');
  const first = planRoute([named, coloma]).rounds[0]!.stops;
  assert.deepEqual(first, [coloma, named]);
});

test('moving a stop swaps it with its neighbour and does nothing at the ends', () => {
  const ids = ['a', 'b', 'c'];
  assert.deepEqual(moveStop(ids, 'b', 'up'), ['b', 'a', 'c']);
  assert.deepEqual(moveStop(ids, 'b', 'down'), ['a', 'c', 'b']);
  assert.equal(moveStop(ids, 'a', 'up'), ids);
  assert.equal(moveStop(ids, 'c', 'down'), ids);
  assert.equal(moveStop(ids, 'x', 'up'), ids);
});

test('Google Maps gets the stops in order, in legs that follow on', () => {
  assert.deepEqual(mapsLegs([]), []);
  const [one] = mapsLegs(['A, Sant Boi']);
  const url = new URL(one!);
  assert.equal(url.searchParams.get('destination'), 'A, Sant Boi');
  assert.equal(url.searchParams.get('origin'), null);
  assert.equal(url.searchParams.get('waypoints'), null);
  const places = Array.from({ length: 23 }, (_, i) => `Stop ${i + 1}`);
  const legs = mapsLegs(places).map((l) => new URL(l).searchParams);
  assert.equal(legs.length, 3);
  assert.equal(legs[0]!.get('waypoints')!.split('|').length, 9);
  assert.equal(legs[0]!.get('destination'), `Stop ${MAPS_STOPS_PER_LEG}`);
  assert.equal(legs[1]!.get('origin'), `Stop ${MAPS_STOPS_PER_LEG}`);
  assert.equal(legs[2]!.get('destination'), 'Stop 23');
  assert.equal(legs[2]!.get('travelmode'), 'driving');
});

test('money to collect leaves out what was paid by card', () => {
  const orders = [
    // 12 € of bread with 2 € off: 10 € to collect.
    order({ total: 1000, discount: 200 }),
    order({ total: 700, payment: { method: 'bizum', status: 'DUE' } }),
    order({ total: 1500, payment: card }),
    order({ total: 500, status: 'COLLECTED', business: true }),
    order({ total: 900, status: 'CANCELLED', business: true }),
    order({
      total: 800,
      status: 'PENDING_PAYMENT',
      payment: { method: 'card', status: 'PENDING' },
    }),
  ] as Order[];
  assert.deepEqual(bakeMoney(orders), {
    total: 3700,
    card: 1500,
    due: 1700,
    dueCash: 1000,
    dueBizum: 700,
    cash: 500,
    bizum: 0,
    shipping: 0,
    discount: 200,
    // Only live business orders: the cancelled one is out.
    business: 500,
  });
  const close = cashUp(orders, [order({ total: 3000 })]);
  assert.equal(close.orders, 4);
  assert.equal(close.delivered, 1);
  assert.equal(close.notDelivered, 3);
  assert.equal(close.vsPrevious, 700);
  assert.equal(cashUp(orders).vsPrevious, null);
  assert.equal(doorPayment(orders[2]!).paid, true);
  assert.match(doorPayment(orders[1]!).text, /^Cobrar 7,00\s€ · Bizum$/);
});

test('the phase follows the bake from orders to cash-up, in Madrid time', () => {
  const b = {
    status: 'OPEN' as const,
    deadline: '2026-12-10T19:00:00.000Z',
    pickupDate: '2026-12-12T11:00:00.000Z',
  };
  const at = (iso: string) => Date.parse(iso);
  assert.equal(bakePhase(b, at('2026-12-09T10:00:00Z')), 'open');
  assert.equal(bakePhase(b, at('2026-12-11T10:00:00Z')), 'baking');
  assert.equal(
    bakePhase({ ...b, status: 'SOLD_OUT' }, at('2026-12-09T10:00:00Z')),
    'baking',
  );
  // 23:30 UTC on the 11th is already the 12th in Madrid.
  assert.equal(bakePhase(b, at('2026-12-11T23:30:00Z')), 'delivery');
  assert.equal(bakePhase(b, at('2026-12-13T08:00:00Z')), 'done');
  assert.equal(
    bakePhase({ ...b, status: 'COMPLETED' }, at('2026-12-12T08:00:00Z')),
    'done',
  );
});

test('attention lists what needs a hand, urgent first, and nothing when all is well', () => {
  assert.deepEqual(attention([order()], new Set(), 'open'), []);
  const noAddress = order({
    delivery: { town: 'sant-boi', address: '', notes: '' },
  } as Partial<Order>);
  const refund = order({
    status: 'CANCELLED',
    payment: { method: 'card', status: 'REFUND_FAILED' },
  });
  const flagged = order({ phone: '612000111' });
  const flaggedPaid = order({ phone: '612000222', payment: card });
  const alerts = attention(
    [noAddress, refund, flagged, flaggedPaid],
    new Set([phoneKey('612000111'), phoneKey('612000222')]),
    'done',
  );
  const tones = alerts.map((a) => a.tone);
  assert.deepEqual(
    tones,
    [...tones].sort((a) => (a === 'urgent' ? -1 : 1)),
  );
  assert.ok(alerts.some((a) => a.href === `#pedido-${refund.id}`));
  assert.ok(alerts.some((a) => a.text.includes('no tiene dirección')));
  assert.ok(alerts.some((a) => a.text.includes('no está marcado')));
  const unpaid = alerts.filter((a) => a.text.includes('no recogió'));
  assert.deepEqual(
    unpaid.map((a) => a.href),
    [`#pedido-${flagged.id}`],
  );
});

test('customers are one per phone, with their orders, and can be searched', () => {
  const a1 = order({ name: 'Àngels Puig', phone: '612 111 222', total: 500 });
  const a2 = order({
    name: 'Àngels Puig',
    phone: '+34612111222',
    total: 700,
    pickupDate: '2026-12-19T11:00:00.000Z',
  });
  const a3 = order({
    name: 'Àngels Puig',
    phone: '612111222',
    status: 'CANCELLED',
  });
  const b = order({ name: 'Bru Soler', phone: '699000111' });
  const list = customersFrom([a1, a2, a3, b], {
    prepay: new Set([phoneKey('699000111')]),
    standingPhones: new Set([phoneKey('612111222')]),
  });
  const angels = list.find((c) => c.name === 'Àngels Puig')!;
  assert.equal(angels.orders.length, 3);
  assert.equal(angels.count, 2);
  assert.equal(angels.spent, 1200);
  assert.equal(angels.standing, true);
  assert.equal(list.find((c) => c.name === 'Bru Soler')!.prepay, true);
  assert.deepEqual(
    searchCustomers(list, 'angels').map((c) => c.name),
    ['Àngels Puig'],
  );
  assert.deepEqual(
    searchCustomers(list, '699 000').map((c) => c.name),
    ['Bru Soler'],
  );
  assert.equal(searchCustomers(list, '61').length, 0);
});
