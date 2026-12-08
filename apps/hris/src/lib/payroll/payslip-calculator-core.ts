import type {
  JkkRiskClass,
  PtkpStatus,
  SalaryCalcType,
  SalaryComponentCategory,
  SalaryComponentType,
  SalaryTaxTreatment,
  SalaryValueType,
  StatutoryParty,
  StatutoryProgram,
  TaxMethod,
  WageType,
} from "@pspk/db";
import {
  type AnnualPph21Result,
  calculateAnnualPph21Pasal17,
  calculateGrossUpAnnualPasal17,
  calculateGrossUpTer,
  calculateMonthlyPph21Ter,
} from "../../server/services/tax/pph21-calculator";

export interface MasterSalaryComponentInput {
  id: string;
  code: string;
  name: string;
  type: SalaryComponentType;
  calcType: SalaryCalcType;
  defaultValue: unknown;
  category?: SalaryComponentCategory;
  taxTreatment?: SalaryTaxTreatment;
  inBpjsBase?: boolean;
  isPinned?: boolean;
  slotCode?: string | null;
  sortOrder?: number;
  isSystem?: boolean;
  isActive: boolean;
}

export interface EmployeeSalaryComponentInput {
  componentId: string;
  valueType?: SalaryValueType;
  amount: unknown;
  effectiveFrom: Date;
  effectiveTo: Date | null;
}

export interface StatutoryRateInput {
  id?: string;
  program: StatutoryProgram;
  party: StatutoryParty;
  riskClass: JkkRiskClass | null;
  rate: unknown;
  wageCap: unknown;
  effectiveFrom: Date;
  effectiveTo: Date | null;
}

export interface PastPayslipInput {
  month?: number | null;
  kind?: "REGULAR" | "THR" | string | null;
  taxableGross: unknown;
  grossAmount: unknown;
  pph21Amount: unknown;
  lines: Array<{
    code?: string | null;
    type: string;
    label: string;
    taxTreatment?: SalaryTaxTreatment | null;
    amount: unknown;
  }>;
}

export interface GradeAllowanceDefaultInput {
  componentId: string;
  valueType?: SalaryValueType;
  defaultAmount: unknown;
}

/**
 * Menghitung nominal template bawaan komponen untuk pegawai (memprioritaskan GradeAllowanceDefault
 * di atas defaultValue global pada SalaryComponent).
 */
export function resolveComponentTemplateAmount(params: {
  calcType: SalaryCalcType | string;
  defaultValue: number;
  baseSalary: number;
  wageType?: WageType | string;
  gradeDefault?: { valueType?: SalaryValueType | string | null; defaultAmount: unknown } | null;
}): number {
  if (params.wageType === "HOURLY") {
    return 0;
  }
  if (params.gradeDefault) {
    const val = Number(params.gradeDefault.defaultAmount || 0);
    return params.gradeDefault.valueType === "PERCENT"
      ? Math.round((params.baseSalary * val) / 100)
      : Math.round(val);
  }
  if (params.calcType === "FIXED" || params.calcType === "DAILY_ATTENDANCE") {
    return Math.round(Number(params.defaultValue || 0));
  }
  if (params.calcType === "PERCENT_OF_BASE") {
    return Math.round((params.baseSalary * Number(params.defaultValue || 0)) / 100);
  }
  return 0;
}

export interface PayslipEmployeeInput {
  id: string;
  employeeNo: string;
  fullName: string;
  joinDate?: Date | null;
  endDate?: Date | null;
  ptkpStatus: PtkpStatus;
  taxMethod: TaxMethod;
  requireManualTaxCalc?: boolean;
  manualTaxReason?: string | null;
  bankName: string | null;
  bankAccountEnc: string | null;
  departmentName: string;
  positionTitle: string;
  gradeCode: string | null;
  gradeName: string | null;
  employmentTypeName: string;
  appliesBpjs: boolean;
  wageType: WageType;
  baseSalary: number;
  hourlyRate: number;
  totalHours: number;
  hourlyPayOverride?: number;
  effectiveWorkingDays?: number;
  gradeDefaults?: GradeAllowanceDefaultInput[];
  periodManualAmounts?: Record<string, number>;
  salaryComponents: EmployeeSalaryComponentInput[];
}

export function isEmployeeEndInPeriod(
  endDate: Date | string | null | undefined,
  year: number,
  month: number,
): boolean {
  if (!endDate) return false;
  const d = endDate instanceof Date ? endDate : new Date(endDate);
  if (Number.isNaN(d.getTime())) return false;
  return d.getUTCFullYear() === year && d.getUTCMonth() + 1 === month;
}

export interface PayslipInstitutionSnapshotInput {
  institutionName: string;
  subHeader: string;
  addressLine: string | null;
  logoKey: string | null;
  headerBannerKey: string | null;
  borderStyle: string;
  disclaimerText: string;
  senderBankName: string;
  senderAccountMasked: string;
  senderAccountName: string;
  authorizedSignerName: string | null;
  authorizedSignerTitle: string | null;
  signatureKey: string | null;
  stampKey: string | null;
  showBankInfo: boolean;
  jkkRiskClass: JkkRiskClass;
  bpjsFootnoteText: string | null;
  nettTaxFootnoteText: string | null;
}

export interface CalculatedPayslipLine {
  componentId: string | null;
  code: string | null;
  label: string;
  type: SalaryComponentType;
  section: SalaryComponentType;
  sortOrder: number;
  isPinned: boolean;
  taxTreatment: SalaryTaxTreatment;
  amount: number;
}

export interface PayslipCalculationOutput {
  cashEarningsAmount: number;
  grossAmount: number;
  totalDeduction: number;
  netAmount: number;
  taxableGross: number;
  pph21Amount: number;
  taxRefundAmount: number;
  terCategory: string | null;
  terRate: number | null;
  bpjsBaseWage: number;
  lines: CalculatedPayslipLine[];
  snapshot: Record<string, unknown>;
}

export const AUTO_SYSTEM_COMPONENT_CATEGORIES = new Set<string>([
  "BASE",
  "EMPLOYER_BENEFIT",
  "EMPLOYEE_CONTRIBUTION",
  "TAX",
]);

const STATUTORY_COMPONENT_CODES = new Set([
  "BASE_SALARY",
  "WAGE_HOURLY",
  "POT_PPH21",
  "PPH_21",
  "PPH21",
  "DED_PPH21",
  "ALW_TAX",
  "TAX_REFUND",
  "DED_BPJS_KES",
  "DED_BPJS_TK",
  "POT_BPJS_KES",
  "POT_BPJS_JHT",
  "POT_BPJS_JP",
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

function getPeriodBounds(year: number, month: number) {
  const periodStart = new Date(Date.UTC(year, month - 1, 1));
  const periodEnd = new Date(Date.UTC(year, month, 0, 23, 59, 59, 999));
  return { periodStart, periodEnd };
}

function isEffectiveInPeriod(
  effectiveFrom: Date | string | null | undefined,
  effectiveTo: Date | string | null | undefined,
  periodStart: Date,
  periodEnd: Date,
): boolean {
  const start = effectiveFrom ? new Date(effectiveFrom) : null;
  const end = effectiveTo ? new Date(effectiveTo) : null;
  if (start && start > periodEnd) return false;
  if (end && end < periodStart) return false;
  return true;
}

/**
 * Fallback khusus untuk slip lama (legacy) sebelum kolom `code` tersedia di PayslipLine.
 * Tidak boleh dipakai untuk slip baru yang sudah memiliki `code`.
 */
export function legacyIsPensionDeductionLine(line: { type: string; label: string }): boolean {
  if (line.type !== "DEDUCTION") return false;
  const lower = line.label.toLowerCase();
  if (lower.includes("yayasan")) return false;
  return lower.includes("jht") || lower.includes("jp") || lower.includes("pensiun");
}

function legacyIsPph21Line(line: { type: string; label: string }): boolean {
  if (line.type !== "DEDUCTION") return false;
  const lower = line.label.toLowerCase();
  return lower.includes("pph 21") || lower.includes("pph21");
}

function resolveActiveStatutoryRate(
  rates: StatutoryRateInput[],
  program: StatutoryProgram,
  party: StatutoryParty,
  periodStart: Date,
  periodEnd: Date,
  riskClass?: JkkRiskClass,
): { id: string | null; rate: number; wageCap: number | null; effectiveFrom: string } | null {
  const candidates = rates
    .filter((r) => {
      if (r.program !== program || r.party !== party) return false;
      if (program === "JKK" && riskClass && r.riskClass !== riskClass) return false;
      return isEffectiveInPeriod(r.effectiveFrom, r.effectiveTo, periodStart, periodEnd);
    })
    .sort((a, b) => b.effectiveFrom.getTime() - a.effectiveFrom.getTime());

  const best = candidates[0];
  if (!best) return null;

  return {
    id: best.id ?? null,
    rate: Number(best.rate),
    wageCap: best.wageCap !== null && best.wageCap !== undefined ? Number(best.wageCap) : null,
    effectiveFrom: best.effectiveFrom.toISOString().slice(0, 10),
  };
}

function computeBpjsContribution(
  baseWage: number,
  rateInfo: { rate: number; wageCap: number | null } | null,
): number {
  if (!rateInfo || baseWage <= 0) return 0;
  const cappedBase =
    rateInfo.wageCap !== null && rateInfo.wageCap > 0
      ? Math.min(baseWage, rateInfo.wageCap)
      : baseWage;
  return Math.round(cappedBase * rateInfo.rate);
}

/**
 * Mesin kalkulasi murni (aman dijalankan di server maupun browser untuk simulasi real-time).
 */
export function calculateEmployeePayslipPure(params: {
  year: number;
  month: number;
  periodKind?: "REGULAR" | "THR" | string;
  employee: PayslipEmployeeInput;
  masterComponents: MasterSalaryComponentInput[];
  statutoryRates: StatutoryRateInput[];
  jkkRiskClass: JkkRiskClass;
  pastPayslips?: PastPayslipInput[];
  sameMonthPayslips?: PastPayslipInput[];
  institutionSnapshot?: PayslipInstitutionSnapshotInput;
  bankAccountMasked?: string;
}): PayslipCalculationOutput {
  const {
    year,
    month,
    periodKind = "REGULAR",
    employee,
    masterComponents,
    statutoryRates,
    jkkRiskClass,
    pastPayslips = [],
    sameMonthPayslips = [],
    institutionSnapshot,
    bankAccountMasked = "-",
  } = params;

  const isThrPeriod = periodKind === "THR";
  const { periodStart, periodEnd } = getPeriodBounds(year, month);
  const lines: CalculatedPayslipLine[] = [];

  // 1. Pendapatan Utama (Gaji Pokok / Upah Jam Kerja — tidak diulang pada periode THR terpisah)
  let baseForCalculation = 0;
  if (!isThrPeriod) {
    if (employee.wageType === "HOURLY") {
      const hourlyPay =
        employee.hourlyPayOverride !== undefined
          ? employee.hourlyPayOverride
          : Math.round(employee.totalHours * employee.hourlyRate);
      baseForCalculation = hourlyPay;
      if (hourlyPay > 0) {
        lines.push({
          componentId: null,
          code: "WAGE_HOURLY",
          label: `Upah Jam Kerja (${employee.totalHours} jam × Rp ${employee.hourlyRate.toLocaleString("id-ID")})`,
          type: "EARNING",
          section: "EARNING",
          sortOrder: 10,
          isPinned: true,
          taxTreatment: "TAXABLE_CASH",
          amount: hourlyPay,
        });
      }
    } else {
      baseForCalculation = Math.round(employee.baseSalary);
      const baseComp = masterComponents.find(
        (c) => c.code === "BASE_SALARY" || c.slotCode === "BASE_SALARY",
      );
      if (baseForCalculation > 0) {
        lines.push({
          componentId: baseComp?.id ?? null,
          code: "BASE_SALARY",
          label: "Gaji Pokok",
          type: "EARNING",
          section: "EARNING",
          sortOrder: 10,
          isPinned: true,
          taxTreatment: "TAXABLE_CASH",
          amount: baseForCalculation,
        });
      }
    }
  }

  // 2. Komponen Tunjangan & Potongan Dinamis (filter masa berlaku effectiveFrom/effectiveTo)
  const activeOverrides = new Map<string, EmployeeSalaryComponentInput>();
  for (const sc of employee.salaryComponents) {
    if (!isEffectiveInPeriod(sc.effectiveFrom, sc.effectiveTo, periodStart, periodEnd)) {
      continue;
    }
    const prev = activeOverrides.get(sc.componentId);
    if (!prev || sc.effectiveFrom > prev.effectiveFrom) {
      activeOverrides.set(sc.componentId, sc);
    }
  }

  const gradeDefaultsMap = new Map<string, GradeAllowanceDefaultInput>();
  for (const gd of employee.gradeDefaults ?? []) {
    gradeDefaultsMap.set(gd.componentId, gd);
  }

  let bpjsAllowanceBase = 0;

  for (const comp of masterComponents) {
    if (comp.isSystem || STATUTORY_COMPONENT_CODES.has(comp.code)) {
      continue;
    }
    if (comp.category && AUTO_SYSTEM_COMPONENT_CATEGORIES.has(comp.category)) {
      continue;
    }
    if (isThrPeriod && comp.code !== "ALW_THR" && !comp.code.includes("THR")) {
      continue;
    }

    const periodManualVal = employee.periodManualAmounts?.[comp.id];
    const override = activeOverrides.get(comp.id);
    const gradeDefault = gradeDefaultsMap.get(comp.id);

    if (
      employee.wageType === "HOURLY" &&
      comp.calcType !== "MANUAL" &&
      !override &&
      periodManualVal === undefined
    ) {
      continue;
    }

    let amount = 0;

    if (periodManualVal !== undefined) {
      amount = Math.max(0, Math.round(periodManualVal));
    } else if (comp.calcType === "DAILY_ATTENDANCE") {
      // Hitung Daily Rate dengan prioritas: Penyesuaian Pegawai -> Default Grade -> Default Global
      let dailyRate = 0;
      if (override) {
        const val = Number(override.amount);
        dailyRate =
          override.valueType === "PERCENT" ? (val / 100) * baseForCalculation : val;
      } else if (gradeDefault) {
        const val = Number(gradeDefault.defaultAmount);
        dailyRate =
          gradeDefault.valueType === "PERCENT" ? (val / 100) * baseForCalculation : val;
      } else if (employee.wageType === "MONTHLY") {
        dailyRate = Number(comp.defaultValue || 0);
      }
      const workingDays = Math.max(0, Math.round(employee.effectiveWorkingDays ?? 0));
      amount = Math.round(dailyRate * workingDays);
    } else if (override) {
      const val = Number(override.amount);
      if (override.valueType === "PERCENT") {
        amount = Math.round((val / 100) * baseForCalculation);
      } else {
        amount = Math.round(val);
      }
    } else if (employee.wageType === "MONTHLY") {
      if (gradeDefault) {
        const val = Number(gradeDefault.defaultAmount);
        amount =
          gradeDefault.valueType === "PERCENT"
            ? Math.round((val / 100) * baseForCalculation)
            : Math.round(val);
      } else if (comp.calcType === "FIXED") {
        amount = Math.round(Number(comp.defaultValue || 0));
      } else if (comp.calcType === "PERCENT_OF_BASE") {
        amount = Math.round((Number(comp.defaultValue || 0) / 100) * baseForCalculation);
      }
    }

    if (amount > 0) {
      const lineCode = comp.slotCode || comp.code;
      const taxTreatment = comp.taxTreatment ?? "TAXABLE_CASH";
      lines.push({
        componentId: comp.id,
        code: lineCode,
        label: comp.name,
        type: comp.type,
        section: comp.type,
        sortOrder: comp.sortOrder ?? 100,
        isPinned: Boolean(comp.isPinned),
        taxTreatment,
        amount,
      });

      if (comp.type === "EARNING" && comp.inBpjsBase) {
        bpjsAllowanceBase += amount;
      }
    }
  }

  // Hitung Dasar Upah BPJS (U)
  const bpjsBaseWage = baseForCalculation + bpjsAllowanceBase;

  // 3. Iuran BPJS Berversi (hanya jika appliesBpjs === true)
  let employerKes = 0;
  let employerJkk = 0;
  let employerJkm = 0;
  let employerJht = 0;
  let employerJp = 0;
  let employeeKes = 0;
  let employeeJht = 0;
  let employeeJp = 0;
  const statutoryRatesUsed: Array<{
    id: string | null;
    program: StatutoryProgram;
    party: StatutoryParty;
    riskClass: JkkRiskClass | null;
    rate: number;
    wageCap: number | null;
    effectiveFrom: string;
  }> = [];

  if (!isThrPeriod && employee.appliesBpjs && bpjsBaseWage > 0) {
    const compBySlot = new Map<string, MasterSalaryComponentInput>();
    for (const c of masterComponents) {
      if (c.slotCode) compBySlot.set(c.slotCode, c);
      compBySlot.set(c.code, c);
    }

    const kesErRate = resolveActiveStatutoryRate(
      statutoryRates,
      "BPJS_KES",
      "EMPLOYER",
      periodStart,
      periodEnd,
    );
    const kesEeRate = resolveActiveStatutoryRate(
      statutoryRates,
      "BPJS_KES",
      "EMPLOYEE",
      periodStart,
      periodEnd,
    );
    const jhtErRate = resolveActiveStatutoryRate(
      statutoryRates,
      "JHT",
      "EMPLOYER",
      periodStart,
      periodEnd,
    );
    const jhtEeRate = resolveActiveStatutoryRate(
      statutoryRates,
      "JHT",
      "EMPLOYEE",
      periodStart,
      periodEnd,
    );
    const jpErRate = resolveActiveStatutoryRate(
      statutoryRates,
      "JP",
      "EMPLOYER",
      periodStart,
      periodEnd,
    );
    const jpEeRate = resolveActiveStatutoryRate(
      statutoryRates,
      "JP",
      "EMPLOYEE",
      periodStart,
      periodEnd,
    );
    const jkkErRate = resolveActiveStatutoryRate(
      statutoryRates,
      "JKK",
      "EMPLOYER",
      periodStart,
      periodEnd,
      jkkRiskClass,
    );
    const jkmErRate = resolveActiveStatutoryRate(
      statutoryRates,
      "JKM",
      "EMPLOYER",
      periodStart,
      periodEnd,
    );

    const missingPrograms: string[] = [];
    if (!kesErRate) missingPrograms.push("BPJS_KES (EMPLOYER)");
    if (!kesEeRate) missingPrograms.push("BPJS_KES (EMPLOYEE)");
    if (!jhtErRate) missingPrograms.push("JHT (EMPLOYER)");
    if (!jhtEeRate) missingPrograms.push("JHT (EMPLOYEE)");
    if (!jpErRate) missingPrograms.push("JP (EMPLOYER)");
    if (!jpEeRate) missingPrograms.push("JP (EMPLOYEE)");
    if (!jkkErRate) missingPrograms.push(`JKK (EMPLOYER - ${jkkRiskClass})`);
    if (!jkmErRate) missingPrograms.push("JKM (EMPLOYER)");

    if (missingPrograms.length > 0) {
      throw new Error(
        `Tarif BPJS aktif tidak lengkap untuk periode ${year}-${String(month).padStart(2, "0")}: ${missingPrograms.join(", ")}. Lengkapi tarif regulasi sebelum menjalankan kalkulasi.`,
      );
    }

    statutoryRatesUsed.push(
      { program: "BPJS_KES", party: "EMPLOYER", riskClass: null, ...kesErRate! },
      { program: "BPJS_KES", party: "EMPLOYEE", riskClass: null, ...kesEeRate! },
      { program: "JHT", party: "EMPLOYER", riskClass: null, ...jhtErRate! },
      { program: "JHT", party: "EMPLOYEE", riskClass: null, ...jhtEeRate! },
      { program: "JP", party: "EMPLOYER", riskClass: null, ...jpErRate! },
      { program: "JP", party: "EMPLOYEE", riskClass: null, ...jpEeRate! },
      { program: "JKK", party: "EMPLOYER", riskClass: jkkRiskClass, ...jkkErRate! },
      { program: "JKM", party: "EMPLOYER", riskClass: null, ...jkmErRate! },
    );

    employerJkk = computeBpjsContribution(bpjsBaseWage, jkkErRate);
    employerJkm = computeBpjsContribution(bpjsBaseWage, jkmErRate);
    employerJht = computeBpjsContribution(bpjsBaseWage, jhtErRate);
    employerJp = computeBpjsContribution(bpjsBaseWage, jpErRate);
    employerKes = computeBpjsContribution(bpjsBaseWage, kesErRate);

    employeeJht = computeBpjsContribution(bpjsBaseWage, jhtEeRate);
    employeeJp = computeBpjsContribution(bpjsBaseWage, jpEeRate);
    employeeKes = computeBpjsContribution(bpjsBaseWage, kesEeRate);

    const employerPairs: Array<{
      earnCode: string;
      dedCode: string;
      earnLabel: string;
      dedLabel: string;
      earnOrder: number;
      dedOrder: number;
      taxTreatment: SalaryTaxTreatment;
      amount: number;
    }> = [
      {
        earnCode: "ER_JKK_EARN",
        dedCode: "ER_JKK_DED",
        earnLabel: "Tunjangan Premi JKK (Yayasan)",
        dedLabel: "Premi JKK (Yayasan)",
        earnOrder: 60,
        dedOrder: 210,
        taxTreatment: "TAXABLE_NATURA",
        amount: employerJkk,
      },
      {
        earnCode: "ER_JKM_EARN",
        dedCode: "ER_JKM_DED",
        earnLabel: "Tunjangan Premi JKM (Yayasan)",
        dedLabel: "Premi JKM (Yayasan)",
        earnOrder: 70,
        dedOrder: 220,
        taxTreatment: "TAXABLE_NATURA",
        amount: employerJkm,
      },
      {
        earnCode: "ER_JHT_EARN",
        dedCode: "ER_JHT_DED",
        earnLabel: "Tunjangan Premi JHT (Yayasan)",
        dedLabel: "Premi JHT (Yayasan)",
        earnOrder: 80,
        dedOrder: 230,
        taxTreatment: "NON_TAXABLE",
        amount: employerJht,
      },
      {
        earnCode: "ER_JP_EARN",
        dedCode: "ER_JP_DED",
        earnLabel: "Tunjangan Premi JP (Yayasan)",
        dedLabel: "Premi JP (Yayasan)",
        earnOrder: 90,
        dedOrder: 240,
        taxTreatment: "NON_TAXABLE",
        amount: employerJp,
      },
      {
        earnCode: "ER_KES_EARN",
        dedCode: "ER_KES_DED",
        earnLabel: "Tunjangan BPJS Kes (Yayasan)",
        dedLabel: "Premi BPJS Kes (Yayasan)",
        earnOrder: 100,
        dedOrder: 250,
        taxTreatment: "TAXABLE_NATURA",
        amount: employerKes,
      },
    ];

    for (const pair of employerPairs) {
      if (pair.amount > 0) {
        lines.push({
          componentId: compBySlot.get(pair.earnCode)?.id ?? null,
          code: pair.earnCode,
          label: pair.earnLabel,
          type: "EARNING",
          section: "EARNING",
          sortOrder: pair.earnOrder,
          isPinned: true,
          taxTreatment: pair.taxTreatment,
          amount: pair.amount,
        });
        lines.push({
          componentId: compBySlot.get(pair.dedCode)?.id ?? null,
          code: pair.dedCode,
          label: pair.dedLabel,
          type: "DEDUCTION",
          section: "DEDUCTION",
          sortOrder: pair.dedOrder,
          isPinned: true,
          taxTreatment: "NON_TAXABLE",
          amount: pair.amount,
        });
      }
    }

    const employeeContributions: Array<{
      code: string;
      label: string;
      order: number;
      taxTreatment: SalaryTaxTreatment;
      amount: number;
    }> = [
      {
        code: "EE_JHT",
        label: "Premi JHT (Karyawan)",
        order: 260,
        taxTreatment: "PENSION_DEDUCTION",
        amount: employeeJht,
      },
      {
        code: "EE_JP",
        label: "Premi JP (Karyawan)",
        order: 270,
        taxTreatment: "PENSION_DEDUCTION",
        amount: employeeJp,
      },
      {
        code: "EE_KES",
        label: "Premi BPJS Kes (Karyawan)",
        order: 280,
        taxTreatment: "NON_TAXABLE",
        amount: employeeKes,
      },
    ];

    for (const ee of employeeContributions) {
      if (ee.amount > 0) {
        lines.push({
          componentId: compBySlot.get(ee.code)?.id ?? null,
          code: ee.code,
          label: ee.label,
          type: "DEDUCTION",
          section: "DEDUCTION",
          sortOrder: ee.order,
          isPinned: true,
          taxTreatment: ee.taxTreatment,
          amount: ee.amount,
        });
      }
    }
  }

  // 4. Penghasilan Tunai kena pajak sebelum pajak & Dasar Pengenaan Pajak (DPP)
  const taxableCashEarningsBeforeTax = lines
    .filter(
      (l) =>
        l.type === "EARNING" &&
        !l.code?.startsWith("ER_") &&
        l.taxTreatment !== "NON_TAXABLE",
    )
    .reduce((sum, l) => sum + l.amount, 0);

  // Hanya JKK, JKM, dan BPJS Kes Yayasan yang masuk DPP (JHT & JP Yayasan dikecualikan)
  const employerTaxableNatura = employerJkk + employerJkm + employerKes;
  const baseTaxableGross = taxableCashEarningsBeforeTax + employerTaxableNatura;
  let taxableGross = baseTaxableGross;

  // 5. Kalkulasi PPh 21
  const taxMethod = employee.taxMethod || "GROSS";
  let pph21 = 0;
  let taxRefundAmount = 0;
  let terCategory: string | null = null;
  let terRate: number | null = null;
  const isLastTaxPeriod = month === 12 || isEmployeeEndInPeriod(employee.endDate, year, month);
  let taxReconciliation: Record<string, unknown> | null = null;

  if (!isLastTaxPeriod) {
    let sameMonthTaxableGross = 0;
    let sameMonthPph21Paid = 0;
    for (const sm of sameMonthPayslips) {
      sameMonthTaxableGross += sm.taxableGross ? Number(sm.taxableGross) : Number(sm.grossAmount);
      if (sm.pph21Amount !== null && sm.pph21Amount !== undefined) {
        sameMonthPph21Paid += Number(sm.pph21Amount);
      } else {
        sameMonthPph21Paid += (sm.lines ?? [])
          .filter((l) => (l.code ? l.code === "PPH21" : legacyIsPph21Line(l)))
          .reduce((s, l) => s + Number(l.amount), 0);
      }
    }

    const combinedBaseTaxableGross = sameMonthTaxableGross + baseTaxableGross;

    if (taxMethod === "GROSS_UP") {
      // Hindari double gross-up atas ALW_TAX yang sudah ada di sameMonthTaxableGross
      const sameMonthBaseForGrossUp = Math.max(0, sameMonthTaxableGross - sameMonthPph21Paid);
      const monthlyGrossUp = calculateGrossUpTer(
        sameMonthBaseForGrossUp + baseTaxableGross,
        employee.ptkpStatus,
      );
      pph21 = Math.max(0, monthlyGrossUp.pph21 - sameMonthPph21Paid);
      terCategory = monthlyGrossUp.terCategory;
      terRate = monthlyGrossUp.terRate;
      taxableGross = baseTaxableGross + pph21;
    } else {
      const monthlyResult = calculateMonthlyPph21Ter(
        combinedBaseTaxableGross,
        employee.ptkpStatus,
      );
      pph21 = Math.max(0, monthlyResult.pph21 - sameMonthPph21Paid);
      terCategory = monthlyResult.terCategory;
      terRate = monthlyResult.terRate;
    }
  } else if (employee.requireManualTaxCalc) {
    pph21 = 0;
    terCategory = "MANUAL_REQUIRED";
    terRate = null;
    taxReconciliation = {
      mode: "MANUAL_REQUIRED",
      isLastTaxPeriod: true,
      initialPtkpStatus: employee.ptkpStatus,
      reason:
        employee.manualTaxReason ||
        "Kasus disetahunkan (wajib pajak subjektif mulai atau berhenti di tengah tahun) — hitung manual.",
    };
  } else {
    let pastTaxableGross = 0;
    let pastPph21Paid = 0;
    let pastPensionDeductions = 0;

    for (const p of [...pastPayslips, ...sameMonthPayslips]) {
      pastTaxableGross += p.taxableGross ? Number(p.taxableGross) : Number(p.grossAmount);
      if (p.pph21Amount !== null && p.pph21Amount !== undefined) {
        pastPph21Paid += Number(p.pph21Amount);
      } else {
        pastPph21Paid += p.lines
          .filter((l) => (l.code ? l.code === "PPH21" : legacyIsPph21Line(l)))
          .reduce((s, l) => s + Number(l.amount), 0);
      }

      pastPensionDeductions += p.lines
        .filter((l) =>
          l.code
            ? l.code === "EE_JHT" || l.code === "EE_JP"
            : legacyIsPensionDeductionLine(l),
        )
        .reduce((s, l) => s + Number(l.amount), 0);
    }

    const currentPensionDeductions = lines
      .filter((l) => l.code === "EE_JHT" || l.code === "EE_JP")
      .reduce((sum, l) => sum + l.amount, 0);

    // Hitung jumlah bulan kerja unik agar slip THR pada bulan yang sama tidak menggandakan monthsWorked
    const uniqueMonths = new Set<number>([month]);
    let legacySlipsWithoutMonth = 0;
    for (const p of [...pastPayslips, ...sameMonthPayslips]) {
      if (typeof p.month === "number" && p.month >= 1 && p.month <= 12) {
        uniqueMonths.add(p.month);
      } else {
        legacySlipsWithoutMonth += 1;
      }
    }
    const monthsWorked = Math.min(12, uniqueMonths.size + legacySlipsWithoutMonth);

    let annualResult: AnnualPph21Result;
    if (taxMethod === "GROSS_UP") {
      const grossUpAnnual = calculateGrossUpAnnualPasal17({
        baseAnnualTaxableGross: pastTaxableGross + baseTaxableGross,
        ptkp: employee.ptkpStatus,
        annualPensionDeductions: pastPensionDeductions + currentPensionDeductions,
        monthsWorked,
        previousPph21Paid: pastPph21Paid,
      });
      annualResult = grossUpAnnual;
      taxableGross = baseTaxableGross + grossUpAnnual.decemberTaxAllowance;
    } else {
      annualResult = calculateAnnualPph21Pasal17({
        annualTaxableGross: pastTaxableGross + baseTaxableGross,
        ptkp: employee.ptkpStatus,
        annualPensionDeductions: pastPensionDeductions + currentPensionDeductions,
        monthsWorked,
        previousPph21Paid: pastPph21Paid,
      });
    }

    const isOverpayment = annualResult.pph21December < 0;
    const isNettOverpayment = isOverpayment && taxMethod === "NETT";

    if (annualResult.pph21December > 0) {
      pph21 = annualResult.pph21December;
    } else if (isOverpayment && !isNettOverpayment) {
      pph21 = 0;
      taxRefundAmount = Math.abs(annualResult.pph21December);
    } else {
      pph21 = 0;
    }

    terCategory = "PASAL_17";
    terRate = null;
    taxReconciliation = {
      mode: "PASAL_17",
      isLastTaxPeriod: true,
      initialPtkpStatus: employee.ptkpStatus,
      monthsWorked,
      annualTaxableGross: annualResult.annualTaxableGross,
      annualBiayaJabatan: annualResult.annualBiayaJabatan,
      annualPensionDeductions: annualResult.annualPensionDeductions,
      annualNetIncome: annualResult.annualNetIncome,
      ptkpAmount: annualResult.ptkpAmount,
      pkp: annualResult.pkp,
      annualPph21Payable: annualResult.annualPph21Payable,
      previousPph21Paid: annualResult.previousPph21Paid,
      pph21Difference: annualResult.pph21December,
      ...(isNettOverpayment
        ? {
            requiresManualTaxCheck: true,
            manualTaxReason:
              "Lebih potong PPh 21 pada metode NETT membutuhkan konfirmasi/perhitungan manual.",
          }
        : {}),
    };
  }

  // Terapkan PPh 21 sesuai taxMethod
  const pphMaster = masterComponents.find((c) => c.slotCode === "PPH21" || c.code === "DED_PPH21");

  if (taxRefundAmount > 0) {
    lines.push({
      componentId: null,
      code: "TAX_REFUND",
      label: "Pengembalian Lebih Potong PPh 21",
      type: "EARNING",
      section: "EARNING",
      sortOrder: 59,
      isPinned: true,
      taxTreatment: "NON_TAXABLE",
      amount: taxRefundAmount,
    });
  }

  if (pph21 > 0) {
    const taxLabel = isLastTaxPeriod
      ? month === 12
        ? "PPh 21 (Pasal 17 Desember)"
        : "PPh 21 (Pasal 17 Masa Akhir)"
      : `PPh 21 (${(terCategory ?? "").replace("_", " ")} ${((terRate ?? 0) * 100).toFixed(2).replace(/\.00$/, "")}%)`;

    if (taxMethod === "GROSS") {
      lines.push({
        componentId: pphMaster?.id ?? null,
        code: "PPH21",
        label: taxLabel,
        type: "DEDUCTION",
        section: "DEDUCTION",
        sortOrder: 290,
        isPinned: true,
        taxTreatment: "NON_TAXABLE",
        amount: pph21,
      });
    } else if (taxMethod === "GROSS_UP") {
      lines.push({
        componentId: null,
        code: "ALW_TAX",
        label: "Tunjangan PPh 21",
        type: "EARNING",
        section: "EARNING",
        sortOrder: 58,
        isPinned: false,
        taxTreatment: "TAXABLE_CASH",
        amount: pph21,
      });
      lines.push({
        componentId: pphMaster?.id ?? null,
        code: "PPH21",
        label: taxLabel,
        type: "DEDUCTION",
        section: "DEDUCTION",
        sortOrder: 290,
        isPinned: true,
        taxTreatment: "NON_TAXABLE",
        amount: pph21,
      });
    }
    // NETT: PPh 21 tidak masuk baris potongan; dicatat di pph21Amount & catatan kaki
  }

  // Urutkan baris sesuai sortOrder
  lines.sort((a, b) => a.sortOrder - b.sortOrder);

  // 6. Total Akhir (TAX_REFUND tidak masuk cashEarningsAmount, tetap menambah grossAmount dan netAmount)
  const cashEarningsAmount = lines
    .filter((l) => l.type === "EARNING" && !l.code?.startsWith("ER_") && l.code !== "TAX_REFUND")
    .reduce((sum, l) => sum + l.amount, 0);

  const grossAmount = lines
    .filter((l) => l.type === "EARNING")
    .reduce((sum, l) => sum + l.amount, 0);

  const totalDeduction = lines
    .filter((l) => l.type === "DEDUCTION")
    .reduce((sum, l) => sum + l.amount, 0);

  const netAmount = Math.max(0, grossAmount - totalDeduction);

  const snapshot: Record<string, unknown> = {
    version: 2,
    employee: {
      fullName: employee.fullName,
      employeeNo: employee.employeeNo,
      positionTitle: employee.positionTitle,
      departmentName: employee.departmentName,
      gradeCode: employee.gradeCode,
      gradeName: employee.gradeName,
      employmentType: employee.employmentTypeName,
      ptkpStatus: employee.ptkpStatus,
      taxMethod,
      joinDate: employee.joinDate ? employee.joinDate.toISOString().slice(0, 10) : null,
      bankName: employee.bankName || null,
      bankAccountMasked,
    },
    institution: institutionSnapshot ?? null,
    calculationMeta: {
      appliesBpjs: employee.appliesBpjs,
      jkkRiskClass,
      bpjsBaseWage,
      isLastTaxPeriod,
      initialPtkpStatus: employee.ptkpStatus,
      requireManualTaxCalc: Boolean(employee.requireManualTaxCalc),
      effectiveWorkingDays: employee.effectiveWorkingDays ?? null,
    },
    statutoryRatesUsed,
    componentsUsed: lines.map((l) => ({
      componentId: l.componentId,
      code: l.code,
      label: l.label,
      type: l.type,
      amount: l.amount,
    })),
    ...(taxReconciliation ? { taxReconciliation } : {}),
  };

  return {
    cashEarningsAmount,
    grossAmount,
    totalDeduction,
    netAmount,
    taxableGross,
    pph21Amount: pph21,
    taxRefundAmount,
    terCategory,
    terRate,
    bpjsBaseWage,
    lines,
    snapshot,
  };
}
