// Local development database: a real PostgreSQL 16 server, no Docker needed.
// Data lives in ./.pgdata. Production uses Neon via DATABASE_URL.
// Usage: npm run db   (leave it running, then `npm run dev` in another terminal)
import EmbeddedPostgres from 'embedded-postgres';
import fs from 'node:fs';
import path from 'node:path';

const dataDir = path.resolve('.pgdata');
const port = Number(process.env.PGPORT || 5434);
const firstRun = !fs.existsSync(path.join(dataDir, 'PG_VERSION'));

const pg = new EmbeddedPostgres({
  databaseDir: dataDir,
  user: 'postgres',
  password: 'postgres',
  port,
  persistent: true,
  initdbFlags: ['--encoding=UTF8', '--locale=C'],
  onLog: () => {},
});

if (firstRun) {
  console.log('Initialising local Postgres in', dataDir);
  await pg.initialise();
}
await pg.start();
if (firstRun) {
  await pg.createDatabase('mgmfun');
  console.log('Created database "mgmfun"');
}
console.log(`Postgres running: postgres://postgres:postgres@127.0.0.1:${port}/mgmfun  (Ctrl+C to stop)`);

const stop = async () => {
  await pg.stop();
  process.exit(0);
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
setInterval(() => {}, 1 << 30);
