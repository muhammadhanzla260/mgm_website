import { AsyncLocalStorage } from 'node:async_hooks';

/**
 * Preview mode: the request sees unpublished drafts. Set by middleware for every admin
 * request, and for public pages opened with ?preview=1 by a signed-in admin.
 */
const store = new AsyncLocalStorage<boolean>();

export function runWithPreview<T>(on: boolean, fn: () => T): T {
  return store.run(on, fn);
}

export function isPreview() {
  return store.getStore() === true;
}
