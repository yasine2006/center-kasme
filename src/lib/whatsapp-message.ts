/**
 * Pure helpers for the automatic WhatsApp payment reminder.
 *
 * Kept free of `server-only` / Prisma imports so they can be unit tested.
 */

/** AuditLog.action used to remember that an invoice already received its WhatsApp reminder. */
export const WHATSAPP_REMINDER_ACTION = "WHATSAPP_REMINDER";
/** AuditLog.action used when a WhatsApp send failed (retried on the next cron run). */
export const WHATSAPP_REMINDER_FAILED_ACTION = "WHATSAPP_REMINDER_FAILED";
/**
 * AuditLog.action used by the local Python agent to "reserve" an invoice before
 * sending it. Claims expire, so a crashed run is retried later.
 */
export const WHATSAPP_REMINDER_CLAIM_ACTION = "WHATSAPP_REMINDER_CLAIM";

/**
 * Normalise a Moroccan (or international) phone number to the digits-only
 * format expected by the WhatsApp Cloud API (country code included, no `+`).
 */
export function normalizeWhatsAppPhone(raw: string | null | undefined): string | null {
  if (!raw) return null;
  let digits = raw.replace(/[^\d+]/g, "");
  if (digits.startsWith("+")) digits = digits.slice(1);
  if (digits.startsWith("00")) digits = digits.slice(2);
  if (digits.startsWith("0")) digits = `212${digits.slice(1)}`;
  return /^\d{9,15}$/.test(digits) ? digits : null;
}

/** Amount without currency, using a plain space instead of a narrow no-break space. */
export function whatsappAmount(value: number): string {
  return new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 2 })
    .format(value)
    .replace(/\u202f|\u00a0/g, " ");
}

export type ReminderTemplateInput = {
  firstName: string;
  lastName: string;
  periodStart: Date;
  periodEnd: Date;
  remaining: number;
};

/**
 * Ordered body parameters for the approved Meta template.
 *
 * Template body (French, category UTILITY) must match exactly:
 * "Bonjour, la facture de {{1}} pour la période {{2}} est arrivée à échéance.
 *  Reste à payer : {{3}} DH. Merci de régulariser."
 */
export function reminderTemplateParams(input: ReminderTemplateInput): string[] {
  const period = `${input.periodStart.toLocaleDateString("fr-FR", { timeZone: "UTC", day: "2-digit", month: "2-digit", year: "numeric" })} au ${input.periodEnd.toLocaleDateString("fr-FR", { timeZone: "UTC", day: "2-digit", month: "2-digit", year: "numeric" })}`;
  return [
    `${input.lastName} ${input.firstName}`.trim(),
    period,
    whatsappAmount(input.remaining),
  ];
}

/** Human-readable preview used in logs and documentation. */
export function reminderTemplatePreview(params: string[]): string {
  return `Bonjour, la facture de ${params[0]} pour la période ${params[1]} est arrivée à échéance. Reste à payer : ${params[2]} DH. Merci de régulariser.`;
}

const DAY_MS = 86_400_000;

/** Whole days between two dates (UTC calendar days). */
export function daysBetweenUtc(from: Date, to: Date): number {
  const a = Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), from.getUTCDate());
  const b = Date.UTC(to.getUTCFullYear(), to.getUTCMonth(), to.getUTCDate());
  return Math.round((b - a) / DAY_MS);
}

/**
 * A reminder is due when the effective due date has been reached and the
 * catch-up window (cron downtime tolerance) has not been exceeded.
 */
export function isReminderDue(dueDate: Date, now: Date, catchupDays: number): boolean {
  const late = daysBetweenUtc(dueDate, now);
  return late >= 0 && late <= Math.max(0, catchupDays);
}
