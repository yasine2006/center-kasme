import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { sendWhatsAppTemplate } from "@/lib/whatsapp";

const ENV_KEYS = [
  "WHATSAPP_MODE",
  "WHATSAPP_PHONE_NUMBER_ID",
  "WHATSAPP_ACCESS_TOKEN",
  "WHATSAPP_TEMPLATE_NAME",
  "WHATSAPP_TEMPLATE_LANG",
  "WHATSAPP_GRAPH_VERSION",
  "WHATSAPP_API_BASE",
] as const;

const ORIGINAL = Object.fromEntries(ENV_KEYS.map((key) => [key, process.env[key]]));

function restoreEnv() {
  for (const key of ENV_KEYS) {
    const value = ORIGINAL[key];
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
}

beforeEach(() => {
  restoreEnv();
  process.env.WHATSAPP_MODE = "live";
  process.env.WHATSAPP_PHONE_NUMBER_ID = "123456";
  process.env.WHATSAPP_ACCESS_TOKEN = "test-token";
  process.env.WHATSAPP_TEMPLATE_NAME = "rappel_echeance";
  process.env.WHATSAPP_TEMPLATE_LANG = "fr";
  process.env.WHATSAPP_GRAPH_VERSION = "v23.0";
});

afterEach(() => {
  restoreEnv();
  vi.unstubAllGlobals();
});

describe("WhatsApp Cloud API adapter", () => {
  it("posts the approved template with body parameters", async () => {
    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify({ messages: [{ id: "wamid.123" }] }), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const outcome = await sendWhatsAppTemplate({ to: "212612345678", params: ["A", "B", "C"] });
    expect(outcome).toEqual({ status: "sent", messageId: "wamid.123" });

    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://graph.facebook.com/v23.0/123456/messages");
    expect(init.method).toBe("POST");
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer test-token");
    expect(JSON.parse(String(init.body))).toEqual({
      messaging_product: "whatsapp",
      to: "212612345678",
      type: "template",
      template: {
        name: "rappel_echeance",
        language: { code: "fr" },
        components: [
          {
            type: "body",
            parameters: [
              { type: "text", text: "A" },
              { type: "text", text: "B" },
              { type: "text", text: "C" },
            ],
          },
        ],
      },
    });
  });

  it("does not call the API in dry-run mode", async () => {
    process.env.WHATSAPP_MODE = "dry-run";
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    const outcome = await sendWhatsAppTemplate({ to: "212612345678", params: ["A"] });
    expect(outcome).toEqual({ status: "dry-run" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("is disabled by default even when credentials are present", async () => {
    delete process.env.WHATSAPP_MODE;
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    const outcome = await sendWhatsAppTemplate({ to: "212612345678", params: ["A"] });
    expect(outcome).toEqual({ status: "failed", error: "WHATSAPP_MODE=off" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("returns a failed outcome instead of throwing on API errors", async () => {
    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify({ error: { message: "Invalid token", code: 190 } }), {
        status: 401,
        headers: { "content-type": "application/json" },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const outcome = await sendWhatsAppTemplate({ to: "212612345678", params: ["A"] });
    expect(outcome).toEqual({ status: "failed", error: "Invalid token" });
  });

  it("supports an API base override for tests and compatible providers", async () => {
    process.env.WHATSAPP_API_BASE = "http://127.0.0.1:3999";
    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify({ messages: [{ id: "wamid.local" }] }), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    await sendWhatsAppTemplate({ to: "212612345678", params: ["A"] });
    const [url] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("http://127.0.0.1:3999/123456/messages");
  });
});
