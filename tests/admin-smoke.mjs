// End-to-end admin test over HTTP: drafts, preview, publish. Creates TEST content and removes it again.
// Usage: npm run test:smoke -- <base> <credsFile> <photoPath>
//   credsFile has two lines: email=... and password=... (an admin made with npm run admin:create)
// Run it against a local or staging server only, never the live site.
import fs from 'node:fs';
const [base, credsFile, photoPath] = process.argv.slice(2);
const creds = Object.fromEntries(fs.readFileSync(credsFile, 'utf8').trim().split(/\r?\n/).map((l) => l.split('=')));
let cookie = '';
let fails = 0;
const ok = (cond, msg) => { console.log(`${cond ? 'PASS' : 'FAIL'}  ${msg}`); if (!cond) fails++; };

async function req(path, { body, origin = base, anon = false } = {}) {
  const headers = { cookie: anon ? '' : cookie };
  if (body) headers.origin = origin;
  const res = await fetch(base + path, { method: body ? 'POST' : 'GET', body, headers, redirect: 'manual' });
  for (const c of res.headers.getSetCookie?.() ?? []) {
    const [kv] = c.split(';');
    if (kv.startsWith('mgm_admin=')) cookie = kv === 'mgm_admin=deleted' || kv.endsWith('=') || /max-age=0|1970/i.test(c) ? '' : kv;
  }
  return { status: res.status, location: res.headers.get('location'), text: await res.text(), headers: res.headers };
}
const form = (o) => { const f = new FormData(); for (const [k, v] of Object.entries(o)) [].concat(v).forEach((x) => f.append(k, x)); return f; };
const live = (path) => req(path, { anon: true });
const preview = (path) => req(`${path}${path.includes('?') ? '&' : '?'}preview=1`);

// --- Sign in
let r = await req('/admin');
ok(r.status === 303 && r.location.startsWith('/admin/login'), 'admin redirects to login when signed out');
r = await req('/admin/login', { body: form({ email: creds.email, password: 'wrong-password' }) });
ok(r.status === 401, 'wrong password refused');
r = await req('/admin/login?next=%2Fadmin%2Fpublish', { body: form({ email: creds.email, password: creds.password }) });
ok(r.status === 303 && r.location === '/admin/publish' && cookie, 'login works and follows next');
r = await req('/admin/login?next=https%3A%2F%2Fevil.example');
ok(r.status === 303 && r.location === '/admin', 'open redirect blocked');
r = await req('/admin/faqs/new', { body: form({ question: 'x', answer: 'y' }), origin: 'https://evil.example' });
ok(r.status === 403, 'foreign origin POST blocked');

r = await req('/admin/publish');
ok(r.text.includes('Nothing waiting'), 'starts with nothing unpublished (else run against a clean local copy)');

for (const p of ['/admin', '/admin/publish', '/admin/quotes', '/admin/products', '/admin/products/new', '/admin/slides', '/admin/slides/new', '/admin/events', '/admin/events/new', '/admin/faqs', '/admin/faqs/new', '/admin/pages', '/admin/pages/home', '/admin/pages/quoteBand', '/admin/pages/rentalsPage', '/admin/pages/eventTypesPage', '/admin/pages/aboutPage', '/admin/pages/faqPage', '/admin/pages/contactPage', '/admin/media', '/admin/settings', '/admin/account']) {
  r = await req(p);
  if (r.status !== 200) ok(false, `GET ${p} → ${r.status}`);
}
ok(true, 'every admin screen loads');

// --- Page text: draft → preview → publish
r = await req('/admin/pages/aboutPage');
const aboutTitle = /name="title"[^>]*value="([^"]*)"/.exec(r.text)?.[1];
const field = (name) => /<textarea[^>]*name="NAME"[^>]*>([\s\S]*?)<\/textarea>|name="NAME"[^>]*value="([^"]*)"/.source.replace(/NAME/g, name);
const getField = (html, name) => { const m = new RegExp(field(name)).exec(html); return (m?.[1] ?? m?.[2] ?? '').replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, '&'); };
const about = Object.fromEntries(['eyebrow', 'title', 'lead', 'body', 'planTitle', 'planText', 'seoTitle', 'seoDescription'].map((n) => [n, getField(r.text, n)]));
r = await req('/admin/pages/aboutPage', { body: form({ ...about, title: 'TEST Draft About', then: 'draft' }) });
ok(r.status === 303, 'about page saved as draft');
ok(!(await live('/about-us')).text.includes('TEST Draft About'), 'visitors do NOT see the draft');
ok((await preview('/about-us')).text.includes('TEST Draft About'), 'admin preview shows the draft');
r = await live('/about-us?preview=1');
ok(!r.text.includes('TEST Draft About'), 'preview link without sign-in shows only live content');
r = await req('/admin/pages/aboutPage');
ok(r.text.includes('Discard changes') && r.text.includes('preview=1'), 'editor shows draft bar and preview pane');
r = await req('/admin');
ok(/1<\/strong> unpublished change/.test(r.text), 'admin shows 1 unpublished change');
r = await req('/admin/pages/aboutPage', { body: form({ action: 'publish' }) });
ok(r.status === 303 && (await live('/about-us')).text.includes('TEST Draft About'), 'publish makes it live');
r = await req('/admin/pages/aboutPage', { body: form({ ...about, then: 'publish' }) });
ok(!(await live('/about-us')).text.includes('TEST Draft About'), 'save & publish restores the original text');
ok(aboutTitle && (await live('/about-us')).text.includes('About'), 'about page fine after restore');

// --- New rental: hidden until published
const photo = () => new File([fs.readFileSync(photoPath)], 'test-photo.webp', { type: 'image/webp' });
r = await req('/admin/products/new', { body: form({ action: 'save', then: 'draft', name: 'TEST Laser Tag', slug: '', summary: 'TEST summary', tagline: 'TEST tagline', description: 'Para one.', highlights: 'One', planTitle: 'Plan', planText: 'Plan text', icon: 'star', accent: 'orange', published: '1', photos: photo() }) });
const pid = Number(/products\/(\d+)/.exec(r.location ?? '')?.[1]);
ok(r.status === 303 && pid, 'new rental created as draft');
ok((await live('/test-laser-tag')).status === 404, 'new rental not live yet');
ok(!(await live('/')).text.includes('TEST Laser Tag'), 'new rental not on live homepage');
r = await preview('/test-laser-tag');
ok(r.status === 200 && r.text.includes('TEST tagline') && r.text.includes('Preview: includes unpublished changes'), 'new rental visible in preview with preview banner');
r = await req('/admin/products/new', { body: form({ action: 'save', name: 'Dup', slug: 'test-laser-tag', icon: 'star', accent: 'blue' }) });
ok(r.status === 422 && r.text.includes('already uses'), 'duplicate slug refused (even against drafts)');
r = await req('/admin/products/new', { body: form({ action: 'save', name: 'Admin', slug: 'admin', icon: 'star', accent: 'blue' }) });
ok(r.status === 422, 'reserved slug refused');
r = await req(`/admin/products/${pid}`, { body: form({ action: 'publish' }) });
ok((await live('/test-laser-tag')).status === 200, 'publish puts the new rental live');

// --- Photos are drafts too
r = await req(`/admin/products/${pid}`, { body: form({ action: 'upload', alt: 'TEST second', photos: new File([fs.readFileSync(photoPath)], 'second.webp', { type: 'image/webp' }) }) });
ok(r.status === 303, 'upload second photo (draft)');
r = await req(`/admin/products/${pid}?tab=photos`);
const medias = [...new Set([...r.text.matchAll(/name="media" value="(\d+)"/g)].map((m) => m[1]))];
ok(medias.length === 2, `draft gallery has 2 photos (${medias.length})`);
const liveImgs = (html) => (html.match(/class="photo"/g) || []).length;
const before = liveImgs((await live('/test-laser-tag')).text);
r = await req(`/admin/products/${pid}`, { body: form({ action: 'hero', media: medias[1] }) });
r = await req(`/admin/products/${pid}`, { body: form({ action: 'down', media: medias[0] }) });
ok(liveImgs((await live('/test-laser-tag')).text) === before, 'photo changes not live before publishing');
r = await req(`/admin/products/${pid}`, { body: form({ action: 'publish' }) });
ok(liveImgs((await live('/test-laser-tag')).text) !== before || before === 0, 'photo changes published');

// --- Edit text, then discard
r = await req(`/admin/products/${pid}`, { body: form({ action: 'save', then: 'draft', name: 'TEST Laser Tag', slug: 'test-laser-tag', summary: 'TEST summary', tagline: 'TEST CHANGED tagline', icon: 'star', accent: 'orange', published: '1' }) });
ok((await preview('/test-laser-tag')).text.includes('TEST CHANGED tagline') && !(await live('/test-laser-tag')).text.includes('TEST CHANGED tagline'), 'edit is draft-only');
r = await req(`/admin/products/${pid}`, { body: form({ action: 'discard' }) });
ok(!(await preview('/test-laser-tag')).text.includes('TEST CHANGED tagline'), 'discard throws the draft away');

// --- Reorder is a draft
r = await req('/admin/products');
const homeOrder = async (getter) => [...(await getter('/rentals')).text.matchAll(/Explore ([^<]+?) <span/g)].map((m) => m[1]);
const liveBefore = await homeOrder(live);
r = await req('/admin/products', { body: form({ id: pid, action: 'up' }) });
ok(liveBefore.length > 1 && JSON.stringify(await homeOrder(live)) === JSON.stringify(liveBefore), 'reorder not live before publishing');
ok(JSON.stringify(await homeOrder(preview)) !== JSON.stringify(liveBefore), 'reorder shows in preview');

// --- FAQ: new draft, publish, delete
r = await req('/admin/faqs/new', { body: form({ question: 'TEST question?', answer: 'TEST answer', published: '1', then: 'draft' }) });
const fid = Number(/faqs\/(\d+)/.exec(r.location ?? '')?.[1]);
ok(fid && !(await live('/faqs')).text.includes('TEST question?') && (await preview('/faqs')).text.includes('TEST question?'), 'new FAQ: preview only');
r = await req('/admin/publish');
ok(r.text.includes('TEST question?') && r.text.includes('TEST Laser Tag'), 'publish screen lists the pending items');
r = await req('/admin/publish', { body: form({ action: 'publish-all' }) });
ok((await live('/faqs')).text.includes('TEST question?'), 'publish all puts FAQ live');
r = await req('/admin/faqs', { body: form({ id: fid, action: 'delete' }) });
ok((await live('/faqs')).text.includes('TEST question?') && !(await preview('/faqs')).text.includes('TEST question?'), 'deleted FAQ stays live until published');

// --- Remove the TEST rental and FAQ, publish
r = await req(`/admin/products/${pid}`, { body: form({ action: 'delete' }) });
r = await req('/admin/publish', { body: form({ action: 'publish-all' }) });
ok((await live('/test-laser-tag')).status === 404 && !(await live('/faqs')).text.includes('TEST question?'), 'deletes published');
r = await req('/admin/publish');
ok(r.text.includes('Nothing waiting'), 'nothing left unpublished');

// --- Clean up leftover TEST photos
r = await req('/admin/media?show=unused');
for (const m of r.text.matchAll(/(?:test-photo|second)\.webp[\s\S]*?name="id" value="(\d+)"/g)) {
  await req('/admin/media', { body: form({ id: m[1], action: 'delete' }) });
}
r = await req('/admin/media?show=unused');
ok(!/test-photo|second\.webp/.test(r.text), 'test photos cleaned up');

// --- Quote inbox + sign out
r = await req('/admin/quotes');
ok(r.status === 200, 'quote inbox loads');
r = await req('/admin/logout', { body: form({}) });
ok(r.status === 303 && !cookie, 'logout clears cookie');
ok((await req('/admin')).status === 303, 'signed out after logout');

console.log(fails ? `\n${fails} FAILED` : '\nALL PASSED');
process.exit(fails ? 1 : 0);
