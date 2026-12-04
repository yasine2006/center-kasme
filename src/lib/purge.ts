import "server-only";
import { db } from "@/lib/db";
import { invoiceTotals } from "@/lib/fees";
import { effectiveLateDays } from "@/lib/late-days";

/** Un élève devient éligible à une suppression manuelle après 31 jours de retard. */
export const PURGE_MIN_DAYS_LATE = 31;

const DAY = 86_400_000;

type PurgeInvoice = {
  month: Date;
  periodStart: Date;
  lines: { amount: { toString(): string } | number }[];
  payments: { amount: { toString(): string } | number; paidAt: Date }[];
};

export type PurgeCandidate = {
  id: number;
  firstName: string;
  lastName: string;
  parentName: string | null;
  parentPhone: string | null;
  status: "ACTIVE" | "PENDING" | "INACTIVE";
  archived: boolean;
  activeEnrollments: number;
  maxDaysLate: number;
  unpaid: number;
  unpaidInvoices: number;
  lastPaymentAt: Date | null;
};

export type PurgeSummary = {
  count: number;
  totalUnpaid: number;
  maxDaysLate: number;
};

export type PurgeFlag = {
  maxDaysLate: number;
  unpaid: number;
};

/**
 * Compteur léger pour le dashboard / la liste des élèves.
 * On ne lit que les factures assez anciennes pour être en retard de 31 jours :
 * l'échéance est l'anniversaire mensuel de `periodStart`, donc `periodStart`
 * est aussi la date d'échéance de la facture.
 */
export async function getPurgeSummary(schoolId: number, now = new Date()): Promise<PurgeSummary> {
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const cutoff = new Date(today - PURGE_MIN_DAYS_LATE * DAY);
  const invoices = await db.invoice.findMany({
    where: { student: { schoolId, archived: false }, periodStart: { lte: cutoff } },
    select: {
      studentId: true,
      month: true,
      periodStart: true,
      lines: { select: { amount: true } },
      payments: { select: { amount: true } },
    },
  });

  const perStudent = new Map<number, { unpaid: number; maxDaysLate: number }>();
  for (const invoice of invoices) {
    const totals = invoiceTotals(invoice);
    if (totals.remaining <= 0) continue;
    const days = effectiveLateDays(invoice, now);
    if (days < PURGE_MIN_DAYS_LATE) continue;

    const row = perStudent.get(invoice.studentId) ?? { unpaid: 0, maxDaysLate: 0 };
    row.unpaid += totals.remaining;
    row.maxDaysLate = Math.max(row.maxDaysLate, days);
    perStudent.set(invoice.studentId, row);
  }

  let totalUnpaid = 0;
  let maxDaysLate = 0;
  for (const row of perStudent.values()) {
    totalUnpaid += row.unpaid;
    maxDaysLate = Math.max(maxDaysLate, row.maxDaysLate);
  }

  return { count: perStudent.size, totalUnpaid, maxDaysLate };
}

/** Éligibilité pour les élèves affichés sur une page (évite de charger toute l'école). */
export async function getPurgeFlagsForStudents(
  schoolId: number,
  studentIds: number[],
  now = new Date(),
): Promise<Map<number, PurgeFlag>> {
  if (!studentIds.length) return new Map();

  const invoices = await db.invoice.findMany({
    where: { studentId: { in: studentIds }, student: { schoolId, archived: false } },
    select: {
      studentId: true,
      month: true,
      periodStart: true,
      lines: { select: { amount: true } },
      payments: { select: { amount: true } },
    },
  });

  const flags = new Map<number, PurgeFlag>();
  for (const invoice of invoices) {
    const totals = invoiceTotals(invoice);
    if (totals.remaining <= 0) continue;

    const days = effectiveLateDays(invoice, now);
    const row = flags.get(invoice.studentId) ?? { maxDaysLate: 0, unpaid: 0 };
    row.unpaid += totals.remaining;
    if (days >= PURGE_MIN_DAYS_LATE) row.maxDaysLate = Math.max(row.maxDaysLate, days);
    flags.set(invoice.studentId, row);
  }

  for (const [id, flag] of flags) {
    if (flag.maxDaysLate < PURGE_MIN_DAYS_LATE) flags.delete(id);
  }
  return flags;
}

export type PurgeFilter = { q?: string; status?: string };

/** Applique la recherche / le filtre de statut à une liste de candidats. */
export function filterPurgeCandidates(candidates: PurgeCandidate[], filter: PurgeFilter): PurgeCandidate[] {
  const tokens = String(filter.q ?? "")
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);

  return candidates.filter((candidate) => {
    if (filter.status && candidate.status !== filter.status) return false;
    if (!tokens.length) return true;
    const haystack = `${candidate.firstName} ${candidate.lastName} ${candidate.parentName ?? ""} ${candidate.parentPhone ?? ""}`.toLowerCase();
    return tokens.every((token) => haystack.includes(token));
  });
}

/** Liste complète des élèves éligibles, triée par retard puis par montant. */
export async function getPurgeCandidates(schoolId: number, now = new Date()): Promise<PurgeCandidate[]> {
  const students = await db.student.findMany({
    where: { schoolId, archived: false },
    select: {
      id: true,
      firstName: true,
      lastName: true,
      parentName: true,
      parentPhone: true,
      status: true,
      archived: true,
      enrollments: { where: { status: "ACTIVE" }, select: { id: true } },
      invoices: {
        select: {
          month: true,
          periodStart: true,
          lines: { select: { amount: true } },
          payments: { select: { amount: true, paidAt: true } },
        },
      },
    },
  });

  const candidates: PurgeCandidate[] = [];
  for (const student of students) {
    let maxDaysLate = 0;
    let unpaid = 0;
    let unpaidInvoices = 0;
    let lastPaymentAt: Date | null = null;

    for (const invoice of student.invoices as PurgeInvoice[]) {
      for (const payment of invoice.payments) {
        if (!lastPaymentAt || payment.paidAt > lastPaymentAt) lastPaymentAt = payment.paidAt;
      }

      const totals = invoiceTotals(invoice);
      if (totals.remaining <= 0) continue;

      unpaid += totals.remaining;
      const days = effectiveLateDays(invoice, now);
      if (days >= PURGE_MIN_DAYS_LATE) {
        unpaidInvoices += 1;
        maxDaysLate = Math.max(maxDaysLate, days);
      }
    }

    if (maxDaysLate < PURGE_MIN_DAYS_LATE) continue;

    candidates.push({
      id: student.id,
      firstName: student.firstName,
      lastName: student.lastName,
      parentName: student.parentName,
      parentPhone: student.parentPhone,
      status: student.status,
      archived: student.archived,
      activeEnrollments: student.enrollments.length,
      maxDaysLate,
      unpaid,
      unpaidInvoices,
      lastPaymentAt,
    });
  }

  return candidates.sort((a, b) => b.maxDaysLate - a.maxDaysLate || b.unpaid - a.unpaid);
}
