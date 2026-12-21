// Home delivery on Wednesdays and Saturdays, same towns. The midday round runs
// both days; Wednesday also has an evening round for people who work at
// midday. Towns outside the zone pick up in Sant Boi.
// Shared by the page, the schemas and the emails: change zones only here.
export const deliveryWindow = '12:00–14:00';
export const eveningWindow = '18:00–20:00';
export const deliverySlots = ['midday', 'evening'] as const;
export type DeliverySlot = (typeof deliverySlots)[number];
// True when a pickup date (ISO) falls on a Wednesday in Madrid.
export const isWednesday = (iso: string) =>
  new Intl.DateTimeFormat('en-US', {
    timeZone: 'Europe/Madrid',
    weekday: 'short',
  }).format(new Date(iso)) === 'Wed';
// The window a home delivery goes out in. Evening only exists on Wednesdays.
export const slotWindow = (slot: DeliverySlot, pickupDate: string) =>
  slot === 'evening' && isWednesday(pickupDate)
    ? eveningWindow
    : deliveryWindow;
// The window of any order: Wednesday's evening round is for home delivery
// and for pickup in Sant Boi alike; otherwise the midday one (pickup keeps
// the bake's own window).
export const orderWindow = (
  slot: DeliverySlot,
  pickupDate: string,
  home: boolean,
  pickupWindow: string,
) =>
  slot === 'evening' && isWednesday(pickupDate)
    ? eveningWindow
    : home
      ? deliveryWindow
      : pickupWindow;
// "12:00–14:00" reads "de 12 a 14 h" in copy.
// English keeps the clock: "12:00–14:00".
export const windowHours = (window: string, lang?: 'ca' | 'es' | 'en') => {
  if (lang === 'en') return window;
  const [from, to] = window.split('–').map((t) => Number(t.split(':')[0]));
  return `de ${from} a ${to} h`;
};
// A bake's pickup window is stored as copy ("de 12:00 a 13:00"). English
// shows the clock: "12:00–13:00". Other languages keep it as stored.
export const windowFor = (window: string, lang?: string) =>
  lang === 'en'
    ? window.replace(/^de (\d{1,2}:\d{2}) a (\d{1,2}:\d{2})$/, '$1–$2')
    : window;
// Three Baix Llobregat zones by distance from Santa Coloma de Cervelló, plus
// Barcelona (zone 4), which only gets the Saturday midday round. The zone sets
// the delivery fee (see `shippingFor`).
// Ids are stored with orders and subscriptions: never rename one.
export const deliveryZones = [1, 2, 3, 4] as const;
export const BARCELONA_ZONE = 4;
export type DeliveryZone = (typeof deliveryZones)[number];
export const deliveryTowns = [
  { id: 'santa-coloma', name: 'Santa Coloma de Cervelló', zone: 1 },
  { id: 'sant-boi', name: 'Sant Boi de Llobregat', zone: 1 },
  { id: 'torrelles', name: 'Torrelles de Llobregat', zone: 1 },
  { id: 'sant-vicenc', name: 'Sant Vicenç dels Horts', zone: 1 },
  { id: 'sant-climent', name: 'Sant Climent de Llobregat', zone: 1 },
  { id: 'cervello', name: 'Cervelló', zone: 1 },
  { id: 'la-palma', name: 'La Palma de Cervelló', zone: 1 },
  { id: 'sant-joan', name: 'Sant Joan Despí', zone: 2 },
  { id: 'sant-feliu', name: 'Sant Feliu de Llobregat', zone: 2 },
  { id: 'molins', name: 'Molins de Rei', zone: 2 },
  { id: 'palleja', name: 'Pallejà', zone: 2 },
  { id: 'viladecans', name: 'Viladecans', zone: 2 },
  { id: 'gava', name: 'Gavà', zone: 2 },
  { id: 'corbera', name: 'Corbera de Llobregat', zone: 2 },
  { id: 'vallirana', name: 'Vallirana', zone: 2 },
  { id: 'cornella', name: 'Cornellà de Llobregat', zone: 3 },
  { id: 'esplugues', name: 'Esplugues de Llobregat', zone: 3 },
  { id: 'sant-just', name: 'Sant Just Desvern', zone: 3 },
  { id: 'el-prat', name: 'El Prat de Llobregat', zone: 3 },
  { id: 'el-papiol', name: 'El Papiol', zone: 3 },
  { id: 'begues', name: 'Begues', zone: 3 },
  { id: 'sant-andreu', name: 'Sant Andreu de la Barca', zone: 3 },
  { id: 'barcelona', name: 'Barcelona', zone: 4 },
] as const satisfies readonly {
  id: string;
  name: string;
  zone: DeliveryZone;
}[];
export const townsInZone = (zone: DeliveryZone) =>
  deliveryTowns.filter((t) => t.zone === zone);
// The Baix Llobregat towns (every zone but Barcelona).
export const baixTowns = deliveryTowns.filter((t) => t.zone !== BARCELONA_ZONE);
// The whole area in one phrase, for copy that can't list 22 towns.
export const deliveryArea = {
  es: `${baixTowns.length} poblaciones del Baix Llobregat`,
  ca: `${baixTowns.length} poblacions del Baix Llobregat`,
  en: `${baixTowns.length} towns in the Baix Llobregat`,
} as const;
export type TownId = (typeof deliveryTowns)[number]['id'];
export const townById = (id: string) => deliveryTowns.find((t) => t.id === id);

// ---- Delivery fee ------------------------------------------------------------
// Cents per home delivery by zone. Pickup in Sant Boi and every "pa fix"
// (standing order) delivery are free; so is an order from these subtotals.
export const shippingRates: Record<DeliveryZone, number> = {
  1: 100,
  2: 150,
  3: 150,
  4: 350,
};
export const FREE_SHIPPING_BAIX = 2000;
export const FREE_SHIPPING_BARCELONA = 3500;
// Barcelona only takes orders from this subtotal (products, before the fee).
export const BARCELONA_MINIMUM = 1000;
export const isBarcelona = (townId: string) =>
  townById(townId)?.zone === BARCELONA_ZONE;
export const freeShippingFrom = (zone: DeliveryZone) =>
  zone === BARCELONA_ZONE ? FREE_SHIPPING_BARCELONA : FREE_SHIPPING_BAIX;
// True when a pickup date (ISO) falls on a Saturday in Madrid.
export const isSaturday = (iso: string) =>
  new Intl.DateTimeFormat('en-US', {
    timeZone: 'Europe/Madrid',
    weekday: 'short',
  }).format(new Date(iso)) === 'Sat';
// Barcelona only on Saturdays; the Baix Llobregat on every bake day.
export const deliversOn = (townId: string, pickupDate: string) =>
  !isBarcelona(townId) || isSaturday(pickupDate);
// The fee of a home delivery, in cents. `subtotal` is the products' total.
export function shippingFor(
  townId: string,
  subtotal: number,
  opts: { standing?: boolean } = {},
) {
  const town = townById(townId);
  if (!town || opts.standing) return 0;
  return subtotal >= freeShippingFrom(town.zone) ? 0 : shippingRates[town.zone];
}
// Prices in copy: "1 €", "1,50 €" (ca/es) or "€1.50" (en).
export const euros = (cents: number, lang: 'ca' | 'es' | 'en' = 'es') => {
  const n = cents % 100 ? (cents / 100).toFixed(2) : String(cents / 100);
  return lang === 'en' ? `€${n}` : `${n.replace('.', ',')} €`;
};
// The delivery fees in one sentence, for every page and email that explains
// them. Built from the numbers above so copy never drifts from what is charged.
export const shippingSummary = (lang: 'ca' | 'es' | 'en') => {
  const e = (c: number) => euros(c, lang);
  return {
    es: `Envío: ${e(shippingRates[1])} en la zona 1 y ${e(shippingRates[2])} en las zonas 2 y 3 del Baix Llobregat, gratis desde ${e(FREE_SHIPPING_BAIX)} de pedido. Barcelona, solo los sábados: ${e(shippingRates[4])}, gratis desde ${e(FREE_SHIPPING_BARCELONA)} y con un pedido mínimo de ${e(BARCELONA_MINIMUM)}. En el Pan fijo y en la recogida en Sant Boi, el envío es gratis.`,
    ca: `Enviament: ${e(shippingRates[1])} a la zona 1 i ${e(shippingRates[2])} a les zones 2 i 3 del Baix Llobregat, gratis des de ${e(FREE_SHIPPING_BAIX)} de comanda. Barcelona, només els dissabtes: ${e(shippingRates[4])}, gratis des de ${e(FREE_SHIPPING_BARCELONA)} i amb una comanda mínima de ${e(BARCELONA_MINIMUM)}. Al Pa fix i a la recollida a Sant Boi, l’enviament és gratis.`,
    en: `Delivery: ${e(shippingRates[1])} in zone 1 and ${e(shippingRates[2])} in zones 2 and 3 of the Baix Llobregat, free from a ${e(FREE_SHIPPING_BAIX)} order. Barcelona, Saturdays only: ${e(shippingRates[4])}, free from ${e(FREE_SHIPPING_BARCELONA)}, with a ${e(BARCELONA_MINIMUM)} minimum order. Standing orders and pickup in Sant Boi are always free.`,
  }[lang];
};
// Short form for one-line copy: "envío desde 1 €, gratis desde 20 €".
export const shippingShort = (lang: 'ca' | 'es' | 'en') => {
  const from = euros(shippingRates[1], lang);
  const free = euros(FREE_SHIPPING_BAIX, lang);
  return {
    es: `envío desde ${from}, gratis desde ${free}`,
    ca: `enviament des de ${from}, gratis des de ${free}`,
    en: `delivery from ${from}, free from ${free}`,
  }[lang];
};
