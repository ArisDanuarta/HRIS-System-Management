import { describe, it, expect, vi, beforeEach } from "vitest";
import type { AuthContext } from "@pspk/rbac";

const {
  mockGetSession,
  mockGetAuthContext,
  mockEmployeeFindUnique,
  mockCaseFindUnique,
  mockCaseFindFirst,
  mockCaseCreate,
  mockCaseUpdateMany,
  mockEventFindFirst,
  mockEventCreate,
  mockClearanceCount,
  mockClearanceCreateMany,
  mockClearanceUpdateMany,
  mockAssetAssignmentFindMany,
  mockCredentialFindMany,
  mockWriteAudit,
  mockRevalidatePath,
  mockGetReadiness,
  mockApplyEmployeeExit,
  mockNotifyOffboarding,
} = vi.hoisted(() => ({
  mockGetSession: vi.fn(),
  mockGetAuthContext: vi.fn(),
  mockEmployeeFindUnique: vi.fn(),
  mockCaseFindUnique: vi.fn(),
  mockCaseFindFirst: vi.fn(),
  mockCaseCreate: vi.fn(),
  mockCaseUpdateMany: vi.fn(),
  mockEventFindFirst: vi.fn(),
  mockEventCreate: vi.fn(),
  mockClearanceCount: vi.fn(),
  mockClearanceCreateMany: vi.fn(),
  mockClearanceUpdateMany: vi.fn(),
  mockAssetAssignmentFindMany: vi.fn(),
  mockCredentialFindMany: vi.fn(),
  mockWriteAudit: vi.fn(),
  mockRevalidatePath: vi.fn(),
  mockGetReadiness: vi.fn(),
  mockApplyEmployeeExit: vi.fn(),
  mockNotifyOffboarding: vi.fn(),
}));

const mockTx = {
  offboardingCase: {
    findFirst: mockCaseFindFirst,
    findUnique: mockCaseFindUnique,
    create: mockCaseCreate,
    updateMany: mockCaseUpdateMany,
  },
  offboardingEvent: {
    findFirst: mockEventFindFirst,
    create: mockEventCreate,
  },
  clearanceItem: {
    count: mockClearanceCount,
    createMany: mockClearanceCreateMany,
    updateMany: mockClearanceUpdateMany,
  },
  assetAssignment: {
    findMany: mockAssetAssignmentFindMany,
  },
  credential: {
    findMany: mockCredentialFindMany,
  },
  employee: {
    findUnique: mockEmployeeFindUnique,
  },
};

vi.mock("next/headers", () => ({
  headers: vi.fn(async () => new Headers({ "user-agent": "Vitest" })),
}));

vi.mock("next/cache", () => ({
  revalidatePath: mockRevalidatePath,
}));

vi.mock("@pspk/auth", () => ({
  getSession: mockGetSession,
  getAuthContext: mockGetAuthContext,
}));

vi.mock("@pspk/db", () => ({
  prisma: {
    employee: { findUnique: mockEmployeeFindUnique },
    offboardingCase: {
      findUnique: mockCaseFindUnique,
      findFirst: mockCaseFindFirst,
    },
    offboardingEvent: {
      findFirst: mockEventFindFirst,
    },
    $transaction: vi.fn(async (cb: (tx: typeof mockTx) => Promise<unknown>) => cb(mockTx)),
  },
  writeAudit: mockWriteAudit,
  getTodayDateStringInTimeZone: vi.fn(() => "2026-12-21"),
  Prisma: {
    PrismaClientKnownRequestError: class extends Error {
      code: string;
      constructor(message: string, opts: { code: string }) {
        super(message);
        this.code = opts.code;
      }
    },
  },
}));

vi.mock("../services/offboarding/readiness", () => ({
  getOffboardingReadiness: mockGetReadiness,
}));

vi.mock("../services/offboarding/exit.service", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../services/offboarding/exit.service")>();
  return {
    ...actual,
    applyEmployeeExit: mockApplyEmployeeExit,
  };
});

vi.mock("../services/offboarding/notify", () => ({
  notifyOffboarding: mockNotifyOffboarding,
}));

import {
  submitResignationAction,
  createCaseForEmployeeAction,
  cancelCaseAction,
  managerDecisionAction,
  hrApproveAction,
  changeLastDateAction,
  submitApprovalAction,
  finalDecisionAction,
  withdrawApprovalAction,
  completeNowAction,
  closeCaseAction,
  remindAction,
  recordHistoricalExitAction,
} from "./offboarding.actions";

function mockActor(
  opts: {
    userId: string;
    email: string;
    name?: string;
    employeeId: string | null;
    roles: string[];
    permissions: string[];
  },
) {
  mockGetSession.mockResolvedValue({
    user: { id: opts.userId, email: opts.email, name: opts.name ?? "Pengguna Uji" },
  });
  const ctx: AuthContext = {
    userId: opts.userId,
    employeeId: opts.employeeId,
    roles: opts.roles,
    permissions: new Set(opts.permissions),
  };
  mockGetAuthContext.mockResolvedValue(ctx);
}

describe("offboarding.actions.ts - Alur Pengajuan sampai Pengesahan", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockCaseFindFirst.mockResolvedValue(null);
    mockClearanceCount.mockResolvedValue(0);
    mockAssetAssignmentFindMany.mockResolvedValue([]);
    mockCredentialFindMany.mockResolvedValue([]);
    mockEventFindFirst.mockResolvedValue(null);
    mockGetReadiness.mockResolvedValue({ blocking: [], warnings: [], ready: true });
    mockCaseUpdateMany.mockResolvedValue({ count: 1 });
  });

  it("submitResignationAction menolak pengajuan kurang dari 30 hari", async () => {
    mockActor({
      userId: "u-staff",
      email: "staff@pspk.id",
      employeeId: "emp-staff",
      roles: ["staff"],
      permissions: ["hris.offboarding.request:own"],
    });

    const res = await submitResignationAction({
      requestedLastDate: "2027-01-10", // hanya 20 hari dari 2026-12-21
      reasonNote: "Mendapat tawaran kesempatan baru.",
    });

    expect(res.success).toBe(false);
    expect(res.message).toMatch(/30 hari/i);
    expect(mockCaseCreate).not.toHaveBeenCalled();
  });

  it("submitResignationAction menolak bila sudah ada kasus aktif", async () => {
    mockActor({
      userId: "u-staff",
      email: "staff@pspk.id",
      employeeId: "emp-staff",
      roles: ["staff"],
      permissions: ["hris.offboarding.request:own"],
    });
    mockCaseFindFirst.mockResolvedValueOnce({ id: "case-existing" });

    const res = await submitResignationAction({
      requestedLastDate: "2027-01-25",
      reasonNote: "Melanjutkan pendidikan S2.",
    });

    expect(res.success).toBe(false);
    expect(res.message).toMatch(/sudah memiliki kasus/i);
    expect(mockCaseCreate).not.toHaveBeenCalled();
  });

  it("submitResignationAction langsung ke PENDING_HR dengan managerSkipped=true jika karyawan tanpa atasan aktif", async () => {
    mockActor({
      userId: "u-staff",
      email: "staff@pspk.id",
      employeeId: "emp-staff",
      roles: ["staff"],
      permissions: ["hris.offboarding.request:own"],
    });
    mockEmployeeFindUnique.mockResolvedValueOnce({
      id: "emp-staff",
      managerId: null,
      manager: null,
    });
    mockCaseCreate.mockResolvedValueOnce({
      id: "case-new-1",
      status: "PENDING_HR",
      managerSkipped: true,
    });

    const res = await submitResignationAction({
      requestedLastDate: "2027-01-25",
      reasonNote: "Melanjutkan studi pascasarjana.",
    });

    expect(res.success).toBe(true);
    expect(mockCaseCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          status: "PENDING_HR",
          managerSkipped: true,
          approverManagerId: null,
        }),
      }),
    );
    expect(mockNotifyOffboarding).toHaveBeenCalledWith("SUBMITTED", "case-new-1");
  });

  it("createCaseForEmployeeAction menerima pengecualian 30 hari oleh HR dengan alasan dan menyimpan noticeWaived*", async () => {
    mockActor({
      userId: "u-hr",
      email: "hr@pspk.id",
      employeeId: "emp-hr",
      roles: ["admin_hr"],
      permissions: ["hris.offboarding.manage:all", "hris.offboarding.request:own"],
    });
    mockEmployeeFindUnique.mockResolvedValueOnce({
      id: "emp-target",
      managerId: "emp-mgr",
      manager: { id: "emp-mgr", userId: "u-mgr", user: { isActive: true } },
    });
    mockCaseCreate.mockResolvedValueOnce({
      id: "case-waived-1",
      status: "PENDING_MANAGER",
      managerSkipped: false,
    });

    const res = await createCaseForEmployeeAction({
      employeeId: "emp-target",
      type: "RESIGNATION",
      requestedLastDate: "2027-01-05", // 15 hari
      reasonNote: "Kesepakatan khusus dengan lembaga.",
      hasServiceBond: false,
      waiverReason: "Disetujui pimpinan karena kondisi keluarga mendesak.",
    });

    expect(res.success).toBe(true);
    expect(mockCaseCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          noticeWaivedById: "u-hr",
          noticeWaiverReason: "Disetujui pimpinan karena kondisi keluarga mendesak.",
        }),
      }),
    );
    expect(mockNotifyOffboarding).toHaveBeenCalledWith("NOTICE_WAIVED", "case-waived-1");
  });

  it("createCaseForEmployeeAction menolak karyawan biasa dan menolak HR membuat kasus untuk dirinya sendiri", async () => {
    mockActor({
      userId: "u-staff",
      email: "staff@pspk.id",
      employeeId: "emp-staff",
      roles: ["staff"],
      permissions: ["hris.offboarding.request:own"],
    });
    const resDenied = await createCaseForEmployeeAction({
      employeeId: "emp-other",
      type: "RESIGNATION",
      requestedLastDate: "2027-01-05",
      reasonNote: "Mencoba mengecualikan sendiri.",
      hasServiceBond: false,
      waiverReason: "Alasan sembarang",
    });
    expect(resDenied.success).toBe(false);

    mockActor({
      userId: "u-hr",
      email: "hr@pspk.id",
      employeeId: "emp-hr",
      roles: ["admin_hr"],
      permissions: ["hris.offboarding.manage:all"],
    });
    const resSelf = await createCaseForEmployeeAction({
      employeeId: "emp-hr",
      type: "RESIGNATION",
      requestedLastDate: "2027-02-01",
      reasonNote: "Mengajukan sendiri lewat jalur HR.",
      hasServiceBond: false,
    });
    expect(resSelf.success).toBe(false);
    expect(resSelf.message).toMatch(/milik Anda sendiri/i);
  });

  it("managerDecisionAction menolak atasan lain (bukan managerId), menolak OBJECT tanpa catatan, dan menerima OBJECT dengan catatan", async () => {
    mockActor({
      userId: "u-other-mgr",
      email: "other@pspk.id",
      employeeId: "emp-other-mgr",
      roles: ["manager"],
      permissions: ["hris.offboarding.request:own"],
    });
    mockCaseFindUnique.mockResolvedValueOnce({
      id: "case-1",
      employeeId: "emp-staff",
      approverManagerId: "emp-real-mgr",
      finalApproverId: null,
      status: "PENDING_MANAGER",
    });

    const resWrongMgr = await managerDecisionAction({
      caseId: "case-1",
      decision: "CONFIRM",
    });
    expect(resWrongMgr.success).toBe(false);
    expect(resWrongMgr.message).toMatch(/atasan langsung/i);

    mockActor({
      userId: "u-real-mgr",
      email: "mgr@pspk.id",
      employeeId: "emp-real-mgr",
      roles: ["staff"], // sengaja ber-role staff! Otorisasi berbasis managerId
      permissions: ["hris.offboarding.request:own"],
    });
    const resEmptyObject = await managerDecisionAction({
      caseId: "case-1",
      decision: "OBJECT",
      note: "   ",
    });
    expect(resEmptyObject.success).toBe(false);

    mockCaseFindUnique.mockResolvedValueOnce({
      id: "case-1",
      employeeId: "emp-staff",
      approverManagerId: "emp-real-mgr",
      finalApproverId: null,
      status: "PENDING_MANAGER",
    });
    const resObject = await managerDecisionAction({
      caseId: "case-1",
      decision: "OBJECT",
      note: "Perlu tambahan waktu serah terima data riset.",
    });
    expect(resObject.success).toBe(true);
    expect(mockCaseUpdateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "case-1", status: "PENDING_MANAGER" },
        data: expect.objectContaining({
          status: "PENDING_HR",
          managerObjectionNote: "Perlu tambahan waktu serah terima data riset.",
        }),
      }),
    );
    expect(mockNotifyOffboarding).toHaveBeenCalledWith("MANAGER_OBJECTED", "case-1");
  });

  it("menangani race condition: jika status asal berubah (updateMany.count === 0), mengembalikan pesan status sudah berubah tanpa efek", async () => {
    mockActor({
      userId: "u-hr",
      email: "hr@pspk.id",
      employeeId: "emp-hr",
      roles: ["admin_hr"],
      permissions: ["hris.offboarding.manage:all"],
    });
    mockCaseFindUnique.mockResolvedValueOnce({
      id: "case-race",
      employeeId: "emp-staff",
      approverManagerId: "emp-mgr",
      finalApproverId: null,
      status: "PENDING_HR",
    });
    mockCaseUpdateMany.mockResolvedValueOnce({ count: 0 });

    const res = await hrApproveAction({
      caseId: "case-race",
      template: "EMPLOYEE",
      hasServiceBond: false,
    });

    expect(res.success).toBe(false);
    expect(res.message).toMatch(/Status kasus sudah berubah/i);
    expect(mockClearanceCreateMany).not.toHaveBeenCalled();
  });

  it("hrApproveAction membangun checklist otomatis (aset HR, kredensial judul saja IT, akun tetap) dan tidak memilih passwordEnc", async () => {
    mockActor({
      userId: "u-hr",
      email: "hr@pspk.id",
      employeeId: "emp-hr",
      roles: ["admin_hr"],
      permissions: ["hris.offboarding.manage:all"],
    });
    mockCaseFindUnique.mockResolvedValueOnce({
      id: "case-hr-ok",
      employeeId: "emp-staff",
      approverManagerId: "emp-mgr",
      finalApproverId: null,
      status: "PENDING_HR",
    });
    mockAssetAssignmentFindMany.mockResolvedValueOnce([
      { id: "asg-1", asset: { assetTag: "LPT-01", name: "ThinkPad X1", serialNumber: "SN123" } },
    ]);
    mockCredentialFindMany.mockResolvedValueOnce([{ id: "cred-1", title: "Google Analytics PSPK" }]);

    const res = await hrApproveAction({
      caseId: "case-hr-ok",
      template: "CONSULTANT",
      hasServiceBond: true,
    });

    expect(res.success).toBe(true);
    const credQueryArg = mockCredentialFindMany.mock.calls[0]?.[0];
    expect(credQueryArg.select).toEqual({ id: true, title: true });
    expect(mockClearanceCreateMany).toHaveBeenCalledTimes(1);
    const createdItems = mockClearanceCreateMany.mock.calls[0]?.[0]?.data;
    expect(createdItems).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ source: "ASSET", responsible: "HR", refId: "asg-1" }),
        expect.objectContaining({
          source: "CREDENTIAL",
          responsible: "IT",
          refId: "cred-1",
          title: "Google Analytics PSPK",
        }),
        expect.objectContaining({ source: "ACCOUNT", responsible: "IT", title: "Akun login komputer" }),
        expect.objectContaining({ source: "ACCOUNT", responsible: "IT", title: "Email kantor" }),
        expect.objectContaining({ source: "ACCOUNT", responsible: "HR", refId: "HRIS_ACCOUNT" }),
      ]),
    );
    expect(mockNotifyOffboarding).toHaveBeenCalledWith("HR_APPROVED", "case-hr-ok");
    expect(mockNotifyOffboarding).toHaveBeenCalledWith("IT_ITEMS_CREATED", "case-hr-ok", {
      itItemTitles: ["Google Analytics PSPK", "Akun login komputer", "Email kantor"],
    });
  });

  it("submitApprovalAction menolak bila readiness belum siap, menolak DELEGATED ke pemohon sendiri, dan mengizinkan HR_DIRECT tanpa catatan", async () => {
    mockActor({
      userId: "u-hr",
      email: "hr@pspk.id",
      name: "Siti HR",
      employeeId: "emp-hr",
      roles: ["admin_hr"],
      permissions: ["hris.offboarding.manage:all"],
    });

    // 1. Readiness belum siap
    mockCaseFindUnique.mockResolvedValueOnce({
      id: "case-1",
      employeeId: "emp-staff",
      approverManagerId: "emp-mgr",
      finalApproverId: null,
      status: "IN_PROGRESS",
    });
    mockGetReadiness.mockResolvedValueOnce({
      blocking: [{ key: "handover", label: "Serah terima belum lengkap." }],
      warnings: [],
      ready: false,
    });
    const resNotReady = await submitApprovalAction({
      caseId: "case-1",
      mode: "HR_DIRECT",
    });
    expect(resNotReady.success).toBe(false);
    expect(resNotReady.message).toMatch(/belum lengkap/i);

    // 2. DELEGATED dengan pengesah = pemohon -> ditolak
    mockCaseFindUnique.mockResolvedValueOnce({
      id: "case-1",
      employeeId: "emp-staff",
      approverManagerId: "emp-mgr",
      finalApproverId: null,
      status: "IN_PROGRESS",
    });
    const resSelfApprover = await submitApprovalAction({
      caseId: "case-1",
      mode: "DELEGATED",
      finalApproverId: "emp-staff",
    });
    expect(resSelfApprover.success).toBe(false);
    expect(resSelfApprover.message).toMatch(/pemohon/i);

    // 3. HR_DIRECT tanpa catatan + notifyEmployeeId opsional -> berhasil
    mockCaseFindUnique.mockResolvedValueOnce({
      id: "case-1",
      employeeId: "emp-staff",
      approverManagerId: "emp-mgr",
      finalApproverId: null,
      status: "IN_PROGRESS",
    });
    const resDirect = await submitApprovalAction({
      caseId: "case-1",
      mode: "HR_DIRECT",
      notifyEmployeeId: "emp-dir",
    });
    expect(resDirect.success).toBe(true);
    expect(mockEventCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          action: "HR_DIRECT_APPROVE",
          note: expect.stringContaining("Disahkan langsung oleh HR (Siti HR)"),
        }),
      }),
    );
    expect(mockNotifyOffboarding).toHaveBeenCalledWith("HR_DIRECT_APPROVED", "case-1", {
      notifyEmployeeId: "emp-dir",
    });
  });

  it("finalDecisionAction, withdrawApprovalAction, completeNowAction, closeCaseAction, remindAction, cancelCaseAction, changeLastDateAction, dan recordHistoricalExitAction bekerja sesuai aturan", async () => {
    // finalDecisionAction APPROVE
    mockActor({
      userId: "u-dir",
      email: "dir@pspk.id",
      employeeId: "emp-dir",
      roles: ["staff"],
      permissions: ["hris.offboarding.request:own"],
    });
    mockCaseFindUnique.mockResolvedValueOnce({
      id: "case-1",
      employeeId: "emp-staff",
      approverManagerId: "emp-mgr",
      finalApproverId: "emp-dir",
      status: "PENDING_APPROVAL",
    });
    const resFinal = await finalDecisionAction({ caseId: "case-1", decision: "APPROVE" });
    expect(resFinal.success).toBe(true);

    // withdrawApprovalAction oleh HR
    mockActor({
      userId: "u-hr",
      email: "hr@pspk.id",
      employeeId: "emp-hr",
      roles: ["admin_hr"],
      permissions: ["hris.offboarding.manage:all"],
    });
    mockCaseFindUnique.mockResolvedValueOnce({
      id: "case-1",
      employeeId: "emp-staff",
      approverManagerId: "emp-mgr",
      finalApproverId: "emp-dir",
      status: "PENDING_APPROVAL",
    });
    expect((await withdrawApprovalAction({ caseId: "case-1" })).success).toBe(true);

    // completeNowAction memanggil applyEmployeeExit
    mockCaseFindUnique.mockResolvedValueOnce({
      id: "case-1",
      employeeId: "emp-staff",
      approverManagerId: "emp-mgr",
      finalApproverId: "emp-dir",
      type: "RESIGNATION",
      status: "APPROVED",
      requestedLastDate: new Date("2027-01-31T00:00:00.000Z"),
      exitAppliedAt: null,
    });
    expect((await completeNowAction({ caseId: "case-1" })).success).toBe(true);
    expect(mockApplyEmployeeExit).toHaveBeenCalledTimes(1);

    // closeCaseAction butuh exitAppliedAt + ready
    mockCaseFindUnique.mockResolvedValueOnce({
      id: "case-1",
      employeeId: "emp-staff",
      approverManagerId: "emp-mgr",
      finalApproverId: "emp-dir",
      status: "APPROVED",
      exitAppliedAt: new Date("2027-02-01T00:00:00.000Z"),
    });
    expect((await closeCaseAction({ caseId: "case-1" })).success).toBe(true);

    // remindAction dibatasi sekali per hari
    mockCaseFindUnique.mockResolvedValueOnce({
      id: "case-1",
      employeeId: "emp-staff",
      approverManagerId: "emp-mgr",
      finalApproverId: null,
      status: "PENDING_MANAGER",
    });
    mockEventFindFirst.mockResolvedValueOnce({ id: "evt-today" });
    const resRemindDup = await remindAction({ caseId: "case-1" });
    expect(resRemindDup.success).toBe(false);
    expect(resRemindDup.message).toMatch(/hari ini/i);

    // changeLastDateAction
    mockCaseFindUnique.mockResolvedValueOnce({
      id: "case-1",
      employeeId: "emp-staff",
      approverManagerId: "emp-mgr",
      finalApproverId: null,
      type: "RESIGNATION",
      status: "PENDING_HR",
      submittedAt: new Date("2026-12-21T02:00:00.000Z"),
      requestedLastDate: new Date("2027-01-25T00:00:00.000Z"),
    });
    expect(
      (
        await changeLastDateAction({
          caseId: "case-1",
          newLastDate: "2027-01-30",
          reason: "Penyesuaian akhir bulan sesuai kesepakatan.",
        })
      ).success,
    ).toBe(true);

    // cancelCaseAction oleh HR pada APPROVED
    mockCaseFindUnique.mockResolvedValueOnce({
      id: "case-1",
      employeeId: "emp-staff",
      approverManagerId: "emp-mgr",
      finalApproverId: null,
      status: "APPROVED",
    });
    expect(
      (
        await cancelCaseAction({
          caseId: "case-1",
          reason: "Pegawai memutuskan membatalkan pengunduran diri.",
        })
      ).success,
    ).toBe(true);

    // recordHistoricalExitAction
    const resHist = await recordHistoricalExitAction({
      employeeId: "emp-old",
      status: "RESIGNED",
      lastWorkingDate: "2026-10-31",
      contractOutcome: "TERMINATED",
      reasonLabel: "Arsip lama",
    });
    expect(resHist.success).toBe(true);
    expect(mockApplyEmployeeExit).toHaveBeenCalledTimes(2);
  });
});
