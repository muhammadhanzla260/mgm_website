import { asc, eq, inArray } from 'drizzle-orm';
import { db, schema } from '../db/client';
import { cached } from './cache';
import { applyDraft, draftsOf, statusOf, type Change, type Draft } from './drafts';
import type { Media } from './media';
import { isPreview } from './preview';

/**
 * Content for pages. Visitors get published content only. In preview (every admin page, and
 * public pages opened with ?preview=1 by an admin) unpublished drafts are laid on top.
 */

export type Product = typeof schema.products.$inferSelect;
export type ProductView = Product & {
  gallery: Media[];
  card: Media | null;
  hero: Media | null;
  /** Unpublished state, set in preview only. */
  status: Change['status'] | null;
};

async function mediaMap(ids: (number | null | undefined)[]) {
  const wanted = [...new Set(ids.filter((x): x is number => typeof x === 'number'))];
  if (!wanted.length) return new Map<number, Media>();
  const rows = await db().select().from(schema.media).where(inArray(schema.media.id, wanted));
  return new Map(rows.map((m) => [m.id, m]));
}

const byOrder = (a: { sortOrder: number; id: number }, b: { sortOrder: number; id: number }) =>
  a.sortOrder - b.sortOrder || a.id - b.id;

/** Rows as the current request should see them: drafts applied in preview, live rows otherwise. */
async function visibleRows<T extends { id: number; live: boolean; sortOrder: number }>(
  kind: 'product' | 'slide' | 'event' | 'faq',
  rows: T[],
): Promise<{ rows: (T & { status: Change['status'] | null })[]; drafts: Map<string, Draft> }> {
  if (!isPreview()) return { rows: rows.filter((r) => r.live).map((r) => ({ ...r, status: null })), drafts: new Map() };
  const drafts = await draftsOf(kind);
  const out = rows
    .map((r) => {
      const d = drafts.get(String(r.id));
      return { ...applyDraft(kind, r, d), status: statusOf(r, d) };
    })
    .filter((r) => r.status !== 'deleted')
    .sort(byOrder);
  return { rows: out, drafts };
}

async function loadProducts(): Promise<ProductView[]> {
  const all = await db().select().from(schema.products).orderBy(asc(schema.products.sortOrder), asc(schema.products.id));
  const { rows: products, drafts } = await visibleRows('product', all);
  if (!products.length) return [];
  const links = await db()
    .select()
    .from(schema.productImages)
    .where(inArray(schema.productImages.productId, products.map((p) => p.id)))
    .orderBy(asc(schema.productImages.sortOrder), asc(schema.productImages.id));
  const galleryIds = (id: number) => drafts.get(String(id))?.gallery ?? links.filter((l) => l.productId === id).map((l) => l.mediaId);
  const media = await mediaMap([...products.flatMap((p) => [...galleryIds(p.id), p.cardImageId, p.heroImageId])]);
  return products.map((p) => {
    const gallery = galleryIds(p.id)
      .map((id) => media.get(id))
      .filter((m): m is Media => !!m);
    return {
      ...p,
      gallery,
      card: (p.cardImageId && media.get(p.cardImageId)) || gallery[0] || null,
      hero: (p.heroImageId && media.get(p.heroImageId)) || gallery[0] || null,
    };
  });
}

/** All products the request can see, including ones hidden from the site. */
export const allProducts = () => cached('products:all', loadProducts);

/** Products shown to visitors (or, in preview, that will be shown), in display order. */
export async function publishedProducts() {
  return (await allProducts()).filter((p) => p.published);
}

export async function productBySlug(slug: string) {
  // Admins can preview a hidden rental's page; visitors only reach shown ones.
  const list = isPreview() ? await allProducts() : await publishedProducts();
  return list.find((p) => p.slug === slug) ?? null;
}

export type SlideView = typeof schema.heroSlides.$inferSelect & {
  media: Media | null;
  productSlug: string | null;
  status: Change['status'] | null;
};

export const heroSlides = () =>
  cached('slides', async (): Promise<SlideView[]> => {
    const all = await db().select().from(schema.heroSlides).orderBy(asc(schema.heroSlides.sortOrder), asc(schema.heroSlides.id));
    const { rows } = await visibleRows('slide', all);
    const media = await mediaMap(rows.map((r) => r.mediaId));
    const products = await publishedProducts();
    return rows.map((r) => ({
      ...r,
      media: (r.mediaId && media.get(r.mediaId)) || null,
      productSlug: products.find((p) => p.id === r.productId)?.slug ?? null,
    }));
  });

export type EventTypeView = typeof schema.eventTypes.$inferSelect & { media: Media | null; status: Change['status'] | null };

export const eventTypes = () =>
  cached('events', async (): Promise<EventTypeView[]> => {
    const all = await db().select().from(schema.eventTypes).orderBy(asc(schema.eventTypes.sortOrder), asc(schema.eventTypes.id));
    const { rows } = await visibleRows('event', all);
    const media = await mediaMap(rows.map((r) => r.mediaId));
    return rows.map((r) => ({ ...r, media: (r.mediaId && media.get(r.mediaId)) || null }));
  });

export type FaqView = typeof schema.faqs.$inferSelect & { status: Change['status'] | null };

export const allFaqs = () =>
  cached('faqs', async (): Promise<FaqView[]> => {
    const all = await db().select().from(schema.faqs).orderBy(asc(schema.faqs.sortOrder), asc(schema.faqs.id));
    return (await visibleRows('faq', all)).rows;
  });

export async function publishedFaqs() {
  return (await allFaqs()).filter((f) => f.published);
}

export async function mediaById(id: number | null | undefined) {
  if (!id) return null;
  return cached(`media:${id}`, async () => {
    const [m] = await db().select().from(schema.media).where(eq(schema.media.id, id));
    return m ?? null;
  });
}
