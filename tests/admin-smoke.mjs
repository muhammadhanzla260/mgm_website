// End-to-end admin smoke test over HTTP. Creates TEST content and removes it again.
// Usage: npm run test:smoke -- <base> <credsFile> <photoPath>
//   credsFile has two lines: email=... and password=... (an admin made with npm run admin:create)
// Run it against a local or staging server only, never the live site.
import fs from 'node:fs';
const [base, credsFile, photoPath] = process.argv.slice(2);
const creds = Object.fromEntries(fs.readFileSync(credsFile, 'utf8').trim().split(/\r?\n/).map((l) => l.split('=')));
let cookie = '';
let fails = 0;
const ok = (cond, msg) => { console.log(`${cond ? 'PASS' : 'FAIL'}  ${msg}`); if (!cond) fails++; };

async function req(path, { method = 'GET', body, origin = base } = {}) {
  const headers = { cookie };
  if (method !== 'GET') headers.origin = origin;
  const res = await fetch(base + path, { method, body, headers, redirect: 'manual' });
  const set = res.headers.getSetCookie?.() ?? [];
  for (const c of set) {
    const [kv] = c.split(';');
    if (kv.startsWith('mgm_admin=')) cookie = kv.endsWith('=') || kv === 'mgm_admin=deleted' || /max-age=0|expires=thu, 01 jan 1970/i.test(c) ? '' : kv;
  }
  const text = await res.text();
  return { status: res.status, location: res.headers.get('location'), text };
}
const form = (o) => { const f = new FormData(); for (const [k, v] of Object.entries(o)) [].concat(v).forEach((x) => f.append(k, x)); return f; };

let r = await req('/admin');
ok(r.status === 303 && r.location.startsWith('/admin/login'), 'admin redirects to login when signed out');
r = await req('/admin/login', { method: 'POST', body: form({ email: creds.email, password: 'wrong-password' }) });
ok(r.status === 401 && r.text.includes('don’t match'), 'wrong password refused');
r = await req('/admin/login?next=%2Fadmin%2Fquotes', { method: 'POST', body: form({ email: creds.email, password: creds.password }) });
ok(r.status === 303 && r.location === '/admin/quotes' && cookie, 'login works and follows next');
r = await req('/admin/login?next=https%3A%2F%2Fevil.example', { method: 'GET' });
ok(r.status === 303 && r.location === '/admin', 'open redirect blocked');

for (const p of ['/admin', '/admin/quotes', '/admin/quotes/1', '/admin/products', '/admin/products/new', '/admin/slides', '/admin/slides/new', '/admin/events', '/admin/events/new', '/admin/faqs', '/admin/faqs/new', '/admin/pages', '/admin/pages/home', '/admin/pages/quoteBand', '/admin/pages/rentalsPage', '/admin/pages/eventTypesPage', '/admin/pages/aboutPage', '/admin/pages/faqPage', '/admin/pages/contactPage', '/admin/media', '/admin/media?show=unused', '/admin/settings', '/admin/account']) {
  r = await req(p);
  ok(r.status === 200, `GET ${p} → ${r.status}`);
}
r = await req('/admin/products/99999');
ok(r.status === 404, 'unknown product → 404');
r = await req('/admin/pages/nope');
ok(r.status === 404, 'unknown page section → 404');

// CSRF
r = await req('/admin/faqs/new', { method: 'POST', body: form({ question: 'x', answer: 'y' }), origin: 'https://evil.example' });
ok(r.status === 403, 'foreign origin POST blocked');

// Create a product with a photo
const photo = new File([fs.readFileSync(photoPath)], 'test-photo.webp', { type: 'image/webp' });
r = await req('/admin/products/new', { method: 'POST', body: form({ action: 'save', name: 'TEST Laser Tag', slug: '', summary: 'TEST summary', tagline: 'TEST tagline', description: 'Para one.\n\nPara two.', highlights: 'One\nTwo', planTitle: 'Plan', planText: 'Plan text', icon: 'star', accent: 'orange', seoTitle: '', seoDescription: '', published: '1', photos: photo }) });
ok(r.status === 303 && /\/admin\/products\/\d+\?tab=photos/.test(r.location), `create product → ${r.status} ${r.location}`);
const pid = Number(/products\/(\d+)/.exec(r.location ?? '')?.[1]);
r = await req('/test-laser-tag');
ok(r.status === 200 && r.text.includes('TEST tagline') && r.text.includes('/media/'), 'new product page is live with its photo');
r = await req('/');
ok(r.text.includes('TEST Laser Tag'), 'homepage lists new product');

// Duplicate slug and reserved slug
r = await req('/admin/products/new', { method: 'POST', body: form({ action: 'save', name: 'Dup', slug: 'test-laser-tag', icon: 'star', accent: 'blue' }) });
ok(r.status === 422 && r.text.includes('already uses'), 'duplicate slug refused');
r = await req('/admin/products/new', { method: 'POST', body: form({ action: 'save', name: 'Admin', slug: 'admin', icon: 'star', accent: 'blue' }) });
ok(r.status === 422 && r.text.includes('used by another page'), 'reserved slug refused');

// Photo actions
r = await req(`/admin/products/${pid}`, { method: 'POST', body: form({ action: 'upload', alt: 'TEST second', photos: new File([fs.readFileSync(photoPath)], 'second.webp', { type: 'image/webp' }) }) });
ok(r.status === 303, 'upload second photo');
r = await req(`/admin/products/${pid}?tab=photos`);
const links = [...r.text.matchAll(/name="link" value="(\d+)"/g)].map((m) => m[1]);
const medias = [...r.text.matchAll(/name="media" value="(\d+)"/g)].map((m) => m[1]);
ok(links.length === 2, `product has 2 photos (${links.length})`);
r = await req(`/admin/products/${pid}`, { method: 'POST', body: form({ action: 'down', link: links[0], media: medias[0] }) });
ok(r.status === 303, 'reorder photo');
r = await req(`/admin/products/${pid}`, { method: 'POST', body: form({ action: 'hero', link: links[1], media: medias[medias.length - 1] }) });
ok(r.status === 303, 'set top photo');
r = await req(`/admin/products/${pid}`, { method: 'POST', body: form({ action: 'remove', link: links[1], media: medias[medias.length - 1] }) });
ok(r.status === 303, 'remove photo');
r = await req(`/admin/products/${pid}?tab=photos`);
ok([...r.text.matchAll(/name="link" value="(\d+)"/g)].length === 1, 'one photo left');

// Hide product
r = await req('/admin/products', { method: 'POST', body: form({ id: pid, action: 'hide' }) });
r = await req('/test-laser-tag');
ok(r.status === 404, 'hidden product → 404 publicly');

// Delete product (cleans its unused photos)
r = await req('/admin/media');
const before = (r.text.match(/class="ph"/g) || []).length;
r = await req(`/admin/products/${pid}`, { method: 'POST', body: form({ action: 'delete' }) });
ok(r.status === 303, 'delete product');
r = await req('/admin/media');
const after = (r.text.match(/class="ph"/g) || []).length;
ok(after === before - 1, `orphan photo cleaned up (${before} → ${after}); the removed one stays in library`);

// FAQ
r = await req('/admin/faqs/new', { method: 'POST', body: form({ question: 'TEST question?', answer: 'TEST answer', published: '1' }) });
ok(r.status === 303, 'add FAQ');
r = await req('/faqs');
ok(r.text.includes('TEST question?'), 'FAQ shows on site');
r = await req('/admin/faqs');
const fid = [...r.text.matchAll(/href="\/admin\/faqs\/(\d+)"/g)].map((m) => m[1]).pop();
r = await req('/admin/faqs', { method: 'POST', body: form({ id: fid, action: 'delete' }) });
r = await req('/faqs');
ok(!r.text.includes('TEST question?'), 'FAQ deleted');

// Page text
r = await req('/admin/pages/aboutPage');
const getVal = (name) => (new RegExp(`name="${name}"[^>]*value="([^"]*)"`).exec(r.text) || [])[1];
const aboutForm = { eyebrow: 'About us', title: 'TEST About *MGM*', lead: 'lead', body: 'Body one.\n\nBody two.', planTitle: 'Plan', planText: 'Plan text', seoTitle: 'About Us | MGM Fun', seoDescription: 'desc' };
r = await req('/admin/pages/aboutPage', { method: 'POST', body: form(aboutForm) });
ok(r.status === 303, 'save About page text');
r = await req('/about-us');
ok(r.text.includes('TEST About') && r.text.includes('Body two.'), 'About page shows new text');
r = await req('/admin/pages/aboutPage', { method: 'POST', body: form({ ...aboutForm, title: '' }) });
ok(r.status === 422 && r.text.includes('can’t be empty'), 'empty required title refused');
// restore defaults
r = await req('/admin/pages/aboutPage', { method: 'POST', body: form({ ...aboutForm, title: 'About MGM Fun', lead: 'Mechanical Gaming Machines are Fun! Memorable attractions. More reasons to celebrate.', body: 'MGM Fun is a party rental company offering three interactive attractions: a mobile rock wall, Eurobungee, and human gyroscope. We help event organizers bring climbing, jumping, and spinning fun to their celebrations.', planTitle: 'Fun for your gathering', planText: 'Planning a school celebration, church event, festival, corporate gathering, or private party? Tell us what you have in mind. We’ll discuss equipment availability, site requirements, and a quote tailored to your event.', seoDescription: 'MGM Fun is a party rental company offering interactive attractions: a mobile rock wall, Eurobungee, and human gyroscope.' }) });
ok(r.status === 303, 'restore About text');

// Settings validation
r = await req('/admin/settings', { method: 'POST', body: form({ businessName: 'MGM Fun', notifyEmail: 'not-an-email', signInUrl: 'https://app.renthatch.org/', ticker: 'a', eventTypeOptions: 'b' }) });
ok(r.status === 422 && r.text.includes('name@example.com'), 'bad email refused in settings');

// Quote status
r = await req('/admin/quotes/1', { method: 'POST', body: form({ status: 'contacted', adminNotes: 'TEST note' }) });
ok(r.status === 303, 'quote status saved');
r = await req('/admin/quotes/1');
ok(r.text.includes('TEST note') && /value="contacted"[^>]*checked/.test(r.text), 'quote note + status persisted');
r = await req('/admin/quotes/1', { method: 'POST', body: form({ status: 'new', adminNotes: '' }) });

// Clean up leftover TEST photos (unused ones uploaded by this script)
r = await req('/admin/media?show=unused');
for (const m of r.text.matchAll(/(?:test-photo|second)\.webp[\s\S]*?name="id" value="(\d+)"/g)) {
  const d = await req('/admin/media', { method: 'POST', body: form({ id: m[1], action: 'delete' }) });
  ok(d.status === 303, `cleanup: deleted unused test photo ${m[1]}`);
}

// Logout
r = await req('/admin/logout', { method: 'POST', body: form({}) });
ok(r.status === 303 && !cookie, 'logout clears cookie');
r = await req('/admin');
ok(r.status === 303, 'signed out after logout');

console.log(fails ? `\n${fails} FAILED` : '\nALL PASSED');
process.exit(fails ? 1 : 0);
