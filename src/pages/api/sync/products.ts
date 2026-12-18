import type { APIRoute } from 'astro';
import { syncInput, syncKeyOk, syncProduct } from '../../../lib/rent-hatch-sync';

export const prerender = false;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });

/** Rent Hatch pushes one product per request (with photos it has not sent before). */
export const POST: APIRoute = async ({ request }) => {
  if (!syncKeyOk(request.headers.get('authorization'))) return json({ error: 'Not allowed.' }, 401);
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return json({ error: 'Send JSON.' }, 400);
  }
  const parsed = syncInput.safeParse(raw);
  if (!parsed.success) return json({ error: parsed.error.issues[0]?.message ?? 'Check the product.' }, 400);
  try {
    return json({ ok: true, ...(await syncProduct(parsed.data)) });
  } catch (e) {
    console.error('Rent Hatch sync failed', e);
    return json({ error: 'The website could not save this product.' }, 500);
  }
};

/** Lets Rent Hatch test the key and the address without changing anything. */
export const GET: APIRoute = async ({ request }) => {
  if (!syncKeyOk(request.headers.get('authorization'))) return json({ error: 'Not allowed.' }, 401);
  return json({ ok: true, site: 'mgmfunusa.com' });
};
