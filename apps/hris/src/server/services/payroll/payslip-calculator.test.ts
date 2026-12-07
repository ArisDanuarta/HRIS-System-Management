import { describe, it, expect } from "vitest";
import {
  calculateEmployeePayslip,
  MasterSalaryComponentInput,
  PayslipEmployeeInput,
  StatutoryRateInput,
} from "./payslip-calculator";

const STANDARD_RATES: StatutoryRateInput[] = [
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
  // JP 2024 (Mar 2024 - Feb 2025)
  {
    program: "JP",
    party: "EMPLOYER",
    riskClass: null,
    rate: 0.02,
    wageCap: 10042300,
    effectiveFrom: new Date("2024-03-01"),
    effectiveTo: new Date("2025-02-28"),
  },
  {
    program: "JP",
    party: "EMPLOYEE",
    riskClass: null,
    rate: 0.01,
    wageCap: 10042300,
    effectiveFrom: new Date("2024-03-01"),
    effectiveTo: new Date("2025-02-28"),
  },
  // JP 2025 (Mar 2025 - Feb 2026)
  {
    program: "JP",
    party: "EMPLOYER",
    riskClass: null,
    rate: 0.02,
    wageCap: 10547400,
    effectiveFrom: new Date("2025-03-01"),
    effectiveTo: new Date("2026-02-28"),
  },
  {
    program: "JP",
    party: "EMPLOYEE",
    riskClass: null,
    rate: 0.01,
    wageCap: 10547400,
    effectiveFrom: new Date("2025-03-01"),
    effectiveTo: new Date("2026-02-28"),
  },
  // JP 2026 (mulai Mar 2026)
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
];

const MASTER_COMPONENTS: MasterSalaryComponentInput[] = [
  {
    id: "c-pos",
    code: "ALLOWANCE_POSITION",
    name: "Tunjangan Jabatan",
    type: "EARNING",
    calcType: "MANUAL",
    defaultValue: 0,
    category: "ALLOWANCE_FIXED",
    taxTreatment: "TAXABLE_CASH",
    inBpjsBase: true,
    isPinned: true,
    slotCode: "ALW_POSITION",
    sortOrder: 20,
    isSystem: false,
    isActive: true,
  },
  {
    id: "c-daily",
    code: "ALW_DAILY",
    name: "Tunjangan Harian",
    type: "EARNING",
    calcType: "MANUAL",
    defaultValue: 0,
    category: "ALLOWANCE_NONFIXED",
    taxTreatment: "TAXABLE_CASH",
    inBpjsBase: false,
    isPinned: true,
    slotCode: "ALW_DAILY",
    sortOrder: 40,
    isSystem: false,
    isActive: true,
  },
];

function makeEmployee(overrides: Partial<PayslipEmployeeInput> = {}): PayslipEmployeeInput {
  return {
    id: "emp-1",
    employeeNo: "PSPK-001",
    fullName: "Pegawai Uji",
    joinDate: new Date("2024-01-01"),
    ptkpStatus: "TK_0",
    taxMethod: "GROSS",
    bankName: "BCA",
    bankAccountEnc: null,
    departmentName: "Riset",
    positionTitle: "Peneliti",
    gradeCode: "G3",
    gradeName: "Grade 3",
    employmentTypeName: "Pegawai Tetap (Permanent)",
    appliesBpjs: true,
    wageType: "MONTHLY",
    baseSalary: 5000000,
    hourlyRate: 0,
    totalHours: 0,
    salaryComponents: [],
    ...overrides,
  };
}

describe("payslip-calculator - Spesifikasi Bagian 5.8 (Kasus A, Kasus B, & 6 Invarian)", () => {
  it("Kasus A (U = 5.000.000, JKK 0,24%): menghitung seluruh premi & DPP tepat sesuai spesifikasi", () => {
    // U = 4.000.000 (gapok) + 1.000.000 (tunjangan jabatan inBpjsBase=true) = 5.000.000
    // Tunjangan harian 500.000 (inBpjsBase=false) tidak menambah U
    const res = calculateEmployeePayslip({
      year: 2026,
      month: 10,
      employee: makeEmployee({
        baseSalary: 4000000,
        salaryComponents: [
          {
            componentId: "c-pos",
            valueType: "AMOUNT",
            amount: 1000000,
            effectiveFrom: new Date("2026-01-01"),
            effectiveTo: null,
          },
          {
            componentId: "c-daily",
            valueType: "AMOUNT",
            amount: 500000,
            effectiveFrom: new Date("2026-01-01"),
            effectiveTo: null,
          },
        ],
      }),
      masterComponents: MASTER_COMPONENTS,
      statutoryRates: STANDARD_RATES,
      jkkRiskClass: "VERY_LOW",
    });

    expect(res.bpjsBaseWage).toBe(5000000);
    const byCode = new Map(res.lines.map((l) => [l.code, l.amount]));

    expect(byCode.get("ER_KES_EARN")).toBe(200000);
    expect(byCode.get("EE_KES")).toBe(50000);
    expect(byCode.get("ER_JHT_EARN")).toBe(185000);
    expect(byCode.get("EE_JHT")).toBe(100000);
    expect(byCode.get("ER_JP_EARN")).toBe(100000);
    expect(byCode.get("EE_JP")).toBe(50000);
    expect(byCode.get("ER_JKK_EARN")).toBe(12000);
    expect(byCode.get("ER_JKM_EARN")).toBe(15000);

    // DPP = tunai (5.500.000) + 200.000 + 12.000 + 15.000 = 5.727.000 (tanpa JHT & JP Yayasan)
    expect(res.cashEarningsAmount).toBe(5500000);
    expect(res.taxableGross).toBe(5727000);
  });

  it("Kasus B (U = 15.000.000 di atas batas, periode >= Mar 2026): menerapkan batas upah Kes 12jt & JP 11.086.300", () => {
    const res = calculateEmployeePayslip({
      year: 2026,
      month: 10,
      employee: makeEmployee({ baseSalary: 15000000 }),
      masterComponents: MASTER_COMPONENTS,
      statutoryRates: STANDARD_RATES,
      jkkRiskClass: "VERY_LOW",
    });

    expect(res.bpjsBaseWage).toBe(15000000);
    const byCode = new Map(res.lines.map((l) => [l.code, l.amount]));

    expect(byCode.get("ER_KES_EARN")).toBe(480000);
    expect(byCode.get("EE_KES")).toBe(120000);
    expect(byCode.get("ER_JHT_EARN")).toBe(555000);
    expect(byCode.get("EE_JHT")).toBe(300000);
    expect(byCode.get("ER_JP_EARN")).toBe(221726);
    expect(byCode.get("EE_JP")).toBe(110863);
    expect(byCode.get("ER_JKK_EARN")).toBe(36000);
    expect(byCode.get("ER_JKM_EARN")).toBe(45000);
  });

  it("Invarian 1 & 2: Jumlah premi Yayasan di pendapatan == di potongan, dan netAmount == tunai - potongan karyawan - PPh 21", () => {
    const res = calculateEmployeePayslip({
      year: 2026,
      month: 10,
      employee: makeEmployee({ baseSalary: 15000000 }),
      masterComponents: MASTER_COMPONENTS,
      statutoryRates: STANDARD_RATES,
      jkkRiskClass: "VERY_LOW",
    });

    const erEarnSum = res.lines
      .filter((l) => l.type === "EARNING" && l.code?.startsWith("ER_"))
      .reduce((s, l) => s + l.amount, 0);
    const erDedSum = res.lines
      .filter((l) => l.type === "DEDUCTION" && l.code?.startsWith("ER_"))
      .reduce((s, l) => s + l.amount, 0);
    const eeDedSum = res.lines
      .filter((l) => l.type === "DEDUCTION" && l.code?.startsWith("EE_"))
      .reduce((s, l) => s + l.amount, 0);

    expect(erEarnSum).toBe(erDedSum);
    expect(res.netAmount).toBe(
      res.cashEarningsAmount - eeDedSum - res.pph21Amount + res.taxRefundAmount,
    );
  });

  it("Invarian 3: Premi JHT & JP Yayasan tidak pernah masuk taxableGross", () => {
    const res = calculateEmployeePayslip({
      year: 2026,
      month: 10,
      employee: makeEmployee({ baseSalary: 10000000 }),
      masterComponents: MASTER_COMPONENTS,
      statutoryRates: STANDARD_RATES,
      jkkRiskClass: "VERY_LOW",
    });

    const byCode = new Map(res.lines.map((l) => [l.code, l.amount]));
    const expectedDpp =
      res.cashEarningsAmount +
      (byCode.get("ER_KES_EARN") ?? 0) +
      (byCode.get("ER_JKK_EARN") ?? 0) +
      (byCode.get("ER_JKM_EARN") ?? 0);

    expect(res.taxableGross).toBe(expectedDpp);
  });

  it("Invarian 4: Desember (Pasal 17) pengurang pensiun hanya menghitung EE_JHT & EE_JP, tidak terpengaruh ER_*", () => {
    const janToNov = calculateEmployeePayslip({
      year: 2026,
      month: 10,
      employee: makeEmployee({ baseSalary: 10000000 }),
      masterComponents: MASTER_COMPONENTS,
      statutoryRates: STANDARD_RATES,
      jkkRiskClass: "VERY_LOW",
    });

    const pastSlips = Array.from({ length: 11 }, () => ({
      taxableGross: janToNov.taxableGross,
      grossAmount: janToNov.grossAmount,
      pph21Amount: janToNov.pph21Amount,
      lines: janToNov.lines,
    }));

    const decWithEr = calculateEmployeePayslip({
      year: 2026,
      month: 12,
      employee: makeEmployee({ baseSalary: 10000000 }),
      masterComponents: MASTER_COMPONENTS,
      statutoryRates: STANDARD_RATES,
      jkkRiskClass: "VERY_LOW",
      pastPayslips: pastSlips,
    });

    // Bandingkan dengan pastSlips tanpa baris ER_* sama sekali
    const pastSlipsWithoutEr = pastSlips.map((p) => ({
      ...p,
      lines: p.lines.filter((l) => !l.code?.startsWith("ER_")),
    }));

    const decWithoutErPast = calculateEmployeePayslip({
      year: 2026,
      month: 12,
      employee: makeEmployee({ baseSalary: 10000000 }),
      masterComponents: MASTER_COMPONENTS,
      statutoryRates: STANDARD_RATES,
      jkkRiskClass: "VERY_LOW",
      pastPayslips: pastSlipsWithoutEr,
    });

    expect(decWithEr.pph21Amount).toBe(decWithoutErPast.pph21Amount);
  });

  it("Invarian 5: Perubahan tarif berversi — Feb 2025 memakai JP 10.042.300, Feb 2026 memakai 10.547.400, Mar 2026 memakai 11.086.300", () => {
    const feb2025 = calculateEmployeePayslip({
      year: 2025,
      month: 2,
      employee: makeEmployee({ baseSalary: 15000000 }),
      masterComponents: MASTER_COMPONENTS,
      statutoryRates: STANDARD_RATES,
      jkkRiskClass: "VERY_LOW",
    });
    const feb2026 = calculateEmployeePayslip({
      year: 2026,
      month: 2,
      employee: makeEmployee({ baseSalary: 15000000 }),
      masterComponents: MASTER_COMPONENTS,
      statutoryRates: STANDARD_RATES,
      jkkRiskClass: "VERY_LOW",
    });
    const mar2026 = calculateEmployeePayslip({
      year: 2026,
      month: 3,
      employee: makeEmployee({ baseSalary: 15000000 }),
      masterComponents: MASTER_COMPONENTS,
      statutoryRates: STANDARD_RATES,
      jkkRiskClass: "VERY_LOW",
    });

    expect(feb2025.lines.find((l) => l.code === "EE_JP")?.amount).toBe(100423);
    expect(feb2026.lines.find((l) => l.code === "EE_JP")?.amount).toBe(105474);
    expect(mar2026.lines.find((l) => l.code === "EE_JP")?.amount).toBe(110863);
  });

  it("Invarian 6: Pegawai dengan appliesBpjs = false tidak menerima baris premi BPJS apa pun", () => {
    const res = calculateEmployeePayslip({
      year: 2026,
      month: 10,
      employee: makeEmployee({ appliesBpjs: false, baseSalary: 10000000 }),
      masterComponents: MASTER_COMPONENTS,
      statutoryRates: STANDARD_RATES,
      jkkRiskClass: "VERY_LOW",
    });

    expect(res.lines.some((l) => l.code?.startsWith("ER_") || l.code?.startsWith("EE_"))).toBe(
      false,
    );
    expect(res.cashEarningsAmount).toBe(10000000);
    expect(res.grossAmount).toBe(10000000);
  });

  it("Invarian 7: Komponen EARNING berstatus NON_TAXABLE keluar dari taxableGross tetapi tetap masuk cashEarningsAmount dan netAmount", () => {
    const nonTaxableComp: MasterSalaryComponentInput = {
      id: "c-nontax",
      code: "ALW_REIMBURSE",
      name: "Bantuan Kacamata Non-Objek Pajak",
      type: "EARNING",
      calcType: "MANUAL",
      defaultValue: 0,
      category: "ALLOWANCE_NONFIXED",
      taxTreatment: "NON_TAXABLE",
      inBpjsBase: false,
      isPinned: false,
      slotCode: null,
      sortOrder: 56,
      isSystem: false,
      isActive: true,
    };

    const res = calculateEmployeePayslip({
      year: 2026,
      month: 10,
      employee: makeEmployee({
        appliesBpjs: false,
        baseSalary: 5_000_000,
        salaryComponents: [
          {
            componentId: "c-nontax",
            valueType: "AMOUNT",
            amount: 2_000_000,
            effectiveFrom: new Date("2026-01-01"),
            effectiveTo: null,
          },
        ],
      }),
      masterComponents: [...MASTER_COMPONENTS, nonTaxableComp],
      statutoryRates: STANDARD_RATES,
      jkkRiskClass: "VERY_LOW",
    });

    // Bruto pajak hanya Gaji Pokok Rp5.000.000 (TER A <= 5,4 jt -> 0%), bukan Rp7.000.000
    expect(res.taxableGross).toBe(5_000_000);
    expect(res.pph21Amount).toBe(0);
    expect(res.cashEarningsAmount).toBe(7_000_000);
    expect(res.netAmount).toBe(7_000_000);
  });

  it("Invarian 8: Rekonsiliasi Desember menghitung monthsWorked dari bulan unik sehingga slip THR tidak menambah batas Biaya Jabatan", () => {
    // Pegawai masuk Oktober (3 bulan kerja: Okt, Nov, Des) + 1 slip THR di bulan Nov
    // Bruto per bulan Rp20.000.000 + THR Rp20.000.000 = Rp80.000.000
    // 5% x 80 jt = 4 jt, tetapi batas Biaya Jabatan harus 3 x 500.000 = 1.500.000 (bukan 4 x 500.000 = 2.000.000)
    const pastSlips = [
      {
        month: 10,
        kind: "REGULAR" as const,
        taxableGross: 20_000_000,
        grossAmount: 20_000_000,
        pph21Amount: 1_800_000,
        lines: [],
      },
      {
        month: 11,
        kind: "REGULAR" as const,
        taxableGross: 20_000_000,
        grossAmount: 20_000_000,
        pph21Amount: 1_800_000,
        lines: [],
      },
      {
        month: 11,
        kind: "THR" as const,
        taxableGross: 20_000_000,
        grossAmount: 20_000_000,
        pph21Amount: 1_800_000,
        lines: [],
      },
    ];

    const dec = calculateEmployeePayslip({
      year: 2026,
      month: 12,
      employee: makeEmployee({
        appliesBpjs: false,
        baseSalary: 20_000_000,
        ptkpStatus: "TK_0",
      }),
      masterComponents: MASTER_COMPONENTS,
      statutoryRates: STANDARD_RATES,
      jkkRiskClass: "VERY_LOW",
      pastPayslips: pastSlips,
    });

    // Neto = 80.000.000 - 1.500.000 (3 bln x 500 rb) = 78.500.000
    // PKP = 78.500.000 - 54.000.000 = 24.500.000 -> PPh setahun 5% = 1.225.000
    // Jika salah hitung 4 bulan (biaya jabatan 2 jt), PKP jadi 24.000.000 -> PPh 1.200.000.
    // Uji dengan previousPph21Paid = 0 agar selisih = PPh setahun persis
    const decZeroPaid = calculateEmployeePayslip({
      year: 2026,
      month: 12,
      employee: makeEmployee({
        appliesBpjs: false,
        baseSalary: 20_000_000,
        ptkpStatus: "TK_0",
      }),
      masterComponents: MASTER_COMPONENTS,
      statutoryRates: STANDARD_RATES,
      jkkRiskClass: "VERY_LOW",
      pastPayslips: pastSlips.map((p) => ({ ...p, pph21Amount: 0 })),
    });

    expect(dec.terCategory).toBe("PASAL_17");
    expect(decZeroPaid.pph21Amount).toBe(1_225_000);
  });

  it("Invarian 9: Pegawai berhenti tengah tahun (mis. April) langsung memicu rekonsiliasi Pasal 17 dan menyimpan rincian 1-6 di snapshot", () => {
    const pastSlips = [1, 2, 3].map((m) => ({
      month: m,
      kind: "REGULAR" as const,
      taxableGross: 10_454_000,
      grossAmount: 10_454_000,
      pph21Amount: 261_350, // TER A 2.5%
      lines: [
        { code: "EE_JHT", type: "DEDUCTION", label: "Premi JHT (Karyawan)", amount: 200_000 },
        { code: "EE_JP", type: "DEDUCTION", label: "Premi JP (Karyawan)", amount: 100_000 },
      ],
    }));

    const aprilRes = calculateEmployeePayslip({
      year: 2026,
      month: 4,
      employee: makeEmployee({
        baseSalary: 10_000_000,
        ptkpStatus: "TK_0",
        endDate: new Date("2026-04-30"),
      }),
      masterComponents: MASTER_COMPONENTS,
      statutoryRates: STANDARD_RATES,
      jkkRiskClass: "VERY_LOW",
      pastPayslips: pastSlips,
    });

    expect(aprilRes.terCategory).toBe("PASAL_17");
    const taxMeta = (aprilRes.snapshot as { taxReconciliation?: Record<string, unknown> })
      .taxReconciliation;
    expect(taxMeta).toBeDefined();
    expect(taxMeta?.mode).toBe("PASAL_17");
    expect(taxMeta?.monthsWorked).toBe(4);
    expect(taxMeta?.previousPph21Paid).toBe(784_050);
    expect(taxMeta?.pph21Difference).toBe(-784_050);
  });

  it("Invarian 10: Kasus requireManualTaxCalc pada masa pajak terakhir tidak dihitung otomatis dan ditandai MANUAL_REQUIRED", () => {
    const res = calculateEmployeePayslip({
      year: 2026,
      month: 12,
      employee: makeEmployee({
        baseSalary: 15_000_000,
        ptkpStatus: "TK_0",
        requireManualTaxCalc: true,
        manualTaxReason: "Ekspatriat mulai kerja Agustus 2026 (disetahunkan)",
      }),
      masterComponents: MASTER_COMPONENTS,
      statutoryRates: STANDARD_RATES,
      jkkRiskClass: "VERY_LOW",
    });

    expect(res.terCategory).toBe("MANUAL_REQUIRED");
    expect(res.pph21Amount).toBe(0);
    expect(res.lines.some((l) => l.code === "PPH21")).toBe(false);
    const taxMeta = (res.snapshot as { taxReconciliation?: Record<string, unknown> })
      .taxReconciliation;
    expect(taxMeta?.mode).toBe("MANUAL_REQUIRED");
    expect(taxMeta?.reason).toContain("Ekspatriat");
  });

  it("Simulasi 12 bulan (Kasus 7.3a — Setahun penuh + THR Rp10 jt): kurang potong Desember tepat Rp322.840", () => {
    const thrComp: MasterSalaryComponentInput = {
      id: "c-thr",
      code: "ALW_THR",
      name: "Tunjangan Hari Raya",
      type: "EARNING",
      calcType: "MANUAL",
      defaultValue: 0,
      category: "ALLOWANCE_NONFIXED",
      taxTreatment: "TAXABLE_CASH",
      inBpjsBase: false,
      isPinned: false,
      slotCode: null,
      sortOrder: 57,
      isSystem: false,
      isActive: true,
    };

    const empBase = makeEmployee({ baseSalary: 10_000_000, ptkpStatus: "TK_0" });
    const pastSlips = [];

    // Jalankan simulasi Jan–Nov (Nov dengan THR Rp10.000.000)
    for (let m = 1; m <= 11; m++) {
      const res = calculateEmployeePayslip({
        year: 2026,
        month: m,
        employee:
          m === 11
            ? {
                ...empBase,
                salaryComponents: [
                  {
                    componentId: "c-thr",
                    valueType: "AMOUNT",
                    amount: 10_000_000,
                    effectiveFrom: new Date("2026-11-01"),
                    effectiveTo: new Date("2026-11-30"),
                  },
                ],
              }
            : empBase,
        masterComponents: [...MASTER_COMPONENTS, thrComp],
        statutoryRates: STANDARD_RATES,
        jkkRiskClass: "VERY_LOW",
      });
      pastSlips.push({
        month: m,
        kind: "REGULAR" as const,
        taxableGross: res.taxableGross,
        grossAmount: res.grossAmount,
        pph21Amount: res.pph21Amount,
        lines: res.lines,
      });
    }

    const decRes = calculateEmployeePayslip({
      year: 2026,
      month: 12,
      employee: empBase,
      masterComponents: [...MASTER_COMPONENTS, thrComp],
      statutoryRates: STANDARD_RATES,
      jkkRiskClass: "VERY_LOW",
      pastPayslips: pastSlips,
    });

    expect(decRes.pph21Amount).toBe(322_840);
    expect(decRes.taxRefundAmount).toBe(0);
    expect(decRes.lines.some((l) => l.code === "TAX_REFUND")).toBe(false);
    expect(decRes.lines.find((l) => l.code === "PPH21")?.amount).toBe(322_840);
  });

  it("Simulasi berhenti tengah tahun (Kasus 7.3b — Berhenti April tanpa THR): lebih potong Rp784.050 menjadi baris TAX_REFUND", () => {
    const empBase = makeEmployee({
      baseSalary: 10_000_000,
      ptkpStatus: "TK_0",
      endDate: new Date("2026-04-30"),
    });
    const pastSlips = [];
    for (let m = 1; m <= 3; m++) {
      const res = calculateEmployeePayslip({
        year: 2026,
        month: m,
        employee: empBase,
        masterComponents: MASTER_COMPONENTS,
        statutoryRates: STANDARD_RATES,
        jkkRiskClass: "VERY_LOW",
      });
      pastSlips.push({
        month: m,
        kind: "REGULAR" as const,
        taxableGross: res.taxableGross,
        grossAmount: res.grossAmount,
        pph21Amount: res.pph21Amount,
        lines: res.lines,
      });
    }

    const aprRes = calculateEmployeePayslip({
      year: 2026,
      month: 4,
      employee: empBase,
      masterComponents: MASTER_COMPONENTS,
      statutoryRates: STANDARD_RATES,
      jkkRiskClass: "VERY_LOW",
      pastPayslips: pastSlips,
    });

    expect(aprRes.pph21Amount).toBe(0);
    expect(aprRes.taxRefundAmount).toBe(784_050);
    expect(aprRes.cashEarningsAmount).toBe(10_000_000);
    const refundLine = aprRes.lines.find((l) => l.code === "TAX_REFUND");
    expect(refundLine).toBeDefined();
    expect(refundLine?.type).toBe("EARNING");
    expect(refundLine?.taxTreatment).toBe("NON_TAXABLE");
    expect(refundLine?.amount).toBe(784_050);

    const eeDedSum = aprRes.lines
      .filter((l) => l.type === "DEDUCTION" && l.code?.startsWith("EE_"))
      .reduce((s, l) => s + l.amount, 0);
    expect(aprRes.netAmount).toBe(
      aprRes.cashEarningsAmount - eeDedSum - aprRes.pph21Amount + aprRes.taxRefundAmount,
    );
  });

  it("Lebih potong pada metode NETT tidak membuat baris TAX_REFUND otomatis dan ditandai hitung manual", () => {
    const pastSlips = [1, 2, 3].map((m) => ({
      month: m,
      kind: "REGULAR" as const,
      taxableGross: 10_454_000,
      grossAmount: 10_454_000,
      pph21Amount: 261_350,
      lines: [
        { code: "EE_JHT", type: "DEDUCTION", label: "Premi JHT (Karyawan)", amount: 200_000 },
        { code: "EE_JP", type: "DEDUCTION", label: "Premi JP (Karyawan)", amount: 100_000 },
      ],
    }));

    const res = calculateEmployeePayslip({
      year: 2026,
      month: 4,
      employee: makeEmployee({
        baseSalary: 10_000_000,
        ptkpStatus: "TK_0",
        taxMethod: "NETT",
        endDate: new Date("2026-04-30"),
      }),
      masterComponents: MASTER_COMPONENTS,
      statutoryRates: STANDARD_RATES,
      jkkRiskClass: "VERY_LOW",
      pastPayslips: pastSlips,
    });

    expect(res.taxRefundAmount).toBe(0);
    expect(res.lines.some((l) => l.code === "TAX_REFUND")).toBe(false);
    const taxMeta = (res.snapshot as { taxReconciliation?: Record<string, unknown> })
      .taxReconciliation;
    expect(taxMeta?.requiresManualTaxCheck).toBe(true);
  });

  it("Nihil pada Desember (PPh setahun == PPh Jan-Nov): tidak ada baris PPH21 maupun TAX_REFUND", () => {
    const pastSlips = [1, 2, 3].map((m) => ({
      month: m,
      kind: "REGULAR" as const,
      taxableGross: 5_000_000,
      grossAmount: 5_000_000,
      pph21Amount: 0,
      lines: [],
    }));

    const res = calculateEmployeePayslip({
      year: 2026,
      month: 12,
      employee: makeEmployee({ appliesBpjs: false, baseSalary: 5_000_000, ptkpStatus: "TK_0" }),
      masterComponents: MASTER_COMPONENTS,
      statutoryRates: STANDARD_RATES,
      jkkRiskClass: "VERY_LOW",
      pastPayslips: pastSlips,
    });

    expect(res.pph21Amount).toBe(0);
    expect(res.taxRefundAmount).toBe(0);
    expect(res.lines.some((l) => l.code === "PPH21" || l.code === "TAX_REFUND")).toBe(false);
  });

  it("Masuk tengah tahun (Juli, 6 bulan kerja): batas Biaya Jabatan memakai 6 x Rp500.000 = Rp3.000.000", () => {
    const pastSlips = [7, 8, 9, 10, 11].map((m) => ({
      month: m,
      kind: "REGULAR" as const,
      taxableGross: 20_000_000,
      grossAmount: 20_000_000,
      pph21Amount: 0,
      lines: [],
    }));

    const res = calculateEmployeePayslip({
      year: 2026,
      month: 12,
      employee: makeEmployee({ appliesBpjs: false, baseSalary: 20_000_000, ptkpStatus: "TK_0" }),
      masterComponents: MASTER_COMPONENTS,
      statutoryRates: STANDARD_RATES,
      jkkRiskClass: "VERY_LOW",
      pastPayslips: pastSlips,
    });

    // Bruto 6 x 20 jt = 120 jt; Biaya Jabatan = 6 x 500 rb = 3 jt; Neto = 117 jt; PKP = 63 jt
    // PPh setahun = 60 jt x 5% + 3 jt x 15% = 3.000.000 + 450.000 = 3.450.000
    expect(res.pph21Amount).toBe(3_450_000);
  });

  it("GROSS_UP bulanan (Jan–Nov): ALW_TAX konvergen terhadap TER dan taxableGross menyertakan ALW_TAX", () => {
    const res = calculateEmployeePayslip({
      year: 2026,
      month: 3,
      employee: makeEmployee({
        appliesBpjs: false,
        baseSalary: 9_500_000,
        ptkpStatus: "TK_0",
        taxMethod: "GROSS_UP",
      }),
      masterComponents: MASTER_COMPONENTS,
      statutoryRates: STANDARD_RATES,
      jkkRiskClass: "VERY_LOW",
    });

    const alwTax = res.lines.find((l) => l.code === "ALW_TAX");
    const pphLine = res.lines.find((l) => l.code === "PPH21");

    expect(alwTax).toBeDefined();
    expect(pphLine).toBeDefined();
    expect(alwTax?.amount).toBe(res.pph21Amount);
    expect(pphLine?.amount).toBe(res.pph21Amount);
    expect(res.terRate).toBe(0.02);
    expect(res.taxableGross).toBe(9_500_000 + res.pph21Amount);
    expect(res.pph21Amount).toBe(Math.round(res.taxableGross * (res.terRate ?? 0)));
    expect(res.netAmount).toBe(9_500_000);
  });

  it("GROSS_UP masa pajak terakhir (Desember): ALW_TAX Desember konvergen terhadap Pasal 17 tahunan", () => {
    const pastSlips = Array.from({ length: 11 }, (_, idx) => {
      const m = idx + 1;
      const monthly = calculateEmployeePayslip({
        year: 2026,
        month: m,
        employee: makeEmployee({
          appliesBpjs: false,
          baseSalary: 15_000_000,
          ptkpStatus: "TK_0",
          taxMethod: "GROSS_UP",
        }),
        masterComponents: MASTER_COMPONENTS,
        statutoryRates: STANDARD_RATES,
        jkkRiskClass: "VERY_LOW",
      });
      return {
        month: m,
        kind: "REGULAR" as const,
        taxableGross: monthly.taxableGross,
        grossAmount: monthly.grossAmount,
        pph21Amount: monthly.pph21Amount,
        lines: monthly.lines.map((l) => ({
          code: l.code,
          type: l.type,
          label: l.label,
          amount: l.amount,
        })),
      };
    });

    const decRes = calculateEmployeePayslip({
      year: 2026,
      month: 12,
      employee: makeEmployee({
        appliesBpjs: false,
        baseSalary: 15_000_000,
        ptkpStatus: "TK_0",
        taxMethod: "GROSS_UP",
      }),
      masterComponents: MASTER_COMPONENTS,
      statutoryRates: STANDARD_RATES,
      jkkRiskClass: "VERY_LOW",
      pastPayslips: pastSlips,
    });

    const alwTax = decRes.lines.find((l) => l.code === "ALW_TAX");
    const pphLine = decRes.lines.find((l) => l.code === "PPH21");
    const taxMeta = (decRes.snapshot as { taxReconciliation?: Record<string, unknown> })
      .taxReconciliation;

    expect(decRes.pph21Amount).toBeGreaterThan(0);
    expect(alwTax?.amount).toBe(decRes.pph21Amount);
    expect(pphLine?.amount).toBe(decRes.pph21Amount);
    expect(decRes.netAmount).toBe(15_000_000);
    expect(taxMeta?.pph21Difference).toBe(decRes.pph21Amount);
    expect(
      Number(taxMeta?.annualPph21Payable) - Number(taxMeta?.previousPph21Paid),
    ).toBe(decRes.pph21Amount);
  });

  it("melempar error eksplisit jika tarif BPJS aktif tidak lengkap saat appliesBpjs = true", () => {
    expect(() =>
      calculateEmployeePayslip({
        year: 2026,
        month: 4,
        employee: makeEmployee({ appliesBpjs: true, baseSalary: 10_000_000 }),
        masterComponents: MASTER_COMPONENTS,
        statutoryRates: STANDARD_RATES.filter((r) => r.program !== "JKM"),
        jkkRiskClass: "VERY_LOW",
      }),
    ).toThrow("Tarif BPJS aktif tidak lengkap");
  });

  it("menyimpan statutoryRatesUsed dan componentsUsed pada Payslip.snapshot", () => {
    const res = calculateEmployeePayslip({
      year: 2026,
      month: 4,
      employee: makeEmployee({ appliesBpjs: true, baseSalary: 10_000_000 }),
      masterComponents: MASTER_COMPONENTS,
      statutoryRates: STANDARD_RATES,
      jkkRiskClass: "VERY_LOW",
    });

    const snap = res.snapshot as {
      statutoryRatesUsed?: Array<{ program: string }>;
      componentsUsed?: Array<{ code: string | null }>;
    };
    expect(snap.statutoryRatesUsed).toHaveLength(8);
    expect(snap.componentsUsed?.some((c) => c.code === "BASE_SALARY")).toBe(true);
  });

  it("THR pada bulan yang sama dengan REGULAR: tidak mengulang gaji pokok/BPJS dan memakai TER gabungan", () => {
    const thrComp: MasterSalaryComponentInput = {
      id: "c-thr",
      code: "ALW_THR",
      name: "Tunjangan Hari Raya",
      type: "EARNING",
      calcType: "MANUAL",
      defaultValue: 0,
      category: "ALLOWANCE_NONFIXED",
      taxTreatment: "TAXABLE_CASH",
      inBpjsBase: false,
      isPinned: false,
      slotCode: null,
      sortOrder: 57,
      isSystem: false,
      isActive: true,
    };

    const masterWithThr = [...MASTER_COMPONENTS, thrComp];

    // 1. Hitung periode REGULAR Maret 2027 (Gaji Pokok 10 jt + BPJS)
    const regRes = calculateEmployeePayslip({
      year: 2027,
      month: 3,
      periodKind: "REGULAR",
      employee: makeEmployee({ appliesBpjs: true, baseSalary: 10_000_000, ptkpStatus: "TK_0" }),
      masterComponents: masterWithThr,
      statutoryRates: STANDARD_RATES,
      jkkRiskClass: "VERY_LOW",
    });

    // 2. Hitung periode THR Maret 2027 (THR Rp10.000.000) dengan sameMonthPayslips dari REGULAR
    const thrRes = calculateEmployeePayslip({
      year: 2027,
      month: 3,
      periodKind: "THR",
      employee: makeEmployee({
        appliesBpjs: true,
        baseSalary: 10_000_000,
        ptkpStatus: "TK_0",
        salaryComponents: [
          {
            componentId: "c-thr",
            valueType: "AMOUNT",
            amount: 10_000_000,
            effectiveFrom: new Date("2027-03-01"),
            effectiveTo: null,
          },
        ],
      }),
      masterComponents: masterWithThr,
      statutoryRates: STANDARD_RATES,
      jkkRiskClass: "VERY_LOW",
      sameMonthPayslips: [
        {
          month: 3,
          kind: "REGULAR",
          taxableGross: regRes.taxableGross,
          grossAmount: regRes.grossAmount,
          pph21Amount: regRes.pph21Amount,
          lines: regRes.lines.map((l) => ({
            code: l.code,
            type: l.type,
            label: l.label,
            amount: l.amount,
          })),
        },
      ],
    });

    // THR tidak boleh mengulang BASE_SALARY maupun premi BPJS
    expect(thrRes.lines.some((l) => l.code === "BASE_SALARY")).toBe(false);
    expect(thrRes.lines.some((l) => l.code?.startsWith("ER_") || l.code?.startsWith("EE_"))).toBe(
      false,
    );
    expect(thrRes.cashEarningsAmount).toBe(10_000_000);
    expect(thrRes.taxableGross).toBe(10_000_000);

    // Bruto gabungan = 10.454.000 + 10.000.000 = 20.454.000 -> TER A 9% = 1.840.860
    const combinedExpected = calculateEmployeePayslip({
      year: 2027,
      month: 3,
      periodKind: "REGULAR",
      employee: makeEmployee({
        appliesBpjs: true,
        baseSalary: 10_000_000,
        ptkpStatus: "TK_0",
        salaryComponents: [
          {
            componentId: "c-thr",
            valueType: "AMOUNT",
            amount: 10_000_000,
            effectiveFrom: new Date("2027-03-01"),
            effectiveTo: null,
          },
        ],
      }),
      masterComponents: masterWithThr,
      statutoryRates: STANDARD_RATES,
      jkkRiskClass: "VERY_LOW",
    });

    expect(regRes.pph21Amount + thrRes.pph21Amount).toBe(combinedExpected.pph21Amount);
  });

  it("Urutan terbalik (THR terbit sebelum REGULAR pada bulan yang sama): total PPh 21 tetap sama dengan TER gabungan", () => {
    const thrComp: MasterSalaryComponentInput = {
      id: "c-thr",
      code: "ALW_THR",
      name: "Tunjangan Hari Raya",
      type: "EARNING",
      calcType: "MANUAL",
      defaultValue: 0,
      category: "ALLOWANCE_NONFIXED",
      taxTreatment: "TAXABLE_CASH",
      inBpjsBase: false,
      isPinned: false,
      slotCode: null,
      sortOrder: 57,
      isSystem: false,
      isActive: true,
    };

    const masterWithThr = [...MASTER_COMPONENTS, thrComp];

    const thrFirst = calculateEmployeePayslip({
      year: 2027,
      month: 3,
      periodKind: "THR",
      employee: makeEmployee({
        appliesBpjs: true,
        baseSalary: 10_000_000,
        ptkpStatus: "TK_0",
        salaryComponents: [
          {
            componentId: "c-thr",
            valueType: "AMOUNT",
            amount: 10_000_000,
            effectiveFrom: new Date("2027-03-01"),
            effectiveTo: null,
          },
        ],
      }),
      masterComponents: masterWithThr,
      statutoryRates: STANDARD_RATES,
      jkkRiskClass: "VERY_LOW",
    });

    const regAfter = calculateEmployeePayslip({
      year: 2027,
      month: 3,
      periodKind: "REGULAR",
      employee: makeEmployee({ appliesBpjs: true, baseSalary: 10_000_000, ptkpStatus: "TK_0" }),
      masterComponents: masterWithThr,
      statutoryRates: STANDARD_RATES,
      jkkRiskClass: "VERY_LOW",
      sameMonthPayslips: [
        {
          month: 3,
          kind: "THR",
          taxableGross: thrFirst.taxableGross,
          grossAmount: thrFirst.grossAmount,
          pph21Amount: thrFirst.pph21Amount,
          lines: thrFirst.lines.map((l) => ({
            code: l.code,
            type: l.type,
            label: l.label,
            amount: l.amount,
          })),
        },
      ],
    });

    const combinedExpected = calculateEmployeePayslip({
      year: 2027,
      month: 3,
      periodKind: "REGULAR",
      employee: makeEmployee({
        appliesBpjs: true,
        baseSalary: 10_000_000,
        ptkpStatus: "TK_0",
        salaryComponents: [
          {
            componentId: "c-thr",
            valueType: "AMOUNT",
            amount: 10_000_000,
            effectiveFrom: new Date("2027-03-01"),
            effectiveTo: null,
          },
        ],
      }),
      masterComponents: masterWithThr,
      statutoryRates: STANDARD_RATES,
      jkkRiskClass: "VERY_LOW",
    });

    expect(thrFirst.pph21Amount + regAfter.pph21Amount).toBe(combinedExpected.pph21Amount);
  });

  it("Prioritas 3 lapis (Override Pegawai -> Default Grade -> Default Global) & DAILY_ATTENDANCE", () => {
    const dailyComp: MasterSalaryComponentInput = {
      id: "c-daily",
      code: "ALW_DAILY",
      name: "Tunjangan Harian",
      type: "EARNING",
      calcType: "DAILY_ATTENDANCE",
      defaultValue: 50_000, // Global fallback Rp50.000/hari
      category: "ALLOWANCE_NONFIXED",
      taxTreatment: "TAXABLE_CASH",
      inBpjsBase: false,
      isPinned: true,
      slotCode: "ALW_DAILY",
      sortOrder: 40,
      isSystem: false,
      isActive: true,
    };

    const posComp: MasterSalaryComponentInput = {
      id: "c-pos",
      code: "ALLOWANCE_POSITION",
      name: "Tunjangan Jabatan",
      type: "EARNING",
      calcType: "FIXED",
      defaultValue: 500_000, // Global fallback Rp500.000
      category: "ALLOWANCE_FIXED",
      taxTreatment: "TAXABLE_CASH",
      inBpjsBase: true,
      isPinned: true,
      slotCode: "ALW_POSITION",
      sortOrder: 20,
      isSystem: false,
      isActive: true,
    };

    const masterList = [
      ...MASTER_COMPONENTS.filter(
        (c) => c.code !== "ALW_DAILY" && c.code !== "ALLOWANCE_POSITION",
      ),
      dailyComp,
      posComp,
    ];

    // 1. Default Grade mengalahkan Default Global
    const gradeRes = calculateEmployeePayslip({
      year: 2026,
      month: 4,
      employee: makeEmployee({
        appliesBpjs: false,
        baseSalary: 8_000_000,
        effectiveWorkingDays: 21,
        gradeDefaults: [
          { componentId: "c-daily", valueType: "AMOUNT", defaultAmount: 75_000 },
          { componentId: "c-pos", valueType: "AMOUNT", defaultAmount: 1_500_000 },
        ],
      }),
      masterComponents: masterList,
      statutoryRates: STANDARD_RATES,
      jkkRiskClass: "VERY_LOW",
    });

    expect(gradeRes.lines.find((l) => l.code === "ALW_DAILY")?.amount).toBe(75_000 * 21);
    expect(gradeRes.lines.find((l) => l.code === "ALW_POSITION")?.amount).toBe(1_500_000);

    // 2. Override Pegawai mengalahkan Default Grade
    const overrideRes = calculateEmployeePayslip({
      year: 2026,
      month: 4,
      employee: makeEmployee({
        appliesBpjs: false,
        baseSalary: 8_000_000,
        effectiveWorkingDays: 20,
        gradeDefaults: [
          { componentId: "c-daily", valueType: "AMOUNT", defaultAmount: 75_000 },
          { componentId: "c-pos", valueType: "AMOUNT", defaultAmount: 1_500_000 },
        ],
        salaryComponents: [
          {
            componentId: "c-daily",
            valueType: "AMOUNT",
            amount: 100_000,
            effectiveFrom: new Date("2026-01-01"),
            effectiveTo: null,
          },
        ],
      }),
      masterComponents: masterList,
      statutoryRates: STANDARD_RATES,
      jkkRiskClass: "VERY_LOW",
    });

    expect(overrideRes.lines.find((l) => l.code === "ALW_DAILY")?.amount).toBe(100_000 * 20);
    expect(overrideRes.lines.find((l) => l.code === "ALW_POSITION")?.amount).toBe(1_500_000);
  });

  it("ALW_COMPENSATION & ALW_BUSINESS_TRIP: input manual per periode kena PPh 21 dan tidak masuk dasar BPJS", () => {
    const tripComp: MasterSalaryComponentInput = {
      id: "c-trip",
      code: "ALW_BUSINESS_TRIP",
      name: "Tunjangan Perjalanan Dinas",
      type: "EARNING",
      calcType: "MANUAL",
      defaultValue: 0,
      category: "ALLOWANCE_NONFIXED",
      taxTreatment: "TAXABLE_CASH",
      inBpjsBase: false,
      isPinned: false,
      slotCode: "ALW_BUSINESS_TRIP",
      sortOrder: 52,
      isSystem: false,
      isActive: true,
    };
    const compComp: MasterSalaryComponentInput = {
      id: "c-comp",
      code: "ALW_COMPENSATION",
      name: "Tunjangan Kompensasi",
      type: "EARNING",
      calcType: "MANUAL",
      defaultValue: 0,
      category: "ALLOWANCE_NONFIXED",
      taxTreatment: "TAXABLE_CASH",
      inBpjsBase: false,
      isPinned: false,
      slotCode: "ALW_COMPENSATION",
      sortOrder: 54,
      isSystem: false,
      isActive: true,
    };

    const masterList = [...MASTER_COMPONENTS, tripComp, compComp];

    const res = calculateEmployeePayslip({
      year: 2026,
      month: 4,
      employee: makeEmployee({
        appliesBpjs: true,
        baseSalary: 10_000_000,
        periodManualAmounts: {
          "c-trip": 1_200_000,
          "c-comp": 800_000,
        },
      }),
      masterComponents: masterList,
      statutoryRates: STANDARD_RATES,
      jkkRiskClass: "VERY_LOW",
    });

    expect(res.bpjsBaseWage).toBe(10_000_000);
    expect(res.lines.find((l) => l.code === "ALW_BUSINESS_TRIP")?.amount).toBe(1_200_000);
    expect(res.lines.find((l) => l.code === "ALW_COMPENSATION")?.amount).toBe(800_000);
    expect(res.cashEarningsAmount).toBe(12_000_000);
    expect(res.taxableGross).toBe(12_454_000);
  });
});
