import { describe, expect, it } from 'vitest';
import { hashPassword, passwordProblem, verifyPassword } from '../src/lib/auth';
import { formatDate, formatTime } from '../src/lib/quote-admin';
import { validateQuote, type QuoteInput } from '../src/lib/quotes';
import { clientIp, safeAdminPath } from '../src/lib/request';
import { lines, paragraphs, slugify, slugProblem } from '../src/lib/text';

const quote = (over: Partial<QuoteInput> = {}): QuoteInput => ({
  name: 'Pat', email: 'pat@example.com', phone: '', company: '', eventType: '', eventDate: '', startTime: '', endTime: '',
  address: '', city: '', state: '', zip: '', attendance: '', equipment: [], power: '', surface: '', taxExempt: '',
  details: 'School fair', comments: '', ...over,
});

describe('text helpers', () => {
  it('slugifies names', () => {
    expect(slugify('Rock Wall Rental!')).toBe('rock-wall-rental');
    expect(slugify('  Café  Gyro ')).toBe('cafe-gyro');
  });
  it('rejects bad or reserved slugs', () => {
    expect(slugProblem('')).toBeTruthy();
    expect(slugProblem('Rock Wall')).toBeTruthy();
    expect(slugProblem('admin')).toBeTruthy();
    expect(slugProblem('contactus')).toBeTruthy();
    expect(slugProblem('rock-wall-rental')).toBeNull();
  });
  it('splits paragraphs and lines', () => {
    expect(paragraphs('a\n\n b \n\n\nc')).toEqual(['a', 'b', 'c']);
    expect(lines(' one \n\n two ')).toEqual(['one', 'two']);
  });
});

describe('quote validation', () => {
  it('accepts a minimal valid request', () => {
    expect(validateQuote(quote())).toEqual({});
  });
  it('flags missing and malformed fields', () => {
    const e = validateQuote(quote({ name: '', email: 'nope', phone: '12', details: '', attendance: 'lots' }));
    expect(Object.keys(e).sort()).toEqual(['attendance', 'details', 'email', 'name', 'phone']);
  });
  it('rejects past dates and end before start', () => {
    expect(validateQuote(quote({ eventDate: '2000-01-01' })).eventDate).toBeTruthy();
    expect(validateQuote(quote({ startTime: '14:00', endTime: '13:00' })).endTime).toBeTruthy();
  });
});

describe('auth', () => {
  it('hashes and verifies passwords', async () => {
    const h = await hashPassword('correct horse battery');
    expect(h.startsWith('scrypt$')).toBe(true);
    expect(await verifyPassword('correct horse battery', h)).toBe(true);
    expect(await verifyPassword('wrong', h)).toBe(false);
  });
  it('requires 10+ characters', () => {
    expect(passwordProblem('short')).toBeTruthy();
    expect(passwordProblem('long enough pw')).toBeNull();
  });
});

describe('request helpers', () => {
  it('only redirects inside the admin', () => {
    expect(safeAdminPath('/admin/quotes')).toBe('/admin/quotes');
    expect(safeAdminPath('https://evil.example')).toBe('/admin');
    expect(safeAdminPath('//evil.example')).toBe('/admin');
    expect(safeAdminPath(null)).toBe('/admin');
  });
  it('uses the last forwarded address', () => {
    const r = new Request('http://x/', { headers: { 'x-forwarded-for': '1.1.1.1, 203.0.113.9' } });
    expect(clientIp(r, '127.0.0.1')).toBe('203.0.113.9');
    expect(clientIp(new Request('http://x/'), '127.0.0.1')).toBe('127.0.0.1');
  });
});

describe('quote formatting', () => {
  it('formats dates and times', () => {
    expect(formatDate('2027-06-01')).toBe('Tue, Jun 1, 2027');
    expect(formatTime('14:30')).toBe('2:30 PM');
    expect(formatTime('00:05')).toBe('12:05 AM');
  });
});
