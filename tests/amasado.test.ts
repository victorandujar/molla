import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeSheet } from '../src/lib/recipes';
import { dayName, sheetEmail } from '../src/lib/amasado-email';
import {
  addDays,
  countChanges,
  madridClock,
  sendDays,
} from '../src/lib/amasado';

const meta = {
  bakeNumber: '045',
  kneadDate: '2026-12-01',
  bakeDate: '2026-12-02',
  doubtful: [],
};

test('asunto: día de amasado y panes por tipo', () => {
  const s = computeSheet({ clasica: 3, integral: 1, 'masa-madre': 2 });
  assert.equal(
    sheetEmail(s, meta).subject,
    'molla. · Amasado martes 1 dic · 6 panes (3 de cada semana · 1 integral · 2 masa madre)',
  );
  const extra = computeSheet({ clasica: 1, nueces: 2, 'pan-de-leche': 1 });
  assert.equal(
    sheetEmail(extra, meta).subject,
    'molla. · Amasado martes 1 dic · 4 panes (1 de cada semana · 2 con relleno · 1 de leche)',
  );
});

test('el email lleva los bloques, lo no calculado y los pedidos dudosos', () => {
  const s = computeSheet(
    { clasica: 2, kalamata: 1, 'masa-madre': 4, banana: 1, 'pan-de-leche': 1 },
    { banana: 'Banana bread' },
  );
  const { text, html } = sheetEmail(s, {
    ...meta,
    doubtful: [
      { code: '045-ABCD', reason: 'Pedido sin productos', items: '—' },
      {
        code: '045-LATE',
        reason: 'Apuntado después del cierre de la hornada',
        items: '1 × La de cada semana',
        counts: { clasica: 1 },
      },
    ],
  });
  const titles = [
    'RESUMEN',
    'ESTA NOCHE (LUNES 30 NOV)',
    'MAÑANA, MASA POR MASA (MARTES 1 DIC)',
    'REPARTO DE LA MASA POR SABOR',
    'MISE EN PLACE DE TOPPINGS',
    'DESPENSA',
    'COMPROBACIÓN POR MASA',
    'HORNADAS',
    'AVISOS',
  ];
  const at = titles.map((t) => text.indexOf(t));
  assert.ok(
    at.every((i) => i >= 0),
    JSON.stringify(at),
  );
  assert.deepEqual(
    [...at].sort((a, b) => a - b),
    at,
    'en orden',
  );
  assert.ok(text.includes('Aparte, sin receta aquí (no se calcula)'));
  assert.ok(text.includes('Banana bread · 1'));
  assert.ok(text.includes('045-ABCD'));
  assert.ok(text.includes('Si lo sumas: +360 g de poolish'));
  assert.ok(
    text.includes('pieza = 1.013 g de masa + 83 g de relleno = 1.096 g'),
  );
  assert.ok(text.includes('Ingrediente · Hoy · Mañana'));
  assert.ok(
    text.includes('Rofco B20: 7 hogazas ÷ 6 por hornada = 2 hornadas.'),
  );
  assert.ok(text.includes('en el RMG a 170 °C'));
  assert.ok(text.includes('74,09 %'));
  assert.ok(text.includes('Masa total · 3.086 g'));
  assert.ok(
    text.includes(
      'Poolish del 30 % por pan: apunta cómo sale la miga y la corteza.',
    ),
  );
  assert.ok(
    text.includes(
      'Cantidades con 1,5 % de merma; pesa y divide 1.013 g por pan.',
    ),
  );
  assert.ok(text.includes('Mañana usas 487 g (120 g por pan + merma)'));
  // La última línea: el margen por merma.
  assert.match(
    text,
    /Margen por merma incluido: \+\d+ g de masa en total \(≈ \d+ g de harina\)$/,
  );
  assert.ok(html.includes('Levain · para masa madre (4)'));
  assert.ok(text.includes('Poolish del pan de leche (1)'));
  assert.ok(!/\b[ABC] ·/.test(text), 'sin letras A/B/C');
  // Sin masa madre no hay levain.
  const onlyA = sheetEmail(computeSheet({ clasica: 1 }), meta).text;
  assert.ok(!onlyA.includes('Levain'));
  assert.ok(!onlyA.includes('Pedidos dudosos'));
});

test('si una masa no cuadra, el email avisa y no lleva cifras', () => {
  const s = computeSheet({ clasica: 3 });
  s.checks[0]!.ok = false;
  s.ok = false;
  s.warnings.unshift('NO CUADRA · Masa blanca (poolish): prueba');
  const { subject, text } = sheetEmail(s, meta);
  assert.ok(subject.startsWith('⚠ NO CUADRA'));
  assert.ok(text.includes('NO CUADRA · Masa blanca'));
  assert.ok(!text.includes('ESTA NOCHE'));
  assert.ok(!text.includes('Harina Ylla'));
});

test('los nombres de producto se escapan en el HTML', () => {
  const s = computeSheet({ raro: 1 }, { raro: '<b>pan</b>' });
  assert.ok(sheetEmail(s, meta).html.includes('&lt;b&gt;pan&lt;/b&gt;'));
});

test('hora de Madrid en invierno y en verano', () => {
  // 18:30 UTC: 19:30 en invierno (todavía no), 20:30 en verano.
  assert.deepEqual(madridClock(new Date('2026-11-30T18:30:00Z')), {
    date: '2026-11-30',
    time: '19:30',
    weekday: 1,
  });
  assert.equal(madridClock(new Date('2026-11-30T19:30:00Z')).time, '20:30');
  assert.equal(madridClock(new Date('2026-06-01T18:30:00Z')).time, '20:30');
  assert.equal(
    madridClock(new Date('2026-06-01T22:30:00Z')).date,
    '2026-06-02',
  );
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(dayName('2026-12-04'), 'viernes 4 dic');
});

test('días de envío configurables', () => {
  assert.equal(sendDays(''), null);
  assert.equal(sendDays(undefined), null);
  assert.deepEqual(sendDays('lunes,jueves'), [1, 4]);
  assert.deepEqual(sendDays('Lunes, Miércoles'), [1, 3]);
  assert.equal(sendDays('nunca'), null);
});

test('cambios entre la hoja de la noche y la de la mañana', () => {
  assert.deepEqual(
    countChanges(
      { clasica: 3, nueces: 1 },
      { clasica: 2, integral: 1, nueces: 1 },
      { integral: 'Integral 60 %' },
    ),
    ['La de cada semana: 3 → 2 (-1)', 'Integral 60 %: 0 → 1 (+1)'],
  );
  assert.deepEqual(countChanges({ clasica: 1 }, { clasica: 1 }, {}), []);
});
