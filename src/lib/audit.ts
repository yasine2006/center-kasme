import "server-only";
import { db } from "@/lib/db";
import { logError } from "@/lib/logger";
import type { SessionPayload } from "@/lib/session";

/**
 * Who did what, when. Call after every create / update / delete.
 *
 * The audit entry is auxiliary: a transient write failure must never turn an
 * already-committed business action into an error in the UI (the admin would
 * retry and duplicate it). Failures are logged instead.
 */
export async function audit(
  s: SessionPayload,
  action: "CREATE" | "UPDATE" | "DELETE" | "LOGIN" | "PAYMENT" | "EXPORT",
  entity: string,
  entityId?: number,
  details?: Record<string, unknown>,
) {
  try {
    await db.auditLog.create({
      data: {
        schoolId: s.schoolId,
        userId: s.userId,
        action,
        entity,
        entityId,
        details: details as object | undefined,
      },
    });
  } catch (error) {
    logError("audit.write", error, { action, entity, entityId, userId: s.userId });
  }
}
