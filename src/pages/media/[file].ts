import fs from 'node:fs/promises';
import path from 'node:path';
import type { APIRoute } from 'astro';
import { uploadDir } from '../../lib/media';

/** Serves processed uploads. File names include a random key, so they can be cached forever. */
export const GET: APIRoute = async ({ params }) => {
  const file = params.file ?? '';
  if (!/^[a-z0-9-]+-\d{2,4}\.webp$/.test(file)) return new Response('Not found', { status: 404 });
  try {
    const data = await fs.readFile(path.join(uploadDir(), file));
    return new Response(data, {
      headers: {
        'Content-Type': 'image/webp',
        'Cache-Control': 'public, max-age=31536000, immutable',
      },
    });
  } catch {
    return new Response('Not found', { status: 404 });
  }
};
