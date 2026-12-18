import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  breadFields,
  linesFor,
  linesOf,
  panelBreads,
  panelProducts,
} from '../src/lib/gestio/bread-lines';
import { reservationSchema } from '../src/lib/domain';
import { productById } from '../src/lib/config';

test('the panel shows the nine breads, each with only its own choices', () => {
  assert.deepEqual(
    panelBreads.map((b) => [b.id, b.dough, b.ferment, linesOf(b)]),
    [
      ['clasica', false, false, 1],
      ['masa-madre', false, false, 1],
      ['integral', false, true, 2],
      ['kalamata', true, true, 4],
      ['nueces', true, true, 4],
      ['nueces-naranja', true, false, 2],
      ['chocolate', true, false, 2],
      ['pasas-pistachos', true, false, 2],
      ['pan-de-leche', false, false, 1],
      ['pa_de_coca', false, false, 1],
      ['pa_de_coca_pack', false, false, 1],
    ],
  );
  // Every product the cards make is a real one.
  for (const p of panelProducts) assert.ok(productById(p), p);
});

test('the lines of a card become the product fields of the order', () => {
  const form = new FormData();
  const line = (bread: string, i: number, n: number, masa = '', f = '') => {
    form.set(`l-${bread}-${i}-n`, String(n));
    if (masa) form.set(`l-${bread}-${i}-masa`, masa);
    if (f) form.set(`l-${bread}-${i}-fermento`, f);
  };
  line('clasica', 0, 2);
  line('nueces', 0, 1, 'integral', 'mm');
  line('nueces', 1, 2, 'blanca', 'poolish');
  line('nueces', 2, 1, 'integral', 'mm'); // the same as the first: added up
  line('integral', 0, 1, '', 'mm');
  line('chocolate', 0, 0, 'integral');
  line('nueces-naranja', 0, 1, 'integral', 'mm'); // no sourdough for it
  const fields = breadFields(form);
  assert.equal(fields.quantity, '2');
  assert.equal(fields['nueces-integral-masa-madre'], '2');
  assert.equal(fields.nueces, '2');
  assert.equal(fields['integral-masa-madre'], '1');
  assert.equal(fields['nueces-naranja-integral'], '1');
  assert.equal(fields['chocolate-integral'], '0');
  assert.equal(fields.sourdough, '0');
  const parsed = reservationSchema.safeParse({
    ...fields,
    requestId: crypto.randomUUID(),
    bakeId: 'b',
    name: 'Ana',
    phone: '612345678',
    email: '',
    privacy: 'yes',
    business: 'yes',
    delivery: 'pickup',
    lang: 'es',
  });
  assert.ok(parsed.success, JSON.stringify(parsed.error?.issues));
});

test('an order is read back into the lines of each card', () => {
  const lines = linesFor({
    nueces: 1,
    'nueces-integral-masa-madre': 3,
    'pan-de-leche': 2,
  });
  assert.deepEqual(lines.nueces, [
    { n: 1, wholegrain: false, sourdough: false },
    { n: 3, wholegrain: true, sourdough: true },
    { n: 0, wholegrain: false, sourdough: false },
    { n: 0, wholegrain: false, sourdough: false },
  ]);
  assert.deepEqual(lines['pan-de-leche'], [
    { n: 2, wholegrain: false, sourdough: false },
  ]);
  assert.deepEqual(lines.clasica, [
    { n: 0, wholegrain: false, sourdough: false },
  ]);
});
