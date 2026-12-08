import { describe, it, expect } from "vitest";
import {
  buildFormCompensationPreview,
  filterEmployeeAssignableComponents,
} from "./compensation-simulation";
import { resolveComponentTemplateAmount } from "../../../lib/payroll/payslip-calculator-core";
import type { MasterSalaryComponentOption, StatutoryRateOption } from "./types";

const MASTER_COMPONENTS: MasterSalaryComponentOption[] = [
  {
    id: "base",
    code: "BASE_SALARY",
    name: "Gaji Pokok",
    type: "EARNING",
    calcType: "FIXED",
    defaultValue: 0,
    category: "BASE",
    taxTreatment: "TAXABLE_CASH",
    inBpjsBase: true,
    isPinned: true,
    slotCode: "BASE_SALARY",
    sortOrder: 10,
    isSystem: true,
    isActive: true,
  },
  {
    id: "pos",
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
    id: "daily",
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
  {
    id: "coop",
    code: "DED_KOPERASI",
    name: "Potongan Koperasi",
    type: "DEDUCTION",
    calcType: "MANUAL",
    defaultValue: 0,
    category: "OTHER",
    taxTreatment: "NON_TAXABLE",
    inBpjsBase: false,
    isPinned: false,
    slotCode: null,
    sortOrder: 320,
    isSystem: false,
    isActive: true,
  },
  {
    id: "ee-jht",
    code: "DED_BPJS_TK",
    name: "Premi JHT (Karyawan)",
    type: "DEDUCTION",
    calcType: "PERCENT_OF_BASE",
    defaultValue: 2,
    category: "EMPLOYEE_CONTRIBUTION",
    taxTreatment: "PENSION_DEDUCTION",
    inBpjsBase: false,
    isPinned: true,
    slotCode: "EE_JHT",
    sortOrder: 260,
    isSystem: true,
    isActive: true,
  },
];

const STATUTORY_RATES: StatutoryRateOption[] = [
  { id: "r1", program: "BPJS_KES", party: "EMPLOYER", riskClass: null, rate: 0.04, wageCap: 12000000, effectiveFrom: "2024-01-01", effectiveTo: null },
  { id: "r2", program: "BPJS_KES", party: "EMPLOYEE", riskClass: null, rate: 0.01, wageCap: 12000000, effectiveFrom: "2024-01-01", effectiveTo: null },
  { id: "r3", program: "JHT", party: "EMPLOYER", riskClass: null, rate: 0.037, wageCap: null, effectiveFrom: "2024-01-01", effectiveTo: null },
  { id: "r4", program: "JHT", party: "EMPLOYEE", riskClass: null, rate: 0.02, wageCap: null, effectiveFrom: "2024-01-01", effectiveTo: null },
  { id: "r5", program: "JP", party: "EMPLOYER", riskClass: null, rate: 0.02, wageCap: 11086300, effectiveFrom: "2024-01-01", effectiveTo: null },
  { id: "r6", program: "JP", party: "EMPLOYEE", riskClass: null, rate: 0.01, wageCap: 11086300, effectiveFrom: "2024-01-01", effectiveTo: null },
  { id: "r7", program: "JKK", party: "EMPLOYER", riskClass: "VERY_LOW", rate: 0.0024, wageCap: null, effectiveFrom: "2024-01-01", effectiveTo: null },
  { id: "r8", program: "JKM", party: "EMPLOYER", riskClass: null, rate: 0.003, wageCap: null, effectiveFrom: "2024-01-01", effectiveTo: null },
];

describe("compensation-simulation (sinkron dengan engine slip gaji)", () => {
  it("filterEmployeeAssignableComponents menyertakan tunjangan inti & kustom, namun mengecualikan komponen otomatis sistem", () => {
    const assignable = filterEmployeeAssignableComponents(MASTER_COMPONENTS);
    expect(assignable.map((c) => c.code)).toEqual([
      "ALLOWANCE_POSITION",
      "ALW_DAILY",
      "DED_KOPERASI",
    ]);
  });

  it("menghitung simulasi BPJS (Kes + JHT + JP) dan TER sesuai tunjangan tetap untuk appliesBpjs=true", () => {
    // Gaji pokok 4.000.000 + Tunjangan Jabatan (inBpjsBase=true) 1.000.000 => U BPJS = 5.000.000
    // Karyawan BPJS: Kes 50.000 (1%) + JHT 100.000 (2%) + JP 50.000 (1%) = 200.000
    const res = buildFormCompensationPreview({
      year: 2026,
      month: 10,
      wageType: "MONTHLY",
      baseSalary: 4000000,
      hourlyRate: 0,
      appliesBpjs: true,
      ptkpStatus: "TK_0",
      taxMethod: "GROSS",
      dynamicSalaryComponents: [
        {
          componentId: "pos",
          valueType: "AMOUNT",
          amount: 1000000,
          effectiveFrom: "2026-10-01",
          effectiveTo: "",
          note: "",
        },
      ],
      masterSalaryComponents: MASTER_COMPONENTS,
      statutoryRates: STATUTORY_RATES,
      jkkRiskClass: "VERY_LOW",
    });

    expect(res.bpjsBaseWage).toBe(5000000);
    expect(res.employeeBpjsTotal).toBe(200000);
    expect(res.cashEarnings).toBe(5000000);
    expect(res.employerBpjsTotal).toBe(512000);
    expect(res.estimatedTakeHomePay).toBe(
      res.cashEarnings - res.employeeBpjsTotal - res.pph21Deducted,
    );
  });

  it("tidak menghitung BPJS untuk ikatan kerja non-BPJS (appliesBpjs=false) dan memotong komponen potongan manual", () => {
    const res = buildFormCompensationPreview({
      year: 2026,
      month: 10,
      wageType: "MONTHLY",
      baseSalary: 6000000,
      hourlyRate: 0,
      appliesBpjs: false,
      ptkpStatus: "TK_0",
      taxMethod: "GROSS",
      dynamicSalaryComponents: [
        {
          componentId: "coop",
          valueType: "AMOUNT",
          amount: 250000,
          effectiveFrom: "2026-10-01",
          effectiveTo: "",
          note: "Iuran koperasi",
        },
      ],
      masterSalaryComponents: MASTER_COMPONENTS,
      statutoryRates: STATUTORY_RATES,
      jkkRiskClass: "VERY_LOW",
    });

    expect(res.employeeBpjsTotal).toBe(0);
    expect(res.employerBpjsTotal).toBe(0);
    expect(res.otherDeductionsTotal).toBe(250000);
    expect(res.estimatedTakeHomePay).toBe(6000000 - 250000 - res.pph21Deducted);
  });

  it("memprioritaskan gradeDefaults di atas defaultValue global pada simulasi dan helper template", () => {
    expect(
      resolveComponentTemplateAmount({
        calcType: "FIXED",
        defaultValue: 200000,
        baseSalary: 8000000,
        wageType: "MONTHLY",
        gradeDefault: { valueType: "AMOUNT", defaultAmount: 750000 },
      }),
    ).toBe(750000);

    expect(
      resolveComponentTemplateAmount({
        calcType: "FIXED",
        defaultValue: 200000,
        baseSalary: 8000000,
        wageType: "MONTHLY",
        gradeDefault: { valueType: "PERCENT", defaultAmount: 10 },
      }),
    ).toBe(800000);

    expect(
      resolveComponentTemplateAmount({
        calcType: "FIXED",
        defaultValue: 200000,
        baseSalary: 8000000,
        wageType: "HOURLY",
        gradeDefault: { valueType: "AMOUNT", defaultAmount: 750000 },
      }),
    ).toBe(0);

    expect(
      resolveComponentTemplateAmount({
        calcType: "DAILY_ATTENDANCE",
        defaultValue: 50000,
        baseSalary: 8000000,
        wageType: "MONTHLY",
      }),
    ).toBe(50000);

    const res = buildFormCompensationPreview({
      year: 2026,
      month: 10,
      wageType: "MONTHLY",
      baseSalary: 8000000,
      hourlyRate: 0,
      appliesBpjs: true,
      ptkpStatus: "TK_0",
      taxMethod: "GROSS",
      dynamicSalaryComponents: [],
      masterSalaryComponents: MASTER_COMPONENTS,
      statutoryRates: STATUTORY_RATES,
      jkkRiskClass: "VERY_LOW",
      gradeDefaults: [
        {
          componentId: "pos",
          valueType: "AMOUNT",
          defaultAmount: 1500000,
        },
      ],
    });

    expect(res.allowancesAndExtras).toBe(1500000);
    expect(res.cashEarnings).toBe(9500000);
  });

  it("mempertahankan override nominal 0 agar menonaktifkan nilai bawaan template pada simulasi", () => {
    const res = buildFormCompensationPreview({
      year: 2026,
      month: 10,
      wageType: "MONTHLY",
      baseSalary: 8000000,
      hourlyRate: 0,
      appliesBpjs: true,
      ptkpStatus: "TK_0",
      taxMethod: "GROSS",
      dynamicSalaryComponents: [
        {
          componentId: "pos",
          valueType: "AMOUNT",
          amount: 0,
          effectiveFrom: "2026-10-01",
          effectiveTo: "",
          note: "Dikecualikan dari tunjangan jabatan",
        },
      ],
      masterSalaryComponents: MASTER_COMPONENTS,
      statutoryRates: STATUTORY_RATES,
      jkkRiskClass: "VERY_LOW",
      gradeDefaults: [
        {
          componentId: "pos",
          valueType: "AMOUNT",
          defaultAmount: 1500000,
        },
      ],
    });

    expect(res.allowancesAndExtras).toBe(0);
    expect(res.cashEarnings).toBe(8000000);
  });
});
