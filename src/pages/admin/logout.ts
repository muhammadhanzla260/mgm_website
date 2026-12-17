import type { APIRoute } from 'astro';
import { deleteSession, SESSION_COOKIE } from '../../lib/auth';

export const POST: APIRoute = async ({ cookies, redirect }) => {
  await deleteSession(cookies.get(SESSION_COOKIE)?.value);
  cookies.delete(SESSION_COOKIE, { path: '/' });
  return redirect('/admin/login', 303);
};
