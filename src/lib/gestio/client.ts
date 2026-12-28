// The owner's panel in the browser: copy a message to paste in a chat, and
// mark delivery stops without leaving the page. Everything works without
// it; this only saves taps and reloads.
import { LIVE_HEADER } from './request-header';

// "Copiar mensaje": copies the text of the field it names. Without
// clipboard access the text is left selected to copy by hand.
function copyButtons(root: ParentNode) {
  for (const button of root.querySelectorAll<HTMLButtonElement>(
    'button[data-copy]',
  )) {
    const field = document.getElementById(button.dataset.copy || '');
    if (!(field instanceof HTMLTextAreaElement)) continue;
    const label = button.textContent || '';
    button.hidden = false;
    button.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(field.value);
      } catch {
        field.select();
        return;
      }
      button.textContent = button.dataset.copied || label;
      setTimeout(() => (button.textContent = label), 2500);
    });
  }
}
copyButtons(document);

// The loaves of an order being noted or edited (OrderFields.astro): one
// card per bread with −/+ buttons, the dough and ferment of each line, more
// lines when one order has two ways of the same bread, and the price of
// every line, a summary and the total, with the customer prices or, if
// «Pedido de negocio» is ticked, the business ones. Delivery is left out:
// the server adds it (never for a business). Without this script the form
// still posts: every line shows and the server adds them up.
type Prices = Record<string, [number, number]>;
const euros = (cents: number) =>
  (cents / 100).toLocaleString('es-ES', { style: 'currency', currency: 'EUR' });
const count = (el: HTMLInputElement | null) =>
  Math.max(0, Math.floor(Number(el?.value) || 0));

function orderLines(root: ParentNode) {
  for (const box of root.querySelectorAll<HTMLElement>('[data-order-lines]')) {
    const form = box.closest('form');
    if (!form) continue;
    box.classList.add('is-enhanced');
    const business = form.querySelector<HTMLInputElement>('[data-business]');
    const freeShipping = form.querySelector<HTMLInputElement>(
      '[data-free-shipping]',
    );
    const discountInput =
      form.querySelector<HTMLInputElement>('[data-discount]');
    const out = form.querySelector<HTMLElement>('[data-order-total]');
    const summary = form.querySelector<HTMLElement>('[data-order-summary]');
    const list = summary?.querySelector('ul');
    const cards = [...box.querySelectorAll<HTMLElement>('.bread-card')];

    for (const b of box.querySelectorAll<HTMLButtonElement>('[data-step]'))
      b.hidden = false;
    for (const card of cards) {
      const lines = [...card.querySelectorAll<HTMLElement>('[data-line]')];
      lines.forEach((l, i) => {
        if (i > 0 && !count(l.querySelector('[data-line-n]'))) l.hidden = true;
      });
      for (const b of card.querySelectorAll<HTMLButtonElement>('[data-remove]'))
        b.hidden = false;
    }

    const update = () => {
      const b2b = !!business?.checked;
      const rows: { key: string; label: string; n: number; cents: number }[] =
        [];
      for (const card of cards) {
        let cardCount = 0;
        const prices: Prices = JSON.parse(card.dataset.prices || '{}');
        const lines = card.querySelectorAll<HTMLElement>('.bread-line');
        for (const line of lines) {
          const input = line.querySelector<HTMLInputElement>('[data-line-n]');
          const n = line.hidden ? 0 : count(input);
          cardCount += n;
          line.classList.toggle('is-empty', !n);
          const total =
            line.querySelector<HTMLOutputElement>('[data-line-total]');
          let cents = 0;
          let key = '';
          let label = '';
          if (card.dataset.bread) {
            const bread = card.dataset.bread;
            const pick = (what: string) =>
              line.querySelector<HTMLInputElement>(
                `input[type=radio][name$="-${what}"]:checked`,
              )?.value;
            const integral = pick('masa') === 'integral';
            const mm = pick('fermento') === 'mm';
            key = `${bread}${integral ? '-integral' : ''}${mm ? '-masa-madre' : ''}`;
            const price = prices[key]?.[b2b ? 1 : 0] ?? 0;
            cents = n * price;
            label = [
              card.dataset.name,
              integral ? 'integral' : '',
              pick('masa') === 'blanca' ? 'blanca' : '',
              mm ? 'masa madre' : pick('fermento') ? 'poolish' : '',
            ]
              .filter(Boolean)
              .join(' · ');
          } else if (input) {
            const price = (half = false) =>
              Number(
                input.dataset[
                  `price${half ? 'Half' : ''}${b2b ? 'Business' : ''}`
                ] || 0,
              );
            key = input.name;
            label =
              card.querySelector('label')?.firstChild?.textContent?.trim() ||
              input.name;
            // Banana bread is counted in halves: wholes first, then a half.
            cents =
              input.dataset.priceHalf !== undefined
                ? Math.floor(n / 2) * price() + (n % 2) * price(true)
                : n * price();
            if (input.dataset.priceHalf !== undefined)
              label += n === 1 ? ' (media)' : ' (mitades)';
          }
          if (total) total.textContent = n ? euros(cents) : '';
          if (n) {
            const same = rows.find((r) => r.key === key);
            if (same) {
              same.n += n;
              same.cents += cents;
            } else rows.push({ key, label, n, cents });
          }
        }
        card.classList.toggle('is-active', cardCount > 0);
        // «Otra combinación» once the first line has loaves and a line is
        // left to show.
        const more = card.querySelector<HTMLButtonElement>('[data-more]');
        if (more)
          more.hidden =
            !cardCount ||
            !card.querySelector<HTMLElement>('[data-line][hidden]');
      }
      // Pa de coca: two loose pieces are a pack of two, at the pack's price,
      // as the server will save them.
      for (const r of [...rows]) {
        const packKey = `${r.key}_pack`;
        const packCard = box.querySelector<HTMLElement>(
          `.bread-card[data-bread="${packKey}"]`,
        );
        const pairs = Math.floor(r.n / 2);
        if (!packCard || !pairs) continue;
        const packPrices: Prices = JSON.parse(packCard.dataset.prices || '{}');
        const packPrice = packPrices[packKey]?.[b2b ? 1 : 0] ?? 0;
        const piecePrice = r.cents / r.n;
        r.n -= 2 * pairs;
        r.cents = r.n * piecePrice;
        if (!r.n) rows.splice(rows.indexOf(r), 1);
        const pack = rows.find((x) => x.key === packKey);
        if (pack) {
          pack.n += pairs;
          pack.cents += pairs * packPrice;
        } else
          rows.push({
            key: packKey,
            label: packCard.dataset.name || packKey,
            n: pairs,
            cents: pairs * packPrice,
          });
      }
      const total = rows.reduce((t, r) => t + r.cents, 0);
      const typed = (discountInput?.value || '').trim().replace(',', '.');
      const discount = /^\d{1,3}(\.\d{1,2})?$/.test(typed)
        ? Math.round(Number(typed) * 100)
        : 0;
      if (list && summary) {
        summary.hidden = !rows.length;
        list.replaceChildren(
          ...rows.map((r) => {
            const li = document.createElement('li');
            const what = document.createElement('span');
            what.textContent = `${r.n} × ${r.label}`;
            const cost = document.createElement('span');
            cost.textContent = euros(r.cents);
            li.append(what, cost);
            return li;
          }),
        );
      }
      if (out) {
        out.hidden = false;
        out.textContent = rows.length
          ? `Total ${b2b ? 'con precios de negocio' : 'con precios de la web'}: ${euros(total)}${b2b || freeShipping?.checked ? ', sin envío' : ' + envío si lo hay'}${discount ? `, menos ${euros(discount)} de descuento` : ''}.`
          : 'Aún no hay nada en el pedido.';
      }
    };

    box.addEventListener('click', (event) => {
      const button = (event.target as Element).closest('button');
      if (!button || !box.contains(button)) return;
      const line = button.closest<HTMLElement>('.bread-line');
      const card = button.closest<HTMLElement>('.bread-card');
      const input = line?.querySelector<HTMLInputElement>('[data-line-n]');
      if (button.dataset.step && input) {
        const max = Number(input.max) || 99;
        input.value = String(
          Math.min(
            max,
            Math.max(0, count(input) + Number(button.dataset.step)),
          ),
        );
      } else if (button.hasAttribute('data-remove') && line && input) {
        input.value = '0';
        line.hidden = true;
        card?.querySelector<HTMLButtonElement>('[data-more]')?.focus();
      } else if (button.hasAttribute('data-more') && card) {
        const next = card.querySelector<HTMLElement>('[data-line][hidden]');
        if (!next) return;
        next.hidden = false;
        const n = next.querySelector<HTMLInputElement>('[data-line-n]');
        if (n) n.value = '1';
        next.querySelector<HTMLInputElement>('input[type=radio]')?.focus();
      } else return;
      update();
    });
    form.addEventListener('input', update);
    form.addEventListener('change', update);
    update();
  }
}
orderLines(document);

// Forms marked data-live post in the background, then the part of the page
// marked data-live-region is fetched again and swapped in place, so the
// round stays where the thumb is. On any failure the form posts as usual.
async function refreshRegion() {
  const region = document.querySelector('[data-live-region]');
  if (!region) return;
  const page = await fetch(location.href, { credentials: 'same-origin' });
  if (!page.ok) throw new Error(String(page.status));
  const next = new DOMParser()
    .parseFromString(await page.text(), 'text/html')
    .querySelector('[data-live-region]');
  if (!next) throw new Error('region');
  region.replaceWith(next);
}

let busy = false;
document.addEventListener('submit', async (event) => {
  const form = event.target;
  if (!(form instanceof HTMLFormElement) || !form.hasAttribute('data-live'))
    return;
  event.preventDefault();
  if (busy) return;
  busy = true;
  form.querySelector('button')?.setAttribute('aria-busy', 'true');
  try {
    const sent = await fetch(location.pathname + location.search, {
      method: 'POST',
      body: new FormData(form),
      headers: { [LIVE_HEADER]: '1' },
      credentials: 'same-origin',
    });
    if (!sent.ok || !(await sent.json()).ok) throw new Error('action');
    await refreshRegion();
  } catch {
    form.submit();
  } finally {
    busy = false;
  }
});

// «+ Apuntar pedido», at the top of the bake, opens the form it goes to.
document.querySelector('[data-open-manual]')?.addEventListener('click', () => {
  const manual = document.querySelector<HTMLDetailsElement>(
    '#manual .admin-manual',
  );
  if (manual) manual.open = true;
});
