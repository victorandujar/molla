import { test, expect, type APIRequestContext } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { earlyBakesOpen } from '../src/lib/domain';
const dataPath = '.data/demo.json';
const origin = { origin: 'http://127.0.0.1:4381' };
const readData = async () => JSON.parse(await readFile(dataPath, 'utf8'));
async function reset() {
  await mkdir('.data', { recursive: true });
  await writeFile(
    dataPath,
    JSON.stringify({ orders: [], waitlist: [], limits: {} }),
  );
}
test.beforeEach(reset);
// The ticket lists only what is in the order; this opens every product line.
async function showLines(page: import('@playwright/test').Page) {
  const more = page.locator('#reservation-form [data-more-products]');
  if (await more.isVisible()) await more.click();
}
// The open bake alternates with the week (Wednesday from Thursday night to
// Monday night, Saturday the rest), and pa fix follows its own day.
type Day = 'wed' | 'sat';
async function openDay(request: APIRequestContext): Promise<Day> {
  const html = await (await request.get('/es/')).text();
  return /id="bake-title"[^>]*>\s*mi[ée]rcoles/i.test(html) ? 'wed' : 'sat';
}
const dayName = {
  es: { wed: 'miércoles', sat: 'sábado' },
  ca: { wed: 'dimecres', sat: 'dissabte' },
};
test('real photos, keyboard access, responsive layout and accessibility', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  for (const width of [375, 768, 1440, 1920]) {
    await page.setViewportSize({ width, height: width === 375 ? 812 : 1000 });
    await page.goto('/es/');
    await page.evaluate(() => document.fonts.ready);
    await expect(page.getByRole('heading', { level: 1 })).toContainText(
      'Pan artesano, recién hecho, en tu puerta',
    );
    // The packaging crumb, traced into one path per alveolus, wraps the footer.
    expect(
      await page.locator('.site-footer .crumb-field path').count(),
    ).toBeGreaterThan(400);
    // The hero is the packaging crumb, alive; the loaf opened in the maker's
    // mother's hands comes with the cut.
    await expect(page.locator('.alive-canvas')).toBeVisible();
    await expect(page.locator('.cut-photo img.cut-loaf')).toBeVisible();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true);
    await page
      .locator('img')
      .evaluateAll((images) =>
        images.forEach((img) => img.setAttribute('loading', 'eager')),
      );
    await page.waitForFunction(() =>
      Array.from(document.images).every(
        (i) => i.complete && i.naturalWidth > 0,
      ),
    );
    await page.screenshot({
      path: `docs/screenshots/home-${width}.png`,
      fullPage: true,
    });
  }
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/es/');
  await page.keyboard.press('Tab');
  await expect(page.locator('.skip')).toBeFocused();
  await page.keyboard.press('Enter');
  const result = await new AxeBuilder({ page }).analyze();
  expect(result.violations).toEqual([]);
  expect(errors).toEqual([]);
});
test('reservation, validation and waitlist journey', async ({ page }) => {
  await page.goto('/es/');
  await page.locator('#reservation-form button[type=submit]').click();
  await expect(page.locator('#confirmation')).toBeHidden();
  await page.getByLabel('Tu nombre', { exact: true }).fill('Ana Prueba');
  await page.locator('#email').fill('ana@example.com');
  await page.locator('#phone').fill('612345678');
  // Nothing is chosen yet: no address until home delivery is picked.
  await expect(page.locator('#address')).toBeHidden();
  await page.locator('input[name=delivery][value=pickup]').check({
    force: true,
  });
  await expect(page.locator('#address')).toBeHidden();
  await page.locator('input[name=delivery][value=home]').check({
    force: true,
  });
  await page.locator('#town').selectOption('sant-just');
  await page.locator('#address').fill('Carrer Major 1, 2n 1a');
  await page.locator('input[name=pickup]').check();
  // An empty order explains itself instead of reaching the server.
  await page.locator('#reservation-form button[type=submit]').click();
  await showLines(page);
  await expect(page.locator('#reservation-form .form-error')).toContainText(
    'Añade una hogaza, un banana bread o bollería',
  );
  const moreLoaves = page.locator(
    '#reservation-form [data-target=quantity][data-step="1"]',
  );
  await moreLoaves.click();
  await moreLoaves.click();
  // Sant Just is zone 3: 10 € of bread + 1,50 € of delivery.
  await expect(page.locator('#total')).toContainText('11,50');
  await expect(page.locator('[data-shipping-note]')).toContainText(
    'Envío a Sant Just Desvern: 1,50',
  );
  await page
    .locator('#reservation-form [data-target=banana][data-step="1"]')
    .click();
  await expect(page.locator('#banana-view')).toHaveText('½');
  await expect(page.locator('#total')).toContainText('19,50');
  await page.locator('#reservation-form button[type=submit]').click();
  await expect(page.locator('#confirmation')).toBeVisible();
  await expect(page.locator('#confirmation')).toContainText(
    '2 × La de cada semana · 1 × Medio banana bread',
  );
  await expect(page.locator('#confirmation')).toContainText(
    'Entrega a domicilio en Sant Just Desvern · Carrer Major 1, 2n 1a',
  );
  await expect(page.locator('#confirmation')).toContainText(
    /Total: 19,50\s€ \(envío 1,50\s€\)/,
  );
  // With the bake open the page has no notice form: the closed-bake test
  // covers it. Here the sign-up goes through the API, for the double opt-in.
  expect(
    (
      await page.request.post('/api/waitlist?lang=es', {
        headers: origin,
        data: { email: 'ana@example.com', consent: 'yes' },
      })
    ).status(),
  ).toBe(200);
  const d = await readData();
  expect(d.orders).toHaveLength(1);
  expect(d.orders[0].total).toBe(1950);
  expect(d.orders[0].shipping).toBe(150);
  expect(d.orders[0].quantity).toBe(2);
  expect(d.orders[0].lang).toBe('es');
  expect(d.orders[0].delivery).toEqual({
    town: 'Sant Just Desvern',
    address: 'Carrer Major 1, 2n 1a',
  });
  expect(d.waitlist).toHaveLength(1);
  expect(d.waitlist[0].confirmedAt).toBeNull();
  // Double opt-in: opening the link does nothing until the button is pressed.
  await page.goto(`/alta?token=${d.waitlist[0].confirmToken}&lang=ca`);
  expect((await readData()).waitlist[0].confirmedAt).toBeNull();
  await page.getByRole('button', { name: 'Sí, avisa’m' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'Avís confirmat.',
  );
  expect((await readData()).waitlist[0].confirmedAt).toBeTruthy();
});
test('croissants alone can be booked from the form', async ({ page }) => {
  await page.goto('/es/');
  await showLines(page);
  await page
    .locator('#reservation-form [data-target=croissant][data-step="1"]')
    .click();
  await page
    .locator('#reservation-form [data-target=croissant][data-step="1"]')
    .click();
  await expect(page.locator('#total')).toContainText('4,40');
  await expect(page.locator('#reservation-form [data-empty]')).toBeHidden();
  await page.getByLabel('Tu nombre', { exact: true }).fill('Ana Prueba');
  await page.locator('#email').fill('ana@example.com');
  await page.locator('#phone').fill('612345678');
  await page.locator('input[name=delivery][value=home]').check({ force: true });
  await page.locator('#town').selectOption('sant-boi');
  await page.locator('#address').fill('Carrer Major 1, 2n 1a');
  await page.locator('input[name=pickup]').check();
  await page.locator('#reservation-form button[type=submit]').click();
  await expect(page.locator('#confirmation')).toBeVisible();
  await expect(page.locator('#confirmation')).toContainText('2 × Croissant');
  const d = await readData();
  expect(d.orders).toHaveLength(1);
  // 4,40 € of croissants + 1 € of delivery to Sant Boi (zone 1).
  expect(d.orders[0].total).toBe(540);
  expect(d.orders[0].shipping).toBe(100);
});
test('delivery fee: pickup is free, 20 € makes it free, Barcelona only on Saturdays from 10 €', async ({
  page,
}) => {
  // A Wednesday bake: Barcelona shows, but cannot be chosen.
  await writeFile(
    dataPath,
    JSON.stringify({ orders: [], waitlist: [], limits: {}, bakeDay: 3 }),
  );
  await page.goto('/es/');
  const barcelona = page.locator('#town option[value=barcelona]');
  await expect(barcelona).toBeDisabled();
  await expect(barcelona).toHaveText('Barcelona (solo sábados)');
  await writeFile(
    dataPath,
    JSON.stringify({ orders: [], waitlist: [], limits: {}, bakeDay: 6 }),
  );
  await page.goto('/es/');
  await showLines(page);
  const note = page.locator('[data-shipping-note]');
  const more = page.locator(
    '#reservation-form [data-target=quantity][data-step="1"]',
  );
  await more.click();
  // No town yet: the note says what delivery costs.
  await expect(note).toContainText('Envío a domicilio desde 1');
  await expect(page.locator('#total')).toContainText('5,00');
  await page.locator('input[name=delivery][value=home]').check({ force: true });
  await page.locator('#town').selectOption('gava');
  await expect(page.locator('#total')).toContainText('6,50');
  await page.locator('input[name=delivery][value=pickup]').check({
    force: true,
  });
  await expect(note).toContainText('Recogida en Sant Boi: sin coste de envío');
  await expect(page.locator('#total')).toContainText('5,00');
  await page.locator('input[name=delivery][value=home]').check({
    force: true,
  });
  for (let i = 0; i < 3; i++) await more.click();
  // 4 loaves = 20 €: free delivery.
  await expect(page.locator('#total')).toContainText('20,00');
  await expect(note).toContainText('Envío a Gavà: gratis');
  await expect(barcelona).toBeEnabled();
  await page.locator('#town').selectOption('barcelona');
  // 20 € in Barcelona: 3,50 € of delivery (free from 35 €).
  await expect(page.locator('#total')).toContainText('23,50');
  await expect(note).toContainText('Envío a Barcelona: 3,50');
  const fewer = page.locator(
    '#reservation-form [data-target=quantity][data-step="-1"]',
  );
  await fewer.click();
  await fewer.click();
  await fewer.click();
  // 5 € is below the Barcelona minimum: the form says so and stops.
  await expect(note).toContainText('te faltan 5,00');
  await page.getByLabel('Tu nombre', { exact: true }).fill('Ana Prueba');
  await page.locator('#phone').fill('612345678');
  await page.locator('#address').fill('Carrer de Sants 1');
  await page.locator('input[name=pickup]').check();
  await page.locator('#reservation-form button[type=submit]').click();
  await expect(page.locator('#reservation-form .form-error')).toContainText(
    'A Barcelona reparto a partir de 10',
  );
  // 2 loaves = 10 €: enough for Barcelona.
  await more.click();
  await page.locator('#reservation-form button[type=submit]').click();
  await expect(page.locator('#confirmation')).toBeVisible();
  const d = await readData();
  expect(d.orders.at(-1).total).toBe(1350);
  expect(d.orders.at(-1).shipping).toBe(350);
});
test('an English visitor books in English and the order keeps the language', async ({
  page,
}) => {
  await page.goto('/en/');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.locator('a.lang-switch[hreflang=ca]')).toHaveAttribute(
    'href',
    '/',
  );
  await expect(page.locator('a.lang-switch[hreflang=es]')).toHaveAttribute(
    'href',
    '/es/',
  );
  await showLines(page);
  await page
    .locator('#reservation-form [data-target=croissant][data-step="1"]')
    .click();
  await page.getByLabel('Your name', { exact: true }).fill('Ann Test');
  await page.locator('#email').fill('ann@example.com');
  await page.locator('#phone').fill('612345678');
  await page.locator('input[name=delivery][value=home]').check({ force: true });
  await page.locator('#town').selectOption('sant-boi');
  await page.locator('#address').fill('Carrer Major 1, 2n 1a');
  await page.locator('input[name=pickup]').check();
  await page.locator('#reservation-form button[type=submit]').click();
  await expect(page.locator('#confirmation')).toContainText(
    'This is what your confirmation will look like.',
  );
  await expect(page.locator('#confirmation')).toContainText('Order code');
  const d = await readData();
  expect(d.orders).toHaveLength(1);
  expect(d.orders[0].lang).toBe('en');
});
test('a booking without email goes through and is keyed by phone', async ({
  page,
}) => {
  await page.goto('/es/');
  await expect(page.locator('#email')).not.toHaveAttribute('required', /.*/);
  await showLines(page);
  await page
    .locator('#reservation-form [data-target=quantity][data-step="1"]')
    .click();
  await page.getByLabel('Tu nombre', { exact: true }).fill('Ana Prueba');
  await page.locator('#phone').fill('612 345 678');
  await page.locator('input[name=delivery][value=home]').check({ force: true });
  await page.locator('#town').selectOption('sant-boi');
  await page.locator('#address').fill('Carrer Major 1, 2n 1a');
  await page.locator('.notes-more > summary').click();
  await page.locator('#notes').fill('Déjalo en portería');
  await page.locator('input[name=pickup]').check();
  await page.locator('#reservation-form button[type=submit]').click();
  await expect(page.locator('#confirmation')).toBeVisible();
  const d = await readData();
  expect(d.orders).toHaveLength(1);
  expect(d.orders[0].email).toBe('34612345678@tel.invalid');
  expect(d.orders[0].delivery.notes).toBe('Déjalo en portería');
  // The panel shows the notes and a ready-written "on my way" message.
  await page.goto('/gestio');
  await page.locator('input[name=password]').fill('e2e-password-local');
  await page.locator('form button[type=submit]').first().click();
  await expect(page.locator('#pedidos')).toContainText(
    'Si no está: Déjalo en portería',
  );
  await expect(page.locator('#pedidos')).toContainText('Sin email');
  const onTheWay = page.getByRole('link', { name: /Avisar «salgo ahora»/ });
  expect(decodeURIComponent((await onTheWay.getAttribute('href'))!)).toContain(
    'Soy Víctor, de Molla. Salgo ahora con tu pedido',
  );
});
test('the panel shows the pa fix goal and whom to offer it to', async ({
  page,
}) => {
  const past = '2026-10-03T10:00:00.000Z';
  const order = (name: string, email: string, phone: string, lang = 'es') => ({
    id: crypto.randomUUID(),
    code: '001-AAAA',
    bakeId: 'hornada-old',
    name,
    email,
    phone,
    lang,
    quantity: 1,
    total: 500,
    status: 'COLLECTED',
    pickupDate: past,
  });
  const sub = (
    name: string,
    email: string,
    phone: string,
    quantity: number,
    frequency: string,
  ) => ({
    id: crypto.randomUUID(),
    token: crypto.randomUUID(),
    name,
    email,
    phone,
    lang: 'es',
    quantity,
    banana: 0,
    delivery: 'pickup',
    town: '',
    address: '',
    frequency,
    status: 'ACTIVE',
    skipRemaining: 0,
    lastBakeId: null,
    source: 'direct',
    createdAt: past,
    cancelledAt: null,
  });
  await writeFile(
    dataPath,
    JSON.stringify({
      orders: [
        order('Ana Prueba', 'ana@example.com', '612 345 678', 'ca'),
        order('Ana Prueba', 'ana@example.com', '612 345 678', 'ca'),
        order('Bea Fija', 'bea@example.com', '622 222 222'),
      ],
      waitlist: [],
      limits: {},
      subscriptions: [
        sub('Bea Fija', 'bea@example.com', '+34 622 222 222', 1, 'weekly'),
        sub('Carles', 'carles@example.com', '633 333 333', 2, 'biweekly'),
      ],
    }),
  );
  await page.goto('/gestio/pa-fix');
  await page.locator('input[name=password]').fill('e2e-password-local');
  await page.locator('form button[type=submit]').first().click();
  // 1 weekly + 2 every other week = 2 loaves a week.
  await expect(page.locator('.admin-goal')).toContainText('2 / 10');
  const offer = page.locator('#ofrecer');
  await expect(offer).toContainText('Ofrecer pan fijo (1)');
  await expect(offer).toContainText('Ana Prueba');
  await expect(offer).toContainText('2 pedidos');
  await expect(offer).not.toContainText('Bea Fija');
  const link = offer.getByRole('link', {
    name: /Ofrecer pan fijo por WhatsApp/,
  });
  const href = decodeURIComponent((await link.getAttribute('href'))!);
  expect(href).toContain('wa.me/34612345678');
  expect(href).toContain('Hola, Ana! Sóc el Víctor, de Molla.');
  expect(href).toContain('/pa-fix');
});
test('every request id is generated in the browser, never in shared HTML', async ({
  page,
}) => {
  await page.goto('/es/');
  const first = await page.locator('input[name=requestId]').inputValue();
  await page.reload();
  const second = await page.locator('input[name=requestId]').inputValue();
  expect(first).toMatch(/^[0-9a-f-]{36}$/);
  expect(second).not.toBe(first);
  const html = await (await page.request.get('/es/')).text();
  expect(html).toContain('name="requestId" value=""');
});
test('server errors follow the page language', async ({ request }) => {
  const ca = await request.post('/api/reservations?lang=ca', {
    headers: origin,
    data: {
      requestId: crypto.randomUUID(),
      bakeId: 'hornada-001',
      name: 'Ana',
      email: 'ana@example.com',
      phone: 'abc',
      product: 'clasica',
      quantity: 1,
      pickup: 'yes',
      privacy: 'yes',
    },
  });
  expect(ca.status()).toBe(400);
  expect((await ca.json()).error).toBe('Revisa el telèfon.');
  const broken = await request.post('/api/reservations?lang=ca', {
    headers: { ...origin, 'content-type': 'application/json' },
    data: '{not json',
  });
  expect(broken.status()).toBe(400);
  const stale = await request.post('/api/reservations', {
    headers: origin,
    data: {
      requestId: crypto.randomUUID(),
      bakeId: 'hornada-000',
      name: 'Ana',
      email: 'ana@example.com',
      phone: '612345678',
      product: 'clasica',
      quantity: 1,
      pickup: 'yes',
      privacy: 'yes',
    },
  });
  expect(stale.status()).toBe(409);
  expect((await stale.json()).error).toBe(
    'La hornada ha cambiado. Recarga la página.',
  );
});
test('cookie-free counters store only event, channel and day', async ({
  page,
  request,
}) => {
  await page.goto('/?utm_source=instagram');
  await expect
    .poll(async () => Object.keys((await readData()).events || {}))
    .toContainEqual(expect.stringMatching(/\|landing_view\|instagram$/));
  expect(
    (
      await request.post('/api/events', {
        headers: origin,
        data: { event: 'nope', source: 'x' },
      })
    ).status(),
  ).toBe(204);
  expect(
    (
      await request.post('/api/events', {
        headers: { origin: 'https://elsewhere.example' },
        data: { event: 'landing_view', source: 'direct' },
      })
    ).status(),
  ).toBe(204);
  const keys = Object.keys((await readData()).events);
  expect(keys.some((k) => k.includes('|nope|') || k.endsWith('|direct'))).toBe(
    false,
  );
});
test('owner panel needs the password and marks orders at pickup', async ({
  page,
  request,
}) => {
  // Set by `npm run dev:e2e`; astro dev does not load .env into process.env.
  const password = 'e2e-password-local';
  const created = await request.post('/api/reservations', {
    headers: origin,
    data: {
      requestId: crypto.randomUUID(),
      bakeId: 'hornada-001',
      name: 'Marta',
      email: 'marta@example.com',
      phone: '612345678',
      product: 'clasica',
      quantity: 2,
      pickup: 'yes',
      privacy: 'yes',
    },
  });
  const { code } = await created.json();
  await page.goto('/gestio');
  await expect(page.locator('main')).not.toContainText(code);
  await page.getByLabel('Contraseña').fill('incorrecta-del-todo');
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByRole('alert')).toHaveText('Contraseña incorrecta.');
  await page.getByLabel('Contraseña').fill(password);
  await page.getByRole('button', { name: 'Entrar' }).click();
  const card = page.locator('.admin-orders li', { hasText: code });
  await expect(card).toContainText('Marta');
  await card.getByRole('button', { name: 'Marcar recogido' }).click();
  await expect(page.locator('.admin-notice')).toHaveText(
    'Pedido marcado como entregado.',
  );
  expect((await readData()).orders[0].status).toBe('COLLECTED');
  await page
    .locator('.admin-orders li', { hasText: code })
    .getByRole('button', { name: 'Deshacer' })
    .click();
  expect((await readData()).orders[0].status).toBe('CONFIRMED');
  const forged = await request.post('/gestio', {
    headers: origin,
    form: {
      action: 'status',
      id: (await readData()).orders[0].id,
      to: 'CANCELLED',
    },
  });
  expect(forged.status()).toBe(200);
  expect((await readData()).orders[0].status).toBe('CONFIRMED');
  const result = await new AxeBuilder({ page }).analyze();
  expect(result.violations).toEqual([]);
});
test('duplicate request and simultaneous last loaf never overbook', async ({
  request,
}) => {
  const input = {
    requestId: crypto.randomUUID(),
    bakeId: 'hornada-001',
    name: 'Test',
    email: 'test@example.com',
    phone: '612345678',
    product: 'clasica',
    quantity: 4,
    pickup: 'yes',
    privacy: 'yes',
  };
  // 17 of the 25 loaves are taken: after this order, room for one more of 4.
  await writeFile(
    dataPath,
    JSON.stringify({
      orders: [
        {
          id: 'fixture',
          bakeId: 'hornada-001',
          quantity: 17,
          status: 'CONFIRMED',
        },
      ],
      waitlist: [],
      limits: {},
    }),
  );
  const send = (payload: unknown) =>
    request.post('/api/reservations', {
      headers: { origin: 'http://127.0.0.1:4381' },
      data: payload,
    });
  const first = await send(input);
  expect(first.status()).toBe(201);
  const firstBody = await first.json();
  const retry = await send(input);
  expect((await retry.json()).id).toBe(firstBody.id);
  const responses = await Promise.all([
    send({ ...input, requestId: crypto.randomUUID(), quantity: 4 }),
    send({ ...input, requestId: crypto.randomUUID(), quantity: 4 }),
  ]);
  expect(responses.map((r) => r.status()).sort()).toEqual([201, 409]);
  const d = JSON.parse(await readFile(dataPath, 'utf8'));
  expect(
    d.orders.reduce((n: number, o: { quantity: number }) => n + o.quantity, 0),
  ).toBe(25);
});
test('sold out bake becomes waitlist and cannot accept more orders', async ({
  page,
}) => {
  await writeFile(
    dataPath,
    JSON.stringify({
      orders: [
        {
          id: 'fixture',
          bakeId: 'hornada-001',
          quantity: 25,
          status: 'CONFIRMED',
        },
      ],
      waitlist: [],
      limits: {},
    }),
  );
  await page.goto('/es/');
  await expect(page.locator('[data-bake-label]')).toHaveText('Hornada agotada');
  await expect(page.locator('#reservation-form')).toHaveCount(0);
  await page.locator('[data-bake-cta]').click();
  await expect(page.locator('#waitlist-email')).toBeVisible();
});
test('reject invalid data and cross-origin writes', async ({ request }) => {
  expect(
    (
      await request.post('/api/reservations', {
        headers: { origin: 'https://elsewhere.example' },
        data: {},
      })
    ).status(),
  ).toBe(403);
  expect(
    (
      await request.post('/api/reservations', {
        headers: { origin: 'http://127.0.0.1:4381' },
        data: { quantity: -1 },
      })
    ).status(),
  ).toBe(400);
  expect(
    (
      await request.post('/api/waitlist', {
        headers: { origin: 'http://127.0.0.1:4381' },
        data: { email: 'test@example.com' },
      })
    ).status(),
  ).toBe(400);
});
test('SEO draft safeguards and internal navigation', async ({
  page,
  request,
}) => {
  await page.goto('/es/');
  await expect(page.locator('html')).toHaveAttribute('lang', 'es');
  await expect(page.locator('meta[name=robots]')).toHaveAttribute(
    'content',
    'noindex, nofollow',
  );
  const paths = await page
    .locator('a[href^="/"]')
    .evaluateAll((links) => [
      ...new Set(
        links.map((a) => a.getAttribute('href')!.split('#')[0]).filter(Boolean),
      ),
    ]);
  for (const path of paths)
    expect((await request.get(path!)).status()).toBe(200);
  expect((await request.get('/robots.txt')).status()).toBe(200);
  expect(await (await request.get('/sitemap.xml')).text()).toContain('<urlset');
});

test('closed bake rejects reservations but accepts next-bake waitlist', async ({
  page,
  request,
}) => {
  await writeFile(
    dataPath,
    JSON.stringify({
      bakeStatus: 'CLOSED',
      orders: [],
      waitlist: [],
      limits: {},
    }),
  );
  await page.goto('/es/');
  await expect(page.locator('[data-bake-label]')).toHaveText(
    'Pedidos cerrados',
  );
  await expect(page.locator('#reservation-form')).toHaveCount(0);
  const response = await request.post('/api/reservations', {
    headers: { origin: 'http://127.0.0.1:4381' },
    data: {
      requestId: crypto.randomUUID(),
      bakeId: 'hornada-001',
      name: 'Ana',
      email: 'ana@example.com',
      phone: '612345678',
      product: 'clasica',
      quantity: 1,
      pickup: 'yes',
      privacy: 'yes',
    },
  });
  expect(response.status()).toBe(409);
  await page.locator('#waitlist-email').fill('closed@example.com');
  await page.locator('input[name=consent]').check();
  await page.locator('#waitlist-form button').click();
  await expect(page.locator('.waitlist-success')).toBeVisible();
});
test('Catalan privacy page mirrors the Spanish one', async ({ page }) => {
  await page.goto('/privacitat');
  await expect(page.locator('html')).toHaveAttribute('lang', 'ca');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'Privacitat i condicions.',
  );
  await page.locator('.lang-switch[hreflang=es]').click();
  await expect(page).toHaveURL(/\/privacidad$/);
  await page.locator('.lang-switch[hreflang=en]').click();
  await expect(page).toHaveURL(/\/en\/privacy$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'Privacy and terms.',
  );
});
test('waitlist deduplicates emails and unsubscribe requires explicit POST', async ({
  page,
  request,
}) => {
  const data = { email: 'unsubscribe@example.com', consent: 'yes' };
  for (let i = 0; i < 2; i++)
    expect(
      (
        await request.post('/api/waitlist', {
          headers: { origin: 'http://127.0.0.1:4381' },
          data,
        })
      ).status(),
    ).toBe(200);
  const d = await readData();
  expect(d.waitlist).toHaveLength(1);
  await page.goto('/baja?token=' + d.waitlist[0].token);
  expect(JSON.parse(await readFile(dataPath, 'utf8')).waitlist).toHaveLength(1);
  await page.getByRole('button', { name: 'Confirmar baja' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'Baja confirmada.',
  );
  expect(JSON.parse(await readFile(dataPath, 'utf8')).waitlist).toHaveLength(0);
});

test('Catalan is the main language, Spanish lives under /es/', async ({
  page,
  request,
}) => {
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('lang', 'ca');
  await expect(page.getByRole('heading', { level: 1 })).toContainText(
    'Pa artesà, acabat de fer, a la porta de casa',
  );
  for (const path of [
    '/pa-a-domicili',
    '/es/pan-a-domicilio',
    '/pa-fix',
    '/es/pan-fijo',
    '/recollida',
    '/poolish',
    '/es/',
    '/es/recogida',
    '/es/poolish',
  ]) {
    const res = await request.get(path);
    expect(res.status()).toBe(200);
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    const result = await new AxeBuilder({ page }).analyze();
    expect(result.violations).toEqual([]);
  }
  for (const [from, to] of [
    ['/ca/', '/'],
    ['/ca/recollida', '/recollida'],
    ['/ca/poolish', '/poolish'],
    ['/recogida', '/es/recogida'],
  ]) {
    const res = await request.get(from!, { maxRedirects: 0 });
    expect(res.status()).toBe(308);
    expect(new URL(res.headers().location!, 'http://x').pathname).toBe(to);
  }
  await page.goto('/es/recogida');
  await expect(page.locator('main')).toContainText('Sant Boi de Llobregat');
  await expect(page.locator('main')).toContainText(
    'Delante del Mercat de la Muntanyeta',
  );
  await expect(page.locator('body')).not.toContainText('Ronda de Sant Ramon');
  await page.locator('.lang-switch[hreflang=ca]').click();
  await expect(page).toHaveURL(/\/recollida$/);
  await page.locator('.lang-switch[hreflang=en]').click();
  await expect(page).toHaveURL(/\/en\/pickup$/);
});

test('banana bread is ordered by halves, alone or with bread, within its quota', async ({
  page,
  request,
}) => {
  const order = (banana: number, quantity = 0) =>
    request.post('/api/reservations', {
      headers: origin,
      data: {
        requestId: crypto.randomUUID(),
        bakeId: 'hornada-001',
        name: 'Pau',
        email: 'pau@example.com',
        phone: '612345678',
        quantity,
        banana,
        pickup: 'yes',
        privacy: 'yes',
      },
    });
  const empty = await order(0);
  expect(empty.status()).toBe(400);
  const whole = await order(2);
  expect(whole.status()).toBe(201);
  expect((await whole.json()).total).toBe(1500);
  const oneAndHalf = await order(1);
  expect((await oneAndHalf.json()).total).toBe(800);
  // Four halves per bake: one half is left, a whole one no longer fits.
  const tooMuch = await order(2);
  expect(tooMuch.status()).toBe(409);
  expect((await tooMuch.json()).error).toContain('banana bread');
  const d = await readData();
  expect(
    d.orders.map((o: { items: { product: string }[] }) => o.items[0]?.product),
  ).toEqual(['banana', 'banana-mitad']);
  // Loaves stay untouched by banana orders.
  const bake = await (await request.get('/api/bake')).json();
  // Up to 6 loaves per order, of any of the three breads.
  expect(bake.bread).toEqual({ level: 'ok', max: 6 });
  expect(bake.banana).toEqual({ level: 'low', max: 1 });
  // Counts never leave the server.
  expect(bake).not.toHaveProperty('reserved');
  expect(bake).not.toHaveProperty('capacity');
  // The product card adds to the same order as the ticket.
  await page.goto('/es/');
  await page.locator('[data-buy="loaf"] > [data-add]').click();
  await expect(page.locator('#quantity')).toHaveValue('1');
  await expect(page.locator('[data-cart-count]')).toHaveText('1');
  await expect(page.locator('[data-count="loaf"]')).toHaveText(
    '1 en tu pedido',
  );
});

test('pastries on every bake: the Wednesday bake takes them too', async ({
  page,
  request,
}) => {
  await writeFile(
    dataPath,
    JSON.stringify({ orders: [], waitlist: [], limits: {}, bakeDay: 3 }),
  );
  const bake = await (await request.get('/api/bake')).json();
  expect(bake.pastry.max).toBeGreaterThan(0);
  const post = await request.post('/api/reservations', {
    headers: origin,
    data: {
      requestId: crypto.randomUUID(),
      bakeId: 'hornada-001',
      name: 'Nil',
      email: 'nil@example.com',
      phone: '612345678',
      quantity: 1,
      croissant: 1,
      pain: 1,
      pickup: 'yes',
      privacy: 'yes',
    },
  });
  expect(post.status()).toBe(201);
  await page.goto('/es/');
  await expect(page.locator('#hornada .stub-day')).toContainText('miércoles');
  await expect(page.locator('[data-buy="croissant"]')).toHaveCount(1);
  await expect(page.locator('#croissant')).toHaveCount(1);
  // No pairings section any more.
  await expect(page.locator('#combina')).toHaveCount(0);
});

test('Wednesday offers an evening round, home or pickup; Saturday does not', async ({
  page,
  request,
}) => {
  await writeFile(
    dataPath,
    JSON.stringify({ orders: [], waitlist: [], limits: {}, bakeDay: 3 }),
  );
  await page.goto('/es/');
  await showLines(page);
  await page
    .locator('#reservation-form [data-target=quantity][data-step="1"]')
    .click();
  await page.locator('input[name=delivery][value=home]').check({ force: true });
  await expect(page.locator('input[name=slot][value=midday]')).toBeChecked();
  await page
    .locator('.slot-choice')
    .getByText('Tarde', { exact: true })
    .click();
  await page.getByLabel('Tu nombre', { exact: true }).fill('Ana Prueba');
  await page.locator('#phone').fill('612345678');
  await page.locator('#town').selectOption('sant-boi');
  await page.locator('#address').fill('Carrer Major 1, 2n 1a');
  await page.locator('input[name=pickup]').check();
  await page.locator('#reservation-form button[type=submit]').click();
  await expect(page.locator('#confirmation')).toBeVisible();
  await expect(page.locator('#confirmation')).toContainText('18:00–20:00');
  expect((await readData()).orders[0].pickupWindow).toBe('18:00–20:00');
  // Pickup in Sant Boi has the same two slots.
  await page.goto('/es/');
  await showLines(page);
  await page
    .locator('#reservation-form [data-target=quantity][data-step="1"]')
    .click();
  await expect(page.locator('.slot-choice')).toBeHidden();
  await page
    .locator('input[name=delivery][value=pickup]')
    .check({ force: true });
  await expect(page.locator('.slot-choice')).toBeVisible();
  await page
    .locator('.slot-choice')
    .getByText('Tarde', { exact: true })
    .click();
  await page.getByLabel('Tu nombre', { exact: true }).fill('Pau Prueba');
  await page.locator('#phone').fill('612345679');
  await page.locator('input[name=pickup]').check();
  await page.locator('#reservation-form button[type=submit]').click();
  await expect(page.locator('#confirmation')).toBeVisible();
  const pickup = (await readData()).orders.find(
    (o: { name: string }) => o.name === 'Pau Prueba',
  );
  expect(pickup.delivery).toBeUndefined();
  expect(pickup.pickupWindow).toBe('18:00–20:00');
  // Let the page's last requests land before the data file changes under it.
  await page.goto('about:blank');
  await page.waitForTimeout(500);

  await writeFile(
    dataPath,
    JSON.stringify({ orders: [], waitlist: [], limits: {}, bakeDay: 6 }),
  );
  await page.goto('/es/');
  await expect(page.locator('input[name=slot]')).toHaveCount(0);
  const post = await request.post('/api/reservations', {
    headers: origin,
    data: {
      requestId: crypto.randomUUID(),
      bakeId: 'hornada-001',
      name: 'Nil',
      phone: '612345678',
      quantity: 1,
      delivery: 'home',
      town: 'sant-boi',
      address: 'Carrer Major 1',
      slot: 'evening',
      pickup: 'yes',
      privacy: 'yes',
    },
  });
  expect(post.status()).toBe(409);
  expect((await post.json()).error).toContain('miércoles');
});

test('Google reviews: a verbatim quote on the counter and the exact links', async ({
  page,
}) => {
  for (const [path, count, all, leave] of [
    [
      '/',
      '10 ressenyes a Google',
      'Veure les 10 ressenyes a Google',
      'Deixa’n una',
    ],
    [
      '/es/',
      '10 reseñas en Google',
      'Ver las 10 reseñas en Google',
      'Deja la tuya',
    ],
  ] as const) {
    await page.goto(path);
    const quote = page.locator('#ressenya');
    await expect(quote).toContainText(`4,9/5 · ${count}`);
    // The quote stays in its own language on both pages.
    await expect(quote.locator('blockquote')).toHaveCount(1);
    await expect(quote.locator('blockquote')).toHaveAttribute('lang', 'es');
    await expect(quote).toContainText('David L.');
    await expect(
      quote.getByRole('link', { name: new RegExp(all) }),
    ).toHaveAttribute('href', 'https://share.google/OwE1uCFKRkCMsFFOa');
    const review = quote.getByRole('link', { name: new RegExp(leave) });
    await expect(review).toHaveAttribute(
      'href',
      'https://g.page/r/CYMY0tZs2YLiEBM/review',
    );
    await expect(review).toHaveAttribute('rel', 'noopener noreferrer');
    await expect(review).toHaveAttribute('target', '_blank');
  }
});

test('croissants and pains au chocolat share 48 pieces per bake, by the unit', async ({
  page,
  request,
}) => {
  await writeFile(
    dataPath,
    JSON.stringify({ orders: [], waitlist: [], limits: {}, bakeDay: 6 }),
  );
  const order = (croissant: number, pain: number, email = 'nil@example.com') =>
    request.post('/api/reservations', {
      headers: origin,
      data: {
        requestId: crypto.randomUUID(),
        bakeId: 'hornada-001',
        name: 'Nil',
        email,
        phone: '612345678',
        quantity: 0,
        croissant,
        pain,
        pickup: 'yes',
        privacy: 'yes',
      },
    });
  // A pastry-only order is valid and priced by the unit.
  const mixed = await order(3, 2);
  expect(mixed.status()).toBe(201);
  expect((await mixed.json()).total).toBe(3 * 220 + 2 * 250);
  // More than a dozen of one piece in a single order is refused.
  expect((await order(13, 0)).status()).toBe(400);
  // Any split counts against the same 48: 5 + 12 + 12 + 12 = 41, 7 left.
  for (const [c, p] of [
    [12, 0],
    [0, 12],
    [6, 6],
  ] as const)
    expect((await order(c, p)).status()).toBe(201);
  const tooMuch = await order(4, 4);
  expect(tooMuch.status()).toBe(409);
  expect((await tooMuch.json()).error).toContain('bollería');
  expect((await order(4, 3)).status()).toBe(201);
  let bake = await (await request.get('/api/bake')).json();
  expect(bake.pastry).toEqual({ level: 'out', max: 0 });
  // Loaves and banana bread keep their own quotas.
  expect(bake.bread.level).toBe('ok');
  expect(bake.banana).toEqual({ level: 'ok', max: 4 });
  expect((await order(1, 0)).status()).toBe(409);
  const d = await readData();
  expect(d.orders[0].items).toEqual([
    { product: 'croissant', name: 'Croissant', quantity: 3, unitPrice: 220 },
    {
      product: 'pain-au-chocolat',
      name: 'Xocomolla',
      quantity: 2,
      unitPrice: 250,
    },
  ]);

  // In the page, the two steppers share what is left of the pool.
  await writeFile(
    dataPath,
    JSON.stringify({ orders: [], waitlist: [], limits: {}, bakeDay: 6 }),
  );
  for (const [c, p] of [
    [12, 12],
    [12, 6],
  ] as const)
    expect((await order(c, p, 'ona@example.com')).status()).toBe(201);
  await page.goto('/es/');
  // Six pieces left: the page says «few left», never the number.
  await expect(page.locator('[data-stock="pastry"]').first()).toHaveText(
    'Queda poca bollería',
  );
  await expect(page.locator('body')).not.toContainText(/Quedan \d|libres de/);
  await page.locator('[data-buy="croissant"] > [data-add]').click();
  await expect(page.locator('#croissant')).toHaveValue('1');
  await showLines(page);
  await expect(page.locator('[data-count="croissant"]')).toHaveText(
    '1 en tu pedido',
  );
  const morePain = page.locator(
    '#reservation-form [data-target=pain][data-step="1"]',
  );
  for (let i = 0; i < 5; i++) await morePain.click();
  await expect(page.locator('#pain-view')).toHaveText('5');
  await expect(morePain).toBeDisabled();
  await expect(
    page.locator('#reservation-form [data-target=croissant][data-step="1"]'),
  ).toBeDisabled();
  await expect(page.locator('#total')).toContainText('14,70');
  await expect(page.locator('[data-cart-count]')).toHaveText('6');
});

test('pa fix: sign up, skip, pause, resume and cancel with one click each', async ({
  page,
  request,
}) => {
  const day = await openDay(request);
  await page.goto('/es/pan-fijo');
  // The day of the open bake, so the first order is placed right away.
  await page
    .locator(`#subscription-form input[name=day][value=${day}]`)
    .check({ force: true });
  await expect(page.locator('#sub-total')).toContainText('5,00');
  await page
    .locator('#subscription-form input[name=plan][value=custom]')
    .check({ force: true });
  await page
    .locator('#subscription-form input[name=payment][value=cash]')
    .check({ force: true });
  await page.locator('#sub-quantity').selectOption('2');
  await page.locator('#sub-banana').selectOption('1');
  await expect(page.locator('#sub-total')).toContainText('18,00');
  // Home delivery asks for the town and street; pickup hides them.
  await expect(page.locator('#sub-address')).toBeVisible();
  await page
    .locator('#subscription-form input[value=pickup]')
    .check({ force: true });
  await expect(page.locator('#sub-address')).toBeHidden();
  await page
    .locator('#subscription-form input[value=home]')
    .check({ force: true });
  await page.locator('#sub-town').selectOption('sant-just');
  await page.locator('#sub-address').fill('Carrer Major 1, 2n 1a');
  await page.locator('#sub-name').fill('Ana Prueba');
  await page.locator('#sub-email').fill('ana@example.com');
  await page.locator('#sub-phone').fill('612345678');
  await page.locator('input[name=terms]').check();
  await page.locator('input[name=privacy]').check();
  await page.locator('#subscription-form button[type=submit]').click();
  await expect(page.locator('#subscription-result')).toBeVisible();
  await expect(page.locator('#subscription-result [data-first]')).toContainText(
    'Tu primera entrega',
  );
  let data = await readData();
  expect(data.subscriptions).toHaveLength(1);
  expect(data.subscriptions[0]).toMatchObject({
    quantity: 2,
    banana: 1,
    frequency: 'weekly',
    town: 'sant-just',
    status: 'ACTIVE',
  });
  // The first order is placed right away, flagged as a pa fix with its links.
  expect(data.orders).toHaveLength(1);
  expect(data.orders[0].subscription.token).toBe(data.subscriptions[0].token);
  expect(data.orders[0].cancelToken).toBeTruthy();
  expect(data.orders[0].source).toBe('pafix');

  await page.locator('#subscription-result [data-manage]').click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'Tu pan fijo',
  );
  await expect(page.locator('main')).toContainText('2 × La de cada semana');
  await expect(page.locator('main')).toContainText('Carrer Major 1, 2n 1a');
  // Opening the link never changes anything: only the buttons do.
  data = await readData();
  expect(data.orders[0].status).toBe('CONFIRMED');

  await page.getByRole('button', { name: 'Saltar esta semana' }).click();
  await expect(page.locator('.manage-notice')).toContainText(
    'esta semana no recibirás pan',
  );
  expect((await readData()).orders[0].status).toBe('CANCELLED');
  // With nothing open, the next skip applies to the next bake.
  await page.getByRole('button', { name: 'Saltar la próxima entrega' }).click();
  await expect(page.locator('.manage-notice')).toContainText(
    'saltaremos la próxima entrega',
  );
  expect((await readData()).subscriptions[0].skipRemaining).toBe(1);
  await page
    .getByRole('button', { name: 'No, mantener la próxima entrega' })
    .click();
  expect((await readData()).subscriptions[0].skipRemaining).toBe(0);

  await page.getByRole('button', { name: 'Pausar mi pan fijo' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'Tu pan fijo está en pausa',
  );
  await page.getByRole('button', { name: 'Reanudar mi pan fijo' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'Tu pan fijo',
  );
  await page.getByRole('button', { name: 'Darme de baja' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'Pan fijo cancelado',
  );
  expect((await readData()).subscriptions[0].status).toBe('CANCELLED');
  await expect(
    page.getByRole('link', { name: 'Volver a apuntarme' }),
  ).toBeVisible();
  const result = await new AxeBuilder({ page }).analyze();
  expect(result.violations).toEqual([]);
});

test('pa fix from the home page, by card, and changed from the panel', async ({
  page,
  request,
}) => {
  const day = await openDay(request);
  await page.goto('/es/');
  const config = page.locator('#pa-fix');
  // Closed it is one clickable poster; it opens in place.
  await expect(config.locator('form')).toBeHidden();
  await config.locator('summary').click();
  await expect(config.locator('form')).toBeVisible();
  await expect(config.locator('output')).toContainText('5,00');
  await config.locator('input[value="1-0-kalamata"]').check({ force: true });
  await expect(config.locator('output')).toContainText('11,50');
  await config.locator('input[value="2-0"]').check({ force: true });
  await expect(config.locator('output')).toContainText('10,00');
  await config.locator('input[value=biweekly]').check({ force: true });
  await config.locator(`input[value=${day}]`).check({ force: true });
  await config.getByRole('button', { name: /Empezar mi Pan fijo/ }).click();
  // Everything chosen is already set on the sign-up page.
  await expect(page).toHaveURL(/\/es\/pan-fijo\?/);
  const form = page.locator('#subscription-form');
  await expect(form.locator('input[value="2-0"]')).toBeChecked();
  await expect(form.locator('input[value=biweekly]')).toBeChecked();
  await expect(form.locator(`input[name=day][value=${day}]`)).toBeChecked();
  await expect(form.locator('input[value=card]')).toBeChecked();
  await expect(page.locator('#sub-total')).toContainText('10,00');
  await expect(page.locator('#sub-quantity')).toBeHidden();
  await form.locator('input[value=pickup]').check({ force: true });
  await page.locator('#sub-name').fill('Ana Prueba');
  await page.locator('#sub-email').fill('ana@example.com');
  await page.locator('#sub-phone').fill('612345678');
  await page.locator('input[name=terms]').check();
  await page.locator('input[name=privacy]').check();
  const send = form.getByRole('button', { name: 'Poner mi tarjeta y empezar' });
  // The card is not authorised: nothing starts and the form is as it was.
  await page.route('**/api/payments/demo?*', (route) =>
    route.continue({ url: `${route.request().url()}&fail=1` }),
  );
  await send.click();
  await expect(form.locator('.form-error')).toContainText(
    'no se ha cobrado nada',
  );
  await expect(page.locator('#sub-name')).toHaveValue('Ana Prueba');
  await expect(form.locator('input[value="2-0"]')).toBeChecked();
  expect((await readData()).orders).toHaveLength(0);
  // Authorised: it starts, and the private token leaves the address bar.
  await page.unroute('**/api/payments/demo?*');
  await send.click();
  await expect(page.locator('#subscription-result')).toBeVisible();
  await expect(page.locator('#subscription-result [data-first]')).toContainText(
    'Tu primera entrega',
  );
  expect(page.url()).not.toContain('alta=');
  let data = await readData();
  expect(data.subscriptions).toHaveLength(1);
  expect(data.subscriptions[0]).toMatchObject({
    quantity: 2,
    frequency: 'biweekly',
    payment: 'card',
    status: 'ACTIVE',
  });
  expect(data.orders).toHaveLength(1);
  expect(data.orders[0]).toMatchObject({
    status: 'CONFIRMED',
    total: 1000,
    payment: { method: 'card', status: 'DUE' },
  });
  await page.locator('#subscription-result [data-manage]').click();
  await expect(page.locator('.manage-summary')).toContainText('Visa ···· 4242');

  // The owner changes it, with this week's order.
  await page.goto('/gestio/pa-fix');
  await page.getByLabel('Contraseña').fill('e2e-password-local');
  await page.getByRole('button', { name: 'Entrar' }).click();
  const card = page.locator('#panfijo .admin-orders li', {
    hasText: 'Ana Prueba',
  });
  await expect(card).toContainText('Tarjeta automática');
  await card.locator('summary', { hasText: 'Modificar' }).click();
  await card.getByLabel('La de cada semana').selectOption('1');
  await card.getByLabel('Banana bread').selectOption('1');
  await card.getByLabel('Aceitunas negras y romero').first().selectOption('1');
  await card.getByLabel('Frecuencia').selectOption('weekly');
  const audit = await new AxeBuilder({ page }).analyze();
  expect(audit.violations).toEqual([]);
  await card.getByRole('button', { name: /Guardar el pan fijo/ }).click();
  await expect(page.locator('#panfijo .admin-notice')).toContainText(
    'también su pedido de esta semana',
  );
  data = await readData();
  expect(data.subscriptions[0]).toMatchObject({
    quantity: 1,
    banana: 1,
    extras: { kalamata: 1 },
    frequency: 'weekly',
    payment: 'card',
  });
  expect(data.orders[0]).toMatchObject({
    total: 1950,
    payment: { method: 'card', status: 'DUE' },
  });
  await card.getByRole('button', { name: 'Saltar la próxima' }).click();
  await expect(page.locator('#panfijo .admin-notice')).toContainText(
    'se salta la próxima entrega',
  );
  expect((await readData()).orders[0].status).toBe('CANCELLED');
});

test('pa fix with any bread of the menu, straight from an order or by hand', async ({
  page,
  request,
}) => {
  const day = await openDay(request);
  await page.goto('/es/pan-fijo?plan=custom');
  const form = page.locator('#subscription-form');
  await expect(page.locator('#sub-quantity')).toBeVisible();
  await page.locator('#sub-quantity').selectOption('1');
  await page.locator('#sub-kalamata').selectOption('1');
  await page.locator('#sub-croissant').selectOption('2');
  // Two pieces of pa de coca are a pack: 4,50 €.
  await page.locator('#sub-pa_de_coca').selectOption('2');
  await expect(page.locator('#sub-total')).toContainText('20,40');
  const audit = await new AxeBuilder({ page }).analyze();
  expect(audit.violations).toEqual([]);
  await form.locator(`input[name=day][value=${day}]`).check({ force: true });
  await form.locator('input[value=pickup]').check({ force: true });
  await form.locator('input[value=cash]').check({ force: true });
  await page.locator('#sub-name').fill('Ana Prueba');
  await page.locator('#sub-email').fill('ana@example.com');
  await page.locator('#sub-phone').fill('612345678');
  await page.locator('input[name=terms]').check();
  await page.locator('input[name=privacy]').check();
  await form.locator('button[type=submit]').click();
  await expect(page.locator('#subscription-result')).toBeVisible();
  const data = await readData();
  expect(data.subscriptions[0].extras).toEqual({
    kalamata: 1,
    croissant: 2,
    pa_de_coca_pack: 1,
  });
  expect(data.orders[0].total).toBe(2040);
  await page.locator('#subscription-result [data-manage]').click();
  await expect(page.locator('.manage-summary')).toContainText(
    '1 × Aceitunas negras y romero',
  );
});

test('«¿ya tienes Pan fijo?»: the page sends the private link and never tells who has one', async ({
  page,
}) => {
  await page.goto('/es/pan-fijo');
  // Nothing on the page promises a button that is not there.
  await expect(page.locator('main')).not.toContainText(/un clic/i);
  await page.getByRole('link', { name: '¿Ya tienes Pan fijo?' }).click();
  await page.locator('#link-email').fill('nadie@example.com');
  await page.getByRole('button', { name: 'Enviarme mi enlace' }).click();
  await expect(page.locator('.fix-mine-sent')).toContainText(
    'Si ese email tiene un Pan fijo',
  );
  await expect(
    page.getByRole('link', { name: 'escríbeme por WhatsApp' }),
  ).toHaveAttribute('href', /wa\.me\/\d+\?text=/);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
});

test('a pa fix for the other day waits for a bake of its own day', async ({
  page,
  request,
}) => {
  const other: Day = (await openDay(request)) === 'sat' ? 'wed' : 'sat';
  await page.goto('/pa-fix');
  await page
    .locator(`#subscription-form input[name=day][value=${other}]`)
    .check({ force: true });
  await page
    .locator('#subscription-form input[value=pickup]')
    .check({ force: true });
  await page
    .locator('#subscription-form input[name=payment][value=cash]')
    .check({ force: true });
  await page.locator('#sub-name').fill('Oficina Prova');
  await page.locator('#sub-email').fill('oficina@example.com');
  await page.locator('#sub-phone').fill('612345678');
  await page.locator('input[name=terms]').check();
  await page.locator('input[name=privacy]').check();
  await page.locator('#subscription-form button[type=submit]').click();
  await expect(page.locator('#subscription-result')).toBeVisible();
  const data = await readData();
  expect(data.subscriptions[0]).toMatchObject({ day: other, status: 'ACTIVE' });
  // The open bake is of the other day: no order for this pa fix yet.
  expect(data.orders).toHaveLength(0);
  await page.locator('#subscription-result [data-manage]').click();
  await expect(page.locator('.manage-summary')).toContainText(
    `Cada ${dayName.ca[other]}`,
  );
});
test('pa fix sign-up validation, language and bad links', async ({
  page,
  request,
}) => {
  const base = {
    name: 'Ana',
    email: 'ana@example.com',
    phone: '612345678',
    quantity: 1,
    delivery: 'pickup',
    terms: 'yes',
    privacy: 'yes',
  };
  const post = (data: object, lang = 'es', headers = origin) =>
    request.post(`/api/subscriptions?lang=${lang}`, { headers, data });
  expect((await post({ ...base, terms: '' })).status()).toBe(400);
  const noTown = await post(
    { ...base, delivery: 'home', address: 'Carrer Major 1' },
    'ca',
  );
  expect(noTown.status()).toBe(400);
  expect((await noTown.json()).error).toBe(
    'Tria el teu municipi per a l’entrega a domicili.',
  );
  expect((await post({ ...base, quantity: 0 })).status()).toBe(400);
  expect((await post({ ...base, frequency: 'daily' })).status()).toBe(400);
  expect((await post({ ...base, website: 'spam' })).status()).toBe(400);
  expect((await post(base, 'es', {} as typeof origin)).status()).toBe(403);
  expect((await readData()).subscriptions ?? []).toHaveLength(0);
  const ok = await post(base);
  expect(ok.status()).toBe(201);
  // A repeated request does not create a second subscription.
  expect((await post(base)).status()).toBe(201);
  expect((await readData()).subscriptions).toHaveLength(1);

  await page.goto(
    '/subscripcio?token=00000000-0000-4000-8000-000000000000&lang=ca',
  );
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'L’enllaç no és vàlid.',
  );
  await page.goto('/subscripcio');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'L’enllaç no és vàlid.',
  );
  await page.goto('/pa-fix');
  await expect(page.locator('html')).toHaveAttribute('lang', 'ca');
  await expect(page.getByRole('heading', { level: 1 })).toContainText(
    'El teu pa de cada setmana',
  );
  await expect(page.locator('.lang-switch[hreflang=es]')).toHaveAttribute(
    'href',
    '/es/pan-fijo',
  );
  await expect(page.locator('.lang-switch[hreflang=en]')).toHaveAttribute(
    'href',
    '/en/weekly-bread',
  );
});

test('cancel an order with one click from its private link', async ({
  page,
  request,
}) => {
  const created = await request.post('/api/reservations?lang=ca', {
    headers: origin,
    data: {
      requestId: crypto.randomUUID(),
      bakeId: 'hornada-001',
      name: 'Ana Prueba',
      email: 'ana@example.com',
      phone: '612345678',
      product: 'clasica',
      quantity: 2,
      pickup: 'yes',
      privacy: 'yes',
    },
  });
  expect(created.status()).toBe(201);
  const [order] = (await readData()).orders;
  expect(order.cancelToken).toMatch(/^[0-9a-f-]{36}$/);
  await page.goto(`/comanda?token=${order.cancelToken}&lang=ca`);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'Vols cancel·lar aquesta comanda?',
  );
  await expect(page.locator('main')).toContainText(order.code);
  // The page alone (what a mail scanner opens) cancels nothing.
  expect((await readData()).orders[0].status).toBe('CONFIRMED');
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page.getByRole('button', { name: 'Sí, cancel·lar la comanda' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'Comanda cancel·lada.',
  );
  expect((await readData()).orders[0].status).toBe('CANCELLED');
  await page.goto(`/comanda?token=${order.cancelToken}&lang=es`);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'Este pedido ya estaba cancelado.',
  );
  await page.goto('/comanda?token=nope');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'L’enllaç no és vàlid.',
  );
  // Cross-origin posts are ignored.
  const forged = await request.post(`/comanda?lang=es`, {
    headers: { origin: 'https://evil.example' },
    form: { token: order.cancelToken },
  });
  // Astro refuses cross-origin form posts outright.
  expect(forged.status()).toBe(403);
  // The freed loaves can be booked again.
  const left = await request.get('/api/bake');
  expect((await left.json()).bread).toEqual({ level: 'ok', max: 6 });
});

test('owner panel lists pa fix subscribers and can pause, resume and cancel them', async ({
  page,
  request,
}) => {
  const day = await openDay(request);
  const joined = await request.post('/api/subscriptions?lang=es', {
    headers: origin,
    data: {
      day,
      name: 'Marta Fija',
      email: 'marta@example.com',
      phone: '612345678',
      quantity: 2,
      frequency: 'biweekly',
      delivery: 'home',
      town: 'sant-boi',
      address: 'Carrer Major 1',
      terms: 'yes',
      privacy: 'yes',
    },
  });
  expect(joined.status()).toBe(201);
  await page.goto('/gestio/pa-fix');
  await page.getByLabel('Contraseña').fill('e2e-password-local');
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.locator('#panfijo-title')).toContainText('1 activos');
  const card = page.locator('#panfijo .admin-orders li', {
    hasText: 'Marta Fija',
  });
  await expect(card).toContainText('2 × La de cada semana');
  await expect(card).toContainText(`Un ${dayName.es[day]} sí y otro no`);
  await expect(card).toContainText('Carrer Major 1');
  await expect(card).toContainText('612345678');
  await card.getByRole('button', { name: 'Pausar' }).click();
  await expect(page.locator('#panfijo .admin-notice')).toContainText(
    'Pan fijo pausado',
  );
  const data = await readData();
  expect(data.subscriptions[0].status).toBe('PAUSED');
  // Pausing also cancels this week's open order.
  expect(data.orders[0].status).toBe('CANCELLED');
  await expect(page.locator('#panfijo-title')).toContainText('1 en pausa');
  await card.getByRole('button', { name: 'Reanudar' }).click();
  expect((await readData()).subscriptions[0].status).toBe('ACTIVE');
  await card.locator('summary', { hasText: 'Dar de baja' }).click();
  await card
    .getByRole('button', { name: 'Sí, dar de baja a Marta Fija' })
    .click();
  await expect(page.locator('#panfijo .admin-notice')).toContainText(
    'Pan fijo dado de baja',
  );
  expect((await readData()).subscriptions[0].status).toBe('CANCELLED');
  await expect(card).toContainText('De baja');
  await expect(card.getByRole('button')).toHaveCount(0);
  const result = await new AxeBuilder({ page }).analyze();
  expect(result.violations).toEqual([]);
});

test('no banana bread gift nor free 4th loaf anywhere', async ({
  page,
  request,
}) => {
  await page.goto('/es/');
  await expect(page.locator('.order-lede')).toContainText(
    'Envío desde 1 €, gratis desde 20 €, y pagas al recibirlo.',
  );
  // The banana bread welcome gift is over: not in the hero nor by the ticket.
  await expect(page.locator('.hero-gift')).toHaveCount(0);
  await expect(page.locator('#regal')).toHaveCount(0);
  // The only gift is the "invite a neighbour" croissant, never banana bread.
  await expect(page.locator('body')).not.toContainText(
    /banana bread de regalo|dos trozos/i,
  );
  await expect(page.locator('.invite')).toHaveCount(0);
  await expect(page.locator('body')).not.toContainText(
    /4\.º|corre de mi cuenta/,
  );
  await expect(page.locator('body')).not.toContainText('chutney');
  await expect(page.locator('body')).not.toContainText('suscripciones');
  await expect(page.locator('.ferment')).toContainText('Mi pan fermenta hasta');
  // The pa fix block leads to the sign-up page.
  await expect(
    page.locator('.fix').getByRole('link', { name: /Pan fijo/ }),
  ).toHaveAttribute('href', '/es/pan-fijo');
  await expect(page.locator('.form-footnote').first()).toContainText(
    'Cancelas desde el email del pedido hasta el cierre.',
  );
  const book = (email: string) =>
    request.post('/api/reservations', {
      headers: origin,
      data: {
        requestId: crypto.randomUUID(),
        bakeId: 'hornada-001',
        name: 'Ana Prueba',
        email,
        phone: '612345678',
        product: 'clasica',
        quantity: 1,
        pickup: 'yes',
        privacy: 'yes',
      },
    });
  expect((await (await book('ana@example.com')).json()).firstOrder).toBe(true);
  expect((await (await book('ana@example.com')).json()).firstOrder).toBe(false);
  expect((await (await book('otra@example.com')).json()).firstOrder).toBe(true);
  const orders = (await readData()).orders;
  expect(orders.map((o: { firstOrder: boolean }) => o.firstOrder)).toEqual([
    true,
    false,
    true,
  ]);
  // The on-screen confirmation offers the pa fix, without any gift.
  await reset();
  await page.goto('/es/');
  await showLines(page);
  await page
    .locator('#reservation-form [data-target=quantity][data-step="1"]')
    .click();
  await page.locator('input[name=delivery][value=home]').check({ force: true });
  await page.locator('#town').selectOption('sant-boi');
  await page.locator('#address').fill('Carrer Major 1, 2n');
  await page.getByLabel('Tu nombre', { exact: true }).fill('Bea Prueba');
  await page.locator('#email').fill('bea@example.com');
  await page.locator('#phone').fill('612345678');
  await page.locator('input[name=pickup]').check();
  await page.locator('#reservation-form button[type=submit]').click();
  await expect(page.locator('#confirmation')).toBeVisible();
  // No banana bread gift; the only gift is the "invite a neighbour" croissant.
  await expect(page.locator('#confirmation')).not.toContainText(
    /banana bread de regalo|Con este pedido tienes/i,
  );
  await expect(page.locator('#confirmation')).toContainText(
    'Invita a un vecino',
  );
  await expect(
    page.locator('#confirmation').getByRole('link', { name: /Pan fijo/ }),
  ).toHaveAttribute('href', '/es/pan-fijo');
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
});

test('checkout opt-in: the weekly email is optional and unticked by default', async ({
  page,
}) => {
  const fill = async (email: string, news: boolean) => {
    await page.goto('/');
    await page.locator('#reservation-form [name=name]').fill('Ona Prova');
    await page.locator('#email').fill(email);
    await page.locator('#phone').fill('612345678');
    await page.locator('input[name=delivery][value=pickup]').check({
      force: true,
    });
    await showLines(page);
    await page
      .locator('#reservation-form [data-target=quantity][data-step="1"]')
      .click();
    await page.locator('input[name=pickup]').check();
    const box = page.locator('input[name=news]');
    await expect(box).not.toBeChecked();
    await expect(page.locator('#reservation-form')).toContainText(
      'avisa’m per correu quan obri cada fornada del dissabte',
    );
    if (news) await box.check();
    await page.locator('#reservation-form button[type=submit]').click();
    await expect(page.locator('#confirmation')).toBeVisible();
  };
  await fill('sense@example.com', false);
  await fill('amb@example.com', true);
  await expect
    .poll(async () => (await readData()).waitlist)
    .toEqual([
      expect.objectContaining({
        email: 'amb@example.com',
        lang: 'ca',
        confirmedAt: expect.any(String),
      }),
    ]);
});
test('invite a neighbour: personal link, invited note and gift croissant', async ({
  page,
}) => {
  const order = async (email: string) => {
    await page.locator('#reservation-form [name=name]').fill('Ona Prova');
    await page.locator('#email').fill(email);
    await page.locator('#phone').fill('612345678');
    await page.locator('input[name=delivery][value=pickup]').check({
      force: true,
    });
    await showLines(page);
    await page
      .locator('#reservation-form [data-target=quantity][data-step="1"]')
      .click();
    await page.locator('input[name=pickup]').check();
    await page.locator('#reservation-form button[type=submit]').click();
    await expect(page.locator('#confirmation')).toBeVisible();
  };
  await page.goto('/');
  await expect(page.locator('#referral-note')).toBeHidden();
  // Only buyers and invited friends see the programme, not the home page.
  await expect(page.locator('body')).not.toContainText('dos croissants');
  await order('ona@example.com');
  const share = page.locator('#confirmation a[data-invite]');
  await expect(share).toContainText('Enviar la invitació per WhatsApp');
  await expect(page.locator('#confirmation .invite-card')).toContainText(
    'dos croissants.',
  );
  await expect(page.locator('#confirmation .invite-copy input')).toHaveValue(
    /\?ref=[A-HJKMNP-Z2-9]{6}/,
  );
  const invite = new URL((await share.getAttribute('data-invite'))!);
  const code = invite.searchParams.get('ref')!;
  expect(code).toMatch(/^[A-HJKMNP-Z2-9]{6}$/);
  expect(invite.searchParams.get('utm_source')).toBe('referral');
  await expect(page.locator('#confirmation')).not.toContainText(
    'croissant de regal.',
  );

  // The friend opens the link: the form says they come invited.
  await page.goto(`/?ref=${code}&utm_source=referral`);
  await expect(page.locator('#referral-note')).toBeVisible();
  await expect(page.locator('#referral-note')).toContainText(
    'Vens convidat per un veí',
  );
  await order('pau@example.com');
  await expect(page.locator('#confirmation')).toContainText(
    'Amb aquesta comanda tens un croissant de regal.',
  );
  const data = await readData();
  const pau = data.orders.find(
    (o: { email: string }) => o.email === 'pau@example.com',
  );
  expect(pau).toMatchObject({ invited: true, source: 'referral' });
  expect(data.referrals).toEqual([
    expect.objectContaining({ referrerEmail: 'ona@example.com' }),
  ]);

  // The owner panel shows the gift to hand over.
  await page.goto('/gestio');
  await page.locator('input[name=password]').fill('e2e-password-local');
  await page.locator('form button[type=submit]').first().click();
  await expect(page.locator('#pedidos .admin-orders')).toContainText(
    '1 croissant de regalo · invitado',
  );
});
test('Christmas page: open while its bake takes orders, otherwise back to the shop', async ({
  page,
}) => {
  // The calendar is the real one: before 1 December and after the last close
  // the page sends visitors to the shop; in between it shows the chosen bake.
  const open = earlyBakesOpen().map((e) => e.pickupDate.slice(-2));
  await page.goto('/nadal');
  if (!open.length) {
    await expect(page).toHaveURL(/\/$/);
    await page.goto('/es/navidad?dia=24');
    await expect(page).toHaveURL(/\/es\/$/);
    await expect(page.locator('.xmas-strip')).toHaveCount(0);
    return;
  }
  await expect(page).toHaveURL(/\/nadal$/);
  for (const day of open) {
    await page.goto(`/es/navidad?dia=${day}`);
    await expect(page).toHaveURL(new RegExp(`/es/navidad\\?dia=${day}$`));
    // (The demo data has a single bake: the page shows it, form included.)
    await expect(page.locator('#reservation-form')).toBeVisible();
  }
});
test('manual order: an Instagram order is noted in /gestio and counts in the bake', async ({
  page,
}) => {
  await page.goto('/gestio');
  await page.locator('input[name=password]').fill('e2e-password-local');
  await page.locator('form button[type=submit]').first().click();
  const manual = page.locator('#manual');
  await manual.locator('summary').click();
  await manual.locator('#m-source').selectOption('instagram');
  await manual.locator('#m-clasica-0').fill('2');
  await manual.locator('#m-croissant').fill('1');
  await manual.locator('#m-pain').fill('1');
  await manual.locator('#m-delivery').selectOption('pickup');
  await manual.locator('#m-name').fill('Clara Insta');
  await manual.locator('#m-phone').fill('612345678');
  await manual.getByRole('button', { name: 'Apuntar pedido' }).click();
  await expect(page.locator('#manual .admin-notice')).toContainText(
    'Pedido apuntado',
  );
  // A pickup says so plainly: where it is collected.
  await expect(page.locator('#pedidos')).toContainText(
    'Recoge en Sant Boi · delante del Mercat de la Muntanyeta',
  );
  const orders = (await readData()).orders;
  expect(orders).toHaveLength(1);
  expect(orders[0].name).toBe('Clara Insta');
  expect(orders[0].source).toBe('instagram');
  expect(orders[0].total).toBe(1470);
  // The message to paste back in the chat: code, items and what to pay.
  const message = page.locator('#m-message');
  const lines = (await message.inputValue())
    .replace(/\u00a0/g, ' ')
    .split('\n');
  expect(lines.slice(0, -1)).toEqual([
    'Aquí tienes tu pedido de Molla:',
    '',
    `Pedido - ${orders[0].code}`,
    '',
    '2 × La de cada semana · 10,00 €',
    '1 × Croissant · 2,20 €',
    '1 × Xocomolla · 2,50 €',
    '',
    'Total a pagar: 14,70 € · en efectivo al recibirlo',
  ]);
  expect(lines.at(-1)).toMatch(/^Entrega: .+ · recogida en Sant Boi$/);
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await manual.getByRole('button', { name: 'Copiar mensaje' }).click();
  await expect(manual.getByRole('button', { name: 'Copiado ✓' })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
    await message.inputValue(),
  );
  // The same message stays on the order, to copy it again later.
  const card = page.locator('#pedidos .admin-orders li', {
    hasText: orders[0].code,
  });
  await card.getByText('Mensaje del pedido para WhatsApp o Instagram…').click();
  await card.getByRole('button', { name: 'Copiar mensaje' }).click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
    await message.inputValue(),
  );
  // Home delivery without an address is refused with the reason.
  await manual.locator('summary').click();
  await manual.locator('#m-clasica-0').fill('1');
  await manual.locator('#m-delivery').selectOption('home');
  await manual.locator('#m-name').fill('Sense Adreça');
  await manual.locator('#m-phone').fill('612345679');
  await manual.getByRole('button', { name: 'Apuntar pedido' }).click();
  await expect(page.locator('#manual .admin-notice')).toContainText(
    'No se ha podido apuntar',
  );
  expect((await readData()).orders).toHaveLength(1);
});
test('manual order: «envío 0 €» for an early customer, and on or off when editing', async ({
  page,
}) => {
  await page.goto('/gestio');
  await page.locator('input[name=password]').fill('e2e-password-local');
  await page.locator('form button[type=submit]').first().click();
  const manual = page.locator('#manual');
  await manual.locator('summary').click();
  await manual.locator('#m-clasica-0').fill('1');
  await manual.locator('#m-delivery').selectOption('home');
  await manual.locator('#m-town').selectOption('sant-boi');
  await manual.locator('#m-address').fill('Carrer Major 4');
  await manual.locator('#m-name').fill('Primera Clienta');
  await manual.locator('#m-phone').fill('612345677');
  await manual.getByLabel('Envío 0 €').check();
  await expect(manual.locator('[data-order-total]')).toContainText('sin envío');
  await manual.getByRole('button', { name: 'Apuntar pedido' }).click();
  await expect(page.locator('#manual .admin-notice')).toContainText(
    'Pedido apuntado',
  );
  let [order] = (await readData()).orders;
  expect(order.shipping).toBe(0);
  expect(order.total).toBe(500);
  expect(order.freeShipping).toBe(true);
  const card = page.locator('#pedidos .admin-orders li', {
    hasText: order.code,
  });
  await expect(
    card.locator('.admin-badge', { hasText: 'Envío 0 €' }),
  ).toBeVisible();
  // The day's cash counts no delivery for it.
  // Editing: untick it and the usual fee comes back…
  await card.getByText('Editar pedido…').click();
  await card.getByLabel('Envío 0 €').uncheck();
  await card.getByRole('button', { name: /Guardar cambios/ }).click();
  [order] = (await readData()).orders;
  expect(order.shipping).toBe(100);
  expect(order.total).toBe(600);
  expect(order.freeShipping).toBeUndefined();
  // …and tick it on an order that had a fee to take it away.
  const again = page.locator('#pedidos .admin-orders li', {
    hasText: order.code,
  });
  await again.getByText('Editar pedido…').click();
  await again.getByLabel('Envío 0 €').check();
  await again.getByRole('button', { name: /Guardar cambios/ }).click();
  [order] = (await readData()).orders;
  expect(order.shipping).toBe(0);
  expect(order.total).toBe(500);
});
test('manual order: a discount in euros, changed or taken away when editing', async ({
  page,
}) => {
  await page.goto('/gestio');
  await page.locator('input[name=password]').fill('e2e-password-local');
  await page.locator('form button[type=submit]').first().click();
  const manual = page.locator('#manual');
  await manual.locator('summary').click();
  await manual.locator('#m-clasica-0').fill('2');
  await manual.locator('#m-delivery').selectOption('pickup');
  await manual.locator('#m-name').fill('Clienta Descompte');
  await manual.locator('#m-phone').fill('612345676');
  // More than the order costs is refused, with the reason.
  await manual.getByLabel('Descuento (€)').fill('20');
  await manual.getByRole('button', { name: 'Apuntar pedido' }).click();
  await expect(page.locator('#manual .admin-notice')).toContainText(
    'El descuento tiene que ser',
  );
  expect((await readData()).orders).toHaveLength(0);
  // The form stays open to fix it.
  await manual.locator('#m-clasica-0').fill('2');
  await manual.locator('#m-delivery').selectOption('pickup');
  await manual.locator('#m-name').fill('Clienta Descompte');
  await manual.locator('#m-phone').fill('612345676');
  await manual.getByLabel('Descuento (€)').fill('2');
  await expect(manual.locator('[data-order-total]')).toContainText(
    'menos 2,00 € de descuento',
  );
  await manual.getByRole('button', { name: 'Apuntar pedido' }).click();
  await expect(page.locator('#manual .admin-notice')).toContainText(
    'Pedido apuntado',
  );
  let [order] = (await readData()).orders;
  expect(order.discount).toBe(200);
  expect(order.total).toBe(800);
  // The message for the chat says it, and the total is what to collect.
  const message = (await page.locator('#m-message').inputValue()).replace(
    /\u00a0/g,
    ' ',
  );
  expect(message).toContain('Descuento · −2,00 €');
  expect(message).toContain('Total a pagar: 8,00 €');
  const card = () =>
    page.locator('#pedidos .admin-orders li', { hasText: order.code });
  await expect(
    card().locator('.admin-badge', { hasText: 'Descuento' }),
  ).toBeVisible();
  // The bake's money shows the discounts, already taken off.
  await expect(page.locator('.admin-money')).toContainText(
    'Descuentos (ya restados)',
  );
  // Editing: another amount…
  await card().getByText('Editar pedido…').click();
  await expect(card().getByLabel('Descuento (€)')).toHaveValue('2');
  await card().getByLabel('Descuento (€)').fill('1,50');
  await card()
    .getByRole('button', { name: /Guardar cambios/ })
    .click();
  [order] = (await readData()).orders;
  expect(order.discount).toBe(150);
  expect(order.total).toBe(850);
  // …or none.
  await card().getByText('Editar pedido…').click();
  await card().getByLabel('Descuento (€)').fill('');
  await card()
    .getByRole('button', { name: /Guardar cambios/ })
    .click();
  [order] = (await readData()).orders;
  expect(order.discount).toBeUndefined();
  expect(order.total).toBe(1000);
});
test('the hero button books one loaf in one tap and opens the order form', async ({
  page,
  request,
}) => {
  const day = await openDay(request);
  await page.goto('/es/');
  await expect(page.locator('#bake-title')).toContainText(dayName.es[day]);
  const cta = page.locator('[data-bake-cta]');
  await expect(cta).toContainText('Reservar 1 hogaza · 5,00 €');
  // Without JavaScript it is still a link to the form.
  await expect(cta).toHaveAttribute('href', '#reservation-form');
  await expect(page.locator('.stub-trust')).toContainText('4,9/5 en Google');
  // An empty ticket lists nothing at zero and offers one tap instead.
  await expect(
    page.locator('#reservation-form [data-line]:visible'),
  ).toHaveCount(0);
  await cta.click();
  await expect(page.locator('#quantity')).toHaveValue('1');
  await expect(page.locator('#total')).toContainText('5,00');
  await expect(
    page.locator('#reservation-form [data-line=loaf]'),
  ).toBeVisible();
  await expect(page.locator('#reservation-form [data-line=pain]')).toBeHidden();
  await expect(
    page.locator('#reservation-form button[type=submit]'),
  ).toContainText('· 5,00 €');
  // A second tap does not add a second loaf.
  await cta.click();
  await expect(page.locator('#quantity')).toHaveValue('1');
  await page.locator('#reservation-form [data-more-products]').click();
  await expect(
    page.locator('#reservation-form [data-line=pain]'),
  ).toBeVisible();
  await expect(page.locator('#reservation-form [data-empty]')).toBeHidden();
  // No consent box to tick: the privacy line sits under the button.
  await expect(
    page.locator('#reservation-form input[name=privacy][type=checkbox]'),
  ).toHaveCount(0);
  await expect(page.locator('#reservation-form .form-footnote')).toContainText(
    'Al reservar aceptas la',
  );
});

test('sourdough is back on the menu: it can be ordered', async ({
  page,
  request,
}) => {
  await page.goto('/es/');
  const card = page.locator('#carta .bread-card[data-bread=sourdough]');
  await expect(card).toContainText('Masa madre');
  await expect(card).not.toContainText('Temporalmente fuera de carta');
  await expect(page.locator('[data-buy=sourdough] > [data-add]')).toBeVisible();
  const direct = await request.post('/api/reservations', {
    headers: origin,
    data: {
      requestId: crypto.randomUUID(),
      bakeId: 'hornada-001',
      name: 'Ana',
      email: 'ana@example.com',
      phone: '612345678',
      product: 'clasica',
      quantity: 0,
      sourdough: 1,
      pickup: 'yes',
      privacy: 'yes',
    },
  });
  expect(direct.status()).toBe(201);
  const d = await readData();
  expect(
    d.orders[0].items.map((i: { product: string; quantity: number }) => [
      i.product,
      i.quantity,
    ]),
  ).toEqual([['masa-madre', 1]]);
});

test('60 % wholegrain: on the menu, in the order and in the oven quota', async ({
  page,
  request,
}) => {
  await page.goto('/es/');
  const menu = page.locator('#carta .bread-list').first();
  await expect(menu).toContainText('Integral 60 %');
  // Four of one bread at most…
  await page.locator('[data-buy=wholegrain] > [data-add]').click();
  const moreWholegrain = page.locator('[data-mini=wholegrain] [data-add]');
  for (let i = 0; i < 3; i++) await moreWholegrain.click();
  await expect(moreWholegrain).toBeDisabled();
  // …and six loaves in all: the breads share what is left in the oven.
  await page.locator('[data-buy=loaf] > [data-add]').click();
  await page.locator('[data-mini=loaf] [data-add]').click();
  await expect(page.locator('[data-buy=kalamata] > [data-add]')).toBeDisabled();
  await expect(page.locator('#total')).toContainText('30,00');
  await page.getByLabel('Tu nombre', { exact: true }).fill('Ana Pan');
  await page.locator('#phone').fill('612 345 679');
  await page.locator('input[name=delivery][value=home]').check({ force: true });
  await page.locator('#town').selectOption('sant-boi');
  await page.locator('#address').fill('Carrer Major 2');
  await page.locator('input[name=pickup]').check();
  await page.locator('#reservation-form button[type=submit]').click();
  await expect(page.locator('#confirmation')).toContainText(
    '2 × La de cada semana · 4 × Integral 60 %',
  );
  const d = await readData();
  expect(d.orders[0].quantity).toBe(6);
  expect(
    d.orders[0].items.map((i: { product: string; quantity: number }) => [
      i.product,
      i.quantity,
    ]),
  ).toEqual([
    ['clasica', 2],
    ['integral', 4],
  ]);
  expect(d.orders[0].total).toBe(3000);
  // Six of the 25 loaves are taken: the next order can still take six.
  const bake = await (await request.get('/api/bake')).json();
  expect(bake.bread).toEqual({ level: 'ok', max: 6 });
  // The owner sees how many of each bread to bake.
  await page.goto('/gestio');
  await page.locator('input[name=password]').fill('e2e-password-local');
  await page.locator('form button[type=submit]').first().click();
  const stats = page.locator('.admin-stats').first();
  await expect(stats).toContainText('Integral 60 %4');
});

test('breads with a filling and the milk loaf: menu in both languages, order and oven quota', async ({
  page,
  request,
}) => {
  await page.goto('/');
  const ca = page.locator('#carta');
  for (const name of [
    'Olives negres i romaní',
    'Nous',
    'Nous i taronja',
    'Xocolata',
    'Panses, nabius i festucs',
    'Pa de llet',
  ])
    await expect(ca.getByRole('heading', { name, exact: true })).toBeVisible();
  await page.goto('/es/');
  const menu = page.locator('#carta');
  for (const [name, price] of <const>[
    ['Aceitunas negras y romero', '6,50€'],
    ['Nueces', '7,00€'],
    ['Nueces y naranja', '7,00€'],
    ['Chocolate', '8,00€'],
    ['Pasas, arándanos y pistachos', '9,00€'],
    ['Pan de leche', '8,50€'],
  ]) {
    const card = menu.locator('.bread-card', {
      has: page.getByRole('heading', { name, exact: true }),
    });
    await expect(card).toContainText(price);
  }
  await page.locator('[data-buy=kalamata] > [data-add]').click();
  await page.locator('[data-buy=pan-de-leche] > [data-add]').click();
  await page.locator('[data-mini=pan-de-leche] [data-add]').click();
  await page.locator('[data-buy=pasas-pistachos] > [data-add]').click();
  // 6,50 + 2 × 8,50 + 9,00
  await expect(page.locator('#total')).toContainText('32,50');
  await page.getByLabel('Tu nombre', { exact: true }).fill('Ana Pan');
  await page.locator('#phone').fill('612 345 680');
  await page.locator('input[name=delivery][value=home]').check({ force: true });
  await page.locator('#town').selectOption('sant-boi');
  await page.locator('#address').fill('Carrer Major 2');
  await page.locator('input[name=pickup]').check();
  await page.locator('#reservation-form button[type=submit]').click();
  await expect(page.locator('#confirmation')).toContainText(
    '1 × Aceitunas negras y romero',
  );
  await expect(page.locator('#confirmation')).toContainText('2 × Pan de leche');
  const d = await readData();
  expect(d.orders[0].quantity).toBe(4);
  expect(
    d.orders[0].items.map((i: { product: string; quantity: number }) => [
      i.product,
      i.quantity,
    ]),
  ).toEqual([
    ['kalamata', 1],
    ['pasas-pistachos', 1],
    ['pan-de-leche', 2],
  ]);
  expect(d.orders[0].total).toBe(3250);
  // They take room in the same oven as the other breads.
  const bake = await (await request.get('/api/bake')).json();
  expect(bake.bread).toEqual({ level: 'ok', max: 6 });
  await page.goto('/gestio');
  await page.locator('input[name=password]').fill('e2e-password-local');
  await page.locator('form button[type=submit]').first().click();
  const stats = page.locator('.admin-stats').first();
  await expect(stats).toContainText('Pan de leche2');
  await expect(stats).toContainText('Aceitunas negras y romero1');
});

test('pa de coca: a piece or a pack of two, on the menu, the ticket and the panel', async ({
  page,
}) => {
  await page.goto('/es/');
  const card = page.locator('#carta .bread-card[data-bread=pa_de_coca]');
  await expect(card.getByRole('heading', { name: 'Pa de coca' })).toBeVisible();
  await expect(card).toContainText('2,50€');
  await expect(card).toContainText('Pieza suelta o pack de 2 piezas.');
  await expect(page.locator('#carta')).toContainText(
    'Harina de trigo, agua, sal y levadura.',
  );
  await page.locator('[data-buy=pa_de_coca] > [data-add]').click();
  await page.locator('[data-buy=pa_de_coca_pack] > [data-add]').click();
  // 2,50 + 4,50
  await expect(page.locator('#total')).toContainText('7,00');
  await page.getByLabel('Tu nombre', { exact: true }).fill('Coca Pan');
  await page.locator('#phone').fill('612 345 681');
  await page.locator('input[name=delivery][value=home]').check({ force: true });
  await page.locator('#town').selectOption('sant-boi');
  await page.locator('#address').fill('Carrer Major 3');
  await page.locator('input[name=pickup]').check();
  await page.locator('#reservation-form button[type=submit]').click();
  await expect(page.locator('#confirmation')).toContainText('1 × Pa de coca');
  await expect(page.locator('#confirmation')).toContainText(
    '1 × Pa de coca · pack de 2',
  );
  const d = await readData();
  expect(
    d.orders[0].items.map((i: { product: string; quantity: number }) => [
      i.product,
      i.quantity,
    ]),
  ).toEqual([
    ['pa_de_coca', 1],
    ['pa_de_coca_pack', 1],
  ]);
  // 7,00 € of bread + the usual delivery fee under the free minimum.
  expect(d.orders[0].total).toBe(800);
  await page.goto('/gestio');
  await page.locator('input[name=password]').fill('e2e-password-local');
  await page.locator('form button[type=submit]').first().click();
  const stats = page.locator('.admin-stats').first();
  await expect(stats).toContainText('Pa de coca1');
  await expect(stats).toContainText('Pa de coca · pack de 21');
});

test('pa de coca: two pieces become the pack of two, on the web and in the panel', async ({
  page,
}) => {
  await page.goto('/es/');
  await page.locator('[data-buy=pa_de_coca] > [data-add]').click();
  await page.locator('[data-mini=pa_de_coca] [data-add]').click();
  // The second piece makes a pack: 4,50 €, not 5,00 €.
  await expect(page.locator('[data-count=pa_de_coca_pack]')).toHaveText(/^1 /);
  await expect(page.locator('#total')).toContainText('4,50');
  await page.goto('/gestio');
  await page.locator('input[name=password]').fill('e2e-password-local');
  await page.locator('form button[type=submit]').first().click();
  const manual = page.locator('#manual');
  await manual.locator('summary').click();
  await manual.locator('#m-pa_de_coca-0').fill('2');
  await expect(manual.locator('[data-order-total]')).toContainText('4,50');
  await manual.locator('#m-delivery').selectOption('pickup');
  await manual.locator('#m-name').fill('Coca Dos');
  await manual.locator('#m-phone').fill('612345675');
  await manual.getByRole('button', { name: 'Apuntar pedido' }).click();
  await expect(page.locator('#manual .admin-notice')).toContainText(
    'Pedido apuntado',
  );
  const [order] = (await readData()).orders;
  expect(
    order.items.map((i: { product: string; quantity: number }) => [
      i.product,
      i.quantity,
    ]),
  ).toEqual([['pa_de_coca_pack', 1]]);
  expect(order.total).toBe(450);
});

test('a missing field is said in words next to it, not left to the browser', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/es/');
  await page.locator('[data-bake-cta]').click();
  await page.getByLabel('Tu nombre', { exact: true }).fill('Ana Prueba');
  await page.locator('#phone').fill('612345678');
  await page.locator('input[name=delivery][value=home]').check({ force: true });
  await page.locator('#reservation-form button[type=submit]').click();
  const note = page.locator('#reservation-form .field-error');
  await expect(note).toHaveText(
    'Elige tu municipio para la entrega a domicilio.',
  );
  await expect(note).toBeInViewport();
  await expect(page.locator('#town')).toHaveAttribute('aria-invalid', 'true');
  // Fixing it takes the note away; the next missing one says so.
  await page.locator('#town').selectOption('sant-boi');
  await expect(note).toBeHidden();
  await page.locator('#reservation-form button[type=submit]').click();
  await expect(note).toHaveText(
    'Escribe la dirección de entrega: calle, número y piso.',
  );
  await page.locator('#address').fill('Carrer Major 1, 2n');
  await page.locator('input[name=pickup]').check();
  await page.locator('#reservation-form button[type=submit]').click();
  await expect(page.locator('#confirmation')).toBeVisible();
});

test('nothing is chosen for the customer: pickup or home, then a phone as typed', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/es/');
  await page.locator('[data-bake-cta]').click();
  // Neither is ticked, and neither the address nor the pickup place shows.
  await expect(page.locator('input[name=delivery]:checked')).toHaveCount(0);
  await expect(page.locator('#address')).toBeHidden();
  await expect(page.locator('[data-pickup-fields]')).toBeHidden();
  await page.getByLabel('Tu nombre', { exact: true }).fill('Ana Prueba');
  await page.locator('#phone').fill('+34 612-345-678');
  await page.locator('#reservation-form button[type=submit]').click();
  const note = page.locator('#reservation-form .field-error');
  await expect(note).toHaveText(
    'Elige si lo recoges en Sant Boi o te lo llevo a casa.',
  );
  await expect(page.locator('.delivery-choice')).toHaveAttribute(
    'aria-invalid',
    'true',
  );
  // Choosing pickup clears it and names the place.
  await page.getByText('Lo recojo yo', { exact: true }).click();
  await expect(note).toBeHidden();
  await expect(page.locator('#reservation-form .form-error')).toBeHidden();
  await expect(page.locator('[data-pickup-fields]')).toContainText(
    'Mercat de la Muntanyeta',
  );
  await page.locator('input[name=pickup]').check();
  await page.locator('#reservation-form button[type=submit]').click();
  await expect(page.locator('#confirmation')).toBeVisible();
});

test('an older iPhone without crypto.randomUUID still books', async ({
  page,
}) => {
  // iOS before 15.4 has no crypto.randomUUID.
  await page.addInitScript(() => {
    Object.defineProperty(Crypto.prototype, 'randomUUID', {
      value: undefined,
      configurable: true,
    });
  });
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/es/');
  await page.locator('[data-bake-cta]').click();
  await page.getByLabel('Tu nombre', { exact: true }).fill('Ana Antiga');
  await page.locator('#phone').fill('612345678');
  await page
    .locator('input[name=delivery][value=pickup]')
    .check({ force: true });
  await page.locator('input[name=pickup]').check();
  await page.locator('#reservation-form button[type=submit]').click();
  await expect(page.locator('#confirmation')).toBeVisible();
  expect((await readData()).orders).toHaveLength(1);
  expect(errors).toEqual([]);
});

test('the confirmation fits a phone: nothing sticks out sideways', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/es/');
  await page.locator('[data-bake-cta]').click();
  await page.locator('[data-buy=croissant] > [data-add]').click();
  await page.getByLabel('Tu nombre', { exact: true }).fill('Ana Prueba');
  await page.locator('#phone').fill('612345678');
  await page
    .locator('input[name=delivery][value=pickup]')
    .check({ force: true });
  await page.locator('input[name=pickup]').check();
  await page.locator('#reservation-form button[type=submit]').click();
  await expect(page.locator('#confirmation')).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
});

test('search snippets fit: titles up to 60 characters, descriptions up to 160', async ({
  page,
}) => {
  for (const path of [
    '/',
    '/es/',
    '/pa-a-domicili',
    '/es/pan-a-domicilio',
    '/pa-fix',
    '/es/pan-fijo',
    '/recollida',
    '/es/recogida',
    '/poolish',
    '/es/poolish',
    '/en/',
  ]) {
    await page.goto(path);
    const title = await page.title();
    const description =
      (await page
        .locator('meta[name="description"]')
        .getAttribute('content')) || '';
    expect(title.length, `${path}: ${title}`).toBeLessThanOrEqual(60);
    expect(description.length, `${path}: ${description}`).toBeGreaterThan(100);
    expect(description.length, `${path}: ${description}`).toBeLessThanOrEqual(
      160,
    );
  }
  // The home title names the towns of the Google profile.
  await page.goto('/es/');
  expect(await page.title()).toContain('Santa Coloma de Cervelló');
});

// ---- Paying by card (the demo stands in for Mollie) ---------------------
const bakeIdOf = async (request: APIRequestContext) =>
  /name="bakeId" value="([^"]+)"/.exec(
    await (await request.get('/es/')).text(),
  )![1]!;
async function fillPickupOrder(page: import('@playwright/test').Page) {
  await page.goto('/es/');
  await showLines(page);
  await page
    .locator('#reservation-form [data-target=croissant][data-step="1"]')
    .click();
  await page
    .locator('input[name=delivery][value=pickup]')
    .check({ force: true });
  await page.getByLabel('Tu nombre', { exact: true }).fill('Pau Tarjeta');
  await page.locator('#phone').fill('611222333');
  await page.locator('input[name=pickup]').check();
}
test('paying by card: Mollie first, the confirmation after', async ({
  page,
}) => {
  await fillPickupOrder(page);
  const submit = page.locator('#reservation-form button[type=submit]');
  await expect(page.locator('[data-card-note]')).toBeHidden();
  await page.locator('input[name=payment][value=card]').check({ force: true });
  await expect(submit).toContainText('Pagar y reservar');
  await expect(page.locator('[data-card-note]')).toBeVisible();
  await submit.click();
  // Back from the (simulated) checkout: the page confirms the order. The
  // first visit compiles the payment routes in dev, hence the wait.
  await expect(page.locator('#confirmation')).toBeVisible({ timeout: 20000 });
  await expect(page.locator('#confirmation')).toContainText(
    'Pagado con tarjeta',
  );
  expect(page.url()).not.toContain('pago=');
  const d = await readData();
  expect(d.orders).toHaveLength(1);
  expect(d.orders[0].status).toBe('CONFIRMED');
  expect(d.orders[0].payment.status).toBe('PAID');
  expect(d.orders[0].payment.method).toBe('card');
});
test('a card payment not completed leaves no order', async ({
  page,
  request,
}) => {
  const created = await request.post('/api/reservations?lang=es', {
    headers: origin,
    data: {
      requestId: crypto.randomUUID(),
      bakeId: await bakeIdOf(request),
      name: 'Pau Tarjeta',
      phone: '611222333',
      product: 'clasica',
      quantity: 1,
      pickup: 'yes',
      privacy: 'yes',
      payment: 'card',
      returnPath: '/es/',
    },
  });
  expect(created.status()).toBe(201);
  const { payment } = await created.json();
  expect((await readData()).orders[0].status).toBe('PENDING_PAYMENT');
  await page.goto(`${payment.checkoutUrl}&fail=1`);
  await expect(page.locator('#reservation-form .form-error')).toContainText(
    'no se ha cobrado nada',
    { timeout: 20000 },
  );
  await expect(page.locator('#confirmation')).toBeHidden();
  expect((await readData()).orders[0].status).toBe('CANCELLED');
});
test('not collected: that phone pays by card next time', async ({
  page,
  request,
}) => {
  const password = 'e2e-password-local';
  const bakeId = await bakeIdOf(request);
  const book = (payment: string) =>
    request.post('/api/reservations?lang=es', {
      headers: origin,
      data: {
        requestId: crypto.randomUUID(),
        bakeId,
        name: 'Nil Faltón',
        phone: '622333444',
        product: 'clasica',
        quantity: 1,
        pickup: 'yes',
        privacy: 'yes',
        payment,
      },
    });
  const { code } = await (await book('bizum')).json();
  await page.goto('/gestio');
  await page.getByLabel('Contraseña').fill(password);
  await page.getByRole('button', { name: 'Entrar' }).click();
  const card = page.locator('.admin-orders li', { hasText: code });
  await expect(card).toContainText('Bizum al entregar');
  await card.getByText('No lo ha recogido…').click();
  await card.getByRole('button', { name: 'Sí, que pague con tarjeta' }).click();
  await expect(page.locator('.admin-notice').first()).toContainText(
    'solo podrá pedir pagando con tarjeta',
  );
  const refused = await book('cash');
  expect(refused.status()).toBe(409);
  expect((await refused.json()).error).toContain('Con tarjeta');
  expect((await book('card')).status()).toBe(201);
  await page.goto('/gestio/clientes#tarjeta');
  await page
    .locator('#tarjeta')
    .getByRole('button', { name: 'Quitar de la lista' })
    .click();
  expect((await book('cash')).status()).toBe(201);
});

test('delivery round: stops by town, reorder, Maps, delivered without reloading, customers and cash-up', async ({
  page,
  request,
}) => {
  const bakeId = await bakeIdOf(request);
  const book = (name: string, phone: string, town: string) =>
    request.post('/api/reservations?lang=es', {
      headers: origin,
      data: {
        requestId: crypto.randomUUID(),
        bakeId,
        name,
        phone,
        product: 'clasica',
        quantity: 4,
        delivery: 'home',
        town,
        address: `Carrer ${name} 1`,
        privacy: 'yes',
        payment: 'cash',
      },
    });
  for (const [name, phone, town] of [
    ['Boi Primer', '611000001', 'sant-boi'],
    ['Coloma Segon', '611000002', 'santa-coloma'],
    ['Cornella Tercer', '611000003', 'cornella'],
  ])
    expect((await book(name!, phone!, town!)).status()).toBe(201);
  await page.goto('/gestio/reparto');
  await page.getByLabel('Contraseña').fill('e2e-password-local');
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.locator('#ruta .route-stop')).toHaveCount(3);
  const names = () => page.locator('#ruta .route-name').allTextContents();
  // The default way round: Santa Coloma, Cornellà, Sant Boi.
  expect(await names()).toEqual([
    'Coloma Segon',
    'Cornella Tercer',
    'Boi Primer',
  ]);
  const maps = page.getByRole('link', { name: /Abrir ruta en Google Maps/ });
  const url = new URL((await maps.getAttribute('href'))!);
  expect(url.searchParams.get('destination')).toContain('Carrer Boi Primer 1');
  expect(url.searchParams.get('waypoints')!.split('|')).toHaveLength(2);
  await expect(page.locator('.route-bar')).toContainText('Quedan 3 entregas');
  // Sant Boi first today.
  await page.getByRole('button', { name: 'Subir a Boi Primer' }).click();
  await expect
    .poll(names)
    .toEqual(['Coloma Segon', 'Boi Primer', 'Cornella Tercer']);
  await page.getByRole('button', { name: 'Subir a Boi Primer' }).click();
  await expect
    .poll(names)
    .toEqual(['Boi Primer', 'Coloma Segon', 'Cornella Tercer']);
  // The order is kept for the bake.
  await page.reload();
  expect(await names()).toEqual([
    'Boi Primer',
    'Coloma Segon',
    'Cornella Tercer',
  ]);
  const first = page.locator('.route-stop', { hasText: 'Boi Primer' });
  await expect(first.locator('.route-pay')).toHaveText(
    /COBRAR 20,00\s€ · EFECTIVO/,
  );
  await first.getByRole('button', { name: 'Bolsa por preparar' }).click();
  await expect(
    first.getByRole('button', { name: 'Bolsa lista ✓' }),
  ).toBeVisible();
  // Delivered: the page stays where it is, the stop is done.
  const before = page.url();
  await first.getByRole('button', { name: 'Entregado ✓' }).click();
  await expect(first.locator('.route-pay')).toHaveText('Entregado ✓');
  expect(page.url()).toBe(before);
  await expect(page.locator('.route-bar')).toContainText('Quedan 2 entregas');
  const orders = (await readData()).orders;
  const boi = orders.find((o: { name: string }) => o.name === 'Boi Primer');
  expect(boi.status).toBe('COLLECTED');
  expect(boi.packed).toBe(true);
  // Maps now goes only through the stops left.
  const left = new URL(
    (await page
      .getByRole('link', { name: /Abrir ruta en Google Maps/ })
      .getAttribute('href'))!,
  );
  expect(left.searchParams.get('waypoints')).toContain('Coloma');
  expect(left.searchParams.get('destination')).toContain('Cornella');
  await page
    .getByRole('button', { name: 'Volver a ordenar por pueblos' })
    .click();
  await expect
    .poll(names)
    .toEqual(['Coloma Segon', 'Cornella Tercer', 'Boi Primer']);
  // Customers: one card per phone, found by name or phone.
  await page.getByRole('link', { name: 'Clientes' }).click();
  await page.getByLabel('Buscar cliente').fill('611 000 002');
  await page.getByRole('button', { name: 'Buscar' }).click();
  const found = page.locator('#clientes .panel-customer');
  await expect(found).toHaveCount(1);
  await expect(found).toContainText('Coloma Segon');
  await expect(found).toContainText('Santa Coloma de Cervelló');
  // Cash-up: the delivered order counts as cash collected.
  await page.getByRole('link', { name: 'Números' }).click();
  const cash = page.locator('#caja');
  await expect(cash).toContainText(/Cobrado en efectivo\s*20,00\s€/);
  await expect(cash).toContainText(/Falta por cobrar\s*40,00\s€/);
  await expect(cash).toContainText('Quedan 2 sin marcar');
  const result = await new AxeBuilder({ page }).analyze();
  expect(result.violations).toEqual([]);
});

test('the bake screen leads with the phase, what needs attention and money apart from card payments', async ({
  page,
  request,
}) => {
  const bakeId = await bakeIdOf(request);
  const created = await request.post('/api/reservations?lang=es', {
    headers: origin,
    data: {
      requestId: crypto.randomUUID(),
      bakeId,
      name: 'Pau Bizum',
      phone: '611000009',
      product: 'clasica',
      quantity: 1,
      pickup: 'yes',
      privacy: 'yes',
      payment: 'bizum',
    },
  });
  expect(created.status()).toBe(201);
  await page.goto('/gestio');
  await page.getByLabel('Contraseña').fill('e2e-password-local');
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.locator('.panel-phases [aria-current=step]')).toHaveText(
    'Pedidos abiertos',
  );
  const money = page.locator('.admin-money');
  await expect(money).toContainText(/Por cobrar\s*5,00\s€/);
  await expect(money).toContainText(/por Bizum\s*5,00\s€/);
  await expect(money).toContainText(/Ya pagado con tarjeta\s*0,00\s€/);
  await expect(
    page.getByRole('link', { name: 'Hornada', exact: true }),
  ).toHaveAttribute('aria-current', 'page');
  const result = await new AxeBuilder({ page }).analyze();
  expect(result.violations).toEqual([]);
});
