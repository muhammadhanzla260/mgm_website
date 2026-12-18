import { sql } from 'drizzle-orm';
import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

const timestamps = {
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
};

/** Admin accounts. Passwords are scrypt hashes, never stored in plain text. */
export const users = pgTable(
  'users',
  {
    id: serial('id').primaryKey(),
    email: text('email').notNull(),
    name: text('name').notNull(),
    passwordHash: text('password_hash').notNull(),
    lastLoginAt: timestamp('last_login_at', { withTimezone: true }),
    ...timestamps,
  },
  (t) => [uniqueIndex('users_email_unique').on(sql`lower(${t.email})`)],
);

/** Login sessions. Only a SHA-256 of the cookie token is stored. */
export const sessions = pgTable(
  'sessions',
  {
    id: text('id').primaryKey(),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('sessions_user_idx').on(t.userId)],
);

/** Failed login attempts, for rate limiting by email and by IP. */
export const loginAttempts = pgTable(
  'login_attempts',
  {
    id: serial('id').primaryKey(),
    key: text('key').notNull(),
    at: timestamp('at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('login_attempts_key_at_idx').on(t.key, t.at)],
);

/**
 * Uploaded photos. The file on disk is stored once per width as WebP:
 * <UPLOAD_DIR>/<key>-<width>.webp. `widths` lists the sizes that exist.
 */
export const media = pgTable('media', {
  id: serial('id').primaryKey(),
  key: text('key').notNull().unique(),
  /** Rent Hatch file id when the photo was synced from Rent Hatch. */
  rhFileId: text('rh_file_id').unique(),
  originalName: text('original_name').notNull(),
  alt: text('alt').notNull().default(''),
  width: integer('width').notNull(),
  height: integer('height').notNull(),
  widths: jsonb('widths').$type<number[]>().notNull(),
  ...timestamps,
});

export type Accent = 'blue' | 'yellow' | 'orange';
export type ProductIcon = 'climb' | 'bungee' | 'spin' | 'screen' | 'star';

/** Rental attractions. Each has its own page at /<slug>. */
export const products = pgTable('products', {
  id: serial('id').primaryKey(),
  slug: text('slug').notNull().unique(),
  /** Rent Hatch product id when the product was synced from Rent Hatch. */
  rhProductId: text('rh_product_id').unique(),
  name: text('name').notNull(),
  /** One line, shown on cards. */
  summary: text('summary').notNull().default(''),
  /** Hero line on the product page. */
  tagline: text('tagline').notNull().default(''),
  /** Main description. Blank lines separate paragraphs. */
  description: text('description').notNull().default(''),
  planTitle: text('plan_title').notNull().default(''),
  planText: text('plan_text').notNull().default(''),
  highlights: jsonb('highlights').$type<string[]>().notNull().default([]),
  icon: text('icon').$type<ProductIcon>().notNull().default('star'),
  accent: text('accent').$type<Accent>().notNull().default('blue'),
  /** Photo for cards; falls back to the first gallery photo. */
  cardImageId: integer('card_image_id').references(() => media.id, { onDelete: 'set null' }),
  /** Photo for the top of the product page; falls back to the first gallery photo. */
  heroImageId: integer('hero_image_id').references(() => media.id, { onDelete: 'set null' }),
  seoTitle: text('seo_title').notNull().default(''),
  seoDescription: text('seo_description').notNull().default(''),
  published: boolean('published').notNull().default(true),
  /** False until first published from the admin; such rows only show in preview. */
  live: boolean('live').notNull().default(true),
  sortOrder: integer('sort_order').notNull().default(0),
  ...timestamps,
});

export const productImages = pgTable(
  'product_images',
  {
    id: serial('id').primaryKey(),
    productId: integer('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'cascade' }),
    mediaId: integer('media_id')
      .notNull()
      .references(() => media.id, { onDelete: 'cascade' }),
    sortOrder: integer('sort_order').notNull().default(0),
  },
  (t) => [index('product_images_product_idx').on(t.productId, t.sortOrder)],
);

/** Homepage slider. */
export const heroSlides = pgTable('hero_slides', {
  id: serial('id').primaryKey(),
  mediaId: integer('media_id').references(() => media.id, { onDelete: 'set null' }),
  title: text('title').notNull(),
  text: text('text').notNull().default(''),
  productId: integer('product_id').references(() => products.id, { onDelete: 'set null' }),
  /** False until first published from the admin; such rows only show in preview. */
  live: boolean('live').notNull().default(true),
  sortOrder: integer('sort_order').notNull().default(0),
  ...timestamps,
});

export const eventTypes = pgTable('event_types', {
  id: serial('id').primaryKey(),
  title: text('title').notNull(),
  text: text('text').notNull().default(''),
  mediaId: integer('media_id').references(() => media.id, { onDelete: 'set null' }),
  /** False until first published from the admin; such rows only show in preview. */
  live: boolean('live').notNull().default(true),
  sortOrder: integer('sort_order').notNull().default(0),
  ...timestamps,
});

export const faqs = pgTable('faqs', {
  id: serial('id').primaryKey(),
  question: text('question').notNull(),
  answer: text('answer').notNull(),
  published: boolean('published').notNull().default(true),
  /** False until first published from the admin; such rows only show in preview. */
  live: boolean('live').notNull().default(true),
  sortOrder: integer('sort_order').notNull().default(0),
  ...timestamps,
});

/**
 * Unpublished admin edits, one row per item: key is "<kind>:<id>" (product, slide, event, faq,
 * setting). Visitors never see them; signed-in admins see them in preview until published.
 */
export const drafts = pgTable('drafts', {
  key: text('key').primaryKey(),
  data: jsonb('data').notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

/** Page text and site settings, one JSON value per key (see src/lib/settings.ts). */
export const settings = pgTable('settings', {
  key: text('key').primaryKey(),
  value: jsonb('value').notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export type QuoteStatus = 'new' | 'contacted' | 'booked' | 'closed';

/** Quote requests from the website form. */
export const quotes = pgTable(
  'quotes',
  {
    id: serial('id').primaryKey(),
    name: text('name').notNull(),
    email: text('email').notNull(),
    phone: text('phone').notNull().default(''),
    company: text('company').notNull().default(''),
    eventType: text('event_type').notNull().default(''),
    eventDate: text('event_date').notNull().default(''),
    startTime: text('start_time').notNull().default(''),
    endTime: text('end_time').notNull().default(''),
    address: text('address').notNull().default(''),
    city: text('city').notNull().default(''),
    state: text('state').notNull().default(''),
    zip: text('zip').notNull().default(''),
    attendance: text('attendance').notNull().default(''),
    /** Product names at the time of the request (kept even if a product is renamed later). */
    equipment: jsonb('equipment').$type<string[]>().notNull().default([]),
    power: text('power').notNull().default(''),
    surface: text('surface').notNull().default(''),
    taxExempt: text('tax_exempt').notNull().default(''),
    details: text('details').notNull().default(''),
    comments: text('comments').notNull().default(''),
    status: text('status').$type<QuoteStatus>().notNull().default('new'),
    adminNotes: text('admin_notes').notNull().default(''),
    emailSent: boolean('email_sent').notNull().default(false),
    ...timestamps,
  },
  (t) => [index('quotes_created_idx').on(t.createdAt)],
);
