/**
 * Consumer mailbox providers: a school that signs in with one of these must not
 * hand out student logins on the same domain (they would look like real Gmail
 * addresses and collide with strangers' mailboxes).
 */
const FREE_EMAIL_DOMAINS = new Set([
  "gmail.com",
  "googlemail.com",
  "yahoo.com",
  "yahoo.fr",
  "yahoo.co.uk",
  "yahoo.es",
  "yahoo.de",
  "hotmail.com",
  "hotmail.fr",
  "hotmail.co.uk",
  "hotmail.es",
  "hotmail.de",
  "outlook.com",
  "outlook.fr",
  "outlook.es",
  "outlook.de",
  "live.com",
  "live.fr",
  "live.co.uk",
  "live.es",
  "live.de",
  "msn.com",
  "icloud.com",
  "me.com",
  "mac.com",
  "aol.com",
  "proton.me",
  "protonmail.com",
  "pm.me",
  "gmx.com",
  "gmx.net",
  "gmx.fr",
  "gmx.de",
  "mail.com",
  "mail.ru",
  "yandex.com",
  "yandex.ru",
  "zoho.com",
  "laposte.net",
  "orange.fr",
  "wanadoo.fr",
  "free.fr",
  "sfr.fr",
  "bbox.fr",
]);

/** Normalizes a bare domain ("Centerkasme.MA " -> "centerkasme.ma"), or null. */
export function normalizeDomain(value: string | null | undefined): string | null {
  const domain = value
    ?.trim()
    .toLowerCase()
    .replace(/^\.+|\.+$/g, "");
  if (!domain || !domain.includes(".") || /[\s@]/.test(domain)) return null;
  return domain;
}

/** Extracts the domain of an email address, or null when it is not usable. */
export function emailDomain(email: string | null | undefined): string | null {
  if (!email || !email.includes("@")) return null;
  return normalizeDomain(email.slice(email.lastIndexOf("@") + 1));
}

/**
 * Picks the domain used for generated student logins.
 *
 * Priority: explicit `STUDENT_EMAIL_DOMAIN` override → the school's own
 * domain → the domain of one of its admin accounts (custom domains only) →
 * `eleve.local`. Consumer mailboxes (Gmail, Yahoo…) are never used, so a
 * school that signs in with `contact@gmail.com` still gets
 * `prenom.nom@centerkasme.ma` thanks to its admin account.
 */
export function pickStudentEmailDomain(
  schoolEmail: string | null | undefined,
  staffEmails: (string | null | undefined)[] = [],
  override: string | null | undefined = null,
): string {
  const explicit = normalizeDomain(override);
  if (explicit) return explicit;

  for (const email of [schoolEmail, ...staffEmails]) {
    const domain = emailDomain(email);
    if (domain && !FREE_EMAIL_DOMAINS.has(domain)) return domain;
  }

  return "eleve.local";
}
