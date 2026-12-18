import { readPhotoField } from './admin';
import { DEFAULTS, type SettingsKey } from './settings';
import { lines, str } from './text';

export type FieldType = 'text' | 'textarea' | 'lines' | 'photo' | 'steps' | 'email' | 'url';
export type FieldDef = { name: string; label: string; hint?: string; type?: FieldType; rows?: number; required?: boolean };
export type Group = { title: string; help?: string; fields: FieldDef[] };
export type Section = { key: SettingsKey; title: string; description: string; view?: string; groups: Group[] };

const HIGHLIGHT = 'Put *stars* around words to underline them in yellow, like *Adventure*.';
const seo = (page: string): Group => ({
  title: 'Google search',
  help: `How the ${page} page appears in Google results and when the link is shared.`,
  fields: [
    { name: 'seoTitle', label: 'Search title', hint: 'About 50–60 characters.', required: true },
    { name: 'seoDescription', label: 'Search description', hint: 'About 140–160 characters.', type: 'textarea', rows: 3 },
  ],
});
const heroGroup = (photoHint: string): Group => ({
  title: 'Top of the page',
  fields: [
    { name: 'eyebrow', label: 'Small label above the title' },
    { name: 'title', label: 'Title', hint: HIGHLIGHT, required: true },
    { name: 'lead', label: 'Line under the title', type: 'textarea', rows: 2 },
    { name: 'heroImageId', label: 'Photo', hint: photoHint, type: 'photo' },
  ],
});

/** Every editable page, the order shown in the admin, and the fields of each. */
export const SECTIONS: Section[] = [
  {
    key: 'home',
    title: 'Homepage',
    description: 'Headline, section titles and the "How it works" steps. Slides have their own screen.',
    view: '/',
    groups: [
      {
        title: 'Welcome text',
        help: 'Shown over the slider photos.',
        fields: [
          { name: 'eyebrow', label: 'Small label above the headline' },
          { name: 'titleLine1', label: 'Headline, first line', required: true },
          { name: 'titleLine2', label: 'Headline, second line (shown in yellow)' },
          { name: 'lead', label: 'Line under the headline', type: 'textarea', rows: 3 },
        ],
      },
      {
        title: 'Rentals section',
        fields: [
          { name: 'rentalsEyebrow', label: 'Small label' },
          { name: 'rentalsTitle', label: 'Title', hint: HIGHLIGHT },
          { name: 'rentalsLead', label: 'Line under the title' },
        ],
      },
      {
        title: 'Event types section',
        fields: [
          { name: 'eventsEyebrow', label: 'Small label' },
          { name: 'eventsTitle', label: 'Title', hint: HIGHLIGHT },
          { name: 'eventsLead', label: 'Line under the title' },
        ],
      },
      {
        title: 'How it works',
        fields: [
          { name: 'stepsEyebrow', label: 'Small label' },
          { name: 'stepsTitle', label: 'Title', hint: HIGHLIGHT },
          { name: 'steps', label: 'Steps', hint: 'Leave a step empty to remove it.', type: 'steps' },
        ],
      },
      {
        title: 'FAQ section',
        fields: [
          { name: 'faqEyebrow', label: 'Small label' },
          { name: 'faqTitle', label: 'Title', hint: HIGHLIGHT },
          { name: 'faqLead', label: 'Line under the title' },
        ],
      },
      seo('home'),
    ],
  },
  {
    key: 'quoteBand',
    title: 'Quote banner',
    description: 'The blue "Let’s plan your event" box near the bottom of most pages.',
    view: '/',
    groups: [
      {
        title: 'Banner text',
        fields: [
          { name: 'eyebrow', label: 'Small label' },
          { name: 'title', label: 'Title', hint: HIGHLIGHT, required: true },
          { name: 'text', label: 'Text', type: 'textarea', rows: 3 },
        ],
      },
    ],
  },
  {
    key: 'rentalsPage',
    title: 'Rentals page',
    description: 'The page listing every rental.',
    view: '/rentals',
    groups: [
      heroGroup('Large photo at the top of the Rentals page.'),
      { title: 'Introduction', fields: [{ name: 'intro', label: 'Text above the rentals', type: 'textarea', rows: 4 }] },
      seo('Rentals'),
    ],
  },
  {
    key: 'eventTypesPage',
    title: 'Event Types page',
    description: 'Top of the Event Types page. The event list itself has its own screen.',
    view: '/event-types',
    groups: [heroGroup('Large photo at the top of the Event Types page.'), seo('Event Types')],
  },
  {
    key: 'aboutPage',
    title: 'About Us page',
    description: 'Your story and the "Fun for your gathering" box.',
    view: '/about-us',
    groups: [
      heroGroup('Large photo at the top of the About Us page.'),
      { title: 'About text', fields: [{ name: 'body', label: 'Text', hint: 'Leave an empty line between paragraphs.', type: 'textarea', rows: 8 }] },
      {
        title: 'Planning box',
        fields: [
          { name: 'planTitle', label: 'Title' },
          { name: 'planText', label: 'Text', type: 'textarea', rows: 4 },
        ],
      },
      seo('About Us'),
    ],
  },
  {
    key: 'faqPage',
    title: 'FAQs page',
    description: 'Top of the FAQs page. The questions have their own screen.',
    view: '/faqs',
    groups: [heroGroup('Large photo at the top of the FAQs page.'), seo('FAQs')],
  },
  {
    key: 'contactPage',
    title: 'Contact / Quote page',
    description: 'The quote request form page and its thank-you message.',
    view: '/contactus',
    groups: [
      {
        title: 'Top of the page',
        fields: [
          { name: 'eyebrow', label: 'Small label above the title' },
          { name: 'title', label: 'Title', hint: HIGHLIGHT, required: true },
          { name: 'lead', label: 'Line under the title' },
          { name: 'intro', label: 'Text above the form', type: 'textarea', rows: 3 },
          { name: 'notice', label: 'Note beside the form', type: 'textarea', rows: 3 },
        ],
      },
      {
        title: 'After sending',
        help: 'What visitors see after they send the form.',
        fields: [
          { name: 'thanksTitle', label: 'Thank-you title', required: true },
          { name: 'thanksText', label: 'Thank-you text', type: 'textarea', rows: 3 },
        ],
      },
      seo('Contact'),
    ],
  },
];

export const SITE_SECTION: Section = {
  key: 'site',
  title: 'Site settings',
  description: 'Contact details, quote emails and the sign in link.',
  groups: [
    {
      title: 'Business details',
      help: 'Shown in the footer and to Google. Leave a line empty to hide it.',
      fields: [
        { name: 'businessName', label: 'Business name', required: true },
        { name: 'phone', label: 'Phone' },
        { name: 'email', label: 'Public email', type: 'email' },
        { name: 'address', label: 'Address' },
        { name: 'serviceArea', label: 'Service area', hint: 'For example: Greater Los Angeles and Orange County.' },
        { name: 'footerText', label: 'Footer text', type: 'textarea', rows: 3 },
      ],
    },
    {
      title: 'Quote requests',
      fields: [
        {
          name: 'notifyEmail',
          label: 'Send new quote requests to',
          hint: 'Every request is also saved in Quote requests here, even if the email fails.',
          type: 'email',
        },
        {
          name: 'eventTypeOptions',
          label: 'Event type choices on the form',
          hint: 'One per line.',
          type: 'lines',
          rows: 8,
        },
      ],
    },
    {
      title: 'Top of every page',
      fields: [
        {
          name: 'ticker',
          label: 'Scrolling banner words',
          hint: 'One per line. Your rental names are added automatically.',
          type: 'lines',
          rows: 6,
        },
        { name: 'signInUrl', label: 'Sign in link', hint: 'Where the "Sign in" button goes.', type: 'url', required: true },
      ],
    },
  ],
};

export function sectionFor(key: string) {
  return key === 'site' ? SITE_SECTION : SECTIONS.find((s) => s.key === key);
}

export type Step = { title: string; text: string };
export const STEP_ROWS = 4;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/** Reads a section's form. Returns the new value, or field errors. */
export async function readSection(
  section: Section,
  form: FormData,
  current: Record<string, unknown>,
): Promise<{ value: Record<string, unknown>; errors: Record<string, string> }> {
  const value: Record<string, unknown> = { ...DEFAULTS[section.key], ...current };
  const errors: Record<string, string> = {};
  for (const f of section.groups.flatMap((g) => g.fields)) {
    const type = f.type ?? 'text';
    if (type === 'photo') {
      try {
        value[f.name] = await readPhotoField(form, f.name, (current[f.name] as number | null) ?? null);
      } catch (err) {
        errors[f.name] = (err as Error).message;
      }
      continue;
    }
    if (type === 'steps') {
      const steps: Step[] = [];
      for (let i = 0; i < STEP_ROWS; i++) {
        const title = str(form, `steps_${i}_title`, 120);
        const text = str(form, `steps_${i}_text`, 600);
        if (title || text) steps.push({ title, text });
      }
      value[f.name] = steps;
      continue;
    }
    if (type === 'lines') {
      value[f.name] = lines(str(form, f.name, 4000)).map((l) => l.slice(0, 120));
      continue;
    }
    const v = str(form, f.name, type === 'textarea' ? 4000 : 300);
    value[f.name] = v;
    if (f.required && !v) errors[f.name] = 'This can’t be empty.';
    else if (type === 'email' && v && !EMAIL_RE.test(v)) errors[f.name] = 'Enter an email address like name@example.com.';
    else if (type === 'url' && v && !/^https?:\/\/[^\s]+$/.test(v)) errors[f.name] = 'Enter a full link starting with https://';
  }
  return { value, errors };
}

/** Other things shown on each page, which have their own screens. */
export const ALSO: Record<string, { href: string; label: string; what: string }[]> = {
  home: [
    { href: '/admin/slides', label: 'Homepage slides', what: 'Photos and captions at the top' },
    { href: '/admin/products', label: 'Rentals', what: 'Rental cards and their photos' },
    { href: '/admin/events', label: 'Event types', what: 'Event rows and their photos' },
    { href: '/admin/faqs', label: 'FAQs', what: 'Questions near the bottom' },
    { href: '/admin/pages/quoteBand', label: 'Quote banner', what: 'The “Let’s plan your event” box' },
  ],
  rentalsPage: [
    { href: '/admin/products', label: 'Rentals', what: 'Rental cards and their photos' },
    { href: '/admin/pages/quoteBand', label: 'Quote banner', what: 'The box at the bottom' },
  ],
  eventTypesPage: [{ href: '/admin/events', label: 'Event types', what: 'Each event row, its text and photo' }],
  aboutPage: [{ href: '/admin/pages/quoteBand', label: 'Quote banner', what: 'The box at the bottom' }],
  faqPage: [{ href: '/admin/faqs', label: 'FAQs', what: 'The questions and answers' }],
  contactPage: [
    { href: '/admin/products', label: 'Rentals', what: 'The equipment choices on the form' },
    { href: '/admin/settings', label: 'Site settings', what: 'Event type choices, where requests are emailed' },
  ],
  quoteBand: [],
  site: [],
};
