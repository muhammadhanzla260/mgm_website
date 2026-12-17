/** Splits admin-entered text into paragraphs on blank lines. */
export function paragraphs(text: string) {
  return text
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean);
}

export function slugify(s: string) {
  return s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

/** URL paths used by fixed pages; a product may not take one of these. */
export const RESERVED_SLUGS = new Set([
  'admin',
  'media',
  'rentals',
  'event-types',
  'about-us',
  'faqs',
  'contactus',
  'sitemap.xml',
  'robots.txt',
  'api',
  '404',
  '_astro',
  '_actions',
  'favicon.ico',
  'favicon.png',
]);

export function slugProblem(slug: string) {
  if (!slug) return 'Enter a web address.';
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) return 'Use lowercase letters, numbers and dashes only.';
  if (RESERVED_SLUGS.has(slug)) return 'That address is used by another page.';
  return null;
}

/** Parses an integer form field; returns null for blank or invalid values. */
export function intOrNull(v: FormDataEntryValue | null) {
  if (v == null || v === '') return null;
  const n = Number(v);
  return Number.isInteger(n) ? n : null;
}

export function str(form: FormData, name: string, max = 5000) {
  const v = form.get(name);
  return typeof v === 'string' ? v.trim().slice(0, max) : '';
}

export function lines(text: string) {
  return text
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
}
