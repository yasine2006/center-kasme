import "server-only";
import { db } from "@/lib/db";

/** "Élodie Nkosi" → "elodie.nkosi" (ASCII, lowercase, safe for an email local part). */
export function accountSlug(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ".")
    .replace(/^\.+|\.+$/g, "")
    .replace(/\.{2,}/g, ".");
}

/**
 * Simple, predictable default password shown to the admin and changeable by the
 * student afterwards. Example: "Yassine" → "yassine1234" (always 8+ chars).
 */
export function defaultStudentPassword(firstName: string) {
  const base = accountSlug(firstName).replace(/\./g, "") || "eleve";
  return `${base.padEnd(4, "0")}1234`;
}

/**
 * Builds a unique default login email like `prenom.nom@domaine`, using the
 * school email domain when available (fallback: `eleve.local`).
 */
export async function generateStudentEmail(schoolId: number, firstName: string, lastName: string) {
  const school = await db.school.findUnique({ where: { id: schoolId }, select: { email: true } });
  const domain = school?.email?.split("@")[1]?.trim().toLowerCase() || "eleve.local";
  const base = [accountSlug(firstName), accountSlug(lastName)].filter(Boolean).join(".") || "eleve";

  for (let i = 1; i <= 100; i += 1) {
    const local = i === 1 ? base : `${base}${i}`;
    const email = `${local}@${domain}`;
    const clash = await db.user.findUnique({ where: { email }, select: { id: true } });
    if (!clash) return email;
  }

  return `${base}.${Date.now()}@${domain}`;
}
