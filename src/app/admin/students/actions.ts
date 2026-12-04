"use server";

import bcrypt from "bcryptjs";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { logError } from "@/lib/logger";
import { requireRole } from "@/lib/session";
import { canForceDeleteStudent } from "@/lib/collection";
import { filterPurgeCandidates, getPurgeCandidates, type PurgeFilter } from "@/lib/purge";
import { defaultStudentPassword, generateStudentEmail, releaseStudentAccount } from "@/lib/student-account";

const optional = z.string().trim().optional();

const schema = z.object({
  firstName: z.string().trim().min(1, "Prénom requis"),
  lastName: z.string().trim().min(1, "Nom requis"),
  status: z.enum(["ACTIVE", "PENDING", "INACTIVE"]).default("ACTIVE"),
  photo: z.string().trim().url("URL invalide").optional().or(z.literal("")),
  parentName: optional,
  parentPhone: optional,
  parentEmail: z.string().trim().email("Email invalide").optional().or(z.literal("")),
  accountEmail: z.string().trim().toLowerCase().email("Email invalide").optional().or(z.literal("")),
  accountPassword: optional,
});

export type StudentFormState = { errors?: Record<string, string[] | undefined>; message?: string };

const clean = (v?: string) => (v ? v : null);
const MIN_PW = 8;

/**
 * Creates or updates the STUDENT login account for a student.
 * - email empty → no account change (account is never unlinked here)
 * - new account → password required
 * - existing account → password optional (blank = keep)
 */
async function syncAccount(schoolId: number, name: string, currentUserId: number | null, email: string | null, password: string | null) {
  if (!email) return { userId: currentUserId };

  if (currentUserId) {
    const clash = await db.user.findFirst({ where: { email, id: { not: currentUserId } } });
    if (clash) return { error: { accountEmail: ["Cet email est déjà utilisé"] } };
    await db.user.update({
      where: { id: currentUserId },
      data: {
        name,
        email,
        ...(password ? { password: await bcrypt.hash(password, 10), mustChangePassword: true } : {}),
      },
    });
    return { userId: currentUserId };
  }

  if (!password || password.length < MIN_PW) return { error: { accountPassword: ["8 caractères minimum"] } };
  if (await db.user.findUnique({ where: { email } })) return { error: { accountEmail: ["Cet email est déjà utilisé"] } };
  const user = await db.user.create({
    data: {
      schoolId,
      name,
      email,
      role: "STUDENT",
      password: await bcrypt.hash(password, 10),
      mustChangePassword: true,
    },
  });
  return { userId: user.id };
}

export async function createStudent(_: StudentFormState, formData: FormData): Promise<StudentFormState> {
  const session = await requireRole("ADMIN");
  const parsed = schema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { errors: z.flattenError(parsed.error).fieldErrors };
  const d = parsed.data;

  // Every new student gets an account. If the admin leaves the account fields
  // empty, we generate a default email and a simple password (prénom + 1234).
  const emailGenerated = !d.accountEmail;
  const passwordGenerated = !d.accountPassword?.trim();
  const accountEmail = clean(d.accountEmail) ?? (await generateStudentEmail(session.schoolId, d.firstName, d.lastName));
  const accountPassword = d.accountPassword?.trim() || defaultStudentPassword(d.firstName);
  const fullName = `${d.firstName} ${d.lastName}`;

  const account = await syncAccount(session.schoolId, fullName, null, accountEmail, accountPassword);
  if (account.error) return { errors: account.error };

  const student = await db.student.create({
    data: {
      schoolId: session.schoolId,
      userId: account.userId,
      firstName: d.firstName,
      lastName: d.lastName,
      status: d.status,
      photo: clean(d.photo),
      parentName: clean(d.parentName),
      parentPhone: clean(d.parentPhone),
      parentEmail: clean(d.parentEmail),
    },
  });

  await audit(session, "CREATE", "Student", student.id, {
    name: fullName,
    account: !!account.userId,
    emailGenerated,
    passwordGenerated,
  });
  revalidatePath("/admin", "layout");
  redirect(`/admin/students/${student.id}?created=1${passwordGenerated ? "&generated=1" : ""}`);
}

export async function updateStudent(id: number, _: StudentFormState, formData: FormData): Promise<StudentFormState> {
  const session = await requireRole("ADMIN");
  const parsed = schema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { errors: z.flattenError(parsed.error).fieldErrors };
  const d = parsed.data;

  const student = await db.student.findFirst({ where: { id, schoolId: session.schoolId } });
  if (!student) return { message: "Élève introuvable." };

  const account = await syncAccount(session.schoolId, `${d.firstName} ${d.lastName}`, student.userId, clean(d.accountEmail), d.accountPassword?.trim() || null);
  if (account.error) return { errors: account.error };

  await db.student.update({
    where: { id },
    data: {
      userId: account.userId,
      firstName: d.firstName,
      lastName: d.lastName,
      status: d.status,
      photo: clean(d.photo),
      parentName: clean(d.parentName),
      parentPhone: clean(d.parentPhone),
      parentEmail: clean(d.parentEmail),
    },
  });

  await audit(session, "UPDATE", "Student", id, { name: `${d.firstName} ${d.lastName}` });
  revalidatePath("/admin", "layout");
  redirect(`/admin/students/${id}`);
}

export async function forceDeleteStudent(id: number, confirmation: string, redirectTo?: string) {
  const session = await requireRole("ADMIN");
  const student = await db.student.findFirst({ where: { id, schoolId: session.schoolId } });
  if (!student) return { ok: false as const, message: "Élève introuvable." };
  const typed = confirmation.trim().toUpperCase();
  const firstLast = `${student.firstName} ${student.lastName}`.toUpperCase();
  const lastFirst = `${student.lastName} ${student.firstName}`.toUpperCase();
  if (typed !== firstLast && typed !== lastFirst) {
    return { ok: false as const, message: "Confirmation invalide." };
  }

  const check = await canForceDeleteStudent(id, session.schoolId);
  if (!check.ok) return { ok: false as const, message: check.reason };

  try {
    await db.$transaction(async (tx) => {
      await releaseStudentAccount(tx, student.userId);
      await tx.attendance.deleteMany({ where: { studentId: id } });
      await tx.payment.deleteMany({ where: { invoice: { studentId: id } } });
      await tx.invoiceLine.deleteMany({ where: { invoice: { studentId: id } } });
      await tx.invoice.deleteMany({ where: { studentId: id } });
      await tx.enrollment.deleteMany({ where: { studentId: id } });
      await tx.student.delete({ where: { id } });
    });
  } catch (error) {
    logError("admin.students.forceDelete", error, { studentId: id });
    return { ok: false as const, message: "Suppression impossible : réessayez dans un instant." };
  }

  await audit(session, "DELETE", "Student", id, {
    name: `${student.firstName} ${student.lastName}`,
    reason: "UNPAID_OVER_30_DAYS",
    maxDaysLate: check.maxDaysLate,
    unpaid: check.unpaid,
  });
  revalidatePath("/admin", "layout");
  revalidatePath("/admin/students/purge");
  redirect(redirectTo === "/admin/students/purge" ? redirectTo : "/admin/students");
}

const BULK_CONFIRMATION = "SUPPRIMER TOUT";

/**
 * Supprime en une fois tous les élèves éligibles de la liste des impayés +31j.
 * La confirmation doit être tapée exactement, et chaque élève est revérifié
 * avant suppression (aucune suppression si le retard est repassé sous 31j).
 */
export async function forceDeleteAllStudents(confirmation: string, filter: PurgeFilter) {
  const session = await requireRole("ADMIN");
  if (confirmation.trim().toUpperCase() !== BULK_CONFIRMATION) {
    return { ok: false as const, message: `Tapez « ${BULK_CONFIRMATION} » pour confirmer.` };
  }

  const candidates = filterPurgeCandidates(await getPurgeCandidates(session.schoolId), filter);
  if (!candidates.length) {
    return { ok: false as const, message: "Aucun élève à supprimer avec ce filtre." };
  }

  let deleted = 0;
  let skipped = 0;

  for (const candidate of candidates) {
    const check = await canForceDeleteStudent(candidate.id, session.schoolId);
    if (!check.ok) {
      skipped += 1;
      continue;
    }

    const student = await db.student.findFirst({ where: { id: candidate.id, schoolId: session.schoolId } });
    if (!student) {
      skipped += 1;
      continue;
    }

    try {
      await db.$transaction(async (tx) => {
        await releaseStudentAccount(tx, student.userId);
        await tx.attendance.deleteMany({ where: { studentId: student.id } });
        await tx.payment.deleteMany({ where: { invoice: { studentId: student.id } } });
        await tx.invoiceLine.deleteMany({ where: { invoice: { studentId: student.id } } });
        await tx.invoice.deleteMany({ where: { studentId: student.id } });
        await tx.enrollment.deleteMany({ where: { studentId: student.id } });
        await tx.student.delete({ where: { id: student.id } });
      });
    } catch (error) {
      logError("admin.students.bulkPurge", error, { studentId: student.id });
      skipped += 1;
      continue;
    }

    await audit(session, "DELETE", "Student", student.id, {
      name: `${student.firstName} ${student.lastName}`,
      reason: "BULK_DELETE_UNPAID_OVER_30_DAYS",
      maxDaysLate: check.maxDaysLate,
      unpaid: check.unpaid,
    });
    deleted += 1;
  }

  revalidatePath("/admin", "layout");
  revalidatePath("/admin/students");
  revalidatePath("/admin/students/purge");

  return { ok: true as const, deleted, skipped };
}

export async function deleteStudent(id: number) {
  const session = await requireRole("ADMIN");
  const student = await db.student.findFirst({ where: { id, schoolId: session.schoolId } });
  if (!student) return;

  try {
    await db.$transaction(async (tx) => {
      await releaseStudentAccount(tx, student.userId);
      await tx.student.delete({ where: { id } });
    });
  } catch (error) {
    logError("admin.students.delete", error, { studentId: id });
    return;
  }
  await audit(session, "DELETE", "Student", id, { name: `${student.firstName} ${student.lastName}` });
  revalidatePath("/admin", "layout");
}
