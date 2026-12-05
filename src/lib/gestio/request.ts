// The door of every screen of the owner's panel: the panel exists only with
// a password set, the session lives in a signed cookie, and a posted form
// runs its action and comes back to the page it was sent from.
import type { AstroGlobal } from 'astro';
import {
  adminEnabled,
  checkPassword,
  createSession,
  sessionCookie,
  sessionHours,
  validSession,
} from '../admin';
import { rateLimit } from '../store';
import { clientIp } from '../http';
import { actions } from './actions';
import { LIVE_HEADER } from './request-header';

const cookie = {
  httpOnly: true,
  secure: import.meta.env.PROD,
  sameSite: 'strict' as const,
  path: '/gestio',
};
// Places on the page to come back to: section and card ids only.
const safeHash = (hash = '') => (/^[a-z0-9-]{1,60}$/.test(hash) ? hash : '');

export type Panel = { signedIn: boolean; loginError: string };

export async function panelRequest(
  Astro: AstroGlobal,
): Promise<Response | Panel> {
  if (!adminEnabled()) return new Response('Not found', { status: 404 });
  const signedIn = validSession(Astro.cookies.get(sessionCookie)?.value);
  if (Astro.request.method !== 'POST') return { signedIn, loginError: '' };
  if (Astro.request.headers.get('origin') !== Astro.url.origin)
    return new Response('Forbidden', { status: 403 });
  const form = await Astro.request.formData();
  const name = String(form.get('action') || '');
  const here = Astro.url.pathname;
  if (name === 'login') {
    if (!(await rateLimit(`login|${clientIp(Astro)}`, 5)))
      return {
        signedIn,
        loginError: 'Demasiados intentos. Espera diez minutos.',
      };
    if (!checkPassword(String(form.get('password') || '')))
      return { signedIn, loginError: 'Contraseña incorrecta.' };
    Astro.cookies.set(sessionCookie, createSession(), {
      ...cookie,
      maxAge: sessionHours * 3600,
    });
    return Astro.redirect(here, 303);
  }
  if (name === 'logout') {
    Astro.cookies.delete(sessionCookie, cookie);
    return Astro.redirect('/gestio', 303);
  }
  const action = actions[name];
  // Without a session (or an unknown action) nothing changes: the page shows.
  if (!signedIn || !action) return { signedIn, loginError: '' };
  const outcome = await action(form, { origin: Astro.url.origin });
  if (Astro.request.headers.get(LIVE_HEADER))
    return Response.json({ ok: outcome.ok, ...outcome.query });
  const query = new URLSearchParams(outcome.query).toString();
  const hash = safeHash(outcome.hash);
  return Astro.redirect(
    `${here}${query ? `?${query}` : ''}${hash ? `#${hash}` : ''}`,
    303,
  );
}
