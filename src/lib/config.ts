import type { BakeState } from './domain';
import type { Lang } from './messages';
export const WEEKLY_LOAF_PRICE_CENTS = 500;
// Two more breads on the menu. All three share the bake's capacity (the
// oven holds loaves, whatever the dough): bakes.capacity counts every loaf.
export const SOURDOUGH_PRICE_CENTS = 600;
export const WHOLEGRAIN_PRICE_CENTS = 500;
// Panes con relleno (sobre la misma masa, 1,22 € de coste base) y pan de
// leche. Precio en céntimos; entre paréntesis, coste total de ingredientes y
// su peso sobre el precio. También comparten el horno: cuentan como hogazas.
// El id es el del producto, el del campo del formulario y el de la foto.
// Masa madre en vez de poolish: el Integral 60 % y los panes de aceitunas y
// de nueces (en masa blanca o integral) se pueden pedir con masa madre, por
// este suplemento sobre el precio del mismo pan con poolish.
export const SOURDOUGH_SURCHARGE_CENTS = 100;
// Pa de coca: pieza suelta (~300 g) o pack de 2. Precios propuestos,
// pendientes de confirmar: se cambian solo aquí.
export const COCA_PIECE_PRICE_CENTS = 250;
export const COCA_PACK_PRICE_CENTS = 450;
export const extraBreads = [
  { id: 'kalamata', price: 650 }, // Kalamata + romero (1,74 €, 27 %)
  { id: 'nueces', price: 700 }, // Nueces (1,97 €, 28 %)
  { id: 'nueces-naranja', price: 700 }, // Nueces + naranja (2,02 €, 29 %)
  { id: 'chocolate', price: 800 }, // Chocolate (2,51 €, 31 %)
  { id: 'pasas-pistachos', price: 900 }, // Pasas + arándanos + pistachos (3,03 €, 34 %)
  { id: 'pan-de-leche', price: 850 }, // Pan de leche, 981 g de masa (30 %)
  { id: 'pa_de_coca', price: COCA_PIECE_PRICE_CENTS }, // Pieza, ~300 g
  { id: 'pa_de_coca_pack', price: COCA_PACK_PRICE_CENTS }, // Pack de 2 piezas
  // Los cinco panes con relleno también sobre la masa integral (la del
  // Integral 60 %), al mismo precio: el cliente elige blanca o integral.
  { id: 'kalamata-integral', price: 650 },
  { id: 'nueces-integral', price: 700 },
  { id: 'nueces-naranja-integral', price: 700 },
  { id: 'chocolate-integral', price: 800 },
  { id: 'pasas-pistachos-integral', price: 900 },
  // Con masa madre (id + «-masa-madre»): el mismo pan, 1 € más.
  {
    id: 'integral-masa-madre',
    price: WHOLEGRAIN_PRICE_CENTS + SOURDOUGH_SURCHARGE_CENTS,
  },
  { id: 'kalamata-masa-madre', price: 650 + SOURDOUGH_SURCHARGE_CENTS },
  {
    id: 'kalamata-integral-masa-madre',
    price: 650 + SOURDOUGH_SURCHARGE_CENTS,
  },
  { id: 'nueces-masa-madre', price: 700 + SOURDOUGH_SURCHARGE_CENTS },
  { id: 'nueces-integral-masa-madre', price: 700 + SOURDOUGH_SURCHARGE_CENTS },
] as const;
export type ExtraBreadId = (typeof extraBreads)[number]['id'];
export const extraBreadIds = extraBreads.map((b) => b.id);
// Panes con relleno: masa blanca (su id) o integral (id + «-integral»).
export const filledBreadIds = [
  'kalamata',
  'nueces',
  'nueces-naranja',
  'chocolate',
  'pasas-pistachos',
] as const;
export type FilledBreadId = (typeof filledBreadIds)[number];
export type IntegralBreadId = `${FilledBreadId}-integral`;
// Las versiones con masa madre: id del pan con poolish + «-masa-madre».
export type SourdoughVariantId = Extract<ExtraBreadId, `${string}-masa-madre`>;
export const isSourdoughVariant = (id: string): id is SourdoughVariantId =>
  id.endsWith('-masa-madre') && id !== 'masa-madre';
// El pan con poolish de una versión con masa madre (o el mismo id).
export const poolishOf = (id: string) =>
  isSourdoughVariant(id) ? id.slice(0, -'-masa-madre'.length) : id;
// La versión con masa madre de un pan, si la tiene.
export const sourdoughOf = (id: string): SourdoughVariantId | null =>
  (extraBreads as readonly { id: string }[]).some(
    (b) => b.id === `${id}-masa-madre`,
  )
    ? (`${id}-masa-madre` as SourdoughVariantId)
    : null;
// El pack de 2 del pa de coca: va dentro de la tarjeta de la pieza.
export type PackId = Extract<ExtraBreadId, `${string}_pack`>;
export const isPack = (id: string): id is PackId => id.endsWith('_pack');
// Cada pan de la carta (las variantes integral, con masa madre y en pack van
// dentro de su tarjeta).
export type BaseExtraId = Exclude<
  ExtraBreadId,
  IntegralBreadId | SourdoughVariantId | PackId
>;
export const isIntegral = (id: string): id is IntegralBreadId =>
  id.endsWith('-integral');
export const integralOf = (id: string): IntegralBreadId | null =>
  (filledBreadIds as readonly string[]).includes(id)
    ? (`${id}-integral` as IntegralBreadId)
    : null;
export const baseOf = (id: string) => id.replace(/-integral$/, '');
export const baseExtraIds = extraBreadIds.filter(
  (id): id is BaseExtraId =>
    !isIntegral(id) && !isSourdoughVariant(id) && !isPack(id),
);
const extraPrice = (id: ExtraBreadId) =>
  extraBreads.find((b) => b.id === id)!.price;
// Every product that takes a loaf's room in the oven (bakes.capacity).
export const breadIds = [
  'clasica',
  'masa-madre',
  'integral',
  ...extraBreadIds,
] as string[];
// Pa de coca ferments outside the fridge, with no banneton: it is not in the
// bake's capacity (bakes.capacity, the bannetons), only in the oven's total.
export const cocaIds = ['pa_de_coca', 'pa_de_coca_pack'];
export const bannetonIds = breadIds.filter((id) => !cocaIds.includes(id));
// Pieces of pa de coca in a line: a pack is two.
export const cocaPieces = (product: string, quantity: number) =>
  product === 'pa_de_coca_pack'
    ? quantity * 2
    : product === 'pa_de_coca'
      ? quantity
      : 0;
// Most breads one bake can take, bannetons and pa de coca together.
export const OVEN_MAX_BREADS = 30;
// Most loaves of each bread in one order, and of all breads together.
export const LOAF_MAX_PER_ORDER = 4;
export const BREAD_MAX_PER_ORDER = 6;
// Banana bread (molde de 3 plátanos, ~140 g de harina ecológica, yogur y
// 100 g de pepitas de chocolate). Coste aproximado de ingredientes: 8 € el
// molde entero. Entero a 15 € y mitad a 8 € (la mitad lleva su corte y su
// envoltorio aparte).
export const BANANA_WHOLE_PRICE_CENTS = 1500;
export const BANANA_HALF_PRICE_CENTS = 800;
// Cupo por hornada, contado en mitades: 4 mitades = 2 moldes enteros.
export const BANANA_HALVES_PER_BAKE = 4;
// Bollería por unidades. Croissants y pains au chocolat comparten un cupo de
// piezas por hornada: el reparto entre los dos es libre.
export const CROISSANT_PRICE_CENTS = 220;
export const PAIN_AU_CHOCOLAT_PRICE_CENTS = 250;
export const PASTRY_UNITS_PER_BAKE = 48;
// Máximo de cada pieza en un mismo pedido.
export const PASTRY_MAX_PER_ORDER = 12;
export const brand = {
  name: 'Molla',
  locale: 'es-ES',
  // The town of the Google Business Profile, for the schema and geo tags.
  // Pickup stays in Sant Boi (see pickupPlace).
  town: 'Santa Coloma de Cervelló',
  postalCode: '08690',
  region: 'Baix Llobregat',
  tagline: 'Pan de aquí. Para el miércoles y el sábado.',
  contact: process.env.CONTACT_EMAIL || '',
  // The baker's WhatsApp, public on the site (wa.me links). An env value wins.
  whatsapp: (process.env.WHATSAPP_NUMBER || '34649907912').replace(/\D/g, ''),
  instagram: process.env.INSTAGRAM_URL || '',
  // Only a WhatsApp channel link is accepted: it is shown to every visitor.
  whatsappChannel: /^https:\/\/(www\.)?whatsapp\.com\/channel\/[\w-]+$/.test(
    process.env.WHATSAPP_CHANNEL_URL || '',
  )
    ? process.env.WHATSAPP_CHANNEL_URL!
    : '',
  // Public Google Business Profile link (Maps listing), for `sameAs`.
  googleProfile: /^https:\/\//.test(process.env.GOOGLE_PROFILE_URL || '')
    ? process.env.GOOGLE_PROFILE_URL!
    : '',
  // Where pickup orders are collected: change it only here.
  pickupPlace: {
    es: 'delante del Mercat de la Muntanyeta',
    ca: 'davant del Mercat de la Muntanyeta',
    en: 'in front of the Mercat de la Muntanyeta',
  },
  pickupLabel: {
    es: 'Delante del Mercat de la Muntanyeta, Sant Boi de Llobregat',
    ca: 'Davant del Mercat de la Muntanyeta, Sant Boi de Llobregat',
    en: 'In front of the Mercat de la Muntanyeta, Sant Boi de Llobregat',
  },
  pickupWindow: process.env.PICKUP_WINDOW || '',
  legalName: process.env.LEGAL_NAME || '',
  legalId: process.env.LEGAL_ID || '',
  legalAddress: process.env.LEGAL_ADDRESS || '',
  site: process.env.PUBLIC_SITE_URL || '',
  googleSiteVerification: process.env.GOOGLE_SITE_VERIFICATION || '',
  bingSiteVerification: process.env.BING_SITE_VERIFICATION || '',
};
// Legal texts come from the environment; the Catalan and English ones fall
// back to Spanish.
// Catalan and English: the published Spanish texts, translated. A `_EN` variable
// overrides them; update these if the Spanish ones change.
const privacyEn: Record<string, string> = {
  PRIVACY_PROVIDERS:
    'Providers: Vercel Inc. (web hosting), Neon Inc. (database, servers in London) and Resend Inc. (email delivery), acting as data processors.',
  PRIVACY_TRANSFERS:
    'Vercel, Neon and Resend are US companies; transfers are covered by the EU-US Data Privacy Framework and the European Commission’s standard contractual clauses.',
  PRIVACY_RETENTION:
    'Order data is kept while the order is being handled and for the applicable legal periods; it is then deleted.',
};
const privacyCa: Record<string, string> = {
  PRIVACY_PROVIDERS:
    'Proveïdors: Vercel Inc. (allotjament web), Neon Inc. (base de dades, servidors a Londres) i Resend Inc. (enviament de correus), que actuen com a encarregats del tractament.',
  PRIVACY_TRANSFERS:
    'Vercel, Neon i Resend són empreses dels Estats Units; les transferències s’emparen en el Marc de Privacitat de Dades UE-EUA i en les clàusules contractuals tipus de la Comissió Europea.',
  PRIVACY_RETENTION:
    'Les dades de les reserves es conserven mentre es gestiona la comanda i durant els terminis legals aplicables; després s’eliminen.',
};
const privacyText = (name: string) => ({
  es: process.env[name] || '',
  ca:
    process.env[`${name}_CA`] ||
    (process.env[name] ? privacyCa[name] : '') ||
    '',
  en:
    process.env[`${name}_EN`] ||
    (process.env[name] ? privacyEn[name] : '') ||
    '',
});
export const privacy = {
  providers: privacyText('PRIVACY_PROVIDERS'),
  retention: privacyText('PRIVACY_RETENTION'),
  transfers: privacyText('PRIVACY_TRANSFERS'),
};
// The "pa fix" voucher: after 3 loaves delivered, the 4th is on the house.
// The baker hands the card with a customer's first order and applies the
// discount by hand; PA_FIX_VOUCHER=false turns the offer off.
// First target: this many loaves a week from pa fix (a fortnightly one counts
// half). /gestio shows the progress.
export const STANDING_GOAL_LOAVES = 10;
// The pa fix plans shown as cards: weekly loaves, halves of banana bread and
// maybe one more bread (its id). Any other mix, with any bread of the menu,
// is "a tu medida" on the sign-up page.
export const standingPlans: {
  id: string;
  quantity: number;
  banana: number;
  extras?: Partial<Record<ExtraBreadId, number>>;
}[] = [
  { id: '1-0', quantity: 1, banana: 0 },
  { id: '2-0', quantity: 2, banana: 0 },
  { id: '1-0-kalamata', quantity: 1, banana: 0, extras: { kalamata: 1 } },
  { id: '1-1', quantity: 1, banana: 1 },
];
export const standingVoucher = {
  active: process.env.PA_FIX_VOUCHER !== 'false',
};
// "Convida un veí": a gift croissant for a friend's first order through a
// customer's invite link, and another for that customer once the friend's
// order is delivered. The baker adds them by hand (they show in /gestio and
// in the "Nueva reserva" email). REFERRAL_GIFT=false turns the programme off.
export const referralGift = {
  active: process.env.REFERRAL_GIFT !== 'false',
  // Most gifts one order of the referrer can carry; the rest wait.
  maxPerOrder: 2,
};
// Google reviews shown on the home page. Update the score, the count, the
// links and the quotes here only. Quotes are verbatim from Google, in the
// language they were written (`lang`): never translate or correct them.
export const googleReviews = {
  // Average out of 5, as Google shows it (formatted per language on the page).
  score: 4.9,
  count: 10,
  profileUrl: 'https://share.google/OwE1uCFKRkCMsFFOa',
  reviewUrl: 'https://g.page/r/CYMY0tZs2YLiEBM/review',
  // Shown one at a time, in this order.
  quotes: [
    {
      text: 'He probado tanto el pan como el banana bread y TOTALMENTE ESPECTACULAR, toda una suerte poder contar con estos productos hoy en día en un mundo tan artificial!!! Mil gracias Victor :)',
      author: 'Carlos M.',
      // Verbatim fragment shown as the headline; `accent` goes orange.
      highlight: 'TOTALMENTE ESPECTACULAR',
      accent: 'ESPECTACULAR',
      lang: 'es',
    },
    {
      text: 'Hacen el pan espectacular, crujiente por fuera y una buena molla por dentro. Muy recomendable!!',
      author: 'David L.',
      highlight: 'crujiente por fuera y una buena molla por dentro',
      accent: 'molla',
      lang: 'es',
    },
    {
      text: 'Un pan increíble, con un sabor espectacular y una textura especial que lo hace único. Se nota la calidad en cada bocado. ¡De esos panes que dan ganas de repetir!',
      author: 'Ramiro R.',
      highlight: 'De esos panes que dan ganas de repetir',
      accent: 'repetir',
      lang: 'es',
    },
    {
      text: 'Muy recomendable! El Banana bread, de otra galaxia! Top top!',
      author: 'Guille M.',
      highlight: 'de otra galaxia',
      accent: 'galaxia',
      lang: 'es',
    },
    {
      text: 'Amé molla. Y obvio ya entra en mis favoritos para repetir. Es demasiado versátil y la compañía perfecta para muchas comidas!! […]',
      author: 'Maria Alejandra A.',
      highlight: 'la compañía perfecta para muchas comidas',
      accent: 'perfecta',
      lang: 'es',
    },
    {
      text: 'A més de ser una persona encantadora, fa un pa bonisssim! I el banana bread i el pain au xocolat estan de muerte 👏🏻 […]',
      author: 'Estel G.',
      highlight: 'fa un pa bonisssim',
      accent: 'bonisssim',
      lang: 'ca',
    },
    {
      text: 'Pa de pagès que ha agradat a tota la familia, gairebé vola en un sol dia tot i ser gran. Cruixent i amb molla consistent i tendre. Entrega molt puntual i correcte. Fàcil i àgil. […]',
      author: 'Laia P.',
      highlight: 'gairebé vola en un sol dia',
      accent: 'vola',
      lang: 'ca',
    },
  ],
} as const;
// Peso del pan cocido: un rango (igual en los tres idiomas) o un peso
// aproximado; null en lo que no se vende al peso (banana bread, bollería).
export type Weight = { min: number; max: number } | { approx: number } | null;
export const products = [
  {
    id: 'clasica',
    name: 'La de cada semana',
    subtitle: 'Hogaza de poolish',
    price: WEEKLY_LOAF_PRICE_CENTS,
    weight: { min: 750, max: 850 } as Weight,
    ingredients: 'Harina de trigo ecológica, agua, sal y levadura.',
    allergens: 'Contiene trigo (gluten).',
    image: 'crumb',
    available: true,
  },
  // Ingredients as given by the baker (src/lib/i18n.ts, `breads`, for the page).
  {
    id: 'masa-madre',
    name: 'Masa madre',
    subtitle: 'Hogaza de masa madre',
    price: SOURDOUGH_PRICE_CENTS,
    weight: { min: 750, max: 850 } as Weight,
    ingredients:
      'Harina de trigo de fuerza, harina integral, masa madre, agua y sal.',
    allergens: 'Contiene trigo (gluten).',
    image: 'loaves',
    // false = temporalmente fuera de carta: se muestra, pero no se puede pedir.
    available: true,
  },
  {
    id: 'integral',
    name: 'Integral 60 %',
    subtitle: 'Hogaza con un 60 % de harina integral',
    price: WHOLEGRAIN_PRICE_CENTS,
    weight: { min: 750, max: 850 } as Weight,
    ingredients:
      'Harina integral, levadura, agua, harina de trigo de fuerza y sal.',
    allergens: 'Contiene trigo (gluten).',
    image: 'loaves',
    available: true,
  },
  // Panes con relleno y pan de leche. Textos de la web en src/lib/i18n.ts
  // (`extraBreads`).
  {
    id: 'kalamata',
    name: 'Aceitunas negras y romero',
    subtitle: 'Hogaza con aceitunas negras y romero',
    price: extraPrice('kalamata'),
    weight: { approx: 800 } as Weight,
    ingredients:
      'Harina de trigo, agua, sal y levadura (poolish), con aceitunas negras y romero.',
    allergens: 'Contiene trigo (gluten).',
    image: 'kalamata',
    available: true,
  },
  {
    id: 'nueces',
    name: 'Nueces',
    subtitle: 'Hogaza con nueces',
    price: extraPrice('nueces'),
    weight: { approx: 800 } as Weight,
    ingredients: 'Harina de trigo, agua, sal y levadura (poolish), con nueces.',
    allergens: 'Contiene trigo (gluten) y frutos de cáscara (nueces).',
    image: 'nueces',
    available: true,
  },
  {
    id: 'nueces-naranja',
    name: 'Nueces y naranja',
    subtitle: 'Hogaza con nueces y naranja',
    price: extraPrice('nueces-naranja'),
    weight: { approx: 800 } as Weight,
    ingredients:
      'Harina de trigo, agua, sal y levadura (poolish), con nueces y naranja.',
    allergens: 'Contiene trigo (gluten) y frutos de cáscara (nueces).',
    image: 'nueces-naranja',
    available: true,
  },
  {
    id: 'chocolate',
    name: 'Chocolate',
    subtitle: 'Hogaza con chocolate',
    price: extraPrice('chocolate'),
    weight: { approx: 800 } as Weight,
    ingredients:
      'Harina de trigo, agua, sal y levadura (poolish), con chocolate.',
    allergens:
      'Contiene trigo (gluten). El chocolate puede contener leche y soja.',
    image: 'chocolate',
    available: true,
  },
  {
    id: 'pasas-pistachos',
    name: 'Pasas, arándanos y pistachos',
    subtitle: 'Hogaza con pasas, arándanos y pistachos',
    price: extraPrice('pasas-pistachos'),
    weight: { approx: 800 } as Weight,
    ingredients:
      'Harina de trigo, agua, sal y levadura (poolish), con pasas, arándanos y pistachos.',
    allergens: 'Contiene trigo (gluten) y frutos de cáscara (pistachos).',
    image: 'pasas-pistachos',
    available: true,
  },
  // Los mismos panes con relleno, en masa integral (60 % de harina integral).
  {
    id: 'kalamata-integral',
    name: 'Aceitunas negras y romero · integral',
    subtitle: 'Hogaza integral con aceitunas negras y romero',
    price: extraPrice('kalamata-integral'),
    weight: { approx: 800 } as Weight,
    ingredients:
      'Harina integral, harina de trigo de fuerza, agua, sal y levadura (poolish), con aceitunas negras y romero.',
    allergens: 'Contiene trigo (gluten).',
    image: 'kalamata',
    available: true,
  },
  {
    id: 'nueces-integral',
    name: 'Nueces · integral',
    subtitle: 'Hogaza integral con nueces',
    price: extraPrice('nueces-integral'),
    weight: { approx: 800 } as Weight,
    ingredients:
      'Harina integral, harina de trigo de fuerza, agua, sal y levadura (poolish), con nueces.',
    allergens: 'Contiene trigo (gluten) y frutos de cáscara (nueces).',
    image: 'nueces',
    available: true,
  },
  {
    id: 'nueces-naranja-integral',
    name: 'Nueces y naranja · integral',
    subtitle: 'Hogaza integral con nueces y naranja',
    price: extraPrice('nueces-naranja-integral'),
    weight: { approx: 800 } as Weight,
    ingredients:
      'Harina integral, harina de trigo de fuerza, agua, sal y levadura (poolish), con nueces y naranja.',
    allergens: 'Contiene trigo (gluten) y frutos de cáscara (nueces).',
    image: 'nueces-naranja',
    available: true,
  },
  {
    id: 'chocolate-integral',
    name: 'Chocolate · integral',
    subtitle: 'Hogaza integral con chocolate',
    price: extraPrice('chocolate-integral'),
    weight: { approx: 800 } as Weight,
    ingredients:
      'Harina integral, harina de trigo de fuerza, agua, sal y levadura (poolish), con chocolate.',
    allergens:
      'Contiene trigo (gluten). El chocolate puede contener leche y soja.',
    image: 'chocolate',
    available: true,
  },
  {
    id: 'pasas-pistachos-integral',
    name: 'Pasas, arándanos y pistachos · integral',
    subtitle: 'Hogaza integral con pasas, arándanos y pistachos',
    price: extraPrice('pasas-pistachos-integral'),
    weight: { approx: 800 } as Weight,
    ingredients:
      'Harina integral, harina de trigo de fuerza, agua, sal y levadura (poolish), con pasas, arándanos y pistachos.',
    allergens: 'Contiene trigo (gluten) y frutos de cáscara (pistachos).',
    image: 'pasas-pistachos',
    available: true,
  },
  // Con masa madre en vez de poolish (SOURDOUGH_SURCHARGE_CENTS más).
  {
    id: 'integral-masa-madre',
    name: 'Integral 60 % · masa madre',
    subtitle: 'Hogaza integral de masa madre',
    price: extraPrice('integral-masa-madre'),
    weight: { min: 750, max: 850 } as Weight,
    ingredients:
      'Harina integral, harina de trigo de fuerza, masa madre, agua y sal.',
    allergens: 'Contiene trigo (gluten).',
    image: 'loaves',
    available: true,
  },
  {
    id: 'kalamata-masa-madre',
    name: 'Aceitunas negras y romero · masa madre',
    subtitle: 'Hogaza de masa madre con aceitunas negras y romero',
    price: extraPrice('kalamata-masa-madre'),
    weight: { approx: 800 } as Weight,
    ingredients:
      'Harina de trigo de fuerza, harina integral, masa madre, agua y sal, con aceitunas negras y romero.',
    allergens: 'Contiene trigo (gluten).',
    image: 'kalamata',
    available: true,
  },
  {
    id: 'kalamata-integral-masa-madre',
    name: 'Aceitunas negras y romero · integral · masa madre',
    subtitle: 'Hogaza integral de masa madre con aceitunas negras y romero',
    price: extraPrice('kalamata-integral-masa-madre'),
    weight: { approx: 800 } as Weight,
    ingredients:
      'Harina integral, harina de trigo de fuerza, masa madre, agua y sal, con aceitunas negras y romero.',
    allergens: 'Contiene trigo (gluten).',
    image: 'kalamata',
    available: true,
  },
  {
    id: 'nueces-masa-madre',
    name: 'Nueces · masa madre',
    subtitle: 'Hogaza de masa madre con nueces',
    price: extraPrice('nueces-masa-madre'),
    weight: { approx: 800 } as Weight,
    ingredients:
      'Harina de trigo de fuerza, harina integral, masa madre, agua y sal, con nueces.',
    allergens: 'Contiene trigo (gluten) y frutos de cáscara (nueces).',
    image: 'nueces',
    available: true,
  },
  {
    id: 'nueces-integral-masa-madre',
    name: 'Nueces · integral · masa madre',
    subtitle: 'Hogaza integral de masa madre con nueces',
    price: extraPrice('nueces-integral-masa-madre'),
    weight: { approx: 800 } as Weight,
    ingredients:
      'Harina integral, harina de trigo de fuerza, masa madre, agua y sal, con nueces.',
    allergens: 'Contiene trigo (gluten) y frutos de cáscara (nueces).',
    image: 'nueces',
    available: true,
  },
  {
    id: 'pan-de-leche',
    name: 'Pan de leche',
    subtitle: 'Pan de leche, aprox. 800 g',
    price: extraPrice('pan-de-leche'),
    weight: { approx: 800 } as Weight,
    ingredients:
      'Harina de trigo, poolish, leche, mantequilla, azúcar, huevo y sal.',
    allergens: 'Contiene trigo (gluten), leche y huevo.',
    image: 'pan-de-leche',
    available: true,
  },
  {
    id: 'pa_de_coca',
    name: 'Pa de coca',
    subtitle: 'Pieza, aprox. 300 g',
    price: extraPrice('pa_de_coca'),
    weight: { approx: 300 } as Weight,
    ingredients: 'Harina de trigo, agua, sal y levadura.',
    allergens: 'Contiene trigo (gluten).',
    image: 'pa_de_coca',
    available: true,
  },
  {
    id: 'pa_de_coca_pack',
    name: 'Pa de coca · pack de 2',
    subtitle: 'Dos piezas, aprox. 600 g',
    price: extraPrice('pa_de_coca_pack'),
    weight: { approx: 600 } as Weight,
    ingredients: 'Harina de trigo, agua, sal y levadura.',
    allergens: 'Contiene trigo (gluten).',
    image: 'pa_de_coca',
    available: true,
  },
  {
    id: 'banana',
    name: 'Banana bread',
    subtitle: 'Molde entero',
    price: BANANA_WHOLE_PRICE_CENTS,
    weight: null as Weight,
    ingredients:
      'Plátano maduro, harina de trigo ecológica, yogur y pepitas de chocolate.',
    allergens: 'Contiene trigo (gluten) y leche.',
    image: 'banana',
    available: true,
  },
  {
    id: 'banana-mitad',
    name: 'Banana bread · mitad',
    subtitle: 'Medio molde',
    price: BANANA_HALF_PRICE_CENTS,
    weight: null as Weight,
    ingredients:
      'Plátano maduro, harina de trigo ecológica, yogur y pepitas de chocolate.',
    allergens: 'Contiene trigo (gluten) y leche.',
    image: 'banana',
    available: true,
  },
  {
    id: 'croissant',
    name: 'Croissant',
    subtitle: 'Por unidades',
    price: CROISSANT_PRICE_CENTS,
    weight: null as Weight,
    ingredients: 'Masa laminada con mantequilla.',
    allergens: 'Contiene trigo (gluten), leche y huevo.',
    image: 'croissant',
    available: true,
  },
  {
    id: 'pain-au-chocolat',
    name: 'Xocomolla',
    subtitle: 'Por unidades',
    price: PAIN_AU_CHOCOLAT_PRICE_CENTS,
    weight: null as Weight,
    ingredients: 'Masa de croissant, mantequilla, chocolate negro.',
    allergens: 'Contiene trigo (gluten), leche y huevo.',
    image: 'pain-au-chocolat',
    available: true,
  },
  {
    id: 'especial',
    name: 'La que está por venir',
    subtitle: 'La especial de la semana',
    price: 800,
    weight: { min: 750, max: 850 } as Weight,
    ingredients:
      'La receta y los alérgenos se publicarán al abrir esta especial.',
    allergens: '',
    image: 'loaves',
    available: false,
  },
] as const;
export type ProductId = (typeof products)[number]['id'];
export const productById = (id: string) => products.find((p) => p.id === id);

// Precios para negocios (cafeterías y restaurantes), del catálogo para
// cafeterías 2026. La web nunca los muestra: solo el panel, al apuntar un
// pedido marcado «de negocio». Un pan en integral cuesta lo mismo que en
// blanca y uno con masa madre, SOURDOUGH_SURCHARGE_CENTS más que con poolish,
// como en la web. Lo que no tiene precio aquí se cobra al de la web.
export const businessPrices: Partial<Record<ProductId, number>> = {
  clasica: 350,
  'masa-madre': 400,
  integral: 350,
  kalamata: 450,
  nueces: 480,
  'nueces-naranja': 480,
  chocolate: 520,
  'pasas-pistachos': 600,
  'pan-de-leche': 580,
  croissant: 160,
  'pain-au-chocolat': 180,
  banana: 950,
  'banana-mitad': 500,
};
export const businessPrice = (id: string): number | undefined => {
  const own = businessPrices[id as ProductId];
  if (own !== undefined) return own;
  if (isSourdoughVariant(id)) {
    const base = businessPrice(poolishOf(id));
    return base === undefined ? undefined : base + SOURDOUGH_SURCHARGE_CENTS;
  }
  if (isIntegral(id)) return businessPrice(baseOf(id));
  return undefined;
};
// El precio de un producto para un cliente (la web) o para un negocio.
export const priceFor = (id: string, business = false) =>
  (business ? businessPrice(id) : undefined) ?? productById(id)!.price;
// Un negocio pide más que una casa: hasta tantas piezas de cada producto por
// pedido. La capacidad de la hornada manda igual.
export const BUSINESS_MAX_PER_PRODUCT = 40;
// «750–850 g», «aprox. 800 g» o «approx. 800 g»; vacío si no lleva peso.
export const weightLabel = (weight: Weight, lang: Lang) =>
  !weight
    ? ''
    : 'approx' in weight
      ? `${lang === 'en' ? 'approx.' : 'aprox.'} ${weight.approx} g`
      : `${weight.min}–${weight.max} g`;
// Seed/fallback bake. Production rolls subsequent dates forward automatically.
export const bake = {
  id: 'hornada-001',
  number: '001',
  pickupDate: '2026-09-26T12:00:00+02:00',
  deadline: '2026-09-24T20:00:00+02:00',
  opensAt: '2026-09-14T00:00:00+02:00',
  capacity: 25,
  status: 'OPEN' as BakeState,
  pickupWindow: brand.pickupWindow,
};
export const money = (cents: number) =>
  new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR' }).format(
    cents / 100,
  );
export const isDemo =
  import.meta.env?.DEV && process.env.LOCAL_DEMO !== 'false';

// Search visibility must never depend on whether orders, the database or the
// legal checkout flow are ready. A public production site remains useful (and
// indexable) while a bake is closed. Vercel previews stay out of search.
export const searchIndexable =
  brand.site.startsWith('https://') &&
  process.env.VERCEL_ENV !== 'preview' &&
  process.env.VERCEL_ENV !== 'development';

export const launchReady =
  process.env.LIVE_ORDERS === 'true' &&
  process.env.LAUNCH_REVIEWED === 'true' &&
  !!(
    process.env.DATABASE_URL &&
    brand.site.startsWith('https://') &&
    brand.pickupWindow &&
    brand.contact &&
    brand.legalName &&
    brand.legalAddress &&
    privacy.providers.es &&
    privacy.retention.es &&
    privacy.transfers.es
  );
