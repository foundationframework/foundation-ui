// The language cookie: one choice of one person, shared by every product of the family.

/**
 * The cookie domain that every product of the family shares, or null where a cookie stays on its own host.
 *
 * The language is one choice of one person, not one per product: a person who switches the Console to English and
 * opens the AI Platform expects English there. `console.ottili.one`, `ai.ottili.one` and `platform.ottili.one` share
 * `.ottili.one`; a development host (`localhost`, an address) keeps a host-only cookie.
 */
export function sharedCookieDomain(hostname: string): string | null {
  return /(^|\.)ottili\.one$/i.test(hostname) ? '.ottili.one' : null;
}

/** The `Set-Cookie`-style text of the language cookie for a host (exported so every product writes it the same way). */
export function languageCookie(locale: string, hostname: string): string {
  const domain = sharedCookieDomain(hostname);
  return `ottili_locale=${locale}; Path=/; Max-Age=31536000; SameSite=Lax${domain === null ? '' : `; Domain=${domain}`}${hostname === 'localhost' || /^[\d.]+$/.test(hostname) ? '' : '; Secure'}`;
}
