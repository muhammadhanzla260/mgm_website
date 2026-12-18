# MGM Fun website

Website and admin panel for MGM Fun (rock wall, Eurobungee, human gyroscope and LED screen rentals),
www.mgmfunusa.com.

- **Astro 7** in server mode on Node (`@astrojs/node` standalone), no client framework.
- **Postgres** through Drizzle ORM: Neon in production, an embedded Postgres locally.
- **Admin** at `/admin`: rentals and their photos, homepage slides, event types, FAQs, page
  text, photo library, quote requests, site settings. Edits are drafts with a side-by-side
  preview (?preview=1 for signed-in admins) until published from the admin.
- Photos are converted to WebP at several widths with sharp and served from `/media/…`.
- Quote form works without JavaScript; requests are stored and emailed over SMTP.

## Run locally

Needs Node 22.23.4 or newer.

```powershell
npm install
Copy-Item .env.example .env
npm run db            # terminal 1: local Postgres on port 5434 (keep running)
npm run db:migrate
npm run seed          # demo content and the original photos
npm run admin:create -- --email you@example.com --name "Your Name"   # prints a password once
npm run dev           # http://localhost:4322 and http://localhost:4322/admin
```

## Checks

```powershell
npm run check         # Astro + TypeScript
npm test              # unit tests
npm run build
npm run test:smoke -- http://localhost:4322 <credsFile> seed/images/event-festival.webp
```

## Layout

| Path | What |
| --- | --- |
| `src/pages/` | Public pages; `[slug].astro` is a rental page |
| `src/pages/admin/` | Admin screens (each handles its own form posts) |
| `src/lib/settings.ts` | Every editable page text, with its default |
| `src/lib/admin-pages.ts` | Which page-text fields the admin shows |
| `src/db/schema.ts` | Database tables; `npm run db:generate` after changes |
| `server.cjs` | Production start: loads `.env`, migrates, starts the server |
| `deploy/DEPLOY.md` | Namecheap deploy runbook |
