import type { APIRoute } from 'astro';
import { publishedProducts } from '../lib/content';

export const GET: APIRoute = async ({ site }) => {
  const base = site!.origin.replace('://mgmfunusa', '://www.mgmfunusa');
  const products = await publishedProducts();
  const paths = ['/', '/rentals', ...products.map((p) => `/${p.slug}`), '/event-types', '/about-us', '/faqs', '/contactus'];
  const body = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${paths.map((p) => `  <url><loc>${base}${p === '/' ? '/' : p}</loc></url>`).join('\n')}
</urlset>
`;
  return new Response(body, { headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'public, max-age=3600' } });
};
