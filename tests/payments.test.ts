import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isPaymentId, mollieAmount, outcome } from '../src/lib/payments';
import { safeReturnPath } from '../src/lib/checkout';
import { reservationSchema, paidOnline } from '../src/lib/domain';
import {
  confirmationText,
  ownerPay,
  reminderText,
} from '../src/lib/email-templates';
import type { Order } from '../src/lib/domain';

test('Mollie amounts, ids and states', () => {
  assert.deepEqual(mollieAmount(1250), { currency: 'EUR', value: '12.50' });
  assert.deepEqual(mollieAmount(500), { currency: 'EUR', value: '5.00' });
  assert.equal(isPaymentId('tr_WDqYK6vllg'), true);
  assert.equal(isPaymentId('tr_'), false);
  assert.equal(isPaymentId('../payments'), false);
  assert.equal(outcome('paid'), 'paid');
  for (const s of ['canceled', 'expired', 'failed'] as const)
    assert.equal(outcome(s), 'failed');
  for (const s of ['open', 'pending', 'authorized'] as const)
    assert.equal(outcome(s), 'open');
});

test('the way back from Mollie stays on this site', () => {
  assert.equal(safeReturnPath('/es/pan-a-domicilio'), '/es/pan-a-domicilio');
  assert.equal(safeReturnPath('/'), '/');
  assert.equal(safeReturnPath('https://evil.example'), '/');
  assert.equal(safeReturnPath('//evil.example'), '/');
  assert.equal(safeReturnPath('//evil'), '/');
  assert.equal(safeReturnPath(undefined), '/');
});

test('an order without a payment choice is paid on delivery', () => {
  const base = {
    requestId: crypto.randomUUID(),
    bakeId: 'hornada-001',
    name: 'Ana',
    phone: '612345678',
    quantity: 1,
    privacy: 'yes',
  };
  assert.equal(reservationSchema.parse(base).payment, 'cash');
  assert.equal(
    reservationSchema.parse({ ...base, payment: 'card' }).payment,
    'card',
  );
  assert.equal(
    reservationSchema.safeParse({ ...base, payment: 'cheque' }).success,
    false,
  );
});

test('emails say how the order is paid', () => {
  const order: Order = {
    id: 'x',
    code: 'M001-ABCD',
    requestId: 'r',
    bakeId: 'hornada-001',
    name: 'Ana Prueba',
    email: 'ana@example.com',
    phone: '612345678',
    quantity: 1,
    product: 'clasica',
    productName: 'Pan',
    total: 500,
    pickupDate: '2026-12-05T11:00:00Z',
    pickupAddress: 'Mercat',
    pickupWindow: 'de 12:00 a 13:00',
    source: 'direct',
    status: 'CONFIRMED',
    createdAt: '2026-12-04T10:00:00Z',
    emailStatus: 'PENDING',
    lang: 'es',
  };
  assert.match(confirmationText(order), /pago al recoger/);
  assert.match(ownerPay(order), /a cobrar al recoger/);
  const bizum: Order = {
    ...order,
    payment: { method: 'bizum', status: 'DUE' },
  };
  assert.match(confirmationText(bizum), /Bizum al recoger/);
  assert.match(ownerPay(bizum), /Bizum/);
  const card: Order = {
    ...order,
    payment: { method: 'card', status: 'PAID', id: 'tr_abcd' },
  };
  assert.equal(paidOnline(card), true);
  assert.match(confirmationText(card), /pagado con tarjeta/);
  assert.match(reminderText(card), /Ya está pagado/);
  assert.match(ownerPay(card), /PAGADO/);
});
