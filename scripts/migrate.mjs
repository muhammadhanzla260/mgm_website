// Applies SQL migrations from ./migrations. Safe to run repeatedly.
// Production runs this from the server start (server.cjs) before accepting requests.
import { runMigrations } from './lib/migrate-core.mjs';

await runMigrations(process.env.DATABASE_URL);
console.log('Migrations up to date');
process.exit(0);
