import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

vi.mock("next/headers", () => ({
  headers: vi.fn(async () => new Headers()),
}));

vi.mock("@pspk/auth", () => ({
  getSession: vi.fn(),
  getAuthContext: vi.fn(),
}));

vi.mock("@pspk/db", () => ({
  prisma: {
    employee: {
      findUnique: vi.fn(),
    },
    attendance: {
      findMany: vi.fn().mockResolvedValue([]),
    },
    leaveBalance: {
      findMany: vi.fn().mockResolvedValue([]),
    },
    assetAssignment: {
      findMany: vi.fn().mockResolvedValue([]),
    },
    statutoryRate: {
      findFirst: vi.fn().mockResolvedValue(null),
    },
  },
  writeAudit: vi.fn(async () => {}),
}));

vi.mock("@pspk/shared", () => ({
  decryptField: vi.fn((val: string) => `decrypted:${val}`),
}));

vi.mock("@pspk/storage", () => ({
  getStorageProvider: vi.fn(() => ({})),
}));

const mockGetEmployeeById = vi.fn();
const mockGetManagerTeamInfo = vi.fn();

vi.mock("@/server/queries/employee.queries", () => ({
  getEmployeeById: (...args: unknown[]) => mockGetEmployeeById(...args),
  getManagerTeamInfo: (...args: unknown[]) => mockGetManagerTeamInfo(...args),
}));

const mockGeneratePdf = vi.fn();
vi.mock("@/lib/pdf/employee-profile-pdf", () => ({
  generateEmployeeProfilePdf: (...args: unknown[]) => mockGeneratePdf(...args),
}));

vi.mock("@/lib/pdf/employee-zip-export", () => ({
  createEmployeeProfileZip: vi.fn(async () => Buffer.from("PK")),
}));

import { GET } from "./route";
import { getSession, getAuthContext } from "@pspk/auth";
import { prisma, writeAudit } from "@pspk/db";
import { decryptField } from "@pspk/shared";

type MockSession = Awaited<ReturnType<typeof getSession>>;
type MockAuthContext = Awaited<ReturnType<typeof getAuthContext>>;

const sampleEmployeeDetail = {
  id: "emp-target",
  employeeNo: "PSPK-202601-001",
  fullName: "Budi Santoso",
  gender: "MALE",
  photoKey: null,
  nikMasked: "3174****0001",
  npwpMasked: "1234****0000",
  bankAccountMasked: "****5678",
  documents: [],
};

describe("GET /api/karyawan/[id]/export", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGeneratePdf.mockResolvedValue(Buffer.from("%PDF-1.4"));
    mockGetEmployeeById.mockResolvedValue(sampleEmployeeDetail);
    vi.mocked(prisma.employee.findUnique).mockResolvedValue({
      id: "emp-target",
      managerId: "emp-manager",
      currentDepartmentId: "dept-1",
      nikEnc: "enc-nik",
      npwpEnc: "enc-npwp",
      bankAccountEnc: "enc-bank",
    } as never);
  });

  function makeRequest(query = "") {
    return new NextRequest(`http://localhost:3001/api/karyawan/emp-target/export${query}`);
  }

  function invokeGet(query = "") {
    return GET(makeRequest(query), { params: Promise.resolve({ id: "emp-target" }) });
  }

  it("menolak permintaan tanpa sesi (401)", async () => {
    vi.mocked(getSession).mockResolvedValue(null);

    const res = await invokeGet();
    expect(res.status).toBe(401);
  });

  it("menolak staf biasa mengekspor profil pegawai lain (403)", async () => {
    vi.mocked(getSession).mockResolvedValue({
      user: { id: "u-staff", email: "staff@pspk.id", name: "Staff" },
    } as unknown as MockSession);
    vi.mocked(getAuthContext).mockResolvedValue({
      userId: "u-staff",
      employeeId: "emp-staff",
      roles: ["staff"],
      permissions: new Set(["hris.employee.read:own"]),
    } as unknown as MockAuthContext);

    const res = await invokeGet();
    expect(res.status).toBe(403);
  });

  it("menolak manajer mengekspor pegawai di luar tim & divisinya (403)", async () => {
    vi.mocked(getSession).mockResolvedValue({
      user: { id: "u-mgr", email: "mgr@pspk.id", name: "Manager" },
    } as unknown as MockSession);
    vi.mocked(getAuthContext).mockResolvedValue({
      userId: "u-mgr",
      employeeId: "emp-other-mgr",
      roles: ["manager"],
      permissions: new Set(["hris.employee.read:team", "hris.employee.read:own"]),
    } as unknown as MockAuthContext);
    mockGetManagerTeamInfo.mockResolvedValue({ currentDepartmentId: "dept-other" });

    const res = await invokeGet();
    expect(res.status).toBe(403);
  });

  it("mengizinkan Admin HR mengekspor data sensitif, kompensasi, dan dokumen serta mencatat audit VIEW_SENSITIVE", async () => {
    vi.mocked(getSession).mockResolvedValue({
      user: { id: "u-hr", email: "hr@pspk.id", name: "Admin HR" },
    } as unknown as MockSession);
    vi.mocked(getAuthContext).mockResolvedValue({
      userId: "u-hr",
      employeeId: "emp-hr",
      roles: ["admin_hr"],
      permissions: new Set([
        "hris.employee.read:all",
        "hris.employee.write:all",
        "hris.payroll.read:all",
      ]),
    } as unknown as MockAuthContext);

    const res = await invokeGet("?sensitive=true&compensation=true&documents=true");
    expect(res.status).toBe(200);
    expect(decryptField).toHaveBeenCalledTimes(3);
    expect(mockGeneratePdf).toHaveBeenCalledWith(
      expect.objectContaining({
        employee: expect.objectContaining({
          nikRaw: "decrypted:enc-nik",
          npwpRaw: "decrypted:enc-npwp",
          bankAccountRaw: "decrypted:enc-bank",
        }),
        options: expect.objectContaining({
          sensitive: true,
          compensation: true,
          documents: true,
        }),
      }),
    );
    expect(writeAudit).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "EXPORT",
        after: expect.objectContaining({
          sensitiveIncluded: true,
          compensationIncluded: true,
        }),
      }),
    );
    expect(writeAudit).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "VIEW_SENSITIVE",
        entityType: "EmployeeSensitiveFields",
      }),
    );
  });

  it("memblokir parameter sensitive/compensation/documents saat Manajer mengekspor anggota timnya", async () => {
    vi.mocked(getSession).mockResolvedValue({
      user: { id: "u-mgr", email: "mgr@pspk.id", name: "Manager" },
    } as unknown as MockSession);
    vi.mocked(getAuthContext).mockResolvedValue({
      userId: "u-mgr",
      employeeId: "emp-manager",
      roles: ["manager"],
      permissions: new Set(["hris.employee.read:team", "hris.employee.read:own"]),
    } as unknown as MockAuthContext);
    mockGetManagerTeamInfo.mockResolvedValue({ currentDepartmentId: "dept-1" });

    const res = await invokeGet("?sensitive=true&compensation=true&documents=true");
    expect(res.status).toBe(200);
    expect(decryptField).not.toHaveBeenCalled();
    expect(mockGeneratePdf).toHaveBeenCalledWith(
      expect.objectContaining({
        employee: expect.objectContaining({
          nikRaw: null,
          npwpRaw: null,
          bankAccountRaw: null,
        }),
        options: expect.objectContaining({
          sensitive: false,
          compensation: false,
          documents: false,
        }),
      }),
    );
    expect(writeAudit).not.toHaveBeenCalledWith(
      expect.objectContaining({ action: "VIEW_SENSITIVE" }),
    );
  });

  it("memblokir parameter sensitive/compensation/documents untuk Admin IT yang hanya punya employee.read:all", async () => {
    vi.mocked(getSession).mockResolvedValue({
      user: { id: "u-it", email: "it@pspk.id", name: "Admin IT" },
    } as unknown as MockSession);
    vi.mocked(getAuthContext).mockResolvedValue({
      userId: "u-it",
      employeeId: "emp-it",
      roles: ["admin_it"],
      permissions: new Set(["hris.employee.read:all"]),
    } as unknown as MockAuthContext);

    const res = await invokeGet("?sensitive=true&compensation=true&documents=true");
    expect(res.status).toBe(200);
    expect(decryptField).not.toHaveBeenCalled();
    expect(mockGeneratePdf).toHaveBeenCalledWith(
      expect.objectContaining({
        options: expect.objectContaining({
          sensitive: false,
          compensation: false,
          documents: false,
        }),
      }),
    );
  });
});
