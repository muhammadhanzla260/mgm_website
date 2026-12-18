import { defineMiddleware } from 'astro:middleware';
import { SESSION_COOKIE, userForSession } from './lib/auth';
import { runWithPreview } from './lib/preview';

const PUBLIC_ADMIN = new Set(['/admin/login']);

export const onRequest = defineMiddleware(async (ctx, next) => {
  const { pathname } = ctx.url;
  const isAdmin = pathname === '/admin' || pathname.startsWith('/admin/');
  const wantsPreview = !isAdmin && ctx.url.searchParams.get('preview') === '1';
  ctx.locals.user = null;
  ctx.locals.preview = false;

  if (isAdmin || wantsPreview) {
    ctx.locals.user = await userForSession(ctx.cookies.get(SESSION_COOKIE)?.value);
    if (isAdmin && !ctx.locals.user && !PUBLIC_ADMIN.has(pathname)) {
      const nextUrl = pathname + ctx.url.search;
      return noStore(ctx.redirect(`/admin/login?next=${encodeURIComponent(nextUrl)}`, 303));
    }
  }
  // Admins always work on drafts; on the public site only signed-in admins can preview them.
  const preview = isAdmin ? !!ctx.locals.user : wantsPreview && !!ctx.locals.user;
  ctx.locals.preview = preview && !isAdmin;

  const res = await runWithPreview(preview, () => next());
  const h = res.headers;
  h.set('X-Content-Type-Options', 'nosniff');
  h.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  h.set('X-Frame-Options', 'SAMEORIGIN');
  h.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  if (isAdmin || preview) {
    noStore(res);
  } else if (!h.has('Cache-Control') && (h.get('Content-Type') ?? '').includes('text/html')) {
    // Always revalidate pages so published edits show immediately.
    h.set('Cache-Control', 'no-cache');
  }
  return res;
});

function noStore(res: Response) {
  res.headers.set('Cache-Control', 'no-store');
  res.headers.set('X-Robots-Tag', 'noindex, nofollow');
  return res;
}
