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
  mockClearanceFindUnique,
  mockClearanceCreate,
  mockClearanceUpdate,
  mockHandoverFindUnique,
  mockHandoverCreate,
  mockHandoverUpdate,
  mockHandoverDelete,
  mockHandoverUpdateMany,
  mockInterviewFindUnique,
  mockInterviewUpsert,
  mockInterviewUpdate,
  mockCaseUpdate,
  mockReturnAssetAssignment,
  mockGetItClearanceTasks,
  mockGetSubordinateReassignmentData,
  mockReassignSubordinatesInTx,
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
  mockClearanceFindUnique: vi.fn(),
  mockClearanceCreate: vi.fn(),
  mockClearanceUpdate: vi.fn(),
  mockHandoverFindUnique: vi.fn(),
  mockHandoverCreate: vi.fn(),
  mockHandoverUpdate: vi.fn(),
  mockHandoverDelete: vi.fn(),
  mockHandoverUpdateMany: vi.fn(),
  mockInterviewFindUnique: vi.fn(),
  mockInterviewUpsert: vi.fn(),
  mockInterviewUpdate: vi.fn(),
  mockCaseUpdate: vi.fn(),
  mockReturnAssetAssignment: vi.fn(),
  mockGetItClearanceTasks: vi.fn(),
  mockGetSubordinateReassignmentData: vi.fn(),
  mockReassignSubordinatesInTx: vi.fn(),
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
    update: mockCaseUpdate,
    updateMany: mockCaseUpdateMany,
  },
  handoverItem: {
    findUnique: mockHandoverFindUnique,
    create: mockHandoverCreate,
    update: mockHandoverUpdate,
    delete: mockHandoverDelete,
    updateMany: mockHandoverUpdateMany,
  },
  exitInterview: {
    findUnique: mockInterviewFindUnique,
    upsert: mockInterviewUpsert,
    update: mockInterviewUpdate,
  },
  offboardingEvent: {
    findFirst: mockEventFindFirst,
    create: mockEventCreate,
  },
  clearanceItem: {
    count: mockClearanceCount,
    createMany: mockClearanceCreateMany,
    updateMany: mockClearanceUpdateMany,
    findUnique: mockClearanceFindUnique,
    create: mockClearanceCreate,
    update: mockClearanceUpdate,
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
    handoverItem: {
      findUnique: mockHandoverFindUnique,
    },
    clearanceItem: {
      findUnique: mockClearanceFindUnique,
    },
    exitInterview: {
      findUnique: mockInterviewFindUnique,
    },
    $transaction: vi.fn(async (cb: (tx: typeof mockTx) => Promise<unknown>) => cb(mockTx)),
  },
  writeAudit: mockWriteAudit,
  returnAssetAssignment: mockReturnAssetAssignment,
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
  enqueueOffboardingEmailsInTx: vi.fn().mockResolvedValue(0),
}));

vi.mock("../queries/offboarding.queries", () => ({
  getItClearanceTasks: mockGetItClearanceTasks,
  getSubordinateReassignmentData: mockGetSubordinateReassignmentData,
}));

vi.mock("../services/offboarding/reassign-subordinates", () => ({
  reassignSubordinatesInTx: mockReassignSubordinatesInTx,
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
  saveHandoverItemAction,
  submitHandoverAction,
  verifyHandoverAction,
  saveFeedbackAction,
  submitExitInterviewAction,
  scheduleInterviewAction,
  completeInterviewAction,
  confirmClearanceAction,
  returnAssetClearanceAction,
  addManualClearanceItemAction,
  itConfirmClearanceAction,
  getItClearanceTasksAction,
  skipRequirementAction,
  markClearanceNotApplicableAction,
  getSubordinateReassignmentDataAction,
  reassignSubordinatesAction,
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

  describe("Task 7: Serah Terima, Umpan Balik, Exit Interview, Fasilitas & Aset", () => {
    it("returnAssetClearanceAction ditolak tanpa sysmgmt.asset.return:all dan idempoten saat aset sudah dikembalikan di sysmgmt", async () => {
      mockActor({
        userId: "u-hr-no-return",
        email: "hr@pspk.id",
        employeeId: "emp-hr",
        roles: ["admin_hr"],
        permissions: ["hris.offboarding.manage:all"],
      });
      const resDenied = await returnAssetClearanceAction({
        itemId: "clr-asset-1",
        conditionIn: "Baik",
        nextStatus: "IN_STOCK",
      });
      expect(resDenied.success).toBe(false);
      expect(resDenied.message).toMatch(/sysmgmt\.asset\.return:all/i);

      mockActor({
        userId: "u-hr",
        email: "hr@pspk.id",
        employeeId: "emp-hr",
        roles: ["admin_hr"],
        permissions: ["hris.offboarding.manage:all", "sysmgmt.asset.return:all"],
      });
      mockClearanceFindUnique.mockResolvedValueOnce({
        id: "clr-asset-1",
        caseId: "case-1",
        source: "ASSET",
        responsible: "HR",
        refId: "asg-1",
        title: "Laptop ThinkPad (LPT-01)",
        status: "PENDING",
        case: { id: "case-1", employeeId: "emp-staff", status: "IN_PROGRESS" },
      });
      mockReturnAssetAssignment.mockResolvedValueOnce({
        alreadyReturned: true,
        assetId: "asset-1",
        assetName: "Laptop ThinkPad",
        assetStatusBefore: "IN_STOCK",
        employeeName: "Staf",
        returnedAt: new Date("2026-12-20T00:00:00.000Z"),
        conditionIn: "Baik",
      });

      const resAlready = await returnAssetClearanceAction({
        itemId: "clr-asset-1",
        conditionIn: "Baik",
        nextStatus: "IN_STOCK",
      });
      expect(resAlready.success).toBe(true);
      expect(mockClearanceUpdate).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: "clr-asset-1" },
          data: expect.objectContaining({
            status: "DONE",
            note: expect.stringContaining("sudah tercatat dikembalikan"),
          }),
        }),
      );
    });

    it("itConfirmClearanceAction hanya mengizinkan pemilik clearance_it:all pada item responsible IT dan menolak item HR maupun HR biasa", async () => {
      // HR ditolak pada itConfirmClearanceAction
      mockActor({
        userId: "u-hr",
        email: "hr@pspk.id",
        employeeId: "emp-hr",
        roles: ["admin_hr"],
        permissions: ["hris.offboarding.manage:all"],
      });
      const resHrDenied = await itConfirmClearanceAction({ itemId: "clr-it-1" });
      expect(resHrDenied.success).toBe(false);
      expect(resHrDenied.message).toMatch(/clearance_it:all/i);

      // Admin IT ditolak bila item milik HR
      mockActor({
        userId: "u-it",
        email: "it@pspk.id",
        employeeId: "emp-it",
        roles: ["admin_it"],
        permissions: ["hris.offboarding.clearance_it:all"],
      });
      mockClearanceFindUnique.mockResolvedValueOnce({
        id: "clr-hr-1",
        caseId: "case-1",
        source: "MANUAL",
        responsible: "HR",
        title: "Kartu akses",
        status: "PENDING",
        case: { id: "case-1", employeeId: "emp-staff", status: "IN_PROGRESS" },
      });
      const resWrongOwner = await itConfirmClearanceAction({ itemId: "clr-hr-1" });
      expect(resWrongOwner.success).toBe(false);
      expect(resWrongOwner.message).toMatch(/tanggung jawab IT/i);

      // Admin IT berhasil mengonfirmasi item IT
      mockClearanceFindUnique.mockResolvedValueOnce({
        id: "clr-it-1",
        caseId: "case-1",
        source: "CREDENTIAL",
        responsible: "IT",
        title: "AWS Console",
        status: "PENDING",
        case: { id: "case-1", employeeId: "emp-staff", status: "IN_PROGRESS" },
      });
      const resItOk = await itConfirmClearanceAction({
        itemId: "clr-it-1",
        note: "PIC dialihkan & sandi diganti",
      });
      expect(resItOk.success).toBe(true);
      expect(mockClearanceUpdate).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: "clr-it-1" },
          data: expect.objectContaining({ status: "DONE", doneById: "u-it" }),
        }),
      );

      // getItClearanceTasksAction
      mockGetItClearanceTasks.mockResolvedValueOnce([{ id: "clr-it-2", title: "Email kantor" }]);
      const resTasks = await getItClearanceTasksAction();
      expect(resTasks.success).toBe(true);
    });

    it("skipRequirementAction dan markClearanceNotApplicableAction menolak non-HR dan alasan kosong serta mencatat event", async () => {
      mockActor({
        userId: "u-staff",
        email: "staff@pspk.id",
        employeeId: "emp-staff",
        roles: ["staff"],
        permissions: ["hris.offboarding.request:own"],
      });
      const resNonHr = await skipRequirementAction({
        caseId: "case-1",
        requirement: "FEEDBACK",
        reason: "Coba lewati sendiri",
      });
      expect(resNonHr.success).toBe(false);

      mockActor({
        userId: "u-hr",
        email: "hr@pspk.id",
        employeeId: "emp-hr",
        roles: ["admin_hr"],
        permissions: ["hris.offboarding.manage:all"],
      });
      const resEmpty = await skipRequirementAction({
        caseId: "case-1",
        requirement: "HANDOVER",
        reason: "   ",
      });
      expect(resEmpty.success).toBe(false);

      mockCaseFindUnique.mockResolvedValueOnce({
        id: "case-1",
        employeeId: "emp-staff",
        status: "IN_PROGRESS",
      });
      const resSkip = await skipRequirementAction({
        caseId: "case-1",
        requirement: "HANDOVER",
        reason: "Tidak ada tugas aktif yang perlu diserahterimakan.",
      });
      expect(resSkip.success).toBe(true);
      expect(mockEventCreate).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            action: "SKIP_HANDOVER",
            note: expect.stringContaining("Dilewati oleh HR:"),
          }),
        }),
      );

      mockClearanceFindUnique.mockResolvedValueOnce({
        id: "clr-it-2",
        caseId: "case-1",
        source: "ACCOUNT",
        responsible: "IT",
        title: "Akun login komputer",
        status: "PENDING",
        case: { id: "case-1", employeeId: "emp-staff", status: "IN_PROGRESS" },
      });
      const resNa = await markClearanceNotApplicableAction({
        itemId: "clr-it-2",
        reason: "Pegawai memakai perangkat pribadi tanpa akun domain kantor.",
      });
      expect(resNa.success).toBe(true);
      expect(mockClearanceUpdate).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: "clr-it-2" },
          data: expect.objectContaining({ status: "NOT_APPLICABLE" }),
        }),
      );
    });

    it("saveFeedbackAction & submitExitInterviewAction menolak atasan dan mengunci wawancara setelah completeInterviewAction", async () => {
      // Atasan mencoba mengisi umpan balik / exit interview bawahan -> ditolak
      mockActor({
        userId: "u-mgr",
        email: "mgr@pspk.id",
        employeeId: "emp-mgr",
        roles: ["manager"],
        permissions: ["hris.offboarding.request:own"],
      });
      mockCaseFindUnique.mockResolvedValueOnce({
        id: "case-1",
        employeeId: "emp-staff",
        approverManagerId: "emp-mgr",
        finalApproverId: null,
        status: "IN_PROGRESS",
      });
      expect(
        (
          await saveFeedbackAction({
            caseId: "case-1",
            feedbackLearning: "Isi paksa atasan",
            feedbackImprovement: "Isi paksa atasan",
          })
        ).success,
      ).toBe(false);

      mockCaseFindUnique.mockResolvedValueOnce({
        id: "case-1",
        employeeId: "emp-staff",
        approverManagerId: "emp-mgr",
        finalApproverId: null,
        status: "IN_PROGRESS",
        exitInterview: null,
      });
      expect(
        (
          await submitExitInterviewAction({
            caseId: "case-1",
            reason: "A1_CAREER",
            explanation: "Isi paksa oleh atasan",
          })
        ).success,
      ).toBe(false);

      // Pemilik mencoba mengubah exit interview yang sudah diselesaikan HR (terkunci) -> ditolak
      mockActor({
        userId: "u-staff",
        email: "staff@pspk.id",
        employeeId: "emp-staff",
        roles: ["staff"],
        permissions: ["hris.offboarding.request:own"],
      });
      mockCaseFindUnique.mockResolvedValueOnce({
        id: "case-1",
        employeeId: "emp-staff",
        approverManagerId: "emp-mgr",
        finalApproverId: null,
        status: "IN_PROGRESS",
        exitInterview: { id: "int-1", completedAt: new Date("2026-12-20T00:00:00.000Z") },
      });
      const resLocked = await submitExitInterviewAction({
        caseId: "case-1",
        reason: "A1_CAREER",
        explanation: "Mencoba ubah setelah dikunci",
      });
      expect(resLocked.success).toBe(false);
      expect(resLocked.message).toMatch(/terkunci/i);

      // HR menjadwalkan & menyelesaikan wawancara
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
        status: "IN_PROGRESS",
        exitInterview: { id: "int-1", submittedAt: new Date("2026-12-19T00:00:00.000Z"), completedAt: null },
      });
      expect(
        (
          await scheduleInterviewAction({
            caseId: "case-1",
            scheduledAt: "2027-01-20T03:00:00.000Z",
            interviewerId: "emp-hr",
          })
        ).success,
      ).toBe(true);

      mockCaseFindUnique.mockResolvedValueOnce({
        id: "case-1",
        employeeId: "emp-staff",
        status: "IN_PROGRESS",
        exitInterview: { id: "int-1", submittedAt: new Date("2026-12-19T00:00:00.000Z"), completedAt: null },
      });
      expect((await completeInterviewAction({ caseId: "case-1", interviewerNote: "Baik" })).success).toBe(
        true,
      );
    });

    it("saveHandoverItemAction, submitHandoverAction, verifyHandoverAction, confirmClearanceAction, dan addManualClearanceItemAction berjalan sesuai otorisasi", async () => {
      mockActor({
        userId: "u-staff",
        email: "staff@pspk.id",
        employeeId: "emp-staff",
        roles: ["staff"],
        permissions: ["hris.offboarding.request:own"],
      });
      mockCaseFindUnique.mockResolvedValueOnce({
        id: "case-1",
        employeeId: "emp-staff",
        approverManagerId: "emp-mgr",
        finalApproverId: null,
        status: "IN_PROGRESS",
      });
      mockHandoverCreate.mockResolvedValueOnce({ id: "ho-1" });
      expect(
        (
          await saveHandoverItemAction({
            caseId: "case-1",
            subject: "Proyek Katalis",
            jobDesc: "Laporan evaluasi daerah",
          })
        ).success,
      ).toBe(true);

      mockCaseFindUnique.mockResolvedValueOnce({
        id: "case-1",
        employeeId: "emp-staff",
        approverManagerId: "emp-mgr",
        finalApproverId: null,
        status: "IN_PROGRESS",
      });
      mockHandoverUpdateMany.mockResolvedValueOnce({ count: 1 });
      expect((await submitHandoverAction({ caseId: "case-1" })).success).toBe(true);

      // Verifikasi oleh atasan
      mockActor({
        userId: "u-mgr",
        email: "mgr@pspk.id",
        employeeId: "emp-mgr",
        roles: ["staff"],
        permissions: ["hris.offboarding.request:own"],
      });
      mockHandoverFindUnique.mockResolvedValueOnce({
        id: "ho-1",
        caseId: "case-1",
        status: "SUBMITTED",
        case: {
          id: "case-1",
          employeeId: "emp-staff",
          approverManagerId: "emp-mgr",
          finalApproverId: null,
          managerSkipped: false,
          status: "IN_PROGRESS",
        },
      });
      expect((await verifyHandoverAction({ itemId: "ho-1", decision: "VERIFY" })).success).toBe(true);

      // HR tambah item manual & konfirmasi item HR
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
        status: "IN_PROGRESS",
      });
      mockClearanceCreate.mockResolvedValueOnce({ id: "clr-manual-1" });
      expect(
        (
          await addManualClearanceItemAction({
            caseId: "case-1",
            title: "Lisensi Figma",
            responsible: "IT",
          })
        ).success,
      ).toBe(true);
      expect(mockNotifyOffboarding).toHaveBeenCalledWith("IT_ITEMS_CREATED", "case-1", {
        itItemTitles: ["Lisensi Figma"],
      });

      mockClearanceFindUnique.mockResolvedValueOnce({
        id: "clr-manual-hr",
        caseId: "case-1",
        source: "MANUAL",
        responsible: "HR",
        title: "Kartu Akses Gedung",
        status: "PENDING",
        case: { id: "case-1", employeeId: "emp-staff", status: "IN_PROGRESS" },
      });
      expect(
        (await confirmClearanceAction({ itemId: "clr-manual-hr", status: "DONE" })).success,
      ).toBe(true);
    });
  });

  describe("getSubordinateReassignmentDataAction & reassignSubordinatesAction", () => {
    it("menolak pengguna yang tidak memiliki izin HR offboarding dan employee write", async () => {
      // Hanya punya izin offboarding tanpa employee.write:all
      mockActor({
        userId: "u-limited",
        email: "limited@pspk.id",
        employeeId: "emp-limited",
        roles: ["staff"],
        permissions: ["hris.offboarding.manage:all"],
      });

      const loadRes = await getSubordinateReassignmentDataAction("case-1");
      expect(loadRes.success).toBe(false);
      expect(mockGetSubordinateReassignmentData).not.toHaveBeenCalled();

      const execRes = await reassignSubordinatesAction({
        caseId: "case-1",
        subordinateIds: ["emp-b1"],
        newManagerId: "emp-mgr-new",
      });
      expect(execRes.success).toBe(false);
      expect(mockReassignSubordinatesInTx).not.toHaveBeenCalled();
    });

    it("menolak HR yang mencoba mengalihkan bawahan dari kasus offboarding miliknya sendiri", async () => {
      mockActor({
        userId: "u-hr-self",
        email: "hr@pspk.id",
        employeeId: "emp-hr-self",
        roles: ["admin_hr"],
        permissions: ["hris.offboarding.manage:all", "hris.employee.write:all"],
      });

      mockGetSubordinateReassignmentData.mockResolvedValueOnce({
        caseId: "case-self",
        oldManager: { id: "emp-hr-self", fullName: "HR Sendiri", employeeNo: "PSPK-001" },
        subordinates: [],
        candidates: [],
        hierarchy: [],
      });

      const loadRes = await getSubordinateReassignmentDataAction("case-self");
      expect(loadRes.success).toBe(false);
      expect(loadRes.message).toMatch(/milik Anda sendiri/i);

      mockCaseFindUnique.mockResolvedValueOnce({
        id: "case-self",
        employeeId: "emp-hr-self",
      });
      const execRes = await reassignSubordinatesAction({
        caseId: "case-self",
        subordinateIds: ["emp-b1"],
        newManagerId: "emp-mgr-new",
      });
      expect(execRes.success).toBe(false);
      expect(execRes.message).toMatch(/milik Anda sendiri/i);
      expect(mockReassignSubordinatesInTx).not.toHaveBeenCalled();
    });

    it("menjalankan pengalihan dalam satu transaksi, merevalidasi rute lintas modul, dan menyertakan info aktivasi peran IT bila perlu", async () => {
      mockActor({
        userId: "u-hr",
        email: "hr@pspk.id",
        employeeId: "emp-hr",
        roles: ["admin_hr"],
        permissions: ["hris.offboarding.manage:all", "hris.employee.write:all"],
      });

      mockCaseFindUnique.mockResolvedValueOnce({
        id: "case-1",
        employeeId: "emp-old-mgr",
      });
      mockReassignSubordinatesInTx.mockResolvedValueOnce({
        oldManagerName: "Budi Lama",
        newManagerName: "Raka Senior",
        reassignedCount: 3,
        reassignedNames: ["Ani", "Dedi", "Tia"],
        performanceReviewsMoved: 2,
        performanceReviewsKeptManagerReview: 0,
        timesheetReviewsMoved: 0,
        timesheetReviewsDeduplicated: 0,
        timesheetReviewsSkippedNoPermission: 1,
        offboardingCasesMoved: 0,
        newManagerNeedsManagerRole: true,
        itNotifiedForRoleActivation: true,
      });

      const res = await reassignSubordinatesAction({
        caseId: "case-1",
        subordinateIds: ["b1", "b2", "b3"],
        newManagerId: "emp-raka",
      });

      expect(res.success).toBe(true);
      if (res.success) {
        expect(res.message).toContain("3 pegawai berhasil dialihkan dari Budi Lama ke Raka Senior");
        expect(res.message).toMatch(/Admin IT/i);
      }
      expect(mockReassignSubordinatesInTx).toHaveBeenCalledTimes(1);
      expect(mockRevalidatePath).toHaveBeenCalledWith("/offboarding/case-1");
      expect(mockRevalidatePath).toHaveBeenCalledWith("/karyawan/struktur");
      expect(mockRevalidatePath).toHaveBeenCalledWith("/cuti/persetujuan");
      expect(mockRevalidatePath).toHaveBeenCalledWith("/timesheet/persetujuan");
      expect(mockRevalidatePath).toHaveBeenCalledWith("/kinerja");
      expect(mockRevalidatePath).toHaveBeenCalledWith("/karyawan");
    });
  });
});
