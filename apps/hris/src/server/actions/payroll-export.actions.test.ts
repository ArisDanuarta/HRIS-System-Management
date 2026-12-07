import { describe, it, expect, vi, beforeEach } from "vitest";

// Mock next/headers
const mockHeadersGet = vi.fn((key: string) => {
  if (key === "x-forwarded-for") return "127.0.0.1";
  if (key === "user-agent") return "Vitest/1.0";
  return null;
});

vi.mock("next/headers", () => ({
  headers: vi.fn(async () => ({
    get: mockHeadersGet,
  })),
}));

// Mock next/cache
vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
}));

// Mock @pspk/auth
const mockGetSession = vi.fn();
const mockGetAuthContext = vi.fn();
vi.mock("@pspk/auth", () => ({
  getSession: (...args: unknown[]) => mockGetSession(...args),
  getAuthContext: (...args: unknown[]) => mockGetAuthContext(...args),
}));

// Mock @pspk/db
const mockPayrollPeriodFindUnique = vi.fn();
const mockWriteAudit = vi.fn();

vi.mock("@pspk/db", () => ({
  prisma: {
    payrollPeriod: {
      findUnique: (...args: unknown[]) => mockPayrollPeriodFindUnique(...args),
    },
  },
  writeAudit: (...args: unknown[]) => mockWriteAudit(...args),
}));

// Mock payroll services and export helpers
const mockGeneratePayrollBankExport = vi.fn();
const mockGeneratePayrollExcelExport = vi.fn();

vi.mock("../services/payroll.service", () => ({
  generatePayrollBankExport: (...args: unknown[]) => mockGeneratePayrollBankExport(...args),
  calculatePeriodPayroll: vi.fn(),
  approvePeriodPayroll: vi.fn(),
  publishPeriodPayroll: vi.fn(),
  lockPeriodPayroll: vi.fn(),
  revertPayrollPeriod: vi.fn(),
  updatePayslipTimesheet: vi.fn(),
}));

vi.mock("@/lib/payroll-export", () => ({
  generatePayrollExcelExport: (...args: unknown[]) => mockGeneratePayrollExcelExport(...args),
}));

import { exportPayrollBankCsvAction, exportPayrollExcelAction } from "./payroll.actions";

describe("payroll.actions - Export Actions Security & DRAFT Validation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("harus menolak ekspor jika peran pengguna bukan admin_hr atau super_admin", async () => {
    mockGetSession.mockResolvedValue({
      user: { id: "user-staff", email: "staff@pspk.id" },
    });
    mockGetAuthContext.mockResolvedValue({
      roles: ["staff"],
      permissions: new Set<string>(),
    });

    const res = await exportPayrollBankCsvAction({ periodId: "p-1" });
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error).toContain("hris.payroll.read:all");
    }
  });

  it("harus menolak ekspor jika periode penggajian tidak ditemukan", async () => {
    mockGetSession.mockResolvedValue({
      user: { id: "user-hr", email: "hr@pspk.id" },
    });
    mockGetAuthContext.mockResolvedValue({
      roles: ["admin_hr"],
      permissions: new Set(["hris.payroll.read:all"]),
    });
    mockPayrollPeriodFindUnique.mockResolvedValue(null);

    const res = await exportPayrollBankCsvAction({ periodId: "non-existent" });
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error).toBe("Periode penggajian tidak ditemukan.");
    }
  });

  it("harus menolak ekspor jika periode masih berstatus DRAFT", async () => {
    mockGetSession.mockResolvedValue({
      user: { id: "user-hr", email: "hr@pspk.id" },
    });
    mockGetAuthContext.mockResolvedValue({
      roles: ["admin_hr"],
      permissions: new Set(["hris.payroll.read:all"]),
    });
    mockPayrollPeriodFindUnique.mockResolvedValue({
      id: "p-draft",
      status: "DRAFT",
    });

    // Cek CSV Action
    const resCsv = await exportPayrollBankCsvAction({ periodId: "p-draft" });
    expect(resCsv.ok).toBe(false);
    if (!resCsv.ok) {
      expect(resCsv.error).toContain("Periode berstatus Draf belum dapat diekspor");
    }

    // Cek Excel Action
    const resExcel = await exportPayrollExcelAction({ periodId: "p-draft" });
    expect(resExcel.ok).toBe(false);
    if (!resExcel.ok) {
      expect(resExcel.error).toContain("Periode berstatus Draf belum dapat diekspor");
    }

    expect(mockGeneratePayrollBankExport).not.toHaveBeenCalled();
    expect(mockGeneratePayrollExcelExport).not.toHaveBeenCalled();
  });

  it("harus berhasil mengekspor CSV disbursement saat status APPROVED dan mencatat audit log", async () => {
    mockGetSession.mockResolvedValue({
      user: { id: "user-admin", email: "admin@pspk.id" },
    });
    mockGetAuthContext.mockResolvedValue({
      roles: ["super_admin"],
      permissions: [],
    });
    mockPayrollPeriodFindUnique.mockResolvedValue({
      id: "p-approved",
      status: "APPROVED",
    });
    mockGeneratePayrollBankExport.mockResolvedValue({
      filename: "Rekap_Transfer_Bank_PSPK_2026_11_REGULAR.csv",
      csvContent: "\uFEFFheader\r\ndata",
    });

    const res = await exportPayrollBankCsvAction({ periodId: "p-approved" });
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.filename).toBe("Rekap_Transfer_Bank_PSPK_2026_11_REGULAR.csv");
      expect(res.csvContent).toContain("header");
    }

    expect(mockWriteAudit).toHaveBeenCalledWith(
      expect.objectContaining({
        app: "hris",
        action: "EXPORT",
        entityType: "PayrollPeriod",
        entityId: "p-approved",
        after: expect.objectContaining({
          filename: "Rekap_Transfer_Bank_PSPK_2026_11_REGULAR.csv",
          format: "csv",
          exportType: "bank_disbursement",
        }),
      }),
    );
  });
});
