import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

const {
  mockGetSession,
  mockGetAuthContext,
  mockCaseFindUnique,
  mockWriteAudit,
  mockGenClearance,
  mockGenInterview,
} = vi.hoisted(() => ({
  mockGetSession: vi.fn(),
  mockGetAuthContext: vi.fn(),
  mockCaseFindUnique: vi.fn(),
  mockWriteAudit: vi.fn(),
  mockGenClearance: vi.fn(),
  mockGenInterview: vi.fn(),
}));

vi.mock("next/headers", () => ({
  headers: vi.fn(async () => new Headers({ "user-agent": "Vitest" })),
}));

vi.mock("@pspk/auth", () => ({
  getSession: mockGetSession,
  getAuthContext: mockGetAuthContext,
}));

vi.mock("@pspk/db", () => ({
  prisma: {
    offboardingCase: { findUnique: mockCaseFindUnique },
  },
  writeAudit: mockWriteAudit,
}));

vi.mock("../../../../../lib/pdf/offboarding-pdf", () => ({
  generateExitClearancePdf: mockGenClearance,
  generateExitInterviewPdf: mockGenInterview,
}));

import { GET } from "./route";

const SAMPLE_CASE = {
  id: "case-1",
  employeeId: "emp-owner",
  approverManagerId: "emp-mgr",
  finalApproverId: "emp-dir",
  employee: { employeeNo: "PSPK-010" },
};

describe("GET /api/offboarding/[id]/pdf - Otorisasi & Audit PDF Offboarding", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockCaseFindUnique.mockResolvedValue(SAMPLE_CASE);
    mockGenClearance.mockResolvedValue(Buffer.from("%PDF-1.3\nclearance\n%%EOF"));
    mockGenInterview.mockResolvedValue(Buffer.from("%PDF-1.3\ninterview\n%%EOF"));
  });

  it("menolak atasan dan pengesah untuk mengunduh PDF Exit Interview (403), dan mengizinkan HR (200)", async () => {
    // Atasan ditolak
    mockGetSession.mockResolvedValueOnce({ user: { id: "u-mgr", email: "mgr@pspk.id" } });
    mockGetAuthContext.mockResolvedValueOnce({
      userId: "u-mgr",
      employeeId: "emp-mgr",
      roles: ["manager"],
      permissions: new Set(["hris.offboarding.request:own"]),
    });

    const mgrRes = await GET(
      new NextRequest("http://localhost:3001/api/offboarding/case-1/pdf?type=interview"),
      { params: Promise.resolve({ id: "case-1" }) },
    );
    expect(mgrRes.status).toBe(403);
    expect(mockGenInterview).not.toHaveBeenCalled();

    // HR pada kasus orang lain diizinkan
    mockGetSession.mockResolvedValueOnce({ user: { id: "u-hr", email: "hr@pspk.id" } });
    mockGetAuthContext.mockResolvedValueOnce({
      userId: "u-hr",
      employeeId: "emp-hr",
      roles: ["admin_hr"],
      permissions: new Set(["hris.offboarding.manage:all"]),
    });

    const hrRes = await GET(
      new NextRequest("http://localhost:3001/api/offboarding/case-1/pdf?type=interview"),
      { params: Promise.resolve({ id: "case-1" }) },
    );
    expect(hrRes.status).toBe(200);
    expect(mockGenInterview).toHaveBeenCalledWith("case-1");
    expect(mockWriteAudit).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "EXPORT",
        entityType: "OffboardingExitInterviewPdf",
        entityId: "case-1",
      }),
    );
  });

  it("memanggil generateExitClearancePdf dengan viewer MANAGER untuk atasan dan menolak pengguna lain (403)", async () => {
    // Atasan -> viewer MANAGER
    mockGetSession.mockResolvedValueOnce({ user: { id: "u-mgr", email: "mgr@pspk.id" } });
    mockGetAuthContext.mockResolvedValueOnce({
      userId: "u-mgr",
      employeeId: "emp-mgr",
      roles: ["manager"],
      permissions: new Set(["hris.offboarding.request:own"]),
    });

    const mgrRes = await GET(
      new NextRequest("http://localhost:3001/api/offboarding/case-1/pdf?type=clearance"),
      { params: Promise.resolve({ id: "case-1" }) },
    );
    expect(mgrRes.status).toBe(200);
    expect(mockGenClearance).toHaveBeenCalledWith("case-1", "MANAGER");

    // Staf lain ditolak
    mockGetSession.mockResolvedValueOnce({ user: { id: "u-other", email: "other@pspk.id" } });
    mockGetAuthContext.mockResolvedValueOnce({
      userId: "u-other",
      employeeId: "emp-other",
      roles: ["staff"],
      permissions: new Set(["hris.offboarding.request:own"]),
    });

    const otherRes = await GET(
      new NextRequest("http://localhost:3001/api/offboarding/case-1/pdf?type=clearance"),
      { params: Promise.resolve({ id: "case-1" }) },
    );
    expect(otherRes.status).toBe(403);
  });

  it("mengizinkan penerima pemberitahuan HR_DIRECT mengunduh PDF Exit Clearance (viewer EMPLOYEE) dan menolak PDF Exit Interview (403)", async () => {
    mockCaseFindUnique.mockResolvedValue({
      ...SAMPLE_CASE,
      finalApproverId: null,
      finalApprovalNotifyEmployeeId: "emp-jody",
      exitInterview: { interviewerId: "emp-iv" },
    });

    mockGetSession.mockResolvedValue({ user: { id: "u-jody", email: "jody@pspk.id" } });
    mockGetAuthContext.mockResolvedValue({
      userId: "u-jody",
      employeeId: "emp-jody",
      roles: ["manager"],
      permissions: new Set(["hris.offboarding.request:own"]),
    });

    const clearanceRes = await GET(
      new NextRequest("http://localhost:3001/api/offboarding/case-1/pdf?type=clearance"),
      { params: Promise.resolve({ id: "case-1" }) },
    );
    expect(clearanceRes.status).toBe(200);
    expect(mockGenClearance).toHaveBeenCalledWith("case-1", "EMPLOYEE");

    const interviewRes = await GET(
      new NextRequest("http://localhost:3001/api/offboarding/case-1/pdf?type=interview"),
      { params: Promise.resolve({ id: "case-1" }) },
    );
    expect(interviewRes.status).toBe(403);
  });
});
