import { isPreview } from './preview';

/**
 * Small in-process cache for public content. Every admin save calls `invalidate()`,
 * so edits show up on the next page load; the TTL only guards against other processes.
 */
const TTL_MS = 60_000;
const g = globalThis as unknown as { __mgmCache?: Map<string, { at: number; value: unknown }> };
const store = (g.__mgmCache ??= new Map());

export async function cached<T>(key: string, load: () => Promise<T>): Promise<T> {
  // Previews read drafts, which change all the time: never cache them.
  if (isPreview()) return load();
  const hit = store.get(key);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.value as T;
  const value = await load();
  store.set(key, { at: Date.now(), value });
  return value;
}

export function invalidate() {
  store.clear();
}
