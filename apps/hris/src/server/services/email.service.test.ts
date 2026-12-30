import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@pspk/db", () => ({
  checkSmtpQuotaForCategory: vi.fn().mockResolvedValue({
    allowed: true,
    availableCount: 150,
    usage: {
      totalUsed: 0,
      totalRemaining: 450,
      broadcastUsed: 0,
      broadcastRemaining: 300,
      transactionalRemaining: 450,
    },
  }),
  recordEmailSendLog: vi.fn().mockResolvedValue(undefined),
}));

import {
  sendEmployeeCredentialsEmail,
  sendPasswordChangedConfirmationEmail,
  sendTalentOutreachEmail,
  renderApprovalNotificationEmail,
  buildSafeHrisDeepLink,
  sendActionNotificationEmail,
} from "./email.service";

describe("email.service.ts - sendEmployeeCredentialsEmail", () => {
  const originalEnv = process.env;

  beforeEach(() => {
    vi.restoreAllMocks();
    process.env = { ...originalEnv };
    delete process.env.SMTP_HOST;
    delete process.env.SMTP_USER;
    delete process.env.SMTP_PASS;
  });

  it("harus mensimulasikan email ke console log jika SMTP belum diatur", async () => {
    const consoleSpy = vi.spyOn(console, "log").mockImplementation(() => {});

    const result = await sendEmployeeCredentialsEmail({
      to: "pegawai.baru@gmail.com",
      fullName: "Budi Santoso",
      workEmail: "budi.santoso@pspk.id",
      temporaryPassword: "TempPassword123!",
      roleName: "Staf",
    });

    expect(result.success).toBe(true);
    expect(result.simulated).toBe(true);
    expect(consoleSpy).toHaveBeenCalled();

    const loggedOutput = consoleSpy.mock.calls.flat().join(" ");
    expect(loggedOutput).toContain("/login");
    expect(loggedOutput).not.toContain("/masuk");
  });

  it("harus menggunakan loginUrl kustom jika disediakan secara eksplisit", async () => {
    const consoleSpy = vi.spyOn(console, "log").mockImplementation(() => {});

    const customUrl = "https://custom-portal.pspk.id/auth";
    const result = await sendEmployeeCredentialsEmail({
      to: "pegawai.baru@gmail.com",
      fullName: "Budi Santoso",
      workEmail: "budi.santoso@pspk.id",
      temporaryPassword: "TempPassword123!",
      roleName: "Staf",
      loginUrl: customUrl,
    });

    expect(result.success).toBe(true);
    const loggedOutput = consoleSpy.mock.calls.flat().join(" ");
    expect(loggedOutput).toContain(customUrl);
  });

  it("harus mensimulasikan email konfirmasi ganti password ke email pribadi jika SMTP belum diatur", async () => {
    const consoleSpy = vi.spyOn(console, "log").mockImplementation(() => {});

    const result = await sendPasswordChangedConfirmationEmail({
      to: "pegawai.pribadi@gmail.com",
      fullName: "Budi Santoso",
      workEmail: "budi.santoso@pspk.id",
      changedAt: new Date("2026-10-28T10:00:00Z"),
    });

    expect(result.success).toBe(true);
    expect(result.simulated).toBe(true);
    expect(consoleSpy).toHaveBeenCalled();

    const loggedOutput = consoleSpy.mock.calls.flat().join(" ");
    expect(loggedOutput).toContain("pegawai.pribadi@gmail.com");
    expect(loggedOutput).toContain("budi.santoso@pspk.id");
    expect(loggedOutput).toContain("SIMULASI PENGIRIMAN KONFIRMASI GANTI PASSWORD");
  });

  it("sendTalentOutreachEmail mendukung mode ORGANIZATION_HR, SENDER_PERSONAL, dan NO_REPLY", async () => {
    const consoleSpy = vi.spyOn(console, "log").mockImplementation(() => {});

    const hrRes = await sendTalentOutreachEmail({
      to: "pelamar@example.com",
      candidateName: "Nadia",
      subject: "Undangan Wawancara",
      bodyText: "Mohon konfirmasi jadwal Anda.",
      replyToMode: "ORGANIZATION_HR",
      replyTo: "hr@pspk.id",
    });
    expect(hrRes.success).toBe(true);
    expect(hrRes.simulated).toBe(true);

    const noReplyRes = await sendTalentOutreachEmail({
      to: "pelamar@example.com",
      candidateName: "Nadia",
      subject: "Pemberitahuan Lamaran",
      bodyText: "Terima kasih sudah melamar.",
      replyToMode: "NO_REPLY",
    });
    expect(noReplyRes.success).toBe(true);

    const logged = consoleSpy.mock.calls.flat().join("\n");
    expect(logged).toContain("Tim People & Culture (HR) PSPK");
    expect(logged).toContain("hr@pspk.id");
    expect(logged).toContain("Mode: NO_REPLY");
    expect(logged).toContain("satu arah");
  });

  it("buildSafeHrisDeepLink hanya menerima path relatif portal dan menolak URL eksternal", () => {
    process.env.HRIS_URL = "https://hris.pspk.id";
    expect(buildSafeHrisDeepLink("/cuti/persetujuan")).toBe(
      "https://hris.pspk.id/cuti/persetujuan",
    );
    expect(buildSafeHrisDeepLink("https://evil.example/phish")).toBe(
      "https://hris.pspk.id/dashboard",
    );
    expect(buildSafeHrisDeepLink("//evil.example/phish")).toBe(
      "https://hris.pspk.id/dashboard",
    );
  });

  it("renderApprovalNotificationEmail merender ringkasan aman, escape HTML, dan tombol Buka di HRIS tanpa tombol approve", () => {
    process.env.HRIS_URL = "https://hris.pspk.id";
    const rendered = renderApprovalNotificationEmail({
      to: "manajer@pspk.id",
      recipientName: "Dian <Lead>",
      subject: "Pengajuan cuti menunggu persetujuan Anda",
      summaryText: "Ada pengajuan cuti dari Budi Santoso yang menunggu keputusan Anda.",
      actionPath: "/cuti/persetujuan",
      moduleLabel: "Persetujuan Cuti",
    });

    expect(rendered.subject).toBe("[HRIS PSPK] Pengajuan cuti menunggu persetujuan Anda");
    expect(rendered.html).toContain("Halo Dian &lt;Lead&gt;,");
    expect(rendered.html).toContain("Buka di HRIS");
    expect(rendered.html).toContain("https://hris.pspk.id/cuti/persetujuan");
    expect(rendered.html).not.toContain("Setujui Sekarang");
    expect(rendered.text).toContain("https://hris.pspk.id/cuti/persetujuan");
  });

  it("sendActionNotificationEmail mensimulasikan di dev dan menolak simulasi di production saat SMTP belum diatur", async () => {
    const consoleSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    (process.env as Record<string, string | undefined>).NODE_ENV = "test";

    const devRes = await sendActionNotificationEmail({
      to: "manajer@pspk.id",
      recipientName: "Dian",
      subject: "Pengajuan cuti menunggu persetujuan Anda",
      summaryText: "Ada pengajuan cuti dari Budi Santoso.",
      actionPath: "/cuti/persetujuan",
    });
    expect(devRes.success).toBe(true);
    expect(devRes.simulated).toBe(true);
    consoleSpy.mockRestore();

    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    (process.env as Record<string, string | undefined>).NODE_ENV = "production";
    const prodRes = await sendActionNotificationEmail({
      to: "manajer@pspk.id",
      recipientName: "Dian",
      subject: "Pengajuan cuti menunggu persetujuan Anda",
      summaryText: "Ada pengajuan cuti dari Budi Santoso.",
      actionPath: "/cuti/persetujuan",
    });
    expect(prodRes.success).toBe(false);
    expect(prodRes.error).toBe("SMTP_UNCONFIGURED");
    errSpy.mockRestore();
  });
});
