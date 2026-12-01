import { describe, it, expect, vi, beforeEach } from "vitest";

const {
  mockPayrollPeriodFindUnique,
  mockPayrollPeriodUpdate,
  mockEmployeeFindMany,
  mockSalaryComponentFindMany,
  mockPayslipFindMany,
  mockPayslipDeleteMany,
  mockPayslipCreate,
  mockTimesheetSubmissionFindMany,
  mockGetTimesheetValidation,
} = vi.hoisted(() => ({
  mockPayrollPeriodFindUnique: vi.fn(),
  mockPayrollPeriodUpdate: vi.fn(),
  mockEmployeeFindMany: vi.fn(),
  mockSalaryComponentFindMany: vi.fn(),
  mockPayslipFindMany: vi.fn(),
  mockPayslipDeleteMany: vi.fn(),
  mockPayslipCreate: vi.fn(),
  mockTimesheetSubmissionFindMany: vi.fn(),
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
    employee: {
      findMany: (...args: unknown[]) => mockEmployeeFindMany(...args),
    },
    salaryComponent: {
      findMany: (...args: unknown[]) => mockSalaryComponentFindMany(...args),
    },
    payslip: {
      findMany: (...args: unknown[]) => mockPayslipFindMany(...args),
      deleteMany: (...args: unknown[]) => mockPayslipDeleteMany(...args),
      create: (...args: unknown[]) => mockPayslipCreate(...args),
    },
    timesheetSubmission: {
      findMany: (...args: unknown[]) => mockTimesheetSubmissionFindMany(...args),
      update: vi.fn(),
      updateMany: vi.fn().mockResolvedValue({ count: 0 }),
    },
  };

  prismaMock.$transaction = vi.fn(async (cb: unknown) => {
    if (typeof cb === "function") {
      return (cb as (tx: unknown) => unknown)(prismaMock);
    }
    return Promise.all(cb as unknown[]);
  });

  return {
    prisma: prismaMock,
    writeAudit: vi.fn(),
  };
});

import { calculatePeriodPayroll } from "./payroll.service";

describe("payroll.service - Kalkulasi Komponen BPJS PERCENT_OF_BASE", () => {
  beforeEach(() => {
    vi.clearAllMocks();

    mockGetTimesheetValidation.mockResolvedValue({
      canProceed: true,
      totalHourlyEmployees: 0,
      approvedTimesheetsCount: 0,
      blockers: [],
    });

    mockPayrollPeriodFindUnique.mockResolvedValue({
      id: "period-nov-2026",
      year: 2026,
      month: 11,
      kind: "REGULAR",
      status: "DRAFT",
    });

    mockPayslipFindMany.mockResolvedValue([]);
    mockTimesheetSubmissionFindMany.mockResolvedValue([]);
    mockPayslipDeleteMany.mockResolvedValue({ count: 0 });
    mockPayrollPeriodUpdate.mockResolvedValue({});
    mockPayslipCreate.mockResolvedValue({});
  });

  it("harus menghitung BPJS Kes 1% dan BPJS TK 2% dari Gaji Pokok secara wajar saat tidak ada override", async () => {
    mockSalaryComponentFindMany.mockResolvedValue([
      {
        id: "comp-gapok",
        code: "BASE_SALARY",
        name: "Gaji Pokok",
        type: "EARNING",
        calcType: "FIXED",
        defaultValue: 0,
        isActive: true,
      },
      {
        id: "comp-bpjs-kes",
        code: "DED_BPJS_KES",
        name: "Iuran BPJS Kesehatan (1% Pegawai)",
        type: "DEDUCTION",
        calcType: "PERCENT_OF_BASE",
        defaultValue: 1, // 1%
        isActive: true,
      },
      {
        id: "comp-bpjs-tk",
        code: "DED_BPJS_TK",
        name: "Iuran BPJS Ketenagakerjaan (2% Pegawai)",
        type: "DEDUCTION",
        calcType: "PERCENT_OF_BASE",
        defaultValue: 2, // 2%
        isActive: true,
      },
    ]);

    mockEmployeeFindMany.mockResolvedValue([
      {
        id: "emp-vinda",
        fullName: "Vinda Permata Andini",
        ptkpStatus: "TK_0",
        contracts: [
          {
            wageType: "MONTHLY",
            baseSalary: 12500000,
            hourlyRate: null,
          },
        ],
        salaryComponents: [], // Tanpa override
      },
    ]);

    await calculatePeriodPayroll("period-nov-2026");

    expect(mockPayslipCreate).toHaveBeenCalledTimes(1);
    const firstCall = mockPayslipCreate.mock.calls[0];
    if (!firstCall || !firstCall[0]) throw new Error("Payslip create was not called with arguments");
    const createdData = firstCall[0].data;

    // Periksa baris lines
    const lines = createdData.lines.create;
    const bpjsKesLine = lines.find((l: { label: string }) => l.label.includes("Kesehatan"));
    const bpjsTkLine = lines.find((l: { label: string }) => l.label.includes("Ketenagakerjaan"));

    expect(bpjsKesLine).toBeDefined();
    expect(bpjsKesLine.amount).toBe(125000); // 1% dari 12.500.000 = 125.000
    expect(bpjsTkLine).toBeDefined();
    expect(bpjsTkLine.amount).toBe(250000); // 2% dari 12.500.000 = 250.000
  });

  it("harus menangani secara defensif jika override bernilai nominal rupiah (> 100) dan TIDAK mengalikannya sebagai persentase", async () => {
    mockSalaryComponentFindMany.mockResolvedValue([
      {
        id: "comp-gapok",
        code: "BASE_SALARY",
        name: "Gaji Pokok",
        type: "EARNING",
        calcType: "FIXED",
        defaultValue: 0,
        isActive: true,
      },
      {
        id: "comp-bpjs-kes",
        code: "DED_BPJS_KES",
        name: "Iuran BPJS Kesehatan (1% Pegawai)",
        type: "DEDUCTION",
        calcType: "PERCENT_OF_BASE",
        defaultValue: 1,
        isActive: true,
      },
      {
        id: "comp-bpjs-tk",
        code: "DED_BPJS_TK",
        name: "Iuran BPJS Ketenagakerjaan (2% Pegawai)",
        type: "DEDUCTION",
        calcType: "PERCENT_OF_BASE",
        defaultValue: 2,
        isActive: true,
      },
    ]);

    // Karyawan dengan anomali override nominal (120000 dan 240000 dari seed)
    mockEmployeeFindMany.mockResolvedValue([
      {
        id: "emp-vinda",
        fullName: "Vinda Permata Andini",
        ptkpStatus: "TK_0",
        contracts: [
          {
            wageType: "MONTHLY",
            baseSalary: 12500000,
            hourlyRate: null,
          },
        ],
        salaryComponents: [
          {
            componentId: "comp-bpjs-kes",
            amount: 120000, // Nominal Rp 120.000
          },
          {
            componentId: "comp-bpjs-tk",
            amount: 240000, // Nominal Rp 240.000
          },
        ],
      },
    ]);

    await calculatePeriodPayroll("period-nov-2026");

    expect(mockPayslipCreate).toHaveBeenCalledTimes(1);
    const firstCall = mockPayslipCreate.mock.calls[0];
    if (!firstCall || !firstCall[0]) throw new Error("Payslip create was not called with arguments");
    const createdData = firstCall[0].data;

    const lines = createdData.lines.create;
    const bpjsKesLine = lines.find((l: { label: string }) => l.label.includes("Kesehatan"));
    const bpjsTkLine = lines.find((l: { label: string }) => l.label.includes("Ketenagakerjaan"));

    // Harus berupa Rp 120.000 dan Rp 240.000, BUKAN Rp 15 Miliar dan Rp 30 Miliar!
    expect(bpjsKesLine.amount).toBe(120000);
    expect(bpjsTkLine.amount).toBe(240000);
    expect(bpjsKesLine.amount).toBeLessThan(1000000);
    expect(bpjsTkLine.amount).toBeLessThan(1000000);

    // Total potongan harus di bawah Rp 1.500.000 (termasuk pph21) dan Netto tetap positif
    expect(Number(createdData.totalDeduction)).toBeLessThan(2000000);
    expect(Number(createdData.netAmount)).toBeGreaterThan(10000000);
  });
});
