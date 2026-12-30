import { describe, it, expect, vi, beforeEach } from "vitest";

const {
  mockCheckQuota,
  mockGetNextQuotaAt,
  mockRecordSendLog,
  mockCreateTransporter,
  mockSendActionEmail,
} = vi.hoisted(() => ({
  mockCheckQuota: vi.fn(),
  mockGetNextQuotaAt: vi.fn(),
  mockRecordSendLog: vi.fn(),
  mockCreateTransporter: vi.fn(),
  mockSendActionEmail: vi.fn(),
}));

vi.mock("@pspk/db", () => ({
  prisma: {
    emailOutbox: {
      createMany: vi.fn(),
      findMany: vi.fn(),
      updateMany: vi.fn(),
      update: vi.fn(),
    },
    leaveRequest: {
      findUnique: vi.fn(),
    },
    timesheetSubmission: {
      findUnique: vi.fn(),
    },
    offboardingCase: {
      findUnique: vi.fn(),
    },
    handoverItem: {
      count: vi.fn(),
    },
    clearanceItem: {
      count: vi.fn(),
    },
  },
  checkSmtpQuotaForCategory: mockCheckQuota,
  getNextQuotaAvailableAt: mockGetNextQuotaAt,
  recordEmailSendLog: mockRecordSendLog,
}));

vi.mock("./email.service", () => ({
  createSmtpTransporter: mockCreateTransporter,
  sendActionNotificationEmail: mockSendActionEmail,
}));

import { prisma } from "@pspk/db";
import {
  enqueueEmailOutbox,
  enqueueEmailOutboxMany,
  resolveOutboxRecipientEmail,
  computeNextRetryAt,
  isEmailOutboxStillRelevant,
  processEmailOutboxBatch,
} from "./email-outbox.service";

describe("email-outbox.service.ts", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockCheckQuota.mockResolvedValue({ allowed: true, availableCount: 150 });
    mockGetNextQuotaAt.mockResolvedValue(new Date("2026-12-30T11:00:00.000Z"));
    mockRecordSendLog.mockResolvedValue(undefined);
  });

  describe("resolveOutboxRecipientEmail", () => {
    it("memilih userEmail -> workEmail -> personalEmail secara berurutan, atau personalEmail dulu bila preferPersonal", () => {
      expect(
        resolveOutboxRecipientEmail({
          userEmail: "budi@pspk.id",
          workEmail: "budi.work@pspk.id",
          personalEmail: "budi@gmail.com",
        }),
      ).toBe("budi@pspk.id");

      expect(
        resolveOutboxRecipientEmail({
          userEmail: null,
          workEmail: null,
          personalEmail: "  Mitra@Gmail.com ",
        }),
      ).toBe("mitra@gmail.com");

      expect(
        resolveOutboxRecipientEmail({
          userEmail: "budi@pspk.id",
          personalEmail: "budi@gmail.com",
          preferPersonal: true,
        }),
      ).toBe("budi@gmail.com");

      expect(
        resolveOutboxRecipientEmail({
          userEmail: "not-an-email",
          workEmail: "",
          personalEmail: null,
        }),
      ).toBeNull();
    });
  });

  describe("enqueueEmailOutbox & enqueueEmailOutboxMany", () => {
    it("menyimpan baris ke tx.emailOutbox dengan skipDuplicates dan menyaring dedupeKey duplikat dalam satu batch", async () => {
      const tx = {
        emailOutbox: {
          createMany: vi.fn().mockResolvedValue({ count: 1 }),
        },
      };

      const inserted = await enqueueEmailOutboxMany(tx as never, [
        {
          dedupeKey: "leave:req-1:submitted:mgr-1",
          module: "LEAVE",
          eventType: "LEAVE_SUBMITTED",
          entityType: "LeaveRequest",
          entityId: "req-1",
          expectedStatus: "PENDING",
          recipientUserId: "user-mgr-1",
          recipientEmail: "Manajer@PSPK.id",
          recipientName: "Dian",
          subject: "Pengajuan cuti menunggu persetujuan Anda",
          payload: {
            summaryText: "Ada pengajuan cuti dari Budi Santoso yang menunggu keputusan Anda.",
            actionPath: "/cuti/persetujuan",
          },
        },
        // Duplikat key yang sama
        {
          dedupeKey: "leave:req-1:submitted:mgr-1",
          module: "LEAVE",
          eventType: "LEAVE_SUBMITTED",
          entityType: "LeaveRequest",
          entityId: "req-1",
          recipientEmail: "manajer@pspk.id",
          recipientName: "Dian",
          subject: "Pengajuan cuti menunggu persetujuan Anda",
          payload: {
            summaryText: "Duplikat",
            actionPath: "/cuti/persetujuan",
          },
        },
        // Email kosong diabaikan tanpa error
        {
          dedupeKey: "leave:req-1:submitted:empty",
          module: "LEAVE",
          eventType: "LEAVE_SUBMITTED",
          entityType: "LeaveRequest",
          entityId: "req-1",
          recipientEmail: "",
          recipientName: "Kosong",
          subject: "Subjek",
          payload: {
            summaryText: "Kosong",
            actionPath: "/cuti/persetujuan",
          },
        },
      ]);

      expect(inserted).toBe(1);
      expect(tx.emailOutbox.createMany).toHaveBeenCalledWith(
        expect.objectContaining({
          skipDuplicates: true,
          data: [
            expect.objectContaining({
              dedupeKey: "leave:req-1:submitted:mgr-1",
              recipientEmail: "manajer@pspk.id",
              status: "PENDING",
            }),
          ],
        }),
      );
    });

    it("menolak payload yang menyelipkan field sensitif (mis. reason atau salary) melalui validasi strict", async () => {
      const tx = { emailOutbox: { createMany: vi.fn() } };
      await expect(
        enqueueEmailOutbox(tx as never, {
          dedupeKey: "leave:req-2:submitted:mgr-1",
          module: "LEAVE",
          eventType: "LEAVE_SUBMITTED",
          entityType: "LeaveRequest",
          entityId: "req-2",
          recipientEmail: "manajer@pspk.id",
          recipientName: "Dian",
          subject: "Pengajuan cuti",
          payload: {
            summaryText: "Ada pengajuan cuti.",
            actionPath: "/cuti/persetujuan",
            reason: "Sakit pribadi",
          } as never,
        }),
      ).rejects.toThrow();
      expect(tx.emailOutbox.createMany).not.toHaveBeenCalled();
    });
  });

  describe("isEmailOutboxStillRelevant (Status Guard)", () => {
    it("melewati email cuti jika status sudah bukan PENDING", async () => {
      vi.mocked(prisma.leaveRequest.findUnique).mockResolvedValueOnce({
        status: "CANCELLED",
      } as never);

      const res = await isEmailOutboxStillRelevant({
        entityType: "LeaveRequest",
        entityId: "leave-1",
        expectedStatus: "PENDING",
        guardMeta: null,
      });

      expect(res.relevant).toBe(false);
      expect(res.reason).toBe("STATUS_CHANGED:CANCELLED");
    });

    it("mendukung multi-reviewer timesheet: Reviewer B tetap relevan saat submission IN_REVIEW jika statusnya masih PENDING", async () => {
      vi.mocked(prisma.timesheetSubmission.findUnique).mockResolvedValue({
        status: "IN_REVIEW",
        reviewers: [
          { reviewerId: "rev-A", status: "APPROVED" },
          { reviewerId: "rev-B", status: "PENDING" },
        ],
      } as never);

      const resB = await isEmailOutboxStillRelevant({
        entityType: "TimesheetSubmission",
        entityId: "ts-1",
        expectedStatus: "PENDING,IN_REVIEW",
        guardMeta: { reviewerEmployeeId: "rev-B", expectedReviewerStatus: "PENDING" },
      });
      expect(resB.relevant).toBe(true);

      const resA = await isEmailOutboxStillRelevant({
        entityType: "TimesheetSubmission",
        entityId: "ts-1",
        expectedStatus: "PENDING,IN_REVIEW",
        guardMeta: { reviewerEmployeeId: "rev-A", expectedReviewerStatus: "PENDING" },
      });
      expect(resA.relevant).toBe(false);
      expect(resA.reason).toBe("REVIEWER_STATUS_CHANGED:APPROVED");
    });

    it("memeriksa kelengkapan guard offboarding untuk item IT yang masih PENDING", async () => {
      vi.mocked(prisma.offboardingCase.findUnique).mockResolvedValueOnce({
        status: "IN_PROGRESS",
      } as never);
      vi.mocked(prisma.clearanceItem.count).mockResolvedValueOnce(0);

      const res = await isEmailOutboxStillRelevant({
        entityType: "OffboardingCase",
        entityId: "case-1",
        expectedStatus: "IN_PROGRESS",
        guardMeta: { requirePendingItClearance: true },
      });

      expect(res.relevant).toBe(false);
      expect(res.reason).toBe("NO_PENDING_IT_CLEARANCE");
    });
  });

  describe("processEmailOutboxBatch", () => {
    const baseRow = {
      id: "outbox-1",
      dedupeKey: "leave:req-1:submitted:mgr-1",
      module: "LEAVE",
      eventType: "LEAVE_SUBMITTED",
      entityType: "LeaveRequest",
      entityId: "req-1",
      expectedStatus: "PENDING",
      guardMeta: null,
      recipientUserId: "user-mgr-1",
      recipientEmail: "manajer@pspk.id",
      recipientName: "Dian",
      subject: "Pengajuan cuti menunggu persetujuan Anda",
      templateKey: "APPROVAL_ACTION_V1",
      payload: {
        summaryText: "Ada pengajuan cuti dari Budi yang menunggu keputusan Anda.",
        actionPath: "/cuti/persetujuan",
      },
      status: "PENDING",
      attempts: 0,
      maxAttempts: 5,
      nextRetryAt: new Date("2026-12-30T08:00:00.000Z"),
      lockedAt: null,
      sentAt: null,
      lastError: null,
      skipReason: null,
    };

    it("mengirim email nyata, mencatat EmailSendLog, dan menandai SENT", async () => {
      const mockClose = vi.fn();
      mockCreateTransporter.mockReturnValue({ sendMail: vi.fn(), close: mockClose });
      vi.mocked(prisma.emailOutbox.findMany).mockResolvedValueOnce([baseRow] as never);
      vi.mocked(prisma.emailOutbox.updateMany).mockResolvedValueOnce({ count: 1 } as never);
      vi.mocked(prisma.leaveRequest.findUnique).mockResolvedValueOnce({ status: "PENDING" } as never);
      mockSendActionEmail.mockResolvedValueOnce({
        success: true,
        simulated: false,
        message: "ok",
      });
      vi.mocked(prisma.emailOutbox.update).mockResolvedValueOnce({} as never);

      const res = await processEmailOutboxBatch({
        batchDelayMs: 0,
        now: new Date("2026-12-30T09:00:00.000Z"),
      });

      expect(res.claimedCount).toBe(1);
      expect(res.sentCount).toBe(1);
      expect(res.skippedCount).toBe(0);
      expect(mockRecordSendLog).toHaveBeenCalledWith(
        expect.objectContaining({
          category: "TRANSACTIONAL",
          source: "outbox",
          recipientEmail: "manajer@pspk.id",
          referenceId: "outbox-1",
          simulated: false,
        }),
      );
      expect(prisma.emailOutbox.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: "outbox-1" },
          data: expect.objectContaining({ status: "SENT", lockedAt: null }),
        }),
      );
      expect(mockClose).toHaveBeenCalled();
    });

    it("menandai SKIPPED tanpa mengirim SMTP jika status pengajuan sudah berubah sebelum cron jalan", async () => {
      mockCreateTransporter.mockReturnValue({ sendMail: vi.fn(), close: vi.fn() });
      vi.mocked(prisma.emailOutbox.findMany).mockResolvedValueOnce([baseRow] as never);
      vi.mocked(prisma.emailOutbox.updateMany).mockResolvedValueOnce({ count: 1 } as never);
      vi.mocked(prisma.leaveRequest.findUnique).mockResolvedValueOnce({ status: "APPROVED" } as never);
      vi.mocked(prisma.emailOutbox.update).mockResolvedValueOnce({} as never);

      const res = await processEmailOutboxBatch({ batchDelayMs: 0 });

      expect(res.skippedCount).toBe(1);
      expect(res.sentCount).toBe(0);
      expect(mockSendActionEmail).not.toHaveBeenCalled();
      expect(mockCheckQuota).not.toHaveBeenCalled();
      expect(prisma.emailOutbox.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: "outbox-1" },
          data: expect.objectContaining({
            status: "SKIPPED",
            skipReason: "STATUS_CHANGED:APPROVED",
          }),
        }),
      );
    });

    it("menunda baris kembali ke PENDING tanpa menaikkan attempts saat kuota total 450 habis", async () => {
      mockCreateTransporter.mockReturnValue({ sendMail: vi.fn(), close: vi.fn() });
      mockCheckQuota.mockResolvedValueOnce({ allowed: false, availableCount: 0 });
      vi.mocked(prisma.emailOutbox.findMany).mockResolvedValueOnce([baseRow] as never);
      vi.mocked(prisma.emailOutbox.updateMany).mockResolvedValueOnce({ count: 1 } as never);
      vi.mocked(prisma.leaveRequest.findUnique).mockResolvedValueOnce({ status: "PENDING" } as never);
      vi.mocked(prisma.emailOutbox.update).mockResolvedValueOnce({} as never);

      const res = await processEmailOutboxBatch({
        batchDelayMs: 0,
        now: new Date("2026-12-30T09:00:00.000Z"),
      });

      expect(res.deferredByQuotaCount).toBe(1);
      expect(res.retriedCount).toBe(0);
      expect(res.failedCount).toBe(0);
      expect(mockSendActionEmail).not.toHaveBeenCalled();
      expect(prisma.emailOutbox.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: "outbox-1" },
          data: expect.objectContaining({
            status: "PENDING",
            lastError: "SMTP_QUOTA_DEFERRED",
            nextRetryAt: new Date("2026-12-30T11:00:00.000Z"),
          }),
        }),
      );
      const updateArg = vi.mocked(prisma.emailOutbox.update).mock.calls[0]?.[0];
      expect(updateArg?.data).not.toHaveProperty("attempts");
    });

    it("melakukan retry backoff saat SMTP error dan menandai FAILED pada percobaan terakhir", async () => {
      const now = new Date("2026-12-30T09:00:00.000Z");
      mockCreateTransporter.mockReturnValue({ sendMail: vi.fn(), close: vi.fn() });

      // Percobaan ke-1 gagal -> PENDING + nextRetryAt +2 menit
      vi.mocked(prisma.emailOutbox.findMany).mockResolvedValueOnce([baseRow] as never);
      vi.mocked(prisma.emailOutbox.updateMany).mockResolvedValueOnce({ count: 1 } as never);
      vi.mocked(prisma.leaveRequest.findUnique).mockResolvedValueOnce({ status: "PENDING" } as never);
      mockSendActionEmail.mockResolvedValueOnce({
        success: false,
        simulated: false,
        message: "SMTP timeout",
        error: "ETIMEDOUT",
      });
      vi.mocked(prisma.emailOutbox.update).mockResolvedValueOnce({} as never);

      const res1 = await processEmailOutboxBatch({ batchDelayMs: 0, now });
      expect(res1.retriedCount).toBe(1);
      expect(prisma.emailOutbox.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            status: "PENDING",
            attempts: 1,
            nextRetryAt: computeNextRetryAt(1, now),
            lastError: "ETIMEDOUT",
          }),
        }),
      );

      // Percobaan ke-5 (terakhir) gagal -> FAILED
      vi.mocked(prisma.emailOutbox.findMany).mockResolvedValueOnce([
        { ...baseRow, attempts: 4, maxAttempts: 5 },
      ] as never);
      vi.mocked(prisma.emailOutbox.updateMany).mockResolvedValueOnce({ count: 1 } as never);
      vi.mocked(prisma.leaveRequest.findUnique).mockResolvedValueOnce({ status: "PENDING" } as never);
      mockSendActionEmail.mockResolvedValueOnce({
        success: false,
        simulated: false,
        message: "SMTP error",
        error: "ECONNREFUSED",
      });
      vi.mocked(prisma.emailOutbox.update).mockResolvedValueOnce({} as never);

      const res2 = await processEmailOutboxBatch({ batchDelayMs: 0, now });
      expect(res2.failedCount).toBe(1);
      expect(prisma.emailOutbox.update).toHaveBeenLastCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            status: "FAILED",
            attempts: 5,
            lastError: "ECONNREFUSED",
          }),
        }),
      );
    });
  });
});
