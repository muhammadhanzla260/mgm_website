import { timingSafeEqual } from 'node:crypto';
import { and, asc, eq, inArray, isNull, like } from 'drizzle-orm';
import { z } from 'zod';
import { db, schema } from '../db/client';
import { invalidate } from './cache';
import { deleteMedia, saveUpload } from './media';
import { getDraft } from './drafts';
import { slugify } from './text';

/**
 * Products arrive from Rent Hatch (its "Sync to website" button). Rent Hatch is the source for the name,
 * description, photos and whether the product is shown; the tagline, SEO text, icon and colour stay in
 * this admin. A product is matched by its Rent Hatch id, so renaming it in Rent Hatch never makes a copy.
 */

// Small on purpose: every photo is decoded and resized in this one request, and shared hosting has a tight memory limit.
const MAX_IMAGES = 3;
const MAX_IMAGE_BYTES = 8 * 1024 * 1024;

export const syncInput = z.object({
  id: z.string().min(1).max(64),
  name: z.string().trim().min(1).max(120),
  description: z.string().max(6000).nullish(),
  /** Rent Hatch status: only "active" products are shown on the website. */
  status: z.enum(['active', 'draft', 'archived']),
  images: z
    .array(
      z.object({
        id: z.string().min(1).max(64),
        filename: z.string().max(200).default('photo'),
        mime: z.string().max(80).default('image/jpeg'),
        /** Photo bytes, base64. Sent only for photos the website does not have yet. */
        data: z.string().nullish(),
      }),
    )
    .max(MAX_IMAGES)
    .default([]),
});
export type SyncInput = z.infer<typeof syncInput>;
export type SyncResult = { id: string; websiteId: number; slug: string; created: boolean; photosAdded: number; photosRemoved: number; shown: boolean };

/** True when the Authorization header carries the shared sync key (env WEBSITE_SYNC_KEY). */
export function syncKeyOk(header: string | null): boolean {
  const key = process.env.WEBSITE_SYNC_KEY ?? '';
  if (key.length < 24) return false; // refuse to run with a missing or weak key
  const given = /^Bearer\s+(.+)$/i.exec(header ?? '')?.[1]?.trim() ?? '';
  const a = Buffer.from(given);
  const b = Buffer.from(key);
  return a.length === b.length && timingSafeEqual(a, b);
}

const ACCENTS = ['blue', 'yellow', 'orange'] as const;

function summaryOf(description: string) {
  const flat = description.replace(/\s+/g, ' ').trim();
  if (flat.length <= 160) return flat;
  const cut = flat.slice(0, 157);
  return `${cut.slice(0, cut.lastIndexOf(' ') > 80 ? cut.lastIndexOf(' ') : 157)}…`;
}

async function freeSlug(name: string, selfId?: number) {
  const base = slugify(name) || 'product';
  const taken = await db().select({ id: schema.products.id, slug: schema.products.slug }).from(schema.products).where(like(schema.products.slug, `${base}%`));
  const used = new Set(taken.filter((t) => t.id !== selfId).map((t) => t.slug));
  if (!used.has(base)) return base;
  for (let i = 2; i < 100; i++) if (!used.has(`${base}-${i}`)) return `${base}-${i}`;
  return `${base}-${Date.now()}`;
}

export async function syncProduct(input: SyncInput): Promise<SyncResult> {
  const P = schema.products;
  const description = (input.description ?? '').trim();
  const shown = input.status === 'active';
  let [existing] = await db().select().from(P).where(eq(P.rhProductId, input.id)).limit(1);
  if (!existing) {
    // First sync of a product that is already on the site (added by hand): link it instead of making a second one.
    const wanted = slugify(input.name);
    const candidates = await db().select().from(P).where(isNull(P.rhProductId));
    const match = candidates.find((c) => c.slug === wanted || c.name.trim().toLowerCase() === input.name.trim().toLowerCase());
    if (match) [existing] = await db().update(P).set({ rhProductId: input.id }).where(eq(P.id, match.id)).returning();
  }

  let row = existing;
  if (!row) {
    const count = (await db().select({ id: P.id }).from(P)).length;
    [row] = await db()
      .insert(P)
      .values({
        slug: await freeSlug(input.name),
        rhProductId: input.id,
        name: input.name,
        summary: summaryOf(description),
        description,
        accent: ACCENTS[count % ACCENTS.length],
        published: shown,
        live: true,
        sortOrder: count,
      })
      .returning();
  } else {
    [row] = await db()
      .update(P)
      .set({
        name: input.name,
        // Rent Hatch descriptions are often empty: never blank the website's own text with nothing.
        ...(description ? { description, ...(row!.summary ? {} : { summary: summaryOf(description) }) } : {}),
        published: shown,
        updatedAt: new Date(),
      })
      .where(eq(P.id, row.id))
      .returning();
  }
  const productId = row!.id;

  // Photos: add the ones we lack, drop synced ones Rent Hatch no longer lists. Photos added by hand stay.
  const wanted = input.images.map((i) => i.id);
  const have = await db()
    .select({ linkId: schema.productImages.id, mediaId: schema.media.id, rhFileId: schema.media.rhFileId })
    .from(schema.productImages)
    .innerJoin(schema.media, eq(schema.media.id, schema.productImages.mediaId))
    .where(eq(schema.productImages.productId, productId));
  const haveIds = new Set(have.map((h) => h.rhFileId).filter(Boolean));

  let photosAdded = 0;
  const addedMedia: number[] = [];
  for (const [index, img] of input.images.entries()) {
    if (haveIds.has(img.id)) continue;
    // The same photo may already be on the website through another product: reuse it.
    const [known] = await db().select({ id: schema.media.id }).from(schema.media).where(eq(schema.media.rhFileId, img.id)).limit(1);
    let mediaId = known?.id;
    if (!mediaId) {
      if (!img.data) continue; // Rent Hatch will send the bytes on the next sync
      const bytes = Buffer.from(img.data, 'base64');
      if (!bytes.length || bytes.length > MAX_IMAGE_BYTES) continue;
      const file = new File([bytes], img.filename || 'photo', { type: img.mime });
      mediaId = (await saveUpload(file, row!.name, img.id)).id;
    }
    await db().insert(schema.productImages).values({ productId, mediaId, sortOrder: index });
    addedMedia.push(mediaId);
    photosAdded++;
  }

  const stale = have.filter((h) => h.rhFileId && !wanted.includes(h.rhFileId));
  const staleMedia = stale.map((x) => x.mediaId);
  if (stale.length) {
    await db().delete(schema.productImages).where(inArray(schema.productImages.id, stale.map((s) => s.linkId)));
    for (const s of stale) {
      const [still] = await db().select({ id: schema.productImages.id }).from(schema.productImages).where(eq(schema.productImages.mediaId, s.mediaId)).limit(1);
      if (!still) await deleteMedia(s.mediaId);
    }
  }
  // Keep the gallery in Rent Hatch's order.
  const order = new Map(wanted.map((id, i) => [id, i]));
  const now = await db()
    .select({ linkId: schema.productImages.id, rhFileId: schema.media.rhFileId })
    .from(schema.productImages)
    .innerJoin(schema.media, eq(schema.media.id, schema.productImages.mediaId))
    .where(eq(schema.productImages.productId, productId))
    .orderBy(asc(schema.productImages.sortOrder));
  for (const l of now) {
    if (l.rhFileId && order.has(l.rhFileId)) await db().update(schema.productImages).set({ sortOrder: order.get(l.rhFileId)! }).where(and(eq(schema.productImages.id, l.linkId)));
  }

  await rebaseDraft(productId, addedMedia, staleMedia, !!description);
  invalidate();
  return { id: input.id, websiteId: productId, slug: row!.slug, created: !existing, photosAdded, photosRemoved: stale.length, shown };
}

/**
 * An open admin draft is laid over the row when it is published, so it would undo this sync (old name,
 * old text, old photo list). Drop the fields Rent Hatch owns from the draft and keep the rest of it.
 */
async function rebaseDraft(productId: number, added: number[], stale: number[], syncedDescription: boolean) {
  const key = `product:${productId}`;
  const draft = await getDraft('product', productId);
  if (!draft) return;
  const { name: _n, description: _d, published: _p, ...rest } = draft as Record<string, unknown>;
  // Keep a pending description edit when Rent Hatch sent no text of its own.
  if (!syncedDescription && _d !== undefined) rest.description = _d;
  if (Array.isArray(rest.gallery)) {
    const gallery = (rest.gallery as number[]).filter((id) => !stale.includes(id));
    for (const id of added) if (!gallery.includes(id)) gallery.push(id);
    rest.gallery = gallery;
  }
  if (!Object.keys(rest).length) await db().delete(schema.drafts).where(eq(schema.drafts.key, key));
  else await db().update(schema.drafts).set({ data: rest, updatedAt: new Date() }).where(eq(schema.drafts.key, key));
}
