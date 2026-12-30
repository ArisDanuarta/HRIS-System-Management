import { describe, it, expect, vi, beforeEach } from "vitest";

const {
  mockCaseFindMany,
  mockCaseUpdateMany,
  mockClearanceUpdateMany,
  mockEventCreate,
  mockContractFindMany,
  mockUserRoleFindMany,
  mockNotificationFindFirst,
  mockNotificationFindMany,
  mockWriteAudit,
  mockApplyEmployeeExit,
  mockGetOffboardingReadiness,
  mockNotifyOffboarding,
  mockCreateNotification,
} = vi.hoisted(() => ({
  mockCaseFindMany: vi.fn(),
  mockCaseUpdateMany: vi.fn(),
  mockClearanceUpdateMany: vi.fn(),
  mockEventCreate: vi.fn(),
  mockContractFindMany: vi.fn(),
  mockUserRoleFindMany: vi.fn(),
  mockNotificationFindFirst: vi.fn(),
  mockNotificationFindMany: vi.fn(),
  mockWriteAudit: vi.fn(),
  mockApplyEmployeeExit: vi.fn(),
  mockGetOffboardingReadiness: vi.fn(),
  mockNotifyOffboarding: vi.fn(),
  mockCreateNotification: vi.fn(),
}));

const mockTx = {
  offboardingCase: {
    updateMany: mockCaseUpdateMany,
  },
  clearanceItem: {
    updateMany: mockClearanceUpdateMany,
  },
  offboardingEvent: {
    create: mockEventCreate,
  },
};

vi.mock("@pspk/db", async () => {
  const actual = await vi.importActual<typeof import("@pspk/db")>("@pspk/db");
  return {
    ...actual,
    prisma: {
      offboardingCase: {
        findMany: mockCaseFindMany,
        updateMany: mockCaseUpdateMany,
      },
      employmentContract: {
        findMany: mockContractFindMany,
      },
      userRole: {
        findMany: mockUserRoleFindMany,
      },
      notification: {
        findFirst: mockNotificationFindFirst,
        findMany: mockNotificationFindMany,
      },
      $transaction: vi.fn(async (cb: (tx: typeof mockTx) => Promise<unknown>) => cb(mockTx)),
    },
    writeAudit: mockWriteAudit,
  };
});

vi.mock("./exit.service", async () => {
  const actual = await vi.importActual<typeof import("./exit.service")>("./exit.service");
  return {
    ...actual,
    applyEmployeeExit: mockApplyEmployeeExit,
  };
});

vi.mock("./readiness", () => ({
  getOffboardingReadiness: mockGetOffboardingReadiness,
}));

vi.mock("./notify", () => ({
  notifyOffboarding: mockNotifyOffboarding,
  enqueueOffboardingEmailsInTx: vi.fn().mockResolvedValue(0),
}));

vi.mock("../notification.service", () => ({
  createNotification: mockCreateNotification,
}));

import { runOffboardingDailyJob } from "./daily-job";
import { HRIS_ACCOUNT_REF_ID } from "./checklist";

// 2026-12-21 08:00 WIB (01:00 UTC)
const NOW = new Date("2026-12-21T01:00:00.000Z");

describe("daily-job.ts - Cron Harian Offboarding & Pengingat Kontrak", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockCaseFindMany.mockResolvedValue([]);
    mockCaseUpdateMany.mockResolvedValue({ count: 1 });
    mockClearanceUpdateMany.mockResolvedValue({ count: 1 });
    mockEventCreate.mockResolvedValue({ id: "ev-1" });
    mockContractFindMany.mockResolvedValue([]);
    mockUserRoleFindMany.mockResolvedValue([{ userId: "u-hr-1" }]);
    mockNotificationFindFirst.mockResolvedValue(null);
    mockNotificationFindMany.mockResolvedValue([]);
    mockGetOffboardingReadiness.mockResolvedValue({
      ready: false,
      blocking: [{ key: "feedback", label: "Umpan balik belum diisi", href: "/offboarding/x" }],
      warnings: [],
    });
    mockCreateNotification.mockResolvedValue({ id: "notif-1" });
  });

  it("mencabut akses otomatis pada IN_PROGRESS, PENDING_APPROVAL, dan APPROVED lewat tanggal walau syarat belum lengkap, menandai Akun HRIS DONE, dan tidak memproses tanggal hari ini", async () => {
    // Call 1: Step 1 (revoke candidates) -> 3 kasus lewat tanggal (2026-12-20)
    // Call 2: Step 2 (close/flag candidates with exitAppliedAt != null) -> kosong agar fokus cek Step 1
    // Call 3: Step 3 (PENDING_MANAGER/PENDING_HR overdue) -> kosong
    // Call 4: Step 4 (IT items overdue) -> kosong
    mockCaseFindMany
      .mockResolvedValueOnce([
        {
          id: "case-inprog",
          employeeId: "emp-1",
          type: "RESIGNATION",
          status: "IN_PROGRESS",
          requestedLastDate: new Date("2026-12-20T00:00:00.000Z"),
        },
        {
          id: "case-pendappr",
          employeeId: "emp-2",
          type: "CONTRACT_END",
          status: "PENDING_APPROVAL",
          requestedLastDate: new Date("2026-12-20T00:00:00.000Z"),
        },
        {
          id: "case-appr",
          employeeId: "emp-3",
          type: "RETIREMENT",
          status: "APPROVED",
          requestedLastDate: new Date("2026-12-20T00:00:00.000Z"),
        },
      ])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([]);

    const res = await runOffboardingDailyJob(NOW);

    expect(res.todayStr).toBe("2026-12-21");
    expect(res.accessRevoked).toEqual(["case-inprog", "case-pendappr", "case-appr"]);
    expect(mockApplyEmployeeExit).toHaveBeenCalledTimes(3);

    // Pastikan query Step 1 memakai lt: 2026-12-21T00:00:00.000Z sehingga hari ini (2026-12-21) TIDAK ikut dicabut
    expect(mockCaseFindMany).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        where: expect.objectContaining({
          status: { in: ["IN_PROGRESS", "PENDING_APPROVAL", "APPROVED"] },
          exitAppliedAt: null,
          requestedLastDate: { lt: new Date("2026-12-21T00:00:00.000Z") },
        }),
      }),
    );

    // Pastikan mapping tipe -> status pegawai & kontrak tepat
    expect(mockApplyEmployeeExit).toHaveBeenNthCalledWith(
      1,
      mockTx,
      expect.objectContaining({
        employeeId: "emp-1",
        status: "RESIGNED",
        contractOutcome: "TERMINATED",
        actor: "SYSTEM",
        caseId: "case-inprog",
      }),
    );
    expect(mockApplyEmployeeExit).toHaveBeenNthCalledWith(
      2,
      mockTx,
      expect.objectContaining({
        employeeId: "emp-2",
        status: "TERMINATED",
        contractOutcome: "EXPIRED",
        actor: "SYSTEM",
        caseId: "case-pendappr",
      }),
    );
    expect(mockApplyEmployeeExit).toHaveBeenNthCalledWith(
      3,
      mockTx,
      expect.objectContaining({
        employeeId: "emp-3",
        status: "TERMINATED",
        contractOutcome: "TERMINATED",
        actor: "SYSTEM",
        caseId: "case-appr",
      }),
    );

    // Item Akun HRIS otomatis DONE untuk ketiga kasus
    expect(mockClearanceUpdateMany).toHaveBeenCalledTimes(3);
    expect(mockClearanceUpdateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          caseId: "case-inprog",
          refId: HRIS_ACCOUNT_REF_ID,
          status: "PENDING",
        }),
        data: expect.objectContaining({
          status: "DONE",
        }),
      }),
    );
  });

  it("menutup kasus APPROVED dengan exitAppliedAt & ready=true, dan hanya menandai perlu tindakan (sekali/hari) bila ready=false", async () => {
    mockCaseFindMany
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([
        {
          id: "case-ready",
          status: "APPROVED",
          exitAppliedAt: new Date("2026-12-21T00:10:00.000Z"),
          attentionNotifiedAt: null,
        },
        {
          id: "case-not-ready",
          status: "APPROVED",
          exitAppliedAt: new Date("2026-12-21T00:10:00.000Z"),
          attentionNotifiedAt: null,
        },
        {
          id: "case-already-notified-today",
          status: "APPROVED",
          exitAppliedAt: new Date("2026-12-20T00:10:00.000Z"),
          attentionNotifiedAt: new Date("2026-12-21T00:30:00.000Z"),
        },
      ])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([]);

    mockGetOffboardingReadiness
      .mockResolvedValueOnce({ ready: true, blocking: [], warnings: [] })
      .mockResolvedValueOnce({
        ready: false,
        blocking: [{ key: "handover", label: "Serah terima belum lengkap", href: "/offboarding/case-not-ready" }],
        warnings: [],
      })
      .mockResolvedValueOnce({
        ready: false,
        blocking: [{ key: "interview", label: "Exit interview belum selesai", href: "/offboarding/case-already-notified-today" }],
        warnings: [],
      });

    const res = await runOffboardingDailyJob(NOW);

    expect(res.closed).toEqual(["case-ready"]);
    expect(res.flagged).toEqual(["case-not-ready"]);
    expect(mockNotifyOffboarding).toHaveBeenCalledWith("CLOSED", "case-ready");
    expect(mockNotifyOffboarding).toHaveBeenCalledWith(
      "NEEDS_ATTENTION",
      "case-not-ready",
      expect.objectContaining({
        missingSummary: "Serah terima belum lengkap",
      }),
    );
    expect(mockNotifyOffboarding).not.toHaveBeenCalledWith(
      "NEEDS_ATTENTION",
      "case-already-notified-today",
      expect.anything(),
    );
  });

  it("idempoten bila dijalankan dua kali: klaim gagal (count=0) tidak mengeksekusi penonaktifan atau penutupan ganda", async () => {
    mockCaseFindMany
      .mockResolvedValueOnce([
        {
          id: "case-dup",
          employeeId: "emp-dup",
          type: "RESIGNATION",
          status: "APPROVED",
          requestedLastDate: new Date("2026-12-20T00:00:00.000Z"),
        },
      ])
      .mockResolvedValueOnce([
        {
          id: "case-dup",
          status: "APPROVED",
          exitAppliedAt: new Date("2026-12-21T00:05:00.000Z"),
          attentionNotifiedAt: null,
        },
      ])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([]);

    mockCaseUpdateMany.mockResolvedValue({ count: 0 });
    mockGetOffboardingReadiness.mockResolvedValue({ ready: true, blocking: [], warnings: [] });

    const res = await runOffboardingDailyJob(NOW);

    expect(res.accessRevoked).toEqual([]);
    expect(res.closed).toEqual([]);
    expect(mockApplyEmployeeExit).not.toHaveBeenCalled();
    expect(mockNotifyOffboarding).not.toHaveBeenCalledWith("CLOSED", "case-dup");
  });

  it("tidak mencabut akses kasus PENDING_MANAGER/PENDING_HR yang tanggalnya lewat, tetapi mengirim notifikasi mendesak ke HR", async () => {
    mockCaseFindMany
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([
        {
          id: "case-pm",
          status: "PENDING_MANAGER",
          requestedLastDate: new Date("2026-12-20T00:00:00.000Z"),
          attentionNotifiedAt: null,
          employee: { id: "emp-pm", fullName: "Budi Santoso", userId: "u-budi" },
        },
      ])
      .mockResolvedValueOnce([]);

    const res = await runOffboardingDailyJob(NOW);

    expect(res.accessRevoked).toEqual([]);
    expect(mockApplyEmployeeExit).not.toHaveBeenCalled();
    expect(res.pendingApprovalOverdueNotified).toEqual(["case-pm"]);
    expect(mockCreateNotification).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: "u-hr-1",
        category: "OFFBOARDING",
        type: "ACTION_REQUIRED",
        link: "/offboarding/case-pm",
      }),
    );
  });

  it("mengirim notifikasi IT_ITEMS_OVERDUE bila item IT masih PENDING pada tanggal terakhir (dengan dedupe harian)", async () => {
    mockCaseFindMany
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([
        { id: "case-it-due", employeeId: "emp-it-1" },
        { id: "case-it-already", employeeId: "emp-it-2" },
      ]);

    mockNotificationFindFirst
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ id: "existing-notif" });

    const res = await runOffboardingDailyJob(NOW);

    expect(res.itOverdueNotified).toEqual(["case-it-due"]);
    expect(mockNotifyOffboarding).toHaveBeenCalledTimes(1);
    expect(mockNotifyOffboarding).toHaveBeenCalledWith("IT_ITEMS_OVERDUE", "case-it-due");
  });

  it("mengirim pengingat kontrak H-60, H-30, H-7 ke HR; melewati 45 hari dan karyawan yang sudah punya kasus CONTRACT_END aktif", async () => {
    // Hari ini 2026-12-21
    // +60 hari = 2027-02-19
    // +45 hari = 2027-02-04 (harus dilewati)
    // +30 hari = 2027-01-20
    // +7 hari  = 2026-12-28
    mockCaseFindMany
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([])
      // Call 5: kasus CONTRACT_END aktif
      .mockResolvedValueOnce([{ employeeId: "emp-already-case" }]);

    mockContractFindMany.mockResolvedValue([
      {
        id: "ctr-60",
        employeeId: "emp-60",
        endDate: new Date("2027-02-19T00:00:00.000Z"),
        employee: { id: "emp-60", fullName: "Ani 60", employeeNo: "PSPK-60", userId: "u-60" },
      },
      {
        id: "ctr-45",
        employeeId: "emp-45",
        endDate: new Date("2027-02-04T00:00:00.000Z"),
        employee: { id: "emp-45", fullName: "Budi 45", employeeNo: "PSPK-45", userId: "u-45" },
      },
      {
        id: "ctr-30",
        employeeId: "emp-30",
        endDate: new Date("2027-01-20T00:00:00.000Z"),
        employee: { id: "emp-30", fullName: "Cici 30", employeeNo: "PSPK-30", userId: "u-30" },
      },
      {
        id: "ctr-7",
        employeeId: "emp-7",
        endDate: new Date("2026-12-28T00:00:00.000Z"),
        employee: { id: "emp-7", fullName: "Dedi 7", employeeNo: "PSPK-7", userId: "u-7" },
      },
      {
        id: "ctr-skip-case",
        employeeId: "emp-already-case",
        endDate: new Date("2026-12-28T00:00:00.000Z"),
        employee: {
          id: "emp-already-case",
          fullName: "Eka Sudah Offboarding",
          employeeNo: "PSPK-88",
          userId: "u-88",
        },
      },
    ]);

    const res = await runOffboardingDailyJob(NOW);

    expect(res.contractReminders).toBe(3);
    expect(mockCreateNotification).toHaveBeenCalledTimes(3);
    expect(mockCreateNotification).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: "u-hr-1",
        category: "OFFBOARDING",
        title: "Pengingat Kontrak Berakhir (H-60)",
      }),
    );
    expect(mockCreateNotification).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: "u-hr-1",
        category: "OFFBOARDING",
        title: "Pengingat Kontrak Berakhir (H-30)",
      }),
    );
    expect(mockCreateNotification).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: "u-hr-1",
        category: "OFFBOARDING",
        title: "Pengingat Kontrak Berakhir (H-7)",
      }),
    );

    // Jalankan ulang dengan notifikasi hari ini sudah tercatat -> dedupe, tidak mengirim ulang
    vi.clearAllMocks();
    mockCaseFindMany
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([]);
    mockContractFindMany.mockResolvedValue([
      {
        id: "ctr-7",
        employeeId: "emp-7",
        endDate: new Date("2026-12-28T00:00:00.000Z"),
        employee: { id: "emp-7", fullName: "Dedi 7", employeeNo: "PSPK-7", userId: "u-7" },
      },
    ]);
    mockUserRoleFindMany.mockResolvedValue([{ userId: "u-hr-1" }]);
    mockNotificationFindMany.mockResolvedValue([
      {
        userId: "u-hr-1",
        title: "Pengingat Kontrak Berakhir (H-7)",
        link: "/employees/emp-7",
      },
    ]);

    const resSecond = await runOffboardingDailyJob(NOW);
    expect(resSecond.contractReminders).toBe(0);
    expect(mockCreateNotification).not.toHaveBeenCalled();
  });

  it("isolasi kegagalan per kasus: error pada kasus pertama tidak menghentikan kasus kedua", async () => {
    mockCaseFindMany
      .mockResolvedValueOnce([
        {
          id: "case-fail",
          employeeId: "emp-fail",
          type: "RESIGNATION",
          status: "APPROVED",
          requestedLastDate: new Date("2026-12-20T00:00:00.000Z"),
        },
        {
          id: "case-ok",
          employeeId: "emp-ok",
          type: "RESIGNATION",
          status: "APPROVED",
          requestedLastDate: new Date("2026-12-20T00:00:00.000Z"),
        },
      ])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([]);

    mockApplyEmployeeExit
      .mockRejectedValueOnce(new Error("Database timeout"))
      .mockResolvedValueOnce(undefined);

    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const res = await runOffboardingDailyJob(NOW);
    errorSpy.mockRestore();

    expect(res.accessRevoked).toEqual(["case-ok"]);
    expect(res.errors).toHaveLength(1);
    expect(res.errors[0]?.caseId).toBe("case-fail");
  });
});
