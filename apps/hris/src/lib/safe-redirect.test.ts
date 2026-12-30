import { describe, it, expect } from "vitest";
import { sanitizeNextPath, buildLoginRedirectUrl } from "./safe-redirect";

describe("safe-redirect.ts", () => {
  it("menerima path internal valid termasuk query string deep link", () => {
    expect(sanitizeNextPath("/cuti/persetujuan")).toBe("/cuti/persetujuan");
    expect(sanitizeNextPath("/offboarding/case-1?tab=fasilitas")).toBe(
      "/offboarding/case-1?tab=fasilitas",
    );
    expect(sanitizeNextPath("/timesheet/persetujuan/sub-99")).toBe(
      "/timesheet/persetujuan/sub-99",
    );
  });

  it("menolak URL eksternal, protocol-relative, backslash, dan karakter kontrol (anti open-redirect)", () => {
    expect(sanitizeNextPath("https://evil.example/phish")).toBe("/");
    expect(sanitizeNextPath("//evil.example/phish")).toBe("/");
    expect(sanitizeNextPath("/\\evil.example")).toBe("/");
    expect(sanitizeNextPath("/cuti\r\nSet-Cookie: x=1")).toBe("/");
    expect(sanitizeNextPath("javascript:alert(1)")).toBe("/");
  });

  it("menolak path auth/API agar tidak terjadi redirect loop", () => {
    expect(sanitizeNextPath("/login")).toBe("/");
    expect(sanitizeNextPath("/login?next=/cuti")).toBe("/");
    expect(sanitizeNextPath("/lupa-kata-sandi")).toBe("/");
    expect(sanitizeNextPath("/reset-kata-sandi?token=abc")).toBe("/");
    expect(sanitizeNextPath("/ganti-password-wajib")).toBe("/");
    expect(sanitizeNextPath("/api/cron/email-outbox")).toBe("/");
  });

  it("buildLoginRedirectUrl mempertahankan deep link di ?next=... dan menormalkan root ke /login", () => {
    expect(buildLoginRedirectUrl("/persetujuan-offboarding/case-1")).toBe(
      "/login?next=%2Fpersetujuan-offboarding%2Fcase-1",
    );
    expect(buildLoginRedirectUrl("/offboarding/case-1?tab=exit-interview")).toBe(
      "/login?next=%2Foffboarding%2Fcase-1%3Ftab%3Dexit-interview",
    );
    expect(buildLoginRedirectUrl("/")).toBe("/login");
    expect(buildLoginRedirectUrl(null)).toBe("/login");
    expect(buildLoginRedirectUrl("https://evil.example")).toBe("/login");
  });
});
