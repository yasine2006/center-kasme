import "server-only";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { pickStudentEmailDomain } from "@/lib/student-email";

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
 * Builds a unique default login email like `prenom.nom@domaine`.
 *
 * The domain comes from the school's own address, or from an admin account when
 * the school only has a consumer mailbox (Gmail…), with `eleve.local` as the
 * last resort. `STUDENT_EMAIL_DOMAIN` can force a specific domain.
 */
export async function generateStudentEmail(schoolId: number, firstName: string, lastName: string) {
  const [school, admins] = await Promise.all([
    db.school.findUnique({ where: { id: schoolId }, select: { email: true } }),
    db.user.findMany({
      where: { schoolId, role: "ADMIN" },
      orderBy: { id: "asc" },
      take: 5,
      select: { email: true },
    }),
  ]);
  const domain = pickStudentEmailDomain(
    school?.email,
    admins.map((admin) => admin.email),
    process.env.STUDENT_EMAIL_DOMAIN,
  );
  const base = [accountSlug(firstName), accountSlug(lastName)].filter(Boolean).join(".") || "eleve";

  for (let i = 1; i <= 100; i += 1) {
    const local = i === 1 ? base : `${base}${i}`;
    const email = `${local}@${domain}`;
    const clash = await db.user.findUnique({ where: { email }, select: { id: true } });
    if (!clash) return email;
  }

  return `${base}.${Date.now()}@${domain}`;
}

/**
 * Detaches the login account of a student that is being deleted:
 * - the account is deactivated so the credentials can never be used again;
 * - its email is moved to a non-routable placeholder, which frees the real
 *   address for a future registration and prevents it from blocking a new one;
 * - the row is kept (not deleted) so the audit log keeps a valid actor.
 *
 * Must be called inside the same transaction that deletes the Student row.
 * Uses `updateMany` so it stays idempotent (e.g. a retried deletion).
 */
export async function releaseStudentAccount(tx: Prisma.TransactionClient, userId: number | null) {
  if (!userId) return;
  await tx.user.updateMany({
    where: { id: userId },
    data: {
      active: false,
      email: `deleted+${userId}@deleted.invalid`,
      mustChangePassword: false,
    },
  });
  await tx.notification.deleteMany({ where: { userId } });
}
