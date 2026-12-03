import { notFound, redirect } from "next/navigation";
import { db } from "@/lib/db";
import type { SessionPayload } from "@/lib/session";

/**
 * A STUDENT session must be linked to exactly one Student profile (admin links it).
 * Unless `allowPasswordChangeRequired` is set, a student who must change their
 * password is sent to the account page first.
 */
export async function requireStudent(
  session: SessionPayload,
  options: { allowPasswordChangeRequired?: boolean } = {},
) {
  const student = await db.student.findFirst({
    where: { userId: session.userId, schoolId: session.schoolId },
  });
  if (!student) notFound();

  if (!options.allowPasswordChangeRequired) {
    const user = await db.user.findUnique({
      where: { id: session.userId },
      select: { mustChangePassword: true },
    });
    if (user?.mustChangePassword) redirect("/student/account?force=1");
  }

  return student;
}
