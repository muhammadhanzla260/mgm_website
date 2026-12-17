import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { and, eq, gt, lt, sql } from 'drizzle-orm';
import { db, schema } from '../db/client';

const scryptAsync = promisify(scrypt) as (pw: string, salt: Buffer, len: number, opts: object) => Promise<Buffer>;
const SCRYPT = { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };

export const SESSION_COOKIE = 'mgm_admin';
const SESSION_DAYS = 14;
const MAX_FAILS = 8;
const FAIL_WINDOW_MIN = 15;

export type AdminUser = { id: number; email: string; name: string };

export async function hashPassword(password: string) {
  const salt = randomBytes(16);
  const hash = await scryptAsync(password.normalize('NFKC'), salt, 64, SCRYPT);
  return `scrypt$${salt.toString('base64')}$${hash.toString('base64')}`;
}

export async function verifyPassword(password: string, stored: string) {
  const [alg, saltB64, hashB64] = stored.split('$');
  if (alg !== 'scrypt' || !saltB64 || !hashB64) return false;
  const expected = Buffer.from(hashB64, 'base64');
  const actual = await scryptAsync(password.normalize('NFKC'), Buffer.from(saltB64, 'base64'), expected.length, SCRYPT);
  return timingSafeEqual(actual, expected);
}

export function passwordProblem(password: string) {
  if (password.length < 10) return 'Use at least 10 characters.';
  if (password.length > 200) return 'That password is too long.';
  return null;
}

const tokenHash = (token: string) => createHash('sha256').update(token).digest('hex');

export async function createSession(userId: number) {
  const token = randomBytes(32).toString('base64url');
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 86_400_000);
  await db().insert(schema.sessions).values({ id: tokenHash(token), userId, expiresAt });
  // Opportunistic cleanup of expired sessions.
  await db().delete(schema.sessions).where(lt(schema.sessions.expiresAt, new Date()));
  return { token, expiresAt };
}

export async function userForSession(token: string | undefined): Promise<AdminUser | null> {
  if (!token) return null;
  const rows = await db()
    .select({ id: schema.users.id, email: schema.users.email, name: schema.users.name })
    .from(schema.sessions)
    .innerJoin(schema.users, eq(schema.users.id, schema.sessions.userId))
    .where(and(eq(schema.sessions.id, tokenHash(token)), gt(schema.sessions.expiresAt, new Date())))
    .limit(1);
  return rows[0] ?? null;
}

export async function deleteSession(token: string | undefined) {
  if (!token) return;
  await db().delete(schema.sessions).where(eq(schema.sessions.id, tokenHash(token)));
}

export async function deleteSessionsForUser(userId: number) {
  await db().delete(schema.sessions).where(eq(schema.sessions.userId, userId));
}

async function recentFails(key: string) {
  const since = new Date(Date.now() - FAIL_WINDOW_MIN * 60_000);
  const [row] = await db()
    .select({ n: sql<number>`count(*)::int` })
    .from(schema.loginAttempts)
    .where(and(eq(schema.loginAttempts.key, key), gt(schema.loginAttempts.at, since)));
  return row?.n ?? 0;
}

export type LoginResult = { ok: true; user: AdminUser } | { ok: false; error: string };

/** Checks the password with rate limiting per email and per IP. */
export async function login(emailRaw: string, password: string, ip: string): Promise<LoginResult> {
  const email = emailRaw.trim().toLowerCase();
  const keys = [`email:${email}`, `ip:${ip}`];
  for (const k of keys) {
    if ((await recentFails(k)) >= MAX_FAILS) {
      return { ok: false, error: `Too many attempts. Please wait ${FAIL_WINDOW_MIN} minutes and try again.` };
    }
  }
  const [user] = await db()
    .select()
    .from(schema.users)
    .where(sql`lower(${schema.users.email}) = ${email}`)
    .limit(1);
  const valid = user ? await verifyPassword(password, user.passwordHash) : await hashPassword(password).then(() => false);
  if (!user || !valid) {
    await db().insert(schema.loginAttempts).values(keys.map((key) => ({ key })));
    return { ok: false, error: 'That email and password don’t match.' };
  }
  await db().delete(schema.loginAttempts).where(eq(schema.loginAttempts.key, `email:${email}`));
  await db().update(schema.users).set({ lastLoginAt: new Date() }).where(eq(schema.users.id, user.id));
  return { ok: true, user: { id: user.id, email: user.email, name: user.name } };
}
