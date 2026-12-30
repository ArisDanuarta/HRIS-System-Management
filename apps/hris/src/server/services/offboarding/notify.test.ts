import { describe, it, expect, vi, beforeEach } from "vitest";

const {
  mockCaseFindUnique,
  mockEmployeeFindUnique,
  mockEmployeeFindFirst,
  mockUserRoleFindFirst,
  mockUserRoleFindMany,
  mockEmailOutboxCreateMany,
  mockCreateNotification,
} = vi.hoisted(() => ({
  mockCaseFindUnique: vi.fn(),
  mockEmployeeFindUnique: vi.fn(),
  mockEmployeeFindFirst: vi.fn(),
  mockUserRoleFindFirst: vi.fn(),
  mockUserRoleFindMany: vi.fn(),
  mockEmailOutboxCreateMany: vi.fn(),
  mockCreateNotification: vi.fn(),
}));

vi.mock("@pspk/db", async () => {
  const actual = await vi.importActual<typeof import("@pspk/db")>("@pspk/db");
  return {
    ...actual,
    prisma: {
      offboardingCase: { findUnique: mockCaseFindUnique },
      employee: {
        findUnique: mockEmployeeFindUnique,
        findFirst: mockEmployeeFindFirst,
      },
      userRole: {
        findFirst: mockUserRoleFindFirst,
        findMany: mockUserRoleFindMany,
      },
      emailOutbox: {
        createMany: mockEmailOutboxCreateMany,
      },
    },
  };
});

vi.mock("../notification.service", () => ({
  createNotification: mockCreateNotification,
}));

import { prisma } from "@pspk/db";
import { enqueueOffboardingEmailsInTx, notifyOffboarding } from "./notify";

describe("notifyOffboarding - Resolusi link penerima non-HR vs HR", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockCaseFindUnique.mockResolvedValue({
      id: "case-1",
      status: "APPROVED",
      managerSkipped: false,
      requestedLastDate: new Date("2027-01-21T00:00:00.000Z"),
      employee: {
        id: "emp-owner",
        fullName: "Anisa Rahmawati",
        employeeNo: "PSPK-016",
        userId: "user-owner",
      },
      approverManager: { id: "emp-mgr", userId: "user-mgr" },
      finalApprover: null,
    });
    mockCreateNotification.mockResolvedValue(undefined);
  });

  it("mengirim tautan /persetujuan-offboarding/[id] ke Manajer penerima tembusan HR_DIRECT_APPROVED", async () => {
    mockEmployeeFindUnique.mockResolvedValueOnce({ userId: "user-jody" });
    mockUserRoleFindFirst.mockResolvedValueOnce(null);

    await notifyOffboarding("HR_DIRECT_APPROVED", "case-1", {
      notifyEmployeeId: "emp-jody",
    });

    expect(mockCreateNotification).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: "user-jody",
        title: "Pemberitahuan Pengesahan Offboarding oleh HR",
        link: "/persetujuan-offboarding/case-1",
      }),
    );
  });

  it("mengirim tautan /offboarding/[id] jika penerima tembusan memiliki izin HR", async () => {
    mockEmployeeFindUnique.mockResolvedValueOnce({ userId: "user-hr-2" });
    mockUserRoleFindFirst.mockResolvedValueOnce({ userId: "user-hr-2" });

    await notifyOffboarding("HR_DIRECT_APPROVED", "case-1", {
      notifyEmployeeId: "emp-hr-2",
    });

    expect(mockCreateNotification).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: "user-hr-2",
        title: "Pemberitahuan Pengesahan Offboarding oleh HR",
        link: "/offboarding/case-1",
      }),
    );
  });

  it("mengirim tautan /persetujuan-offboarding/[id] untuk pewawancara non-HR dan /offboarding/[id]?tab=exit-interview untuk pewawancara HR", async () => {
    mockUserRoleFindFirst.mockResolvedValueOnce(null);
    await notifyOffboarding("INTERVIEW_SCHEDULED", "case-1", {
      interviewerUserId: "user-mgr-interviewer",
    });

    expect(mockCreateNotification).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: "user-mgr-interviewer",
        title: "Penugasan Pewawancara Exit Interview",
        link: "/persetujuan-offboarding/case-1",
      }),
    );

    vi.clearAllMocks();
    mockCaseFindUnique.mockResolvedValue({
      id: "case-1",
      status: "IN_PROGRESS",
      managerSkipped: false,
      requestedLastDate: new Date("2027-01-21T00:00:00.000Z"),
      employee: {
        id: "emp-owner",
        fullName: "Anisa Rahmawati",
        employeeNo: "PSPK-016",
        userId: "user-owner",
      },
      approverManager: { id: "emp-mgr", userId: "user-mgr" },
      finalApprover: null,
    });
    mockUserRoleFindFirst.mockResolvedValueOnce({ userId: "user-hr-interviewer" });

    await notifyOffboarding("INTERVIEW_SCHEDULED", "case-1", {
      interviewerUserId: "user-hr-interviewer",
    });

    expect(mockCreateNotification).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: "user-hr-interviewer",
        title: "Penugasan Pewawancara Exit Interview",
        link: "/offboarding/case-1?tab=exit-interview",
      }),
    );
  });
});

describe("enqueueOffboardingEmailsInTx - Transactional EmailOutbox Offboarding", () => {
  const baseCase = {
    id: "case-100",
    status: "PENDING_MANAGER",
    managerSkipped: false,
    requestedLastDate: new Date("2027-02-15T00:00:00.000Z"),
    employee: {
      id: "emp-owner",
      fullName: "Anisa Rahmawati",
      workEmail: "anisa@pspk.id",
      personalEmail: "anisa.pribadi@gmail.com",
      userId: "user-owner",
      user: { email: "anisa@pspk.id", isActive: true },
    },
    approverManager: {
      id: "emp-mgr",
      fullName: "Dian Manajer",
      workEmail: "dian@pspk.id",
      personalEmail: null,
      userId: "user-mgr",
      user: { email: "dian@pspk.id", isActive: true },
    },
    finalApprover: {
      id: "emp-dir",
      fullName: "Nisa Direktur",
      workEmail: "direktur@pspk.id",
      personalEmail: null,
      userId: "user-dir",
      user: { email: "direktur@pspk.id", isActive: true },
    },
  };

  beforeEach(() => {
    vi.clearAllMocks();
    mockEmailOutboxCreateMany.mockResolvedValue({ count: 1 });
    mockCaseFindUnique.mockResolvedValue(baseCase);
  });

  it("SUBMITTED mengirim ke atasan langsung saat managerSkipped=false dan ke HR saat managerSkipped=true", async () => {
    await enqueueOffboardingEmailsInTx(prisma, "SUBMITTED", "case-100", { eventKey: "ev-1" });
    expect(mockEmailOutboxCreateMany).toHaveBeenCalledTimes(1);
    const mgrRow = mockEmailOutboxCreateMany.mock.calls[0]?.[0]?.data?.[0];
    expect(mgrRow).toMatchObject({
      dedupeKey: "offb:case-100:submitted:mgr:user-mgr",
      eventType: "OFFBOARDING_SUBMITTED_MANAGER",
      expectedStatus: "PENDING_MANAGER",
      recipientEmail: "dian@pspk.id",
    });

    vi.clearAllMocks();
    mockEmailOutboxCreateMany.mockResolvedValue({ count: 1 });
    mockCaseFindUnique.mockResolvedValueOnce({
      ...baseCase,
      status: "PENDING_HR",
      managerSkipped: true,
      approverManager: null,
    });
    mockUserRoleFindMany.mockResolvedValueOnce([
      {
        userId: "user-hr-1",
        user: {
          name: "Siti HR",
          email: "hr@pspk.id",
          employee: { fullName: "Siti HR", workEmail: "hr@pspk.id", personalEmail: null },
        },
      },
    ]);

    await enqueueOffboardingEmailsInTx(prisma, "SUBMITTED", "case-100", { eventKey: "ev-2" });
    const hrRow = mockEmailOutboxCreateMany.mock.calls[0]?.[0]?.data?.[0];
    expect(hrRow).toMatchObject({
      dedupeKey: "offb:case-100:submitted:hr:user-hr-1",
      eventType: "OFFBOARDING_SUBMITTED_HR",
      expectedStatus: "PENDING_HR",
      recipientEmail: "hr@pspk.id",
    });
  });

  it("IT_ITEMS_CREATED dan IT_ITEMS_OVERDUE mengirim ke Admin IT aktif dengan guard clearance IT", async () => {
    mockCaseFindUnique.mockResolvedValue({ ...baseCase, status: "IN_PROGRESS" });
    mockUserRoleFindMany.mockResolvedValueOnce([
      {
        userId: "user-it-1",
        user: {
          name: "Aris IT",
          email: "it@pspk.id",
          employee: { fullName: "Aris IT", workEmail: "it@pspk.id", personalEmail: null },
        },
      },
    ]);

    await enqueueOffboardingEmailsInTx(prisma, "IT_ITEMS_CREATED", "case-100", {
      itItemTitles: ["Google Workspace", "Brankas Kredensial"],
      eventKey: "ev-it-1",
    });

    const itRow = mockEmailOutboxCreateMany.mock.calls[0]?.[0]?.data?.[0];
    expect(itRow).toMatchObject({
      dedupeKey: "offb:case-100:it_items:ev-it-1:user-it-1",
      eventType: "OFFBOARDING_IT_ACTION_REQUIRED",
      expectedStatus: "IN_PROGRESS,PENDING_APPROVAL,APPROVED",
      guardMeta: { requirePendingItClearance: true },
      recipientEmail: "it@pspk.id",
    });
    expect(itRow.payload.actionPath).toBe("/offboarding/tugas-it");
  });

  it("REMIND mengirim email ke pihak yang gilirannya bertindak sesuai status kasus", async () => {
    // 1. PENDING_MANAGER -> Atasan
    mockCaseFindUnique.mockResolvedValueOnce({ ...baseCase, status: "PENDING_MANAGER" });
    await enqueueOffboardingEmailsInTx(prisma, "REMIND", "case-100", { todayStr: "2026-12-30" });
    expect(mockEmailOutboxCreateMany.mock.calls[0]?.[0]?.data?.[0]).toMatchObject({
      dedupeKey: "offb:case-100:remind:2026-12-30:user-mgr",
      expectedStatus: "PENDING_MANAGER",
      recipientEmail: "dian@pspk.id",
    });

    // 2. PENDING_APPROVAL -> Pengesah Akhir
    mockCaseFindUnique.mockResolvedValueOnce({ ...baseCase, status: "PENDING_APPROVAL" });
    await enqueueOffboardingEmailsInTx(prisma, "REMIND", "case-100", { todayStr: "2026-12-30" });
    expect(mockEmailOutboxCreateMany.mock.calls[1]?.[0]?.data?.[0]).toMatchObject({
      dedupeKey: "offb:case-100:remind:2026-12-30:user-dir",
      expectedStatus: "PENDING_APPROVAL",
      recipientEmail: "direktur@pspk.id",
    });

    // 3. IN_PROGRESS -> Pegawai
    mockCaseFindUnique.mockResolvedValueOnce({ ...baseCase, status: "IN_PROGRESS" });
    await enqueueOffboardingEmailsInTx(prisma, "REMIND", "case-100", { todayStr: "2026-12-30" });
    expect(mockEmailOutboxCreateMany.mock.calls[2]?.[0]?.data?.[0]).toMatchObject({
      dedupeKey: "offb:case-100:remind:2026-12-30:user-owner",
      expectedStatus: "IN_PROGRESS",
      recipientEmail: "anisa@pspk.id",
    });
  });

  it("FINAL_APPROVED memakai personalEmail pegawai bila akun login kerja sudah nonaktif", async () => {
    mockCaseFindUnique.mockResolvedValueOnce({
      ...baseCase,
      status: "APPROVED",
      employee: {
        ...baseCase.employee,
        user: { email: "anisa@pspk.id", isActive: false },
      },
    });
    mockUserRoleFindMany.mockResolvedValueOnce([]);

    await enqueueOffboardingEmailsInTx(prisma, "FINAL_APPROVED", "case-100", {
      eventKey: "ev-final-1",
    });

    const ownerRow = mockEmailOutboxCreateMany.mock.calls[0]?.[0]?.data?.[0];
    expect(ownerRow).toMatchObject({
      eventType: "OFFBOARDING_FINAL_APPROVED",
      recipientEmail: "anisa.pribadi@gmail.com",
    });
  });

  it("HANDOVER_SUBMITTED, HANDOVER_REVISION, INTERVIEW_SCHEDULED, dan event non-email berperilaku sesuai aturan", async () => {
    // HANDOVER_SUBMITTED -> atasan
    mockCaseFindUnique.mockResolvedValueOnce({ ...baseCase, status: "IN_PROGRESS" });
    await enqueueOffboardingEmailsInTx(prisma, "HANDOVER_SUBMITTED", "case-100", {
      eventKey: "ev-ho-1",
    });
    expect(mockEmailOutboxCreateMany.mock.calls[0]?.[0]?.data?.[0]).toMatchObject({
      eventType: "OFFBOARDING_HANDOVER_SUBMITTED",
      guardMeta: { requirePendingHandoverSubmitted: true },
      recipientEmail: "dian@pspk.id",
    });

    // HANDOVER_REVISION -> pegawai
    mockCaseFindUnique.mockResolvedValueOnce({ ...baseCase, status: "IN_PROGRESS" });
    await enqueueOffboardingEmailsInTx(prisma, "HANDOVER_REVISION", "case-100");
    expect(mockEmailOutboxCreateMany.mock.calls[1]?.[0]?.data?.[0]).toMatchObject({
      eventType: "OFFBOARDING_HANDOVER_REVISION",
      guardMeta: { requirePendingHandoverRevision: true },
      recipientEmail: "anisa@pspk.id",
    });

    // INTERVIEW_SCHEDULED -> pegawai + pewawancara
    mockCaseFindUnique.mockResolvedValueOnce({ ...baseCase, status: "IN_PROGRESS" });
    mockEmployeeFindUnique.mockResolvedValueOnce({
      fullName: "Pewawancara HR",
      workEmail: "interviewer@pspk.id",
      personalEmail: null,
      user: { email: "interviewer@pspk.id", isActive: true },
    });
    mockUserRoleFindFirst.mockResolvedValueOnce({ userId: "user-interviewer" });
    await enqueueOffboardingEmailsInTx(prisma, "INTERVIEW_SCHEDULED", "case-100", {
      interviewerUserId: "user-interviewer",
      scheduledAtIso: "2027-02-01T03:00:00.000Z",
    });
    const interviewRows = mockEmailOutboxCreateMany.mock.calls[2]?.[0]?.data;
    expect(interviewRows).toHaveLength(2);
    expect(interviewRows[0].recipientEmail).toBe("anisa@pspk.id");
    expect(interviewRows[1].recipientEmail).toBe("interviewer@pspk.id");
    expect(interviewRows[1].payload.actionPath).toBe("/offboarding/case-100?tab=exit-interview");

    // CLOSED / CANCELLED / NOTICE_WAIVED -> tidak menulis EmailOutbox
    vi.clearAllMocks();
    mockCaseFindUnique.mockResolvedValue(baseCase);
    await enqueueOffboardingEmailsInTx(prisma, "CLOSED", "case-100");
    await enqueueOffboardingEmailsInTx(prisma, "CANCELLED", "case-100");
    await enqueueOffboardingEmailsInTx(prisma, "NOTICE_WAIVED", "case-100");
    expect(mockEmailOutboxCreateMany).not.toHaveBeenCalled();
  });
});
