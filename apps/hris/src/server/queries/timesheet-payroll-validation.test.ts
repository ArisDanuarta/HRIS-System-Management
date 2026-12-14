import { describe, it, expect, vi, beforeEach } from "vitest";

const { mockEmployeeFindMany, mockTimesheetFindMany } = vi.hoisted(() => ({
  mockEmployeeFindMany: vi.fn(),
  mockTimesheetFindMany: vi.fn(),
}));

vi.mock("@pspk/db", () => ({
  prisma: {
    employee: { findMany: (...args: unknown[]) => mockEmployeeFindMany(...args) },
    timesheetSubmission: { findMany: (...args: unknown[]) => mockTimesheetFindMany(...args) },
  },
  Prisma: {},
  TimesheetStatus: {},
  ReviewerStatus: {},
}));

vi.mock("@pspk/rbac", () => ({
  assertCan: vi.fn(),
  can: vi.fn(() => true),
}));

import { getTimesheetValidationForPayroll } from "./timesheet.queries";

describe("getTimesheetValidationForPayroll (v2 deterministik)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("melewati pengecekan timesheet dan mengembalikan canProceed=true untuk Payroll THR", async () => {
    const res = await getTimesheetValidationForPayroll(2026, 4, "THR");
    expect(res.canProceed).toBe(true);
    expect(res.blockers).toEqual([]);
    expect(mockEmployeeFindMany).not.toHaveBeenCalled();
  });

  it("tidak membiarkan record REJECTED atau WITHDRAWN lama menutupi pengajuan APPROVED yang baru", async () => {
    mockEmployeeFindMany.mockResolvedValue([
      {
        id: "emp-1",
        fullName: "Rina Peneliti",
        employeeNo: "PSPK-01",
        contracts: [{ hourlyRate: 100000 }],
      },
      {
        id: "emp-2",
        fullName: "Budi Analis",
        employeeNo: "PSPK-02",
        contracts: [{ hourlyRate: 100000 }],
      },
    ]);

    mockTimesheetFindMany.mockResolvedValue([
      // Sudah diurutkan descending by submittedAt: APPROVED lebih baru, REJECTED lebih lama
      {
        id: "ts-new-approved",
        employeeId: "emp-1",
        title: "Timesheet Nov Revisi",
        totalHours: 80,
        status: "APPROVED",
        submittedAt: new Date("2026-11-21T08:00:00Z"),
        reviewers: [{ status: "APPROVED", reviewer: { fullName: "Lead A" } }],
      },
      {
        id: "ts-old-rejected",
        employeeId: "emp-1",
        title: "Timesheet Nov Awal",
        totalHours: 70,
        status: "REJECTED",
        submittedAt: new Date("2026-11-20T08:00:00Z"),
        reviewers: [{ status: "REJECTED", reviewer: { fullName: "Lead A" } }],
      },
      {
        id: "ts-rev-req",
        employeeId: "emp-2",
        title: "Timesheet Budi",
        totalHours: 60,
        status: "REVISION_REQUESTED",
        submittedAt: new Date("2026-11-20T09:00:00Z"),
        reviewers: [{ status: "REVISION_REQUESTED", reviewer: { fullName: "Lead B" } }],
      },
    ]);

    const res = await getTimesheetValidationForPayroll(2026, 11, "REGULAR");
    expect(res.canProceed).toBe(false);
    expect(res.approvedTimesheetsCount).toBe(1);
    expect(res.blockers).toHaveLength(1);
    expect(res.blockers[0]).toMatchObject({
      employeeId: "emp-2",
      submissionId: "ts-rev-req",
      submissionStatus: "REVISION_REQUESTED",
      reason: "PENDING_APPROVAL",
      pendingReviewers: ["Lead B"],
    });
  });

  it("memprioritaskan pengajuan ENTRY di atas SPREADSHEET lama yang sudah APPROVED pada bulan yang sama", async () => {
    mockEmployeeFindMany.mockResolvedValue([
      {
        id: "emp-1",
        fullName: "I Made Aris Danuarta",
        employeeNo: "PSPK-03",
        contracts: [{ hourlyRate: 100000 }],
      },
    ]);

    mockTimesheetFindMany.mockResolvedValue([
      {
        id: "ts-old-sheet",
        employeeId: "emp-1",
        source: "SPREADSHEET",
        title: "Sheet Lama",
        totalHours: 500,
        status: "APPROVED",
        submittedAt: new Date("2026-11-22T08:00:00Z"),
        reviewers: [{ status: "APPROVED", reviewer: { fullName: "Lead A" } }],
      },
      {
        id: "ts-new-entry",
        employeeId: "emp-1",
        source: "ENTRY",
        title: "Timesheet v2 Nov",
        totalHours: 120,
        status: "PENDING",
        submittedAt: new Date("2026-11-21T08:00:00Z"),
        reviewers: [{ status: "PENDING", reviewer: { fullName: "Lead A" } }],
      },
    ]);

    const res = await getTimesheetValidationForPayroll(2026, 11, "REGULAR");
    expect(res.canProceed).toBe(false);
    expect(res.approvedTimesheetsCount).toBe(0);
    expect(res.blockers).toHaveLength(1);
    expect(res.blockers[0]).toMatchObject({
      employeeId: "emp-1",
      submissionId: "ts-new-entry",
      submissionStatus: "PENDING",
      reason: "PENDING_APPROVAL",
      pendingReviewers: ["Lead A"],
    });
  });

  it("hanya menyaring kontrak aktif bertipe HOURLY sehingga peneliti MONTHLY dengan timesheetEnabled tidak memblokir payroll", async () => {
    mockEmployeeFindMany.mockResolvedValue([]);
    const res = await getTimesheetValidationForPayroll(2026, 12, "REGULAR");
    expect(res.canProceed).toBe(true);
    expect(mockEmployeeFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          contracts: {
            some: { status: "ACTIVE", wageType: "HOURLY" },
          },
        }),
      }),
    );
  });
});
