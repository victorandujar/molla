import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  checkOk,
  computeSheet,
  defaultSettings,
  extraFor,
  parseJars,
  settingsFromEnv,
  splitJars,
  type Sheet,
} from '../src/lib/recipes';

const dough = (sheet: Sheet, key: string) => {
  const d = sheet.doughs.find((d) => d.key === key);
  assert.ok(d, `falta la masa ${key}`);
  return Object.fromEntries(d.lines.map((l) => [l.ingredient, l.total]));
};
const doughOf = (sheet: Sheet, key: string) =>
  sheet.doughs.find((d) => d.key === key)!;
const pre = (sheet: Sheet, id: string) => {
  const p = sheet.tonight.find((p) => p.id === id);
  assert.ok(p, `falta ${id}`);
  return Object.fromEntries(p.lines.map((l) => [l.ingredient, l.total]));
};
const check = (sheet: Sheet, key: string) => {
  const c = sheet.checks.find((c) => c.key === key);
  assert.ok(c, `falta la comprobación ${key}`);
  return c;
};
const hyd = (h: number) => Math.round(h * 100) / 100;
const pantry = (s: Sheet, i: string) =>
  s.pantry.find((r) => r.ingredient === i) ?? { tonight: 0, tomorrow: 0 };

// ---- Casos de prueba del obrador (deben coincidir exactamente) ---------------

test('14 panes blancos', () => {
  const s = computeSheet({ clasica: 14 });
  assert.deepEqual(dough(s, 'blanca'), {
    poolish: 2800,
    ylla: 3836,
    w200: 1610,
    t150: 1204,
    agua: 4564,
    sal: 168,
  });
  const c = check(s, 'blanca');
  assert.equal(c.flour, 8050);
  assert.equal(c.water, 5964);
  assert.equal(hyd(c.hydration), 74.09);
  assert.equal(doughOf(s, 'blanca').mass, 14182);
  assert.ok(s.ok);
});

test('4 integrales', () => {
  const s = computeSheet({ integral: 4 });
  assert.deepEqual(dough(s, 'integral'), {
    poolish: 800,
    ylla: 200,
    w200: 320,
    t150: 1380,
    agua: 1304,
    sal: 48,
  });
  const c = check(s, 'integral');
  assert.equal(c.flour, 2300);
  assert.equal(c.water, 1704);
  assert.equal(doughOf(s, 'integral').mass, 4052);
});

test('3 panes de leche', () => {
  const s = computeSheet({ 'pan-de-leche': 3 });
  assert.deepEqual(dough(s, 'leche'), {
    poolish: 582,
    ylla: 1089,
    leche: 525,
    huevo: 135,
    mantequilla: 210,
    azucar: 135,
    sal: 27,
    levadura: 6,
  });
  assert.equal(doughOf(s, 'leche').mass, 2709);
  const c = check(s, 'leche');
  assert.equal(c.flour, 1380);
  assert.equal(Math.round(c.water * 10) / 10, 882.6);
  assert.equal(hyd(c.hydration), 63.96);
  assert.ok(c.ok);
  // Su poolish va aparte: 100 + 100 + 0,375 % por pan.
  assert.deepEqual(pre(s, 'poolish-leche'), {
    ylla: 300,
    agua: 300,
    levadura: 1.13,
  });
  assert.ok(
    !s.tonight.some(
      (p) => p.id.startsWith('poolish-') && p.id !== 'poolish-leche',
    ),
  );
  assert.ok(s.warnings.some((w) => w.includes('no está probada')));
  assert.equal(pantry(s, 'mantequillaPintar').tomorrow, 30);
});

test('2 de masa madre con levain 120 g/pan', () => {
  const s = computeSheet({ 'masa-madre': 2 });
  assert.deepEqual(dough(s, 'masa-madre'), {
    levain: 240,
    ylla: 628,
    w200: 230,
    t150: 172,
    agua: 732,
    sal: 24,
  });
  const c = check(s, 'masa-madre');
  assert.equal(c.flour, 1150);
  assert.equal(c.water, 852);
  // Levain 1:3:3 con al menos 20 g de margen sobre los 240 g.
  const l = pre(s, 'levain');
  assert.equal(l.t80, l.madre! * 3);
  assert.equal(l.agua, l.madre! * 3);
  const made = l.madre! + l.t80! + l.agua!;
  assert.ok(made >= 260, `levain ${made}`);
  assert.ok(made - 240 < 27);
});

test('poolish de 18 panes (blanca + integral)', () => {
  const s = computeSheet({ clasica: 10, 'kalamata-integral': 2, integral: 6 });
  assert.deepEqual(s.poolish, {
    n: 18,
    flour: 1800,
    water: 1800,
    yeast: 6.75,
  });
  const jars = s.tonight.filter((p) => /^poolish-\d$/.test(p.id));
  const sum = (i: string) =>
    jars.reduce(
      (a, p) => a + p.lines.find((l) => l.ingredient === i)!.total,
      0,
    );
  assert.equal(sum('ylla'), 1800);
  assert.equal(sum('agua'), 1800);
  assert.equal(Math.round(sum('levadura') * 100) / 100, 6.75);
  // Repartido según la capacidad (4,0 y 5,7 L), a 50 g.
  assert.deepEqual(pre(s, 'poolish-1'), {
    ylla: 750,
    agua: 750,
    levadura: 2.81,
  });
  assert.deepEqual(pre(s, 'poolish-2'), {
    ylla: 1050,
    agua: 1050,
    levadura: 3.94,
  });
  // Cada masa se lleva el poolish de sus panes.
  assert.equal(dough(s, 'blanca').poolish, 2000);
  assert.equal(dough(s, 'integral').poolish, 1600);
});

// ---- Masas, rellenos y reparto -------------------------------------------------

test('todos los rellenos no integrales van en la masa blanca', () => {
  const s = computeSheet({
    clasica: 2,
    kalamata: 1,
    'nueces-naranja': 1,
    'pasas-pistachos': 1,
    chocolate: 1,
    'chocolate-integral': 1,
  });
  assert.deepEqual(
    s.doughs.map((d) => [d.key, d.n]),
    [
      ['blanca', 6],
      ['integral', 1],
    ],
  );
  const blanca = doughOf(s, 'blanca');
  assert.deepEqual(
    blanca.flavors.map((f) => [f.key, f.n, f.dough, f.toppingPerLoaf, f.piece]),
    [
      ['sin', 2, 2026, 0, 1013],
      ['nueces_naranja', 1, 1013, 64, 1077],
      ['olivas_romero', 1, 1013, 83, 1096],
      ['pasas_arandanos_pistachos', 1, 1013, 72, 1085],
      ['chocolate', 1, 1013, 50, 1063],
    ],
  );
  const integral = doughOf(s, 'integral');
  assert.deepEqual(
    integral.flavors.map((f) => [f.key, f.n, f.piece]),
    [['chocolate', 1, 1063]],
  );
  // Mise en place: la suma de todos.
  assert.deepEqual(
    Object.fromEntries(s.toppings.map((t) => [t.ingredient, t.total])),
    {
      nueces: 60,
      naranja: 4,
      aceitunas: 80,
      romero: 3,
      pasas: 20,
      arandanos: 20,
      pistachos: 32,
      chocolate: 100,
    },
  );
});

test('despensa: hoy (poolish y levain) y mañana', () => {
  const s = computeSheet({ clasica: 14, 'masa-madre': 2 });
  assert.equal(pantry(s, 'ylla').tonight, 1400);
  assert.equal(pantry(s, 'ylla').tomorrow, 3836 + 628);
  assert.equal(pantry(s, 'agua').tonight, 1400 + pre(s, 'levain').agua!);
  assert.equal(pantry(s, 'agua').tomorrow, 4564 + 732);
  assert.equal(pantry(s, 't80').tonight, pre(s, 'levain').t80);
  assert.equal(pantry(s, 'levadura').tonight, 5.25);
  assert.equal(pantry(s, 'levadura').tomorrow, 0);
  assert.equal(pantry(s, 'poolish').tomorrow, 0);
  assert.equal(pantry(s, 'levain').tomorrow, 0);
});

test('hornadas: hogazas ÷ 6 en el Rofco; leche aparte', () => {
  const s = computeSheet({ clasica: 7, 'masa-madre': 1, 'pan-de-leche': 2 });
  assert.deepEqual(s.bakes, { loaves: 8, perBake: 6, rounds: 2, leche: 2 });
  assert.equal(computeSheet({ clasica: 6 }).bakes.rounds, 1);
});

// ---- Botes ---------------------------------------------------------------------

test('botes: reparto a 50 g y aviso por encima del 40 %', () => {
  assert.deepEqual(splitJars(3600, [4, 5.7]), [
    { litres: 4, mass: 1500 },
    { litres: 5.7, mass: 2100 },
  ]);
  assert.deepEqual(parseJars('4,0; 5,7'), [4, 5.7]);
  assert.deepEqual(parseJars('4.0,5.7'), [4, 5.7]);
  assert.deepEqual(parseJars('4 5,7 L'), [4, 5.7]);
  // 20 panes = 4.000 g: 1.650 g en el de 4 L (> 1.600 g).
  const s = computeSheet({ clasica: 20 });
  assert.ok(s.warnings.some((w) => w.includes('bote de 4 L')));
  assert.ok(
    !computeSheet({ clasica: 18 }).warnings.some((w) => w.includes('40 %')),
  );
});

// ---- Invariantes -----------------------------------------------------------------

test('74,0–74,2 % y 575 g de harina por pan, de 1 a 60 panes', () => {
  for (const levain of [100, 120, 140])
    for (let n = 1; n <= 60; n++) {
      const s = computeSheet(
        { clasica: n, integral: n, 'masa-madre': n, kalamata: n },
        {},
        { ...defaultSettings, levainPerLoaf: levain },
      );
      for (const key of ['blanca', 'integral', 'masa-madre']) {
        const c = check(s, key);
        const loaves = key === 'blanca' ? 2 * n : n;
        assert.ok(
          hyd(c.hydration) >= 74.0 && hyd(c.hydration) <= 74.2,
          `${key} ×${n}: ${c.hydration}`,
        );
        assert.equal(c.flour, 575 * loaves);
        assert.equal(c.water, 426 * loaves);
        assert.equal(doughOf(s, key).mass, 1013 * loaves);
      }
      assert.ok(s.ok);
    }
});

test('pan de leche: 63,9–64,0 % para cualquier N', () => {
  for (let n = 1; n <= 30; n++) {
    const c = check(computeSheet({ 'pan-de-leche': n }), 'leche');
    assert.equal(c.flour, 460 * n);
    assert.equal(hyd(c.hydration), 63.96);
    assert.ok(c.ok);
  }
});

test('la comprobación falla si la hidratación o la harina no cuadran', () => {
  const c = check(computeSheet({ clasica: 3 }), 'blanca');
  assert.ok(checkOk(c));
  assert.equal(checkOk({ ...c, flour: c.flour - 1 }), false);
  assert.equal(checkOk({ ...c, hydration: 73.98 }), false);
  assert.equal(checkOk({ ...c, hydration: 74.21 }), false);
  const l = check(computeSheet({ 'pan-de-leche': 1 }), 'leche');
  assert.equal(checkOk({ ...l, hydration: 64.01 }), false);
  assert.equal(checkOk({ ...l, hydration: 63.89 }), false);
});

// ---- Productos sin receta, desconocidos y pedidos dudosos -----------------------

test('sin receta aparte; id desconocido: pan no reconocido', () => {
  const s = computeSheet(
    { clasica: 1, banana: 2, croissant: 6, 'pan-raro': 1 },
    { banana: 'Banana bread' },
  );
  assert.deepEqual(
    s.uncalculated.map((u) => [u.product, u.name, u.n]),
    [
      ['banana', 'Banana bread', 2],
      ['croissant', 'Croissant', 6],
    ],
  );
  assert.deepEqual(
    s.unknown.map((u) => u.product),
    ['pan-raro'],
  );
  assert.ok(s.warnings.some((w) => w.startsWith('Pan no reconocido')));
  assert.deepEqual(s.counts, [
    { key: 'A', n: 1, integral: false, sourdough: false },
  ]);
  assert.ok(s.ok);
});

test('lo que supondría un pedido dudoso', () => {
  assert.deepEqual(extraFor({ clasica: 1, kalamata: 1 }), [
    '+400 g de poolish (200 Ylla + 200 agua + 0,75 g de levadura)',
    '+2.026 g de masa blanca (poolish) y 83 g de relleno',
    '+2 hogazas en el Rofco',
  ]);
  assert.deepEqual(extraFor({ banana: 1 }), ['1 × Banana bread sin calcular']);
});

// ---- Parámetros ------------------------------------------------------------------

test('parámetros: levain, levadura, botes y rellenos', () => {
  const ok = settingsFromEnv({
    AMASADO_LEVAIN_G: '110',
    AMASADO_LEVADURA_PCT: '0,4',
    AMASADO_BOTES: '3; 6',
    AMASADO_RELLENOS: '{"olivas_romero":{"aceitunas":70}}',
  });
  assert.equal(ok.settings.levainPerLoaf, 110);
  assert.equal(ok.settings.poolishYeastPct, 0.4);
  assert.deepEqual(ok.settings.jars, [3, 6]);
  assert.deepEqual(ok.warnings, []);
  const s = computeSheet({ kalamata: 10, 'masa-madre': 2 }, {}, ok.settings);
  assert.equal(s.poolish.yeast, 4);
  assert.equal(dough(s, 'masa-madre').ylla, 638); // (374 − 55) × 2
  assert.equal(dough(s, 'masa-madre').agua, 742); // (426 − 55) × 2
  assert.equal(
    s.toppings.find((t) => t.ingredient === 'aceitunas')!.total,
    700,
  );
  // Los de por defecto no cambian.
  assert.equal(defaultSettings.fillings.olivas_romero[0]!.perLoaf, 80);
  const bad = settingsFromEnv({
    AMASADO_LEVAIN_G: '500',
    AMASADO_BOTES: 'mucho',
    AMASADO_RELLENOS: '{"pizza":{"queso":1}}',
    AMASADO_STARTER_G: '105',
  });
  assert.equal(bad.settings.levainPerLoaf, 120);
  assert.deepEqual(bad.settings.jars, [4, 5.7]);
  assert.equal(bad.warnings.length, 4);
});

test('masa madre en vez de poolish: aceitunas, nueces e integral', () => {
  const s = computeSheet({
    'masa-madre': 1,
    'nueces-masa-madre': 2,
    'kalamata-integral-masa-madre': 1,
    'integral-masa-madre': 1,
    nueces: 1,
  });
  // Un solo levain para las dos masas de masa madre.
  const levain = s.tonight.find((p) => p.id === 'levain')!;
  assert.equal(levain.n, 5);
  assert.match(levain.title, /masa madre \(3\) y masa madre integral \(2\)/);
  // La blanca de masa madre lleva el «Masa madre» y los de nueces.
  const mm = doughOf(s, 'masa-madre');
  assert.equal(mm.n, 3);
  assert.deepEqual(
    mm.flavors.map((f) => [f.key, f.n]),
    [
      ['sin', 1],
      ['nueces', 2],
    ],
  );
  // La integral de masa madre: el Integral 60 % y las aceitunas en integral.
  const mmi = doughOf(s, 'masa-madre-integral');
  assert.equal(mmi.n, 2);
  assert.deepEqual(dough(s, 'masa-madre-integral'), {
    levain: 240,
    ylla: 180,
    w200: 160,
    t150: 690,
    agua: 732,
    sal: 24,
  });
  assert.ok(check(s, 'masa-madre-integral').ok);
  // El de nueces con poolish sigue en la blanca; el poolish, solo para él.
  assert.equal(doughOf(s, 'blanca').n, 1);
  assert.equal(s.poolish.n, 1);
  assert.equal(s.bakes.loaves, 6);
  assert.deepEqual(
    s.counts.map((c) => [c.key, c.n, c.integral, c.sourdough]),
    [
      ['B', 1, false, true],
      ['C', 1, false, false],
      ['nueces', 1, false, false],
      ['nueces', 2, false, true],
      ['olivas_romero', 1, true, true],
    ],
  );
  assert.ok(s.ok);
});
