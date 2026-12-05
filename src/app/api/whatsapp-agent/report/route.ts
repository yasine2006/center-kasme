import { createRequestId, logError, REQUEST_ID_HEADER } from "@/lib/logger";
import { agentSecret, safeEqual } from "@/lib/secrets";
import { applyWhatsAppAgentReport, type AgentResultInput } from "@/lib/whatsapp-agent";

export const maxDuration = 60;

function isAuthorized(req: Request, secret: string) {
  const header = req.headers.get("authorization") ?? "";
  const provided = header.replace(/^Bearer\s+/i, "").trim();
  return safeEqual(provided, secret);
}

function jsonError(message: string, status: number, requestId: string, code?: string) {
  return Response.json(
    { ok: false, error: message, code, requestId },
    { status, headers: { [REQUEST_ID_HEADER]: requestId } },
  );
}

const MAX_RESULTS = 500;

function parseBody(
  value: unknown,
): { runId: string; schoolId: number; results: AgentResultInput[] } | { error: string } {
  if (typeof value !== "object" || value === null) return { error: "Corps JSON invalide" };
  const body = value as Record<string, unknown>;

  const runId = typeof body.runId === "string" ? body.runId.trim() : "";
  if (!runId || runId.length > 100) return { error: "runId invalide" };

  const schoolId = typeof body.schoolId === "number" ? body.schoolId : Number.NaN;
  if (!Number.isInteger(schoolId) || schoolId <= 0) return { error: "schoolId invalide" };

  if (!Array.isArray(body.results)) return { error: "results doit être un tableau" };
  if (body.results.length > MAX_RESULTS) return { error: `results limité à ${MAX_RESULTS} entrées` };

  const results: AgentResultInput[] = [];
  for (const item of body.results) {
    if (typeof item !== "object" || item === null) return { error: "résultat invalide" };
    const row = item as Record<string, unknown>;
    const invoiceId = typeof row.invoiceId === "number" ? row.invoiceId : Number.NaN;
    if (!Number.isInteger(invoiceId) || invoiceId <= 0) {
      return { error: "invoiceId invalide" };
    }
    if (row.status !== "sent" && row.status !== "failed" && row.status !== "skipped") {
      return { error: "status invalide (sent | failed | skipped)" };
    }
    const messageId =
      typeof row.messageId === "string" && row.messageId.trim()
        ? row.messageId.trim().slice(0, 200)
        : undefined;
    const error =
      typeof row.error === "string" && row.error.trim() ? row.error.trim().slice(0, 500) : undefined;
    results.push({ invoiceId, status: row.status, messageId, error });
  }

  return { runId, schoolId, results };
}

/**
 * Report endpoint for the local Python agent.
 *
 * `POST /api/whatsapp-agent/report`
 *   body: { runId, schoolId, results: [{ invoiceId, status, messageId?, error? }] }
 *
 * Only invoices claimed by `runId` are accepted. `status: "skipped"` releases
 * the claim without recording anything (used by dry-runs / opt-outs).
 *
 * Auth: `Authorization: Bearer <WHATSAPP_AGENT_SECRET>` (falls back to
 * `CRON_SECRET` when the dedicated variable is not set).
 */
async function run(req: Request) {
  const requestId = createRequestId();
  try {
    let secret: string;
    try {
      secret = agentSecret();
    } catch {
      return jsonError("WHATSAPP_AGENT_SECRET non configuré", 503, requestId, "not_configured");
    }
    if (!isAuthorized(req, secret)) {
      return jsonError("Non autorisé", 401, requestId, "unauthorized");
    }

    const payload = await req.json().catch(() => null);
    const parsed = parseBody(payload);
    if ("error" in parsed) return jsonError(parsed.error, 400, requestId, "bad_request");

    const summary = await applyWhatsAppAgentReport(parsed.schoolId, parsed.runId, parsed.results);

    return Response.json(
      { ok: true, runId: parsed.runId, summary, requestId },
      { headers: { [REQUEST_ID_HEADER]: requestId } },
    );
  } catch (error) {
    logError("whatsapp.agent.report.route", error, { requestId });
    return jsonError("Erreur interne", 500, requestId, "internal_error");
  }
}

export const POST = run;
