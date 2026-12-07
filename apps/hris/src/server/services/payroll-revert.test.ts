import { describe, it, expect, vi, beforeEach } from "vitest";

const {
  mockPayrollPeriodFindUnique,
  mockPayrollPeriodUpdate,
  mockPayslipDeleteMany,
  mockPayslipUpdateMany,
  mockTimesheetSubmissionFindMany,
  mockTimesheetSubmissionUpdateMany,
  mockGetTimesheetValidation,
} = vi.hoisted(() => ({
  mockPayrollPeriodFindUnique: vi.fn(),
  mockPayrollPeriodUpdate: vi.fn(),
  mockPayslipDeleteMany: vi.fn(),
  mockPayslipUpdateMany: vi.fn(),
  mockTimesheetSubmissionFindMany: vi.fn(),
  mockTimesheetSubmissionUpdateMany: vi.fn(),
  mockGetTimesheetValidation: vi.fn(),
}));

vi.mock("@/server/queries/timesheet.queries", () => ({
  getTimesheetValidationForPayroll: (...args: unknown[]) => mockGetTimesheetValidation(...args),
}));

vi.mock("@pspk/db", () => {
  const prismaMock: Record<string, unknown> = {
    payrollPeriod: {
      findUnique: (...args: unknown[]) => mockPayrollPeriodFindUnique(...args),
      update: (...args: unknown[]) => mockPayrollPeriodUpdate(...args),
    },
    payslip: {
      deleteMany: (...args: unknown[]) => mockPayslipDeleteMany(...args),
      updateMany: (...args: unknown[]) => mockPayslipUpdateMany(...args),
    },
    timesheetSubmission: {
      findMany: (...args: unknown[]) => mockTimesheetSubmissionFindMany(...args),
      updateMany: (...args: unknown[]) => mockTimesheetSubmissionUpdateMany(...args),
    },
  };

  prismaMock.$transaction = vi.fn(async (arg: unknown) => {
    if (typeof arg === "function") {
      return (arg as (tx: unknown) => unknown)(prismaMock);
    }
    if (Array.isArray(arg)) {
      return Promise.all(arg);
    }
    return arg;
  });

  return {
    prisma: prismaMock,
    writeAudit: vi.fn(),
  };
});

import { revertPayrollPeriod } from "./payroll.service";

describe("payroll.service - revertPayrollPeriod", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("harus menghapus seluruh payslip lama dan mengupdate status periode ke DRAFT", async () => {
    mockPayrollPeriodFindUnique.mockResolvedValue({
      id: "period-nov-2026",
      status: "CALCULATED",
    });
    mockPayslipDeleteMany.mockResolvedValue({ count: 20 });
    mockTimesheetSubmissionUpdateMany.mockResolvedValue({ count: 2 });
    mockPayrollPeriodUpdate.mockResolvedValue({
      id: "period-nov-2026",
      status: "DRAFT",
    });

    const result = await revertPayrollPeriod("period-nov-2026", "Koreksi tunjangan pegawai");

    expect(result).toEqual({
      ok: true,
      previousStatus: "CALCULATED",
      reason: "Koreksi tunjangan pegawai",
    });
    expect(mockPayrollPeriodFindUnique).toHaveBeenCalledWith({
      where: { id: "period-nov-2026" },
    });
    // Memastikan payslip dihapus (deleteMany), bukan hanya diubah statusnya (updateMany)
    expect(mockPayslipDeleteMany).toHaveBeenCalledWith({
      where: { periodId: "period-nov-2026" },
    });
    expect(mockPayrollPeriodUpdate).toHaveBeenCalledWith({
      where: { id: "period-nov-2026" },
      data: { status: "DRAFT" },
    });
  });

  it("harus menolak jika alasan pembatalan kosong atau terlalu singkat", async () => {
    await expect(revertPayrollPeriod("period-nov-2026", "abc")).rejects.toThrow(
      "Alasan pembatalan status periode",
    );
    expect(mockPayslipDeleteMany).not.toHaveBeenCalled();
  });

  it("harus menolak jika status periode sudah DRAFT", async () => {
    mockPayrollPeriodFindUnique.mockResolvedValue({
      id: "period-draft",
      status: "DRAFT",
    });

    await expect(
      revertPayrollPeriod("period-draft", "Koreksi tunjangan pegawai"),
    ).rejects.toThrow("Periode sudah berada pada status Draf Awal.");
    expect(mockPayslipDeleteMany).not.toHaveBeenCalled();
  });

  it("harus menolak jika status periode sudah LOCKED", async () => {
    mockPayrollPeriodFindUnique.mockResolvedValue({
      id: "period-locked",
      status: "LOCKED",
    });

    await expect(
      revertPayrollPeriod("period-locked", "Koreksi tunjangan pegawai"),
    ).rejects.toThrow(
      "Periode yang telah dikunci permanen (LOCKED) tidak dapat dikembalikan ke Draf.",
    );
    expect(mockPayslipDeleteMany).not.toHaveBeenCalled();
  });

  it("harus menolak jika periode tidak ditemukan", async () => {
    mockPayrollPeriodFindUnique.mockResolvedValue(null);

    await expect(
      revertPayrollPeriod("period-non-existent", "Koreksi tunjangan pegawai"),
    ).rejects.toThrow("Periode penggajian tidak ditemukan.");
  });
});
