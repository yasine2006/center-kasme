import "server-only";
import { logError, logInfo, logWarn } from "@/lib/logger";

export type WhatsAppMode = "off" | "dry-run" | "live";

export type WhatsAppStatus = {
  mode: WhatsAppMode;
  configured: boolean;
  template: string;
  language: string;
};

const DEFAULT_TEMPLATE = "rappel_echeance";
const DEFAULT_LANGUAGE = "fr";
const DEFAULT_GRAPH_VERSION = "v23.0";

function env(name: string): string {
  return (process.env[name] ?? "").trim();
}

/**
 * `off` disables the feature, `dry-run` only logs what would be sent (default),
 * `live` calls the WhatsApp Cloud API.
 */
export function whatsappMode(): WhatsAppMode {
  const raw = env("WHATSAPP_MODE").toLowerCase();
  if (raw === "off" || raw === "false" || raw === "0") return "off";
  if (raw === "live" || raw === "on" || raw === "true" || raw === "1") return "live";
  return "dry-run";
}

export function whatsappStatus(): WhatsAppStatus {
  const template = env("WHATSAPP_TEMPLATE_NAME") || DEFAULT_TEMPLATE;
  const language = env("WHATSAPP_TEMPLATE_LANG") || DEFAULT_LANGUAGE;
  const configured = Boolean(env("WHATSAPP_PHONE_NUMBER_ID") && env("WHATSAPP_ACCESS_TOKEN"));
  return { mode: whatsappMode(), configured, template, language };
}

export type WhatsAppSendOutcome =
  | { status: "sent"; messageId: string | null }
  | { status: "dry-run" }
  | { status: "failed"; error: string };

type SendTemplateInput = {
  /** Digits only, country code included (see normalizeWhatsAppPhone). */
  to: string;
  params: string[];
};

/**
 * Send one approved template message through the Meta WhatsApp Cloud API.
 *
 * Never throws: failures are logged and returned so a reminder batch can keep
 * going. In `dry-run` mode nothing is sent and the rendered message is logged.
 */
export async function sendWhatsAppTemplate(input: SendTemplateInput): Promise<WhatsAppSendOutcome> {
  const status = whatsappStatus();
  if (status.mode === "off") return { status: "failed", error: "WHATSAPP_MODE=off" };

  if (status.mode === "dry-run" || !status.configured) {
    if (status.mode === "live" && !status.configured) {
      logWarn("whatsapp", "mode live mais identifiants manquants, message non envoyé", {
        hasPhoneNumberId: Boolean(env("WHATSAPP_PHONE_NUMBER_ID")),
        hasToken: Boolean(env("WHATSAPP_ACCESS_TOKEN")),
      });
    }
    logInfo("whatsapp", "dry-run: message non envoyé", {
      to: maskPhone(input.to),
      template: status.template,
      params: input.params.length,
    });
    return { status: "dry-run" };
  }

  const version = env("WHATSAPP_GRAPH_VERSION") || DEFAULT_GRAPH_VERSION;
  const base = (env("WHATSAPP_API_BASE") || `https://graph.facebook.com/${version}`).replace(/\/+$/, "");
  const url = `${base}/${env("WHATSAPP_PHONE_NUMBER_ID")}/messages`;

  const body = {
    messaging_product: "whatsapp",
    to: input.to,
    type: "template",
    template: {
      name: status.template,
      language: { code: status.language },
      components: [
        {
          type: "body",
          parameters: input.params.map((text) => ({ type: "text", text })),
        },
      ],
    },
  };

  try {
    const response = await fetch(url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${env("WHATSAPP_ACCESS_TOKEN")}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(15_000),
    });

    const payload = (await response.json().catch(() => null)) as
      | { messages?: Array<{ id?: string }>; error?: { message?: string; code?: number } }
      | null;

    if (!response.ok) {
      const error = payload?.error?.message ?? `HTTP ${response.status}`;
      logError("whatsapp.send", new Error(error), {
        to: maskPhone(input.to),
        status: response.status,
        code: payload?.error?.code,
      });
      return { status: "failed", error };
    }

    return { status: "sent", messageId: payload?.messages?.[0]?.id ?? null };
  } catch (error) {
    logError("whatsapp.send", error, { to: maskPhone(input.to) });
    return { status: "failed", error: error instanceof Error ? error.message : "unknown error" };
  }
}

/** Keep only the last 4 digits in logs. */
function maskPhone(phone: string): string {
  return phone.length <= 4 ? "****" : `${"*".repeat(Math.max(0, phone.length - 4))}${phone.slice(-4)}`;
}
