// Creates an admin login, or resets the password of an existing one.
// Usage: npm run admin:create -- --email mark@example.com --name "Mark" [--password "..."]
// Without --password a strong one is generated and printed once.
import { randomBytes } from 'node:crypto';
import { sql } from 'drizzle-orm';
import { db, schema } from '../src/db/client';
import { deleteSessionsForUser, hashPassword, passwordProblem } from '../src/lib/auth';

const arg = (k: string) => {
  const i = process.argv.indexOf(`--${k}`);
  return i > -1 ? process.argv[i + 1] : undefined;
};
const email = arg('email')?.trim().toLowerCase();
const name = arg('name')?.trim() || 'Admin';
const given = arg('password');
if (!email) {
  console.error('Usage: npm run admin:create -- --email you@example.com --name "Your name" [--password "..."]');
  process.exit(1);
}
const password = given ?? randomBytes(12).toString('base64url');
const problem = passwordProblem(password);
if (problem) {
  console.error(problem);
  process.exit(1);
}
const passwordHash = await hashPassword(password);
const [found] = await db().select().from(schema.users).where(sql`lower(${schema.users.email}) = ${email}`);
if (found) {
  await db().update(schema.users).set({ passwordHash, name, updatedAt: new Date() }).where(sql`id = ${found.id}`);
  await deleteSessionsForUser(found.id);
  console.log(`Password reset for ${email}.`);
} else {
  await db().insert(schema.users).values({ email, name, passwordHash });
  console.log(`Admin created: ${email}`);
}
if (!given) console.log(`Password (shown once): ${password}`);
process.exit(0);
