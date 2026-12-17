/**
 * The visitor's IP. On Namecheap the app runs behind Apache/Passenger, which appends the
 * real client address as the last X-Forwarded-For entry; earlier entries can be forged.
 */
export function clientIp(request: Request, clientAddress: string | undefined) {
  const fwd = request.headers.get('x-forwarded-for');
  const last = fwd?.split(',').pop()?.trim();
  return last || clientAddress || 'unknown';
}

/** Only allow redirects to admin pages on this site. */
export function safeAdminPath(next: string | null) {
  if (!next || !next.startsWith('/admin') || next.startsWith('//') || next.includes('\\')) return '/admin';
  return next;
}
