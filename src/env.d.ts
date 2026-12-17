/// <reference types="astro/client" />

declare namespace App {
  interface Locals {
    /** Signed-in admin, set by middleware on /admin routes. */
    user: import('./lib/auth').AdminUser | null;
  }
}
