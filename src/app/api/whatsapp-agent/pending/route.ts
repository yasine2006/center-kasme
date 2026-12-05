import { db } from "@/lib/db";
import { createRequestId, logError, REQUEST_ID_HEADER } from "@/lib/logger";
import { agentSecret, safeEqual } from "@/lib/secrets";
import { createWhatsAppAgentRun, type AgentRun } from "@/lib/whatsapp-agent";
import { whatsappMode } from "@/lib/whatsapp";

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

function isTruthy(value: string | null): boolean {
  if (!value) return false;
  return ["1", "true", "yes", "oui"].includes(value.toLowerCase());
}

/**
 * Local testing aid: `?now=2026-09-15T12:00:00Z` simulates the due-date window.
 * Ignored in production so the real clock is always used.
 */
function requestedNow(url: URL): Date | null {
  const raw = url.searchParams.get("now");
  if (!raw || process.env.NODE_ENV === "production") return new Date();
  const parsed = new Date(raw);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

/**
 * Pull endpoint for the local Python agent.
 *
 * `GET /api/whatsapp-agent/pending`
 *   -> claims the due reminders and returns them.
 * `GET /api/whatsapp-agent/pending?dryRun=1`
 *   -> returns the same list without claiming anything (safe preview).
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

    const url = new URL(req.url);
    const dryRun = isTruthy(url.searchParams.get("dryRun"));

    // Never let the agent and the official Meta sender work at the same time:
    // both would send the same invoice.
    if (!dryRun && whatsappMode() === "live") {
      return jsonError(
        "WHATSAPP_MODE=live : l'agent local est désactivé, utilisez le canal officiel ou passez WHATSAPP_MODE=off",
        409,
        requestId,
        "official_whatsapp_live",
      );
    }

    const schools = await db.school.findMany({ select: { id: true }, orderBy: { id: "asc" } });
    const now = requestedNow(url);
    if (!now) return jsonError("now invalide", 400, requestId, "bad_request");
    const runs: AgentRun[] = [];
    for (const school of schools) {
      runs.push(await createWhatsAppAgentRun(school.id, now, { dryRun }));
    }

    return Response.json(
      {
        ok: true,
        dryRun,
        runs,
        total: runs.reduce((sum, item) => sum + item.messages.length, 0),
        at: new Date().toISOString(),
        requestId,
      },
      { headers: { [REQUEST_ID_HEADER]: requestId } },
    );
  } catch (error) {
    logError("whatsapp.agent.pending", error, { requestId });
    return jsonError("Erreur interne", 500, requestId, "internal_error");
  }
}

export const GET = run;
export const POST = run;
