import { describe, it, expect, vi, beforeEach } from "vitest";
import { getOffboardingImpact } from "./impact";

function createImpactDb() {
  return {
    offboardingCase: {
      findUnique: vi.fn(),
    },
    employee: {
      count: vi.fn().mockResolvedValue(0),
    },
    timesheetReviewer: {
      count: vi.fn().mockResolvedValue(0),
    },
    leaveRequest: {
      count: vi.fn().mockResolvedValue(0),
    },
    performanceReview: {
      count: vi.fn().mockResolvedValue(0),
    },
    application: {
      count: vi.fn().mockResolvedValue(0),
    },
    payrollPeriod: {
      findUnique: vi.fn().mockResolvedValue({ id: "pay-1", status: "PUBLISHED" }),
    },
    employmentContract: {
      findFirst: vi.fn().mockResolvedValue(null),
    },
  };
}

describe("impact.ts - Peringatan Dampak Lintas Modul", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("mengembalikan daftar kosong bila tidak ada dampak lintas modul", async () => {
    const db = createImpactDb();
    db.offboardingCase.findUnique.mockResolvedValueOnce({
      id: "case-1",
      employeeId: "emp-1",
      type: "RESIGNATION",
      requestedLastDate: new Date("2027-01-31T00:00:00.000Z"),
      hasServiceBond: false,
      exitInterview: {
        scheduledAt: new Date("2027-01-25T03:00:00.000Z"), // H-6, aman
        completedAt: null,
      },
    });

    const warnings = await getOffboardingImpact("case-1", db as never);
    expect(warnings).toEqual([]);
  });

  it("melaporkan seluruh peringatan dampak relevan beserta tautannya tanpa data sensitif", async () => {
    const db = createImpactDb();
    db.offboardingCase.findUnique.mockResolvedValueOnce({
      id: "case-2",
      employeeId: "emp-2",
      type: "RESIGNATION",
      requestedLastDate: new Date("2027-01-31T00:00:00.000Z"),
      hasServiceBond: true,
      exitInterview: {
        scheduledAt: new Date("2027-01-30T03:00:00.000Z"), // H-1 -> lewat H-3
        completedAt: null,
      },
    });
    db.employee.count.mockResolvedValueOnce(2);
    db.timesheetReviewer.count.mockResolvedValueOnce(3);
    db.leaveRequest.count.mockResolvedValueOnce(1);
    db.performanceReview.count.mockResolvedValueOnce(2);
    db.application.count.mockResolvedValueOnce(1);
    db.payrollPeriod.findUnique.mockResolvedValueOnce({ id: "pay-2", status: "DRAFT" });
    db.employmentContract.findFirst.mockResolvedValueOnce({ id: "ctr-pkwt-1" });

    const warnings = await getOffboardingImpact("case-2", db as never);
    const keys = warnings.map((w) => w.key);

    expect(keys).toEqual(
      expect.arrayContaining([
        "direct_reports",
        "timesheet_reviewer",
        "pending_leave",
        "performance_review",
        "recruitment_reviewer",
        "payroll_period",
        "pkwt_resign",
        "service_bond",
        "interview_late",
      ]),
    );
    expect(warnings.find((w) => w.key === "direct_reports")?.href).toBe("/karyawan");
    expect(warnings.find((w) => w.key === "payroll_period")?.href).toBe("/payroll");
    expect(warnings.find((w) => w.key === "interview_late")?.href).toBe(
      "/offboarding/case-2?tab=exit-interview",
    );
    expect(db.timesheetReviewer.count).toHaveBeenCalledWith({
      where: {
        reviewerId: "emp-2",
        status: { in: ["PENDING", "IN_REVIEW"] },
        submission: { status: { in: ["PENDING", "IN_REVIEW"] } },
      },
    });
  });

  it("tidak memunculkan peringatan PKWT-resign untuk tipe CONTRACT_END", async () => {
    const db = createImpactDb();
    db.offboardingCase.findUnique.mockResolvedValueOnce({
      id: "case-3",
      employeeId: "emp-3",
      type: "CONTRACT_END",
      requestedLastDate: new Date("2027-01-31T00:00:00.000Z"),
      hasServiceBond: false,
      exitInterview: null,
    });
    db.employmentContract.findFirst.mockResolvedValueOnce({ id: "ctr-pkwt-1" });

    const warnings = await getOffboardingImpact("case-3", db as never);
    expect(warnings.some((w) => w.key === "pkwt_resign")).toBe(false);
  });

  it("melempar error bila kasus tidak ditemukan", async () => {
    const db = createImpactDb();
    db.offboardingCase.findUnique.mockResolvedValueOnce(null);

    await expect(getOffboardingImpact("case-missing", db as never)).rejects.toThrow(
      /tidak ditemukan/i,
    );
  });
});
