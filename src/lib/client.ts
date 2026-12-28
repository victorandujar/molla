import { inject, track as vercelTrack } from '@vercel/analytics';
import { sources, type Source } from './sources';
import {
  BARCELONA_MINIMUM,
  freeShippingFrom,
  isBarcelona,
  shippingFor,
  townById,
  windowFor,
} from './delivery';
import { messages } from './messages';
type EventName =
  | 'landing_view'
  | 'view_current_bake'
  | 'view_product'
  | 'click_reserve'
  | 'start_reservation'
  | 'reservation_submit'
  | 'reservation_error'
  | 'reservation_completed'
  | 'waitlist_signup'
  | 'click_instagram'
  | 'click_whatsapp'
  | 'click_whatsapp_order'
  | 'form_start'
  | 'click_channel'
  | 'subscription_completed'
  | 'pickup_info_view'
  | 'payment_started'
  | 'payment_completed'
  | 'payment_failed';
// "Convida un veí": a friend's invite code from the link (?ref=K7QMRT), kept
// for this tab only so it survives moving between pages.
const refPattern = /^[A-HJKMNP-Z2-9]{6}$/;
const inviteCode = (() => {
  const q =
    new URLSearchParams(location.search).get('ref')?.trim().toUpperCase() || '';
  const valid = refPattern.test(q) ? q : '';
  try {
    if (valid) sessionStorage.setItem('molla-ref', valid);
    const kept = sessionStorage.getItem('molla-ref') || '';
    return valid || (refPattern.test(kept) ? kept : '');
  } catch {
    return valid;
  }
})();
// Paid traffic: Meta's default parameters (utm_source=ig/fb/an/msg, from
// {{site_source_name}}), any paid utm_medium, or Google Ads click ids.
const paidMedium = /^(paid|paid_?social|cpc|ppc|cpm|ads?|display|meta_ads)$/;
const paidSource = /^(ig|fb|an|msg|meta|facebook_ads|instagram_ads)$/;
function landingSource(): Source | '' {
  const params = new URLSearchParams(location.search);
  const q = params.get('utm_source')?.toLowerCase() || '';
  const medium = params.get('utm_medium')?.toLowerCase() || '';
  if (
    paidMedium.test(medium) ||
    paidSource.test(q) ||
    // Not fbclid: Meta adds it to organic link clicks too (bio, stories).
    params.has('gclid') ||
    params.has('gbraid') ||
    params.has('wbraid')
  )
    return 'ads';
  if (q && (sources as readonly string[]).includes(q)) return q as Source;
  if (params.has('ref') && inviteCode) return 'referral';
  try {
    const host = new URL(document.referrer).hostname;
    if (host === location.hostname) return '';
    if (/(^|\.)google\./.test(host)) return 'google';
    // l.instagram.com and lm.facebook.com are the apps' link shims.
    if (host.endsWith('instagram.com')) return 'instagram';
    if (/(^|\.)facebook\.com$/.test(host)) return 'facebook';
    return 'referral';
  } catch {}
  // Instagram's and Facebook's in-app browsers often send no referrer.
  if (/\bInstagram\b/.test(navigator.userAgent)) return 'instagram';
  if (/\bFBA[NV]\//.test(navigator.userAgent)) return 'facebook';
  return '';
}
// The channel is kept for the whole visit: someone who lands on
// /pa-a-domicili from an ad and then orders on the home page is still «ads»,
// not «direct». A new tagged landing in the same tab replaces it.
function source(): Source {
  const found = landingSource();
  try {
    if (found) sessionStorage.setItem('molla-source', found);
    const kept = sessionStorage.getItem('molla-source') || '';
    if (!found && (sources as readonly string[]).includes(kept))
      return kept as Source;
  } catch {}
  return found || 'direct';
}
const acquisition = source();
// Provider-neutral hooks, first-party daily counters (event and channel only)
// and Vercel Web Analytics custom events. No personal data or cookies.
const counted = !location.pathname.startsWith('/gestio');
// Loaded from this bundle, not inline, so the strict CSP allows it. Only the
// utm_* parameters reach Vercel: /alta and /baja carry private tokens.
if (counted)
  inject({
    framework: 'astro',
    beforeSend: (event) => {
      const url = new URL(event.url);
      for (const key of [...url.searchParams.keys()])
        if (!key.startsWith('utm_')) url.searchParams.delete(key);
      return { ...event, url: url.href };
    },
  });
/* ---- GA4 vía Google Tag Manager: los mismos pasos con los nombres de GA4,
   en window.dataLayer. Sin PUBLIC_GTM_ID no se carga nada de Google: el
   dataLayer se queda en la página y no sale ningún dato. Con él, GTM arranca
   con el consentimiento denegado (sin cookies) hasta que un banner de
   consentimiento lo conceda: ver docs/analitica-ga4.md. ---- */
const w = window as unknown as { dataLayer?: unknown[] };
const dataLayer = (w.dataLayer ??= []);
function gtag(..._args: unknown[]) {
  // gtag needs the arguments object itself, not an array.
  // eslint-disable-next-line prefer-rest-params
  dataLayer.push(arguments);
}
gtag('consent', 'default', {
  ad_storage: 'denied',
  ad_user_data: 'denied',
  ad_personalization: 'denied',
  analytics_storage: 'denied',
});
type Params = Record<string, unknown>;
function ga4(event: string, params: Params = {}) {
  if (!counted) return;
  // GA4 merges ecommerce objects between pushes unless they are cleared.
  if ('ecommerce' in params) dataLayer.push({ ecommerce: null });
  dataLayer.push({ event, traffic_channel: acquisition, ...params });
}
dataLayer.push({
  event: 'molla_context',
  traffic_channel: acquisition,
  page_language: document.documentElement.lang,
});
const gtmId = String(import.meta.env.PUBLIC_GTM_ID || '');
if (counted && /^GTM-[A-Z0-9]{4,12}$/.test(gtmId)) {
  dataLayer.push({ 'gtm.start': Date.now(), event: 'gtm.js' });
  const tag = document.createElement('script');
  tag.async = true;
  tag.src = `https://www.googletagmanager.com/gtm.js?id=${gtmId}`;
  document.head.append(tag);
}
// Clicks and steps that are not ecommerce, in GA4's words. Clicks are
// intentions, never orders: only `purchase` is an order.
const ga4Names: Partial<Record<EventName, string>> = {
  click_reserve: 'cta_reserve_click',
  form_start: 'form_start',
  reservation_submit: 'form_submit',
  reservation_error: 'form_error',
  click_whatsapp: 'whatsapp_click',
  click_whatsapp_order: 'whatsapp_click',
  click_instagram: 'instagram_click',
  click_channel: 'whatsapp_channel_click',
  waitlist_signup: 'generate_lead',
  subscription_completed: 'subscription_signup',
};
function track(
  name: EventName,
  properties: Record<string, string | number> = {},
) {
  const ga4Name = ga4Names[name];
  if (ga4Name)
    ga4(ga4Name, {
      ...properties,
      ...(name.startsWith('click_whatsapp')
        ? { intent: name === 'click_whatsapp_order' ? 'order' : 'question' }
        : {}),
    });
  window.dispatchEvent(
    new CustomEvent('molla:analytics', {
      detail: { event: name, source: acquisition, ...properties },
    }),
  );
  if (!counted) return;
  // Page views are automatic; Vercel shows the funnel steps as custom events.
  if (name !== 'landing_view')
    vercelTrack(name, { source: acquisition, ...properties });
  fetch('/api/events', {
    method: 'POST',
    keepalive: true,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ event: name, source: acquisition }),
  }).catch(() => {});
}
track('landing_view');
document
  .querySelectorAll<HTMLInputElement>('input[name=source]')
  .forEach((el) => {
    el.value = acquisition;
  });
document.querySelectorAll<HTMLElement>('[data-event]').forEach((el) =>
  el.addEventListener('click', () =>
    // data-place says which button it was: hero, form, question…
    track(
      el.dataset.event as EventName,
      el.dataset.place ? { placement: el.dataset.place } : {},
    ),
  ),
);
// GA4 product names and ids, the same ids as the server's products.
const catalog = {
  loaf: { item_id: 'clasica', item_name: 'La de cada semana (poolish)' },
  sourdough: { item_id: 'masa-madre', item_name: 'Masa madre' },
  wholegrain: { item_id: 'integral', item_name: 'Integral 60 %' },
  banana: { item_id: 'banana', item_name: 'Banana bread' },
  croissant: { item_id: 'croissant', item_name: 'Croissant' },
  pain: { item_id: 'pain-au-chocolat', item_name: 'Pain au chocolat' },
} as const;
type ItemKey = keyof typeof catalog;
let itemsViewed = false;
const observer = new IntersectionObserver(
  (entries) => {
    for (const entry of entries)
      if (entry.isIntersecting) {
        const name = (entry.target as HTMLElement).dataset
          .eventView as EventName;
        track(name);
        observer.unobserve(entry.target);
        if (name === 'view_product' && !itemsViewed && form) {
          itemsViewed = true;
          ga4('view_item', {
            ecommerce: {
              currency: 'EUR',
              items: [
                ...(Object.keys(catalog) as ItemKey[]).map((k) => ({
                  ...catalog[k],
                  price: priceOf(k) / 100,
                })),
                ...extraInputs.map((el) => ({
                  ...extraItem(el),
                  price: Number(el.dataset.price) / 100,
                })),
              ],
            },
          });
        }
      }
  },
  { threshold: 0.35 },
);
document
  .querySelectorAll('[data-event-view]')
  .forEach((el) => observer.observe(el));
const isCa = document.documentElement.lang === 'ca';
const isEn = document.documentElement.lang === 'en';
const form = document.querySelector<HTMLFormElement>('#reservation-form');
const money = (cents: number) =>
  new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR' }).format(
    cents / 100,
  );
// Generated here, not in the HTML, so a cached page never shares it.
const requestId = form?.querySelector<HTMLInputElement>(
  'input[name=requestId]',
);
// crypto.randomUUID only exists from iOS 15.4: an older iPhone would stop
// the whole script here and the «Reservar» button would do nothing.
const uuid = () => {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6]! & 0x0f) | 0x40;
  b[8] = (b[8]! & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
};
if (requestId) requestId.value = uuid();
const refInput = form?.querySelector<HTMLInputElement>('input[name=ref]');
if (refInput && inviteCode) {
  refInput.value = inviteCode;
  const note = document.querySelector<HTMLElement>('#referral-note');
  // The text lives in a data attribute: other visitors never get it.
  if (note) {
    note.textContent = note.dataset.text || '';
    note.hidden = false;
  }
}

/* ---- El pedido: el formulario es la única fuente de verdad. La carta, el
   tiquet y la píldora flotante leen y escriben los mismos campos. ---- */
const quantity = document.querySelector<HTMLInputElement>('#quantity');
const sourdough = document.querySelector<HTMLInputElement>('#sourdough');
const wholegrain = document.querySelector<HTMLInputElement>('#wholegrain');
const banana = document.querySelector<HTMLInputElement>('#banana');
const croissant = document.querySelector<HTMLInputElement>('#croissant');
const pain = document.querySelector<HTMLInputElement>('#pain');
const total = document.querySelector<HTMLOutputElement>('#total');
// Breads with a filling and the milk loaf: one hidden input each, carrying
// its product id (name), price and name in the visitor's language.
const extraInputs = [
  ...document.querySelectorAll<HTMLInputElement>('input[data-extra-bread]'),
];
const extraKeys = new Set(extraInputs.map((el) => el.name));
const extraCount = () => extraInputs.reduce((n, el) => n + read(el), 0);
const extraCents = () =>
  extraInputs.reduce((n, el) => n + read(el) * Number(el.dataset.price), 0);
const extraItem = (el: HTMLInputElement) => ({
  item_id: el.name,
  item_name: el.dataset.name || el.name,
});
const prices = {
  loaf: Number(form?.dataset.price || 0),
  sourdough: Number(form?.dataset.sourdough || 0),
  wholegrain: Number(form?.dataset.wholegrain || 0),
  whole: Number(form?.dataset.bananaWhole || 0),
  half: Number(form?.dataset.bananaHalf || 0),
  croissant: Number(form?.dataset.croissant || 0),
  pain: Number(form?.dataset.pain || 0),
};
// Buttons name the field they change: data-target, data-add or data-sub.
const fields: Record<string, HTMLInputElement | null> = {
  loaf: quantity,
  quantity,
  sourdough,
  wholegrain,
  banana,
  croissant,
  pain,
  ...Object.fromEntries(extraInputs.map((el) => [el.name, el])),
};
const fieldOf = (b: HTMLElement) =>
  fields[b.dataset.target || b.dataset.add || b.dataset.sub || 'loaf'] ||
  quantity;
const words = isEn
  ? {
      inOrder: (n: string) => `${n} in your order`,
      loaves: (n: number) => `${n} ${n === 1 ? 'loaf' : 'loaves'}`,
      sourdough: (n: number) => `${n} sourdough`,
      wholegrain: (n: number) => `${n} wholegrain`,
      empty: 'Add a loaf, a banana bread or pastries to order.',
      stock: {
        bread: { ok: '', low: 'Few loaves left', out: 'Bake sold out' },
        banana: {
          ok: '',
          low: 'Little banana bread left',
          out: 'Sold out this week',
        },
        pastry: {
          ok: '',
          low: 'Few pastries left',
          out: 'Pastries sold out this week',
        },
      },
    }
  : isCa
    ? {
        inOrder: (n: string) => `${n} a la comanda`,
        loaves: (n: number) => `${n} ${n === 1 ? 'pa' : 'pans'}`,
        sourdough: (n: number) => `${n} massa mare`,
        wholegrain: (n: number) => `${n} integral${n === 1 ? '' : 's'}`,
        empty: 'Afegeix un pa, un banana bread o brioixeria per reservar.',
        stock: {
          bread: { ok: '', low: 'Queden pocs pans', out: 'Fornada exhaurida' },
          banana: {
            ok: '',
            low: 'Queda poc banana bread',
            out: 'Exhaurit aquesta setmana',
          },
          pastry: {
            ok: '',
            low: 'Queda poca brioixeria',
            out: 'Brioixeria exhaurida aquesta setmana',
          },
        },
      }
    : {
        inOrder: (n: string) => `${n} en tu pedido`,
        loaves: (n: number) => `${n} ${n === 1 ? 'hogaza' : 'hogazas'}`,
        sourdough: (n: number) => `${n} masa madre`,
        wholegrain: (n: number) => `${n} integral${n === 1 ? '' : 'es'}`,
        empty: 'Añade una hogaza, un banana bread o bollería para reservar.',
        stock: {
          bread: {
            ok: '',
            low: 'Quedan pocas hogazas',
            out: 'Hornada agotada',
          },
          banana: {
            ok: '',
            low: 'Queda poco banana bread',
            out: 'Agotado esta semana',
          },
          pastry: {
            ok: '',
            low: 'Queda poca bollería',
            out: 'Bollería agotada esta semana',
          },
        },
      };
// Halves shown the way people say them: ½, 1, 1½, 2.
const halvesLabel = (h: number) =>
  h === 1 ? '½' : `${Math.floor(h / 2)}${h % 2 ? '½' : ''}`;
const read = (el: HTMLInputElement | null) =>
  Math.max(0, Math.floor(Number(el?.value) || 0));
// Products that share what is left in the bake: the three breads (one oven)
// and croissants with pains au chocolat. Each can grow only into what the
// others leave free.
const poolLeft = (pool: string) => Number(form?.dataset[`${pool}Pool`] || 0);
const pastryLeft = () => poolLeft('pastry');
// Pa de coca: two loose pieces become a pack of two, at the pack's price
// (the server pairs them the same way).
function pairPacks() {
  for (const piece of extraInputs) {
    const pack = fields[`${piece.name}_pack`];
    if (!pack) continue;
    while (read(piece) >= 2 && read(pack) < maxOf(pack)) {
      piece.value = String(read(piece) - 2);
      pack.value = String(read(pack) + 1);
    }
  }
}
const maxOf = (el: HTMLInputElement | null) => {
  const own = Number(el?.max || el?.dataset.max || 0);
  const pool = el?.dataset.pool;
  if (!pool || !form) return own;
  const others = [
    ...form.querySelectorAll<HTMLInputElement>(`input[data-pool="${pool}"]`),
  ]
    .filter((other) => other !== el)
    .reduce((n, other) => n + read(other), 0);
  return Math.max(0, Math.min(own, poolLeft(pool) - others));
};
type Cart = {
  loaves: number;
  sourdoughs: number;
  wholegrains: number;
  // Every bread with a filling and the milk loaf, together.
  extras: number;
  halves: number;
  croissants: number;
  pains: number;
  total: number;
};
function cart(): Cart {
  const loaves = read(quantity);
  const sourdoughs = read(sourdough);
  const wholegrains = read(wholegrain);
  const halves = read(banana);
  const croissants = read(croissant);
  const pains = read(pain);
  return {
    loaves,
    sourdoughs,
    wholegrains,
    extras: extraCount(),
    halves,
    croissants,
    pains,
    total:
      loaves * prices.loaf +
      sourdoughs * prices.sourdough +
      wholegrains * prices.wholegrain +
      extraCents() +
      Math.floor(halves / 2) * prices.whole +
      (halves % 2) * prices.half +
      croissants * prices.croissant +
      pains * prices.pain,
  };
}
// Names in the visitor's language for the pill: "2 croissants".
const pastryWords = {
  croissants: (n: number) => `${n} ${n === 1 ? 'croissant' : 'croissants'}`,
  pains: (n: number) =>
    `${n} ${n === 1 ? 'xocomolla' : isCa ? 'xocomolles' : 'xocomollas'}`,
};
// The delivery the form asks for now: pickup, or home to a town (if chosen).
function deliveryNow() {
  const home =
    form?.querySelector<HTMLInputElement>('input[name=delivery]:checked')
      ?.value === 'home';
  const town = home
    ? form?.querySelector<HTMLSelectElement>('select[name=town]')?.value || ''
    : '';
  return { home, town };
}
// Delivery fee of the order as it stands (the server charges the same).
const shippingNow = (subtotal: number) => {
  const { town } = deliveryNow();
  return town ? shippingFor(town, subtotal) : 0;
};
// Barcelona below its minimum: what is missing, in cents (0 when fine).
const barcelonaShort = (subtotal: number) => {
  const { town } = deliveryNow();
  return town && isBarcelona(town)
    ? Math.max(0, BARCELONA_MINIMUM - subtotal)
    : 0;
};
// The line under the total: what delivery costs and, in Barcelona, how far
// the order is from the minimum.
function renderShipping(subtotal: number, count: number) {
  const note = form?.querySelector<HTMLElement>('[data-shipping-note]');
  if (!note) return;
  const { home, town } = deliveryNow();
  const place = townById(town);
  const fill = (text = '', values: Record<string, string>) =>
    text.replace(/\{(\w+)\}/g, (_, k: string) => values[k] ?? '');
  const short = barcelonaShort(subtotal);
  note.hidden = count === 0;
  note.classList.toggle('is-warning', short > 0);
  const picked = form?.querySelector<HTMLInputElement>(
    'input[name=delivery]:checked',
  )?.value;
  if (!home && picked === 'pickup')
    note.textContent = note.dataset.textPickup || '';
  else if (!place) note.textContent = note.dataset.textPending || '';
  else if (short > 0)
    note.textContent = fill(note.dataset.textMinimum, { left: money(short) });
  else {
    const fee = shippingFor(place.id, subtotal);
    note.textContent = fill(
      fee ? note.dataset.textFee : note.dataset.textFree,
      {
        town: place.name,
        fee: money(fee),
        free: money(freeShippingFrom(place.zone)),
        left: money(Math.max(0, freeShippingFrom(place.zone) - subtotal)),
      },
    );
  }
}
function render(origin?: Element | null) {
  if (!form) return;
  const c = cart();
  // What the customer pays: products plus the delivery fee.
  const pay = c.total + shippingNow(c.total);
  if (total) total.value = money(pay);
  const view = document.querySelector('#banana-view');
  if (view) view.textContent = c.halves ? halvesLabel(c.halves) : '0';
  for (const [id, n] of [
    ['#sourdough-view', c.sourdoughs],
    ['#wholegrain-view', c.wholegrains],
    ['#croissant-view', c.croissants],
    ['#pain-view', c.pains],
  ] as const) {
    const out = document.querySelector(id);
    if (out) out.textContent = String(n);
  }
  for (const el of extraInputs) {
    const out = document.getElementById(`${el.name}-view`);
    if (out) out.textContent = String(read(el));
  }
  for (const [key, n, label] of [
    ...extraInputs.map((el) => [el.name, read(el), String(read(el))] as const),
    ['loaf', c.loaves, String(c.loaves)],
    ['sourdough', c.sourdoughs, String(c.sourdoughs)],
    ['wholegrain', c.wholegrains, String(c.wholegrains)],
    ['banana', c.halves, halvesLabel(c.halves)],
    ['croissant', c.croissants, String(c.croissants)],
    ['pain', c.pains, String(c.pains)],
  ] as const) {
    const mini = document.querySelector<HTMLElement>(`[data-mini="${key}"]`);
    const main = document.querySelector<HTMLElement>(
      `[data-buy="${key}"] > [data-add]`,
    );
    if (mini) mini.hidden = n === 0;
    if (main) main.hidden = n > 0;
    const out = document.querySelector(`[data-count="${key}"]`);
    if (out) out.textContent = words.inOrder(label);
  }
  // Steppers never go past what is left in the bake.
  document
    .querySelectorAll<HTMLButtonElement>('[data-step], [data-add], [data-sub]')
    .forEach((b) => {
      const input = fieldOf(b);
      const n = read(input);
      const up = Number(b.dataset.step) > 0 || b.dataset.add !== undefined;
      const step = up ? addStep(b) : 1;
      b.disabled = up ? n + step > maxOf(input) : n <= 0;
    });
  const items = [
    c.loaves ? words.loaves(c.loaves) : '',
    c.sourdoughs ? words.sourdough(c.sourdoughs) : '',
    c.wholegrains ? words.wholegrain(c.wholegrains) : '',
    ...extraInputs.map((el) =>
      read(el) ? `${read(el)} ${(el.dataset.name || '').toLowerCase()}` : '',
    ),
    c.halves ? `${halvesLabel(c.halves)} banana bread` : '',
    c.croissants ? pastryWords.croissants(c.croissants) : '',
    c.pains ? pastryWords.pains(c.pains) : '',
  ].filter(Boolean);
  // Pieces to carry home: a half banana bread is still one piece.
  const count =
    c.loaves +
    c.sourdoughs +
    c.wholegrains +
    c.extras +
    Math.ceil(c.halves / 2) +
    c.croissants +
    c.pains;
  document.querySelectorAll<HTMLElement>('[data-cart-count]').forEach((el) => {
    el.hidden = count === 0;
    el.textContent = String(count);
  });
  const pill = document.querySelector<HTMLElement>('[data-pill]');
  if (pill) {
    pill.classList.toggle('has-items', count > 0);
    const badge = pill.querySelector('[data-pill-count]');
    if (badge) badge.textContent = String(count);
    const list = pill.querySelector('[data-pill-items]');
    if (list && count) list.textContent = items.join(' · ');
    // With something in the order the button says what is left to do.
    const cta = pill.querySelector<HTMLElement>('[data-pill-cta]');
    if (cta?.dataset.done) {
      cta.dataset.empty ??= cta.textContent?.trim() || '';
      cta.textContent = count > 0 ? cta.dataset.done : cta.dataset.empty;
    }
    const sum = pill.querySelector<HTMLElement>('[data-pill-total]');
    if (sum) {
      sum.hidden = count === 0;
      sum.textContent = money(pay);
    }
  }
  const empty = form.querySelector<HTMLElement>('[data-empty]');
  if (empty) empty.hidden = count > 0;
  // The ticket lists what is in the order, not every product at zero. A line
  // stays once shown, so it does not vanish under the finger at zero.
  const counts: Record<string, number> = {
    loaf: c.loaves,
    sourdough: c.sourdoughs,
    wholegrain: c.wholegrains,
    ...Object.fromEntries(extraInputs.map((el) => [el.name, read(el)])),
    banana: c.halves,
    croissant: c.croissants,
    pain: c.pains,
  };
  const showAll = form.classList.contains('show-all');
  let hiddenLines = 0;
  form.querySelectorAll<HTMLElement>('[data-line]').forEach((line) => {
    const key = line.dataset.line!;
    if (counts[key]) shownLines.add(key);
    line.hidden = !showAll && !shownLines.has(key);
    if (line.hidden) hiddenLines++;
  });
  const more = form.querySelector<HTMLElement>('[data-more-products]');
  if (more) more.hidden = hiddenLines === 0;
  const totalRow = form.querySelector<HTMLElement>('.order-total');
  if (totalRow) totalRow.hidden = count === 0;
  renderShipping(c.total, count);
  // Bread alone: offer two croissants for breakfast. Gone once there is
  // any pastry or banana bread, or no room left for two.
  const upsell = form.querySelector<HTMLElement>('[data-upsell]');
  if (upsell) {
    const breadOnly =
      c.loaves + c.sourdoughs + c.wholegrains + c.extras > 0 &&
      c.halves + c.croissants + c.pains === 0;
    upsell.hidden = !breadOnly || maxOf(croissant) < 2;
  }
  // The made-to-measure present: each row's count, the total and how far
  // it is from free delivery, as a bar that fills up.
  form
    .querySelectorAll<HTMLElement>('[data-count-of]')
    .forEach(
      (el) =>
        (el.textContent = String(read(fields[el.dataset.countOf!] || null))),
    );
  const progress = form.querySelector<HTMLElement>('[data-gift-progress]');
  if (progress) {
    const free = Number(progress.dataset.free || 0);
    const left = Math.max(0, free - c.total);
    progress.style.setProperty(
      '--done',
      String(free ? Math.min(1, c.total / free) : 1),
    );
    progress.classList.toggle('is-free', left === 0);
    const label = progress.querySelector<HTMLElement>('[data-gift-left]');
    if (label)
      label.textContent = left
        ? (progress.dataset.textLeft || '').replace('{left}', money(left))
        : progress.dataset.textFree || '';
    const sum = progress.querySelector<HTMLElement>('[data-gift-total]');
    if (sum) sum.textContent = money(c.total);
  }
  // The button carries the total, so the price is never a surprise.
  const submitButton = form.querySelector<HTMLButtonElement>(
    'button[type=submit][data-label]',
  );
  // Paying by card the button says so: the next step is Mollie's page.
  const byCard =
    form.querySelector<HTMLInputElement>('input[name=payment]:checked')
      ?.value === 'card';
  const word =
    (byCard && submitButton?.dataset.labelCard) || submitButton?.dataset.label;
  if (submitButton && !submitButton.disabled)
    submitButton.textContent = count > 0 ? `${word} · ${money(pay)}` : word!;
  form
    .querySelectorAll<HTMLElement>('[data-card-note]')
    .forEach((el) => (el.hidden = !byCard));
  window.dispatchEvent(
    new CustomEvent('molla:cart', { detail: { ...c, origin } }),
  );
  updatePill();
}
const shownLines = new Set<string>();
form?.querySelector('[data-more-products]')?.addEventListener('click', () => {
  form.classList.add('show-all');
  render();
  form.querySelector<HTMLElement>('[data-line] button[data-step="1"]')?.focus();
});
// The hero button: one loaf in the order (if it is empty) and straight to
// how it gets delivered. Without JavaScript it is a plain link to the form.
const quickButton =
  document.querySelector<HTMLAnchorElement>('[data-quick-loaf]');
quickButton?.addEventListener('click', (event) => {
  event.preventDefault();
  quickLoaf(event.currentTarget as Element, 'smooth');
});
// The same from another page (the delivery page, a story): `/?pa=1`.
// Only when the home offers the quick loaf (bake open, bread left).
if (new URLSearchParams(location.search).get('pa') === '1') {
  const params = new URLSearchParams(location.search);
  params.delete('pa');
  const rest = params.toString();
  history.replaceState(
    null,
    '',
    location.pathname + (rest ? `?${rest}` : '') + location.hash,
  );
  // After this module has run: the cart helpers below must exist first.
  if (quickButton) setTimeout(() => quickLoaf(quickButton, 'auto'));
}
function quickLoaf(origin: Element, behavior: ScrollBehavior) {
  if (!form || !quantity) return;
  const c = cart();
  const empty =
    c.loaves +
      c.sourdoughs +
      c.wholegrains +
      c.extras +
      c.halves +
      c.croissants +
      c.pains ===
    0;
  if (empty) {
    selectOnce('loaf', origin);
    change(quantity, 1, origin);
  }
  const target = form.querySelector<HTMLElement>('.delivery-choice') || form;
  target.scrollIntoView({ behavior, block: 'start' });
}
// The product card adds the size picked (whole = 2 halves, half = 1).
function addStep(button: HTMLElement) {
  if (button.dataset.add !== 'banana') return 1;
  if (button.dataset.halves) return Number(button.dataset.halves);
  const size = document.querySelector<HTMLInputElement>(
    'input[name=banana-size]:checked',
  );
  return Number(size?.value || 2);
}
let started = false;
function startOnce() {
  if (started) return;
  started = true;
  track('start_reservation');
}
const priceOf = (k: ItemKey) =>
  k === 'loaf' ? prices.loaf : k === 'banana' ? prices.half : prices[k];
// GA4 item of a key: a catalog entry or one of the extra breads.
const itemOf = (key: string) => {
  const extra = extraInputs.find((el) => el.name === key);
  if (extra) return extraItem(extra);
  return key in catalog
    ? catalog[key as ItemKey]
    : { item_id: key, item_name: key };
};
const unitPrice = (key: string) => {
  const extra = extraInputs.find((el) => el.name === key);
  return extra ? Number(extra.dataset.price) : priceOf(key as ItemKey);
};
const bananaCents = (halves: number) =>
  Math.floor(halves / 2) * prices.whole + (halves % 2) * prices.half;
const keyOf = (input: HTMLInputElement): string =>
  extraKeys.has(input.name)
    ? input.name
    : ((
        [
          [banana, 'banana'],
          [sourdough, 'sourdough'],
          [wholegrain, 'wholegrain'],
          [croissant, 'croissant'],
          [pain, 'pain'],
        ] as const
      ).find(([el]) => el === input)?.[1] ?? 'loaf');
// Which list a button belongs to, for GA4's select_item.
const listOf = (el: Element) =>
  el.closest('#combina')
    ? 'combina'
    : el.closest('#reservation-form')
      ? 'ticket'
      : 'carta';
const selected = new Set<string>();
function selectOnce(key: string, origin: Element) {
  if (selected.has(key)) return;
  selected.add(key);
  ga4('select_item', {
    ecommerce: {
      item_list_name: listOf(origin),
      items: [itemOf(key)],
    },
  });
}
// begin_checkout: the order has something in it and the ticket is in use.
let checkoutBegun = false;
function beginCheckout() {
  const c = cart();
  if (checkoutBegun || c.total === 0) return;
  checkoutBegun = true;
  ga4('begin_checkout', {
    ecommerce: { currency: 'EUR', value: c.total / 100, items: cartItems() },
  });
}
function cartItems() {
  const c = cart();
  return [
    c.loaves && {
      ...catalog.loaf,
      price: prices.loaf / 100,
      quantity: c.loaves,
    },
    c.sourdoughs && {
      ...catalog.sourdough,
      price: prices.sourdough / 100,
      quantity: c.sourdoughs,
    },
    c.wholegrains && {
      ...catalog.wholegrain,
      price: prices.wholegrain / 100,
      quantity: c.wholegrains,
    },
    ...extraInputs.map(
      (el) =>
        read(el) && {
          ...extraItem(el),
          price: Number(el.dataset.price) / 100,
          quantity: read(el),
        },
    ),
    c.halves && {
      ...catalog.banana,
      price: bananaCents(c.halves) / c.halves / 100,
      quantity: c.halves,
    },
    c.croissants && {
      ...catalog.croissant,
      price: prices.croissant / 100,
      quantity: c.croissants,
    },
    c.pains && {
      ...catalog.pain,
      price: prices.pain / 100,
      quantity: c.pains,
    },
  ].filter(Boolean);
}
function change(
  input: HTMLInputElement | null,
  delta: number,
  origin: Element,
) {
  if (!input) return;
  const next = Math.min(maxOf(input), Math.max(0, read(input) + delta));
  if (next === read(input)) return;
  const before = cart().total;
  const units = next - read(input);
  input.value = String(next);
  pairPacks();
  if (delta > 0) startOnce();
  render(delta > 0 ? origin : null);
  const value = Math.abs(cart().total - before) / 100;
  const key = keyOf(input);
  ga4(units > 0 ? 'add_to_cart' : 'remove_from_cart', {
    ecommerce: {
      currency: 'EUR',
      value,
      items: [
        {
          ...itemOf(key),
          // Banana bread counts in halves (GA4 wants whole quantities).
          quantity: Math.abs(units),
          price:
            key === 'banana' ? value / Math.abs(units) : unitPrice(key) / 100,
        },
      ],
    },
  });
}
document
  .querySelectorAll<HTMLButtonElement>('[data-step]')
  .forEach((button) =>
    button.addEventListener('click', () =>
      change(fieldOf(button), Number(button.dataset.step), button),
    ),
  );
document.querySelectorAll<HTMLButtonElement>('[data-add]').forEach((button) =>
  button.addEventListener('click', () => {
    const input = fieldOf(button);
    const step = addStep(button);
    // A whole mould when only a half is left: add what remains.
    const room = maxOf(input) - read(input);
    if (input) selectOnce(keyOf(input), button);
    change(input, Math.min(step, room), button);
  }),
);
// A set of products in one tap (the Christmas present): `key:units,…`,
// banana bread in halves. Each part only up to what is left.
document
  .querySelectorAll<HTMLButtonElement>('[data-bundle]')
  .forEach((button) =>
    button.addEventListener('click', () => {
      for (const part of (button.dataset.bundle || '').split(',')) {
        const [key, units] = part.split(':');
        const input = fields[key!] || null;
        if (!input) continue;
        selectOnce(keyOf(input), button);
        change(input, Number(units), button);
      }
      // «Added ✓» for a moment: the box went into the order above.
      const label = button.querySelector<HTMLElement>('[data-label]');
      if (label && button.dataset.added) {
        label.dataset.text ??= label.textContent || '';
        label.textContent = button.dataset.added;
        button.classList.add('is-added');
        setTimeout(() => {
          label.textContent = label.dataset.text || '';
          button.classList.remove('is-added');
        }, 1800);
      }
    }),
  );
document
  .querySelectorAll<HTMLButtonElement>('[data-sub]')
  .forEach((button) =>
    button.addEventListener('click', () => change(fieldOf(button), -1, button)),
  );
document
  .querySelectorAll<HTMLInputElement>('input[name=banana-size]')
  .forEach((r) => r.addEventListener('change', () => render()));
quantity?.addEventListener('input', () => render());

/* ---- Píldora flotante: aparece con el pedido (o, en el móvil, al dejar
   atrás la portada) y se aparta cuando el tiquet ya está a la vista. ---- */
const pill = document.querySelector<HTMLElement>('[data-pill]');
const seen = { hero: true, reserve: false };
function updatePill() {
  if (!pill) return;
  const hasItems = pill.classList.contains('has-items');
  const mobile = matchMedia('(max-width: 720px)').matches;
  // With the bake open it shows up once there is something in the order; when
  // closed, on the phone, it keeps the "notify me" link at hand.
  const nudge = pill.dataset.open !== 'true' && mobile && !seen.hero;
  const show = !seen.reserve && (hasItems || nudge);
  pill.classList.toggle('is-visible', show);
}
if (pill) {
  // The pill steps aside once the ticket itself is on screen (not just the
  // heading of its section), so it keeps pointing to the form until then.
  const reserve = form || document.querySelector('#reserva');
  const watch = new IntersectionObserver((entries) => {
    for (const e of entries) {
      if (e.target === reserve) seen.reserve = e.isIntersecting;
      else seen.hero = e.isIntersecting;
    }
    updatePill();
  });
  const hero = document.querySelector('.alive, .hero');
  if (hero) watch.observe(hero);
  if (reserve) watch.observe(reserve);
}
/* ---- Cuenta atrás hasta el cierre: «Cierra en 2 d 5 h». ---- */
// The bake on show and, at Christmas, the next early bake: each its own.
const countdowns = [
  ...document.querySelectorAll<HTMLElement>('[data-countdown]'),
];
function tick() {
  for (const countdown of countdowns) {
    const left = Date.parse(countdown.dataset.countdown!) - Date.now();
    if (!(left > 0)) {
      countdown.hidden = true;
      continue;
    }
    const min = Math.floor(left / 60000);
    const d = Math.floor(min / 1440);
    const h = Math.floor((min % 1440) / 60);
    const m = min % 60;
    const text = d ? `${d} d ${h} h` : h ? `${h} h ${m} min` : `${m} min`;
    countdown.textContent = `${countdown.dataset.countdownLabel} `;
    const strong = document.createElement('b');
    strong.textContent = text;
    countdown.append(strong);
    countdown.hidden = false;
  }
}
if (countdowns.length) {
  tick();
  setInterval(tick, 30000);
}
render();
form?.addEventListener('focusin', startOnce, { once: true });
// form_start: the first time someone types their details (town, address,
// name, email or phone), not the quantity buttons.
let formStarted = false;
form?.addEventListener('focusin', (e) => {
  const el = e.target as HTMLElement;
  if (formStarted || !el.matches('select, input:not([type=number])')) return;
  if ((el as HTMLInputElement).type === 'checkbox') return;
  formStarted = true;
  beginCheckout();
  track('form_start');
});
// begin_checkout as soon as the ticket is on screen with something in it.
if (form)
  new IntersectionObserver(
    (entries, obs) => {
      if (entries.some((e) => e.isIntersecting) && cart().total > 0) {
        beginCheckout();
        obs.disconnect();
      }
    },
    { threshold: 0.25 },
  ).observe(form);
window.addEventListener('molla:cart', () => {
  // Something added while the ticket is already on screen.
  const box = form?.getBoundingClientRect();
  if (!checkoutBegun && box && box.top < innerHeight && box.bottom > 0)
    beginCheckout();
});
// The confirmation on the page: right after ordering, or when the buyer
// comes back from paying by card.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function showConfirmation(order: any, gaItems = cartItems()) {
  form!.hidden = true;
  const result = document.querySelector<HTMLElement>('#confirmation')!;
  const heading = document.createElement('h3');
  heading.textContent = order.demo
    ? isCa
      ? 'Així serà la teva confirmació.'
      : isEn
        ? 'This is what your confirmation will look like.'
        : 'Así será tu confirmación.'
    : isCa
      ? 'La teva comanda ja té el teu nom.'
      : isEn
        ? 'Your order has your name on it.'
        : 'Tu pedido ya tiene tu nombre.';
  const intro = document.createElement('p');
  intro.textContent = order.demo
    ? isCa
      ? 'Reserva de prova completada. No has encarregat res ni rebràs cap correu.'
      : isEn
        ? 'Test order completed. You haven’t ordered anything and you won’t receive an email.'
        : 'Reserva de prueba completada. No has encargado nada ni recibirás un email.'
    : isCa
      ? 'Reserva confirmada. Guarda aquestes dades per a la recollida.'
      : isEn
        ? 'Order confirmed. Keep these details for pickup.'
        : 'Reserva confirmada. Guarda estos datos para la recogida.';
  const details = document.createElement('div');
  details.className = 'confirmation-details';
  const date = new Intl.DateTimeFormat(
    isCa ? 'ca-ES' : isEn ? 'en-GB' : 'es-ES',
    {
      timeZone: 'Europe/Madrid',
      dateStyle: 'full',
    },
  ).format(new Date(order.pickupDate));
  const lines = (order.items as { quantity: number; name: string }[]).map(
    (i) => `${i.quantity} × ${i.name}`,
  );
  const home = order.delivery as { address: string } | undefined;
  // «(envío 1,50 €)»: the fee inside the total, when there is one.
  const fee = Number(order.shipping || 0);
  const feeNote = fee
    ? ` (${isCa ? 'enviament' : isEn ? 'delivery' : 'envío'} ${money(fee)})`
    : '';
  // How it is paid: already by card, or Bizum or cash when it arrives.
  const bizum = order.payment === 'bizum' ? ' · Bizum' : '';
  const payNote = order.paid
    ? isCa
      ? 'Pagat amb targeta'
      : isEn
        ? 'Paid by card'
        : 'Pagado con tarjeta'
    : home
      ? isCa
        ? `Pagament en rebre-la${bizum}`
        : isEn
          ? `Pay on delivery${bizum}`
          : `Pago al recibirlo${bizum}`
      : isCa
        ? `Pagament en recollir${bizum}`
        : isEn
          ? `Pay on pickup${bizum}`
          : `Pago al recoger${bizum}`;
  for (const line of [
    lines.join(' · '),
    `Total: ${money(order.total)}${home ? feeNote : ''} · ${payNote}`,
    date,
    windowFor(order.pickupWindow || '', isEn ? 'en' : undefined) ||
      (isCa
        ? 'Horari de recollida confirmat amb la comanda'
        : isEn
          ? 'Pickup time confirmed with the order'
          : 'Horario de recogida confirmado con el pedido'),
    home
      ? `${order.pickupAddress} · ${home.address}`
      : order.pickupAddress ||
        (isCa
          ? 'Davant del Mercat de la Muntanyeta, Sant Boi de Llobregat'
          : isEn
            ? 'In front of the Mercat de la Muntanyeta, Sant Boi de Llobregat'
            : 'Delante del Mercat de la Muntanyeta, Sant Boi de Llobregat'),
    home
      ? isCa
        ? 'Te la porto a casa dins de la franja.'
        : isEn
          ? 'I’ll bring it to your home within the slot.'
          : 'Te lo llevo a casa dentro de la franja.'
      : isCa
        ? 'T’espero davant del Mercat de la Muntanyeta.'
        : isEn
          ? 'I’ll be in front of the Mercat de la Muntanyeta.'
          : 'Te espero delante del Mercat de la Muntanyeta.',
  ].filter(Boolean)) {
    const row = document.createElement('div');
    row.textContent = line;
    details.append(row);
  }
  const ref = document.createElement('p');
  ref.className = 'confirmation-ref';
  // Home delivery has nothing to pick up: it is the order's code.
  const codeLabel = home
    ? isCa
      ? 'Codi de comanda'
      : isEn
        ? 'Order code'
        : 'Código de pedido'
    : isCa
      ? 'Codi de recollida'
      : isEn
        ? 'Pickup code'
        : 'Código de recogida';
  ref.textContent = `${codeLabel}: ${order.code}`;
  const save = document.createElement('button');
  save.className = 'button';
  save.type = 'button';
  save.textContent = isCa
    ? 'Desar o imprimir la confirmació'
    : isEn
      ? 'Save or print the confirmation'
      : 'Guardar o imprimir confirmación';
  save.addEventListener('click', () => window.print());
  result.replaceChildren(heading, intro, details, ref, save);
  // The confirmation by WhatsApp, without a paid API: the buyer sends the
  // baker a message with the order already written and gets the reply in
  // the same chat. It is the only confirmation when no email was given.
  if (result.dataset.whatsapp && !order.demo) {
    const name = String(
      order.name || new FormData(form!).get('name') || '',
    ).trim();
    const text = isCa
      ? `Hola! Sóc ${name}. He reservat ${lines.join(', ')} per a ${date}. Codi ${order.code}.`
      : isEn
        ? `Hi! I’m ${name}. I’ve ordered ${lines.join(', ')} for ${date}. Code ${order.code}.`
        : `¡Hola! Soy ${name}. He reservado ${lines.join(', ')} para el ${date}. Código ${order.code}.`;
    const chat = document.createElement('a');
    chat.className = 'button button-ghost confirmation-whatsapp';
    chat.href = `https://wa.me/${result.dataset.whatsapp}?text=${encodeURIComponent(text)}`;
    chat.target = '_blank';
    chat.rel = 'noopener noreferrer';
    chat.dataset.event = 'click_whatsapp';
    chat.textContent = isCa
      ? 'Rebre la confirmació per WhatsApp ↗'
      : isEn
        ? 'Get the confirmation on WhatsApp ↗'
        : 'Recibir la confirmación por WhatsApp ↗';
    chat.addEventListener('click', () =>
      track('click_whatsapp', { placement: 'confirmation' }),
    );
    result.append(chat);
  }
  if (order.contact) {
    const support = document.createElement('a');
    support.className = 'text-link';
    support.href = `mailto:${order.contact}?subject=${encodeURIComponent((isEn ? 'Order ' : 'Reserva ') + order.code)}`;
    support.textContent = isCa
      ? 'Consultar o canviar la reserva ↗'
      : isEn
        ? 'Ask about or change my order ↗'
        : 'Consultar o cambiar mi reserva ↗';
    result.append(support);
  }
  // Pa fix right after ordering bread: the moment it is easiest to say yes.
  // The button opens the Pa fix form already filled in with this order.
  const c = cart();
  const fixCard = c.loaves + c.sourdoughs + c.wholegrains + c.extras > 0;
  if (fixCard) {
    const data = new FormData(form!);
    const weekday = new Date(order.pickupDate).getUTCDay();
    const prefill = {
      delivery: String(data.get('delivery') || ''),
      town: String(data.get('town') || ''),
      address: String(data.get('address') || ''),
      name: String(data.get('name') || ''),
      phone: String(data.get('phone') || ''),
      email: String(data.get('email') || ''),
      day: weekday === 3 ? 'wed' : weekday === 6 ? 'sat' : '',
      // The same breads as this order, ready to change.
      ...Object.fromEntries(
        [
          'quantity',
          'sourdough',
          'wholegrain',
          'banana',
          'croissant',
          'pain',
          ...extraInputs.map((el) => el.name),
        ].map((name) => [name, String(data.get(name) || '0')]),
      ),
      pa_de_coca: String(
        Number(data.get('pa_de_coca') || 0) +
          2 * Number(data.get('pa_de_coca_pack') || 0),
      ),
      plan: 'custom',
    };
    const fix = document.createElement('div');
    fix.className = 'confirmation-fix';
    const fixKicker = document.createElement('p');
    fixKicker.className = 'invite-kicker';
    fixKicker.textContent = isCa
      ? 'Pa fix'
      : isEn
        ? 'Weekly bread'
        : 'Pan fijo';
    const fixTitle = document.createElement('p');
    fixTitle.className = 'invite-title';
    const fixStrong = document.createElement('strong');
    fixStrong.textContent = isCa
      ? 'Cada setmana,'
      : isEn
        ? 'Every week,'
        : 'Cada semana,';
    const fixEm = document.createElement('em');
    fixEm.textContent = isCa
      ? 'sense pensar-hi.'
      : isEn
        ? 'without a thought.'
        : 'sin pensarlo.';
    fixTitle.append(fixStrong, ' ', fixEm);
    const fixText = document.createElement('p');
    fixText.className = 'invite-text';
    const price = money(prices.loaf);
    fixText.textContent = isCa
      ? `El mateix pa, el mateix dia: ${price} el pa, enviament gratis, i saltes o cancel·les des dels teus correus.`
      : isEn
        ? `The same bread, on the same day: ${price} a loaf, free delivery, and you skip or cancel from your emails.`
        : `El mismo pan, el mismo día: ${price} la hogaza, envío gratis, y saltas o cancelas desde tus emails.`;
    const fixLink = document.createElement('a');
    fixLink.className = 'button button-orange';
    fixLink.href = isCa
      ? '/pa-fix'
      : isEn
        ? '/en/weekly-bread'
        : '/es/pan-fijo';
    fixLink.textContent = isCa
      ? 'Vull el Pa fix →'
      : isEn
        ? 'I want weekly bread →'
        : 'Quiero el Pan fijo →';
    fixLink.addEventListener('click', () => {
      try {
        sessionStorage.setItem('molla-fix', JSON.stringify(prefill));
      } catch {}
    });
    fix.append(fixKicker, fixTitle, fixText, fixLink);
    result.append(fix);
  }
  // "Convida un veí": gifts this order carries and the buyer's own link.
  const gifts = [
    order.invited
      ? isCa
        ? '🎁 Amb aquesta comanda tens un croissant de regal.'
        : isEn
          ? '🎁 This order comes with a free croissant.'
          : '🎁 Con este pedido tienes un croissant de regalo.'
      : '',
    order.referralGifts
      ? isCa
        ? `🎁 Inclou ${order.referralGifts} croissant${order.referralGifts > 1 ? 's' : ''} de regal per haver convidat.`
        : isEn
          ? `🎁 Includes ${order.referralGifts} free croissant${order.referralGifts > 1 ? 's' : ''} for inviting someone.`
          : `🎁 Incluye ${order.referralGifts} croissant${order.referralGifts > 1 ? 's' : ''} de regalo por haber invitado.`
      : '',
  ].filter(Boolean);
  for (const line of gifts) {
    const row = document.createElement('p');
    row.className = 'confirmation-gift';
    row.textContent = line;
    result.append(row);
  }
  if (order.referralCode) {
    const invite = new URL(location.origin + location.pathname);
    invite.searchParams.set('ref', order.referralCode);
    invite.searchParams.set('utm_source', 'referral');
    invite.searchParams.set('utm_campaign', 'convida');
    // A card like the one in the emails: the moment right after ordering
    // is when people share most.
    const card = document.createElement('div');
    card.className = 'invite-card';
    const kicker = document.createElement('p');
    kicker.className = 'invite-kicker';
    kicker.textContent = isCa
      ? 'Convida un veí · Un croissant per a cadascú'
      : isEn
        ? 'Invite a neighbour · A croissant for each of you'
        : 'Invita a un vecino · Un croissant para cada uno';
    const title = document.createElement('p');
    title.className = 'invite-title';
    const strong = document.createElement('strong');
    strong.textContent = isCa
      ? 'Un veí, '
      : isEn
        ? 'One neighbour, '
        : 'Un vecino, ';
    const em = document.createElement('em');
    em.textContent = isEn ? 'two croissants.' : 'dos croissants.';
    title.append(strong, em);
    const pitch = document.createElement('p');
    pitch.className = 'invite-text';
    pitch.textContent = isCa
      ? 'Amb la seva primera comanda pel teu enllaç tindrà un croissant de regal, i tu un altre a la teva propera comanda quan l’hi entregui.'
      : isEn
        ? 'With their first order through your link they get a free croissant, and you get another with your next order once I deliver theirs.'
        : 'Con su primer pedido por tu enlace tendrá un croissant de regalo, y tú otro en tu siguiente pedido cuando se lo entregue.';
    const share = document.createElement('a');
    share.className = 'button button-orange';
    share.target = '_blank';
    share.rel = 'noopener noreferrer';
    share.href = `https://wa.me/?text=${encodeURIComponent(
      (isCa
        ? 'Et convido a provar el pa de Molla, un obrador de Santa Coloma de Cervelló: fermentació lenta i te’l porten a casa. Amb la primera comanda tens un croissant de regal: '
        : isEn
          ? 'Try the bread from Molla, a small bakery in Santa Coloma de Cervelló: slow fermentation and they bring it to your door. Your first order comes with a free croissant: '
          : 'Te invito a probar el pan de Molla, un obrador de Santa Coloma de Cervelló: fermentación lenta y te lo llevan a casa. Con tu primer pedido tienes un croissant de regalo: ') +
        invite.href,
    )}`;
    share.textContent = isCa
      ? 'Enviar la invitació per WhatsApp ↗'
      : isEn
        ? 'Send the invitation on WhatsApp ↗'
        : 'Enviar la invitación por WhatsApp ↗';
    share.dataset.invite = invite.href;
    const copyRow = document.createElement('div');
    copyRow.className = 'invite-copy';
    const field = document.createElement('input');
    field.readOnly = true;
    // Short to read; the copy button copies the full, tagged link.
    field.value = `${location.host.replace(/^www\./, '')}/?ref=${order.referralCode}`;
    field.setAttribute(
      'aria-label',
      isCa
        ? 'El teu enllaç d’invitació'
        : isEn
          ? 'Your invitation link'
          : 'Tu enlace de invitación',
    );
    const copy = document.createElement('button');
    copy.type = 'button';
    copy.className = 'invite-copy-button';
    const copyLabel = isCa
      ? 'Copiar l’enllaç'
      : isEn
        ? 'Copy the link'
        : 'Copiar el enlace';
    copy.textContent = copyLabel;
    copy.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(invite.href);
      } catch {
        // Without clipboard access the link stays selected to copy by hand.
        field.select();
        return;
      }
      copy.textContent = isCa ? 'Copiat ✓' : isEn ? 'Copied ✓' : 'Copiado ✓';
      setTimeout(() => (copy.textContent = copyLabel), 2500);
    });
    copyRow.append(field, copy);
    card.append(kicker, title, pitch, share, copyRow);
    result.append(card);
  }
  // Word of mouth: a ready-made message for a neighbour, tagged so the
  // visits it brings show up as their own campaign.
  else if (!order.demo) {
    const invite = new URL(location.origin + location.pathname);
    invite.searchParams.set('utm_source', 'whatsapp');
    invite.searchParams.set('utm_campaign', 'vecino');
    const share = document.createElement('a');
    share.className = 'text-link';
    share.target = '_blank';
    share.rel = 'noopener noreferrer';
    share.href = `https://wa.me/?text=${encodeURIComponent(
      (isCa
        ? 'Acabo de fer una comanda a Molla, un obrador de pa i brioixeria artesans de Santa Coloma de Cervelló. Te la porten a casa dimecres o dissabte a 22 poblacions del Baix Llobregat: '
        : isEn
          ? 'I’ve just ordered from Molla, a small artisan bread and pastry bakery in Santa Coloma de Cervelló. They deliver on Wednesday or Saturday in 22 towns across the Baix Llobregat: '
          : 'Acabo de hacer un pedido en Molla, un obrador de pan y bollería artesanos de Santa Coloma de Cervelló. Te lo llevan a casa el miércoles o el sábado en 22 poblaciones del Baix Llobregat: ') +
        invite.href,
    )}`;
    share.textContent = isCa
      ? 'Passa-ho a un veí per WhatsApp ↗'
      : isEn
        ? 'Pass it on to a neighbour on WhatsApp ↗'
        : 'Pásaselo a un vecino por WhatsApp ↗';
    result.append(share);
  }
  // Without bread in the order, Pa fix is only a quiet link at the end.
  const fix = document.createElement('a');
  fix.hidden = fixCard;
  fix.className = 'text-link';
  fix.href = isCa ? '/pa-fix' : isEn ? '/en/weekly-bread' : '/es/pan-fijo';
  fix.textContent = isCa
    ? 'El vols cada setmana? Pa fix →'
    : isEn
      ? 'Want it every week? Weekly bread →'
      : '¿Lo quieres cada semana? Pan fijo →';
  result.append(fix);
  result.hidden = false;
  result.focus();
  pill?.classList.remove('has-items', 'is-visible');
  pill?.remove();
  document
    .querySelectorAll<HTMLElement>('[data-cart-count]')
    .forEach((el) => (el.hidden = true));
  window.dispatchEvent(new CustomEvent('molla:confirmed'));
  track('reservation_completed', {
    quantity: order.quantity,
    total: order.total,
  });
  // GA4's conversion: a confirmed booking saved in the database (paid on
  // delivery). Never sent for demo orders or for a code already counted.
  if (!order.demo && purchaseOnce(order.code)) {
    beginCheckout();
    ga4('purchase', {
      delivery_type: order.delivery ? 'home' : 'pickup',
      first_order: order.firstOrder ? 'yes' : 'no',
      ecommerce: {
        transaction_id: order.code,
        currency: 'EUR',
        // GA4 keeps the delivery fee out of the value.
        value: (order.total - Number(order.shipping || 0)) / 100,
        shipping: Number(order.shipping || 0) / 100,
        items: gaItems,
      },
    });
  }
}
// One purchase per order code, even if the confirmation is shown again.
function purchaseOnce(code: string) {
  try {
    const sent = JSON.parse(sessionStorage.getItem('molla-orders') || '[]');
    if (sent.includes(code)) return false;
    sessionStorage.setItem('molla-orders', JSON.stringify([...sent, code]));
  } catch {}
  return true;
}
async function submit(target: HTMLFormElement) {
  const response = await fetch(target.action, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(Object.fromEntries(new FormData(target))),
    signal: AbortSignal.timeout(20000),
  });
  let data;
  try {
    data = await response.json();
  } catch {
    throw new Error(
      isCa
        ? 'No s’ha pogut processar la sol·licitud. Torna-ho a provar.'
        : isEn
          ? 'We could not process the request. Please try again.'
          : 'No se ha podido procesar la solicitud. Vuelve a intentarlo.',
    );
  }
  if (!response.ok)
    throw new Error(
      data.error ||
        (isCa
          ? 'No s’ha pogut desar. Torna-ho a provar.'
          : isEn
            ? 'We could not save it. Please try again.'
            : 'No se ha podido guardar. Vuelve a intentarlo.'),
    );
  return data;
}
function showError(target: HTMLFormElement, error: unknown) {
  const el = target.querySelector<HTMLElement>('.form-error');
  if (!el) return;
  el.textContent =
    error instanceof Error && error.name !== 'TimeoutError'
      ? error.message
      : isCa
        ? 'La connexió va lenta. Torna-ho a provar; no duplicarem la reserva.'
        : isEn
          ? 'The connection is slow. Please try again; we won’t duplicate your order.'
          : 'La conexión está tardando. Vuelve a intentarlo; no duplicaremos tu reserva.';
  el.hidden = false;
  el.focus();
}
// Home delivery asks for the town and street; pickup does not.
function syncDelivery(target: HTMLFormElement | null) {
  const homeFields = target?.querySelector<HTMLElement>('[data-home-fields]');
  if (!target || !homeFields) return;
  // The order form starts with neither chosen: nothing shows until then.
  const choice = target.querySelector<HTMLInputElement>(
    'input[name=delivery]:checked',
  )?.value;
  const home = choice === 'home';
  homeFields.hidden = !home;
  // Pickup names the place instead: in front of the Mercat de la Muntanyeta.
  const pickupFields = target.querySelector<HTMLElement>(
    '[data-pickup-fields]',
  );
  if (pickupFields) pickupFields.hidden = choice !== 'pickup';
  // Wednesday's two slots are for both, with the hours of each.
  const slotFields = target.querySelector<HTMLElement>('[data-slot-fields]');
  if (slotFields) slotFields.hidden = !choice;
  if (choice) target.dataset.delivery = choice;
  homeFields
    .querySelectorAll<HTMLInputElement | HTMLSelectElement>('input, select')
    .forEach((el) => (el.disabled = !home));
}
const subscriptionForm =
  document.querySelector<HTMLFormElement>('#subscription-form');
for (const target of [form, subscriptionForm]) {
  target
    ?.querySelectorAll('input[name=delivery]')
    .forEach((el) => el.addEventListener('change', () => syncDelivery(target)));
  syncDelivery(target);
}
// The fee follows the delivery choice and the town.
form
  ?.querySelectorAll('input[name=delivery], select[name=town]')
  .forEach((el) => el.addEventListener('change', () => render()));
// Counted on the click, before the browser's own required-field check, so
// /gestio shows who tried to send the form and not only who got through.
form
  ?.querySelector('button[type=submit]')
  ?.addEventListener('click', () => track('reservation_submit'));
// The page checks the fields itself and says what is missing next to the
// button, in its own language: the browser's bubble is easy to miss on a
// phone (and speaks the phone's language), and the order looked stuck.
// Without JavaScript the browser still checks them.
if (form) form.noValidate = true;
const fieldWords = messages[isCa ? 'ca' : isEn ? 'en' : 'es'];
const fieldMessage = (el: HTMLInputElement | HTMLSelectElement) => {
  const key = el.name as keyof typeof fieldWords;
  return key in fieldWords ? fieldWords[key] : fieldWords.invalid;
};
function firstInvalid(target: HTMLFormElement) {
  for (const el of target.querySelectorAll('[aria-invalid]')) {
    el.removeAttribute('aria-invalid');
  }
  return (
    [
      ...target.querySelectorAll<HTMLInputElement | HTMLSelectElement>(
        'input, select, textarea',
      ),
    ].find((el) => el.willValidate && !el.checkValidity()) ?? null
  );
}
form?.addEventListener('submit', async (event) => {
  event.preventDefault();
  const button = form.querySelector<HTMLButtonElement>('button[type=submit]')!;
  if (button.disabled) return;
  const c = cart();
  // Pastries alone are a valid order (the server accepts them too).
  if (
    c.loaves +
      c.sourdoughs +
      c.wholegrains +
      c.extras +
      c.halves +
      c.croissants +
      c.pains ===
    0
  ) {
    track('reservation_error');
    showError(form, new Error(words.empty));
    return;
  }
  const missing = firstInvalid(form);
  if (missing) {
    track('reservation_error');
    // A choice (pickup or home) is marked as a whole, and told under it.
    const marked =
      (missing instanceof HTMLInputElement &&
        missing.type === 'radio' &&
        missing.closest<HTMLElement>('[role=radiogroup]')) ||
      missing;
    marked.setAttribute('aria-invalid', 'true');
    showError(form, new Error(fieldMessage(missing)));
    // The same words right under the field, which may be far from the button.
    let note = form.querySelector<HTMLElement>('.field-error');
    if (!note) {
      note = document.createElement('span');
      note.className = 'field-error';
    }
    note.textContent = fieldMessage(missing);
    note.hidden = false;
    marked.after(note);
    // The field itself, so the customer can type straight away.
    marked.scrollIntoView({ block: 'center' });
    missing.focus({ preventScroll: true });
    const fixed = () => {
      if (!missing.checkValidity()) return;
      marked.removeAttribute('aria-invalid');
      if (note) note.hidden = true;
      // The same words by the button go too: they would still say it.
      form.querySelector<HTMLElement>('.form-error')!.hidden = true;
      marked.removeEventListener('input', fixed);
      marked.removeEventListener('change', fixed);
    };
    marked.addEventListener('input', fixed);
    marked.addEventListener('change', fixed);
    return;
  }
  if (barcelonaShort(c.total) > 0) {
    track('reservation_error');
    showError(
      form,
      new Error(
        isCa
          ? `A Barcelona reparteixo a partir de ${money(BARCELONA_MINIMUM)} de comanda. Afegeix-hi alguna cosa més o tria la recollida a Sant Boi.`
          : isEn
            ? `Barcelona deliveries start at a ${money(BARCELONA_MINIMUM)} order. Add something else or choose pickup in Sant Boi.`
            : `A Barcelona reparto a partir de ${money(BARCELONA_MINIMUM)} de pedido. Añade algo más o elige la recogida en Sant Boi.`,
      ),
    );
    return;
  }
  button.disabled = true;
  const label = button.textContent;
  button.textContent = isCa
    ? 'Desant la teva reserva…'
    : isEn
      ? 'Saving your order…'
      : 'Guardando tu reserva…';
  form.querySelector<HTMLElement>('.form-error')!.hidden = true;
  try {
    const order = await submit(form);
    // Paying by card: off to Mollie's checkout. The order waits there, and
    // this page shows the confirmation when Mollie sends the buyer back.
    if (order.payment?.checkoutUrl) {
      try {
        sessionStorage.setItem(
          `molla-pay-${order.id}`,
          JSON.stringify(cartItems()),
        );
      } catch {}
      button.textContent = isCa
        ? 'Obrint el pagament…'
        : isEn
          ? 'Opening the payment…'
          : 'Abriendo el pago…';
      track('payment_started');
      location.assign(order.payment.checkoutUrl);
      return;
    }
    showConfirmation(order);
    void refreshBake();
  } catch (error) {
    track('reservation_error');
    showError(form, error);
    button.disabled = false;
    button.textContent = label;
  }
});
// How the order is paid. Card goes to Mollie when ordering, so the button
// says so; Bizum and cash are paid on delivery.
const returnPath = form?.querySelector<HTMLInputElement>(
  'input[name=returnPath]',
);
if (returnPath) returnPath.value = location.pathname;
form
  ?.querySelectorAll('input[name=payment]')
  .forEach((el) => el.addEventListener('change', () => render()));
// Back from Mollie: `?pago=<order>&t=<token>`. The page asks the server,
// which asks Mollie, until the payment is settled (a few seconds at most).
async function paymentReturn() {
  const params = new URLSearchParams(location.search);
  const id = params.get('pago');
  const token = params.get('t');
  if (!form || !id || !token) return;
  // The link is private: it leaves the address bar (and the history).
  params.delete('pago');
  params.delete('t');
  const rest = params.toString();
  history.replaceState(
    null,
    '',
    location.pathname + (rest ? `?${rest}` : '') + '#reservar',
  );
  const error = form.querySelector<HTMLElement>('.form-error');
  const say = (text: string) => {
    if (!error) return;
    error.textContent = text;
    error.hidden = false;
    error.focus();
  };
  form.scrollIntoView({ block: 'start' });
  const waiting = isCa
    ? 'Comprovant el pagament…'
    : isEn
      ? 'Checking the payment…'
      : 'Comprobando el pago…';
  say(waiting);
  let state = 'pending';
  let order: unknown = null;
  for (let i = 0; i < 12 && state === 'pending'; i++) {
    if (i) await new Promise((r) => setTimeout(r, 2500));
    try {
      const r = await fetch(
        `/api/payments/status?order=${encodeURIComponent(id)}&t=${encodeURIComponent(token)}`,
        { cache: 'no-store' },
      );
      const data = await r.json();
      state = data.state || 'pending';
      order = data.order;
      if (state === 'missing') break;
    } catch {}
  }
  if (state === 'paid' && order) {
    if (error) error.hidden = true;
    let items;
    try {
      items = JSON.parse(sessionStorage.getItem(`molla-pay-${id}`) || 'null');
      sessionStorage.removeItem(`molla-pay-${id}`);
    } catch {}
    track('payment_completed');
    showConfirmation(order, items || []);
    void refreshBake();
    return;
  }
  track('payment_failed', { state });
  say(
    state === 'pending'
      ? isCa
        ? 'El pagament encara no s’ha confirmat. Si s’ha cobrat, rebràs la confirmació per correu en uns minuts; si no, torna a fer la comanda.'
        : isEn
          ? 'The payment is not confirmed yet. If it was charged, the confirmation will reach your email in a few minutes; if not, place the order again.'
          : 'El pago todavía no se ha confirmado. Si se ha cobrado, recibirás la confirmación por email en unos minutos; si no, vuelve a hacer el pedido.'
      : isCa
        ? 'El pagament no s’ha completat i no s’ha cobrat res. Pots tornar-ho a provar o triar pagar en rebre-la.'
        : isEn
          ? 'The payment was not completed and nothing was charged. Try again or choose to pay on delivery.'
          : 'El pago no se ha completado y no se ha cobrado nada. Puedes volver a intentarlo o elegir pagar al recibirlo.',
  );
}
void paymentReturn();
const waitlist = document.querySelector<HTMLFormElement>('#waitlist-form');
waitlist?.addEventListener('submit', async (event) => {
  event.preventDefault();
  const button = waitlist.querySelector<HTMLButtonElement>(
    'button[type=submit]',
  )!;
  if (button.disabled) return;
  button.disabled = true;
  const label = button.textContent;
  button.textContent = isCa ? 'Desant…' : isEn ? 'Saving…' : 'Guardando…';
  waitlist.querySelector<HTMLElement>('.form-error')!.hidden = true;
  try {
    const result = await submit(waitlist);
    const success = waitlist.querySelector<HTMLElement>('.waitlist-success')!;
    if (!result.confirm) success.textContent = success.dataset.direct || '';
    success.hidden = false;
    button.textContent = isCa
      ? 'Ja ets a la llista'
      : isEn
        ? 'You’re on the list'
        : 'Ya estás en la lista';
    track('waitlist_signup');
  } catch (error) {
    showError(waitlist, error);
    button.disabled = false;
    button.textContent = label;
  }
});
// «¿Ya tienes Pan fijo?»: the private link, by email.
const linkForm = document.querySelector<HTMLFormElement>('#fix-link-form');
linkForm?.addEventListener('submit', async (event) => {
  event.preventDefault();
  const button = linkForm.querySelector<HTMLButtonElement>(
    'button[type=submit]',
  )!;
  if (button.disabled) return;
  button.disabled = true;
  linkForm.querySelector<HTMLElement>('.form-error')!.hidden = true;
  try {
    await submit(linkForm);
    button.hidden = true;
    linkForm.querySelector<HTMLElement>('.fix-mine-sent')!.hidden = false;
  } catch (error) {
    showError(linkForm, error);
    button.disabled = false;
  }
});
async function refreshBake() {
  try {
    // The bake of this page: the weekly one, or an early (Christmas) bake.
    const id =
      form?.querySelector<HTMLInputElement>('input[name=bakeId]')?.value;
    const response = await fetch(
      id ? `/api/bake?bake=${encodeURIComponent(id)}` : '/api/bake',
      { cache: 'no-store' },
    );
    if (!response.ok) return;
    const b = await response.json();
    // Levels only: «few left» or «sold out», never a count.
    type Kind = 'bread' | 'banana' | 'pastry';
    if (b.state === 'OPEN')
      for (const kind of ['bread', 'banana', 'pastry'] as Kind[]) {
        const level = b[kind]?.level as 'ok' | 'low' | 'out' | undefined;
        if (!level) continue;
        document
          .querySelectorAll<HTMLElement>(`[data-stock="${kind}"]`)
          .forEach((el) => {
            el.dataset.level = level;
            if (kind === 'bread') {
              el.hidden = level !== 'low';
              return;
            }
            el.textContent = words.stock[kind][level];
            el.hidden = !el.textContent;
          });
      }
    if (b.banana && banana) banana.dataset.max = String(b.banana.max);
    if (b.pastry && form) form.dataset.pastryPool = String(b.pastry.max);
    if (b.state !== 'OPEN') {
      const label = document.querySelector('[data-bake-label]');
      if (label)
        label.textContent =
          b.state === 'SOLD_OUT'
            ? isCa
              ? 'Fornada exhaurida'
              : isEn
                ? 'Bake sold out'
                : 'Hornada agotada'
            : b.state === 'UPCOMING'
              ? isCa
                ? 'Propera fornada'
                : isEn
                  ? 'Next bake'
                  : 'Próxima hornada'
              : isCa
                ? 'Comandes tancades'
                : isEn
                  ? 'Orders closed'
                  : 'Pedidos cerrados';
      const cta = document.querySelector<HTMLAnchorElement>('[data-bake-cta]');
      if (cta) {
        cta.href = '#avisame';
        cta.textContent = isCa
          ? 'Avisa’m de la propera ↗'
          : isEn
            ? 'Tell me about the next one ↗'
            : 'Avísame de la próxima ↗';
      }
      if (form && !form.hidden) {
        form.querySelector<HTMLButtonElement>('button[type=submit]')!.disabled =
          true;
        showError(
          form,
          new Error(
            isCa
              ? 'Aquesta fornada ja no admet comandes. Apunta’t a l’avís de la propera, més avall.'
              : isEn
                ? 'This bake is no longer taking orders. Sign up for the next one’s notice, below.'
                : 'Esta hornada ya no admite pedidos. Apúntate al aviso de la próxima, más abajo.',
          ),
        );
      }
    } else if (form && b.bread) {
      form.dataset.breadPool = String(b.bread.max);
    }
    // Keep the order within what is left after other people's reservations.
    for (const input of [
      quantity,
      sourdough,
      wholegrain,
      banana,
      croissant,
      pain,
      ...extraInputs,
    ])
      if (input && read(input) > maxOf(input))
        input.value = String(maxOf(input));
    render();
  } catch {
    /* Server validates availability on every submission. */
  }
}
// The page may come from the CDN cache: refresh on load and when returning to
// it. The transaction remains the final authority.
if (form || document.querySelector('[data-stock]')) void refreshBake();
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') void refreshBake();
});

// ---- Pa fix: join a standing order --------------------------------------
if (subscriptionForm) {
  const sub = subscriptionForm;
  // Coming from an order's confirmation: its details, in the empty fields.
  try {
    const kept = JSON.parse(sessionStorage.getItem('molla-fix') || 'null');
    if (!location.search.includes('alta='))
      sessionStorage.removeItem('molla-fix');
    if (kept) {
      for (const name of ['town', 'address', 'name', 'phone', 'email']) {
        const el = sub.querySelector<HTMLInputElement | HTMLSelectElement>(
          `[name=${name}]`,
        );
        if (el && !el.value && kept[name]) el.value = kept[name];
      }
      for (const name of ['delivery', 'day', 'plan', 'frequency', 'payment']) {
        const radio = sub.querySelector<HTMLInputElement>(
          `input[name=${name}][value="${kept[name]}"]`,
        );
        if (radio && !radio.disabled) {
          radio.checked = true;
          // The address fields follow the delivery (hidden, not required).
          radio.dispatchEvent(new Event('change', { bubbles: true }));
        }
      }
      // Back from a card that was not authorised: everything as it was.
      for (const el of sub.querySelectorAll<HTMLSelectElement>(
        '[data-custom-plan] select',
      ))
        if (kept[el.name]) {
          el.value = String(Math.min(Number(kept[el.name]), 4));
          const more = el.closest('details');
          if (more && el.value !== '0') more.open = true;
        }
      for (const name of ['terms', 'privacy']) {
        const box = sub.querySelector<HTMLInputElement>(`[name=${name}]`);
        if (box && kept[name]) box.checked = true;
      }
    }
  } catch {}
  const total = sub.querySelector<HTMLOutputElement>('#sub-total');
  const chosen = (name: string) =>
    sub.querySelector<HTMLInputElement>(`input[name=${name}]:checked`)?.value;
  // The plan cards set the breads; «a tu medida» shows them all to choose.
  const custom = sub.querySelector<HTMLElement>('[data-custom-plan]')!;
  const breads = [...custom.querySelectorAll<HTMLSelectElement>('select')];
  const syncPlan = () => {
    const card = sub.querySelector<HTMLInputElement>(
      'input[name=plan]:checked',
    );
    const plan = JSON.parse(card?.dataset.plan || 'null');
    custom.hidden = !!plan;
    if (plan) for (const el of breads) el.value = String(plan[el.name] || 0);
    perDelivery();
  };
  // Price of one delivery, in the same halves logic as the order form. Two
  // pieces of pa de coca are a pack, at its own price.
  const perDelivery = () => {
    let cents = 0;
    for (const el of breads) {
      const n = Number(el.value);
      if (el.name === 'banana')
        cents +=
          Math.floor(n / 2) * Number(sub.dataset.whole) +
          (n % 2) * Number(sub.dataset.half);
      else if (el.dataset.pair)
        cents +=
          Math.floor(n / 2) * Number(el.dataset.pair) +
          (n % 2) * Number(el.dataset.price);
      else cents += n * Number(el.dataset.price);
    }
    if (total) total.textContent = money(cents);
    syncTicket();
  };
  // The ticket beside the form: what has been chosen, line by line.
  const lines = sub.querySelector<HTMLElement>('[data-lines]')!;
  const when = sub.querySelector<HTMLElement>('[data-when]')!;
  const label = (name: string) =>
    sub
      .querySelector(`input[name=${name}]:checked`)
      ?.parentElement?.querySelector('strong')?.textContent ?? '';
  function syncTicket() {
    const items = breads
      .filter((el) => el.value !== '0')
      .map((el) => {
        const name = el.labels[0]?.firstChild?.textContent?.trim() ?? '';
        return `${el.selectedOptions[0]!.text.trim()} × ${name}`;
      });
    lines.replaceChildren(
      ...(items.length ? items : [lines.dataset.empty || '']).map((text) => {
        const li = document.createElement('li');
        li.textContent = text;
        return li;
      }),
    );
    when.textContent = `${label('frequency')} · ${label('day')}`;
  }
  sub
    .querySelectorAll('input[name=plan]')
    .forEach((el) => el.addEventListener('change', syncPlan));
  // The button says what comes next: the card, or straight away.
  const submitButton = sub.querySelector<HTMLButtonElement>(
    'button[type=submit]',
  )!;
  const syncPayment = () => {
    submitButton.textContent =
      (chosen('payment') === 'card'
        ? submitButton.dataset.card
        : submitButton.dataset.cash) || submitButton.textContent;
  };
  sub
    .querySelectorAll('input[name=payment]')
    .forEach((el) => el.addEventListener('change', syncPayment));
  syncPayment();
  for (const el of breads) el.addEventListener('change', perDelivery);
  sub
    .querySelectorAll('input[name=day], input[name=frequency]')
    .forEach((el) => el.addEventListener('change', syncTicket));
  syncPlan();
  // Barcelona only gets the Saturday round: choosing it picks Saturday.
  const syncBarcelona = () => {
    const home =
      sub.querySelector<HTMLInputElement>('input[name=delivery]:checked')
        ?.value === 'home';
    const town =
      sub.querySelector<HTMLSelectElement>('select[name=town]')?.value || '';
    const bcn = home && isBarcelona(town);
    const wed = sub.querySelector<HTMLInputElement>(
      'input[name=day][value=wed]',
    );
    const sat = sub.querySelector<HTMLInputElement>(
      'input[name=day][value=sat]',
    );
    if (wed) wed.disabled = bcn;
    if (bcn && sat) sat.checked = true;
    syncTicket();
  };
  sub
    .querySelectorAll('select[name=town], input[name=delivery]')
    .forEach((el) => el.addEventListener('change', syncBarcelona));
  syncBarcelona();
  sub.addEventListener('submit', async (event) => {
    event.preventDefault();
    const button = sub.querySelector<HTMLButtonElement>('button[type=submit]')!;
    if (button.disabled) return;
    button.disabled = true;
    const label = button.textContent;
    button.textContent = isCa ? 'Desant…' : isEn ? 'Saving…' : 'Guardando…';
    sub.querySelector<HTMLElement>('.form-error')!.hidden = true;
    try {
      const data = await submit(sub);
      // By card: off to Mollie to authorise it. The form is kept for this
      // tab, in case the card fails and the customer comes back to it.
      if (data.checkoutUrl) {
        try {
          sessionStorage.setItem(
            'molla-fix',
            JSON.stringify(Object.fromEntries(new FormData(sub))),
          );
        } catch {}
        track('payment_started');
        location.assign(data.checkoutUrl);
        return;
      }
      joined(data);
    } catch (error) {
      showError(sub, error);
      button.disabled = false;
      button.textContent = label;
    }
  });
  function joined(data: {
    firstDay: string;
    firstWindow: string;
    manage: string;
    total: number;
  }) {
    const result = document.querySelector<HTMLElement>('#subscription-result')!;
    const first = result.querySelector<HTMLElement>('[data-first]')!;
    first.textContent = data.firstDay
      ? isCa
        ? `La teva primera entrega: ${data.firstDay}${data.firstWindow ? `, ${data.firstWindow}` : ''}.`
        : isEn
          ? `Your first delivery: ${data.firstDay}${data.firstWindow ? `, ${windowFor(data.firstWindow, 'en')}` : ''}.`
          : `Tu primera entrega: ${data.firstDay}${data.firstWindow ? `, ${data.firstWindow}` : ''}.`
      : isCa
        ? 'Començaràs amb la propera fornada del teu dia. T’aviso per correu.'
        : isEn
          ? 'You’ll start with the next bake of your day. I’ll let you know by email.'
          : 'Empezarás con la próxima hornada de tu día. Te aviso por email.';
    result.querySelector<HTMLAnchorElement>('[data-manage]')!.href =
      data.manage;
    sub.hidden = true;
    result.hidden = false;
    result.focus();
    track('subscription_completed', { total: data.total });
  }
  // Back from Mollie: `?alta=<token>`. The page asks the server, which asks
  // Mollie, until the card is authorised (a few seconds at most).
  const cardReturn = async (token: string) => {
    // The link is private: it leaves the address bar (and the history).
    history.replaceState(null, '', location.pathname);
    const wait = document.querySelector<HTMLElement>('#subscription-wait')!;
    sub.hidden = true;
    wait.hidden = false;
    wait.scrollIntoView({ block: 'center' });
    let state = 'pending';
    let data = null;
    for (let i = 0; i < 12 && state === 'pending'; i++) {
      if (i) await new Promise((r) => setTimeout(r, 2500));
      try {
        const r = await fetch(
          `/api/subscriptions/status?t=${encodeURIComponent(token)}&lang=${document.documentElement.lang}`,
          { cache: 'no-store' },
        );
        const answer = await r.json();
        state = answer.state || 'pending';
        data = answer.subscription;
      } catch {}
    }
    wait.hidden = true;
    if (state === 'ready' && data) {
      try {
        sessionStorage.removeItem('molla-fix');
      } catch {}
      track('payment_completed');
      joined(data);
      return;
    }
    track('payment_failed', { state });
    sub.hidden = false;
    showError(
      sub,
      new Error(
        state === 'pending'
          ? isCa
            ? 'El teu banc encara no ha respost. Si has autoritzat la targeta, rebràs un correu en uns minuts; si no, torna-ho a provar.'
            : isEn
              ? 'Your bank has not answered yet. If you authorised the card, you’ll get an email in a few minutes; if not, try again.'
              : 'Tu banco todavía no ha respondido. Si has autorizado la tarjeta, recibirás un email en unos minutos; si no, vuelve a intentarlo.'
          : isCa
            ? 'La targeta no s’ha autoritzat i no s’ha cobrat res. Pots tornar-ho a provar o triar pagar en rebre’l.'
            : isEn
              ? 'The card was not authorised and nothing was charged. Try again or choose to pay when you get it.'
              : 'La tarjeta no se ha autorizado y no se ha cobrado nada. Puedes volver a intentarlo o elegir pagar al recibirlo.',
      ),
    );
  };
  // Back with the browser's button from Mollie, on the page as it was left.
  window.addEventListener('pageshow', (event) => {
    if (!event.persisted) return;
    submitButton.disabled = false;
    syncPayment();
  });
  const back = new URLSearchParams(location.search).get('alta');
  if (back) void cardReturn(back);
}
// The pa fix on the home page opens in place. The links to it (header, hero
// or a shared #pa-fix address) open it too.
const fixPanel = document.querySelector<HTMLDetailsElement>('[data-fix]');
if (fixPanel) {
  const openFix = () => {
    fixPanel.open = true;
  };
  document
    .querySelectorAll('a[href="#pa-fix"]')
    .forEach((el) => el.addEventListener('click', openFix));
  if (location.hash === '#pa-fix') openFix();
}
// The price follows the plan chosen.
const fixConfig = document.querySelector<HTMLFormElement>('[data-fix-config]');
if (fixConfig) {
  const out = fixConfig.querySelector<HTMLOutputElement>('output')!;
  const show = () => {
    const plan = fixConfig.querySelector<HTMLInputElement>(
      'input[name=plan]:checked',
    );
    if (plan)
      out.textContent = plan.dataset.price
        ? money(Number(plan.dataset.price))
        : plan.dataset.label || '';
  };
  fixConfig.addEventListener('change', show);
  show();
}

/* ---- Ressenyes: un cartell a la vegada, triat des de l'índex (pestanyes
   accessibles), amb les fletxes o lliscant. Sense JS es veuen totes. ---- */
const reviewsSection = document.querySelector<HTMLElement>('[data-reviews]');
if (reviewsSection) {
  const stage = reviewsSection.querySelector<HTMLElement>(
    '[data-reviews-stage]',
  )!;
  const tabs = [
    ...reviewsSection.querySelectorAll<HTMLButtonElement>('[data-review-tab]'),
  ];
  const posters = [
    ...reviewsSection.querySelectorAll<HTMLElement>('[data-review]'),
  ];
  const arrows = reviewsSection.querySelector<HTMLElement>(
    '[data-reviews-arrows]',
  );
  let active = 0;
  const show = (i: number, focus = false) => {
    active = (i + posters.length) % posters.length;
    tabs.forEach((tab, k) => {
      const on = k === active;
      tab.setAttribute('aria-selected', String(on));
      tab.tabIndex = on ? 0 : -1;
    });
    // Hidden with visibility (not `hidden`): every page keeps its place in
    // the grid, so the tallest one sets the height and nothing jumps.
    posters.forEach((poster, k) => {
      poster.classList.toggle('is-off', k !== active);
      poster.classList.toggle('is-in', k === active);
    });
    if (focus) tabs[active]!.focus();
  };
  stage.setAttribute('data-live', '');
  tabs.forEach((tab, k) => {
    tab.addEventListener('click', () => show(k));
    tab.addEventListener('keydown', (e) => {
      const step =
        e.key === 'ArrowRight' || e.key === 'ArrowDown'
          ? 1
          : e.key === 'ArrowLeft' || e.key === 'ArrowUp'
            ? -1
            : 0;
      if (e.key === 'Home') show(0, true);
      else if (e.key === 'End') show(posters.length - 1, true);
      else if (step) show(active + step, true);
      else return;
      e.preventDefault();
    });
  });
  reviewsSection
    .querySelector('[data-reviews-prev]')
    ?.addEventListener('click', () => show(active - 1));
  reviewsSection
    .querySelector('[data-reviews-next]')
    ?.addEventListener('click', () => show(active + 1));
  // A horizontal swipe on the poster changes review.
  let startX: number | null = null;
  stage.addEventListener(
    'touchstart',
    (e) => (startX = e.touches[0]?.clientX ?? null),
    { passive: true },
  );
  stage.addEventListener('touchend', (e) => {
    const endX = e.changedTouches[0]?.clientX;
    if (startX !== null && endX !== undefined && Math.abs(endX - startX) > 50)
      show(active + (endX < startX ? 1 : -1));
    startX = null;
  });
  if (arrows) arrows.hidden = false;
  show(0);
  // The first poster should not replay its entrance on load.
  posters[0]?.classList.remove('is-in');
}

// The bread photos: whole loaf first, the cut one on hover. Touch screens
// have no hover, so a tap on the photo swaps them.
if (matchMedia('(hover: none)').matches)
  for (const photo of document.querySelectorAll('[data-bread-photo].has-cut'))
    photo.addEventListener('click', () => photo.classList.toggle('show-cut'));
