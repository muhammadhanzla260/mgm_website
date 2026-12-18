import { eq, inArray } from 'drizzle-orm';
import { db, schema } from '../db/client';
import { cached, invalidate } from './cache';
import { draftsOf } from './drafts';
import { isPreview } from './preview';

/** Every editable text block and setting, with the value used until the admin changes it. */
export const DEFAULTS = {
  site: {
    businessName: 'MGM Fun',
    phone: '',
    email: '',
    address: '',
    serviceArea: '',
    signInUrl: 'https://app.renthatch.org/',
    notifyEmail: '',
    footerText:
      'Rock wall, Eurobungee, human gyroscope, and LED screen rentals for school events, church gatherings, festivals, corporate celebrations, and private parties.',
    ticker: [
      'School events',
      'Church gatherings',
      'Festivals and fundraisers',
      'Corporate events',
      'Private parties',
    ],
    eventTypeOptions: [
      'School event',
      'Church or community gathering',
      'Festival or fundraiser',
      'Corporate event',
      'Birthday',
      'Wedding',
      'Private party',
      'Other',
    ],
  },
  home: {
    seoTitle: 'MGM Fun | Rock Wall, Eurobungee, Gyroscope & LED Screen Rentals',
    seoDescription:
      'Rent a mobile rock wall, Eurobungee, human gyroscope, or 17 x 10 ft LED screen for school events, church gatherings, festivals, corporate celebrations, and private parties.',
    eyebrow: 'MGM Fun • Event rentals',
    titleLine1: 'Big thrills.',
    titleLine2: 'Unforgettable events.',
    lead: 'Climb, jump, and spin with our rock wall, Eurobungee, and human gyroscope, and put it all on the big screen with our LED screen. Make your next school event, church gathering, festival, corporate celebration, or private party one to remember.',
    rentalsEyebrow: 'Our rentals',
    rentalsTitle: 'Climb, jump, and spin',
    rentalsLead: 'Ask about one attraction or a combination for your event.',
    eventsEyebrow: 'Event types',
    eventsTitle: 'Fun for every kind of event',
    eventsLead: 'Bring people together with a shared adventure.',
    stepsEyebrow: 'How it works',
    stepsTitle: 'From your idea to event day',
    steps: [
      { title: 'Tell us your plans', text: 'Share your event date, location, start and end times, and expected attendance.' },
      { title: 'Choose your fun', text: 'Pick one attraction or a combination: rock wall, Eurobungee, human gyroscope, LED screen.' },
      { title: 'Confirm the details', text: 'We follow up with availability and pricing, and confirm when your rental is reserved.' },
    ],
    faqEyebrow: 'FAQs',
    faqTitle: 'Start planning your MGM Fun experience',
    faqLead: 'Quick answers before you request a quote.',
  },
  quoteBand: {
    eyebrow: 'Ready when you are',
    title: 'Let’s plan your event',
    text: 'Send your date, location, event times, and expected attendance. We’ll help you choose an attraction and confirm the setup requirements and quote.',
  },
  rentalsPage: {
    seoTitle: 'Event Attraction Rentals | MGM Fun',
    seoDescription: 'Rock wall, Eurobungee, human gyroscope, and LED screen rentals from MGM Fun.',
    eyebrow: 'Rentals',
    title: 'Choose Your Next Adventure',
    lead: 'Rock wall, Eurobungee, human gyroscope, and LED screen rentals from MGM Fun.',
    intro:
      'Bring interactive fun to school events, church gatherings, festivals, corporate events, and private parties. Explore our attractions and ask us about availability for your date.',
    heroImageId: null as number | null,
  },
  eventTypesPage: {
    seoTitle: 'Event Types | MGM Fun',
    seoDescription:
      'Bring people together with a shared adventure: attraction rentals for schools, churches, festivals, companies, and private parties.',
    eyebrow: 'Event types',
    title: 'Fun for Every Kind of Event',
    lead: 'Bring people together with a shared adventure.',
    heroImageId: null as number | null,
  },
  aboutPage: {
    seoTitle: 'About Us | MGM Fun',
    seoDescription:
      'MGM Fun is a party rental company offering interactive attractions and event equipment: a mobile rock wall, Eurobungee, human gyroscope, and LED screen.',
    eyebrow: 'About us',
    title: 'About MGM Fun',
    lead: 'Mechanical Gaming Machines are Fun! Memorable attractions. More reasons to celebrate.',
    body: 'MGM Fun is a party rental company offering a mobile rock wall, Eurobungee, human gyroscope, and a 17 x 10 ft LED screen. We help event organizers bring climbing, jumping, and spinning fun to their celebrations, and put their big moments on the big screen.',
    planTitle: 'Fun for your gathering',
    planText:
      'Planning a school celebration, church event, festival, corporate gathering, or private party? Tell us what you have in mind. We’ll discuss equipment availability, site requirements, and a quote tailored to your event.',
    heroImageId: null as number | null,
  },
  faqPage: {
    seoTitle: 'FAQs | MGM Fun',
    seoDescription:
      'Start planning your MGM Fun experience: answers about rentals, quotes, space, participants, setup, weather, and booking.',
    eyebrow: 'FAQs',
    title: 'Event Rental FAQs',
    lead: 'Start planning your MGM Fun experience.',
    heroImageId: null as number | null,
  },
  contactPage: {
    seoTitle: 'Request a Quote | MGM Fun',
    seoDescription: 'Let’s bring the fun to your next event. Request a rock wall, Eurobungee, human gyroscope, or LED screen rental quote.',
    eyebrow: 'Contact us',
    title: 'Request an Event Rental Quote',
    lead: 'Let’s bring the fun to your next event.',
    intro:
      'Tell us when and where you’re celebrating, how many guests you expect, and which attractions interest you.',
    notice:
      'A quote request is an inquiry, not a booking. We’ll confirm availability, setup requirements, and pricing before anything is reserved.',
    thanksTitle: 'Thanks! We got your request.',
    thanksText: 'We’ll follow up with availability and pricing, usually within one business day.',
  },
};

export type Settings = typeof DEFAULTS;
export type SettingsKey = keyof Settings;

/** Stored values are merged over the defaults, so new fields always have a value. */
export async function getSettings<K extends SettingsKey>(keys: K[]): Promise<Pick<Settings, K>> {
  const rows = await cached(`settings:${keys.join(',')}`, () =>
    db().select().from(schema.settings).where(inArray(schema.settings.key, keys)),
  );
  // In preview, unpublished page-text drafts replace the published values.
  const drafts = isPreview() ? await draftsOf('setting') : null;
  const out = {} as Pick<Settings, K>;
  for (const k of keys) {
    const row = rows.find((r) => r.key === k);
    const value = drafts?.get(k) ?? (row?.value as object) ?? {};
    out[k] = { ...DEFAULTS[k], ...value } as Settings[K];
  }
  return out;
}

export async function getSetting<K extends SettingsKey>(key: K): Promise<Settings[K]> {
  return (await getSettings([key]))[key];
}

export async function saveSetting<K extends SettingsKey>(key: K, value: Settings[K]) {
  await db()
    .insert(schema.settings)
    .values({ key, value, updatedAt: new Date() })
    .onConflictDoUpdate({ target: schema.settings.key, set: { value, updatedAt: new Date() } });
  invalidate();
}

export async function hasSetting(key: SettingsKey) {
  const rows = await db().select({ key: schema.settings.key }).from(schema.settings).where(eq(schema.settings.key, key));
  return rows.length > 0;
}
