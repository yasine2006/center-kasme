import "server-only";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { invoiceTotals } from "@/lib/fees";
import { addMonthsClamped, monthKey, monthStart } from "@/lib/invoicing";
import { enrollmentAnchor, monthlyDueDate } from "@/lib/late-days";
import { logError, logInfo } from "@/lib/logger";
import { MAX_REMINDER_MONTHS } from "@/lib/reminders";
import { sendWhatsAppTemplate, whatsappMode } from "@/lib/whatsapp";
import {
  isReminderDue,
  normalizeWhatsAppPhone,
  reminderTemplateParams,
  reminderTemplatePreview,
  WHATSAPP_REMINDER_ACTION,
  WHATSAPP_REMINDER_CLAIM_ACTION,
  WHATSAPP_REMINDER_FAILED_ACTION,
} from "@/lib/whatsapp-message";

export type WhatsAppReminderSummary = {
  candidates: number;
  sent: number;
  dryRun: number;
  failed: number;
  skipped: number;
};

/** One invoice that must receive its monthly WhatsApp reminder. */
export type DueReminder = {
  invoiceId: number;
  studentId: number;
  userId: number | null;
  phone: string;
  params: string[];
  preview: string;
  month: string;
  remaining: number;
};

const DEFAULT_CATCHUP_DAYS = 1;
const CONCURRENCY = 6;

function catchupDays(): number {
  const raw = Number.parseInt(process.env.WHATSAPP_CATCHUP_DAYS ?? "", 10);
  return Number.isFinite(raw) && raw >= 0 ? raw : DEFAULT_CATCHUP_DAYS;
}

/**
 * Invoices whose monthly due date is reached and that never received their
 * WhatsApp reminder.
 *
 * `excludeClaimsSince` is used by the local Python agent: an invoice claimed by
 * a recent (unfinished) agent run is skipped so two runs cannot send twice.
 */
export async function collectDueReminders(
  schoolId: number,
  now = new Date(),
  options: { excludeClaimsSince?: Date } = {},
): Promise<{ candidates: DueReminder[]; skipped: number }> {
  const thisMonth = monthStart(now);
  const windowStart = addMonthsClamped(thisMonth, -(MAX_REMINDER_MONTHS - 1));

  const invoices = await db.invoice.findMany({
    where: {
      student: { schoolId, archived: false, status: "ACTIVE", parentPhone: { not: null } },
      month: { gte: windowStart, lte: thisMonth },
    },
    select: {
      id: true,
      month: true,
      periodStart: true,
      periodEnd: true,
      lines: { select: { amount: true } },
      payments: { select: { amount: true } },
      student: {
        select: {
          id: true,
          firstName: true,
          lastName: true,
          parentPhone: true,
          userId: true,
          enrollments: { select: { startedAt: true } },
        },
      },
    },
    orderBy: { month: "asc" },
  });
  if (!invoices.length) return { candidates: [], skipped: 0 };

  const invoiceIds = invoices.map((invoice) => invoice.id);
  const blocked = new Set<number>();

  const sentLogs = await db.auditLog.findMany({
    where: {
      schoolId,
      action: WHATSAPP_REMINDER_ACTION,
      entity: "Invoice",
      entityId: { in: invoiceIds },
    },
    select: { entityId: true },
  });
  for (const log of sentLogs) if (log.entityId !== null) blocked.add(log.entityId);

  if (options.excludeClaimsSince) {
    const claims = await db.auditLog.findMany({
      where: {
        schoolId,
        action: WHATSAPP_REMINDER_CLAIM_ACTION,
        entity: "Invoice",
        entityId: { in: invoiceIds },
        createdAt: { gte: options.excludeClaimsSince },
      },
      select: { entityId: true },
    });
    for (const claim of claims) if (claim.entityId !== null) blocked.add(claim.entityId);
  }

  const maxLate = catchupDays();
  let skipped = 0;
  const candidates: DueReminder[] = [];

  for (const invoice of invoices) {
    const totals = invoiceTotals(invoice);
    if (totals.remaining <= 0) {
      skipped += 1;
      continue;
    }
    if (blocked.has(invoice.id)) {
      skipped += 1;
      continue;
    }

    const anchor = enrollmentAnchor(invoice.student.enrollments) ?? invoice.periodStart;
    const dueDate = monthlyDueDate(anchor, invoice.month);
    if (!isReminderDue(dueDate, now, maxLate)) {
      skipped += 1;
      continue;
    }

    const phone = normalizeWhatsAppPhone(invoice.student.parentPhone);
    if (!phone) {
      skipped += 1;
      continue;
    }

    const params = reminderTemplateParams({
      firstName: invoice.student.firstName,
      lastName: invoice.student.lastName,
      periodStart: invoice.periodStart,
      periodEnd: invoice.periodEnd,
      remaining: totals.remaining,
    });

    candidates.push({
      invoiceId: invoice.id,
      studentId: invoice.student.id,
      userId: invoice.student.userId,
      phone,
      params,
      preview: reminderTemplatePreview(params),
      month: monthKey(invoice.month),
      remaining: totals.remaining,
    });
  }

  return { candidates, skipped };
}

/**
 * Automatic WhatsApp reminder sent on the monthly due date (with a small
 * catch-up window). One message per invoice, ever.
 *
 * Idempotence is tracked with the `WHATSAPP_REMINDER` audit log; dry-runs are
 * never recorded as sent so switching to live does not skip future due dates.
 */
export async function sendDueDateWhatsAppReminders(
  schoolId: number,
  now = new Date(),
): Promise<WhatsAppReminderSummary> {
  const empty: WhatsAppReminderSummary = { candidates: 0, sent: 0, dryRun: 0, failed: 0, skipped: 0 };
  if (whatsappMode() === "off") return empty;

  const { candidates, skipped } = await collectDueReminders(schoolId, now);

  const summary: WhatsAppReminderSummary = { ...empty, candidates: candidates.length, skipped };
  if (!candidates.length) return summary;

  const actor = await db.user.findFirst({
    where: { schoolId },
    orderBy: { id: "asc" },
    select: { id: true },
  });
  if (!actor) {
    logError("whatsapp.reminders", new Error("no user found for audit log"), { schoolId });
    return { ...summary, failed: candidates.length };
  }
  const actorId = actor.id;

  const sentLogs: Prisma.AuditLogCreateManyInput[] = [];
  const failedLogs: Prisma.AuditLogCreateManyInput[] = [];
  const notifications: Prisma.NotificationCreateManyInput[] = [];
  let cursor = 0;

  async function worker() {
    for (;;) {
      const index = cursor;
      cursor += 1;
      const candidate = candidates[index];
      if (!candidate) return;

      const outcome = await sendWhatsAppTemplate({ to: candidate.phone, params: candidate.params });
      if (outcome.status === "sent") {
        summary.sent += 1;
        sentLogs.push({
          schoolId,
          userId: actorId,
          action: WHATSAPP_REMINDER_ACTION,
          entity: "Invoice",
          entityId: candidate.invoiceId,
          details: {
            studentId: candidate.studentId,
            month: candidate.month,
            remaining: candidate.remaining,
            messageId: outcome.messageId,
            channel: "whatsapp",
          },
        });
        if (candidate.userId) {
          notifications.push({
            userId: candidate.userId,
            channel: "WHATSAPP",
            title: "Rappel de paiement",
            body: candidate.preview,
            sentAt: now,
          });
        }
      } else if (outcome.status === "dry-run") {
        summary.dryRun += 1;
        logInfo("whatsapp.reminders", "dry-run reminder", {
          invoiceId: candidate.invoiceId,
          message: candidate.preview,
        });
      } else {
        summary.failed += 1;
        failedLogs.push({
          schoolId,
          userId: actorId,
          action: WHATSAPP_REMINDER_FAILED_ACTION,
          entity: "Invoice",
          entityId: candidate.invoiceId,
          details: { studentId: candidate.studentId, month: candidate.month, error: outcome.error },
        });
      }
    }
  }

  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, candidates.length) }, () => worker()));

  // Auxiliary writes must not turn a successful send into a cron failure.
  try {
    if (sentLogs.length) await db.auditLog.createMany({ data: sentLogs });
    if (failedLogs.length) await db.auditLog.createMany({ data: failedLogs });
  } catch (error) {
    logError("whatsapp.reminders.audit", error, { schoolId, sent: sentLogs.length });
  }
  try {
    if (notifications.length) await db.notification.createMany({ data: notifications });
  } catch (error) {
    logError("whatsapp.reminders.notify", error, { schoolId, count: notifications.length });
  }

  return summary;
}
