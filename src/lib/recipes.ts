// Hoja de amasado: las recetas de cada masa (por 1 pan) y el cálculo para N.
//
// Cuatro masas (2 dic 2026; manda sobre el recetario v2 donde choquen):
//  · Blanca (poolish): «La de cada semana» y todos los panes con relleno que
//    no son integrales. Una sola masa.
//  · Integral 60 % (poolish): «Integral 60 %» y los rellenos en integral.
//  · Masa madre (levain de T80): se amasa por separado. También la piden,
//    1 € más, el de aceitunas y el de nueces (sobre esta masa).
//  · Integral 60 % con masa madre: el «Integral 60 %» y los de aceitunas y
//    nueces en integral, con levain en vez de poolish. Se saca de la
//    integral con la misma regla que la masa madre de la blanca: la harina y
//    el agua del levain se restan de la Ylla y del agua.
//  · Pan de leche (su propio poolish, en otro bote).
// Blanca, integral y masa madre: 575 g de harina por pan contando la del
// prefermento, 426 g de agua (74,09 %), 12 g de sal: 1.013 g de masa por pan.
// El relleno va aparte: masa 1.013 g + relleno = peso de la pieza.
// Todo escala de forma lineal: se multiplica por N con los valores exactos y
// se redondea solo al final (gramos enteros; levadura con 2 decimales). Nada
// de cifras inventadas: un producto sin receta sale aparte, sin calcular.
import { isSourdoughVariant, poolishOf, productById } from './config';

// ---- Ingredientes ----------------------------------------------------------

export const ingredientNames = {
  ylla: 'Harina Ylla (fuerza)',
  w200: 'Harina W200 (blanca floja)',
  t150: 'Harina integral T150',
  t80: 'Harina T80',
  agua: 'Agua',
  sal: 'Sal',
  levadura: 'Levadura fresca',
  madre: 'Masa madre madura',
  poolish: 'Poolish (el de anoche)',
  levain: 'Levain (el de anoche)',
  leche: 'Leche entera',
  huevo: 'Huevo',
  mantequilla: 'Mantequilla en pomada',
  azucar: 'Azúcar',
  mantequillaPintar: 'Mantequilla para pintar (fundida)',
  nueces: 'Nueces troceadas',
  naranja: 'Piel de naranja rallada (sin lo blanco)',
  aceitunas: 'Aceitunas negras sin hueso (bien secas)',
  romero: 'Romero fresco picado',
  pasas: 'Pasas sultanas',
  arandanos: 'Arándanos secos',
  pistachos: 'Pistachos pelados crudos',
  chocolate: 'Chocolate 70 % en trozos de ~1 cm',
} as const;
export type Ingredient = keyof typeof ingredientNames;
// Lo que se prepara la noche anterior y se usa entero en la masa: no se pesa
// otra vez en la despensa de mañana.
const prefermentos: Ingredient[] = ['poolish', 'levain'];
// Gramos enteros; la levadura, con dos decimales.
const round = (x: number, ingredient?: Ingredient) =>
  ingredient === 'levadura'
    ? Math.round(x * 100 + 1e-9) / 100
    : Math.round(x + 1e-9);
// Lo que marcaría una báscula de 0,1 g.
export const scale01 = (x: number) => Math.round(x * 10 + 1e-9) / 10;

// ---- Productos y recetas ---------------------------------------------------

export type RecipeKey =
  | 'A'
  | 'B'
  | 'C'
  | 'nueces'
  | 'nueces_naranja'
  | 'olivas_romero'
  | 'pasas_arandanos_pistachos'
  | 'chocolate'
  | 'leche';

// Producto del panel (config.ts) → receta.
export const productRecipe: Record<string, RecipeKey> = {
  clasica: 'A', // «La de cada semana»: masa blanca
  integral: 'B', // «Integral 60 %»
  'masa-madre': 'C', // «Masa madre»
  nueces: 'nueces',
  'nueces-naranja': 'nueces_naranja',
  kalamata: 'olivas_romero', // «Aceitunas negras y romero»
  'pasas-pistachos': 'pasas_arandanos_pistachos',
  chocolate: 'chocolate',
  'pan-de-leche': 'leche',
};

export const recipeTitles: Record<RecipeKey, string> = {
  A: 'La de cada semana',
  B: 'Integral 60 %',
  C: 'Masa madre',
  nueces: 'Nueces',
  nueces_naranja: 'Nueces y naranja',
  olivas_romero: 'Aceitunas negras y romero',
  pasas_arandanos_pistachos: 'Pasas, arándanos y pistachos',
  chocolate: 'Chocolate 70 %',
  leche: 'Pan de leche',
};
export const fillingKeys = [
  'nueces',
  'nueces_naranja',
  'olivas_romero',
  'pasas_arandanos_pistachos',
  'chocolate',
] as const;
export type FillingKey = (typeof fillingKeys)[number];
export const isFilling = (key: string): key is FillingKey =>
  (fillingKeys as readonly string[]).includes(key);
// La versión integral de un pan con relleno: mismo relleno, masa integral.
for (const [product, key] of Object.entries(productRecipe))
  if (isFilling(key)) productRecipe[`${product}-integral`] = key;
// Las versiones con masa madre (id + «-masa-madre»): misma receta, con levain.
const recipeOf = (product: string): RecipeKey | undefined =>
  productRecipe[poolishOf(product)];
const isIntegralProduct = (product: string) =>
  poolishOf(product).endsWith('-integral') || poolishOf(product) === 'integral';

type Line = { ingredient: Ingredient; perLoaf: number };

// Poolish de blanca e integral: 100 g de Ylla + 100 g de agua por pan.
const POOLISH = { flour: 100, water: 100 };
const BASE_LOAF = 1013;
const doughBlanca: Line[] = [
  { ingredient: 'poolish', perLoaf: 200 },
  { ingredient: 'ylla', perLoaf: 274 },
  { ingredient: 'w200', perLoaf: 115 },
  { ingredient: 't150', perLoaf: 86 },
  { ingredient: 'agua', perLoaf: 326 },
  { ingredient: 'sal', perLoaf: 12 },
];
const doughIntegral: Line[] = [
  { ingredient: 'poolish', perLoaf: 200 },
  { ingredient: 'ylla', perLoaf: 50 },
  { ingredient: 'w200', perLoaf: 80 },
  { ingredient: 't150', perLoaf: 345 },
  { ingredient: 'agua', perLoaf: 326 },
  { ingredient: 'sal', perLoaf: 12 },
];
// Masa madre: la harina y el agua del levain (mitad y mitad) se restan de la
// Ylla y del agua. Con 120 g: Ylla 314 y agua 366.
const doughMasaMadre = (l: number): Line[] => [
  { ingredient: 'levain', perLoaf: l },
  { ingredient: 'ylla', perLoaf: 374 - l / 2 },
  { ingredient: 'w200', perLoaf: 115 },
  { ingredient: 't150', perLoaf: 86 },
  { ingredient: 'agua', perLoaf: 426 - l / 2 },
  { ingredient: 'sal', perLoaf: 12 },
];
// Integral 60 % con masa madre: la integral (poolish de 100 g de Ylla y
// 100 g de agua) con el levain en su lugar. Con 120 g: Ylla 90 y agua 366.
const doughMasaMadreIntegral = (l: number): Line[] => [
  { ingredient: 'levain', perLoaf: l },
  { ingredient: 'ylla', perLoaf: 150 - l / 2 },
  { ingredient: 'w200', perLoaf: 80 },
  { ingredient: 't150', perLoaf: 345 },
  { ingredient: 'agua', perLoaf: 426 - l / 2 },
  { ingredient: 'sal', perLoaf: 12 },
];
// Pan de leche. Su poolish (100 + 100 g + 0,375 % de levadura) rinde 194 g:
// en la masa se pone el peso de la receta, no el que salga.
const LECHE_POOLISH = { flour: 100, water: 100, yeastPct: 0.375, weight: 194 };
const doughLeche: Line[] = [
  { ingredient: 'poolish', perLoaf: LECHE_POOLISH.weight },
  { ingredient: 'ylla', perLoaf: 363 },
  { ingredient: 'leche', perLoaf: 175 },
  { ingredient: 'huevo', perLoaf: 45 },
  { ingredient: 'mantequilla', perLoaf: 70 },
  { ingredient: 'azucar', perLoaf: 45 },
  { ingredient: 'sal', perLoaf: 9 },
  { ingredient: 'levadura', perLoaf: 2 },
];
const LECHE_PAINT_BUTTER = 10;
// Rellenos por pan (2 dic 2026): propuesta pendiente de probar.
export const defaultFillings: Record<FillingKey, Line[]> = {
  nueces: [{ ingredient: 'nueces', perLoaf: 60 }],
  nueces_naranja: [
    { ingredient: 'nueces', perLoaf: 60 },
    { ingredient: 'naranja', perLoaf: 4 },
  ],
  olivas_romero: [
    { ingredient: 'aceitunas', perLoaf: 80 },
    { ingredient: 'romero', perLoaf: 3 },
  ],
  pasas_arandanos_pistachos: [
    { ingredient: 'pasas', perLoaf: 20 },
    { ingredient: 'arandanos', perLoaf: 20 },
    { ingredient: 'pistachos', perLoaf: 32 },
  ],
  chocolate: [{ ingredient: 'chocolate', perLoaf: 50 }],
};

// ---- Parámetros ------------------------------------------------------------

export type Settings = {
  // Levain (T80 al 100 %) por pan de masa madre.
  levainPerLoaf: number;
  // Levadura fresca del poolish grande, en % de su harina.
  poolishYeastPct: number;
  // Botes del poolish grande, en litros.
  jars: number[];
  fillings: Record<FillingKey, Line[]>;
};
export const defaultSettings: Settings = {
  levainPerLoaf: 120,
  poolishYeastPct: 0.375,
  jars: [4.0, 5.7],
  fillings: defaultFillings,
};

const toNumber = (v: string | undefined) =>
  v === undefined || v.trim() === '' ? NaN : Number(v.replace(',', '.'));
// «4,0; 5,7», «4 5,7» o «4.0,5.7».
export function parseJars(value: string) {
  const v = value.trim();
  const parts =
    !/[;\s|+]/.test(v) && v.includes('.') ? v.split(',') : v.split(/[;\s|+]+/);
  return parts
    .map((p) => p.replace(/l$/i, '').trim())
    .filter(Boolean)
    .map(toNumber);
}

// AMASADO_LEVAIN_G, AMASADO_LEVADURA_PCT, AMASADO_BOTES y AMASADO_RELLENOS
// (JSON: {"olivas_romero":{"aceitunas":70}}). Un valor fuera de rango no se
// usa: se avisa en el email y se calcula con el de por defecto.
export function settingsFromEnv(env: Record<string, string | undefined>) {
  const settings: Settings = {
    ...defaultSettings,
    jars: [...defaultSettings.jars],
    fillings: { ...defaultFillings },
  };
  const warnings: string[] = [];
  if (env.AMASADO_STARTER_G?.trim())
    warnings.push(
      'AMASADO_STARTER_G ya no se usa: el levain por pan va en AMASADO_LEVAIN_G.',
    );
  const levain = toNumber(env.AMASADO_LEVAIN_G);
  if (env.AMASADO_LEVAIN_G?.trim()) {
    if (levain >= 60 && levain <= 200) settings.levainPerLoaf = levain;
    else
      warnings.push(
        `AMASADO_LEVAIN_G="${env.AMASADO_LEVAIN_G}" no es válido (60–200 g): se usa ${defaultSettings.levainPerLoaf} g.`,
      );
  }
  const yeast = toNumber(env.AMASADO_LEVADURA_PCT);
  if (env.AMASADO_LEVADURA_PCT?.trim()) {
    if (yeast >= 0.2 && yeast <= 1) settings.poolishYeastPct = yeast;
    else
      warnings.push(
        `AMASADO_LEVADURA_PCT="${env.AMASADO_LEVADURA_PCT}" no es válido (0,2–1 %): se usa ${defaultSettings.poolishYeastPct} %.`,
      );
  }
  if (env.AMASADO_BOTES?.trim()) {
    const jars = parseJars(env.AMASADO_BOTES);
    if (jars.length && jars.every((j) => j >= 0.5 && j <= 30))
      settings.jars = jars;
    else
      warnings.push(
        `AMASADO_BOTES="${env.AMASADO_BOTES}" no es válido (litros, p. ej. «4,0; 5,7»): se usan ${defaultSettings.jars.map((j) => `${fmt(j)} L`).join(' y ')}.`,
      );
  }
  if (env.AMASADO_RELLENOS?.trim()) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(env.AMASADO_RELLENOS);
    } catch {
      parsed = null;
    }
    if (!parsed || typeof parsed !== 'object')
      warnings.push(
        'AMASADO_RELLENOS no es un JSON válido: se usan los rellenos por defecto.',
      );
    else
      for (const [key, values] of Object.entries(parsed)) {
        if (!isFilling(key) || !values || typeof values !== 'object') {
          warnings.push(
            `AMASADO_RELLENOS: «${key}» no es un relleno conocido; no se usa.`,
          );
          continue;
        }
        const lines = settings.fillings[key].map((l) => ({ ...l }));
        for (const [ing, g] of Object.entries(values as object)) {
          const line = lines.find((l) => l.ingredient === ing);
          const grams = typeof g === 'number' ? g : toNumber(String(g));
          if (line && grams >= 0 && grams <= 300) line.perLoaf = grams;
          else
            warnings.push(
              `AMASADO_RELLENOS: ${key}.${ing}=${String(g)} no es válido (0–300 g de un ingrediente del relleno); no se usa.`,
            );
        }
        settings.fillings[key] = lines;
      }
  }
  return { settings, warnings };
}

// ---- Resultado ---------------------------------------------------------------

export type Amount = {
  ingredient: Ingredient;
  label: string;
  perLoaf: number;
  total: number;
};
export type DoughKey =
  'blanca' | 'integral' | 'masa-madre' | 'masa-madre-integral' | 'leche';
export const doughTitles: Record<DoughKey, string> = {
  blanca: 'Masa blanca (poolish)',
  integral: 'Masa integral 60 % (poolish)',
  'masa-madre': 'Masa madre',
  'masa-madre-integral': 'Masa madre integral 60 %',
  leche: 'Pan de leche',
};
// Lo que sale de una masa con su relleno: «sin» es el pan sin relleno.
export type Flavor = {
  key: FillingKey | 'sin';
  title: string;
  n: number;
  dough: number;
  toppings: Amount[];
  toppingPerLoaf: number;
  piece: number;
};
export type Dough = {
  key: DoughKey;
  title: string;
  n: number;
  lines: Amount[];
  mass: number;
  notes: string[];
  flavors: Flavor[];
};
export type Check = {
  key: DoughKey;
  title: string;
  n: number;
  flour: number;
  water: number;
  flourCalc: string;
  waterCalc: string;
  hydration: number;
  hydrationRange: [number, number];
  mass: number;
  perLoaf: number;
  expectedFlour: number;
  ok: boolean;
};
export type Preferment = {
  id: string;
  title: string;
  n: number;
  lines: { label: string; ingredient: Ingredient; total: number }[];
  notes: string[];
};
export type PantryRow = {
  ingredient: Ingredient;
  label: string;
  tonight: number;
  tomorrow: number;
};
export type Sheet = {
  settings: Settings;
  // Panes por receta; por separado si van en integral o con masa madre.
  counts: {
    key: RecipeKey;
    n: number;
    integral: boolean;
    sourdough: boolean;
  }[];
  // Productos de la carta sin receta aquí, y ids que no son de la carta.
  uncalculated: { product: string; name: string; n: number }[];
  unknown: { product: string; name: string; n: number }[];
  // Poolish grande (blanca + integral), sin redondear por bote.
  poolish: { n: number; flour: number; water: number; yeast: number };
  tonight: Preferment[];
  doughs: Dough[];
  toppings: Amount[];
  pantry: PantryRow[];
  checks: Check[];
  bakes: { loaves: number; perBake: number; rounds: number; leche: number };
  warnings: string[];
  ok: boolean;
};

// Hidratación (a dos decimales) dentro del rango y harina total exacta.
export const checkOk = (
  c: Pick<Check, 'hydration' | 'hydrationRange' | 'flour' | 'expectedFlour'>,
) => {
  const hyd = Math.round(c.hydration * 100) / 100;
  const [lo, hi] = c.hydrationRange;
  return hyd >= lo && hyd <= hi && Math.abs(c.flour - c.expectedFlour) < 0.01;
};
export const fmt = (x: number, maxDecimals = 1) =>
  new Intl.NumberFormat('es-ES', {
    maximumFractionDigits: maxDecimals,
    useGrouping: 'always',
  } as Intl.NumberFormatOptions).format(x);
export const grams = (x: number, ingredient?: Ingredient) =>
  ingredient === 'levadura' ? yeastText(x) : `${fmt(x)} g`;
// Levadura con sus dos decimales y, si hace falta, lo que marca la báscula.
export const yeastText = (x: number) =>
  scale01(x) === x
    ? `${fmt(x, 2)} g`
    : `${fmt(x, 2)} g (≈ ${fmt(scale01(x))} g)`;
const pct = (x: number) => `${fmt(x, 2)} %`;

const scaleLines = (lines: Line[], n: number): Amount[] =>
  lines.map((l) => ({
    ingredient: l.ingredient,
    label: ingredientNames[l.ingredient],
    perLoaf: l.perLoaf,
    total: round(l.perLoaf * n, l.ingredient),
  }));
// Suma de las líneas sin redondear (para las comprobaciones).
const exact = (lines: Line[], n: number, i: Ingredient) =>
  lines
    .filter((l) => l.ingredient === i)
    .reduce((s, l) => s + l.perLoaf * n, 0);
const listing = (parts: string[]) =>
  parts.length > 1
    ? `${parts.slice(0, -1).join(', ')} y ${parts.at(-1)}`
    : parts[0] || '';
const roundTo50 = (x: number) => Math.round(x / 50 + 1e-9) * 50;

// Reparte el poolish grande entre los botes según su capacidad, a 50 g; el
// último se queda con lo que falta para que la suma sea exacta.
export function splitJars(total: number, jars: number[]) {
  const cap = jars.reduce((a, j) => a + j, 0);
  let left = total;
  return jars.map((litres, i) => {
    const mass =
      i === jars.length - 1
        ? left
        : Math.min(left, roundTo50((total * litres) / cap));
    left -= mass;
    return { litres, mass };
  });
}

// counts: producto del panel → panes. names: nombre de cada producto.
export function computeSheet(
  counts: Record<string, number>,
  names: Record<string, string> = {},
  settings: Settings = defaultSettings,
  extraWarnings: string[] = [],
): Sheet {
  // Panes por receta y masa: n (blanca), nInt (integral), nMM (masa madre)
  // y nMMInt (integral con masa madre). «Masa madre» (C) va en nMM.
  const n: Partial<Record<RecipeKey, number>> = {};
  const nInt: Partial<Record<RecipeKey, number>> = {};
  const nMM: Partial<Record<RecipeKey, number>> = {};
  const nMMInt: Partial<Record<RecipeKey, number>> = {};
  const uncalculated: Sheet['uncalculated'] = [];
  const unknown: Sheet['unknown'] = [];
  for (const [product, qty] of Object.entries(counts)) {
    if (!(qty > 0)) continue;
    const key = recipeOf(product);
    const mm = isSourdoughVariant(product) || key === 'C';
    const bucket = !key
      ? null
      : mm
        ? key === 'B' || isIntegralProduct(product)
          ? nMMInt
          : nMM
        : key === 'B' || isIntegralProduct(product)
          ? nInt
          : n;
    if (key && bucket) bucket[key] = (bucket[key] || 0) + qty;
    else if (productById(product))
      uncalculated.push({
        product,
        name: names[product] || productById(product)!.name,
        n: qty,
      });
    else unknown.push({ product, name: names[product] || product, n: qty });
  }
  const total = (m: Partial<Record<RecipeKey, number>>) =>
    Object.values(m).reduce((a, x) => a + (x || 0), 0);
  const nA = n.A || 0;
  const nLeche = n.leche || 0;
  const nFilledWhite = fillingKeys.reduce((s, k) => s + (n[k] || 0), 0);
  const nFilledInt = fillingKeys.reduce((s, k) => s + (nInt[k] || 0), 0);
  const nFilledMM = fillingKeys.reduce(
    (s, k) => s + (nMM[k] || 0) + (nMMInt[k] || 0),
    0,
  );
  const nBlanca = nA + nFilledWhite;
  const nIntegral = total(nInt);
  // Masa madre: la blanca (C y rellenos) y la integral; un solo levain.
  const nMasaMadre = total(nMM);
  const nMasaMadreInt = total(nMMInt);
  const nC = nMasaMadre + nMasaMadreInt;
  const nPoolish = nBlanca + nIntegral;
  const l = settings.levainPerLoaf;
  const warnings = [...extraWarnings];
  const tonight: Preferment[] = [];
  const doughs: Dough[] = [];
  const checks: Check[] = [];

  // ---- Esta noche ----
  const poolish = {
    n: nPoolish,
    flour: POOLISH.flour * nPoolish,
    water: POOLISH.water * nPoolish,
    yeast: (POOLISH.flour * nPoolish * settings.poolishYeastPct) / 100,
  };
  if (nPoolish) {
    const jars = splitJars(poolish.flour + poolish.water, settings.jars).filter(
      (j) => j.mass > 0,
    );
    let yeastLeft = round(poolish.yeast, 'levadura');
    const slower = round((poolish.flour * 0.4) / 100, 'levadura');
    const breads = listing(
      [
        nBlanca ? `masa blanca (${nBlanca})` : '',
        nIntegral ? `masa integral (${nIntegral})` : '',
      ].filter(Boolean),
    );
    jars.forEach((jar, i) => {
      const flour = jar.mass / 2;
      const yeast =
        i === jars.length - 1
          ? yeastLeft
          : round((flour * settings.poolishYeastPct) / 100, 'levadura');
      yeastLeft = round(yeastLeft - yeast, 'levadura');
      const limit = jar.litres * 1000 * 0.4;
      if (jar.mass > limit)
        warnings.push(
          `El bote de ${fmt(jar.litres)} L lleva ${fmt(jar.mass)} g de poolish: pasa del 40 % de su capacidad (${fmt(limit)} g) y puede desbordarse. Usa un bote más o uno más grande.`,
        );
      tonight.push({
        id: `poolish-${i + 1}`,
        title: `Poolish · bote ${i + 1} de ${jars.length} (${fmt(jar.litres)} L) · ${fmt(jar.mass)} g`,
        n: nPoolish,
        lines: [
          { label: ingredientNames.ylla, ingredient: 'ylla', total: flour },
          {
            label: ingredientNames.agua,
            ingredient: 'agua',
            total: jar.mass / 2,
          },
          {
            label: ingredientNames.levadura,
            ingredient: 'levadura',
            total: yeast,
          },
        ],
        notes:
          i === 0
            ? [
                `Poolish de ${breads}: ${fmt(poolish.flour + poolish.water)} g en total (100 g de Ylla + 100 g de agua por pan; levadura al ${fmt(settings.poolishYeastPct, 3)} % de la harina), repartido según la capacidad de los botes. Marca el nivel con una goma.`,
                `Disuelve la levadura en parte del agua. Hacia las 21:00–22:00; reposa ~11,5–12 h fuera de la nevera (~18 °C).${settings.poolishYeastPct === 0.375 ? ` Si solo va a reposar ~10,5 h, pon el 0,4 %: ${yeastText(slower)} en total.` : ''}`,
                ...(nBlanca && nIntegral
                  ? [
                      `Mañana: ${fmt(200 * nBlanca)} g para la blanca y ${fmt(200 * nIntegral)} g para la integral.`,
                    ]
                  : []),
              ]
            : [],
      });
    });
  }

  if (nLeche) {
    tonight.push({
      id: 'poolish-leche',
      title: `Poolish del pan de leche (${nLeche}) · en su propio bote`,
      n: nLeche,
      lines: [
        {
          label: ingredientNames.ylla,
          ingredient: 'ylla',
          total: round(LECHE_POOLISH.flour * nLeche),
        },
        {
          label: ingredientNames.agua,
          ingredient: 'agua',
          total: round(LECHE_POOLISH.water * nLeche),
        },
        {
          label: ingredientNames.levadura,
          ingredient: 'levadura',
          total: round(
            (LECHE_POOLISH.flour * nLeche * LECHE_POOLISH.yeastPct) / 100,
            'levadura',
          ),
        },
      ],
      notes: [
        `Aparte del grande. Hacia las 22:00; reposa ~12 h a ~18 °C. Mañana pesas ${fmt(LECHE_POOLISH.weight * nLeche)} g (${fmt(LECHE_POOLISH.weight)} g por pan), lo que diga la receta, no lo que salga.`,
      ],
    });
  }

  // Levain 1 : 3 : 3 (T80), con al menos 20 g de margen sobre lo que se usa.
  if (nC) {
    const need = l * nC;
    const seed = Math.ceil((need + 20) / 7 - 1e-9);
    const made = seed * 7;
    tonight.push({
      id: 'levain',
      title: `Levain · para ${listing(
        [
          nMasaMadre ? `masa madre (${nMasaMadre})` : '',
          nMasaMadreInt ? `masa madre integral (${nMasaMadreInt})` : '',
        ].filter(Boolean),
      )}`,
      n: nC,
      lines: [
        { label: ingredientNames.madre, ingredient: 'madre', total: seed },
        { label: ingredientNames.t80, ingredient: 't80', total: seed * 3 },
        { label: ingredientNames.agua, ingredient: 'agua', total: seed * 3 },
      ],
      notes: [
        `Refresco 1 : 3 : 3 (unos 35 + 105 + 105 g por cada ~2 panes). Salen ${fmt(made)} g; mañana usas ${fmt(need)} g (${fmt(l)} g por pan) y sobran ${fmt(made - need)} g de margen.`,
      ],
    });
  }

  // ---- Mañana: una masa por bloque ----
  const makeDough = (
    key: Exclude<DoughKey, 'leche'>,
    count: number,
    recipe: Line[],
    plain: RecipeKey,
    counts: Partial<Record<RecipeKey, number>>,
    extraNotes: string[] = [],
  ) => {
    const flavors: Flavor[] = [];
    if (counts[plain])
      flavors.push({
        key: 'sin',
        title: recipeTitles[plain],
        n: counts[plain]!,
        dough: BASE_LOAF * counts[plain]!,
        toppings: [],
        toppingPerLoaf: 0,
        piece: BASE_LOAF,
      });
    for (const k of fillingKeys) {
      const c = counts[k] || 0;
      if (!c) continue;
      const per = settings.fillings[k].reduce((a, x) => a + x.perLoaf, 0);
      flavors.push({
        key: k,
        title: recipeTitles[k],
        n: c,
        dough: BASE_LOAF * c,
        toppings: scaleLines(settings.fillings[k], c),
        toppingPerLoaf: per,
        piece: BASE_LOAF + per,
      });
    }
    const lines = scaleLines(recipe, count);
    doughs.push({
      key,
      title: doughTitles[key],
      n: count,
      lines,
      mass: round(recipe.reduce((a, x) => a + x.perLoaf, 0) * count),
      notes: [
        ...extraNotes,
        flavors.length > 1
          ? `Una sola masa para ${listing(flavors.map((f) => `${f.title} (${f.n})`))}. Se divide en el tercer pliegue: mira el reparto por sabor.`
          : `${flavors[0]!.title} (${flavors[0]!.n}).`,
      ],
      flavors,
    });
  };
  if (nBlanca) makeDough('blanca', nBlanca, doughBlanca, 'A', n);
  if (nIntegral) makeDough('integral', nIntegral, doughIntegral, 'B', nInt);

  if (nLeche) {
    const lines = scaleLines(doughLeche, nLeche);
    doughs.push({
      key: 'leche',
      title: doughTitles.leche,
      n: nLeche,
      lines,
      mass: round(doughLeche.reduce((a, x) => a + x.perLoaf, 0) * nLeche),
      notes: [
        `Cada pan, ${fmt(903)} g en 3 bolas de ${fmt(301)} g, en molde grande engrasado. La mantequilla, en 3 trozos.`,
        `Para pintar: el huevo sobrante batido con un poco de leche antes del horno y, al salir, ${grams(LECHE_PAINT_BUTTER * nLeche)} de mantequilla fundida (${fmt(LECHE_PAINT_BUTTER)} g por pan).`,
        'Con más de 2 panes de leche, la receta no está probada.',
        'Mezcla ~10:30 · 3 series de pliegues cada 30 min · formado ~30 min después · nevera de ~13:00 a 22:00–23:00 · fuera hasta las 7:00 (17–18 °C) · horno a 170 °C con ventilador, 35–40 min.',
      ],
      flavors: [],
    });
  }

  if (nMasaMadre)
    makeDough('masa-madre', nMasaMadre, doughMasaMadre(l), 'C', nMM, [
      'Se amasa por separado, aparte de las de poolish.',
    ]);
  if (nMasaMadreInt)
    makeDough(
      'masa-madre-integral',
      nMasaMadreInt,
      doughMasaMadreIntegral(l),
      'B',
      nMMInt,
      [
        'Se amasa por separado, aparte de las de poolish y de la masa madre blanca.',
        'Receta sacada de la integral cambiando el poolish por levain (como la masa madre de la blanca): pendiente de probar.',
      ],
    );

  // ---- Comprobación, con los totales sin redondear ----
  const loafCheck = (key: DoughKey, count: number, recipe: Line[]) => {
    const pre =
      key === 'masa-madre' || key === 'masa-madre-integral'
        ? { flour: (l * count) / 2, water: (l * count) / 2, name: 'levain' }
        : {
            flour: POOLISH.flour * count,
            water: POOLISH.water * count,
            name: 'poolish',
          };
    const ylla = exact(recipe, count, 'ylla');
    const w200 = exact(recipe, count, 'w200');
    const t150 = exact(recipe, count, 't150');
    const agua = exact(recipe, count, 'agua');
    const flour = pre.flour + ylla + w200 + t150;
    const water = pre.water + agua;
    const mass = recipe.reduce((a, x) => a + x.perLoaf, 0) * count;
    checks.push({
      key,
      title: doughTitles[key],
      n: count,
      flour,
      water,
      flourCalc: `${fmt(pre.flour)} del ${pre.name} + ${fmt(ylla)} Ylla + ${fmt(w200)} W200 + ${fmt(t150)} T150`,
      waterCalc: `${fmt(pre.water)} del ${pre.name} + ${fmt(agua)} de la masa`,
      hydration: (water / flour) * 100,
      hydrationRange: [74.0, 74.2],
      mass,
      perLoaf: mass / count,
      expectedFlour: 575 * count,
      ok: false,
    });
  };
  if (nBlanca) loafCheck('blanca', nBlanca, doughBlanca);
  if (nIntegral) loafCheck('integral', nIntegral, doughIntegral);
  if (nLeche) {
    // Agua efectiva: leche × 0,87, huevo × 0,75, mantequilla × 0,16.
    const pre = LECHE_POOLISH.weight * nLeche;
    const ylla = exact(doughLeche, nLeche, 'ylla');
    const leche = exact(doughLeche, nLeche, 'leche') * 0.87;
    const huevo = exact(doughLeche, nLeche, 'huevo') * 0.75;
    const mant = exact(doughLeche, nLeche, 'mantequilla') * 0.16;
    const flour = pre / 2 + ylla;
    const water = pre / 2 + leche + huevo + mant;
    const mass = doughLeche.reduce((a, x) => a + x.perLoaf, 0) * nLeche;
    checks.push({
      key: 'leche',
      title: doughTitles.leche,
      n: nLeche,
      flour,
      water,
      flourCalc: `${fmt(pre / 2)} del poolish + ${fmt(ylla)} Ylla`,
      waterCalc: `agua efectiva: ${fmt(pre / 2)} del poolish + ${fmt(leche)} de la leche (× 0,87) + ${fmt(huevo)} del huevo (× 0,75) + ${fmt(mant)} de la mantequilla (× 0,16)`,
      hydration: (water / flour) * 100,
      hydrationRange: [63.9, 64.0],
      mass,
      perLoaf: mass / nLeche,
      expectedFlour: 460 * nLeche,
      ok: false,
    });
  }
  if (nMasaMadre) loafCheck('masa-madre', nMasaMadre, doughMasaMadre(l));
  if (nMasaMadreInt)
    loafCheck('masa-madre-integral', nMasaMadreInt, doughMasaMadreIntegral(l));

  for (const c of checks) {
    const [lo, hi] = c.hydrationRange;
    c.ok = checkOk(c);
    if (!c.ok)
      warnings.unshift(
        `NO CUADRA · ${c.title}: harina ${fmt(c.flour)} g (debería ser ${fmt(c.expectedFlour)} g) e hidratación ${pct(c.hydration)} (debería estar entre ${fmt(lo)} y ${fmt(hi)} %).`,
      );
  }

  // ---- Toppings y despensa ----
  const sum = (items: { ingredient: Ingredient; total: number }[]) => {
    const totals = new Map<Ingredient, number>();
    for (const i of items)
      totals.set(i.ingredient, (totals.get(i.ingredient) || 0) + i.total);
    return totals;
  };
  const order = Object.keys(ingredientNames) as Ingredient[];
  const toppingTotals = sum(
    doughs.flatMap((d) => d.flavors.flatMap((f) => f.toppings)),
  );
  const toppings: Amount[] = [...toppingTotals]
    .sort((a, b) => order.indexOf(a[0]) - order.indexOf(b[0]))
    .map(([ingredient, total]) => ({
      ingredient,
      label: ingredientNames[ingredient],
      perLoaf: 0,
      total: round(total, ingredient),
    }));
  const hoy = sum(tonight.flatMap((p) => p.lines));
  const manana = sum([
    ...doughs
      .flatMap((d) => d.lines)
      .filter((x) => !prefermentos.includes(x.ingredient)),
    ...toppings,
    ...(nLeche
      ? [
          {
            ingredient: 'mantequillaPintar' as Ingredient,
            total: LECHE_PAINT_BUTTER * nLeche,
          },
        ]
      : []),
  ]);
  const pantry: PantryRow[] = order
    .filter((i) => hoy.has(i) || manana.has(i))
    .map((i) => ({
      ingredient: i,
      label: ingredientNames[i],
      tonight: round(hoy.get(i) || 0, i),
      tomorrow: round(manana.get(i) || 0, i),
    }));

  // ---- Hornadas y avisos ----
  const loaves = nBlanca + nIntegral + nC;
  const bakes = {
    loaves,
    perBake: 6,
    rounds: Math.ceil(loaves / 6),
    leche: nLeche,
  };
  if (nLeche > 2)
    warnings.push(
      `Pan de leche × ${nLeche}: con más de 2 panes la receta no está probada. Vigila la masa y el horno.`,
    );
  if (nFilledWhite + nFilledInt + nFilledMM)
    warnings.push(
      'Los rellenos son una propuesta pendiente de probar: apunta cómo quedan.',
    );
  for (const u of unknown)
    warnings.push(
      `Pan no reconocido: «${u.name}» × ${u.n}. No está en la carta ni se calcula.`,
    );

  // «Integral 60 %» (B) y «Masa madre» (C) ya dicen su masa en el título.
  const counted = (Object.keys(recipeTitles) as RecipeKey[]).flatMap((k) => [
    ...(n[k] ? [{ key: k, n: n[k]!, integral: false, sourdough: false }] : []),
    ...(nInt[k]
      ? [{ key: k, n: nInt[k]!, integral: k !== 'B', sourdough: false }]
      : []),
    ...(nMM[k]
      ? [{ key: k, n: nMM[k]!, integral: false, sourdough: k !== 'C' }]
      : []),
    ...(nMMInt[k]
      ? [{ key: k, n: nMMInt[k]!, integral: k !== 'B', sourdough: true }]
      : []),
  ]);
  return {
    settings,
    counts: counted,
    uncalculated,
    unknown,
    poolish,
    tonight,
    doughs,
    toppings,
    pantry,
    checks,
    bakes,
    warnings,
    ok: checks.every((c) => c.ok),
  };
}

// Lo que añadiría un pedido dudoso si se acabara sumando.
export function extraFor(
  counts: Record<string, number>,
  settings: Settings = defaultSettings,
) {
  const s = computeSheet(counts, {}, settings);
  const out: string[] = [];
  if (s.poolish.n)
    out.push(
      `+${fmt(s.poolish.flour + s.poolish.water)} g de poolish (${fmt(s.poolish.flour)} Ylla + ${fmt(s.poolish.water)} agua + ${fmt(round(s.poolish.yeast, 'levadura'), 2)} g de levadura)`,
    );
  const lp = s.tonight.find((p) => p.id === 'poolish-leche');
  if (lp)
    out.push(
      `+${fmt(lp.lines[0]!.total + lp.lines[1]!.total)} g de poolish de leche`,
    );
  const mmLoaves = s.doughs
    .filter((d) => d.key === 'masa-madre' || d.key === 'masa-madre-integral')
    .reduce((a, d) => a + d.n, 0);
  if (mmLoaves)
    out.push(`+${fmt(s.settings.levainPerLoaf * mmLoaves)} g de levain`);
  for (const d of s.doughs) {
    const top = d.flavors.reduce(
      (a, f) => a + f.toppings.reduce((b, t) => b + t.total, 0),
      0,
    );
    out.push(
      `+${fmt(d.mass)} g de ${d.title.toLowerCase()}${top ? ` y ${fmt(top)} g de relleno` : ''}`,
    );
  }
  if (s.bakes.loaves)
    out.push(
      `+${s.bakes.loaves} ${s.bakes.loaves === 1 ? 'hogaza' : 'hogazas'} en el Rofco`,
    );
  for (const u of [...s.uncalculated, ...s.unknown])
    out.push(`${u.n} × ${u.name} sin calcular`);
  return out;
}

// Panes que se calculan (blanca, integral, masa madre, rellenos y leche).
export const loavesIn = (sheet: Sheet) =>
  sheet.counts.reduce((a, c) => a + c.n, 0);
export const groupCounts = (sheet: Sheet) => {
  const get = (k: RecipeKey) =>
    sheet.counts.filter((c) => c.key === k).reduce((a, c) => a + c.n, 0);
  return {
    A: get('A'),
    B: get('B'),
    C: get('C'),
    relleno: fillingKeys.reduce((a, k) => a + get(k), 0),
    leche: get('leche'),
  };
};
