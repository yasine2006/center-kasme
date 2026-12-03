"use server";

import bcrypt from "bcryptjs";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { requireRole } from "@/lib/session";

const schema = z.object({
  email: z.string().trim().toLowerCase().email("Email invalide"),
  current: z.string().min(1, "Mot de passe actuel requis"),
  next: z.string().trim().optional().or(z.literal("")),
  confirm: z.string().trim().optional().or(z.literal("")),
});

export type AccountState = { errors?: Record<string, string[] | undefined>; message?: string };

const MIN_PW = 8;

/** Lets a logged-in student change their own login email and/or password. */
export async function updateStudentAccount(_: AccountState, formData: FormData): Promise<AccountState> {
  const session = await requireRole("STUDENT");
  const parsed = schema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { errors: z.flattenError(parsed.error).fieldErrors };
  const d = parsed.data;

  const next = d.next?.trim() || "";
  if (next) {
    if (next.length < MIN_PW) return { errors: { next: ["8 caractères minimum"] } };
    if (next !== d.confirm) return { errors: { confirm: ["Les mots de passe ne correspondent pas"] } };
  }

  const user = await db.user.findUniqueOrThrow({ where: { id: session.userId } });
  if (!(await bcrypt.compare(d.current, user.password))) {
    return { errors: { current: ["Mot de passe actuel incorrect"] } };
  }

  if (user.mustChangePassword && !next) {
    return { errors: { next: ["Vous devez choisir un nouveau mot de passe."] } };
  }

  if (d.email !== user.email) {
    const clash = await db.user.findFirst({ where: { email: d.email, id: { not: user.id } }, select: { id: true } });
    if (clash) return { errors: { email: ["Cet email est déjà utilisé"] } };
  }

  await db.user.update({
    where: { id: user.id },
    data: {
      email: d.email,
      ...(next ? { password: await bcrypt.hash(next, 10), mustChangePassword: false } : {}),
    },
  });

  await audit(session, "UPDATE", "User", user.id, {
    email: d.email,
    password: next ? "changed" : "unchanged",
  });

  redirect("/student/account?saved=1");
}
