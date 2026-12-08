import type { JkkRiskClass, PtkpStatus, TaxMethod, WageType } from "@pspk/db";
import {
  AUTO_SYSTEM_COMPONENT_CATEGORIES,
  calculateEmployeePayslipPure,
  type GradeAllowanceDefaultInput,
  type MasterSalaryComponentInput,
  type StatutoryRateInput,
} from "../../../lib/payroll/payslip-calculator-core";
import type {
  DynamicSalaryComponentRow,
  MasterSalaryComponentOption,
  StatutoryRateOption,
} from "./types";

const EXCLUDED_FORM_COMPONENT_CODES = new Set([
  "BASE_SALARY",
  "WAGE_HOURLY",
  "DED_PPH21",
  "POT_PPH21",
  "PPH21",
  "DED_BPJS_KES",
  "DED_BPJS_TK",
  "EE_KES",
  "EE_JHT",
  "EE_JP",
  "ER_JKK_EARN",
  "ER_JKM_EARN",
  "ER_JHT_EARN",
  "ER_JP_EARN",
  "ER_KES_EARN",
  "ER_JKK_DED",
  "ER_JKM_DED",
  "ER_JHT_DED",
  "ER_JP_DED",
  "ER_KES_DED",
]);

/**
 * Mengambil seluruh komponen aktif yang dapat diinput ke paket kompensasi pegawai
 * (baik tunjangan inti seperti Jabatan/Komunikasi/Harian maupun komponen tambahan HR).
 */
export function filterEmployeeAssignableComponents(
  masterComponents: MasterSalaryComponentOption[],
): MasterSalaryComponentOption[] {
  return masterComponents
    .filter(
      (c) =>
        c.isActive &&
        !AUTO_SYSTEM_COMPONENT_CATEGORIES.has(c.category) &&
        !EXCLUDED_FORM_COMPONENT_CODES.has(c.code),
    )
    .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name, "id-ID"));
}

export interface FormCompensationPreviewResult {
  cashEarnings: number;
  allowancesAndExtras: number;
  employerBpjsTotal: number;
  employeeBpjsTotal: number;
  otherDeductionsTotal: number;
  pph21Deducted: number;
  pph21Computed: number;
  terCategory: string | null;
  terRate: number | null;
  grossAmount: number;
  totalDeduction: number;
  estimatedTakeHomePay: number;
  bpjsBaseWage: number;
  error?: string | null;
}

export function buildFormCompensationPreview(params: {
  year?: number;
  month?: number;
  wageType: WageType;
  baseSalary: number;
  hourlyRate: number;
  simulatedHours?: number;
  appliesBpjs: boolean;
  ptkpStatus: PtkpStatus;
  taxMethod: TaxMethod;
  dynamicSalaryComponents: DynamicSalaryComponentRow[];
  masterSalaryComponents: MasterSalaryComponentOption[];
  statutoryRates: StatutoryRateOption[];
  jkkRiskClass: JkkRiskClass;
  gradeDefaults?: GradeAllowanceDefaultInput[];
}): FormCompensationPreviewResult {
  const now = new Date();
  const year = params.year ?? now.getFullYear();
  const month = params.month ?? Math.min(11, now.getMonth() + 1); // Simulasi bulanan memakai TER Jan–Nov sebagai acuan standar

  const masterInputs: MasterSalaryComponentInput[] = params.masterSalaryComponents
    .filter((c) => c.isActive)
    .map((c) => ({
      ...c,
    }));

  const rateInputs: StatutoryRateInput[] = params.statutoryRates.map((r) => ({
    program: r.program,
    party: r.party,
    riskClass: r.riskClass,
    rate: r.rate,
    wageCap: r.wageCap,
    effectiveFrom: new Date(r.effectiveFrom),
    effectiveTo: r.effectiveTo ? new Date(r.effectiveTo) : null,
  }));

  const empComponents = params.dynamicSalaryComponents
    .filter(
      (row) =>
        row.componentId &&
        row.amount !== "" &&
        Number.isFinite(Number(row.amount)) &&
        Number(row.amount) >= 0,
    )
    .map((row) => ({
      componentId: row.componentId,
      valueType: row.valueType,
      amount: Number(row.amount) || 0,
      effectiveFrom: row.effectiveFrom ? new Date(row.effectiveFrom) : new Date(Date.UTC(year, month - 1, 1)),
      effectiveTo: row.effectiveTo ? new Date(row.effectiveTo) : null,
    }));

  try {
    const result = calculateEmployeePayslipPure({
      year,
      month,
      employee: {
        id: "preview",
        employeeNo: "PREVIEW",
        fullName: "Pratinjau",
        joinDate: null,
        ptkpStatus: params.ptkpStatus,
        taxMethod: params.taxMethod,
        bankName: null,
        bankAccountEnc: null,
        departmentName: "-",
        positionTitle: "-",
        gradeCode: null,
        gradeName: null,
        employmentTypeName: "-",
        appliesBpjs: params.appliesBpjs,
        wageType: params.wageType,
        baseSalary: params.wageType === "HOURLY" ? 0 : Math.max(0, Number(params.baseSalary) || 0),
        hourlyRate: Math.max(0, Number(params.hourlyRate) || 0),
        totalHours: params.wageType === "HOURLY" ? (params.simulatedHours ?? 0) : 0,
        effectiveWorkingDays: 20,
        gradeDefaults: params.gradeDefaults,
        salaryComponents: empComponents,
      },
      masterComponents: masterInputs,
      statutoryRates: rateInputs,
      jkkRiskClass: params.jkkRiskClass,
    });

    const employerBpjsTotal = result.lines
      .filter((l) => l.type === "EARNING" && l.code?.startsWith("ER_"))
      .reduce((s, l) => s + l.amount, 0);

    const employeeBpjsTotal = result.lines
      .filter(
        (l) =>
          l.type === "DEDUCTION" &&
          (l.code === "EE_KES" || l.code === "EE_JHT" || l.code === "EE_JP"),
      )
      .reduce((s, l) => s + l.amount, 0);

    const pph21Deducted = result.lines
      .filter((l) => l.type === "DEDUCTION" && l.code === "PPH21")
      .reduce((s, l) => s + l.amount, 0);

    const otherDeductionsTotal = result.lines
      .filter(
        (l) =>
          l.type === "DEDUCTION" &&
          !l.code?.startsWith("ER_") &&
          l.code !== "EE_KES" &&
          l.code !== "EE_JHT" &&
          l.code !== "EE_JP" &&
          l.code !== "PPH21",
      )
      .reduce((s, l) => s + l.amount, 0);

    const baseWageAmount = result.lines
      .filter((l) => l.code === "BASE_SALARY" || l.code === "WAGE_HOURLY")
      .reduce((s, l) => s + l.amount, 0);

    return {
      cashEarnings: result.cashEarningsAmount,
      allowancesAndExtras: Math.max(0, result.cashEarningsAmount - baseWageAmount),
      employerBpjsTotal,
      employeeBpjsTotal,
      otherDeductionsTotal,
      pph21Deducted,
      pph21Computed: result.pph21Amount,
      terCategory: result.terCategory,
      terRate: result.terRate,
      grossAmount: result.grossAmount,
      totalDeduction: result.totalDeduction,
      estimatedTakeHomePay: result.netAmount,
      bpjsBaseWage: result.bpjsBaseWage,
      error: null,
    };
  } catch (err) {
    return {
      cashEarnings: 0,
      allowancesAndExtras: 0,
      employerBpjsTotal: 0,
      employeeBpjsTotal: 0,
      otherDeductionsTotal: 0,
      pph21Deducted: 0,
      pph21Computed: 0,
      terCategory: null,
      terRate: null,
      grossAmount: 0,
      totalDeduction: 0,
      estimatedTakeHomePay: 0,
      bpjsBaseWage: 0,
      error: err instanceof Error ? err.message : "Simulasi gagal dihitung.",
    };
  }
}
