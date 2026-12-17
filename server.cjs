// Startup file for Namecheap cPanel "Setup Node.js App" (Phusion Passenger).
// Loads .env, brings the database schema up to date, then starts the Astro server.
// Passenger intercepts listen(), so the port only matters when run by hand (`npm start`).
const fs = require('node:fs');
const path = require('node:path');

const envFile = path.join(__dirname, '.env');
if (fs.existsSync(envFile)) process.loadEnvFile(envFile);
process.env.HOST ??= '127.0.0.1';
process.env.PORT ??= '4321';
process.env.NODE_ENV ??= 'production';

(async () => {
  try {
    const { runMigrations } = await import('./scripts/lib/migrate-core.mjs');
    await runMigrations(process.env.DATABASE_URL);
  } catch (err) {
    // Keep serving with the existing schema; the error is in the Passenger log (stderr.log).
    console.error('Database migration failed at startup:', err);
  }
  await import('./dist/server/entry.mjs');
})();
