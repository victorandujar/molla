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

// The running total of an order being noted or edited, with the customer
// prices or, if «Pedido de negocio» is ticked, the business ones. Delivery
// is left out: the server adds it (never for a business).
function orderTotals(root: ParentNode) {
  for (const out of root.querySelectorAll<HTMLElement>('[data-order-total]')) {
    const form = out.closest('form');
    if (!form) continue;
    const box = form.querySelector<HTMLInputElement>('[data-business]');
    const inputs = [
      ...form.querySelectorAll<HTMLInputElement>(
        '[data-order-lines] input[data-price]',
      ),
    ];
    const euros = (cents: number) =>
      (cents / 100).toLocaleString('es-ES', {
        style: 'currency',
        currency: 'EUR',
      });
    const update = () => {
      const b = !!box?.checked;
      // data-price, data-price-business, data-price-half(-business).
      const price = (el: HTMLInputElement, half = false) =>
        Number(
          el.dataset[`price${half ? 'Half' : ''}${b ? 'Business' : ''}`] || 0,
        );
      let total = 0;
      for (const el of inputs) {
        const n = Math.max(0, Math.floor(Number(el.value) || 0));
        // Banana bread is counted in halves: wholes first, then a half.
        if (el.dataset.priceHalf !== undefined)
          total += Math.floor(n / 2) * price(el) + (n % 2) * price(el, true);
        else total += n * price(el);
      }
      out.hidden = false;
      out.textContent = `Total ${b ? 'con precios de negocio' : 'con precios de la web'}: ${euros(total)}${b ? ', sin envío' : ' + envío si lo hay'}.`;
    };
    form.addEventListener('input', update);
    form.addEventListener('change', update);
    update();
  }
}
orderTotals(document);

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
