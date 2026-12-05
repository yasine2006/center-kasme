import { describe, expect, it } from "vitest";
import {
  daysBetweenUtc,
  isReminderDue,
  normalizeWhatsAppPhone,
  reminderTemplateParams,
  reminderTemplatePreview,
  whatsappAmount,
} from "@/lib/whatsapp-message";

const utc = (year: number, month: number, day = 1) => new Date(Date.UTC(year, month - 1, day));

describe("WhatsApp phone normalisation", () => {
  it("converts local Moroccan numbers to international digits", () => {
    expect(normalizeWhatsAppPhone("0612345678")).toBe("212612345678");
    expect(normalizeWhatsAppPhone("06 12 34 56 78")).toBe("212612345678");
  });

  it("keeps international numbers and strips formatting", () => {
    expect(normalizeWhatsAppPhone("+212 612-345-678")).toBe("212612345678");
    expect(normalizeWhatsAppPhone("00212612345678")).toBe("212612345678");
  });

  it("rejects empty or implausible values", () => {
    expect(normalizeWhatsAppPhone(null)).toBeNull();
    expect(normalizeWhatsAppPhone("")).toBeNull();
    expect(normalizeWhatsAppPhone("123")).toBeNull();
    expect(normalizeWhatsAppPhone("abc")).toBeNull();
  });
});

describe("WhatsApp reminder template", () => {
  it("formats amounts without narrow no-break spaces", () => {
    expect(whatsappAmount(218)).toBe("218");
    expect(whatsappAmount(218.5)).toBe("218,5");
  });

  it("builds the three body parameters in the documented order", () => {
    const params = reminderTemplateParams({
      firstName: "Youssef",
      lastName: "Idrissi",
      periodStart: utc(2026, 12, 1),
      periodEnd: utc(2026, 12, 31),
      remaining: 218,
    });
    expect(params).toEqual(["Idrissi Youssef", "01/12/2026 au 31/12/2026", "218"]);
    expect(reminderTemplatePreview(params)).toBe(
      "Bonjour, la facture de Idrissi Youssef pour la période 01/12/2026 au 31/12/2026 est arrivée à échéance. Reste à payer : 218 DH. Merci de régulariser.",
    );
  });
});

describe("due-date selection", () => {
  it("counts UTC calendar days", () => {
    expect(daysBetweenUtc(utc(2026, 12, 5), utc(2026, 12, 5))).toBe(0);
    expect(daysBetweenUtc(utc(2026, 12, 5), utc(2026, 12, 8))).toBe(3);
    expect(daysBetweenUtc(utc(2026, 12, 8), utc(2026, 12, 5))).toBe(-3);
  });

  it("only fires on the due day and within the catch-up window", () => {
    expect(isReminderDue(utc(2026, 12, 5), utc(2026, 12, 4), 1)).toBe(false);
    expect(isReminderDue(utc(2026, 12, 5), utc(2026, 12, 5), 1)).toBe(true);
    expect(isReminderDue(utc(2026, 12, 5), utc(2026, 12, 6), 1)).toBe(true);
    expect(isReminderDue(utc(2026, 12, 5), utc(2026, 12, 7), 1)).toBe(false);
  });

  it("supports disabling the catch-up window", () => {
    expect(isReminderDue(utc(2026, 12, 5), utc(2026, 12, 6), 0)).toBe(false);
  });
});
