export interface PayslipDocumentRow {
  code: string;
  label: string;
  amount: number | null; // null atau 0 ditampilkan sebagai "-"
  isSubRow?: boolean;
}

export interface PayslipDocumentTimesheetEntry {
  workDate: string;
  durationMinutes: number;
  projectTag: string | null;
  description: string;
}

export interface PayslipDocumentData {
  id: string;
  refCode: string;
  year: number;
  month: number;
  kind: "REGULAR" | "THR";
  status: string;
  publishedAt: string | null;
  isLegacy: boolean;

  institution: {
    name: string;
    subHeader: string;
    addressLine: string | null;
    logoUrl: string | null;
    headerBannerUrl: string | null;
    borderStyle: "NAVY_SOLID" | "NAVY_GOLD" | "DOUBLE_LINE" | "MINIMALIST" | string;
    disclaimerText: string;
    authorizedSignerName: string | null;
    authorizedSignerTitle: string | null;
    signatureUrl: string | null;
    stampUrl: string | null;
    showBankInfo: boolean;
    bpjsFootnoteText: string | null;
    nettTaxFootnoteText: string | null;
  };

  employee: {
    fullName: string;
    employeeNo: string;
    positionTitle: string;
    gradeLabel: string; // "-" jika kosong
    departmentName: string;
    employmentStatus: string;
    ptkpLabel: string; // format TK/0
    taxMethod: "GROSS" | "GROSS_UP" | "NETT" | string;
    joinDate: string | null;
    tenureLabel: string; // mis. "2 tahun, 3 bulan" atau "-"
    bankName: string | null;
    bankAccountMasked: string;
  };

  wageType: "MONTHLY" | "HOURLY" | string;
  totalHours: number | null;
  hourlyRate: number | null;
  hoursAdjusted?: boolean;
  hoursAdjustmentNote?: string | null;

  earningsRows: PayslipDocumentRow[];
  deductionRows: PayslipDocumentRow[];
  overflowEarnings: PayslipDocumentRow[];
  overflowDeductions: PayslipDocumentRow[];

  grossAmount: number;
  cashEarningsAmount: number | null;
  totalDeduction: number;
  netAmount: number;
  pph21Amount: number | null;
  terCategory: string | null;
  terRate: number | null;

  timesheetDailySummaries: PayslipDocumentTimesheetEntry[];
}
