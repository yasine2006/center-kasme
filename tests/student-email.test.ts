import { describe, expect, it } from "vitest";
import { emailDomain, normalizeDomain, pickStudentEmailDomain } from "@/lib/student-email";

describe("pickStudentEmailDomain", () => {
  it("uses the school's own domain when it is not a consumer mailbox", () => {
    expect(pickStudentEmailDomain("contact@centerkasme.ma")).toBe("centerkasme.ma");
  });

  it("ignores Gmail and falls back to an admin's custom domain", () => {
    expect(pickStudentEmailDomain("centre@gmail.com", ["admin@centerkasme.ma"])).toBe("centerkasme.ma");
  });

  it("prefers the school domain over admin addresses", () => {
    expect(pickStudentEmailDomain("contact@ecole.ma", ["admin@autre.ma"])).toBe("ecole.ma");
  });

  it("falls back to eleve.local when only consumer mailboxes exist", () => {
    expect(pickStudentEmailDomain("centre@gmail.com", ["admin@yahoo.fr", "prof@hotmail.com"])).toBe("eleve.local");
  });

  it("falls back to eleve.local when nothing is configured", () => {
    expect(pickStudentEmailDomain(null, [])).toBe("eleve.local");
    expect(pickStudentEmailDomain(undefined)).toBe("eleve.local");
    expect(pickStudentEmailDomain("not-an-email")).toBe("eleve.local");
  });

  it("honours an explicit override, even with a consumer school domain", () => {
    expect(pickStudentEmailDomain("centre@gmail.com", [], "Centerkasme.MA ")).toBe("centerkasme.ma");
  });

  it("normalizes case and whitespace", () => {
    expect(pickStudentEmailDomain(" Contact@CenterKasme.MA ")).toBe("centerkasme.ma");
    expect(pickStudentEmailDomain("centre@gmail.com", [" Admin@CenterKasme.MA"])).toBe("centerkasme.ma");
  });
});

describe("domain helpers", () => {
  it("extracts and normalizes a domain", () => {
    expect(emailDomain("Yassine.Hafidi@Centerkasme.MA")).toBe("centerkasme.ma");
    expect(emailDomain("no-at-sign")).toBeNull();
    expect(emailDomain("")).toBeNull();
  });

  it("rejects unusable domain overrides", () => {
    expect(normalizeDomain("")).toBeNull();
    expect(normalizeDomain("no-dot")).toBeNull();
    expect(normalizeDomain("with space.ma")).toBeNull();
    expect(normalizeDomain("user@domain.ma")).toBeNull();
    expect(normalizeDomain(" .centerkasme.ma. ")).toBe("centerkasme.ma");
  });
});
