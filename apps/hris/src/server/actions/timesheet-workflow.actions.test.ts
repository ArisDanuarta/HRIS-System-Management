import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  submitTimesheetAction,
  resubmitTimesheetAction,
  withdrawTimesheetAction,
  startTimesheetReviewAction,
  submitReviewDecisionAction,
} from "./timesheet.actions";
import { getTimesheetOrganizationOverview } from "../queries/timesheet.queries";

vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
}));

const mockRequireTimesheetContext = vi.fn();
vi.mock("../services/timesheet-guard", () => ({
  requireTimesheetContext: (...args: unknown[]) => mockRequireTimesheetContext(...args),
}));

const mockCreateNotification = vi.fn();
vi.mock("../services/notification.service", () => ({
  createNotification: (...args: unknown[]) => mockCreateNotification(...args),
}));
vi.mock("@/server/services/notification.service", () => ({
  createNotification: (...args: unknown[]) => mockCreateNotification(...args),
}));

const mockSubmissionFindFirst = vi.fn();
const mockSubmissionFindUnique = vi.fn();
const mockSubmissionFindMany = vi.fn();
const mockSubmissionCreate = vi.fn();
const mockSubmissionUpdate = vi.fn();
const mockReviewerFindFirst = vi.fn();
const mockReviewerFindMany = vi.fn();
const mockReviewerUpdate = vi.fn();
const mockReviewerUpdateMany = vi.fn();
const mockEntryFindMany = vi.fn();
const mockEntryUpdateMany = vi.fn();
const mockEmployeeFindMany = vi.fn();
const mockEventCreate = vi.fn();
const mockWriteAudit = vi.fn();

vi.mock("@pspk/db", async () => {
  const actual = await vi.importActual<typeof import("@pspk/db")>("@pspk/db");
  const prismaObj = {
    timesheetSubmission: {
      findFirst: (...args: unknown[]) => mockSubmissionFindFirst(...args),
      findUnique: (...args: unknown[]) => mockSubmissionFindUnique(...args),
      findMany: (...args: unknown[]) => mockSubmissionFindMany(...args),
      create: (...args: unknown[]) => mockSubmissionCreate(...args),
      update: (...args: unknown[]) => mockSubmissionUpdate(...args),
    },
    timesheetReviewer: {
      findFirst: (...args: unknown[]) => mockReviewerFindFirst(...args),
      findMany: (...args: unknown[]) => mockReviewerFindMany(...args),
      update: (...args: unknown[]) => mockReviewerUpdate(...args),
      updateMany: (...args: unknown[]) => mockReviewerUpdateMany(...args),
    },
    timesheetEntry: {
      findMany: (...args: unknown[]) => mockEntryFindMany(...args),
      updateMany: (...args: unknown[]) => mockEntryUpdateMany(...args),
    },
    timesheetReviewEvent: {
      create: (...args: unknown[]) => mockEventCreate(...args),
    },
    employee: {
      findMany: (...args: unknown[]) => mockEmployeeFindMany(...args),
    },
    $transaction: vi.fn(async (cb: (tx: unknown) => Promise<unknown>) => cb(prismaObj)),
  };
  return {
    ...actual,
    prisma: prismaObj,
    writeAudit: (...args: unknown[]) => mockWriteAudit(...args),
  };
});

describe("Timesheet v2 Workflow Actions & Monitoring", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockRequireTimesheetContext.mockResolvedValue({
      userId: "user-staff-1",
      email: "freelance@pspk.id",
      employeeId: "emp-staff-1",
      authCtx: {
        userId: "user-staff-1",
        employeeId: "emp-staff-1",
        roles: ["staff"],
        permissions: new Set(["hris.timesheet.read:own", "hris.timesheet.create:own"]),
      },
      config: {
        cutoffDay: 20,
        backdateDays: 2,
        maxAttachmentsPerEntry: 5,
        maxAttachmentMb: 10,
        timezone: "Asia/Jakarta",
      },
      ip: "127.0.0.1",
      userAgent: "Vitest",
    });
    mockSubmissionFindFirst.mockResolvedValue(null);
    mockWriteAudit.mockResolvedValue({});
    mockCreateNotification.mockResolvedValue({});
  });

  describe("submitTimesheetAction (v2)", () => {
    it("menghitung totalMinutes dari entri unbound di server, mengikat entri, dan membuat event SUBMITTED", async () => {
      mockEmployeeFindMany.mockResolvedValue([
        {
          id: "emp-mgr-1",
          userId: "user-mgr-1",
          fullName: "Manajer Riset",
          user: {
            roles: [
              {
                role: {
                  key: "manager",
                  permissions: [{ permission: { key: "hris.timesheet.review:team" } }],
                },
              },
            ],
          },
        },
      ]);
      mockEntryFindMany.mockResolvedValue([
        {
          id: "e1",
          workDate: new Date("2026-11-02T00:00:00.000Z"),
          startMinute: 540,
          endMinute: 720,
          durationMinutes: 180,
          description: "Riset data",
          projectTag: "Pemantik",
          isLate: false,
        },
        {
          id: "e2",
          workDate: new Date("2026-11-03T00:00:00.000Z"),
          startMinute: null,
          endMinute: null,
          durationMinutes: 90,
          description: "Penyusunan ringkasan",
          projectTag: null,
          isLate: false,
        },
      ]);
      mockSubmissionCreate.mockResolvedValue({
        id: "sub-new-1",
        title: "Timesheet November 2026",
        periodMonth: 11,
        periodYear: 2026,
        employee: { fullName: "Staf Freelance", employeeNo: "PSPK-F01" },
      });

      const res = await submitTimesheetAction({
        title: "Timesheet November 2026",
        payrollYear: 2026,
        payrollMonth: 11,
        reviewerIds: ["emp-mgr-1"],
      });

      expect(res.ok).toBe(true);
      expect(mockSubmissionCreate).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            source: "ENTRY",
            totalMinutes: 270,
            totalHours: 4.5,
          }),
        }),
      );
      expect(mockEntryUpdateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: { in: ["e1", "e2"] }, submissionId: null },
          data: { submissionId: "sub-new-1" },
        }),
      );
      expect(mockEventCreate).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            submissionId: "sub-new-1",
            action: "SUBMITTED",
          }),
        }),
      );
    });

    it("menolak penilai yang tidak memiliki izin hris.timesheet.review:team (role staff)", async () => {
      mockEmployeeFindMany.mockResolvedValue([
        {
          id: "emp-staff-other",
          userId: "user-staff-other",
          fullName: "Staf Biasa",
          user: {
            roles: [
              {
                role: {
                  key: "staff",
                  permissions: [{ permission: { key: "hris.timesheet.create:own" } }],
                },
              },
            ],
          },
        },
      ]);

      const res = await submitTimesheetAction({
        title: "Timesheet November 2026",
        payrollYear: 2026,
        payrollMonth: 11,
        reviewerIds: ["emp-staff-other"],
      });

      expect(res.ok).toBe(false);
      expect(res.error).toMatch(/wewenang|penilai/i);
      expect(mockSubmissionCreate).not.toHaveBeenCalled();
    });

    it("menolak pengajuan bila sudah ada pengajuan aktif (SPREADSHEET maupun ENTRY) pada periode sama", async () => {
      mockSubmissionFindFirst.mockResolvedValue({
        id: "sub-old-sheet",
        source: "SPREADSHEET",
        status: "APPROVED",
      });

      const res = await submitTimesheetAction({
        title: "Timesheet November 2026",
        payrollYear: 2026,
        payrollMonth: 11,
        reviewerIds: ["emp-mgr-1"],
      });

      expect(res.ok).toBe(false);
      expect(res.error).toMatch(/sudah ada pengajuan/i);
    });
  });

  describe("resubmitTimesheetAction & withdrawTimesheetAction", () => {
    it("resubmitTimesheetAction mengikat entri baru, menambah revisionCount, dan mereset status penilai ke PENDING", async () => {
      mockSubmissionFindUnique.mockResolvedValue({
        id: "sub-rev-1",
        employeeId: "emp-staff-1",
        source: "ENTRY",
        status: "REVISION_REQUESTED",
        title: "Timesheet Nov 2026",
        periodYear: 2026,
        periodMonth: 11,
        periodStart: new Date("2026-10-21T00:00:00.000Z"),
        periodEnd: new Date("2026-11-20T00:00:00.000Z"),
        revisionCount: 0,
        employee: { fullName: "Staf Freelance" },
        reviewers: [{ id: "rev-1", reviewerId: "emp-mgr-1", reviewer: { userId: "user-mgr-1" } }],
      });
      mockEntryFindMany.mockResolvedValue([
        {
          id: "e1",
          workDate: new Date("2026-11-10T00:00:00.000Z"),
          startMinute: 540,
          endMinute: 660,
          durationMinutes: 120,
          description: "Revisi entri",
          projectTag: null,
          isLate: false,
        },
      ]);

      const res = await resubmitTimesheetAction({
        submissionId: "sub-rev-1",
      });

      expect(res.ok).toBe(true);
      expect(mockReviewerUpdateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { submissionId: "sub-rev-1" },
          data: expect.objectContaining({ status: "PENDING", notes: null, actionAt: null }),
        }),
      );
      expect(mockSubmissionUpdate).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: "sub-rev-1" },
          data: expect.objectContaining({
            status: "PENDING",
            revisionCount: { increment: 1 },
            totalMinutes: 120,
          }),
        }),
      );
    });

    it("withdrawTimesheetAction menolak jika sudah ada penilai yang mulai review", async () => {
      mockSubmissionFindUnique.mockResolvedValue({
        id: "sub-1",
        employeeId: "emp-staff-1",
        source: "ENTRY",
        status: "IN_REVIEW",
        reviewers: [{ status: "IN_REVIEW" }],
        entries: [],
      });

      const res = await withdrawTimesheetAction("sub-1");
      expect(res.ok).toBe(false);
      expect(res.error).toMatch(/ditarik/i);
    });
  });

  describe("submitReviewDecisionAction (BR-17 & BR-20)", () => {
    beforeEach(() => {
      mockRequireTimesheetContext.mockResolvedValue({
        userId: "user-mgr-1",
        email: "mgr@pspk.id",
        employeeId: "emp-mgr-1",
        authCtx: {
          userId: "user-mgr-1",
          employeeId: "emp-mgr-1",
          roles: ["manager"],
          permissions: new Set(["hris.timesheet.review:team"]),
        },
        config: {
          cutoffDay: 20,
          backdateDays: 2,
          maxAttachmentsPerEntry: 5,
          maxAttachmentMb: 10,
          timezone: "Asia/Jakarta",
        },
        ip: "127.0.0.1",
        userAgent: "Vitest",
      });
    });

    it("menolak keputusan apabila pengajuan sudah APPROVED dan periode payroll berstatus LOCKED (BR-20)", async () => {
      mockReviewerFindFirst.mockResolvedValue({
        id: "rev-1",
        submissionId: "sub-1",
        reviewerId: "emp-mgr-1",
        status: "APPROVED",
        submission: {
          id: "sub-1",
          source: "ENTRY",
          status: "APPROVED",
          title: "TS Nov",
          payrollPeriod: { status: "LOCKED" },
          employee: { id: "emp-staff-1", fullName: "Staf", userId: "user-staff-1" },
          entries: [],
        },
        reviewer: { fullName: "Manajer" },
      });

      const res = await submitReviewDecisionAction({
        submissionId: "sub-1",
        decision: "REJECT",
        notes: "Mencoba batalkan setelah payroll dikunci",
      });

      expect(res.ok).toBe(false);
      expect(res.error).toMatch(/dikunci|dipublikasikan/i);
      expect(mockSubmissionUpdate).not.toHaveBeenCalled();
    });

    it("menetapkan REVISION_REQUESTED jika 1 penilai minta revisi dan penilai lain APPROVED", async () => {
      mockReviewerFindFirst.mockResolvedValue({
        id: "rev-2",
        submissionId: "sub-1",
        reviewerId: "emp-mgr-1",
        status: "IN_REVIEW",
        submission: {
          id: "sub-1",
          source: "ENTRY",
          status: "IN_REVIEW",
          title: "TS Nov",
          payrollPeriod: null,
          employee: { id: "emp-staff-1", fullName: "Staf", userId: "user-staff-1" },
          entries: [],
        },
        reviewer: { fullName: "Manajer 2" },
      });
      mockReviewerFindMany.mockResolvedValue([
        { id: "rev-1", status: "APPROVED" },
        { id: "rev-2", status: "IN_REVIEW" },
      ]);

      const res = await submitReviewDecisionAction({
        submissionId: "sub-1",
        decision: "REQUEST_REVISION",
        notes: "Lengkapi rincian lampiran tanggal 5 November",
        dayNotes: [{ date: "2026-11-05", note: "Mohon tambah tautan dokumen" }],
      });

      expect(res.ok).toBe(true);
      expect(mockSubmissionUpdate).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: "sub-1" },
          data: expect.objectContaining({ status: "REVISION_REQUESTED", approvedAt: null }),
        }),
      );
      expect(mockEventCreate).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            action: "REVISION_REQUESTED",
            dayNotes: [{ date: "2026-11-05", note: "Mohon tambah tautan dokumen" }],
          }),
        }),
      );
    });

    it("melepas entri dari pengajuan bila keputusan akhir adalah REJECTED", async () => {
      mockReviewerFindFirst.mockResolvedValue({
        id: "rev-1",
        submissionId: "sub-1",
        reviewerId: "emp-mgr-1",
        status: "IN_REVIEW",
        submission: {
          id: "sub-1",
          source: "ENTRY",
          status: "IN_REVIEW",
          title: "TS Nov",
          totalMinutes: 120,
          totalHours: 2,
          payrollPeriod: null,
          employee: { id: "emp-staff-1", fullName: "Staf", userId: "user-staff-1" },
          entries: [
            {
              id: "e1",
              workDate: new Date("2026-11-05T00:00:00.000Z"),
              startMinute: 540,
              endMinute: 660,
              durationMinutes: 120,
              description: "Pekerjaan X",
              projectTag: null,
              isLate: false,
            },
          ],
        },
        reviewer: { fullName: "Manajer" },
      });
      mockReviewerFindMany.mockResolvedValue([{ id: "rev-1", status: "IN_REVIEW" }]);

      const res = await submitReviewDecisionAction({
        submissionId: "sub-1",
        decision: "REJECT",
        notes: "Data jam kerja tidak sesuai penugasan proyek",
      });

      expect(res.ok).toBe(true);
      expect(mockEntryUpdateMany).toHaveBeenCalledWith({
        where: { submissionId: "sub-1" },
        data: { submissionId: null },
      });
    });

    it("startTimesheetReviewAction mencatat event REVIEW_STARTED", async () => {
      mockReviewerFindFirst.mockResolvedValue({
        id: "rev-1",
        submissionId: "sub-1",
        reviewerId: "emp-mgr-1",
        status: "PENDING",
        submission: {
          id: "sub-1",
          status: "PENDING",
          title: "TS Nov",
          payrollPeriod: null,
          employee: { id: "emp-staff-1", fullName: "Staf", userId: "user-staff-1" },
        },
        reviewer: { fullName: "Manajer" },
      });

      const res = await startTimesheetReviewAction("sub-1");
      expect(res.ok).toBe(true);
      expect(mockEventCreate).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            submissionId: "sub-1",
            action: "REVIEW_STARTED",
          }),
        }),
      );
    });

    it("menolak persetujuan/tinjauan diri sendiri (self-approval) pada startTimesheetReviewAction dan submitReviewDecisionAction", async () => {
      mockReviewerFindFirst.mockResolvedValue({
        id: "rev-self",
        submissionId: "sub-self",
        reviewerId: "emp-mgr-1",
        status: "PENDING",
        submission: {
          id: "sub-self",
          employeeId: "emp-mgr-1",
          status: "PENDING",
          title: "TS Peneliti",
          payrollPeriod: null,
          entries: [],
          employee: { id: "emp-mgr-1", fullName: "Manajer Peneliti", userId: "user-mgr-1" },
        },
        reviewer: { fullName: "Manajer Peneliti" },
      });

      const startRes = await startTimesheetReviewAction("sub-self");
      expect(startRes.ok).toBe(false);
      if (!startRes.ok) {
        expect(startRes.error).toMatch(/milik Anda sendiri/i);
      }

      const decideRes = await submitReviewDecisionAction({
        submissionId: "sub-self",
        decision: "APPROVE",
      });
      expect(decideRes.ok).toBe(false);
      if (!decideRes.ok) {
        expect(decideRes.error).toMatch(/milik Anda sendiri/i);
      }
    });
  });

  describe("getTimesheetOrganizationOverview (RBAC read:all)", () => {
    it("menolak pengguna tanpa izin hris.timesheet.read:all", async () => {
      await expect(
        getTimesheetOrganizationOverview({
          userId: "user-mgr-1",
          employeeId: "emp-mgr-1",
          roles: ["manager"],
          permissions: new Set(["hris.timesheet.review:team"]),
        }),
      ).rejects.toThrow();
    });
  });
});
