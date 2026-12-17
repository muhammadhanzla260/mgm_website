import type { QuoteStatus } from '../db/schema';

export const STATUSES: QuoteStatus[] = ['new', 'contacted', 'booked', 'closed'];

export const STATUS_LABEL: Record<QuoteStatus, string> = {
  new: 'New',
  contacted: 'Contacted',
  booked: 'Booked',
  closed: 'Closed',
};

export const STATUS_HELP: Record<QuoteStatus, string> = {
  new: 'Not answered yet',
  contacted: 'You replied or called',
  booked: 'The event is confirmed',
  closed: 'Not going ahead, or finished',
};

/** "2027-03-14" → "Sun, Mar 14, 2027". Leaves other text as is. */
export function formatDate(iso: string) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return iso;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
}

export function formatWhen(d: Date) {
  return d.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZone: process.env.SITE_TIMEZONE || 'America/Chicago',
    timeZoneName: 'short',
  });
}

/** "14:30" → "2:30 PM". */
export function formatTime(t: string) {
  const m = /^(\d{2}):(\d{2})$/.exec(t);
  if (!m) return t;
  const h = +m[1];
  return `${h % 12 || 12}:${m[2]} ${h < 12 ? 'AM' : 'PM'}`;
}
