import { describe, it, expect, vi, beforeEach } from "vitest";

const {
  mockCaseFindUnique,
  mockEmployeeFindUnique,
  mockUserRoleFindFirst,
  mockUserRoleFindMany,
  mockCreateNotification,
} = vi.hoisted(() => ({
  mockCaseFindUnique: vi.fn(),
  mockEmployeeFindUnique: vi.fn(),
  mockUserRoleFindFirst: vi.fn(),
  mockUserRoleFindMany: vi.fn(),
  mockCreateNotification: vi.fn(),
}));

vi.mock("@pspk/db", () => ({
  prisma: {
    offboardingCase: { findUnique: mockCaseFindUnique },
    employee: { findUnique: mockEmployeeFindUnique },
    userRole: {
      findFirst: mockUserRoleFindFirst,
      findMany: mockUserRoleFindMany,
    },
  },
}));

vi.mock("../notification.service", () => ({
  createNotification: mockCreateNotification,
}));

import { notifyOffboarding } from "./notify";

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
