import { describe, it, expect, vi, beforeEach } from "vitest";

const {
  mockLeaveFindMany,
  mockTsReviewerFindMany,
  mockOffbFindMany,
  mockUserRoleFindMany,
  mockOutboxCreateMany,
} = vi.hoisted(() => ({
  mockLeaveFindMany: vi.fn(),
  mockTsReviewerFindMany: vi.fn(),
  mockOffbFindMany: vi.fn(),
  mockUserRoleFindMany: vi.fn(),
  mockOutboxCreateMany: vi.fn(),
}));

vi.mock("@pspk/db", async () => {
  const actual = await vi.importActual<typeof import("@pspk/db")>("@pspk/db");
  return {
    ...actual,
    prisma: {
      leaveRequest: { findMany: mockLeaveFindMany },
      timesheetReviewer: { findMany: mockTsReviewerFindMany },
      offboardingCase: { findMany: mockOffbFindMany },
      userRole: { findMany: mockUserRoleFindMany },
      emailOutbox: { createMany: mockOutboxCreateMany },
    },
  };
});

import { runPendingApprovalReminderJob } from "./approval-reminder.service";

describe("approval-reminder.service.ts", () => {
  const now = new Date("2026-12-30T01:30:00.000Z"); // 08:30 WIB

  beforeEach(() => {
    vi.clearAllMocks();
    mockLeaveFindMany.mockResolvedValue([]);
    mockTsReviewerFindMany.mockResolvedValue([]);
    mockOffbFindMany.mockResolvedValue([]);
    mockUserRoleFindMany.mockResolvedValue([
      {
        userId: "u-hr-1",
        user: {
          name: "Siti HR",
          email: "hr@pspk.id",
          employee: { fullName: "Siti HR", workEmail: "hr@pspk.id", personalEmail: null },
        },
      },
    ]);
    mockOutboxCreateMany.mockImplementation(async ({ data }: { data: unknown[] }) => ({
      count: data.length,
    }));
  });

  it("menggabungkan beberapa pengajuan cuti pending > 2 hari untuk manajer yang sama menjadi 1 email pengingat", async () => {
    mockLeaveFindMany.mockResolvedValueOnce([
      {
        id: "lr-1",
        employee: {
          fullName: "Budi",
          userId: "u-budi",
          manager: {
            fullName: "Dian Manajer",
            workEmail: "dian@pspk.id",
            personalEmail: null,
            userId: "u-dian",
            user: { email: "dian@pspk.id", isActive: true },
          },
        },
      },
      {
        id: "lr-2",
        employee: {
          fullName: "Sari",
          userId: "u-sari",
          manager: {
            fullName: "Dian Manajer",
            workEmail: "dian@pspk.id",
            personalEmail: null,
            userId: "u-dian",
            user: { email: "dian@pspk.id", isActive: true },
          },
        },
      },
    ]);

    const res = await runPendingApprovalReminderJob({ now, thresholdDays: 2 });

    expect(res.leaveRemindersQueued).toBe(1);
    expect(res.totalQueued).toBe(1);
    const leaveRows = mockOutboxCreateMany.mock.calls[0]?.[0]?.data;
    expect(leaveRows).toHaveLength(1);
    expect(leaveRows[0]).toMatchObject({
      dedupeKey: "reminder:leave:2026-12-30:u-dian",
      eventType: "LEAVE_PENDING_REMINDER",
      expectedStatus: null,
      recipientEmail: "dian@pspk.id",
    });
    expect(leaveRows[0].payload.summaryText).toContain("2 pengajuan cuti");
  });

  it("mengirim pengingat timesheet dan offboarding hanya untuk kasus yang melewati 2 hari", async () => {
    mockTsReviewerFindMany.mockResolvedValueOnce([
      {
        submissionId: "ts-1",
        reviewerId: "emp-mgr-1",
        reviewer: {
          id: "emp-mgr-1",
          fullName: "Dian Manajer",
          workEmail: "dian@pspk.id",
          personalEmail: null,
          userId: "u-dian",
          user: { email: "dian@pspk.id", isActive: true },
        },
        submission: {
          id: "ts-1",
          title: "Timesheet Des 2026",
          employee: { fullName: "Andi Peneliti" },
        },
      },
    ]);

    mockOffbFindMany.mockResolvedValueOnce([
      {
        // Sudah menunggu > 2 hari (3 hari lalu) -> harus diingatkan
        id: "case-old",
        status: "PENDING_APPROVAL",
        submittedAt: new Date("2026-12-20T00:00:00.000Z"),
        managerDecidedAt: new Date("2026-12-21T00:00:00.000Z"),
        updatedAt: new Date("2026-12-27T00:00:00.000Z"),
        employee: { fullName: "Raka", userId: "u-raka" },
        approverManager: null,
        finalApprover: {
          fullName: "Nisa Direktur",
          workEmail: "direktur@pspk.id",
          personalEmail: null,
          userId: "u-dir",
          user: { email: "direktur@pspk.id", isActive: true },
        },
      },
      {
        // Baru 1 hari menunggu -> tidak boleh diingatkan
        id: "case-fresh",
        status: "PENDING_HR",
        submittedAt: new Date("2026-12-29T00:00:00.000Z"),
        managerDecidedAt: new Date("2026-12-29T10:00:00.000Z"),
        updatedAt: new Date("2026-12-29T10:00:00.000Z"),
        employee: { fullName: "Baru", userId: "u-baru" },
        approverManager: null,
        finalApprover: null,
      },
    ]);

    const res = await runPendingApprovalReminderJob({ now, thresholdDays: 2 });

    expect(res.leaveRemindersQueued).toBe(0);
    expect(res.timesheetRemindersQueued).toBe(1);
    expect(res.offboardingRemindersQueued).toBe(1);
    expect(res.totalQueued).toBe(2);

    const allQueuedRows = mockOutboxCreateMany.mock.calls.flatMap(
      (call) => (call[0] as { data: Array<Record<string, unknown>> }).data,
    );
    expect(allQueuedRows).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          dedupeKey: "reminder:timesheet:2026-12-30:u-dian",
          expectedStatus: "PENDING,IN_REVIEW",
          recipientEmail: "dian@pspk.id",
        }),
        expect.objectContaining({
          dedupeKey: "reminder:offboarding:2026-12-30:nonhr:u-dir",
          expectedStatus: "PENDING_APPROVAL",
          recipientEmail: "direktur@pspk.id",
        }),
      ]),
    );
  });
});
