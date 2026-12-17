import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  checkOk,
  computeSheet,
  defaultSettings,
  chooseJars,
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

test('hornada 022: integral ×2, masa madre ×3, pan de leche ×1', () => {
  const s = computeSheet({ integral: 2, 'masa-madre': 3, 'pan-de-leche': 1 });
  assert.ok(s.ok);
  // Poolish de la noche: 180 + 180 g por pan, un solo bote.
  const jars = s.tonight.filter((p) => /^poolish-\d$/.test(p.id));
  assert.equal(jars.length, 1);
  assert.deepEqual(pre(s, 'poolish-1'), {
    ylla: 360,
    agua: 360,
    levadura: 1.35,
  });
  assert.match(jars[0]!.title, /bote de 4 L · 720 g/);
  assert.deepEqual(pre(s, 'poolish-leche'), {
    ylla: 110,
    agua: 110,
    levadura: 0.41,
  });
  // Levain: round(120 × 3 × 1,07) = 385 g, 1:2:2.
  assert.deepEqual(pre(s, 'levain'), { madre: 77, t80: 154, agua: 154 });
  assert.ok(
    s.tonight
      .find((p) => p.id === 'levain')!
      .notes.some((n) =>
        n.includes('Mañana usas 365 g (120 g por pan + merma)'),
      ),
  );
  assert.deepEqual(dough(s, 'integral'), {
    poolish: 700,
    w200: 117,
    t150: 700,
    agua: 515,
    sal: 24,
  });
  assert.equal(doughOf(s, 'integral').mass, 2056);
  assert.deepEqual(dough(s, 'masa-madre'), {
    levain: 365,
    ylla: 956,
    w200: 350,
    t150: 262,
    agua: 1114,
    sal: 37,
  });
  assert.equal(doughOf(s, 'masa-madre').mass, 3084);
  assert.deepEqual(dough(s, 'leche'), {
    poolish: 194,
    ylla: 363,
    leche: 175,
    huevo: 45,
    mantequilla: 70,
    azucar: 45,
    sal: 9,
    levadura: 2,
  });
  assert.equal(doughOf(s, 'leche').mass, 903);
  // Despensa.
  const hoy = Object.fromEntries(
    s.pantry.filter((r) => r.tonight).map((r) => [r.ingredient, r.tonight]),
  );
  assert.deepEqual(hoy, {
    ylla: 470,
    t80: 154,
    agua: 624,
    levadura: 1.76, // en el email: 1,76 g (≈ 1,8 g)
    madre: 77,
  });
  const manana = Object.fromEntries(
    s.pantry.filter((r) => r.tomorrow).map((r) => [r.ingredient, r.tomorrow]),
  );
  assert.deepEqual(manana, {
    ylla: 1319,
    w200: 467,
    t150: 962,
    agua: 1629,
    sal: 70,
    levadura: 2,
    leche: 175,
    huevo: 45,
    mantequilla: 70,
    azucar: 45,
    mantequillaPintar: 10,
  });
  // Merma: (2.056 − 2.026) + (3.084 − 3.039) = 75 g; harina ≈ 75 × 575/1.013
  // + 7,5 × 2 = 58 g.
  assert.deepEqual(s.loss, { factor: 1.015, dough: 75, flour: 58 });
  for (const c of s.checks) assert.ok(c.ok && c.roundingOk, c.title);
});

test('hornada 021: masa madre ×2 + 1 blanca de aceitunas y romero', () => {
  const s = computeSheet({ 'masa-madre': 2, kalamata: 1 });
  assert.ok(s.ok);
  assert.deepEqual(dough(s, 'blanca'), {
    poolish: 350,
    ylla: 205,
    w200: 117,
    t150: 87,
    agua: 257,
    sal: 12,
  });
  assert.equal(doughOf(s, 'blanca').mass, 1028);
  assert.deepEqual(pre(s, 'poolish-1'), {
    ylla: 180,
    agua: 180,
    levadura: 0.68,
  });
  assert.deepEqual(dough(s, 'masa-madre'), {
    levain: 244,
    ylla: 637,
    w200: 233,
    t150: 175,
    agua: 743,
    sal: 24,
  });
  assert.equal(doughOf(s, 'masa-madre').mass, 2056);
  // round(120 × 2 × 1,07) = 257 g en 1:2:2.
  assert.deepEqual(pre(s, 'levain'), { madre: 51, t80: 103, agua: 103 });
  assert.deepEqual(s.loss, { factor: 1.015, dough: 45, flour: 33 });
  // 1 pan blanco: lo que se pesa da 73,97 %: aviso de redondeo, sin bloquear.
  const c = check(s, 'blanca');
  assert.ok(c.ok);
  assert.equal(c.roundingOk, false);
  assert.equal(hyd(c.weighedHydration), 73.97);
  assert.ok(s.warnings.some((w) => w.startsWith('Redondeo · Masa blanca')));
});

test('14 panes blancos', () => {
  const s = computeSheet({ clasica: 14 });
  assert.deepEqual(dough(s, 'blanca'), {
    poolish: 4902,
    ylla: 2863,
    w200: 1634,
    t150: 1222,
    agua: 3602,
    sal: 171,
  });
  const c = check(s, 'blanca');
  assert.ok(Math.abs(c.flour - 575 * 14 * 1.015) < 1e-6);
  assert.equal(hyd(c.hydration), 74.09);
  assert.ok(c.roundingOk);
  assert.equal(doughOf(s, 'blanca').mass, 14394);
  assert.ok(s.ok);
});

test('4 integrales', () => {
  const s = computeSheet({ integral: 4 });
  assert.deepEqual(dough(s, 'integral'), {
    poolish: 1401,
    w200: 233,
    t150: 1401,
    agua: 1029,
    sal: 49,
  });
  assert.equal(doughOf(s, 'integral').mass, 4113);
  assert.ok(check(s, 'integral').ok);
});

test('3 panes de leche: receta antigua, sin merma', () => {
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
  // Su poolish va aparte: 110 + 110 + 0,375 % por pan.
  assert.deepEqual(pre(s, 'poolish-leche'), {
    ylla: 330,
    agua: 330,
    levadura: 1.24,
  });
  assert.ok(
    !s.tonight.some(
      (p) => p.id.startsWith('poolish-') && p.id !== 'poolish-leche',
    ),
  );
  assert.ok(s.warnings.some((w) => w.includes('no está probada')));
  assert.equal(pantry(s, 'mantequillaPintar').tomorrow, 30);
  assert.equal(s.loss.dough, 0);
});

test('poolish: un solo bote; en dos solo si pasa del 40 %', () => {
  // 4 panes = 1.440 g: cabe en el de 4 L (1.600 g).
  let s = computeSheet({ clasica: 4 });
  assert.deepEqual(
    s.tonight.filter((p) => /^poolish-\d$/.test(p.id)).map((p) => p.title),
    ['Poolish · bote de 4 L · 1.440 g'],
  );
  // 6 panes = 2.160 g: no cabe en el de 4 L, sí en el de 5,7 L (2.280 g).
  s = computeSheet({ clasica: 3, integral: 3 });
  assert.deepEqual(pre(s, 'poolish-1'), {
    ylla: 1080,
    agua: 1080,
    levadura: 4.05,
  });
  assert.match(s.tonight[0]!.title, /bote de 5,7 L · 2.160 g/);
  assert.ok(!s.warnings.some((w) => w.includes('40 %')));
  // 10 panes = 3.600 g: en los dos, según su capacidad, a 50 g.
  s = computeSheet({ clasica: 6, integral: 4 });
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
  assert.ok(!s.warnings.some((w) => w.includes('40 %')));
  // Cada masa se lleva el poolish de sus panes (345 g × merma).
  assert.equal(dough(s, 'blanca').poolish, 2101);
  assert.equal(dough(s, 'integral').poolish, 1401);
  // 11 panes ya no caben sin pasar del 40 %.
  assert.ok(
    computeSheet({ clasica: 11 }).warnings.some((w) => w.includes('40 %')),
  );
});

test('merma: por encima de 1,02 no se calcula', () => {
  assert.throws(
    () =>
      computeSheet(
        { clasica: 1 },
        {},
        { ...defaultSettings, lossFactor: 1.021 },
      ),
    /merma/,
  );
  assert.ok(
    computeSheet({ clasica: 1 }, {}, { ...defaultSettings, lossFactor: 1.02 })
      .ok,
  );
  const env = settingsFromEnv({ AMASADO_MERMA: '1,03' });
  assert.throws(() => computeSheet({ clasica: 1 }, {}, env.settings));
  // Sin merma: la receta exacta.
  const s = computeSheet(
    { clasica: 2 },
    {},
    { ...defaultSettings, lossFactor: 1 },
  );
  assert.equal(doughOf(s, 'blanca').mass, 2026);
  assert.equal(dough(s, 'blanca').ylla, 403);
});

test('integral: si el poolish y la T150 pasan de 575 g, aviso y sin calcular', () => {
  const s = computeSheet(
    { integral: 2, clasica: 1 },
    {},
    { ...defaultSettings, poolishPct: 0.45 },
  );
  assert.equal(s.ok, false);
  assert.ok(s.warnings[0]!.startsWith('NO CUADRA · Masa integral 60 %'));
  assert.ok(!s.doughs.some((d) => d.key === 'integral'));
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
      ['pasas_arandanos_pistachos', 1, 1013, 105, 1118],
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
      pasas: 35,
      arandanos: 35,
      pistachos: 35,
      chocolate: 100,
    },
  );
});

test('despensa: hoy (poolish y levain) y mañana', () => {
  const s = computeSheet({ clasica: 4, 'masa-madre': 2 });
  assert.equal(pantry(s, 'ylla').tonight, 720);
  assert.equal(
    pantry(s, 'ylla').tomorrow,
    dough(s, 'blanca').ylla! + dough(s, 'masa-madre').ylla!,
  );
  assert.equal(pantry(s, 'agua').tonight, 720 + pre(s, 'levain').agua!);
  assert.equal(
    pantry(s, 'agua').tomorrow,
    dough(s, 'blanca').agua! + dough(s, 'masa-madre').agua!,
  );
  assert.equal(pantry(s, 't80').tonight, pre(s, 'levain').t80);
  assert.equal(pantry(s, 'levadura').tonight, 2.7);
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

test('botes: reparto a 50 g y lectura de AMASADO_BOTES', () => {
  assert.deepEqual(splitJars(3600, [4, 5.7]), [
    { litres: 4, mass: 1500 },
    { litres: 5.7, mass: 2100 },
  ]);
  assert.deepEqual(chooseJars(1600, [5.7, 4]), [{ litres: 4, mass: 1600 }]);
  assert.deepEqual(chooseJars(2280, [4, 5.7]), [{ litres: 5.7, mass: 2280 }]);
  assert.equal(chooseJars(2300, [4, 5.7]).length, 2);
  assert.deepEqual(parseJars('4,0; 5,7'), [4, 5.7]);
  assert.deepEqual(parseJars('4.0,5.7'), [4, 5.7]);
  assert.deepEqual(parseJars('4 5,7 L'), [4, 5.7]);
});

// ---- Invariantes -----------------------------------------------------------------

test('74,09 %, 575 g de harina por pan × merma y redondeo ±0,1 %, de 1 a 60 panes', () => {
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
        assert.equal(hyd(c.hydration), 74.09, `${key} ×${n}`);
        assert.ok(Math.abs(c.flour - 575 * loaves * 1.015) < 1e-6);
        assert.ok(Math.abs(c.water - 426 * loaves * 1.015) < 1e-6);
        // La masa es la suma de lo redondeado: 1.013 × N × 1,015 ± 3 g.
        const d = doughOf(s, key);
        assert.equal(
          d.mass,
          d.lines.reduce((a, l) => a + l.total, 0),
        );
        assert.ok(Math.abs(d.mass - 1013 * loaves * 1.015) <= 3);
        // A partir de 2 panes, lo que se pesa ya queda a ±0,1 %.
        if (loaves >= 2)
          assert.ok(
            c.roundingOk,
            `${key} ×${loaves}: ${c.weighedHydration} (levain ${levain})`,
          );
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
    '+720 g de poolish (360 Ylla + 360 agua + 1,35 g de levadura)',
    '+2.056 g de masa blanca (poolish) y 83 g de relleno',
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
    AMASADO_LEVAIN_RATIO: '1:3:3',
    AMASADO_MERMA: '1,01',
  });
  assert.equal(ok.settings.levainPerLoaf, 110);
  assert.deepEqual(ok.settings.levainRatio, [1, 3, 3]);
  assert.equal(ok.settings.lossFactor, 1.01);
  assert.equal(ok.settings.poolishYeastPct, 0.4);
  assert.deepEqual(ok.settings.jars, [3, 6]);
  assert.deepEqual(ok.warnings, []);
  const s = computeSheet({ kalamata: 10, 'masa-madre': 2 }, {}, ok.settings);
  assert.equal(s.poolish.yeast, 7.2); // 1.800 g × 0,4 %
  assert.equal(dough(s, 'masa-madre').ylla, 644); // (374 − 55) × 2 × 1,01
  assert.equal(dough(s, 'masa-madre').agua, 749); // (426 − 55) × 2 × 1,01
  // round(110 × 2 × 1,07) = 235 g en 1:3:3: 34 + 101 + 100.
  assert.deepEqual(pre(s, 'levain'), { madre: 34, t80: 101, agua: 100 });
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
    AMASADO_LEVAIN_RATIO: '1-2-2',
    AMASADO_MERMA: '0,9',
  });
  assert.equal(bad.settings.levainPerLoaf, 120);
  assert.deepEqual(bad.settings.jars, [4, 5.7]);
  assert.deepEqual(bad.settings.levainRatio, [1, 2, 2]);
  assert.equal(bad.settings.lossFactor, 1.015);
  assert.equal(bad.warnings.length, 6);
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
  // Con la merma, como la masa madre blanca.
  assert.deepEqual(dough(s, 'masa-madre-integral'), {
    levain: 244,
    ylla: 183,
    w200: 162,
    t150: 700,
    agua: 743,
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
