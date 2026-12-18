// Loads the starting content (text from the previous site and its photos in seed/images).
// Runs only on an empty database. `npm run seed -- --force` wipes content first (never quotes or users).
import fs from 'node:fs/promises';
import path from 'node:path';
import { db, schema } from '../src/db/client';
import { saveUpload, type Media } from '../src/lib/media';
import { DEFAULTS, saveSetting } from '../src/lib/settings';

const force = process.argv.includes('--force');
const IMAGES = path.resolve('seed/images');

const existing = await db().select({ id: schema.products.id }).from(schema.products).limit(1);
if (existing.length && !force) {
  console.log('Content already exists; nothing to do. Use --force to replace it.');
  process.exit(0);
}
if (force) {
  await db().delete(schema.heroSlides);
  await db().delete(schema.productImages);
  await db().delete(schema.products);
  await db().delete(schema.eventTypes);
  await db().delete(schema.faqs);
  await db().delete(schema.settings);
  await db().delete(schema.media);
}

const PHOTOS: Record<string, string> = {
  'card-rock-wall-festival': 'Two kids climb the rock wall at a summer festival',
  'card-eurobungee-fair': 'A girl jumps high on the Eurobungee as kids line up to watch',
  'card-human-gyroscope': 'Four riders strapped into the red human gyroscope',
  'hero-gyroscope-park': 'A guest laughs mid-spin in the red human gyroscope at a park festival',
  'hero-eurobungee-sunset': 'A girl bounces on the Eurobungee at a sunset fair while her family cheers',
  'hero-rock-wall-church': 'Kids climb the rock wall beside two Eurobungee jumpers at a church gathering',
  'event-school': 'Students climb the rock wall at a school field day',
  'event-church': 'Families watch kids on the Eurobungee beside a church',
  'event-festival': 'Kids take turns on the Eurobungee at a summer festival',
  'event-corporate': 'Colleagues climb the rock wall at a company picnic',
  'event-private-party': 'A boy bounces on the Eurobungee at an elegant garden party',
  'faq-event-planning': 'An MGM Fun team member with a clipboard talks with a guest at a park event',
  'led-screen-night': 'The 17 x 10 ft LED screen on a lit truss stage at an evening garden event',
  'led-screen-day': 'The 17 x 10 ft LED screen on a truss stage with speakers on a sunny lawn',
  'led-screen-stage': 'A large LED screen glowing on a festival stage at sunset',
  'led-screen-install': 'Crew members in hard hats assembling LED screen panels in a ballroom',
  'led-screen-crowd': 'A crowd watches a huge LED screen on a lit truss stage at night',
};

const m: Record<string, Media> = {};
for (const [name, alt] of Object.entries(PHOTOS)) {
  const buf = await fs.readFile(path.join(IMAGES, `${name}.webp`));
  m[name] = await saveUpload(new File([buf], `${name}.webp`, { type: 'image/webp' }), alt);
  console.log('photo', name);
}

const PRODUCTS = [
  {
    slug: 'rock-wall-rental',
    name: 'Rock Wall',
    summary: 'A climbing challenge that brings adventure to your event.',
    tagline: 'Bring a climbing adventure to your next event.',
    description:
      'MGM Fun’s mobile rock wall gives guests a fun challenge and a memorable attraction for school events, church gatherings, festivals, corporate events, and private parties.',
    planTitle: 'Plan your climbing experience',
    planText:
      'Tell us your event date, location, times, and expected attendance. We’ll confirm availability and discuss access, setup space, participant requirements, and your rental quote.',
    icon: 'climb' as const,
    accent: 'yellow' as const,
    card: 'card-rock-wall-festival',
    hero: 'event-school',
  },
  {
    slug: 'eurobungee-rental',
    name: 'Eurobungee',
    summary: 'High-energy jumping fun and a standout attraction for your guests.',
    tagline: 'Take your event to new heights.',
    description:
      'Make jumping part of the celebration with MGM Fun’s Eurobungee. This eye-catching attraction brings energy and excitement to school events, church gatherings, festivals, corporate events, and private parties.',
    planTitle: 'Plan your Eurobungee experience',
    planText:
      'Send your event date, location, times, and expected attendance. We’ll confirm availability and discuss setup space, access, participant requirements, and pricing.',
    icon: 'bungee' as const,
    accent: 'blue' as const,
    card: 'card-eurobungee-fair',
    hero: 'hero-eurobungee-sunset',
  },
  {
    slug: 'human-gyroscope-rental',
    name: 'Human Gyroscope',
    summary: 'A distinctive spinning experience for an unforgettable celebration.',
    tagline: 'Give your guests a whole new spin on fun.',
    description:
      'MGM Fun’s human gyroscope adds a distinctive spinning attraction to your event. It’s an exciting option for festivals, school celebrations, church gatherings, corporate events, and private parties.',
    planTitle: 'Plan your gyroscope experience',
    planText:
      'Share your event date, location, times, and expected attendance. We’ll confirm availability, discuss participant requirements and setup needs, and prepare a quote for your event.',
    icon: 'spin' as const,
    accent: 'orange' as const,
    card: 'card-human-gyroscope',
    hero: 'hero-gyroscope-park',
  },
  {
    slug: 'led-screen-rental',
    name: 'LED Screen',
    summary: 'A 17 x 10 ft LED screen for events, live shows, and outdoor gatherings.',
    tagline: 'Put your event on the big screen.',
    description:
      'Show videos, slideshows, announcements, or a movie on MGM Fun’s 17 x 10 ft LED screen. It makes a striking centerpiece for festivals, school events, church gatherings, corporate events, and private parties, day or night.\n\nPair it with one of our attractions, or rent it on its own for a live show or outdoor movie night.',
    highlights: ['17 x 10 ft LED screen', 'For events, live shows, and outdoor gatherings', 'Videos, slideshows, announcements, or movies'],
    planTitle: 'Plan your LED screen setup',
    planText:
      'Tell us your event date, location, times, and what you’d like to show. We’ll confirm availability and discuss setup space, power, content, and your rental quote.',
    icon: 'screen' as const,
    accent: 'blue' as const,
    card: 'led-screen-night',
    hero: 'led-screen-stage',
    gallery: ['led-screen-crowd', 'led-screen-install', 'led-screen-day'],
  },
];

const productIds: Record<string, number> = {};
for (const [i, p] of PRODUCTS.entries()) {
  const { card, hero, gallery = [], ...fields } = p as typeof p & { gallery?: string[] };
  const [row] = await db()
    .insert(schema.products)
    .values({ ...fields, cardImageId: m[card].id, heroImageId: m[hero].id, sortOrder: i })
    .returning();
  productIds[p.slug] = row.id;
  await db().insert(schema.productImages).values([
    { productId: row.id, mediaId: m[hero].id, sortOrder: 0 },
    { productId: row.id, mediaId: m[card].id, sortOrder: 1 },
    ...gallery.map((g, j) => ({ productId: row.id, mediaId: m[g].id, sortOrder: j + 2 })),
  ]);
  console.log('product', p.name);
}

await db().insert(schema.heroSlides).values([
  { title: 'Human Gyroscope', text: 'A distinctive spinning experience for an unforgettable celebration.', mediaId: m['hero-gyroscope-park'].id, productId: productIds['human-gyroscope-rental'], sortOrder: 0 },
  { title: 'Eurobungee', text: 'High-energy jumping fun and a standout attraction for your guests.', mediaId: m['hero-eurobungee-sunset'].id, productId: productIds['eurobungee-rental'], sortOrder: 1 },
  { title: 'Rock Wall', text: 'A climbing challenge that brings adventure to your event.', mediaId: m['hero-rock-wall-church'].id, productId: productIds['rock-wall-rental'], sortOrder: 2 },
  { title: 'LED Screen', text: 'A 17 x 10 ft LED screen for events, live shows, and outdoor gatherings.', mediaId: m['led-screen-crowd'].id, productId: productIds['led-screen-rental'], sortOrder: 3 },
]);

await db().insert(schema.eventTypes).values([
  { title: 'School Events', text: 'Add interactive excitement to field days, school celebrations, and campus events. Share your attendance and event schedule so we can discuss the best fit.', mediaId: m['event-school'].id, sortOrder: 0 },
  { title: 'Church and Community Gatherings', text: 'Make your next outreach event, family celebration, or community gathering memorable with climbing, jumping, or spinning fun.', mediaId: m['event-church'].id, sortOrder: 1 },
  { title: 'Festivals and Fundraisers', text: 'Choose a standout attraction that gives guests another reason to join the celebration. Tell us about the venue and expected crowd.', mediaId: m['hero-rock-wall-church'].id, sortOrder: 2 },
  { title: 'Corporate Events', text: 'Bring a playful challenge to employee celebrations, company picnics, and team gatherings.', mediaId: m['event-corporate'].id, sortOrder: 3 },
  { title: 'Private Parties', text: 'Make a birthday, reunion, or special celebration an adventure. We’ll discuss whether your location can accommodate the attraction.', mediaId: m['event-private-party'].id, sortOrder: 4 },
]);

const FAQS = [
  ['What can I rent?', 'MGM Fun currently offers a mobile rock wall, Eurobungee, human gyroscope, and a 17 x 10 ft LED screen. Ask about one or a combination for your event.'],
  ['How do I get a quote?', 'Send your event date, location, start and end times, expected attendance, and equipment preferences through our quote form. We’ll follow up with availability and pricing.'],
  ['How much space does each attraction need?', 'Setup and clearance needs vary by equipment and site. Share photos or a site plan so our team can confirm the space and access requirements before you book.'],
  ['Who can participate?', 'Participant requirements vary by attraction. Ask our team about the applicable age, height, weight, and other operating requirements when planning your event.'],
  ['What about delivery, setup, and staffing?', 'Ask us to confirm delivery, setup, operating staff, pickup, and any travel charges in your quote.'],
  ['What happens if the weather changes?', 'Outdoor attractions depend on suitable conditions. Discuss the weather plan and applicable cancellation or rescheduling terms with our team before booking.'],
  ['Is my rental reserved after I request a quote?', 'A quote request is an inquiry. Our team will explain the booking steps and confirm when your rental is reserved.'],
];
await db().insert(schema.faqs).values(FAQS.map(([question, answer], i) => ({ question, answer, sortOrder: i })));

await saveSetting('rentalsPage', { ...DEFAULTS.rentalsPage, heroImageId: m['hero-rock-wall-church'].id });
await saveSetting('eventTypesPage', { ...DEFAULTS.eventTypesPage, heroImageId: m['event-festival'].id });
await saveSetting('aboutPage', { ...DEFAULTS.aboutPage, heroImageId: m['event-church'].id });
await saveSetting('faqPage', { ...DEFAULTS.faqPage, heroImageId: m['faq-event-planning'].id });

console.log('Seed complete');
process.exit(0);
