import { and, eq, gt, sql } from 'drizzle-orm';
import { db, schema } from '../db/client';
import { escapeHtml, mailConfigured, sendMail } from './email';
import { getSetting } from './settings';
import { str } from './text';

export type QuoteInput = {
  name: string;
  email: string;
  phone: string;
  company: string;
  eventType: string;
  eventDate: string;
  startTime: string;
  endTime: string;
  address: string;
  city: string;
  state: string;
  zip: string;
  attendance: string;
  equipment: string[];
  power: string;
  surface: string;
  taxExempt: string;
  details: string;
  comments: string;
};

export type QuoteErrors = Partial<Record<keyof QuoteInput, string>>;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function readQuote(form: FormData, allowedEquipment: string[]): QuoteInput {
  const pick = (name: string, options: string[]) => {
    const v = str(form, name, 40);
    return options.includes(v) ? v : '';
  };
  return {
    name: str(form, 'name', 120),
    email: str(form, 'email', 200),
    phone: str(form, 'phone', 40),
    company: str(form, 'company', 160),
    eventType: str(form, 'eventType', 80),
    eventDate: str(form, 'eventDate', 20),
    startTime: str(form, 'startTime', 10),
    endTime: str(form, 'endTime', 10),
    address: str(form, 'address', 200),
    city: str(form, 'city', 100),
    state: str(form, 'state', 60),
    zip: str(form, 'zip', 20),
    attendance: str(form, 'attendance', 10),
    equipment: form
      .getAll('equipment')
      .map(String)
      .filter((e) => allowedEquipment.includes(e)),
    power: pick('power', ['Yes', 'No', 'Not sure']),
    surface: pick('surface', ['Grass', 'Concrete', 'Asphalt', 'Indoor', 'Not sure']),
    taxExempt: pick('taxExempt', ['Yes', 'No']),
    details: str(form, 'details', 4000),
    comments: str(form, 'comments', 4000),
  };
}

export function validateQuote(q: QuoteInput): QuoteErrors {
  const e: QuoteErrors = {};
  if (!q.name) e.name = 'Enter your name.';
  if (!q.email) e.email = 'Enter your email address.';
  else if (!EMAIL_RE.test(q.email)) e.email = 'Enter an email address like name@example.com.';
  if (q.phone && q.phone.replace(/\D/g, '').length < 7) e.phone = 'Enter a phone number with area code, or leave it blank.';
  if (q.eventDate && !/^\d{4}-\d{2}-\d{2}$/.test(q.eventDate)) e.eventDate = 'Enter the date as month/day/year.';
  else if (q.eventDate) {
    const today = new Date().toISOString().slice(0, 10);
    if (q.eventDate < today) e.eventDate = 'Choose a date that hasn’t passed.';
  }
  if (q.attendance && !/^\d{1,6}$/.test(q.attendance)) e.attendance = 'Enter a number, like 150.';
  if (q.startTime && q.endTime && q.endTime <= q.startTime) e.endTime = 'The end time must be after the start time.';
  if (!q.details) e.details = 'Tell us a little about your event or your questions.';
  return e;
}

/** Simple abuse guard: at most 5 requests per IP every 10 minutes. */
export async function quoteRateLimited(ip: string) {
  const key = `quote:${ip}`;
  const since = new Date(Date.now() - 10 * 60_000);
  const [row] = await db()
    .select({ n: sql<number>`count(*)::int` })
    .from(schema.loginAttempts)
    .where(and(eq(schema.loginAttempts.key, key), gt(schema.loginAttempts.at, since)));
  if ((row?.n ?? 0) >= 5) return true;
  await db().insert(schema.loginAttempts).values({ key });
  return false;
}

export async function saveQuote(q: QuoteInput) {
  const [row] = await db().insert(schema.quotes).values(q).returning();
  try {
    const site = await getSetting('site');
    if (site.notifyEmail && mailConfigured()) {
      await sendMail({
        to: site.notifyEmail,
        replyTo: q.email,
        subject: `New quote request: ${q.name}${q.eventDate ? ` (${q.eventDate})` : ''}`,
        text: quoteText(q, row.id),
        html: quoteHtml(q, row.id),
      });
      await db().update(schema.quotes).set({ emailSent: true }).where(eq(schema.quotes.id, row.id));
    }
  } catch (err) {
    // The request is safely stored; the admin inbox shows it even if the email fails.
    console.error('Quote email failed', err);
  }
  return row;
}

export function quoteRows(q: QuoteInput): [string, string][] {
  const place = [q.address, q.city, q.state, q.zip].filter(Boolean).join(', ');
  const time = [q.startTime, q.endTime].filter(Boolean).join(' to ');
  return [
    ['Name', q.name],
    ['Email', q.email],
    ['Phone', q.phone],
    ['Company', q.company],
    ['Event type', q.eventType],
    ['Event date', q.eventDate],
    ['Time', time],
    ['Location', place],
    ['Expected attendance', q.attendance],
    ['Equipment', q.equipment.join(', ')],
    ['Access to power', q.power],
    ['Setup surface', q.surface],
    ['Tax exempt', q.taxExempt],
    ['Event details / questions', q.details],
    ['Comments', q.comments],
  ];
}

function quoteText(q: QuoteInput, id: number) {
  return (
    quoteRows(q)
      .filter(([, v]) => v)
      .map(([k, v]) => `${k}: ${v}`)
      .join('\n') + `\n\nOpen in admin: https://www.mgmfunusa.com/admin/quotes/${id}\n`
  );
}

function quoteHtml(q: QuoteInput, id: number) {
  const rows = quoteRows(q)
    .filter(([, v]) => v)
    .map(
      ([k, v]) =>
        `<tr><th align="left" style="padding:6px 12px 6px 0;vertical-align:top">${escapeHtml(k)}</th><td style="padding:6px 0;white-space:pre-wrap">${escapeHtml(v)}</td></tr>`,
    )
    .join('');
  return `<div style="font-family:Arial,sans-serif;font-size:15px;color:#0a1630"><h2 style="margin:0 0 12px">New quote request</h2><table>${rows}</table><p><a href="https://www.mgmfunusa.com/admin/quotes/${id}">Open in admin</a></p></div>`;
}
