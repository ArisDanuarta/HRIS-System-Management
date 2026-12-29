import { describe, it, expect, vi, beforeEach } from "vitest";

const {
  mockCaseFindFirst,
  mockCaseFindMany,
  mockCaseFindUnique,
  mockCaseCount,
  mockClearanceFindMany,
  mockCredentialFindMany,
  mockEmployeeFindMany,
  mockLeaveFindMany,
  mockPerformanceReviewFindMany,
  mockTimesheetReviewerFindMany,
} = vi.hoisted(() => ({
  mockCaseFindFirst: vi.fn(),
  mockCaseFindMany: vi.fn(),
  mockCaseFindUnique: vi.fn(),
  mockCaseCount: vi.fn(),
  mockClearanceFindMany: vi.fn(),
  mockCredentialFindMany: vi.fn(),
  mockEmployeeFindMany: vi.fn(),
  mockLeaveFindMany: vi.fn(),
  mockPerformanceReviewFindMany: vi.fn(),
  mockTimesheetReviewerFindMany: vi.fn(),
}));

vi.mock("@pspk/db", () => ({
  prisma: {
    offboardingCase: {
      findFirst: mockCaseFindFirst,
      findMany: mockCaseFindMany,
      findUnique: mockCaseFindUnique,
      count: mockCaseCount,
    },
    clearanceItem: {
      findMany: mockClearanceFindMany,
    },
    credential: {
      findMany: mockCredentialFindMany,
    },
    employee: {
      findMany: mockEmployeeFindMany,
    },
    leaveRequest: {
      findMany: mockLeaveFindMany,
    },
    performanceReview: {
      findMany: mockPerformanceReviewFindMany,
    },
    timesheetReviewer: {
      findMany: mockTimesheetReviewerFindMany,
    },
  },
}));

import {
  getMyOffboardingCase,
  getManagerOffboardingTasks,
  getManagerOffboardingCase,
  getFinalApproverTasks,
  getFinalApproverCase,
  getNotifyRecipientOffboardingCase,
  getInterviewerOffboardingCase,
  getOffboardingNonHrAccessTarget,
  getHrOffboardingList,
  getHrOffboardingCase,
  getItClearanceTasks,
  getOffboardingTaskCount,
  getFinalApproverCandidates,
  getSubordinateReassignmentData,
} from "./offboarding.queries";

function collectKeysDeep(obj: unknown, out = new Set<string>()): Set<string> {
  if (!obj || typeof obj !== "object") return out;
  for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
    out.add(k);
    if (v && typeof v === "object") {
      collectKeysDeep(v, out);
    }
  }
  return out;
}

describe("offboarding.queries.ts - Isolasi Query Berbasis Peran", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockCaseFindFirst.mockResolvedValue(null);
    mockCaseFindMany.mockResolvedValue([]);
    mockCaseFindUnique.mockResolvedValue(null);
    mockCaseCount.mockResolvedValue(0);
    mockClearanceFindMany.mockResolvedValue([]);
    mockEmployeeFindMany.mockResolvedValue([]);
  });

  it("getManagerOffboardingCase memakai select eksplisit tanpa umpan balik, exitInterview, interviewerNote, atau passwordEnc dan membatasi ke bawahan sendiri", async () => {
    await getManagerOffboardingCase("case-1", "emp-mgr-1");

    expect(mockCaseFindFirst).toHaveBeenCalledTimes(1);
    const callArg = mockCaseFindFirst.mock.calls[0]?.[0];
    expect(callArg.where).toEqual({
      id: "case-1",
      approverManagerId: "emp-mgr-1",
      employeeId: { not: "emp-mgr-1" },
    });
    expect(callArg.include).toBeUndefined();
    expect(callArg.select).toBeDefined();

    const selectedKeys = collectKeysDeep(callArg.select);
    expect(selectedKeys.has("reasonNote")).toBe(true);
    expect(selectedKeys.has("handoverItems")).toBe(true);
    expect(selectedKeys.has("clearanceItems")).toBe(true);
    expect(selectedKeys.has("feedbackLearning")).toBe(false);
    expect(selectedKeys.has("feedbackImprovement")).toBe(false);
    expect(selectedKeys.has("feedbackSkippedReason")).toBe(false);
    expect(selectedKeys.has("exitInterview")).toBe(false);
    expect(selectedKeys.has("interviewSkippedReason")).toBe(false);
    expect(selectedKeys.has("interviewerNote")).toBe(false);
    expect(selectedKeys.has("passwordEnc")).toBe(false);
  });

  it("getManagerOffboardingTasks hanya mengambil kasus bawahan dengan select tanpa data rahasia", async () => {
    await getManagerOffboardingTasks("emp-mgr-1");

    const callArg = mockCaseFindMany.mock.calls[0]?.[0];
    expect(callArg.where).toMatchObject({
      approverManagerId: "emp-mgr-1",
      employeeId: { not: "emp-mgr-1" },
    });
    const selectedKeys = collectKeysDeep(callArg.select);
    expect(selectedKeys.has("feedbackLearning")).toBe(false);
    expect(selectedKeys.has("exitInterview")).toBe(false);
    expect(selectedKeys.has("interviewerNote")).toBe(false);
    expect(selectedKeys.has("passwordEnc")).toBe(false);
  });

  it("getFinalApproverCase menyertakan umpan balik namun TIDAK menyertakan exitInterview atau interviewerNote dan hanya kasus yang ditugaskan", async () => {
    await getFinalApproverCase("case-2", "emp-dir-1");

    const callArg = mockCaseFindFirst.mock.calls[0]?.[0];
    expect(callArg.where).toEqual({
      id: "case-2",
      finalApproverId: "emp-dir-1",
      employeeId: { not: "emp-dir-1" },
    });
    expect(callArg.include).toBeUndefined();

    const selectedKeys = collectKeysDeep(callArg.select);
    expect(selectedKeys.has("feedbackLearning")).toBe(true);
    expect(selectedKeys.has("feedbackImprovement")).toBe(true);
    expect(selectedKeys.has("exitInterview")).toBe(false);
    expect(selectedKeys.has("interviewSkippedReason")).toBe(false);
    expect(selectedKeys.has("interviewerNote")).toBe(false);
    expect(selectedKeys.has("passwordEnc")).toBe(false);
  });

  it("getFinalApproverTasks hanya mengambil kasus berstatus PENDING_APPROVAL milik pengesah tersebut", async () => {
    await getFinalApproverTasks("emp-dir-1");

    const callArg = mockCaseFindMany.mock.calls[0]?.[0];
    expect(callArg.where).toEqual({
      finalApproverId: "emp-dir-1",
      employeeId: { not: "emp-dir-1" },
      status: "PENDING_APPROVAL",
    });
    const selectedKeys = collectKeysDeep(callArg.select);
    expect(selectedKeys.has("exitInterview")).toBe(false);
    expect(selectedKeys.has("interviewerNote")).toBe(false);
  });

  it("getNotifyRecipientOffboardingCase hanya membuka kasus tembusan HR_DIRECT tanpa exitInterview atau interviewerNote", async () => {
    await getNotifyRecipientOffboardingCase("case-notify", "emp-jody");

    const callArg = mockCaseFindFirst.mock.calls[0]?.[0];
    expect(callArg.where).toEqual({
      id: "case-notify",
      finalApprovalNotifyEmployeeId: "emp-jody",
      employeeId: { not: "emp-jody" },
    });
    const selectedKeys = collectKeysDeep(callArg.select);
    expect(selectedKeys.has("exitInterview")).toBe(false);
    expect(selectedKeys.has("interviewerNote")).toBe(false);
  });

  it("getInterviewerOffboardingCase menyembunyikan umpan balik, alasan wawancara, dan catatan pewawancara", async () => {
    await getInterviewerOffboardingCase("case-iv", "emp-iv");

    const callArg = mockCaseFindFirst.mock.calls[0]?.[0];
    expect(callArg.where).toEqual({
      id: "case-iv",
      employeeId: { not: "emp-iv" },
      exitInterview: { is: { interviewerId: "emp-iv" } },
    });
    const selectedKeys = collectKeysDeep(callArg.select);
    expect(selectedKeys.has("scheduledAt")).toBe(true);
    expect(selectedKeys.has("feedbackLearning")).toBe(false);
    expect(selectedKeys.has("reason")).toBe(false);
    expect(selectedKeys.has("explanation")).toBe(false);
    expect(selectedKeys.has("suggestions")).toBe(false);
    expect(selectedKeys.has("interviewerNote")).toBe(false);
  });

  it("getOffboardingNonHrAccessTarget mengarahkan pemilik ke /resign-saya, penerima tembusan ke /persetujuan-offboarding/[id], dan menolak pihak tak terkait", async () => {
    mockCaseFindUnique.mockResolvedValueOnce({
      id: "case-x",
      employeeId: "emp-owner",
      approverManagerId: "emp-mgr",
      finalApproverId: null,
      finalApprovalNotifyEmployeeId: "emp-jody",
      exitInterview: { interviewerId: "emp-iv" },
    });
    expect(await getOffboardingNonHrAccessTarget("case-x", "emp-jody")).toBe(
      "/persetujuan-offboarding/case-x",
    );

    mockCaseFindUnique.mockResolvedValueOnce({
      id: "case-x",
      employeeId: "emp-owner",
      approverManagerId: "emp-mgr",
      finalApproverId: null,
      finalApprovalNotifyEmployeeId: "emp-jody",
      exitInterview: { interviewerId: "emp-iv" },
    });
    expect(await getOffboardingNonHrAccessTarget("case-x", "emp-other")).toBeNull();
  });

  it("getMyOffboardingCase menyertakan exitInterview milik sendiri TANPA interviewerNote", async () => {
    await getMyOffboardingCase("emp-staff-1");

    const callArg = mockCaseFindFirst.mock.calls[0]?.[0];
    expect(callArg.where).toEqual({ employeeId: "emp-staff-1" });
    expect(callArg.include).toBeUndefined();

    const selectedKeys = collectKeysDeep(callArg.select);
    expect(selectedKeys.has("feedbackLearning")).toBe(true);
    expect(selectedKeys.has("exitInterview")).toBe(true);
    expect(selectedKeys.has("explanation")).toBe(true);
    expect(selectedKeys.has("interviewerNote")).toBe(false);
    expect(selectedKeys.has("passwordEnc")).toBe(false);
  });

  it("getHrOffboardingCase menyertakan interviewerNote lengkap dan tidak pernah memilih passwordEnc", async () => {
    await getHrOffboardingCase("case-hr-1");

    const callArg = mockCaseFindUnique.mock.calls[0]?.[0];
    expect(callArg.where).toEqual({ id: "case-hr-1" });
    const selectedKeys = collectKeysDeep(callArg.select);
    expect(selectedKeys.has("feedbackLearning")).toBe(true);
    expect(selectedKeys.has("exitInterview")).toBe(true);
    expect(selectedKeys.has("interviewerNote")).toBe(true);
    expect(selectedKeys.has("passwordEnc")).toBe(false);
  });

  it("getHrOffboardingList menerapkan paginasi dan filter status/tipe/pencarian", async () => {
    mockCaseCount.mockResolvedValueOnce(1);
    mockCaseFindMany.mockResolvedValueOnce([{ id: "case-1" }]);

    const result = await getHrOffboardingList(
      { status: "IN_PROGRESS", type: "RESIGNATION", search: "Nadia" },
      { page: 1, limit: 10 },
    );

    expect(result.total).toBe(1);
    expect(result.page).toBe(1);
    expect(result.limit).toBe(10);
    expect(result.totalPages).toBe(1);
    const findArg = mockCaseFindMany.mock.calls[0]?.[0];
    expect(findArg.where).toMatchObject({
      status: "IN_PROGRESS",
      type: "RESIGNATION",
    });
  });

  it("getItClearanceTasks hanya mengambil item responsible IT tanpa memuat isi kasus sensitif maupun passwordEnc, dan menyinkronkan metadata kredensial SysMgmt", async () => {
    const submittedAt = new Date("2026-12-22T04:42:00.000Z");
    mockClearanceFindMany.mockResolvedValueOnce([
      {
        id: "clr-cred-1",
        caseId: "case-1",
        source: "CREDENTIAL",
        responsible: "IT",
        refId: "cred-1",
        title: "LPSE Pengadaan",
        detail: "Alihkan PIC",
        status: "PENDING",
        note: null,
        createdAt: new Date("2026-12-22T04:59:00.000Z"),
        case: {
          id: "case-1",
          status: "IN_PROGRESS",
          submittedAt,
          requestedLastDate: new Date("2027-01-21T00:00:00.000Z"),
          exitAppliedAt: null,
          employee: {
            id: "emp-anisa",
            fullName: "Anisa Rahmawati",
            employeeNo: "PSPK-016",
            currentDepartment: { name: "Keuangan" },
          },
        },
      },
      {
        id: "clr-acc-1",
        caseId: "case-1",
        source: "ACCOUNT",
        responsible: "IT",
        refId: "WORK_EMAIL",
        title: "Email kantor",
        detail: "Cabut email",
        status: "PENDING",
        note: null,
        createdAt: new Date("2026-12-22T04:59:00.000Z"),
        case: {
          id: "case-1",
          status: "IN_PROGRESS",
          submittedAt,
          requestedLastDate: new Date("2027-01-21T00:00:00.000Z"),
          exitAppliedAt: null,
          employee: {
            id: "emp-anisa",
            fullName: "Anisa Rahmawati",
            employeeNo: "PSPK-016",
            currentDepartment: { name: "Keuangan" },
          },
        },
      },
    ]);

    mockCredentialFindMany.mockResolvedValueOnce([
      {
        id: "cred-1",
        picEmployeeId: "emp-budi",
        isActive: true,
        lastRotatedAt: new Date("2026-12-22T06:15:00.000Z"),
        picEmployee: { fullName: "Budi Prasetyo" },
      },
    ]);

    const tasks = await getItClearanceTasks();

    const callArg = mockClearanceFindMany.mock.calls[0]?.[0];
    expect(callArg.where).toMatchObject({
      responsible: "IT",
      status: "PENDING",
    });
    const selectedKeys = collectKeysDeep(callArg.select);
    expect(selectedKeys.has("reasonNote")).toBe(false);
    expect(selectedKeys.has("feedbackLearning")).toBe(false);
    expect(selectedKeys.has("exitInterview")).toBe(false);
    expect(selectedKeys.has("passwordEnc")).toBe(false);

    const credCallArg = mockCredentialFindMany.mock.calls[0]?.[0];
    expect(credCallArg.where).toEqual({ id: { in: ["cred-1"] } });
    const credKeys = collectKeysDeep(credCallArg.select);
    expect(credKeys.has("passwordEnc")).toBe(false);

    expect(tasks).toHaveLength(2);
    expect(tasks[0]?.credentialSync).toMatchObject({
      state: "READY",
      picChanged: true,
      currentPicName: "Budi Prasetyo",
      passwordRotated: true,
    });
    expect(tasks[1]?.credentialSync).toBeNull();
  });

  it("getOffboardingTaskCount menghitung tugas aktif sebagai atasan dan pengesah tanpa menghitung kasus sendiri", async () => {
    mockCaseCount.mockResolvedValueOnce(2).mockResolvedValueOnce(1);

    const counts = await getOffboardingTaskCount("emp-1");
    expect(counts).toEqual({ asManager: 2, asFinalApprover: 1 });
    expect(mockCaseCount).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        where: expect.objectContaining({
          approverManagerId: "emp-1",
          employeeId: { not: "emp-1" },
        }),
      }),
    );
    expect(mockCaseCount).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        where: {
          finalApproverId: "emp-1",
          employeeId: { not: "emp-1" },
          status: "PENDING_APPROVAL",
        },
      }),
    );
  });

  it("getFinalApproverCandidates mengurutkan kandidat sesuai tier (LEADERSHIP/GOVERNANCE -> tanpa atasan berbawahan -> isUnitHead -> lainnya) dan mengecualikan pemohon", async () => {
    mockEmployeeFindMany.mockResolvedValueOnce([
      {
        id: "emp-regular",
        fullName: "Andi Staf",
        employeeNo: "PSPK-004",
        managerId: "emp-head",
        currentDepartment: { name: "Riset", type: "INITIATIVE" },
        currentPosition: { title: "Peneliti", isUnitHead: false },
        _count: { directReports: 0 },
      },
      {
        id: "emp-head",
        fullName: "Budi Kepala Unit",
        employeeNo: "PSPK-003",
        managerId: "emp-dir",
        currentDepartment: { name: "Riset", type: "INITIATIVE" },
        currentPosition: { title: "Kepala Unit", isUnitHead: true },
        _count: { directReports: 2 },
      },
      {
        id: "emp-root",
        fullName: "Citra Mandiri",
        employeeNo: "PSPK-002",
        managerId: null,
        currentDepartment: { name: "Operasional", type: "SUPPORT" },
        currentPosition: { title: "Koordinator", isUnitHead: false },
        _count: { directReports: 3 },
      },
      {
        id: "emp-dir",
        fullName: "Dina Direktur",
        employeeNo: "PSPK-001",
        managerId: null,
        currentDepartment: { name: "Direktorat Eksekutif", type: "LEADERSHIP" },
        currentPosition: { title: "Direktur Eksekutif", isUnitHead: true },
        _count: { directReports: 5 },
      },
    ]);

    const candidates = await getFinalApproverCandidates("emp-applicant");

    const findArg = mockEmployeeFindMany.mock.calls[0]?.[0];
    expect(findArg.where).toMatchObject({
      id: { not: "emp-applicant" },
      deletedAt: null,
      userId: { not: null },
      user: { isActive: true },
    });

    expect(candidates.map((c) => c.id)).toEqual([
      "emp-dir",
      "emp-root",
      "emp-head",
      "emp-regular",
    ]);
    expect(candidates[0]?.recommendationTier).toBe(1);
    expect(candidates[1]?.recommendationTier).toBe(2);
    expect(candidates[2]?.recommendationTier).toBe(3);
    expect(candidates[3]?.recommendationTier).toBe(4);
  });

  it("getSubordinateReassignmentData mengagregasi tanggungan per bawahan, mengecualikan pegawai offboarding dari kandidat, dan memprioritaskan akses manajer", async () => {
    mockCaseFindUnique.mockResolvedValueOnce({
      id: "case-old-mgr",
      employeeId: "emp-old-mgr",
      employee: { id: "emp-old-mgr", fullName: "Budi Lama", employeeNo: "PSPK-001" },
    });

    // 1: subordinatesRaw, 2: hierarchyRows, 3: candidatesRaw
    mockEmployeeFindMany
      .mockResolvedValueOnce([
        {
          id: "emp-b1",
          employeeNo: "PSPK-010",
          fullName: "Ani",
          status: "ACTIVE",
          currentDepartment: { name: "Riset" },
          currentPosition: { title: "Peneliti" },
        },
        {
          id: "emp-b2",
          employeeNo: "PSPK-011",
          fullName: "Dedi",
          status: "ON_LEAVE",
          currentDepartment: { name: "Riset" },
          currentPosition: { title: "Analis" },
        },
      ])
      .mockResolvedValueOnce([
        { id: "emp-old-mgr", managerId: null },
        { id: "emp-b1", managerId: "emp-old-mgr" },
        { id: "emp-b2", managerId: "emp-old-mgr" },
        { id: "emp-mgr-ready", managerId: null },
      ])
      .mockResolvedValueOnce([
        {
          id: "emp-staff-only",
          employeeNo: "PSPK-020",
          fullName: "Alfa Staff",
          status: "ACTIVE",
          userId: "u-alfa",
          currentDepartment: { name: "Riset" },
          currentPosition: { title: "Peneliti Senior" },
          user: {
            isActive: true,
            roles: [{ role: { key: "staff", name: "Karyawan", permissions: [] } }],
          },
        },
        {
          id: "emp-exiting-other",
          employeeNo: "PSPK-021",
          fullName: "Bambang Keluar",
          status: "ACTIVE",
          userId: "u-bambang",
          currentDepartment: { name: "Riset" },
          currentPosition: { title: "Lead" },
          user: {
            isActive: true,
            roles: [{ role: { key: "manager", name: "Manajer", permissions: [] } }],
          },
        },
        {
          id: "emp-mgr-ready",
          employeeNo: "PSPK-022",
          fullName: "Zara Manajer",
          status: "ACTIVE",
          userId: "u-zara",
          currentDepartment: { name: "Riset" },
          currentPosition: { title: "Lead Riset" },
          user: {
            isActive: true,
            roles: [
              {
                role: {
                  key: "manager",
                  name: "Manajer / Atasan",
                  permissions: [
                    { permission: { key: "hris.leave.approve:team" } },
                    { permission: { key: "hris.timesheet.review:team" } },
                  ],
                },
              },
            ],
          },
        },
      ]);

    mockCaseFindMany.mockResolvedValueOnce([
      { employeeId: "emp-old-mgr", approverManagerId: null },
      { employeeId: "emp-exiting-other", approverManagerId: null },
      { employeeId: "emp-b2", approverManagerId: "emp-old-mgr" },
    ]);

    mockLeaveFindMany.mockResolvedValueOnce([{ employeeId: "emp-b1" }, { employeeId: "emp-b1" }]);
    mockPerformanceReviewFindMany.mockResolvedValueOnce([
      { employeeId: "emp-b1", status: "SELF_REVIEW" },
      { employeeId: "emp-b2", status: "MANAGER_REVIEW" },
    ]);
    mockTimesheetReviewerFindMany.mockResolvedValueOnce([
      { submission: { employeeId: "emp-b1" } },
    ]);

    const res = await getSubordinateReassignmentData("case-old-mgr");

    expect(res).not.toBeNull();
    expect(res?.subordinates).toEqual([
      expect.objectContaining({
        id: "emp-b1",
        pendingLeavesCount: 2,
        openPerformanceReviewsCount: 1,
        keptManagerReviewsCount: 0,
        pendingTimesheetsCount: 1,
        hasActiveOffboarding: false,
      }),
      expect.objectContaining({
        id: "emp-b2",
        pendingLeavesCount: 0,
        openPerformanceReviewsCount: 0,
        keptManagerReviewsCount: 1,
        pendingTimesheetsCount: 0,
        hasActiveOffboarding: true,
      }),
    ]);

    // emp-exiting-other dikeluarkan; emp-mgr-ready (hasManagerAccess: true) diurutkan sebelum Alfa Staff
    expect(res?.candidates.map((c) => c.id)).toEqual(["emp-mgr-ready", "emp-staff-only"]);
    expect(res?.candidates[0]).toMatchObject({
      hasManagerAccess: true,
      canReviewTimesheet: true,
    });
    expect(res?.candidates[1]).toMatchObject({
      hasManagerAccess: false,
      canReviewTimesheet: false,
    });
  });
});
