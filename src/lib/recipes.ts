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
// Todo escala de forma lineal: se multiplica por N (y por la merma) con los
// valores exactos y se redondea solo al final (gramos enteros, la mitad hacia
// arriba; levadura con 2 decimales). Nada de cifras inventadas: un producto
// sin receta sale aparte, sin calcular.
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

// ---- Parámetros de las masas (17 dic 2026) ----------------------------------
// Todos aquí; el resto del cálculo sale de estos valores.

// Parte de la harina de cada pan de blanca e integral que va como poolish
// (100 % de hidratación, harina Ylla).
export const POOLISH_PCT = 0.3;
// Poolish de la noche: 180 g de Ylla + 180 g de agua por pan (172,5 g de la
// receta + ~4 % por lo que se queda pegado en el bote).
export const POOLISH_BATCH_G_PER_LOAF = 180;
// Levadura fresca del poolish, en % de su harina.
export const POOLISH_YEAST_PCT = 0.375;
// Merma: multiplica cada ingrediente de las masas de poolish y de masa madre.
export const LOSS_FACTOR = 1.015;
export const MAX_LOSS_FACTOR = 1.02;
// Refresco del levain: masa madre madura : T80 : agua.
export const LEVAIN_RATIO: readonly [number, number, number] = [1, 2, 2];
// El levain se hace un 7 % más grande de lo que pide la receta.
export const LEVAIN_MARGIN = 1.07;
// Por pan, contando la harina y el agua del prefermento: 1.013 g de masa.
const FLOUR = 575;
const WATER = 426;
const SALT = 12;
const W200_BLANCA = 115;
const T150_BLANCA = 86;
const T150_INTEGRAL = 345; // 60 % de 575
// Hidratación de la receta (74,09 %) y lo que puede moverse por el redondeo.
const HYDRATION = Math.round((WATER / FLOUR) * 10000) / 100;
const HYDRATION_TOLERANCE = 0.1;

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

const BASE_LOAF = FLOUR + WATER + SALT;
// Receta exacta por pan, antes de la merma. Con el 30 %: poolish 345
// (172,5 de Ylla + 172,5 de agua).
// Blanca: Ylla 201,5 · W200 115 · T150 86 · agua 253,5 · sal 12.
const doughBlanca = (pct: number): Line[] => [
  { ingredient: 'poolish', perLoaf: 2 * pct * FLOUR },
  {
    ingredient: 'ylla',
    perLoaf: FLOUR - pct * FLOUR - W200_BLANCA - T150_BLANCA,
  },
  { ingredient: 'w200', perLoaf: W200_BLANCA },
  { ingredient: 't150', perLoaf: T150_BLANCA },
  { ingredient: 'agua', perLoaf: WATER - pct * FLOUR },
  { ingredient: 'sal', perLoaf: SALT },
];
// Integral 60 %: sin Ylla (aparte de la del poolish); la W200 completa la
// harina. Con el 30 %: W200 57,5 · T150 345 · agua 253,5 · sal 12.
const doughIntegral = (pct: number): Line[] => [
  { ingredient: 'poolish', perLoaf: 2 * pct * FLOUR },
  { ingredient: 'w200', perLoaf: FLOUR - pct * FLOUR - T150_INTEGRAL },
  { ingredient: 't150', perLoaf: T150_INTEGRAL },
  { ingredient: 'agua', perLoaf: WATER - pct * FLOUR },
  { ingredient: 'sal', perLoaf: SALT },
];
// La integral solo se puede hacer si el poolish y la T150 caben en 575 g.
const integralFits = (pct: number) => pct * FLOUR + T150_INTEGRAL <= FLOUR;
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
// Integral 60 % con masa madre: la integral con el poolish de 100 g de Ylla
// (receta anterior al 30 %) y el levain en su lugar. Con 120 g: Ylla 90 y
// agua 366.
const doughMasaMadreIntegral = (l: number): Line[] => [
  { ingredient: 'levain', perLoaf: l },
  { ingredient: 'ylla', perLoaf: 150 - l / 2 },
  { ingredient: 'w200', perLoaf: 80 },
  { ingredient: 't150', perLoaf: 345 },
  { ingredient: 'agua', perLoaf: 426 - l / 2 },
  { ingredient: 'sal', perLoaf: 12 },
];
// Pan de leche (sin merma ni cambios). Su poolish (110 + 110 g por pan +
// 0,375 % de levadura) va en su propio bote; en la masa se ponen los 194 g de
// la receta, no lo que salga.
const LECHE_POOLISH = { flour: 110, water: 110, yeastPct: 0.375, weight: 194 };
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
// Rellenos por pan (17 dic 2026): propuesta pendiente de probar.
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
    { ingredient: 'pasas', perLoaf: 35 },
    { ingredient: 'arandanos', perLoaf: 35 },
    { ingredient: 'pistachos', perLoaf: 35 },
  ],
  chocolate: [{ ingredient: 'chocolate', perLoaf: 50 }],
};

// ---- Parámetros ------------------------------------------------------------

export type Settings = {
  // Levain (T80 al 100 %) por pan de masa madre.
  levainPerLoaf: number;
  // Refresco del levain: masa madre madura : T80 : agua.
  levainRatio: readonly [number, number, number];
  // Parte de la harina de cada pan que va como poolish.
  poolishPct: number;
  // Ylla (y agua) por pan al preparar el poolish de la noche.
  poolishBatchPerLoaf: number;
  // Levadura fresca del poolish grande, en % de su harina.
  poolishYeastPct: number;
  // Merma de las masas de poolish y de masa madre (1,015 = +1,5 %).
  lossFactor: number;
  // Botes del poolish grande, en litros.
  jars: number[];
  fillings: Record<FillingKey, Line[]>;
};
export const defaultSettings: Settings = {
  levainPerLoaf: 120,
  levainRatio: LEVAIN_RATIO,
  poolishPct: POOLISH_PCT,
  poolishBatchPerLoaf: POOLISH_BATCH_G_PER_LOAF,
  poolishYeastPct: POOLISH_YEAST_PCT,
  lossFactor: LOSS_FACTOR,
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

// AMASADO_LEVAIN_G, AMASADO_LEVAIN_RATIO («1:2:2»), AMASADO_MERMA (1,015),
// AMASADO_LEVADURA_PCT, AMASADO_BOTES y AMASADO_RELLENOS
// (JSON: {"olivas_romero":{"aceitunas":70}}). Un valor fuera de rango no se
// usa: se avisa en el email y se calcula con el de por defecto. La merma es
// la excepción: por encima de 1,02 la hoja no se calcula (computeSheet lanza
// un error).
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
  if (env.AMASADO_LEVAIN_RATIO?.trim()) {
    const parts = env.AMASADO_LEVAIN_RATIO.split(':').map(toNumber);
    if (parts.length === 3 && parts.every((x) => x > 0 && x <= 10))
      settings.levainRatio = parts as [number, number, number];
    else
      warnings.push(
        `AMASADO_LEVAIN_RATIO="${env.AMASADO_LEVAIN_RATIO}" no es válido (p. ej. «1:2:2»): se usa ${defaultSettings.levainRatio.join(':')}.`,
      );
  }
  if (env.AMASADO_MERMA?.trim()) {
    const loss = toNumber(env.AMASADO_MERMA);
    if (loss >= 1) settings.lossFactor = loss;
    else
      warnings.push(
        `AMASADO_MERMA="${env.AMASADO_MERMA}" no es válido (1–${fmt(MAX_LOSS_FACTOR, 3)}): se usa ${fmt(defaultSettings.lossFactor, 3)}.`,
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
  // Receta (con merma) sin redondear: es lo que decide si cuadra.
  flour: number;
  water: number;
  hydration: number;
  hydrationRange: [number, number];
  expectedFlour: number;
  // Lo que se pesa (gramos ya redondeados).
  weighedFlour: number;
  weighedWater: number;
  weighedHydration: number;
  // La hidratación de lo que se pesa, dentro de ±0,1 % de la receta.
  roundingOk: boolean;
  flourCalc: string;
  waterCalc: string;
  mass: number;
  perLoaf: number;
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
  // Lo que añade la merma: masa (con merma − receta exacta) y su harina más
  // la Ylla de más del poolish de la noche.
  loss: { factor: number; dough: number; flour: number };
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
const pctText = (x: number) => `${fmt(x, 2)} %`;

const scaleLines = (lines: Line[], n: number, factor = 1): Amount[] =>
  lines.map((l) => ({
    ingredient: l.ingredient,
    label: ingredientNames[l.ingredient],
    perLoaf: l.perLoaf,
    total: round(l.perLoaf * n * factor, l.ingredient),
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
// Un bote se llena como mucho al 40 % de su capacidad.
const jarLimit = (litres: number) => litres * 1000 * 0.4;

// El poolish grande va en un solo bote, el más pequeño en el que cabe; solo
// si no cabe en ninguno se reparte entre todos.
export function chooseJars(total: number, jars: number[]) {
  const one = [...jars]
    .sort((a, b) => a - b)
    .find((litres) => total <= jarLimit(litres) + 1e-9);
  return one !== undefined
    ? [{ litres: one, mass: total }]
    : splitJars(total, jars);
}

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
  const loss = settings.lossFactor;
  if (!(loss >= 1) || loss > MAX_LOSS_FACTOR + 1e-12)
    throw new Error(
      `La merma (LOSS_FACTOR) es ${loss}: tiene que estar entre 1 y ${MAX_LOSS_FACTOR}. No se calcula la hoja.`,
    );
  const pct = settings.poolishPct;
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
  // Lo que se pesa mañana de poolish en cada masa (con merma).
  const poolishUse = (count: number) => round(2 * pct * FLOUR * count * loss);
  const batch = settings.poolishBatchPerLoaf;
  const poolish = {
    n: nPoolish,
    flour: batch * nPoolish,
    water: batch * nPoolish,
    yeast: (batch * nPoolish * settings.poolishYeastPct) / 100,
  };
  if (nPoolish) {
    const jars = chooseJars(
      poolish.flour + poolish.water,
      settings.jars,
    ).filter((j) => j.mass > 0);
    let yeastLeft = round(poolish.yeast, 'levadura');
    const slower = round((poolish.flour * 0.4) / 100, 'levadura');
    const breads = listing(
      [
        nBlanca ? `masa blanca (${nBlanca})` : '',
        nIntegral ? `masa integral (${nIntegral})` : '',
      ].filter(Boolean),
    );
    const limits = [...settings.jars]
      .sort((a, b) => a - b)
      .map((j) => `${fmt(jarLimit(j))} g en el de ${fmt(j)} L`);
    jars.forEach((jar, i) => {
      const flour = jar.mass / 2;
      const yeast =
        i === jars.length - 1
          ? yeastLeft
          : round((flour * settings.poolishYeastPct) / 100, 'levadura');
      yeastLeft = round(yeastLeft - yeast, 'levadura');
      const limit = jarLimit(jar.litres);
      if (jar.mass > limit)
        warnings.push(
          `El bote de ${fmt(jar.litres)} L lleva ${fmt(jar.mass)} g de poolish: pasa del 40 % de su capacidad (${fmt(limit)} g) y puede desbordarse. Usa un bote más o uno más grande.`,
        );
      tonight.push({
        id: `poolish-${i + 1}`,
        title:
          jars.length === 1
            ? `Poolish · bote de ${fmt(jar.litres)} L · ${fmt(jar.mass)} g`
            : `Poolish · bote ${i + 1} de ${jars.length} (${fmt(jar.litres)} L) · ${fmt(jar.mass)} g`,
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
                `Poolish del ${fmt(pct * 100)} % por pan: apunta cómo sale la miga y la corteza.`,
                `Poolish de ${breads}: ${fmt(poolish.flour + poolish.water)} g en total (${fmt(batch)} g de Ylla + ${fmt(batch)} g de agua por pan; levadura al ${fmt(settings.poolishYeastPct, 3)} % de la harina). ${jars.length === 1 ? `Un solo bote; solo se reparte en dos si pasa del 40 % de su capacidad (${listing(limits)}).` : `No cabe en un bote sin pasar del 40 % de su capacidad (${listing(limits)}): repartido entre los botes según su capacidad.`} Marca el nivel con una goma.`,
                `Disuelve la levadura en parte del agua. Hacia las 21:00–22:00; reposa ~11,5–12 h fuera de la nevera (~18 °C).${settings.poolishYeastPct === 0.375 ? ` Si solo va a reposar ~10,5 h, pon el 0,4 %: ${yeastText(slower)} en total.` : ''}`,
                `Mañana pesas ${listing(
                  [
                    nBlanca
                      ? `${fmt(poolishUse(nBlanca))} g para la blanca`
                      : '',
                    nIntegral
                      ? `${fmt(poolishUse(nIntegral))} g para la integral`
                      : '',
                  ].filter(Boolean),
                )} (${fmt(2 * pct * FLOUR)} g por pan + merma).`,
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
        `Aparte del grande, en su propio bote: ${fmt(LECHE_POOLISH.flour)} g de Ylla + ${fmt(LECHE_POOLISH.water)} g de agua por pan y levadura al ${fmt(LECHE_POOLISH.yeastPct, 3)} %. Hacia las 22:00; reposa ~12 h a ~18 °C. Mañana pesas ${fmt(LECHE_POOLISH.weight * nLeche)} g (${fmt(LECHE_POOLISH.weight)} g por pan), lo que diga la receta, no lo que salga.`,
      ],
    });
  }

  // Levain: lo de la receta + 7 %, refrescado según LEVAIN_RATIO (T80).
  if (nC) {
    const made = round(l * nC * LEVAIN_MARGIN);
    const use = round(l * nC * loss);
    const ratio = settings.levainRatio;
    const parts = ratio.reduce((a, x) => a + x, 0);
    const seed = round((made * ratio[0]) / parts);
    const t80 = round((made * ratio[1]) / parts);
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
        { label: ingredientNames.t80, ingredient: 't80', total: t80 },
        {
          label: ingredientNames.agua,
          ingredient: 'agua',
          total: made - seed - t80,
        },
      ],
      notes: [
        `Refresco ${ratio.map((x) => fmt(x)).join(' : ')} (masa madre : T80 : agua): ${fmt(made)} g = ${fmt(seed)} + ${fmt(t80)} + ${fmt(made - seed - t80)} g (${fmt(l)} g por pan + ${fmt((LEVAIN_MARGIN - 1) * 100)} %). Mañana usas ${fmt(use)} g (${fmt(l)} g por pan + merma).`,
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
    const lines = scaleLines(recipe, count, loss);
    doughs.push({
      key,
      title: doughTitles[key],
      n: count,
      lines,
      mass: lines.reduce((a, x) => a + x.total, 0),
      notes: [
        `Cantidades con ${fmt((loss - 1) * 100)} % de merma; pesa y divide ${fmt(BASE_LOAF)} g por pan.`,
        ...extraNotes,
        flavors.length > 1
          ? `Una sola masa para ${listing(flavors.map((f) => `${f.title} (${f.n})`))}. Se divide en el tercer pliegue: mira el reparto por sabor.`
          : `${flavors[0]!.title} (${flavors[0]!.n}).`,
      ],
      flavors,
    });
  };
  // Ninguna masa con un ingrediente negativo; la integral, con su aviso.
  let blocked = false;
  const usable = (title: string, recipe: Line[]) => {
    const bad = recipe.filter((x) => x.perLoaf < 0);
    if (bad.length) {
      blocked = true;
      warnings.unshift(
        `NO CUADRA · ${title}: ${bad.map((x) => `${ingredientNames[x.ingredient]} ${fmt(x.perLoaf)} g`).join(', ')} por pan con POOLISH_PCT = ${fmt(pct, 3)}. No se calcula.`,
      );
    }
    return !bad.length;
  };
  if (nBlanca && usable(doughTitles.blanca, doughBlanca(pct)))
    makeDough('blanca', nBlanca, doughBlanca(pct), 'A', n);
  if (nIntegral) {
    if (!integralFits(pct)) {
      blocked = true;
      warnings.unshift(
        `NO CUADRA · ${doughTitles.integral}: el poolish (${fmt(pct * FLOUR)} g de harina por pan) más la T150 (${fmt(T150_INTEGRAL)} g) pasan de ${fmt(FLOUR)} g y la W200 saldría negativa. No se calcula.`,
      );
    } else if (usable(doughTitles.integral, doughIntegral(pct)))
      makeDough('integral', nIntegral, doughIntegral(pct), 'B', nInt);
  }

  if (nLeche) {
    const lines = scaleLines(doughLeche, nLeche);
    doughs.push({
      key: 'leche',
      title: doughTitles.leche,
      n: nLeche,
      lines,
      mass: lines.reduce((a, x) => a + x.total, 0),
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

  // ---- Comprobación ----
  // Cuadra (o no) con la receta con merma sin redondear: 575 g de harina por
  // pan × merma y 74,09 %. Además, la hidratación de lo que se pesa (gramos
  // redondeados) tiene que quedar a ±0,1 % de la receta.
  const hydrationOf = (water: number, flour: number) => (water / flour) * 100;
  const roundingOk = (h: number) =>
    Math.abs(Math.round(h * 100) / 100 - HYDRATION) <=
    HYDRATION_TOLERANCE + 1e-9;
  const loafCheck = (key: DoughKey, count: number, recipe: Line[]) => {
    const dough = doughs.find((d) => d.key === key);
    if (!dough) return;
    const mm = key === 'masa-madre' || key === 'masa-madre-integral';
    const preName = mm ? 'levain' : 'poolish';
    const preExact = exact(recipe, count, mm ? 'levain' : 'poolish') * loss;
    const flour =
      preExact / 2 +
      (exact(recipe, count, 'ylla') +
        exact(recipe, count, 'w200') +
        exact(recipe, count, 't150')) *
        loss;
    const water = preExact / 2 + exact(recipe, count, 'agua') * loss;
    const g = (i: Ingredient) =>
      dough.lines
        .filter((x) => x.ingredient === i)
        .reduce((a, x) => a + x.total, 0);
    const pre = g(mm ? 'levain' : 'poolish') / 2;
    const weighedFlour = pre + g('ylla') + g('w200') + g('t150');
    const weighedWater = pre + g('agua');
    const weighedHydration = hydrationOf(weighedWater, weighedFlour);
    checks.push({
      key,
      title: doughTitles[key],
      n: count,
      flour,
      water,
      hydration: hydrationOf(water, flour),
      hydrationRange: [74.0, 74.2],
      expectedFlour: FLOUR * count * loss,
      weighedFlour,
      weighedWater,
      weighedHydration,
      roundingOk: roundingOk(weighedHydration),
      flourCalc: `${fmt(pre)} del ${preName} + ${fmt(g('ylla'))} Ylla + ${fmt(g('w200'))} W200 + ${fmt(g('t150'))} T150 = ${fmt(weighedFlour)}`,
      waterCalc: `${fmt(pre)} del ${preName} + ${fmt(g('agua'))} de la masa = ${fmt(weighedWater)}`,
      mass: dough.mass,
      perLoaf: dough.mass / count,
      ok: false,
    });
  };
  if (nBlanca) loafCheck('blanca', nBlanca, doughBlanca(pct));
  if (nIntegral) loafCheck('integral', nIntegral, doughIntegral(pct));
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
      hydration: hydrationOf(water, flour),
      hydrationRange: [63.9, 64.0],
      expectedFlour: 460 * nLeche,
      weighedFlour: flour,
      weighedWater: water,
      weighedHydration: hydrationOf(water, flour),
      roundingOk: true,
      flourCalc: `${fmt(pre / 2)} del poolish + ${fmt(ylla)} Ylla`,
      waterCalc: `agua efectiva: ${fmt(pre / 2)} del poolish + ${fmt(leche)} de la leche (× 0,87) + ${fmt(huevo)} del huevo (× 0,75) + ${fmt(mant)} de la mantequilla (× 0,16)`,
      mass,
      perLoaf: mass / nLeche,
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
        `NO CUADRA · ${c.title}: harina ${fmt(c.flour)} g (debería ser ${fmt(c.expectedFlour)} g) e hidratación ${pctText(c.hydration)} (debería estar entre ${fmt(lo)} y ${fmt(hi)} %).`,
      );
    else if (!c.roundingOk)
      warnings.push(
        `Redondeo · ${c.title} × ${c.n}: lo que pesas da ${pctText(c.weighedHydration)} (${fmt(c.weighedWater)} g de agua ÷ ${fmt(c.weighedFlour)} g de harina); la receta, ${pctText(HYDRATION)}. Se sale del ±${fmt(HYDRATION_TOLERANCE)} % solo por pesar en gramos enteros.`,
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

  // ---- Margen por merma ----
  const lossDoughs = doughs.filter((d) => d.key !== 'leche');
  const lossDough = lossDoughs.reduce(
    (a, d) => a + d.mass - BASE_LOAF * d.n,
    0,
  );
  const lossSummary = {
    factor: loss,
    dough: lossDough,
    flour: round(
      (lossDough * FLOUR) / BASE_LOAF + (batch - pct * FLOUR) * nPoolish,
    ),
  };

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
    loss: lossSummary,
    bakes,
    warnings,
    ok: !blocked && checks.every((c) => c.ok),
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
  const levain = s.tonight.find((p) => p.id === 'levain');
  if (levain)
    out.push(
      `+${fmt(levain.lines.reduce((a, x) => a + x.total, 0))} g de levain`,
    );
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
