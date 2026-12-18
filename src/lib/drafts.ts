/**
 * Drafts and publishing. Admin edits are stored in the `drafts` table and only reach visitors
 * when published. Items created in the admin start with live = false until first published.
 */
import { eq, like } from 'drizzle-orm';
import { db, schema as S } from '../db/client';
import { deleteIfUnused, PAGE_NAMES, withFlash } from './admin';
import { invalidate } from './cache';

export type Kind = 'product' | 'slide' | 'event' | 'faq' | 'setting';
type Row = Record<string, unknown> & { id: number; live: boolean };
export type Draft = Record<string, unknown> & { deleted?: boolean; gallery?: number[] };

const TABLES = { product: S.products, slide: S.heroSlides, event: S.eventTypes, faq: S.faqs } as const;
type RowKind = keyof typeof TABLES;

/** Fields a draft may change, per kind. */
export const FIELDS: Record<RowKind, string[]> = {
  product: [
    'name', 'slug', 'summary', 'tagline', 'description', 'highlights', 'planTitle', 'planText', 'icon', 'accent',
    'seoTitle', 'seoDescription', 'published', 'sortOrder', 'cardImageId', 'heroImageId',
  ],
  slide: ['title', 'text', 'productId', 'mediaId', 'sortOrder'],
  event: ['title', 'text', 'mediaId', 'sortOrder'],
  faq: ['question', 'answer', 'published', 'sortOrder'],
};

const keyOf = (kind: Kind, id: string | number) => `${kind}:${id}`;

/** Draft values laid over a row (only the allowed fields). */
export function applyDraft<T extends object>(kind: RowKind, row: T, d: Draft | undefined): T {
  if (!d) return row;
  const out: Record<string, unknown> = { ...(row as Record<string, unknown>) };
  for (const f of FIELDS[kind]) if (f in d) out[f] = d[f];
  return out as T;
}

export async function draftsOf(kind: Kind): Promise<Map<string, Draft>> {
  const rows = await db().select().from(S.drafts).where(like(S.drafts.key, `${kind}:%`));
  return new Map(rows.map((r) => [r.key.slice(kind.length + 1), r.data as Draft]));
}

export async function getDraft(kind: Kind, id: string | number): Promise<Draft | undefined> {
  const [row] = await db().select().from(S.drafts).where(eq(S.drafts.key, keyOf(kind, id)));
  return row?.data as Draft | undefined;
}

/** Merges `patch` into the item's draft. Settings drafts are replaced whole. */
export async function saveDraft(kind: Kind, id: string | number, patch: Draft) {
  const data = kind === 'setting' ? patch : { ...((await getDraft(kind, id)) ?? {}), ...patch };
  await db()
    .insert(S.drafts)
    .values({ key: keyOf(kind, id), data, updatedAt: new Date() })
    .onConflictDoUpdate({ target: S.drafts.key, set: { data, updatedAt: new Date() } });
  invalidate();
}

async function rowOf(kind: RowKind, id: number): Promise<Row | undefined> {
  const t = TABLES[kind];
  const [row] = await db().select().from(t).where(eq(t.id, id));
  return row as Row | undefined;
}

async function removeRow(kind: RowKind, id: number) {
  const t = TABLES[kind];
  const photos: (number | null | undefined)[] = [];
  if (kind === 'product') {
    const links = await db().select().from(S.productImages).where(eq(S.productImages.productId, id));
    const [p] = await db().select().from(S.products).where(eq(S.products.id, id));
    photos.push(...links.map((l) => l.mediaId), p?.cardImageId, p?.heroImageId);
  }
  await db().delete(t).where(eq(t.id, id));
  await db().delete(S.drafts).where(eq(S.drafts.key, keyOf(kind, id)));
  if (photos.length) await deleteIfUnused(photos);
}

/** Makes an item's draft live. */
export async function publish(kind: Kind, id: string | number) {
  const d = await getDraft(kind, id);
  if (kind === 'setting') {
    if (d) {
      await db()
        .insert(S.settings)
        .values({ key: String(id), value: d, updatedAt: new Date() })
        .onConflictDoUpdate({ target: S.settings.key, set: { value: d, updatedAt: new Date() } });
    }
  } else {
    const n = Number(id);
    const row = await rowOf(kind, n);
    if (!row) {
      await db().delete(S.drafts).where(eq(S.drafts.key, keyOf(kind, id)));
      invalidate();
      return;
    }
    if (d?.deleted) {
      await removeRow(kind, n);
      invalidate();
      return;
    }
    const t = TABLES[kind];
    const set = { ...applyDraft(kind, {}, d), live: true, updatedAt: new Date() };
    await db().update(t).set(set as never).where(eq(t.id, n));
    if (kind === 'product' && d?.gallery) {
      await db().delete(S.productImages).where(eq(S.productImages.productId, n));
      if (d.gallery.length) {
        await db().insert(S.productImages).values(d.gallery.map((mediaId, i) => ({ productId: n, mediaId, sortOrder: i })));
      }
    }
  }
  await db().delete(S.drafts).where(eq(S.drafts.key, keyOf(kind, id)));
  invalidate();
}

/** Throws away an item's draft. An item that was never published is removed. */
export async function discard(kind: Kind, id: string | number) {
  if (kind !== 'setting') {
    const row = await rowOf(kind, Number(id));
    if (row && !row.live) {
      await removeRow(kind, row.id);
      invalidate();
      return;
    }
  }
  await db().delete(S.drafts).where(eq(S.drafts.key, keyOf(kind, id)));
  invalidate();
}

export type Change = { kind: Kind; id: string; label: string; status: 'new' | 'changed' | 'deleted'; edit: string };

const KIND_LABEL: Record<Kind, string> = { product: 'Rental', slide: 'Homepage slide', event: 'Event type', faq: 'FAQ', setting: 'Page' };
export const kindLabel = (k: Kind) => KIND_LABEL[k];

/** Everything waiting to be published, rentals first. */
export async function pendingChanges(): Promise<Change[]> {
  const drafts = await db().select().from(S.drafts);
  const byKey = new Map(drafts.map((d) => [d.key, d.data as Draft]));
  const out: Change[] = [];
  const titleOf: Record<RowKind, (r: Record<string, unknown>) => string> = {
    product: (r) => String(r.name),
    slide: (r) => String(r.title).replace(/\*/g, ''),
    event: (r) => String(r.title),
    faq: (r) => String(r.question),
  };
  const editOf: Record<RowKind, string> = { product: 'products', slide: 'slides', event: 'events', faq: 'faqs' };
  for (const kind of ['product', 'slide', 'event', 'faq'] as RowKind[]) {
    const rows = (await db().select().from(TABLES[kind])) as Row[];
    for (const r of rows) {
      const d = byKey.get(keyOf(kind, r.id));
      if (r.live && !d) continue;
      const status = d?.deleted ? 'deleted' : r.live ? 'changed' : 'new';
      out.push({ kind, id: String(r.id), label: titleOf[kind](applyDraft(kind, r, d)), status, edit: `/admin/${editOf[kind]}/${r.id}` });
    }
  }
  for (const d of drafts) {
    if (!d.key.startsWith('setting:')) continue;
    const key = d.key.slice('setting:'.length);
    out.push({ kind: 'setting', id: key, label: PAGE_NAMES[key] ?? key, status: 'changed', edit: key === 'site' ? '/admin/settings' : `/admin/pages/${key}` });
  }
  return out;
}

export async function publishAll() {
  for (const c of await pendingChanges()) await publish(c.kind, c.id);
}

export async function discardAll() {
  for (const c of await pendingChanges()) await discard(c.kind, c.id);
}

/** Status of one item, for list badges. */
export function statusOf(row: { id: number; live: boolean }, d: Draft | undefined): Change['status'] | null {
  if (d?.deleted) return 'deleted';
  if (!row.live) return 'new';
  return d ? 'changed' : null;
}

/** Moves an item up or down in a list by drafting new sort orders. `items` is in shown order. */
export async function moveInDraft(kind: RowKind, items: { id: number; sortOrder: number }[], id: number, dir: 'up' | 'down') {
  const list = [...items];
  const i = list.findIndex((x) => x.id === id);
  const j = dir === 'up' ? i - 1 : i + 1;
  if (i < 0 || j < 0 || j >= list.length) return;
  [list[i], list[j]] = [list[j], list[i]];
  for (const [n, item] of list.entries()) if (item.sortOrder !== n) await saveDraft(kind, item.id, { sortOrder: n });
}

/** Marks an item for deletion; an item never published is removed straight away. */
export async function deleteItem(kind: RowKind, id: number) {
  const row = await rowOf(kind, id);
  if (!row) return;
  if (!row.live) await removeRow(kind, id);
  else await saveDraft(kind, id, { deleted: true });
  invalidate();
}

/**
 * Handles the Publish / Discard buttons of the draft bar and the save buttons of edit forms.
 * Returns where to redirect, or null when `action` isn't one of them.
 */
export async function draftAction(action: string, kind: Kind, id: string | number, back: string): Promise<string | null> {
  if (action === 'publish') {
    await publish(kind, id);
    return withFlash(back, 'Published. It’s live on the website now.');
  }
  if (action === 'discard') {
    const row = kind === 'setting' ? null : await rowOf(kind, Number(id));
    await discard(kind, id);
    const gone = row && !row.live;
    return withFlash(gone ? back.replace(/\/[^/]+$/, '') : back, gone ? 'Removed. It was never published.' : 'Changes discarded. The page is back to what visitors see.');
  }
  return null;
}

/** After saving a draft: publish too if asked, then say what happened. */
export async function afterSave(then: string, kind: Kind, id: string | number, back: string) {
  if (then === 'publish') {
    await publish(kind, id);
    return withFlash(back, 'Saved and published. It’s live on the website now.');
  }
  return withFlash(back, 'Draft saved. Check the preview, then press Publish when you’re happy.');
}
