import { describe, it, expect, vi, beforeEach } from "vitest";

const {
  mockPayrollPeriodFindUnique,
  mockPayrollPeriodFindMany,
  mockPayrollPeriodUpdate,
  mockEmployeeFindMany,
  mockEmployeeAnnualTaxProfileFindMany,
  mockEmployeeAnnualTaxProfileUpsert,
  mockSalaryComponentFindMany,
  mockPayslipFindUnique,
  mockPayslipFindMany,
  mockPayslipDeleteMany,
  mockPayslipCreate,
  mockPayslipUpdate,
  mockPayslipLineDeleteMany,
  mockStatutoryRateFindMany,
  mockPayrollSettingFindFirst,
  mockTimesheetSubmissionFindFirst,
  mockTimesheetSubmissionFindMany,
  mockTimesheetSubmissionUpdate,
  mockTimesheetSubmissionUpdateMany,
  mockTimesheetReviewEventCreate,
  mockGetTimesheetValidation,
  mockWriteAudit,
} = vi.hoisted(() => ({
  mockPayrollPeriodFindUnique: vi.fn(),
  mockPayrollPeriodFindMany: vi.fn(),
  mockPayrollPeriodUpdate: vi.fn(),
  mockEmployeeFindMany: vi.fn(),
  mockEmployeeAnnualTaxProfileFindMany: vi.fn(),
  mockEmployeeAnnualTaxProfileUpsert: vi.fn(),
  mockSalaryComponentFindMany: vi.fn(),
  mockPayslipFindUnique: vi.fn(),
  mockPayslipFindMany: vi.fn(),
  mockPayslipDeleteMany: vi.fn(),
  mockPayslipCreate: vi.fn(),
  mockPayslipUpdate: vi.fn(),
  mockPayslipLineDeleteMany: vi.fn(),
  mockStatutoryRateFindMany: vi.fn(),
  mockPayrollSettingFindFirst: vi.fn(),
  mockTimesheetSubmissionFindFirst: vi.fn(),
  mockTimesheetSubmissionFindMany: vi.fn(),
  mockTimesheetSubmissionUpdate: vi.fn(),
  mockTimesheetSubmissionUpdateMany: vi.fn(),
  mockTimesheetReviewEventCreate: vi.fn(),
  mockGetTimesheetValidation: vi.fn(),
  mockWriteAudit: vi.fn(),
}));

vi.mock("@/server/queries/timesheet.queries", () => ({
  getTimesheetValidationForPayroll: (...args: unknown[]) => mockGetTimesheetValidation(...args),
}));

vi.mock("@pspk/db", () => {
  const prismaMock: Record<string, unknown> = {
    payrollPeriod: {
      findUnique: (...args: unknown[]) => mockPayrollPeriodFindUnique(...args),
      findMany: (...args: unknown[]) => mockPayrollPeriodFindMany(...args),
      update: (...args: unknown[]) => mockPayrollPeriodUpdate(...args),
    },
    employee: {
      findMany: (...args: unknown[]) => mockEmployeeFindMany(...args),
    },
    employeeAnnualTaxProfile: {
      findMany: (...args: unknown[]) => mockEmployeeAnnualTaxProfileFindMany(...args),
      upsert: (...args: unknown[]) => mockEmployeeAnnualTaxProfileUpsert(...args),
    },
    salaryComponent: {
      findMany: (...args: unknown[]) => mockSalaryComponentFindMany(...args),
    },
    payslip: {
      findUnique: (...args: unknown[]) => mockPayslipFindUnique(...args),
      findMany: (...args: unknown[]) => mockPayslipFindMany(...args),
      deleteMany: (...args: unknown[]) => mockPayslipDeleteMany(...args),
      create: (...args: unknown[]) => mockPayslipCreate(...args),
      update: (...args: unknown[]) => mockPayslipUpdate(...args),
    },
    payslipLine: {
      deleteMany: (...args: unknown[]) => mockPayslipLineDeleteMany(...args),
    },
    statutoryRate: {
      findMany: (...args: unknown[]) => mockStatutoryRateFindMany(...args),
    },
    payrollSetting: {
      findFirst: (...args: unknown[]) => mockPayrollSettingFindFirst(...args),
    },
    timesheetSubmission: {
      findFirst: (...args: unknown[]) => mockTimesheetSubmissionFindFirst(...args),
      findMany: (...args: unknown[]) => mockTimesheetSubmissionFindMany(...args),
      update: (...args: unknown[]) => mockTimesheetSubmissionUpdate(...args),
      updateMany: (...args: unknown[]) => mockTimesheetSubmissionUpdateMany(...args),
    },
    timesheetReviewEvent: {
      create: (...args: unknown[]) => mockTimesheetReviewEventCreate(...args),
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
    writeAudit: (...args: unknown[]) => mockWriteAudit(...args),
  };
});

import {
  calculatePeriodPayroll,
  revertPayrollPeriod,
  updatePayslipTimesheet,
} from "./payroll.service";

describe("payroll.service - Kalkulasi PPh 21 Terintegrasi", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockPayrollPeriodFindMany.mockResolvedValue([]);
    mockEmployeeAnnualTaxProfileFindMany.mockResolvedValue([]);
    mockEmployeeAnnualTaxProfileUpsert.mockImplementation(
      async (args: { create: Record<string, unknown> }) => args.create,
    );
    mockGetTimesheetValidation.mockResolvedValue({ canProceed: true, blockers: [] });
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
      disclaimerText: "Sah secara elektronik",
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
    mockPayslipCreate.mockResolvedValue({ id: "slip-created" });
    mockPayrollPeriodUpdate.mockResolvedValue({ id: "period-1", status: "CALCULATED" });
  });

  it("Kasus Budi: Menghitung PPh 21 Metode Gross (TER A 1.75%) tepat Rp163.856 dan THP tepat Rp8.516.144", async () => {
    // Periode bulan Oktober (Masa 10)
    mockPayrollPeriodFindUnique.mockResolvedValue({
      id: "period-10",
      year: 2026,
      month: 10,
      status: "DRAFT",
    });

    // Karyawan Budi: Gaji pokok 8.000.000, Transport 1.000.000, Status PTKP TK/0, Metode GROSS
    mockEmployeeFindMany.mockResolvedValue([
      {
        id: "emp-budi",
        fullName: "Budi Santoso",
        employeeNo: "PSPK-001",
        status: "ACTIVE",
        ptkpStatus: "TK_0",
        taxMethod: "GROSS",
        contracts: [
          {
            id: "contract-budi",
            wageType: "MONTHLY",
            baseSalary: 8000000,
            hourlyRate: null,
            status: "ACTIVE",
          },
        ],
        salaryComponents: [],
      },
    ]);

    // Master Komponen: Gaji Pokok, Tunjangan Transport (Rp1.000.000 fixed), BPJS Kes (1%), BPJS JHT (2%), BPJS JP (1%), plus legacy PPh 21
    mockSalaryComponentFindMany.mockResolvedValue([
      {
        id: "comp-base",
        code: "BASE_SALARY",
        name: "Gaji Pokok",
        type: "EARNING",
        calcType: "FIXED",
        defaultValue: 0,
        isActive: true,
      },
      {
        id: "comp-transport",
        code: "TUNJ_TRANSPORT",
        name: "Tunjangan Transport",
        type: "EARNING",
        calcType: "FIXED",
        defaultValue: 1000000,
        isActive: true,
      },
      {
        id: "comp-bpjs-kes",
        code: "POT_BPJS_KES",
        name: "BPJS Kesehatan (1%)",
        type: "DEDUCTION",
        calcType: "PERCENT_OF_BASE",
        defaultValue: 1, // 1%
        isActive: true,
      },
      {
        id: "comp-bpjs-jht",
        code: "POT_BPJS_JHT",
        name: "BPJS JHT (2%)",
        type: "DEDUCTION",
        calcType: "PERCENT_OF_BASE",
        defaultValue: 2, // 2%
        isActive: true,
      },
      {
        id: "comp-bpjs-jp",
        code: "POT_BPJS_JP",
        name: "BPJS JP (1%)",
        type: "DEDUCTION",
        calcType: "PERCENT_OF_BASE",
        defaultValue: 1, // 1%
        isActive: true,
      },
      {
        id: "comp-legacy-tax",
        code: "POT_PPH21",
        name: "Potongan PPh 21 (Lama)",
        type: "DEDUCTION",
        calcType: "MANUAL",
        defaultValue: 0,
        isActive: true,
      },
    ]);

    const result = await calculatePeriodPayroll("period-10");

    expect(result.totalProcessed).toBe(1);
    expect(result.skippedWithoutContract).toHaveLength(0);

    // Ambil parameter data yang dikirim ke tx.payslip.create
    expect(mockPayslipCreate).toHaveBeenCalledTimes(1);
    const createdData = mockPayslipCreate.mock.calls[0]![0].data;

    // 1. Verifikasi Penghasilan Tunai (Cash Earnings): 8 jt + 1 jt = 9.000.000
    //    Total Gross (termasuk 5 premi Yayasan: Kes 320rb + JHT 296rb + JP 160rb + JKK 19.2rb + JKM 24rb = 819.200) = 9.819.200
    expect(createdData.cashEarningsAmount).toBe(9000000);
    expect(createdData.grossAmount).toBe(9819200);

    // 2. Verifikasi Dasar Pengenaan Pajak (DPP / Taxable Gross):
    // Tunai 9.000.000 + Premi Lembaga Objek Pajak 363.200 (Kes 320 rb + JKK 19.200 + JKM 24 rb) = 9.363.200
    expect(createdData.taxableGross).toBe(9363200);

    // 3. Verifikasi PPh 21: TER A 1.75% dari 9.363.200 = Tepat Rp163.856
    expect(createdData.pph21Amount).toBe(163856);
    expect(createdData.terCategory).toBe("TER_A");
    expect(createdData.terRate).toBe(0.0175);

    // 4. Verifikasi Potongan Total:
    // BPJS Karyawan (80.000 + 160.000 + 80.000) + Premi Yayasan (819.200) + PPh 21 (163.856) = Rp1.303.056
    expect(createdData.totalDeduction).toBe(1303056);

    // 5. Verifikasi Take Home Pay (THP) tetap sama:
    // 9.000.000 - 483.856 = Tepat Rp8.516.144
    expect(createdData.netAmount).toBe(8516144);

    // 6. Verifikasi Rincian Lines
    const lines = createdData.lines.create;
    const pphLine = lines.find((l: { label: string }) => l.label.includes("PPh 21"));
    expect(pphLine).toBeDefined();
    expect(pphLine.type).toBe("DEDUCTION");
    expect(pphLine.amount).toBe(163856);
    expect(pphLine.label).toBe("PPh 21 (TER A 1.75%)");

    // Pastikan komponen legacy PPh 21 diabaikan dan tidak diduplikasi
    const legacyLine = lines.find((l: { label: string }) => l.label.includes("Lama"));
    expect(legacyLine).toBeUndefined();
  });

  it("Metode GROSS_UP: Memberikan tunjangan pajak sehingga THP tidak berkurang oleh potongan PPh 21", async () => {
    mockPayrollPeriodFindUnique.mockResolvedValue({
      id: "period-10",
      year: 2026,
      month: 10,
      status: "DRAFT",
    });

    mockEmployeeFindMany.mockResolvedValue([
      {
        id: "emp-andi",
        fullName: "Andi Wijaya",
        employeeNo: "PSPK-002",
        status: "ACTIVE",
        ptkpStatus: "TK_0",
        taxMethod: "GROSS_UP",
        contracts: [
          {
            id: "contract-andi",
            wageType: "MONTHLY",
            baseSalary: 8000000,
            hourlyRate: null,
            status: "ACTIVE",
          },
        ],
        salaryComponents: [],
      },
    ]);

    mockSalaryComponentFindMany.mockResolvedValue([]);

    await calculatePeriodPayroll("period-10");

    const createdData = mockPayslipCreate.mock.calls[0]![0].data;
    const lines = createdData.lines.create;

    // Ada baris Tunjangan PPh 21 (ALW_TAX) di EARNING
    const allowanceLine = lines.find(
      (l: { code?: string; label: string }) =>
        l.code === "ALW_TAX" || l.label.includes("Tunjangan PPh 21"),
    );
    expect(allowanceLine).toBeDefined();
    expect(allowanceLine.type).toBe("EARNING");
    expect(allowanceLine.amount).toBe(createdData.pph21Amount);

    // Ada baris Potongan PPh 21 di DEDUCTION
    const deductionLine = lines.find(
      (l: { label: string; type: string }) =>
        l.type === "DEDUCTION" && l.label.includes("PPh 21"),
    );
    expect(deductionLine).toBeDefined();
    expect(deductionLine.amount).toBe(createdData.pph21Amount);

    // THP pegawai sebesar Gaji Pokok dikurangi iuran BPJS karyawan (8.000.000 - 320.000 = 7.680.000)
    expect(createdData.netAmount).toBe(7680000);
  });

  it("Metode NETT: Mencatat metadata pajak tanpa memotong gaji tunai pegawai", async () => {
    mockPayrollPeriodFindUnique.mockResolvedValue({
      id: "period-10",
      year: 2026,
      month: 10,
      status: "DRAFT",
    });

    mockEmployeeFindMany.mockResolvedValue([
      {
        id: "emp-siti",
        fullName: "Siti Rahma",
        employeeNo: "PSPK-003",
        status: "ACTIVE",
        ptkpStatus: "TK_0",
        taxMethod: "NETT",
        contracts: [
          {
            id: "contract-siti",
            wageType: "MONTHLY",
            baseSalary: 8000000,
            hourlyRate: null,
            status: "ACTIVE",
          },
        ],
        salaryComponents: [],
      },
    ]);

    mockSalaryComponentFindMany.mockResolvedValue([]);

    await calculatePeriodPayroll("period-10");

    const createdData = mockPayslipCreate.mock.calls[0]![0].data;
    const lines = createdData.lines.create;

    // Pajak tetap terhitung di metadata slip
    expect(createdData.pph21Amount).toBeGreaterThan(0);

    // Tidak ada baris potongan PPh 21
    const taxLine = lines.find((l: { label: string }) => l.label.includes("PPh 21"));
    expect(taxLine).toBeUndefined();

    // THP = 8.000.000 dikurangi iuran BPJS karyawan (320.000), tanpa potongan PPh 21
    expect(createdData.netAmount).toBe(7680000);
  });

  it("Masa Desember (Bulan 12): Menjalankan rekonsiliasi tahunan Pasal 17 UU HPP", async () => {
    mockPayrollPeriodFindUnique.mockResolvedValue({
      id: "period-12",
      year: 2026,
      month: 12,
      status: "DRAFT",
    });

    mockEmployeeFindMany.mockResolvedValue([
      {
        id: "emp-budi",
        fullName: "Budi Santoso",
        employeeNo: "PSPK-001",
        status: "ACTIVE",
        ptkpStatus: "TK_0",
        taxMethod: "GROSS",
        contracts: [
          {
            id: "contract-budi",
            wageType: "MONTHLY",
            baseSalary: 8000000,
            hourlyRate: null,
            status: "ACTIVE",
          },
        ],
        salaryComponents: [],
      },
    ]);

    mockSalaryComponentFindMany.mockResolvedValue([]);

    // Mock akumulasi 11 bulan sebelumnya (Jan-Nov)
    // Tiap bulan taxableGross: 8.363.200 (8 jt gaji + 363.200 premi lembaga), pph21: 125.448 (TER A 1.5%)
    const pastSlips = Array.from({ length: 11 }, () => ({
      employeeId: "emp-budi",
      taxableGross: 8363200,
      grossAmount: 8000000,
      pph21Amount: 125448,
      lines: [
        { type: "DEDUCTION", label: "PPh 21 (TER A 1.5%)", amount: 125448 },
        { type: "DEDUCTION", label: "BPJS JHT (2%)", amount: 160000 },
      ],
    }));
    mockPayslipFindMany.mockResolvedValue(pastSlips);

    await calculatePeriodPayroll("period-12");

    const createdData = mockPayslipCreate.mock.calls[0]![0].data;

    // Verifikasi kategori Pasal 17
    expect(createdData.terCategory).toBe("PASAL_17");
    expect(createdData.terRate).toBeNull();

    // Verifikasi label line slip
    const lines = createdData.lines.create;
    const taxLine = lines.find((l: { label: string }) => l.label.includes("Pasal 17"));
    expect(taxLine).toBeDefined();
    expect(taxLine.label).toBe("PPh 21 (Pasal 17 Desember)");
  });

  it("Pegawai Per Jam (HOURLY): Menghitung TER dari upah jam kerja tanpa premi lembaga", async () => {
    mockPayrollPeriodFindUnique.mockResolvedValue({
      id: "period-10",
      year: 2026,
      month: 10,
      status: "DRAFT",
    });

    mockEmployeeFindMany.mockResolvedValue([
      {
        id: "emp-freelance",
        fullName: "Dedi Riset",
        employeeNo: "PSPK-004",
        status: "ACTIVE",
        ptkpStatus: "TK_0",
        taxMethod: "GROSS",
        contracts: [
          {
            id: "contract-freelance",
            wageType: "HOURLY",
            baseSalary: null,
            hourlyRate: 50000,
            status: "ACTIVE",
          },
        ],
        salaryComponents: [],
      },
    ]);

    mockSalaryComponentFindMany.mockResolvedValue([]);
    // 100 jam ter-ACC = Rp 5.000.000
    mockTimesheetSubmissionFindMany.mockResolvedValue([
      {
        id: "ts-1",
        employeeId: "emp-freelance",
        totalHours: 100,
        status: "APPROVED",
        spreadsheetUrl: "https://docs.google.com/timesheet-dedi",
      },
    ]);

    await calculatePeriodPayroll("period-10");

    const createdData = mockPayslipCreate.mock.calls[0]![0].data;

    // 100 jam x 50.000 = 5.000.000
    expect(createdData.grossAmount).toBe(5000000);
    // Tidak ada premi kantor lembaga untuk pekerja per jam
    expect(createdData.taxableGross).toBe(5000000);
    // Rp 5.000.000 pada TER A (sampai 5.4 jt) tarifnya 0%
    expect(createdData.pph21Amount).toBe(0);
    expect(createdData.terRate).toBe(0);
    expect(createdData.netAmount).toBe(5000000);
  });

  it("Kasus Karyawan K/1 (TER B): Gaji Pokok 12 jt -> DPP 12.544.800 -> TER B 3% tepat Rp376.344", async () => {
    mockPayrollPeriodFindUnique.mockResolvedValue({
      id: "period-10",
      year: 2026,
      month: 10,
      status: "DRAFT",
    });

    mockEmployeeFindMany.mockResolvedValue([
      {
        id: "emp-dewi",
        fullName: "Dewi Lestari",
        employeeNo: "PSPK-005",
        status: "ACTIVE",
        ptkpStatus: "K_1",
        taxMethod: "GROSS",
        contracts: [
          {
            id: "contract-dewi",
            wageType: "MONTHLY",
            baseSalary: 12000000,
            hourlyRate: null,
            status: "ACTIVE",
          },
        ],
        salaryComponents: [],
      },
    ]);

    mockSalaryComponentFindMany.mockResolvedValue([]);

    await calculatePeriodPayroll("period-10");

    const createdData = mockPayslipCreate.mock.calls[0]![0].data;

    // Gaji pokok tunai 12.000.000 + premi Yayasan 1.228.800 (Kes 480rb + JHT 444rb + JP 221.726 + JKK 28.800 + JKM 36.000 = 1.210.526)
    expect(createdData.cashEarningsAmount).toBe(12000000);
    expect(createdData.grossAmount).toBe(13210526);
    // Premi lembaga objek pajak: BPJS Kes (480.000) + JKK (28.800) + JKM (36.000) = 544.800
    // DPP = 12.000.000 + 544.800 = 12.544.800
    expect(createdData.taxableGross).toBe(12544800);
    expect(createdData.terCategory).toBe("TER_B");
    expect(createdData.terRate).toBe(0.03); // 3%
    // PPh 21 = 12.544.800 x 3% = 376.344
    expect(createdData.pph21Amount).toBe(376344);
    // THP = 12.000.000 - PPh21 (376.344) - BPJS Karyawan (Kes 120rb + JHT 240rb + JP 110.863)
    expect(createdData.netAmount).toBe(12000000 - 376344 - 120000 - 240000 - 110863);
  });

  it("Kompensasi Satu Pintu: Menghitung tunjangan perorangan dari salaryComponents dan mencegah kebocoran ke staf lain", async () => {
    mockPayrollPeriodFindUnique.mockResolvedValue({
      id: "period-11",
      year: 2026,
      month: 11,
      status: "DRAFT",
    });

    const compTransport = {
      id: "comp-trans",
      code: "ALLOWANCE_TRANSPORT",
      name: "Tunjangan Transportasi",
      type: "EARNING",
      calcType: "FIXED",
      defaultValue: 0, // master default 0
      isActive: true,
    };
    const compPosition = {
      id: "comp-pos",
      code: "ALLOWANCE_POSITION",
      name: "Tunjangan Jabatan",
      type: "EARNING",
      calcType: "FIXED",
      defaultValue: 0, // master default 0
      isActive: true,
    };

    mockEmployeeFindMany.mockResolvedValue([
      {
        id: "emp-lead",
        fullName: "Ahmad Ketua Tim",
        employeeNo: "PSPK-010",
        status: "ACTIVE",
        ptkpStatus: "TK_0",
        taxMethod: "GROSS",
        contracts: [
          {
            id: "contract-lead",
            wageType: "MONTHLY",
            baseSalary: 10000000,
            hourlyRate: null,
            status: "ACTIVE",
          },
        ],
        // Pegawai ini memiliki tunjangan jabatan & transport
        salaryComponents: [
          {
            id: "esc-1",
            componentId: "comp-pos",
            amount: 2500000,
          },
          {
            id: "esc-2",
            componentId: "comp-trans",
            amount: 750000,
          },
        ],
      },
      {
        id: "emp-staff",
        fullName: "Siti Staf Junior",
        employeeNo: "PSPK-011",
        status: "ACTIVE",
        ptkpStatus: "TK_0",
        taxMethod: "GROSS",
        contracts: [
          {
            id: "contract-staff",
            wageType: "MONTHLY",
            baseSalary: 6000000,
            hourlyRate: null,
            status: "ACTIVE",
          },
        ],
        // Pegawai ini tidak memiliki tunjangan apa pun
        salaryComponents: [],
      },
    ]);

    mockSalaryComponentFindMany.mockResolvedValue([compTransport, compPosition]);

    await calculatePeriodPayroll("period-11");

    expect(mockPayslipCreate).toHaveBeenCalledTimes(2);

    const callLead = mockPayslipCreate.mock.calls.find(
      (c) => c[0].data.employeeId === "emp-lead",
    );
    const callStaff = mockPayslipCreate.mock.calls.find(
      (c) => c[0].data.employeeId === "emp-staff",
    );

    expect(callLead).toBeDefined();
    expect(callStaff).toBeDefined();

    // Lead: Gaji pokok 10 jt + TJ Jabatan 2.5 jt + TJ Transport 750k = 13.250.000 (cash earnings)
    expect(callLead![0].data.cashEarningsAmount).toBe(13250000);
    const leadLines = callLead![0].data.lines.create;
    expect(leadLines.some((l: { label: string; amount: number }) => l.label === "Tunjangan Jabatan" && l.amount === 2500000)).toBe(true);
    expect(leadLines.some((l: { label: string; amount: number }) => l.label === "Tunjangan Transportasi" && l.amount === 750000)).toBe(true);

    // Staff: Gaji pokok 6 jt saja, tidak boleh mendapat tunjangan jabatan atau transport
    expect(callStaff![0].data.cashEarningsAmount).toBe(6000000);
    const staffLines = callStaff![0].data.lines.create;
    expect(staffLines.some((l: { label: string }) => l.label === "Tunjangan Jabatan")).toBe(false);
    expect(staffLines.some((l: { label: string }) => l.label === "Tunjangan Transportasi")).toBe(false);
  });
});

describe("payroll.service - Timesheet v2 & Override HR", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockPayrollPeriodFindMany.mockResolvedValue([]);
    mockEmployeeAnnualTaxProfileFindMany.mockResolvedValue([]);
    mockEmployeeAnnualTaxProfileUpsert.mockImplementation(
      async (args: { create: Record<string, unknown> }) => args.create,
    );
    mockGetTimesheetValidation.mockResolvedValue({ canProceed: true, blockers: [] });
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
      disclaimerText: "Sah secara elektronik",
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
    mockPayslipCreate.mockResolvedValue({ id: "slip-created" });
    mockPayrollPeriodUpdate.mockResolvedValue({ id: "period-1", status: "CALCULATED" });
    mockTimesheetSubmissionUpdate.mockResolvedValue({});
    mockTimesheetSubmissionUpdateMany.mockResolvedValue({ count: 0 });
    mockTimesheetReviewEventCreate.mockResolvedValue({ id: "ev-1" });
    mockSalaryComponentFindMany.mockResolvedValue([]);
  });

  it("Menghitung upah periode campuran ENTRY (totalMinutes=5130 = 85.5 jam) dan SPREADSHEET lama", async () => {
    mockPayrollPeriodFindUnique.mockResolvedValue({
      id: "period-mix",
      year: 2026,
      month: 11,
      kind: "REGULAR",
      status: "DRAFT",
    });

    mockEmployeeFindMany.mockResolvedValue([
      {
        id: "emp-entry",
        fullName: "Rina Entry",
        employeeNo: "PSPK-101",
        status: "ACTIVE",
        ptkpStatus: "TK_0",
        taxMethod: "GROSS",
        contracts: [
          { id: "c1", wageType: "HOURLY", baseSalary: null, hourlyRate: 100000, status: "ACTIVE" },
        ],
        salaryComponents: [],
      },
      {
        id: "emp-sheet",
        fullName: "Budi Sheet",
        employeeNo: "PSPK-102",
        status: "ACTIVE",
        ptkpStatus: "TK_0",
        taxMethod: "GROSS",
        contracts: [
          { id: "c2", wageType: "HOURLY", baseSalary: null, hourlyRate: 50000, status: "ACTIVE" },
        ],
        salaryComponents: [],
      },
    ]);

    mockTimesheetSubmissionFindMany.mockResolvedValue([
      {
        id: "ts-entry-1",
        employeeId: "emp-entry",
        source: "ENTRY",
        totalMinutes: 5130,
        totalHours: 85.5,
        spreadsheetUrl: null,
        status: "APPROVED",
      },
      {
        id: "ts-sheet-1",
        employeeId: "emp-sheet",
        source: "SPREADSHEET",
        totalMinutes: null,
        totalHours: 40,
        spreadsheetUrl: "https://docs.google.com/spreadsheets/d/abc",
        status: "APPROVED",
      },
    ]);

    await calculatePeriodPayroll("period-mix");

    expect(mockGetTimesheetValidation).toHaveBeenCalledWith(2026, 11, "REGULAR");

    const entryCall = mockPayslipCreate.mock.calls.find(
      (c) => c[0].data.employeeId === "emp-entry",
    );
    const sheetCall = mockPayslipCreate.mock.calls.find(
      (c) => c[0].data.employeeId === "emp-sheet",
    );

    expect(entryCall![0].data.totalHours).toBe(85.5);
    expect(entryCall![0].data.grossAmount).toBe(8550000);
    expect(entryCall![0].data.timesheetSubmissionId).toBe("ts-entry-1");
    expect(entryCall![0].data.timesheetKey).toBeNull();

    expect(sheetCall![0].data.totalHours).toBe(40);
    expect(sheetCall![0].data.grossAmount).toBe(2000000);
    expect(sheetCall![0].data.timesheetSubmissionId).toBe("ts-sheet-1");
    expect(sheetCall![0].data.timesheetKey).toBe("https://docs.google.com/spreadsheets/d/abc");

    // Pastikan tautan payrollPeriodId lama direset sebelum menautkan ulang
    expect(mockTimesheetSubmissionUpdateMany).toHaveBeenCalledWith({
      where: { payrollPeriodId: "period-mix" },
      data: { payrollPeriodId: null },
    });
  });

  it("Memprioritaskan APPROVED ENTRY di atas APPROVED SPREADSHEET untuk pegawai dan bulan yang sama", async () => {
    mockPayrollPeriodFindUnique.mockResolvedValue({
      id: "period-prio",
      year: 2026,
      month: 11,
      kind: "REGULAR",
      status: "DRAFT",
    });

    mockEmployeeFindMany.mockResolvedValue([
      {
        id: "emp-1",
        employeeNo: "PSPK-03",
        fullName: "Aris",
        ptkpStatus: "TK_0",
        taxMethod: "GROSS",
        contracts: [{ wageType: "HOURLY", hourlyRate: 100000, baseSalary: null }],
        salaryComponents: [],
      },
    ]);

    mockTimesheetSubmissionFindMany.mockResolvedValue([
      {
        id: "ts-old-sheet",
        employeeId: "emp-1",
        source: "SPREADSHEET",
        totalMinutes: null,
        totalHours: 500,
        spreadsheetUrl: "https://docs.google.com/spreadsheets/d/old",
        status: "APPROVED",
      },
      {
        id: "ts-new-entry",
        employeeId: "emp-1",
        source: "ENTRY",
        totalMinutes: 4800, // 80 jam
        totalHours: 80,
        spreadsheetUrl: null,
        status: "APPROVED",
      },
    ]);

    await calculatePeriodPayroll("period-prio");

    const call = mockPayslipCreate.mock.calls.find((c) => c[0].data.employeeId === "emp-1");
    expect(call![0].data.totalHours).toBe(80);
    expect(call![0].data.grossAmount).toBe(8000000);
    expect(call![0].data.timesheetSubmissionId).toBe("ts-new-entry");
    expect(call![0].data.timesheetKey).toBeNull();
  });

  it("Meneruskan kind THR ke validasi timesheet agar Payroll THR tidak terblokir", async () => {
    mockPayrollPeriodFindUnique.mockResolvedValue({
      id: "period-thr",
      year: 2026,
      month: 4,
      kind: "THR",
      status: "DRAFT",
    });
    mockEmployeeFindMany.mockResolvedValue([]);

    await calculatePeriodPayroll("period-thr");

    expect(mockGetTimesheetValidation).toHaveBeenCalledWith(2026, 4, "THR");
  });

  it("Mempertahankan penyesuaian manual HR (hoursAdjusted=true) saat hitung ulang periode", async () => {
    mockPayrollPeriodFindUnique.mockResolvedValue({
      id: "period-recalc",
      year: 2026,
      month: 11,
      kind: "REGULAR",
      status: "CALCULATED",
    });

    mockPayslipFindMany.mockResolvedValue([
      {
        employeeId: "emp-adj",
        totalHours: 90,
        originalTotalHours: 80,
        hoursAdjusted: true,
        hoursAdjustmentNote: "Tambahan jam lembur rapat luar kota",
        hourlyRate: 100000,
        timesheetKey: null,
        timesheetSubmissionId: "ts-adj-1",
        wageType: "HOURLY",
      },
    ]);

    mockTimesheetSubmissionFindMany.mockResolvedValue([
      {
        id: "ts-adj-1",
        employeeId: "emp-adj",
        source: "ENTRY",
        totalMinutes: 4800,
        totalHours: 80,
        spreadsheetUrl: null,
        status: "APPROVED",
      },
    ]);

    mockEmployeeFindMany.mockResolvedValue([
      {
        id: "emp-adj",
        fullName: "Andi Adjusted",
        employeeNo: "PSPK-103",
        status: "ACTIVE",
        ptkpStatus: "TK_0",
        taxMethod: "GROSS",
        contracts: [
          { id: "c3", wageType: "HOURLY", baseSalary: null, hourlyRate: 100000, status: "ACTIVE" },
        ],
        salaryComponents: [],
      },
    ]);

    await calculatePeriodPayroll("period-recalc");

    const adjCall = mockPayslipCreate.mock.calls[0]![0].data;
    expect(adjCall.totalHours).toBe(90);
    expect(adjCall.originalTotalHours).toBe(80);
    expect(adjCall.hoursAdjusted).toBe(true);
    expect(adjCall.hoursAdjustmentNote).toBe("Tambahan jam lembur rapat luar kota");
    expect(adjCall.grossAmount).toBe(9000000);
  });

  it("updatePayslipTimesheet mewajibkan alasan penyesuaian saat mengubah jam hasil ACC dan mencatat HR_ADJUSTED", async () => {
    mockPayslipFindUnique.mockResolvedValue({
      id: "slip-1",
      periodId: "period-1",
      employeeId: "emp-1",
      timesheetSubmissionId: "ts-1",
      totalHours: 80,
      hourlyRate: 100000,
      grossAmount: 8000000,
      netAmount: 8000000,
      taxableGross: 8000000,
      pph21Amount: 0,
      timesheetKey: null,
      period: { id: "period-1", year: 2026, month: 11, status: "CALCULATED" },
      employee: {
        id: "emp-1",
        ptkpStatus: "TK_0",
        taxMethod: "GROSS",
        contracts: [{ hourlyRate: 100000 }],
        salaryComponents: [],
      },
      lines: [],
    });

    mockTimesheetSubmissionFindFirst.mockResolvedValue({
      id: "ts-1",
      source: "ENTRY",
      totalHours: 80,
      totalMinutes: 4800,
    });

    await expect(
      updatePayslipTimesheet({
        payslipId: "slip-1",
        totalHours: 85,
        actor: { userId: "u-hr", email: "hr@pspk.org" },
      }),
    ).rejects.toThrow(/alasan penyesuaian/i);

    mockPayslipUpdate.mockResolvedValue({
      id: "slip-1",
      periodId: "period-1",
      grossAmount: 8500000,
      lines: [],
    });

    await updatePayslipTimesheet({
      payslipId: "slip-1",
      totalHours: 85,
      hoursAdjustmentNote: "Penyesuaian rapat koordinasi nasional",
      actorEmployeeId: "emp-hr",
      actor: { userId: "u-hr", email: "hr@pspk.org" },
    });

    expect(mockPayslipUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          totalHours: 85,
          originalTotalHours: 80,
          hoursAdjusted: true,
          hoursAdjustmentNote: "Penyesuaian rapat koordinasi nasional",
        }),
      }),
    );
    expect(mockTimesheetReviewEventCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          submissionId: "ts-1",
          action: "HR_ADJUSTED",
        }),
      }),
    );
  });

  it("revertPayrollPeriod menghapus slip dan melepas tautan payrollPeriodId pada TimesheetSubmission", async () => {
    mockPayrollPeriodFindUnique.mockResolvedValue({
      id: "period-rev",
      year: 2026,
      month: 11,
      status: "CALCULATED",
    });

    await revertPayrollPeriod("period-rev", "Koreksi komponen tunjangan");

    expect(mockPayslipDeleteMany).toHaveBeenCalledWith({ where: { periodId: "period-rev" } });
    expect(mockTimesheetSubmissionUpdateMany).toHaveBeenCalledWith({
      where: { payrollPeriodId: "period-rev" },
      data: { payrollPeriodId: null },
    });
  });

  it("menolak hitung ulang pada periode berstatus PUBLISHED", async () => {
    mockPayrollPeriodFindUnique.mockResolvedValue({
      id: "period-pub",
      year: 2026,
      month: 5,
      status: "PUBLISHED",
    });

    await expect(calculatePeriodPayroll("period-pub")).rejects.toThrow(
      "Periode penggajian berstatus PUBLISHED tidak dapat dihitung ulang",
    );
  });

  it("Masa Desember: menolak kalkulasi jika ada periode bulan sebelumnya pada tahun yang sama yang belum final", async () => {
    mockPayrollPeriodFindUnique.mockResolvedValue({
      id: "period-12",
      year: 2026,
      month: 12,
      kind: "REGULAR",
      status: "DRAFT",
    });
    mockPayrollPeriodFindMany.mockResolvedValue([
      { month: 10, kind: "REGULAR", status: "CALCULATED" },
      { month: 11, kind: "REGULAR", status: "DRAFT" },
    ]);

    await expect(calculatePeriodPayroll("period-12")).rejects.toThrow(/Oktober.*November/i);
    expect(mockPayslipCreate).not.toHaveBeenCalled();
  });

  it("Masa Desember: query rekonsiliasi hanya mengambil slip berstatus final (APPROVED, PUBLISHED, LOCKED)", async () => {
    mockPayrollPeriodFindUnique.mockResolvedValue({
      id: "period-12",
      year: 2026,
      month: 12,
      kind: "REGULAR",
      status: "DRAFT",
    });
    mockPayrollPeriodFindMany.mockResolvedValue([]);
    mockEmployeeFindMany.mockResolvedValue([
      {
        id: "emp-budi",
        fullName: "Budi Santoso",
        employeeNo: "PSPK-001",
        status: "ACTIVE",
        ptkpStatus: "TK_0",
        taxMethod: "GROSS",
        contracts: [
          {
            id: "contract-budi",
            wageType: "MONTHLY",
            baseSalary: 8000000,
            hourlyRate: null,
            status: "ACTIVE",
          },
        ],
        salaryComponents: [],
      },
    ]);
    mockSalaryComponentFindMany.mockResolvedValue([]);
    mockPayslipFindMany.mockResolvedValue([]);

    await calculatePeriodPayroll("period-12");

    // Panggilan kedua ke payslip.findMany adalah untuk pastPayslips Desember
    const decPastQuery = mockPayslipFindMany.mock.calls.find(
      (call) => (call[0] as { where?: { period?: unknown } })?.where?.period,
    );
    expect(decPastQuery).toBeDefined();
    expect(decPastQuery![0]).toMatchObject({
      where: {
        status: { in: ["APPROVED", "PUBLISHED", "LOCKED"] },
        period: {
          year: 2026,
          month: { lt: 12 },
          status: { in: ["APPROVED", "PUBLISHED", "LOCKED"] },
        },
      },
    });
  });

  it("Mencakup PROBATION, ON_LEAVE, dan pegawai berhenti (RESIGNED/TERMINATED pada bulan periode) dengan PTKP awal tahun dari EmployeeAnnualTaxProfile", async () => {
    mockPayrollPeriodFindUnique.mockResolvedValue({
      id: "period-apr",
      year: 2026,
      month: 4,
      kind: "REGULAR",
      status: "DRAFT",
    });
    mockPayrollPeriodFindMany.mockResolvedValue([]);
    mockEmployeeFindMany.mockResolvedValue([
      {
        id: "emp-prob",
        fullName: "Pegawai Probation",
        employeeNo: "PSPK-P1",
        status: "PROBATION",
        ptkpStatus: "TK_0",
        taxMethod: "GROSS",
        endDate: null,
        contracts: [
          {
            id: "c-prob",
            wageType: "MONTHLY",
            baseSalary: 6000000,
            hourlyRate: null,
            status: "ACTIVE",
            startDate: new Date("2026-02-01"),
            endDate: null,
          },
        ],
        salaryComponents: [],
      },
      {
        id: "emp-resign",
        fullName: "Pegawai Berhenti",
        employeeNo: "PSPK-R1",
        status: "RESIGNED",
        ptkpStatus: "K_1", // Diubah di tengah tahun, harus kalah oleh initialPtkpStatus tahun 2026
        taxMethod: "GROSS",
        endDate: new Date("2026-04-30"),
        contracts: [
          {
            id: "c-resign",
            wageType: "MONTHLY",
            baseSalary: 10000000,
            hourlyRate: null,
            status: "TERMINATED",
            startDate: new Date("2025-01-01"),
            endDate: new Date("2026-04-30"),
          },
        ],
        salaryComponents: [],
      },
    ]);
    mockEmployeeAnnualTaxProfileFindMany.mockResolvedValue([
      {
        employeeId: "emp-resign",
        year: 2026,
        initialPtkpStatus: "TK_0",
        requireManualTaxCalc: false,
        manualTaxReason: null,
      },
    ]);
    mockSalaryComponentFindMany.mockResolvedValue([]);
    mockPayslipFindMany.mockResolvedValue([]);

    const result = await calculatePeriodPayroll("period-apr");

    expect(result.totalProcessed).toBe(2);
    // Verifikasi query employee mencakup PROBATION, ON_LEAVE, serta RESIGNED/TERMINATED pada rentang bulan
    expect(mockEmployeeFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          deletedAt: null,
          OR: expect.arrayContaining([
            { status: { in: ["ACTIVE", "PROBATION", "ON_LEAVE"] } },
          ]),
        }),
      }),
    );

    // emp-prob belum punya profil pajak 2026 -> otomatis dibuat
    expect(mockEmployeeAnnualTaxProfileUpsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { employeeId_year: { employeeId: "emp-prob", year: 2026 } },
        update: {},
        create: expect.objectContaining({
          employeeId: "emp-prob",
          year: 2026,
          initialPtkpStatus: "TK_0",
        }),
      }),
    );

    // emp-resign memicu masa pajak terakhir Pasal 17 dan memakai initialPtkpStatus = TK_0
    const resignCall = mockPayslipCreate.mock.calls.find(
      (c) => (c[0] as { data: { employeeId: string } }).data.employeeId === "emp-resign",
    );
    expect(resignCall).toBeDefined();
    const resignData = (resignCall![0] as { data: { terCategory: string; snapshot: { employee: { ptkpStatus: string } } } }).data;
    expect(resignData.terCategory).toBe("PASAL_17");
    expect(resignData.snapshot.employee.ptkpStatus).toBe("TK_0");
  });
});
