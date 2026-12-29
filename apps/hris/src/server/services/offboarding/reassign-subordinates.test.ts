import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  computeBlockedManagerIds,
  wouldCreateReportingCycle,
  reassignSubordinatesInTx,
  type HierarchyEdge,
} from "./reassign-subordinates";

const { mockWriteAudit } = vi.hoisted(() => ({
  mockWriteAudit: vi.fn(),
}));

vi.mock("@pspk/db", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@pspk/db")>();
  return {
    ...actual,
    writeAudit: mockWriteAudit,
  };
});

function createMockTx() {
  return {
    offboardingCase: {
      findUnique: vi.fn(),
      findFirst: vi.fn().mockResolvedValue(null),
      findMany: vi.fn().mockResolvedValue([]),
      updateMany: vi.fn().mockResolvedValue({ count: 0 }),
    },
    employee: {
      findUnique: vi.fn(),
      findMany: vi.fn().mockResolvedValue([]),
      updateMany: vi.fn().mockResolvedValue({ count: 0 }),
    },
    performanceReview: {
      updateMany: vi.fn().mockResolvedValue({ count: 0 }),
      count: vi.fn().mockResolvedValue(0),
    },
    timesheetReviewer: {
      findMany: vi.fn().mockResolvedValue([]),
      update: vi.fn().mockResolvedValue({}),
      delete: vi.fn().mockResolvedValue({}),
    },
    timesheetSubmission: {
      update: vi.fn().mockResolvedValue({}),
    },
    timesheetReviewEvent: {
      create: vi.fn().mockResolvedValue({}),
    },
    offboardingEvent: {
      create: vi.fn().mockResolvedValue({}),
      createMany: vi.fn().mockResolvedValue({ count: 0 }),
    },
    userRole: {
      findMany: vi.fn().mockResolvedValue([]),
    },
    notification: {
      createMany: vi.fn().mockResolvedValue({ count: 0 }),
    },
  };
}

const DEFAULT_ACTOR = {
  userId: "usr-hr-1",
  userEmail: "hr@pspk.id",
  userName: "Admin HR",
  ip: "127.0.0.1",
  userAgent: "Vitest",
};

describe("reassign-subordinates.ts - Helper Graf Anti-Siklus", () => {
  const hierarchy: HierarchyEdge[] = [
    { id: "dir", managerId: null },
    { id: "mgr-old", managerId: "dir" },
    { id: "mgr-other", managerId: "dir" },
    { id: "b1", managerId: "mgr-old" },
    { id: "b2", managerId: "mgr-old" },
    { id: "c1", managerId: "b1" },
    { id: "d1", managerId: "c1" },
    { id: "c2", managerId: "b2" },
  ];

  it("memblokir atasan lama, bawahan terpilih, dan seluruh keturunan multi-level di bawah mereka", () => {
    const blocked = computeBlockedManagerIds({
      oldManagerId: "mgr-old",
      selectedSubordinateIds: ["b1", "b2"],
      hierarchy,
    });

    expect(blocked.has("mgr-old")).toBe(true);
    expect(blocked.has("b1")).toBe(true);
    expect(blocked.has("b2")).toBe(true);
    expect(blocked.has("c1")).toBe(true);
    expect(blocked.has("d1")).toBe(true);
    expect(blocked.has("c2")).toBe(true);
    expect(blocked.has("dir")).toBe(false);
    expect(blocked.has("mgr-other")).toBe(false);
  });

  it("mengizinkan bawahan yang dilepas centangnya (skenario promosi B1 untuk membawahi B2)", () => {
    const blocked = computeBlockedManagerIds({
      oldManagerId: "mgr-old",
      selectedSubordinateIds: ["b2"],
      hierarchy,
    });

    expect(blocked.has("mgr-old")).toBe(true);
    expect(blocked.has("b2")).toBe(true);
    expect(blocked.has("c2")).toBe(true);
    expect(blocked.has("b1")).toBe(false);
    expect(blocked.has("c1")).toBe(false);
    expect(blocked.has("d1")).toBe(false);

    expect(
      wouldCreateReportingCycle({
        newManagerId: "b1",
        oldManagerId: "mgr-old",
        selectedSubordinateIds: ["b2"],
        hierarchy,
      }),
    ).toBe(false);
  });

  it("mendeteksi siklus langsung, siklus multi-level (cucu/cicit), dan aman pada data korup melingkar", () => {
    expect(
      wouldCreateReportingCycle({
        newManagerId: "mgr-old",
        oldManagerId: "mgr-old",
        selectedSubordinateIds: ["b1"],
        hierarchy,
      }),
    ).toBe(true);

    expect(
      wouldCreateReportingCycle({
        newManagerId: "d1",
        oldManagerId: "mgr-old",
        selectedSubordinateIds: ["b1"],
        hierarchy,
      }),
    ).toBe(true);

    expect(
      wouldCreateReportingCycle({
        newManagerId: "mgr-other",
        oldManagerId: "mgr-old",
        selectedSubordinateIds: ["b1", "b2"],
        hierarchy,
      }),
    ).toBe(false);

    // Data graf lama korup (x <-> y) tidak boleh menyebabkan infinite loop
    const corrupted: HierarchyEdge[] = [
      { id: "x", managerId: "y" },
      { id: "y", managerId: "x" },
      { id: "mgr-old", managerId: null },
      { id: "b1", managerId: "mgr-old" },
    ];
    expect(
      wouldCreateReportingCycle({
        newManagerId: "x",
        oldManagerId: "mgr-old",
        selectedSubordinateIds: ["b1"],
        hierarchy: corrupted,
      }),
    ).toBe(false);
  });
});

describe("reassign-subordinates.ts - reassignSubordinatesInTx", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("mengalihkan bawahan, kinerja terbuka, timesheet, offboarding aktif bawahan, audit log, dan notifikasi dalam satu transaksi", async () => {
    const tx = createMockTx();

    tx.offboardingCase.findUnique.mockResolvedValueOnce({
      id: "case-1",
      employeeId: "mgr-old",
      status: "IN_PROGRESS",
      employee: { id: "mgr-old", fullName: "Budi Lama", employeeNo: "PSPK-001" },
    });

    tx.employee.findUnique.mockResolvedValueOnce({
      id: "mgr-new",
      fullName: "Sari Baru",
      employeeNo: "PSPK-002",
      status: "ACTIVE",
      deletedAt: null,
      userId: "usr-mgr-new",
      currentPosition: { title: "Lead Riset" },
      user: {
        isActive: true,
        roles: [
          {
            role: {
              key: "manager",
              permissions: [
                { permission: { key: "hris.leave.approve:team" } },
                { permission: { key: "hris.timesheet.review:team" } },
              ],
            },
          },
        ],
      },
    });

    // Cek atasan baru tidak sedang offboarding aktif
    tx.offboardingCase.findFirst.mockResolvedValueOnce(null);

    // Panggilan 1 employee.findMany: validasi bawahan terpilih
    tx.employee.findMany
      .mockResolvedValueOnce([
        { id: "b1", fullName: "Ani", employeeNo: "PSPK-010", userId: "usr-b1", user: { isActive: true } },
        { id: "b2", fullName: "Dedi", employeeNo: "PSPK-011", userId: "usr-b2", user: { isActive: true } },
      ])
      // Panggilan 2 employee.findMany: seluruh hierarki aktif untuk cek siklus
      .mockResolvedValueOnce([
        { id: "dir", managerId: null },
        { id: "mgr-old", managerId: "dir" },
        { id: "mgr-new", managerId: "dir" },
        { id: "b1", managerId: "mgr-old" },
        { id: "b2", managerId: "mgr-old" },
      ]);

    tx.employee.updateMany.mockResolvedValueOnce({ count: 2 });
    tx.performanceReview.updateMany.mockResolvedValueOnce({ count: 1 });
    tx.performanceReview.count.mockResolvedValueOnce(1); // 1 MANAGER_REVIEW dipertahankan

    // 1 baris timesheetReviewer aktif milik oldManager (belum ada newManager di submission itu)
    tx.timesheetReviewer.findMany
      .mockResolvedValueOnce([
        {
          id: "tr-1",
          submissionId: "ts-1",
          reviewerId: "mgr-old",
          status: "IN_REVIEW",
          submission: { id: "ts-1", employeeId: "b1", status: "IN_REVIEW" },
        },
      ])
      // Cek existing reviewers pada submission ts-1
      .mockResolvedValueOnce([
        { id: "tr-1", submissionId: "ts-1", reviewerId: "mgr-old", status: "IN_REVIEW" },
      ]);

    // 1 kasus offboarding aktif milik bawahan b2
    tx.offboardingCase.findMany.mockResolvedValueOnce([
      { id: "case-sub-b2", employeeId: "b2", status: "PENDING_MANAGER" },
    ]);
    tx.offboardingCase.updateMany.mockResolvedValueOnce({ count: 1 });

    const res = await reassignSubordinatesInTx(tx as never, {
      caseId: "case-1",
      subordinateIds: ["b1", "b2"],
      newManagerId: "mgr-new",
      actor: DEFAULT_ACTOR,
    });

    expect(res).toEqual({
      oldManagerName: "Budi Lama",
      newManagerName: "Sari Baru",
      reassignedCount: 2,
      reassignedNames: ["Ani", "Dedi"],
      performanceReviewsMoved: 1,
      performanceReviewsKeptManagerReview: 1,
      timesheetReviewsMoved: 1,
      timesheetReviewsDeduplicated: 0,
      timesheetReviewsSkippedNoPermission: 0,
      offboardingCasesMoved: 1,
      newManagerNeedsManagerRole: false,
      itNotifiedForRoleActivation: false,
    });

    expect(tx.employee.updateMany).toHaveBeenCalledWith({
      where: { id: { in: ["b1", "b2"] }, managerId: "mgr-old" },
      data: { managerId: "mgr-new" },
    });
    expect(tx.performanceReview.updateMany).toHaveBeenCalledWith({
      where: {
        employeeId: { in: ["b1", "b2"] },
        reviewerId: "mgr-old",
        status: { in: ["DRAFT", "SELF_REVIEW"] },
        period: { status: "OPEN" },
      },
      data: { reviewerId: "mgr-new" },
    });
    expect(tx.timesheetReviewer.update).toHaveBeenCalledWith({
      where: { id: "tr-1" },
      data: { reviewerId: "mgr-new", status: "PENDING", actionAt: null },
    });
    expect(tx.offboardingCase.updateMany).toHaveBeenCalledWith({
      where: { id: { in: ["case-sub-b2"] }, approverManagerId: "mgr-old" },
      data: { approverManagerId: "mgr-new" },
    });
    expect(tx.offboardingEvent.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          caseId: "case-1",
          action: "REASSIGN_SUBORDINATES",
        }),
      }),
    );
    expect(mockWriteAudit).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "REASSIGN_SUBORDINATES",
        entityType: "OffboardingCase",
        entityId: "case-1",
      }),
      tx,
    );
    // 2 notifikasi bawahan + 1 notifikasi ringkasan ke atasan baru = 3
    expect(tx.notification.createMany).toHaveBeenCalledTimes(1);
    const notifArgs = tx.notification.createMany.mock.calls[0]?.[0];
    expect(notifArgs.data).toHaveLength(3);
  });

  it("menangani duplikasi TimesheetReviewer tanpa crash dan menaikkan submission ke APPROVED bila reviewer tersisa sudah APPROVED", async () => {
    const tx = createMockTx();

    tx.offboardingCase.findUnique.mockResolvedValueOnce({
      id: "case-1",
      employeeId: "mgr-old",
      status: "IN_PROGRESS",
      employee: { id: "mgr-old", fullName: "Budi Lama", employeeNo: "PSPK-001" },
    });
    tx.employee.findUnique.mockResolvedValueOnce({
      id: "mgr-new",
      fullName: "Sari Baru",
      employeeNo: "PSPK-002",
      status: "ACTIVE",
      deletedAt: null,
      userId: "usr-mgr-new",
      currentPosition: { title: "Lead" },
      user: {
        isActive: true,
        roles: [
          {
            role: {
              key: "manager",
              permissions: [
                { permission: { key: "hris.leave.approve:team" } },
                { permission: { key: "hris.timesheet.review:team" } },
              ],
            },
          },
        ],
      },
    });
    tx.employee.findMany
      .mockResolvedValueOnce([
        { id: "b1", fullName: "Ani", employeeNo: "PSPK-010", userId: "usr-b1", user: { isActive: true } },
      ])
      .mockResolvedValueOnce([
        { id: "mgr-old", managerId: null },
        { id: "mgr-new", managerId: null },
        { id: "b1", managerId: "mgr-old" },
      ]);
    tx.employee.updateMany.mockResolvedValueOnce({ count: 1 });

    // Pengajuan ts-dup punya 2 penilai: mgr-old (PENDING) dan mgr-new (APPROVED)
    tx.timesheetReviewer.findMany
      .mockResolvedValueOnce([
        {
          id: "tr-old",
          submissionId: "ts-dup",
          reviewerId: "mgr-old",
          status: "PENDING",
          submission: { id: "ts-dup", employeeId: "b1", status: "IN_REVIEW" },
        },
      ])
      .mockResolvedValueOnce([
        { id: "tr-old", submissionId: "ts-dup", reviewerId: "mgr-old", status: "PENDING" },
        { id: "tr-new", submissionId: "ts-dup", reviewerId: "mgr-new", status: "APPROVED" },
      ]);

    const res = await reassignSubordinatesInTx(tx as never, {
      caseId: "case-1",
      subordinateIds: ["b1"],
      newManagerId: "mgr-new",
      actor: DEFAULT_ACTOR,
    });

    expect(res.timesheetReviewsMoved).toBe(0);
    expect(res.timesheetReviewsDeduplicated).toBe(1);
    expect(tx.timesheetReviewer.update).not.toHaveBeenCalled();
    expect(tx.timesheetReviewer.delete).toHaveBeenCalledWith({ where: { id: "tr-old" } });
    expect(tx.timesheetSubmission.update).toHaveBeenCalledWith({
      where: { id: "ts-dup" },
      data: expect.objectContaining({ status: "APPROVED", approvedAt: expect.any(Date) }),
    });
    expect(tx.timesheetReviewEvent.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          submissionId: "ts-dup",
          action: "HR_ADJUSTED",
        }),
      }),
    );
  });

  it("tetap mengalihkan struktur ke pegawai non-manager, melewati TimesheetReviewer, dan mengirim notifikasi ke Admin IT", async () => {
    const tx = createMockTx();

    tx.offboardingCase.findUnique.mockResolvedValueOnce({
      id: "case-1",
      employeeId: "mgr-old",
      status: "IN_PROGRESS",
      employee: { id: "mgr-old", fullName: "Budi Lama", employeeNo: "PSPK-001" },
    });
    tx.employee.findUnique.mockResolvedValueOnce({
      id: "emp-staff",
      fullName: "Raka Senior",
      employeeNo: "PSPK-009",
      status: "ACTIVE",
      deletedAt: null,
      userId: "usr-raka",
      currentPosition: { title: "Peneliti Senior" },
      user: {
        isActive: true,
        roles: [
          {
            role: {
              key: "staff",
              permissions: [{ permission: { key: "hris.leave.create:own" } }],
            },
          },
        ],
      },
    });
    tx.employee.findMany
      .mockResolvedValueOnce([
        { id: "b1", fullName: "Ani", employeeNo: "PSPK-010", userId: "usr-b1", user: { isActive: true } },
      ])
      .mockResolvedValueOnce([
        { id: "mgr-old", managerId: null },
        { id: "emp-staff", managerId: null },
        { id: "b1", managerId: "mgr-old" },
      ]);
    tx.employee.updateMany.mockResolvedValueOnce({ count: 1 });
    tx.timesheetReviewer.findMany.mockResolvedValueOnce([
      {
        id: "tr-1",
        submissionId: "ts-1",
        reviewerId: "mgr-old",
        status: "PENDING",
        submission: { id: "ts-1", employeeId: "b1", status: "PENDING" },
      },
    ]);
    tx.userRole.findMany.mockResolvedValueOnce([{ userId: "usr-it-1" }, { userId: "usr-it-2" }]);

    const res = await reassignSubordinatesInTx(tx as never, {
      caseId: "case-1",
      subordinateIds: ["b1"],
      newManagerId: "emp-staff",
      actor: DEFAULT_ACTOR,
    });

    expect(res.reassignedCount).toBe(1);
    expect(res.timesheetReviewsMoved).toBe(0);
    expect(res.timesheetReviewsSkippedNoPermission).toBe(1);
    expect(res.newManagerNeedsManagerRole).toBe(true);
    expect(res.itNotifiedForRoleActivation).toBe(true);
    expect(tx.timesheetReviewer.update).not.toHaveBeenCalled();

    // Cek notifikasi ke Admin IT dikirim
    const allNotifData = tx.notification.createMany.mock.calls.flatMap((c) => c[0].data);
    const itNotifs = allNotifData.filter(
      (n: { userId: string; type: string }) =>
        (n.userId === "usr-it-1" || n.userId === "usr-it-2") && n.type === "ACTION_REQUIRED",
    );
    expect(itNotifs).toHaveLength(2);
  });

  it("menolak jika atasan baru sedang cuti panjang (ON_LEAVE) atau sedang proses offboarding", async () => {
    const tx = createMockTx();

    tx.offboardingCase.findUnique.mockResolvedValueOnce({
      id: "case-1",
      employeeId: "mgr-old",
      status: "IN_PROGRESS",
      employee: { id: "mgr-old", fullName: "Budi Lama", employeeNo: "PSPK-001" },
    });
    tx.employee.findUnique.mockResolvedValueOnce({
      id: "mgr-leave",
      fullName: "Nia Cuti",
      employeeNo: "PSPK-005",
      status: "ON_LEAVE",
      deletedAt: null,
      userId: "usr-nia",
      currentPosition: null,
      user: { isActive: true, roles: [] },
    });

    await expect(
      reassignSubordinatesInTx(tx as never, {
        caseId: "case-1",
        subordinateIds: ["b1"],
        newManagerId: "mgr-leave",
        actor: DEFAULT_ACTOR,
      }),
    ).rejects.toThrow(/aktif/i);

    // Uji sedang offboarding aktif
    const tx2 = createMockTx();
    tx2.offboardingCase.findUnique.mockResolvedValueOnce({
      id: "case-1",
      employeeId: "mgr-old",
      status: "IN_PROGRESS",
      employee: { id: "mgr-old", fullName: "Budi Lama", employeeNo: "PSPK-001" },
    });
    tx2.employee.findUnique.mockResolvedValueOnce({
      id: "mgr-exiting",
      fullName: "Tono Keluar",
      employeeNo: "PSPK-006",
      status: "ACTIVE",
      deletedAt: null,
      userId: "usr-tono",
      currentPosition: null,
      user: { isActive: true, roles: [] },
    });
    tx2.offboardingCase.findFirst.mockResolvedValueOnce({ id: "case-other" });

    await expect(
      reassignSubordinatesInTx(tx2 as never, {
        caseId: "case-1",
        subordinateIds: ["b1"],
        newManagerId: "mgr-exiting",
        actor: DEFAULT_ACTOR,
      }),
    ).rejects.toThrow(/offboarding/i);
  });

  it("menolak jika terjadi race condition (bawahan sudah dipindahkan) atau terbentuk siklus multi-level", async () => {
    // 1. Race condition: minta 2 bawahan tapi di DB tinggal 1
    const txRace = createMockTx();
    txRace.offboardingCase.findUnique.mockResolvedValueOnce({
      id: "case-1",
      employeeId: "mgr-old",
      status: "IN_PROGRESS",
      employee: { id: "mgr-old", fullName: "Budi Lama", employeeNo: "PSPK-001" },
    });
    txRace.employee.findUnique.mockResolvedValueOnce({
      id: "mgr-new",
      fullName: "Sari Baru",
      employeeNo: "PSPK-002",
      status: "ACTIVE",
      deletedAt: null,
      userId: "usr-mgr-new",
      currentPosition: null,
      user: { isActive: true, roles: [] },
    });
    txRace.employee.findMany.mockResolvedValueOnce([
      { id: "b1", fullName: "Ani", employeeNo: "PSPK-010", userId: "usr-b1", user: { isActive: true } },
    ]);

    await expect(
      reassignSubordinatesInTx(txRace as never, {
        caseId: "case-1",
        subordinateIds: ["b1", "b2"],
        newManagerId: "mgr-new",
        actor: DEFAULT_ACTOR,
      }),
    ).rejects.toThrow(/muat ulang/i);
    expect(txRace.employee.updateMany).not.toHaveBeenCalled();

    // 2. Siklus multi-level (newManagerId = c1 adalah bawahan dari b1)
    const txCycle = createMockTx();
    txCycle.offboardingCase.findUnique.mockResolvedValueOnce({
      id: "case-1",
      employeeId: "mgr-old",
      status: "IN_PROGRESS",
      employee: { id: "mgr-old", fullName: "Budi Lama", employeeNo: "PSPK-001" },
    });
    txCycle.employee.findUnique.mockResolvedValueOnce({
      id: "c1",
      fullName: "Cucu Satu",
      employeeNo: "PSPK-020",
      status: "ACTIVE",
      deletedAt: null,
      userId: "usr-c1",
      currentPosition: null,
      user: { isActive: true, roles: [] },
    });
    txCycle.employee.findMany
      .mockResolvedValueOnce([
        { id: "b1", fullName: "Ani", employeeNo: "PSPK-010", userId: "usr-b1", user: { isActive: true } },
      ])
      .mockResolvedValueOnce([
        { id: "mgr-old", managerId: null },
        { id: "b1", managerId: "mgr-old" },
        { id: "c1", managerId: "b1" },
      ]);

    await expect(
      reassignSubordinatesInTx(txCycle as never, {
        caseId: "case-1",
        subordinateIds: ["b1"],
        newManagerId: "c1",
        actor: DEFAULT_ACTOR,
      }),
    ).rejects.toThrow(/berputar|melingkar/i);
    expect(txCycle.employee.updateMany).not.toHaveBeenCalled();
  });

  it("menolak bila kasus offboarding sudah ditutup atau atasan baru sama dengan atasan lama", async () => {
    const txClosed = createMockTx();
    txClosed.offboardingCase.findUnique.mockResolvedValueOnce({
      id: "case-closed",
      employeeId: "mgr-old",
      status: "COMPLETED",
      employee: { id: "mgr-old", fullName: "Budi Lama", employeeNo: "PSPK-001" },
    });

    await expect(
      reassignSubordinatesInTx(txClosed as never, {
        caseId: "case-closed",
        subordinateIds: ["b1"],
        newManagerId: "mgr-new",
        actor: DEFAULT_ACTOR,
      }),
    ).rejects.toThrow(/sudah ditutup/i);

    const txSame = createMockTx();
    txSame.offboardingCase.findUnique.mockResolvedValueOnce({
      id: "case-1",
      employeeId: "mgr-old",
      status: "IN_PROGRESS",
      employee: { id: "mgr-old", fullName: "Budi Lama", employeeNo: "PSPK-001" },
    });

    await expect(
      reassignSubordinatesInTx(txSame as never, {
        caseId: "case-1",
        subordinateIds: ["b1"],
        newManagerId: "mgr-old",
        actor: DEFAULT_ACTOR,
      }),
    ).rejects.toThrow(/tidak boleh sama/i);
  });
});
