import { randomBytes } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { eq } from 'drizzle-orm';
import sharp from 'sharp';
import { db, schema } from '../db/client';
import { invalidate } from './cache';

export type Media = typeof schema.media.$inferSelect;

/** Widths generated for every upload. Smaller originals only get the widths they can fill. */
export const WIDTHS = [480, 800, 1200, 1600, 2000];
export const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;
const ACCEPTED = ['image/jpeg', 'image/png', 'image/webp', 'image/avif', 'image/heic', 'image/heif'];

export function uploadDir() {
  return path.resolve(process.env.UPLOAD_DIR || './uploads');
}

export function fileName(key: string, width: number) {
  return `${key}-${width}.webp`;
}

export function mediaUrl(m: Pick<Media, 'key' | 'widths'>, width?: number) {
  const ws = [...m.widths].sort((a, b) => a - b);
  const w = width ? (ws.find((x) => x >= width) ?? ws[ws.length - 1]) : ws[ws.length - 1];
  return `/media/${fileName(m.key, w)}`;
}

export function mediaSrcset(m: Pick<Media, 'key' | 'widths'>) {
  return [...m.widths]
    .sort((a, b) => a - b)
    .map((w) => `/media/${fileName(m.key, w)} ${w}w`)
    .join(', ');
}

/** Turns an uploaded image into WebP files at several widths and records it. */
export async function saveUpload(file: File, alt = '', rhFileId: string | null = null): Promise<Media> {
  if (!file || file.size === 0) throw new Error('Choose a photo to upload.');
  if (file.size > MAX_UPLOAD_BYTES) throw new Error('That photo is larger than 25 MB. Please use a smaller one.');
  if (file.type && !ACCEPTED.includes(file.type)) throw new Error('Please upload a JPG, PNG, WebP or HEIC photo.');
  const input = Buffer.from(await file.arrayBuffer());
  let meta;
  try {
    meta = await sharp(input).rotate().metadata();
  } catch {
    throw new Error('That file could not be read as a photo.');
  }
  // .rotate() applies the camera orientation, so width/height may swap.
  const rotated = (meta.orientation ?? 1) >= 5;
  const width = (rotated ? meta.height : meta.width) ?? 0;
  const height = (rotated ? meta.width : meta.height) ?? 0;
  if (!width || !height) throw new Error('That file could not be read as a photo.');

  const key = `${slugifyName(file.name)}-${randomBytes(4).toString('hex')}`;
  const widths = WIDTHS.filter((w) => w < width);
  widths.push(Math.min(width, WIDTHS[WIDTHS.length - 1]));
  const unique = [...new Set(widths)].sort((a, b) => a - b);

  await fs.mkdir(uploadDir(), { recursive: true });
  for (const w of unique) {
    await sharp(input)
      .rotate()
      .resize({ width: w, withoutEnlargement: true })
      .webp({ quality: 80, effort: 5 })
      .toFile(path.join(uploadDir(), fileName(key, w)));
  }

  const [row] = await db()
    .insert(schema.media)
    .values({ key, rhFileId, originalName: file.name.slice(0, 200), alt: alt.trim(), width, height, widths: unique })
    .returning();
  invalidate();
  return row;
}

export async function deleteMedia(id: number) {
  const [row] = await db().delete(schema.media).where(eq(schema.media.id, id)).returning();
  if (!row) return;
  await Promise.all(row.widths.map((w) => fs.rm(path.join(uploadDir(), fileName(row.key, w)), { force: true })));
  invalidate();
}

function slugifyName(name: string) {
  return (
    name
      .replace(/\.[a-z0-9]+$/i, '')
      .toLowerCase()
      .normalize('NFKD')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40) || 'photo'
  );
}
