// @ts-check
import node from '@astrojs/node';
import { defineConfig } from 'astro/config';

export default defineConfig({
  site: 'https://www.mgmfunusa.com',
  output: 'server',
  adapter: node({ mode: 'standalone', bodySizeLimit: 150 * 1024 * 1024 }),
  trailingSlash: 'never',
  // Pages are dynamic (content comes from the database); the admin handles its own sessions.
  session: false,
  // Rejects cross-site form posts (CSRF protection for the admin and the quote form).
  // On Namecheap the app sits behind a proxy and sees http://127.0.0.1; trusting
  // X-Forwarded-Host/Proto for these hosts makes the origin check compare the public URL.
  security: {
    checkOrigin: true,
    allowedDomains: [
      { protocol: 'https', hostname: 'www.mgmfunusa.com' },
      { protocol: 'https', hostname: 'mgmfunusa.com' },
    ],
  },
  // Runtime config comes from process.env (see .env.example); server.cjs loads .env on the host.
});
