import { decryptField } from "@pspk/shared";
import {
  calculateEmployeePayslipPure,
  type MasterSalaryComponentInput,
  type EmployeeSalaryComponentInput,
  type StatutoryRateInput,
  type PastPayslipInput,
  type PayslipEmployeeInput,
  type PayslipInstitutionSnapshotInput,
  type CalculatedPayslipLine,
  type GradeAllowanceDefaultInput,
  type PayslipCalculationOutput,
  legacyIsPensionDeductionLine,
  isEmployeeEndInPeriod,
} from "../../../lib/payroll/payslip-calculator-core";

export type {
  MasterSalaryComponentInput,
  EmployeeSalaryComponentInput,
  StatutoryRateInput,
  PastPayslipInput,
  PayslipEmployeeInput,
  PayslipInstitutionSnapshotInput,
  CalculatedPayslipLine,
  GradeAllowanceDefaultInput,
  PayslipCalculationOutput,
};
export { legacyIsPensionDeductionLine, isEmployeeEndInPeriod };

function maskBankAccount(bankAccountEnc: string | null): string {
  if (!bankAccountEnc) return "-";
  try {
    const decrypted = decryptField(bankAccountEnc);
    if (decrypted.length > 4) {
      return `•••• ${decrypted.slice(-4)}`;
    }
    return decrypted || "-";
  } catch {
    return "[Tersimpan Terenkripsi]";
  }
}

export function calculateEmployeePayslip(params: {
  year: number;
  month: number;
  periodKind?: "REGULAR" | "THR" | string;
  employee: PayslipEmployeeInput;
  masterComponents: MasterSalaryComponentInput[];
  statutoryRates: StatutoryRateInput[];
  jkkRiskClass: import("@pspk/db").JkkRiskClass;
  pastPayslips?: PastPayslipInput[];
  sameMonthPayslips?: PastPayslipInput[];
  institutionSnapshot?: PayslipInstitutionSnapshotInput;
}): PayslipCalculationOutput {
  return calculateEmployeePayslipPure({
    ...params,
    bankAccountMasked: maskBankAccount(params.employee.bankAccountEnc),
  });
}
