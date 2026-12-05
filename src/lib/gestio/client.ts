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
