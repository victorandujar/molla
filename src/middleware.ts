import { defineMiddleware } from 'astro:middleware';
// Public pages are the same for everyone: the CDN serves them for a minute
// and revalidates in the background, so a traffic spike does not reach the
// database. Availability is refreshed by the page from /api/bake.
const cacheable = new Set([
  '/',
  '/es',
  '/es/',
  '/recollida',
  '/es/recogida',
  '/pa-a-domicili',
  '/es/pan-a-domicilio',
  '/pa-fix',
  '/es/pan-fijo',
  '/poolish',
  '/es/poolish',
  '/privacidad',
  '/privacitat',
  '/en',
  '/en/',
  '/en/pickup',
  '/en/bread-delivery',
  '/en/weekly-bread',
  '/en/poolish',
  '/en/privacy',
  '/robots.txt',
  '/sitemap.xml',
]);
// Google Tag Manager and GA4 are allowed only when PUBLIC_GTM_ID is set
// (the same build-time value the page script reads to load GTM).
const gtm = /^GTM-[A-Z0-9]{4,12}$/.test(
  String(import.meta.env.PUBLIC_GTM_ID || ''),
);
const google = gtm
  ? ' https://www.googletagmanager.com https://*.google-analytics.com https://*.analytics.google.com'
  : '';
const csp = [
  "default-src 'self'",
  // Vercel's toolbar only on Preview deployments.
  `script-src 'self'${process.env.VERCEL_ENV === 'preview' ? ' https://vercel.live' : ''}${gtm ? ' https://www.googletagmanager.com' : ''}`,
  "style-src 'self' 'unsafe-inline'",
  `img-src 'self' data:${google}`,
  "font-src 'self'",
  `connect-src 'self'${google}`,
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');
// Astro's cross-site form check (security.checkOrigin, off in
// astro.config.mjs), kept for every route but Mollie's webhook, which posts
// a form from Mollie's servers and reads nothing from it but an id.
const formTypes = [
  'application/x-www-form-urlencoded',
  'multipart/form-data',
  'text/plain',
];
const crossSite = (request: Request, url: URL) => {
  if (['GET', 'HEAD', 'OPTIONS'].includes(request.method)) return false;
  if (url.pathname === '/api/payments/webhook') return false;
  const same = request.headers.get('origin') === url.origin;
  const type = request.headers.get('content-type');
  if (type !== null)
    return formTypes.some((t) => type.toLowerCase().includes(t)) && !same;
  return !same;
};
export const onRequest = defineMiddleware(async (ctx, next) => {
  if (!ctx.isPrerendered && crossSite(ctx.request, ctx.url))
    return new Response(
      `Cross-site ${ctx.request.method} form submissions are forbidden`,
      { status: 403 },
    );
  const response = await next();
  const shared =
    !import.meta.env.DEV &&
    ctx.request.method === 'GET' &&
    response.status === 200 &&
    cacheable.has(ctx.url.pathname) &&
    !response.headers.has('set-cookie');
  response.headers.set(
    'Cache-Control',
    shared
      ? 'public, max-age=0, s-maxage=60, stale-while-revalidate=600'
      : 'no-store',
  );
  response.headers.set('X-Content-Type-Options', 'nosniff');
  response.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  response.headers.set('X-Frame-Options', 'DENY');
  if (
    process.env.VERCEL_ENV === 'preview' ||
    ['/alta', '/baja', '/gestio', '/comanda', '/subscripcio'].includes(
      ctx.url.pathname,
    ) ||
    ctx.url.pathname.startsWith('/api/')
  )
    response.headers.set('X-Robots-Tag', 'noindex, nofollow, noarchive');
  response.headers.set(
    'Permissions-Policy',
    'camera=(), microphone=(), geolocation=()',
  );
  // Dev relies on inline scripts injected by Vite.
  if (!import.meta.env.DEV)
    response.headers.set('Content-Security-Policy', csp);
  return response;
});
