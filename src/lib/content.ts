import { asc, eq, inArray } from 'drizzle-orm';
import { db, schema } from '../db/client';
import { cached } from './cache';
import type { Media } from './media';

export type Product = typeof schema.products.$inferSelect;
export type ProductView = Product & {
  gallery: Media[];
  card: Media | null;
  hero: Media | null;
};

async function mediaMap(ids: (number | null | undefined)[]) {
  const wanted = [...new Set(ids.filter((x): x is number => typeof x === 'number'))];
  if (!wanted.length) return new Map<number, Media>();
  const rows = await db().select().from(schema.media).where(inArray(schema.media.id, wanted));
  return new Map(rows.map((m) => [m.id, m]));
}

async function loadProducts(): Promise<ProductView[]> {
  const products = await db().select().from(schema.products).orderBy(asc(schema.products.sortOrder), asc(schema.products.id));
  if (!products.length) return [];
  const links = await db()
    .select()
    .from(schema.productImages)
    .where(inArray(schema.productImages.productId, products.map((p) => p.id)))
    .orderBy(asc(schema.productImages.sortOrder), asc(schema.productImages.id));
  const media = await mediaMap([
    ...links.map((l) => l.mediaId),
    ...products.flatMap((p) => [p.cardImageId, p.heroImageId]),
  ]);
  return products.map((p) => {
    const gallery = links
      .filter((l) => l.productId === p.id)
      .map((l) => media.get(l.mediaId))
      .filter((m): m is Media => !!m);
    return {
      ...p,
      gallery,
      card: (p.cardImageId && media.get(p.cardImageId)) || gallery[0] || null,
      hero: (p.heroImageId && media.get(p.heroImageId)) || gallery[0] || null,
    };
  });
}

/** All products, including hidden ones (admin). */
export const allProducts = () => cached('products:all', loadProducts);

/** Products visitors can see, in display order. */
export async function publishedProducts() {
  return (await allProducts()).filter((p) => p.published);
}

export async function productBySlug(slug: string) {
  return (await publishedProducts()).find((p) => p.slug === slug) ?? null;
}

export type SlideView = typeof schema.heroSlides.$inferSelect & { media: Media | null; productSlug: string | null };

export const heroSlides = () =>
  cached('slides', async (): Promise<SlideView[]> => {
    const rows = await db().select().from(schema.heroSlides).orderBy(asc(schema.heroSlides.sortOrder), asc(schema.heroSlides.id));
    const media = await mediaMap(rows.map((r) => r.mediaId));
    const products = await allProducts();
    return rows.map((r) => ({
      ...r,
      media: (r.mediaId && media.get(r.mediaId)) || null,
      productSlug: products.find((p) => p.id === r.productId && p.published)?.slug ?? null,
    }));
  });

export type EventTypeView = typeof schema.eventTypes.$inferSelect & { media: Media | null };

export const eventTypes = () =>
  cached('events', async (): Promise<EventTypeView[]> => {
    const rows = await db().select().from(schema.eventTypes).orderBy(asc(schema.eventTypes.sortOrder), asc(schema.eventTypes.id));
    const media = await mediaMap(rows.map((r) => r.mediaId));
    return rows.map((r) => ({ ...r, media: (r.mediaId && media.get(r.mediaId)) || null }));
  });

export const allFaqs = () =>
  cached('faqs', () => db().select().from(schema.faqs).orderBy(asc(schema.faqs.sortOrder), asc(schema.faqs.id)));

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
