import { describe, it, expect, vi, beforeEach } from "vitest";
import { getWorkCalendarEvents } from "./calendar.queries";
import { getStaffPerformanceReview } from "./performance.queries";
import { prisma } from "@pspk/db";

vi.mock("@pspk/db", () => ({
  prisma: {
    leaveRequest: { findMany: vi.fn() },
    holiday: { findMany: vi.fn() },
    calendarEvent: { findMany: vi.fn() },
    performancePeriod: { findFirst: vi.fn(), findUnique: vi.fn() },
    performanceReview: { findUnique: vi.fn(), create: vi.fn(), update: vi.fn() },
    employee: { findUnique: vi.fn(), findFirst: vi.fn() },
    performanceGoal: { count: vi.fn(), findMany: vi.fn() },
  },
}));

describe("Filter pegawai aktif pada kalender kerja & defaultManager kinerja", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("getWorkCalendarEvents menyaring cuti APPROVED hanya untuk pegawai aktif (non-RESIGNED/TERMINATED)", async () => {
    vi.mocked(prisma.leaveRequest.findMany).mockResolvedValueOnce([] as never);
    vi.mocked(prisma.holiday.findMany).mockResolvedValueOnce([] as never);
    vi.mocked(prisma.calendarEvent.findMany).mockResolvedValueOnce([] as never);

    await getWorkCalendarEvents(2026, 12, "emp-1", {
      departmentId: "dept-1",
      isHrOrAdmin: false,
    });

    expect(prisma.leaveRequest.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          status: "APPROVED",
          employee: {
            deletedAt: null,
            status: { in: ["ACTIVE", "PROBATION", "ON_LEAVE"] },
            currentDepartmentId: "dept-1",
          },
        }),
      }),
    );
  });

  it("getStaffPerformanceReview mencari defaultManager dengan filter status ACTIVE dan deletedAt null", async () => {
    vi.mocked(prisma.performancePeriod.findFirst).mockResolvedValueOnce({
      id: "per-1",
      name: "Semester 2 2026",
      startDate: new Date("2026-07-01"),
      endDate: new Date("2026-12-31"),
      status: "OPEN",
    } as never);
    vi.mocked(prisma.performanceReview.findUnique).mockResolvedValueOnce(null as never);
    vi.mocked(prisma.employee.findUnique).mockResolvedValueOnce({ managerId: null } as never);
    vi.mocked(prisma.employee.findFirst).mockResolvedValueOnce({ id: "emp-kepala" } as never);
    vi.mocked(prisma.performanceReview.create).mockResolvedValueOnce({
      id: "rev-1",
      employeeId: "emp-staf",
      periodId: "per-1",
      reviewerId: "emp-kepala",
      status: "DRAFT",
      selfSummary: null,
      managerSummary: null,
      overallScore: null,
      submittedAt: null,
      reviewedAt: null,
      finalizedAt: null,
      createdAt: new Date("2026-12-01"),
      updatedAt: new Date("2026-12-01"),
      period: {
        id: "per-1",
        name: "Semester 2 2026",
        startDate: new Date("2026-07-01"),
        endDate: new Date("2026-12-31"),
        status: "OPEN",
      },
      reviewer: {
        id: "emp-kepala",
        fullName: "Kepala Divisi",
        currentPosition: { title: "Kepala Riset" },
      },
    } as never);
    vi.mocked(prisma.performanceGoal.findMany).mockResolvedValueOnce([] as never);

    await getStaffPerformanceReview("emp-staf");

    expect(prisma.employee.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          status: "ACTIVE",
          deletedAt: null,
        }),
      }),
    );
  });
});
