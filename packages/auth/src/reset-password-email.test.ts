import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const { mockSendMail, mockCreateTransport, mockRecordEmailSendLog } = vi.hoisted(() => {
  const mockSendMail = vi.fn().mockResolvedValue({ messageId: "msg-1" });
  const mockCreateTransport = vi.fn(() => ({ sendMail: mockSendMail }));
  const mockRecordEmailSendLog = vi.fn().mockResolvedValue(undefined);
  return { mockSendMail, mockCreateTransport, mockRecordEmailSendLog };
});

vi.mock("nodemailer", () => ({
  default: {
    createTransport: mockCreateTransport,
  },
}));

vi.mock("@pspk/db", () => ({
  recordEmailSendLog: mockRecordEmailSendLog,
}));

import {
  sendResetPasswordEmail,
  sendPasswordResetSuccessEmail,
} from "./reset-password-email";

describe("reset-password-email.ts", () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    vi.clearAllMocks();
    process.env = { ...originalEnv };
    delete process.env.SMTP_HOST;
    delete process.env.SMTP_USER;
    delete process.env.SMTP_PASS;
  });

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it("mensimulasikan pengiriman email di mode development ketika SMTP belum diatur", async () => {
    (process.env as Record<string, string | undefined>).NODE_ENV = "test";
    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});

    const res = await sendResetPasswordEmail({
      to: "anisa@gmail.com",
      fullName: "Anisa Rahmawati",
      accountEmail: "anisa@gmail.com",
      resetUrl: "http://localhost:3001/api/auth/reset-password/tok-123",
    });

    expect(res.success).toBe(true);
    expect(res.simulated).toBe(true);
    expect(mockCreateTransport).not.toHaveBeenCalled();
    expect(logSpy).toHaveBeenCalled();
    logSpy.mockRestore();
  });

  it("menolak simulasi dan tidak membocorkan tautan token di production ketika SMTP belum dikonfigurasi", async () => {
    (process.env as Record<string, string | undefined>).NODE_ENV = "production";
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});

    const res = await sendResetPasswordEmail({
      to: "anisa@pspk.id",
      fullName: "Anisa Rahmawati",
      accountEmail: "anisa@pspk.id",
      resetUrl: "https://hris.pspk.id/api/auth/reset-password/SECRET-TOKEN-999",
    });

    expect(res.success).toBe(false);
    expect(res.error).toBe("SMTP_UNCONFIGURED");
    expect(logSpy).not.toHaveBeenCalled();
    expect(errSpy.mock.calls.flat().join(" ")).not.toContain("SECRET-TOKEN-999");

    errSpy.mockRestore();
    logSpy.mockRestore();
  });

  it("mengirim email nyata melalui SMTP dan membersihkan spasi Gmail App Password", async () => {
    process.env.SMTP_HOST = "smtp.gmail.com";
    process.env.SMTP_PORT = "587";
    process.env.SMTP_USER = "noreply@pspk.id";
    process.env.SMTP_PASS = "abcd efgh ijkl mnop";

    const res = await sendPasswordResetSuccessEmail({
      to: "anisa@pspk.id",
      fullName: "Anisa <Admin>",
      accountEmail: "anisa@pspk.id",
      changedAt: new Date("2026-12-22T07:00:00.000Z"),
    });

    expect(res.success).toBe(true);
    expect(res.simulated).toBe(false);
    expect(mockCreateTransport).toHaveBeenCalledWith(
      expect.objectContaining({
        host: "smtp.gmail.com",
        port: 587,
        auth: {
          user: "noreply@pspk.id",
          pass: "abcdefghijklmnop",
        },
      }),
    );
    expect(mockSendMail).toHaveBeenCalledWith(
      expect.objectContaining({
        to: "anisa@pspk.id",
        html: expect.stringContaining("Anisa &lt;Admin&gt;"),
      }),
    );
    expect(mockRecordEmailSendLog).toHaveBeenCalledWith(
      expect.objectContaining({
        category: "AUTH_CRITICAL",
        source: "password_reset_success",
        recipientEmail: "anisa@pspk.id",
        simulated: false,
      }),
    );
  });
});
