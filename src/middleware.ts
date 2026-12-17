import { defineMiddleware } from 'astro:middleware';
import { SESSION_COOKIE, userForSession } from './lib/auth';

const PUBLIC_ADMIN = new Set(['/admin/login']);

export const onRequest = defineMiddleware(async (ctx, next) => {
  const { pathname } = ctx.url;
  const isAdmin = pathname === '/admin' || pathname.startsWith('/admin/');
  ctx.locals.user = null;

  if (isAdmin) {
    ctx.locals.user = await userForSession(ctx.cookies.get(SESSION_COOKIE)?.value);
    if (!ctx.locals.user && !PUBLIC_ADMIN.has(pathname)) {
      const nextUrl = pathname + ctx.url.search;
      return ctx.redirect(`/admin/login?next=${encodeURIComponent(nextUrl)}`, 303);
    }
  }

  const res = await next();
  const h = res.headers;
  h.set('X-Content-Type-Options', 'nosniff');
  h.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  h.set('X-Frame-Options', 'SAMEORIGIN');
  h.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  if (isAdmin) {
    h.set('Cache-Control', 'no-store');
    h.set('X-Robots-Tag', 'noindex, nofollow');
  } else if (!h.has('Cache-Control') && (h.get('Content-Type') ?? '').includes('text/html')) {
    // Always revalidate pages so admin edits show immediately.
    h.set('Cache-Control', 'no-cache');
  }
  return res;
});
