import { describe, it, expect, vi, beforeEach } from "vitest";

const {
  mockPayrollPeriodFindUnique,
  mockPayrollPeriodUpdate,
  mockEmployeeFindMany,
  mockSalaryComponentFindMany,
  mockPayslipFindMany,
  mockPayslipDeleteMany,
  mockPayslipCreate,
  mockStatutoryRateFindMany,
  mockPayrollSettingFindFirst,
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
  mockStatutoryRateFindMany: vi.fn(),
  mockPayrollSettingFindFirst: vi.fn(),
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
    statutoryRate: {
      findMany: (...args: unknown[]) => mockStatutoryRateFindMany(...args),
    },
    payrollSetting: {
      findFirst: (...args: unknown[]) => mockPayrollSettingFindFirst(...args),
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

describe("payroll.service - Kalkulasi BPJS StatutoryRate & ValueType Eksplisit", () => {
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

    mockStatutoryRateFindMany.mockResolvedValue([
      {
        program: "BPJS_KES",
        party: "EMPLOYER",
        riskClass: null,
        rate: 0.04,
        wageCap: 12000000,
        effectiveFrom: new Date("2020-01-01"),
        effectiveTo: null,
      },
      {
        program: "BPJS_KES",
        party: "EMPLOYEE",
        riskClass: null,
        rate: 0.01,
        wageCap: 12000000,
        effectiveFrom: new Date("2020-01-01"),
        effectiveTo: null,
      },
      {
        program: "JHT",
        party: "EMPLOYER",
        riskClass: null,
        rate: 0.037,
        wageCap: null,
        effectiveFrom: new Date("2015-07-01"),
        effectiveTo: null,
      },
      {
        program: "JHT",
        party: "EMPLOYEE",
        riskClass: null,
        rate: 0.02,
        wageCap: null,
        effectiveFrom: new Date("2015-07-01"),
        effectiveTo: null,
      },
      {
        program: "JP",
        party: "EMPLOYER",
        riskClass: null,
        rate: 0.02,
        wageCap: 11086300,
        effectiveFrom: new Date("2026-03-01"),
        effectiveTo: null,
      },
      {
        program: "JP",
        party: "EMPLOYEE",
        riskClass: null,
        rate: 0.01,
        wageCap: 11086300,
        effectiveFrom: new Date("2026-03-01"),
        effectiveTo: null,
      },
      {
        program: "JKK",
        party: "EMPLOYER",
        riskClass: "VERY_LOW",
        rate: 0.0024,
        wageCap: null,
        effectiveFrom: new Date("2015-07-01"),
        effectiveTo: null,
      },
      {
        program: "JKM",
        party: "EMPLOYER",
        riskClass: null,
        rate: 0.003,
        wageCap: null,
        effectiveFrom: new Date("2015-07-01"),
        effectiveTo: null,
      },
    ]);

    mockPayrollSettingFindFirst.mockResolvedValue({
      institutionName: "PSPK",
      subHeader: "HR & Finance",
      addressLine: null,
      logoKey: null,
      headerBannerKey: null,
      borderStyle: "NAVY_SOLID",
      disclaimerText: "Sah",
      senderBankName: "BCA",
      senderBankAccountEnc: null,
      senderAccountName: "PSPK",
      authorizedSignerName: null,
      authorizedSignerTitle: null,
      signatureKey: null,
      stampKey: null,
      jkkRiskClass: "VERY_LOW",
      showBankInfo: true,
      bpjsFootnoteText: null,
      nettTaxFootnoteText: null,
    });

    mockPayslipFindMany.mockResolvedValue([]);
    mockTimesheetSubmissionFindMany.mockResolvedValue([]);
    mockPayslipDeleteMany.mockResolvedValue({ count: 0 });
    mockPayrollPeriodUpdate.mockResolvedValue({});
    mockPayslipCreate.mockResolvedValue({});
  });

  it("harus menghitung BPJS Kes 1% (capped 12jt = 120rb), JHT 2% (250rb), dan JP 1% (capped 11.086.300 = 110.863) dari StatutoryRate", async () => {
    mockSalaryComponentFindMany.mockResolvedValue([
      {
        id: "comp-gapok",
        code: "BASE_SALARY",
        name: "Gaji Pokok",
        type: "EARNING",
        calcType: "FIXED",
        defaultValue: 0,
        isSystem: true,
        isActive: true,
      },
    ]);

    mockEmployeeFindMany.mockResolvedValue([
      {
        id: "emp-vinda",
        employeeNo: "PSPK-099",
        fullName: "Vinda Permata Andini",
        ptkpStatus: "TK_0",
        taxMethod: "GROSS",
        contracts: [
          {
            wageType: "MONTHLY",
            baseSalary: 12500000,
            hourlyRate: null,
          },
        ],
        salaryComponents: [],
      },
    ]);

    await calculatePeriodPayroll("period-nov-2026");

    expect(mockPayslipCreate).toHaveBeenCalledTimes(1);
    const firstCall = mockPayslipCreate.mock.calls[0];
    if (!firstCall || !firstCall[0]) throw new Error("Payslip create was not called");
    const createdData = firstCall[0].data;

    const lines = createdData.lines.create;
    const bpjsKesLine = lines.find((l: { code: string }) => l.code === "EE_KES");
    const bpjsJhtLine = lines.find((l: { code: string }) => l.code === "EE_JHT");
    const bpjsJpLine = lines.find((l: { code: string }) => l.code === "EE_JP");

    expect(bpjsKesLine?.amount).toBe(120000); // 1% dari batas 12.000.000
    expect(bpjsJhtLine?.amount).toBe(250000); // 2% dari 12.500.000
    expect(bpjsJpLine?.amount).toBe(110863); // 1% dari batas 11.086.300
  });

  it("harus menghormati valueType eksplisit AMOUNT vs PERCENT pada EmployeeSalaryComponent tanpa heuristik angka > 100", async () => {
    mockSalaryComponentFindMany.mockResolvedValue([
      {
        id: "comp-bonus",
        code: "ALW_BONUS",
        name: "Tunjangan Kinerja",
        type: "EARNING",
        calcType: "MANUAL",
        defaultValue: 0,
        category: "ALLOWANCE_NONFIXED",
        inBpjsBase: false,
        isSystem: false,
        isActive: true,
      },
      {
        id: "comp-pot",
        code: "DED_KASBON",
        name: "Potongan Kasbon",
        type: "DEDUCTION",
        calcType: "MANUAL",
        defaultValue: 0,
        category: "OTHER",
        inBpjsBase: false,
        isSystem: false,
        isActive: true,
      },
    ]);

    mockEmployeeFindMany.mockResolvedValue([
      {
        id: "emp-test",
        employeeNo: "PSPK-100",
        fullName: "Pegawai Uji",
        ptkpStatus: "TK_0",
        taxMethod: "GROSS",
        contracts: [
          {
            wageType: "MONTHLY",
            baseSalary: 10000000,
            hourlyRate: null,
          },
        ],
        salaryComponents: [
          {
            componentId: "comp-bonus",
            valueType: "PERCENT",
            amount: 10, // 10% dari 10.000.000 = 1.000.000
            effectiveFrom: new Date("2026-01-01"),
            effectiveTo: null,
          },
          {
            componentId: "comp-pot",
            valueType: "AMOUNT",
            amount: 50, // Nominal Rp 50 (meski <= 100, tetap dianggap rupiah karena valueType=AMOUNT!)
            effectiveFrom: new Date("2026-01-01"),
            effectiveTo: null,
          },
        ],
      },
    ]);

    await calculatePeriodPayroll("period-nov-2026");

    const createdData = mockPayslipCreate.mock.calls[0]![0].data;
    const lines = createdData.lines.create;
    const bonusLine = lines.find((l: { code: string }) => l.code === "ALW_BONUS");
    const potLine = lines.find((l: { code: string }) => l.code === "DED_KASBON");

    expect(bonusLine?.amount).toBe(1000000);
    expect(potLine?.amount).toBe(50);
  });
});
