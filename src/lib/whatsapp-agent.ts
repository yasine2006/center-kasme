import "server-only";
import { randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { logError, logInfo } from "@/lib/logger";
import { collectDueReminders } from "@/lib/whatsapp-reminders";
import {
  WHATSAPP_REMINDER_ACTION,
  WHATSAPP_REMINDER_CLAIM_ACTION,
  WHATSAPP_REMINDER_FAILED_ACTION,
} from "@/lib/whatsapp-message";

/**
 * Local WhatsApp agent ("pont Python").
 *
 * The production app runs on Vercel and cannot host a persistent WhatsApp
 * session. Instead, a small Python script running on the centre's computer
 * links the centre's own WhatsApp (multi-device) and *pulls* the reminders:
 *
 *   1. GET  /api/whatsapp-agent/pending  -> due invoices are "claimed"
 *   2. the agent sends each text with its linked WhatsApp
 *   3. POST /api/whatsapp-agent/report   -> final audit log + notification
 *
 * The claim prevents two runs from sending the same invoice twice. Claims
 * expire automatically so a crashed run is retried on the next execution.
 * When several runs race, the oldest claim wins and the others are released.
 */

/** How long a claim blocks another run (a normal run takes a few minutes). */
const CLAIM_TTL_MS = 6 * 60 * 60 * 1000;
/** Reports are refused if their claim is older than this (clock/abuse guard). */
const REPORT_TTL_MS = 24 * 60 * 60 * 1000;
/** Old claims are pruned so the audit log does not grow forever. */
const CLAIM_RETENTION_MS = 7 * 24 * 60 * 60 * 1000;
/** Default number of messages per run (protects a personal WhatsApp number). */
const DEFAULT_MAX_PER_RUN = 50;

export type AgentMessage = {
  invoiceId: number;
  to: string;
  preview: string;
  params: string[];
  month: string;
  remaining: number;
};

export type AgentRun = {
  schoolId: number;
  runId: string;
  createdAt: string;
  messages: AgentMessage[];
  /** Invoices that are due but left for the next run (rate limit). */
  due: number;
  skipped: number;
  error?: string;
};

type ClaimDetails = {
  runId?: string;
  preview?: string;
  userId?: number | null;
  month?: string;
  remaining?: number;
};

export type AgentResultInput = {
  invoiceId: number;
  /** `skipped` releases the claim without recording a reminder (dry-run, opt-out). */
  status: "sent" | "failed" | "skipped";
  messageId?: string;
  error?: string;
};

export type AgentReportSummary = {
  received: number;
  accepted: number;
  sent: number;
  failed: number;
  skipped: number;
  ignored: number;
};

function asClaimDetails(value: Prisma.JsonValue | null): ClaimDetails {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as ClaimDetails)
    : {};
}

/**
 * Safety cap per run: sending hundreds of messages from a freshly linked
 * personal WhatsApp number is a fast way to get flagged. Leftovers are simply
 * collected by the next run (they are not claimed), so a longer
 * `WHATSAPP_CATCHUP_DAYS` lets the agent catch up over several days.
 */
function maxPerRun(): number {
  const raw = Number.parseInt(process.env.WHATSAPP_AGENT_MAX_PER_RUN ?? "", 10);
  if (!Number.isFinite(raw) || raw <= 0) return DEFAULT_MAX_PER_RUN;
  return Math.min(raw, 500);
}

/** Prefer an administrator for the audit-log foreign key, any user otherwise. */
async function auditActorId(schoolId: number): Promise<number | null> {
  const admin = await db.user.findFirst({
    where: { schoolId, role: "ADMIN" },
    orderBy: { id: "asc" },
    select: { id: true },
  });
  if (admin) return admin.id;
  const any = await db.user.findFirst({
    where: { schoolId },
    orderBy: { id: "asc" },
    select: { id: true },
  });
  return any?.id ?? null;
}

/**
 * After inserting claims, check that this run owns the oldest claim on every
 * invoice. Returns the claim ids inserted by `runId` so a losing run can
 * release them.
 */
async function verifyClaimOwnership(
  schoolId: number,
  runId: string,
  invoiceIds: number[],
  since: Date,
): Promise<{ won: boolean; ownClaimIds: number[] }> {
  const rows = await db.auditLog.findMany({
    where: {
      schoolId,
      action: WHATSAPP_REMINDER_CLAIM_ACTION,
      entity: "Invoice",
      entityId: { in: invoiceIds },
      createdAt: { gte: since },
    },
    orderBy: { id: "asc" },
    select: { id: true, entityId: true, details: true },
  });

  const oldestRun = new Map<number, string | undefined>();
  const ownClaimIds: number[] = [];
  for (const row of rows) {
    if (row.entityId === null) continue;
    const details = asClaimDetails(row.details);
    if (details.runId === runId) ownClaimIds.push(row.id);
    if (!oldestRun.has(row.entityId)) oldestRun.set(row.entityId, details.runId);
  }

  const won = invoiceIds.every((id) => oldestRun.get(id) === runId);
  return { won, ownClaimIds };
}

/** Remove claims left behind by crashed runs (best effort, never blocks). */
async function pruneOldClaims(schoolId: number, now: Date): Promise<void> {
  try {
    await db.auditLog.deleteMany({
      where: {
        schoolId,
        action: WHATSAPP_REMINDER_CLAIM_ACTION,
        entity: "Invoice",
        createdAt: { lt: new Date(now.getTime() - CLAIM_RETENTION_MS) },
      },
    });
  } catch (error) {
    logError("whatsapp.agent.prune", error, { schoolId });
  }
}

/**
 * Build one claimable run for a school. Returns 0 messages when nothing is due.
 *
 * `dryRun` only reads the queue: no claim is written, so the agent can show
 * exactly what it would send without blocking the real run.
 */
export async function createWhatsAppAgentRun(
  schoolId: number,
  now = new Date(),
  options: { dryRun?: boolean } = {},
): Promise<AgentRun> {
  const runId = randomUUID();
  const createdAt = now.toISOString();
  const dryRun = options.dryRun === true;

  const { candidates, skipped: skippedBase } = await collectDueReminders(schoolId, now, {
    excludeClaimsSince: new Date(now.getTime() - CLAIM_TTL_MS),
  });

  const due = candidates.length;
  const limit = maxPerRun();
  const selected = candidates.slice(0, limit);
  const skipped = skippedBase + (candidates.length - selected.length);

  const messages = selected.map((candidate) => ({
    invoiceId: candidate.invoiceId,
    to: candidate.phone,
    preview: candidate.preview,
    params: candidate.params,
    month: candidate.month,
    remaining: candidate.remaining,
  }));

  if (!selected.length) {
    if (!dryRun) await pruneOldClaims(schoolId, now);
    return { schoolId, runId, createdAt, messages: [], due, skipped };
  }
  if (dryRun) return { schoolId, runId, createdAt, messages, due, skipped };

  await pruneOldClaims(schoolId, now);

  const actorId = await auditActorId(schoolId);
  if (!actorId) {
    logError("whatsapp.agent", new Error("no user found for audit log"), { schoolId });
    return {
      schoolId,
      runId,
      createdAt,
      messages: [],
      due,
      skipped: skipped + selected.length,
      error: "no_user_for_audit_log",
    };
  }

  const invoiceIds = selected.map((candidate) => candidate.invoiceId);
  const claimSince = new Date(now.getTime() - CLAIM_TTL_MS);

  try {
    await db.auditLog.createMany({
      data: selected.map((candidate) => ({
        schoolId,
        userId: actorId,
        action: WHATSAPP_REMINDER_CLAIM_ACTION,
        entity: "Invoice",
        entityId: candidate.invoiceId,
        details: {
          runId,
          preview: candidate.preview,
          userId: candidate.userId,
          month: candidate.month,
          remaining: candidate.remaining,
        },
      })),
    });
  } catch (error) {
    logError("whatsapp.agent.claim", error, { schoolId, count: selected.length });
    return {
      schoolId,
      runId,
      createdAt,
      messages: [],
      due,
      skipped: skipped + selected.length,
      error: "claim_failed",
    };
  }

  // Two agents may collect the same invoices at the same time. The run that
  // inserted the oldest claim wins; the other releases its claims and retries
  // on its next execution.
  const { won, ownClaimIds } = await verifyClaimOwnership(schoolId, runId, invoiceIds, claimSince);
  if (!won) {
    try {
      if (ownClaimIds.length) {
        await db.auditLog.deleteMany({ where: { id: { in: ownClaimIds } } });
      }
    } catch (error) {
      logError("whatsapp.agent.claim.release", error, { schoolId, runId });
    }
    logInfo("whatsapp.agent", "run skipped: another run owns the claims", { schoolId, runId });
    return {
      schoolId,
      runId,
      createdAt,
      messages: [],
      due,
      skipped,
      error: "run_in_progress",
    };
  }

  logInfo("whatsapp.agent", "run created", { schoolId, runId, messages: messages.length });

  return { schoolId, runId, createdAt, messages, due, skipped };
}

/**
 * Persist the agent's outcome. Only invoices claimed by `runId` are accepted,
 * which prevents a stale/malicious client from marking arbitrary invoices as
 * reminded. `skipped` releases the claim without writing a reminder.
 */
export async function applyWhatsAppAgentReport(
  schoolId: number,
  runId: string,
  results: AgentResultInput[],
): Promise<AgentReportSummary> {
  const summary: AgentReportSummary = {
    received: results.length,
    accepted: 0,
    sent: 0,
    failed: 0,
    skipped: 0,
    ignored: 0,
  };
  if (!results.length) return summary;

  // Keep the last result per invoice (a retried entry wins).
  const byInvoice = new Map<number, AgentResultInput>();
  for (const result of results) {
    if (!Number.isInteger(result.invoiceId) || result.invoiceId <= 0) {
      summary.ignored += 1;
      continue;
    }
    byInvoice.set(result.invoiceId, result);
  }
  const invoiceIds = [...byInvoice.keys()];
  if (!invoiceIds.length) return summary;

  const claimRows = await db.auditLog.findMany({
    where: {
      schoolId,
      action: WHATSAPP_REMINDER_CLAIM_ACTION,
      entity: "Invoice",
      entityId: { in: invoiceIds },
      createdAt: { gte: new Date(Date.now() - REPORT_TTL_MS) },
    },
    select: { id: true, entityId: true, details: true },
  });

  const claims = new Map<number, { auditId: number; details: ClaimDetails }>();
  for (const row of claimRows) {
    if (row.entityId === null) continue;
    const details = asClaimDetails(row.details);
    if (details.runId !== runId) continue;
    claims.set(row.entityId, { auditId: row.id, details });
  }

  const alreadySentRows = await db.auditLog.findMany({
    where: {
      schoolId,
      action: WHATSAPP_REMINDER_ACTION,
      entity: "Invoice",
      entityId: { in: invoiceIds },
    },
    select: { entityId: true },
  });
  const alreadySent = new Set<number>();
  for (const row of alreadySentRows) if (row.entityId !== null) alreadySent.add(row.entityId);

  const sentLogs: Prisma.AuditLogCreateManyInput[] = [];
  const failedLogs: Prisma.AuditLogCreateManyInput[] = [];
  const notifications: Prisma.NotificationCreateManyInput[] = [];
  const releaseAuditIds: number[] = [];

  for (const [invoiceId, result] of byInvoice) {
    const claim = claims.get(invoiceId);
    if (!claim || alreadySent.has(invoiceId)) {
      summary.ignored += 1;
      continue;
    }
    releaseAuditIds.push(claim.auditId);
    summary.accepted += 1;

    if (result.status === "sent") {
      summary.sent += 1;
      sentLogs.push({
        schoolId,
        userId: 0, // replaced below once the actor is known
        action: WHATSAPP_REMINDER_ACTION,
        entity: "Invoice",
        entityId: invoiceId,
        details: {
          month: claim.details.month ?? null,
          remaining: claim.details.remaining ?? null,
          messageId: result.messageId ?? null,
          channel: "whatsapp",
          agent: "python",
        },
      });
      if (claim.details.preview && claim.details.userId) {
        notifications.push({
          userId: claim.details.userId,
          channel: "WHATSAPP",
          title: "Rappel de paiement",
          body: claim.details.preview,
          sentAt: new Date(),
        });
      }
    } else if (result.status === "failed") {
      summary.failed += 1;
      failedLogs.push({
        schoolId,
        userId: 0,
        action: WHATSAPP_REMINDER_FAILED_ACTION,
        entity: "Invoice",
        entityId: invoiceId,
        details: {
          month: claim.details.month ?? null,
          error: (result.error ?? "unknown error").slice(0, 500),
          agent: "python",
        },
      });
    } else {
      summary.skipped += 1;
    }
  }

  if (!summary.accepted) return summary;

  if (sentLogs.length || failedLogs.length) {
    const actorId = await auditActorId(schoolId);
    if (!actorId) {
      logError("whatsapp.agent.report", new Error("no user found for audit log"), { schoolId });
      return summary;
    }
    for (const log of [...sentLogs, ...failedLogs]) log.userId = actorId;
  }

  try {
    if (sentLogs.length) await db.auditLog.createMany({ data: sentLogs });
    if (failedLogs.length) await db.auditLog.createMany({ data: failedLogs });
    // Claims are released only once the outcome is stored.
    if (releaseAuditIds.length) {
      await db.auditLog.deleteMany({ where: { id: { in: releaseAuditIds } } });
    }
  } catch (error) {
    logError("whatsapp.agent.report", error, { schoolId, accepted: summary.accepted });
  }

  try {
    if (notifications.length) await db.notification.createMany({ data: notifications });
  } catch (error) {
    logError("whatsapp.agent.notify", error, { schoolId, count: notifications.length });
  }

  logInfo("whatsapp.agent", "run reported", { schoolId, ...summary });
  return summary;
}
