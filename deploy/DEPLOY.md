# Deploying MGM Fun to Namecheap

The site is one Node.js app (Astro, server mode) running under cPanel's **Setup Node.js App**
(Phusion Passenger). Content lives in a **Neon** Postgres database; uploaded photos live in a
folder on the hosting account, outside the app folder, so deploys never touch them.

Names used below (change them if the account differs):

| Thing | Value |
| --- | --- |
| App folder | `~/mgm-fun` |
| Photos folder | `~/mgm-uploads` |
| Domain | `www.mgmfunusa.com` (apex redirects to www) |
| Node version | 22.x or newer (24 preferred) |

## 1. One-time setup

1. **Neon**: create project `mgm-fun` (region close to the hosting, US East). Copy the **pooled**
   connection string. Namecheap blocks port 5432; the app talks to Neon over WebSocket (443)
   automatically when the URL contains `neon.tech`.
2. **Mailbox** (cPanel › Email Accounts): create `no-reply@mgmfunusa.com`. Note its SMTP host
   (usually `mail.mgmfunusa.com`, port 465).
3. **SSH**: cPanel › SSH Access › add a key. Namecheap throttles repeated SSH logins: batch
   commands into one connection.
4. **Node app** (cPanel › Setup Node.js App › Create): Node 24, mode Production, application root
   `mgm-fun`, URL `www.mgmfunusa.com`, startup file `server.cjs`.
5. **`.env` on the server** at `~/mgm-fun/.env` (never commit it). Use `.env.example` as the
   template:
   ```
   DATABASE_URL=<Neon pooled string>
   UPLOAD_DIR=/home/<cpanel-user>/mgm-uploads
   SMTP_HOST=mail.mgmfunusa.com
   SMTP_PORT=465
   SMTP_USER=no-reply@mgmfunusa.com
   SMTP_PASS=<mailbox password>
   MAIL_FROM=MGM Fun <no-reply@mgmfunusa.com>
   SITE_TIMEZONE=America/Chicago
   ```

## 2. First content load (from this computer)

Create `.env.production.local` here (git-ignored) with the same `DATABASE_URL` and
`UPLOAD_DIR=./deploy/out/uploads`, then:

```powershell
npx tsx --env-file=.env.production.local scripts/migrate.mjs
npx tsx --env-file=.env.production.local scripts/seed.ts
npx tsx --env-file=.env.production.local scripts/create-admin.ts --email <mark's email> --name "Mark"
```

The last command prints a one-time password: give it to Mark privately; he changes it under
**My account**. Then upload the seeded photos:

```powershell
scp -P 21098 deploy/out/uploads/* <user>@<server>:mgm-uploads/
```

Use `--env-file`, not shell `set -a`: the Neon URL contains `&` and a shell can cut it short,
sending the script to the local database without any error.

## 3. Deploy code

```powershell
powershell -File deploy/package.ps1 -WithDeps   # first time, or when package-lock.json changed
powershell -File deploy/package.ps1             # code-only updates
```

Upload and switch in **one** SSH session:

```bash
scp -P 21098 deploy/out/mgm-fun-app-<stamp>.tar.gz deploy/out/mgm-fun-deps-<stamp>.tar.gz <user>@<server>:
ssh -p 21098 <user>@<server> '
  set -e
  tar -czf ~/mgm-fun-backup-$(date +%Y%m%d-%H%M).tar.gz -C ~/mgm-fun --exclude=node_modules . || true
  rm -rf ~/mgm-fun/dist
  tar -xzf ~/mgm-fun-app-<stamp>.tar.gz -C ~/mgm-fun
  # only when a deps archive was made:
  rm -rf ~/nodevenv/mgm-fun/24/lib/node_modules && tar -xzf ~/mgm-fun-deps-<stamp>.tar.gz -C ~/nodevenv/mgm-fun/24/lib/
  cloudlinux-selector restart --json --interpreter nodejs --app-root mgm-fun
'
```

**Never run `npm install` / `npm ci` on the server**: the account's memory limit kills it
halfway and leaves the site down. Build dependencies here (the `-WithDeps` switch does it).

Database migrations run automatically when the app starts (`server.cjs`).

## 4. Check after every deploy

- `https://www.mgmfunusa.com/` and a rental page load with photos.
- `/admin` asks for a login; sign in and save something small.
- Send yourself a test from **Site settings › Send a test email**.
- Submit one quote marked `TEST`, check it arrives, then delete it in **Quote requests**.

## 5. DNS (GoDaddy, last step)

Only when the site works on Namecheap's temporary URL: point `www` (CNAME) and the apex (A) to
the Namecheap server per cPanel's "Zone Editor" values, then issue SSL with cPanel › SSL/TLS
Status (AutoSSL). The origin check trusts `www.mgmfunusa.com` and `mgmfunusa.com` only (see
`astro.config.mjs`); add any other hostname there before using it.

## Backups

- Database: Neon keeps point-in-time history (7 days on the free plan).
- Photos: `tar -czf ~/mgm-uploads-$(date +%F).tar.gz -C ~ mgm-uploads` now and then, and
  download it.
