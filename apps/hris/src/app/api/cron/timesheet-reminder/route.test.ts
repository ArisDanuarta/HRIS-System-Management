import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

const {
  mockGetTimesheetConfig,
  mockGetTodayDateString,
  mockGetAvailablePeriods,
  mockDiffCalendarDays,
  mockEmployeeFindMany,
  mockSubmissionFindMany,
  mockNotificationFindMany,
  mockCreateNotification,
} = vi.hoisted(() => ({
  mockGetTimesheetConfig: vi.fn(),
  mockGetTodayDateString: vi.fn(),
  mockGetAvailablePeriods: vi.fn(),
  mockDiffCalendarDays: vi.fn(),
  mockEmployeeFindMany: vi.fn(),
  mockSubmissionFindMany: vi.fn(),
  mockNotificationFindMany: vi.fn(),
  mockCreateNotification: vi.fn(),
}));

vi.mock("@pspk/db", () => ({
  prisma: {
    employee: { findMany: (...args: unknown[]) => mockEmployeeFindMany(...args) },
    timesheetSubmission: { findMany: (...args: unknown[]) => mockSubmissionFindMany(...args) },
    notification: { findMany: (...args: unknown[]) => mockNotificationFindMany(...args) },
  },
  getTimesheetConfig: (...args: unknown[]) => mockGetTimesheetConfig(...args),
  getTodayDateStringInTimeZone: (...args: unknown[]) => mockGetTodayDateString(...args),
  getAvailableTimesheetPeriods: (...args: unknown[]) => mockGetAvailablePeriods(...args),
  diffCalendarDays: (...args: unknown[]) => mockDiffCalendarDays(...args),
}));

vi.mock("@/server/services/notification.service", () => ({
  createNotification: (...args: unknown[]) => mockCreateNotification(...args),
}));

import { POST } from "./route";

describe("POST /api/cron/timesheet-reminder", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.CRON_SECRET = "test-cron-secret-123";
    mockGetTimesheetConfig.mockResolvedValue({
      cutoffDay: 20,
      timezone: "Asia/Jakarta",
    });
    mockGetTodayDateString.mockReturnValue("2026-11-18");
    mockGetAvailablePeriods.mockReturnValue([
      {
        payrollYear: 2026,
        payrollMonth: 11,
        start: "2026-10-21",
        end: "2026-11-20",
      },
    ]);
    mockDiffCalendarDays.mockReturnValue(2);
    mockNotificationFindMany.mockResolvedValue([]);
    mockCreateNotification.mockResolvedValue({ id: "notif-1" });
  });

  it("menolak permintaan tanpa Authorization Bearer CRON_SECRET yang valid (401)", async () => {
    const req = new NextRequest("http://localhost:3001/api/cron/timesheet-reminder", {
      method: "POST",
    });
    const res = await POST(req);
    expect(res.status).toBe(401);
  });

  it("tidak mengirim pengingat bila belum H-2 sebelum cutoff dan force tidak aktif", async () => {
    mockDiffCalendarDays.mockReturnValue(7);

    const req = new NextRequest("http://localhost:3001/api/cron/timesheet-reminder", {
      method: "POST",
      headers: { authorization: "Bearer test-cron-secret-123" },
    });
    const res = await POST(req);
    const body = (await res.json()) as { triggered: boolean; notifiedCount: number };

    expect(res.status).toBe(200);
    expect(body.triggered).toBe(false);
    expect(body.notifiedCount).toBe(0);
    expect(mockEmployeeFindMany).not.toHaveBeenCalled();
  });

  it("mengirim pengingat pada H-2 hanya ke pegawai HOURLY yang belum mengajukan atau berstatus REVISION_REQUESTED", async () => {
    mockEmployeeFindMany.mockResolvedValue([
      { id: "emp-missing", userId: "u-missing", fullName: "Ani Belum Kirim" },
      { id: "emp-rev", userId: "u-rev", fullName: "Budi Revisi" },
      { id: "emp-ok", userId: "u-ok", fullName: "Cici Sudah Kirim" },
      { id: "emp-dedupe", userId: "u-dedupe", fullName: "Dedi Sudah Diingatkan" },
    ]);

    mockSubmissionFindMany.mockResolvedValue([
      { employeeId: "emp-rev", status: "REVISION_REQUESTED" },
      { employeeId: "emp-ok", status: "PENDING" },
    ]);

    mockNotificationFindMany.mockResolvedValue([{ userId: "u-dedupe" }]);

    const req = new NextRequest("http://localhost:3001/api/cron/timesheet-reminder", {
      method: "POST",
      headers: { authorization: "Bearer test-cron-secret-123" },
    });
    const res = await POST(req);
    const body = (await res.json()) as {
      triggered: boolean;
      notifiedCount: number;
      skippedCount: number;
    };

    expect(res.status).toBe(200);
    expect(body.triggered).toBe(true);
    expect(body.notifiedCount).toBe(2);
    expect(body.skippedCount).toBe(2);
    expect(mockCreateNotification).toHaveBeenCalledTimes(2);
    expect(mockCreateNotification).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: "u-missing",
        title: "Pengingat Pengajuan Timesheet",
      }),
    );
    expect(mockCreateNotification).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: "u-rev",
        title: "Pengingat Revisi Timesheet",
      }),
    );
  });
});
