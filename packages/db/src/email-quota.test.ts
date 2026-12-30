import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  getSmtpQuotaLimits,
  getSmtpQuotaUsage,
  checkSmtpQuotaForCategory,
  getNextQuotaAvailableAt,
  recordEmailSendLog,
  DEFAULT_SMTP_DAILY_TOTAL_LIMIT,
  DEFAULT_SMTP_DAILY_BROADCAST_LIMIT,
} from "./email-quota";

describe("email-quota.ts", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("getSmtpQuotaLimits", () => {
    it("menggunakan batas aman default 450 total dan 300 broadcast (minimal 150 non-broadcast)", () => {
      const limits = getSmtpQuotaLimits({});
      expect(limits.totalLimit).toBe(DEFAULT_SMTP_DAILY_TOTAL_LIMIT);
      expect(limits.broadcastLimit).toBe(DEFAULT_SMTP_DAILY_BROADCAST_LIMIT);
      expect(limits.reservedNonBroadcastMin).toBe(150);
      expect(limits.windowHours).toBe(24);
    });

    it("membaca batas kustom dari env dan membatasi broadcastLimit agar tidak melebihi totalLimit", () => {
      const limits = getSmtpQuotaLimits({
        SMTP_DAILY_TOTAL_LIMIT: "1800",
        SMTP_DAILY_BROADCAST_LIMIT: "1200",
      });
      expect(limits.totalLimit).toBe(1800);
      expect(limits.broadcastLimit).toBe(1200);
      expect(limits.reservedNonBroadcastMin).toBe(600);

      const capped = getSmtpQuotaLimits({
        SMTP_DAILY_TOTAL_LIMIT: "200",
        SMTP_DAILY_BROADCAST_LIMIT: "500",
      });
      expect(capped.broadcastLimit).toBe(200);
      expect(capped.reservedNonBroadcastMin).toBe(0);
    });

    it("mendukung fallback BROADCAST_DAILY_LIMIT jika SMTP_DAILY_BROADCAST_LIMIT belum diset", () => {
      const limits = getSmtpQuotaLimits({
        SMTP_DAILY_TOTAL_LIMIT: "450",
        BROADCAST_DAILY_LIMIT: "250",
      });
      expect(limits.broadcastLimit).toBe(250);
      expect(limits.reservedNonBroadcastMin).toBe(200);
    });
  });

  describe("getSmtpQuotaUsage & checkSmtpQuotaForCategory", () => {
    it("memisahkan jatah broadcast (maks 300) sehingga minimal 150 tetap tersisa untuk persetujuan/auth", async () => {
      const mockDb = {
        emailSendLog: {
          groupBy: vi.fn().mockResolvedValue([
            { category: "BROADCAST", _count: { id: 300 } },
            { category: "TRANSACTIONAL", _count: { id: 10 } },
            { category: "AUTH_CRITICAL", _count: { id: 5 } },
          ]),
        },
      };

      const now = new Date("2026-12-30T08:00:00.000Z");
      const usage = await getSmtpQuotaUsage(mockDb as never, now, {});

      expect(usage.totalUsed).toBe(315);
      expect(usage.broadcastUsed).toBe(300);
      expect(usage.totalRemaining).toBe(135);
      expect(usage.broadcastRemaining).toBe(0);
      expect(usage.transactionalRemaining).toBe(135);

      const bcCheck = await checkSmtpQuotaForCategory("BROADCAST", 1, mockDb as never, now, {});
      expect(bcCheck.allowed).toBe(false);
      expect(bcCheck.availableCount).toBe(0);

      const txCheck = await checkSmtpQuotaForCategory("TRANSACTIONAL", 1, mockDb as never, now, {});
      expect(txCheck.allowed).toBe(true);
      expect(txCheck.availableCount).toBe(135);
    });

    it("memblokir broadcast dan transactional saat total 450 habis, tetapi AUTH_CRITICAL tetap lolos", async () => {
      const mockDb = {
        emailSendLog: {
          groupBy: vi.fn().mockResolvedValue([
            { category: "BROADCAST", _count: { id: 250 } },
            { category: "TRANSACTIONAL", _count: { id: 190 } },
            { category: "AUTH_CRITICAL", _count: { id: 10 } },
          ]),
        },
      };

      const now = new Date("2026-12-30T08:00:00.000Z");

      const bcCheck = await checkSmtpQuotaForCategory("BROADCAST", 1, mockDb as never, now, {});
      expect(bcCheck.allowed).toBe(false);
      expect(bcCheck.availableCount).toBe(0);

      const txCheck = await checkSmtpQuotaForCategory("TRANSACTIONAL", 1, mockDb as never, now, {});
      expect(txCheck.allowed).toBe(false);
      expect(txCheck.availableCount).toBe(0);

      const authCheck = await checkSmtpQuotaForCategory("AUTH_CRITICAL", 1, mockDb as never, now, {});
      expect(authCheck.allowed).toBe(true);
      expect(authCheck.availableCount).toBe(1);
    });
  });

  describe("getNextQuotaAvailableAt & recordEmailSendLog", () => {
    it("menghitung waktu buka slot berikutnya berdasarkan log tertua dalam 24 jam terakhir", async () => {
      const now = new Date("2026-12-30T10:00:00.000Z");
      const oldestSentAt = new Date("2026-12-29T11:30:00.000Z");
      const mockDb = {
        emailSendLog: {
          findFirst: vi.fn().mockResolvedValue({ sentAt: oldestSentAt }),
        },
      };

      const nextAt = await getNextQuotaAvailableAt("TRANSACTIONAL", mockDb as never, now);
      expect(nextAt.toISOString()).toBe("2026-12-30T11:31:00.000Z");
    });

    it("recordEmailSendLog menormalisasi alamat email dan tidak melempar error saat DB gagal", async () => {
      const createMock = vi.fn().mockResolvedValue({ id: "log-1" });
      await recordEmailSendLog(
        {
          category: "AUTH_CRITICAL",
          source: "reset_password",
          recipientEmail: "  Anisa@PSPK.ID ",
          simulated: false,
        },
        { emailSendLog: { create: createMock } } as never,
      );

      expect(createMock).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            category: "AUTH_CRITICAL",
            source: "reset_password",
            recipientEmail: "anisa@pspk.id",
            simulated: false,
          }),
        }),
      );

      const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
      const failingDb = {
        emailSendLog: {
          create: vi.fn().mockRejectedValue(new Error("DB down")),
        },
      };

      await expect(
        recordEmailSendLog(
          {
            category: "TRANSACTIONAL",
            source: "outbox",
            recipientEmail: "test@pspk.id",
          },
          failingDb as never,
        ),
      ).resolves.toBeUndefined();
      errSpy.mockRestore();
    });
  });
});
