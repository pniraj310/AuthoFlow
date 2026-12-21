// Centralized layout configuration for AuthFlow AI (Section 15.9).
// Uses exact route matching so nested record/detail routes never inherit the footer automatically.
export const FOOTER_VISIBLE_ROUTES: ReadonlySet<string> = new Set([
  // Dashboards
  '/patient/dashboard',
  '/doctor/dashboard',
  '/hospital/dashboard',
  '/reviewer/dashboard',
  '/admin/dashboard',

  // Informational & Support pages
  '/about',
  '/help',
  '/user-guide',
  '/faq',
  '/contact',

  // Legal & Security information pages
  '/privacy-policy',
  '/terms',
  '/security',

  // Additional enabled operational pages
  '/appointments',
  '/admin/integrations'
]);

export function normalizePathname(pathname: string): string {
  const cleaned = (pathname || '/').trim().toLowerCase();
  if (cleaned.length > 1 && cleaned.endsWith('/')) {
    return cleaned.slice(0, -1);
  }
  return cleaned;
}

export function shouldShowFooter(pathname: string): boolean {
  return FOOTER_VISIBLE_ROUTES.has(normalizePathname(pathname));
}
