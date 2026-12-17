import { asc, desc, eq } from 'drizzle-orm';
import type { PgColumn, PgTable } from 'drizzle-orm/pg-core';
import { db, schema } from '../db/client';
import { invalidate } from './cache';
import { deleteMedia, saveUpload } from './media';
import { intOrNull, str } from './text';

type Orderable = PgTable & { id: PgColumn; sortOrder: PgColumn };

/** Moves a row one place up or down by swapping sort orders, then renumbers 0..n. */
export async function moveRow(table: Orderable, id: number, dir: 'up' | 'down', scope?: { column: PgColumn; value: number }) {
  const q = db().select({ id: table.id, sortOrder: table.sortOrder }).from(table as PgTable);
  const rows = (await (scope ? q.where(eq(scope.column, scope.value)) : q).orderBy(asc(table.sortOrder), asc(table.id))) as {
    id: number;
    sortOrder: number;
  }[];
  const i = rows.findIndex((r) => r.id === id);
  const j = dir === 'up' ? i - 1 : i + 1;
  if (i < 0 || j < 0 || j >= rows.length) return;
  [rows[i], rows[j]] = [rows[j], rows[i]];
  for (const [n, r] of rows.entries()) {
    await db()
      .update(table as PgTable)
      .set({ sortOrder: n } as never)
      .where(eq(table.id, r.id));
  }
  invalidate();
}

export async function nextSortOrder(table: Orderable) {
  const rows = (await db().select({ s: table.sortOrder }).from(table as PgTable)) as { s: number }[];
  return rows.reduce((m, r) => Math.max(m, r.s + 1), 0);
}

/**
 * Reads a PhotoField (see components/admin/PhotoField.astro):
 * a new upload wins, then a photo picked from the library, then "remove", else keep current.
 */
export async function readPhotoField(form: FormData, name: string, current: number | null): Promise<number | null> {
  const file = form.get(`${name}_file`);
  if (file instanceof File && file.size > 0) {
    const m = await saveUpload(file, str(form, `${name}_alt`, 300));
    return m.id;
  }
  if (form.get(`${name}_remove`) === '1') return null;
  const picked = intOrNull(form.get(`${name}_pick`));
  return picked ?? current;
}

/** Where each photo is used, so the library can say "used on …" and refuse unsafe deletes. */
export async function mediaUsage(): Promise<Map<number, string[]>> {
  const s = schema;
  const use = new Map<number, string[]>();
  const add = (id: number | null, where: string) => {
    if (!id) return;
    const list = use.get(id) ?? [];
    if (!list.includes(where)) list.push(where);
    use.set(id, list);
  };
  const [products, links, slides, events, settingRows] = await Promise.all([
    db().select().from(s.products),
    db().select().from(s.productImages),
    db().select().from(s.heroSlides),
    db().select().from(s.eventTypes),
    db().select().from(s.settings),
  ]);
  for (const p of products) {
    add(p.cardImageId, `${p.name} (card)`);
    add(p.heroImageId, `${p.name} (top of page)`);
  }
  for (const l of links) add(l.mediaId, `${products.find((p) => p.id === l.productId)?.name ?? 'Product'} gallery`);
  for (const sl of slides) add(sl.mediaId, `Homepage slide: ${sl.title.replace(/\*/g, '')}`);
  for (const e of events) add(e.mediaId, `Event type: ${e.title}`);
  for (const r of settingRows) {
    const v = r.value as { heroImageId?: number | null };
    if (v && typeof v.heroImageId === 'number') add(v.heroImageId, `${PAGE_NAMES[r.key] ?? r.key} page photo`);
  }
  return use;
}

/** Deletes photos that are no longer used anywhere. */
export async function deleteIfUnused(ids: (number | null | undefined)[]) {
  const usage = await mediaUsage();
  for (const id of new Set(ids)) if (id && !usage.has(id)) await deleteMedia(id);
}

export async function allMedia() {
  return db().select().from(schema.media).orderBy(desc(schema.media.createdAt), desc(schema.media.id));
}

export const PAGE_NAMES: Record<string, string> = {
  home: 'Homepage',
  quoteBand: 'Quote banner',
  rentalsPage: 'Rentals',
  eventTypesPage: 'Event Types',
  aboutPage: 'About Us',
  faqPage: 'FAQs',
  contactPage: 'Contact / Quote',
  site: 'Site settings',
};

export function flashFrom(url: URL) {
  const msg = url.searchParams.get('saved');
  return msg ? msg.slice(0, 140) : null;
}

export function withFlash(path: string, message: string) {
  const sep = path.includes('?') ? '&' : '?';
  return `${path}${sep}saved=${encodeURIComponent(message)}`;
}
