import {
  PayslipDocumentData,
  PayslipDocumentRow,
  PayslipDocumentTimesheetEntry,
} from "../components/payslip/payslip-document-types";
import { PAYSLIP_LABELS } from "../components/payslip/payslip-labels";

const MAX_EXTRA_ROWS_ON_PAGE_1 = 4;

const PINNED_EARNING_CODES = new Set([
  "BASE_SALARY",
  "WAGE_HOURLY",
  "ALW_POSITION",
  "ALW_COMMUNICATION",
  "ALW_DAILY",
  "ALW_OTHER",
  "TAX_REFUND",
  "ER_JKK_EARN",
  "ER_JKM_EARN",
  "ER_JHT_EARN",
  "ER_JP_EARN",
  "ER_KES_EARN",
]);

const PINNED_DEDUCTION_CODES = new Set([
  "ER_JKK_DED",
  "ER_JKM_DED",
  "ER_JHT_DED",
  "ER_JP_DED",
  "ER_KES_DED",
  "EE_JHT",
  "EE_JP",
  "EE_KES",
  "PPH21",
]);

export interface PayslipBuilderLineInput {
  id?: string;
  code?: string | null;
  label: string;
  type: "EARNING" | "DEDUCTION" | string;
  amount: number;
}

export interface PayslipBuilderInput {
  id: string;
  year: number;
  month: number;
  kind: "REGULAR" | "THR";
  status: string;
  publishedAt: string | null;
  grossAmount: number;
  cashEarningsAmount?: number | null;
  totalDeduction: number;
  netAmount: number;
  pph21Amount?: number | null;
  terCategory?: string | null;
  terRate?: number | null;
  wageType: string;
  totalHours?: number | null;
  hourlyRate?: number | null;
  hoursAdjusted?: boolean;
  hoursAdjustmentNote?: string | null;
  snapshot?: Record<string, unknown> | null;
  employee: {
    fullName: string;
    employeeNo: string;
    positionTitle: string;
    departmentName: string;
    gradeLabel?: string | null;
    employmentStatus?: string | null;
    ptkpStatus?: string | null;
    taxMethod?: string | null;
    joinDate?: string | null;
    bankName?: string | null;
    bankAccountMasked?: string;
  };
  lines: PayslipBuilderLineInput[];
  institutionSettings?: {
    institutionName: string;
    subHeader: string;
    addressLine: string | null;
    logoUrl: string | null;
    headerBannerUrl: string | null;
    borderStyle: string;
    disclaimerText: string;
    authorizedSignerName: string | null;
    authorizedSignerTitle: string | null;
    signatureUrl: string | null;
    stampUrl: string | null;
    showBankInfo?: boolean;
    bpjsFootnoteText?: string | null;
    nettTaxFootnoteText?: string | null;
  };
  timesheetDailySummaries?: PayslipDocumentTimesheetEntry[];
}

export function computeTenureLabel(
  joinDateStr: string | null | undefined,
  refYear: number,
  refMonth: number,
): string {
  if (!joinDateStr) return "-";
  const join = new Date(joinDateStr);
  if (isNaN(join.getTime())) return "-";

  const refDate = new Date(Date.UTC(refYear, refMonth, 0));
  if (refDate < join) return "0 tahun, 0 bulan";

  let months =
    (refDate.getUTCFullYear() - join.getUTCFullYear()) * 12 +
    (refDate.getUTCMonth() - join.getUTCMonth());
  if (refDate.getUTCDate() < join.getUTCDate()) {
    months = Math.max(0, months - 1);
  }

  const years = Math.floor(months / 12);
  const remMonths = months % 12;
  return `${years} tahun, ${remMonths} bulan`;
}

function mapLegacyLineToCode(line: PayslipBuilderLineInput): string | null {
  const lower = line.label.toLowerCase();
  if (line.type === "EARNING") {
    if (lower.includes("gaji pokok")) return "BASE_SALARY";
    if (lower.includes("upah jam kerja")) return "WAGE_HOURLY";
    if (lower.includes("tunjangan jabatan")) return "ALW_POSITION";
    if (lower.includes("tunjangan komunikasi")) return "ALW_COMMUNICATION";
    if (lower.includes("tunjangan harian")) return "ALW_DAILY";
    if (lower.includes("tunjangan pph 21")) return "ALW_TAX";
    return null;
  } else {
    if (lower.includes("pph 21") || lower.includes("pph21") || lower.includes("pph pasal 21")) {
      return "PPH21";
    }
    if (lower.includes("bpjs kes") || lower.includes("kesehatan")) return "EE_KES";
    if (lower.includes("jht") || lower.includes("ketenagakerjaan")) return "EE_JHT";
    if (lower.includes("jp") || lower.includes("pensiun")) return "EE_JP";
    return null;
  }
}

function resolveDocUrl(keyOrUrl: unknown): string | null {
  if (typeof keyOrUrl !== "string" || !keyOrUrl) return null;
  if (keyOrUrl.startsWith("/") || keyOrUrl.startsWith("http")) return keyOrUrl;
  return `/api/documents/${keyOrUrl}`;
}

export function buildPayslipDocumentData(input: PayslipBuilderInput): PayslipDocumentData {
  const snap =
    input.snapshot && typeof input.snapshot === "object" && !Array.isArray(input.snapshot)
      ? input.snapshot
      : null;

  const snapEmp =
    snap?.employee && typeof snap.employee === "object"
      ? (snap.employee as Record<string, unknown>)
      : null;
  const snapInst =
    snap?.institution && typeof snap.institution === "object"
      ? (snap.institution as Record<string, unknown>)
      : null;

  const isLegacy =
    !snap ||
    (input.lines.length > 0 && input.lines.every((l) => !l.code));

  const normalizedLines = input.lines.map((l) => ({
    ...l,
    resolvedCode: l.code || mapLegacyLineToCode(l),
  }));

  const earningLines = normalizedLines.filter((l) => l.type === "EARNING");
  const deductionLines = normalizedLines.filter((l) => l.type === "DEDUCTION");

  const sumByCode = (list: typeof normalizedLines, code: string) =>
    list
      .filter((l) => l.resolvedCode === code)
      .reduce((acc, l) => acc + Number(l.amount), 0);

  const isHourly = input.wageType === "HOURLY";
  const baseWageAmount = isHourly
    ? sumByCode(earningLines, "WAGE_HOURLY")
    : sumByCode(earningLines, "BASE_SALARY");

  const baseWageLabel = isHourly
    ? `Upah Jam Kerja${input.totalHours ? ` (${input.totalHours} jam)` : ""}`
    : "Gaji Pokok";

  const alwOtherPinned = sumByCode(earningLines, "ALW_OTHER");
  const extraEarnings = earningLines
    .filter((l) => !l.resolvedCode || !PINNED_EARNING_CODES.has(l.resolvedCode))
    .map<PayslipDocumentRow>((l) => ({
      code: l.resolvedCode || "CUSTOM_EARN",
      label: l.label,
      amount: Number(l.amount),
      isSubRow: true,
    }));

  const extraEarningsSum = extraEarnings.reduce((s, r) => s + (r.amount ?? 0), 0);
  const totalAlwOther = alwOtherPinned + extraEarningsSum;

  let visibleExtraEarnings = extraEarnings;
  let overflowEarnings: PayslipDocumentRow[] = [];
  if (extraEarnings.length > MAX_EXTRA_ROWS_ON_PAGE_1) {
    visibleExtraEarnings = [
      ...extraEarnings.slice(0, MAX_EXTRA_ROWS_ON_PAGE_1 - 1),
      {
        code: "OVERFLOW_EARNINGS",
        label: `Lainnya (${extraEarnings.length - (MAX_EXTRA_ROWS_ON_PAGE_1 - 1)} komponen — lihat lampiran)`,
        amount: extraEarnings
          .slice(MAX_EXTRA_ROWS_ON_PAGE_1 - 1)
          .reduce((s, r) => s + (r.amount ?? 0), 0),
        isSubRow: true,
      },
    ];
    overflowEarnings = extraEarnings.slice(MAX_EXTRA_ROWS_ON_PAGE_1 - 1);
  }

  const earningsRows: PayslipDocumentRow[] = [
    {
      code: isHourly ? "WAGE_HOURLY" : "BASE_SALARY",
      label: baseWageLabel,
      amount: baseWageAmount || null,
    },
    {
      code: "ALW_POSITION",
      label: "Tunjangan Jabatan",
      amount: sumByCode(earningLines, "ALW_POSITION") || null,
    },
    {
      code: "ALW_COMMUNICATION",
      label: "Tunjangan Komunikasi",
      amount: sumByCode(earningLines, "ALW_COMMUNICATION") || null,
    },
    {
      code: "ALW_DAILY",
      label: "Tunjangan Harian",
      amount: sumByCode(earningLines, "ALW_DAILY") || null,
    },
    {
      code: "ALW_OTHER",
      label: "Tunjangan Lainnya",
      amount: totalAlwOther || null,
    },
    ...(sumByCode(earningLines, "TAX_REFUND") > 0
      ? [
          {
            code: "TAX_REFUND",
            label: "Pengembalian Lebih Potong PPh 21",
            amount: sumByCode(earningLines, "TAX_REFUND"),
          },
        ]
      : []),
    ...visibleExtraEarnings,
    {
      code: "ER_JKK_EARN",
      label: "Tunjangan Premi JKK (Yayasan)",
      amount: sumByCode(earningLines, "ER_JKK_EARN") || null,
    },
    {
      code: "ER_JKM_EARN",
      label: "Tunjangan Premi JKM (Yayasan)",
      amount: sumByCode(earningLines, "ER_JKM_EARN") || null,
    },
    {
      code: "ER_JHT_EARN",
      label: "Tunjangan Premi JHT (Yayasan)",
      amount: sumByCode(earningLines, "ER_JHT_EARN") || null,
    },
    {
      code: "ER_JP_EARN",
      label: "Tunjangan Premi JP (Yayasan)",
      amount: sumByCode(earningLines, "ER_JP_EARN") || null,
    },
    {
      code: "ER_KES_EARN",
      label: "Tunjangan BPJS Kes (Yayasan)",
      amount: sumByCode(earningLines, "ER_KES_EARN") || null,
    },
  ];

  const taxMethod = String(snapEmp?.taxMethod || input.employee.taxMethod || "GROSS");
  const pph21LineAmount = sumByCode(deductionLines, "PPH21");

  const extraDeductions = deductionLines
    .filter((l) => !l.resolvedCode || !PINNED_DEDUCTION_CODES.has(l.resolvedCode))
    .map<PayslipDocumentRow>((l) => ({
      code: l.resolvedCode || "CUSTOM_DED",
      label: l.label,
      amount: Number(l.amount),
      isSubRow: false,
    }));

  let visibleExtraDeductions = extraDeductions;
  let overflowDeductions: PayslipDocumentRow[] = [];
  if (extraDeductions.length > MAX_EXTRA_ROWS_ON_PAGE_1) {
    visibleExtraDeductions = [
      ...extraDeductions.slice(0, MAX_EXTRA_ROWS_ON_PAGE_1 - 1),
      {
        code: "OVERFLOW_DEDUCTIONS",
        label: `Potongan Lainnya (${extraDeductions.length - (MAX_EXTRA_ROWS_ON_PAGE_1 - 1)} komponen — lihat lampiran)`,
        amount: extraDeductions
          .slice(MAX_EXTRA_ROWS_ON_PAGE_1 - 1)
          .reduce((s, r) => s + (r.amount ?? 0), 0),
      },
    ];
    overflowDeductions = extraDeductions.slice(MAX_EXTRA_ROWS_ON_PAGE_1 - 1);
  }

  const deductionRows: PayslipDocumentRow[] = [
    {
      code: "ER_JKK_DED",
      label: "Premi JKK (Yayasan)",
      amount: sumByCode(deductionLines, "ER_JKK_DED") || null,
    },
    {
      code: "ER_JKM_DED",
      label: "Premi JKM (Yayasan)",
      amount: sumByCode(deductionLines, "ER_JKM_DED") || null,
    },
    {
      code: "ER_JHT_DED",
      label: "Premi JHT (Yayasan)",
      amount: sumByCode(deductionLines, "ER_JHT_DED") || null,
    },
    {
      code: "ER_JP_DED",
      label: "Premi JP (Yayasan)",
      amount: sumByCode(deductionLines, "ER_JP_DED") || null,
    },
    {
      code: "ER_KES_DED",
      label: "Premi BPJS Kes (Yayasan)",
      amount: sumByCode(deductionLines, "ER_KES_DED") || null,
    },
    {
      code: "EE_JHT",
      label: "Premi JHT (Karyawan)",
      amount: sumByCode(deductionLines, "EE_JHT") || null,
    },
    {
      code: "EE_JP",
      label: "Premi JP (Karyawan)",
      amount: sumByCode(deductionLines, "EE_JP") || null,
    },
    {
      code: "EE_KES",
      label: "Premi BPJS Kes (Karyawan)",
      amount: sumByCode(deductionLines, "EE_KES") || null,
    },
    {
      code: "PPH21",
      label: "PPh 21",
      amount: taxMethod === "NETT" ? null : pph21LineAmount || null,
    },
    ...visibleExtraDeductions,
  ];

  const joinDate =
    (snapEmp?.joinDate as string | null | undefined) ?? input.employee.joinDate ?? null;

  const gradeCode = snapEmp?.gradeCode as string | null | undefined;
  const gradeName = snapEmp?.gradeName as string | null | undefined;
  const gradeLabel =
    gradeCode && gradeName
      ? `${gradeCode} - ${gradeName}`
      : gradeName || gradeCode || input.employee.gradeLabel || "-";

  const rawPtkp = String(snapEmp?.ptkpStatus || input.employee.ptkpStatus || "TK_0");
  const ptkpLabel = rawPtkp.replace("_", "/");

  const instSettings = input.institutionSettings;
  const logoUrl =
    resolveDocUrl(snapInst?.logoKey) ?? instSettings?.logoUrl ?? "/images/logo_pspk_horizontal.png";
  const headerBannerUrl =
    resolveDocUrl(snapInst?.headerBannerKey) ?? instSettings?.headerBannerUrl ?? null;
  const signatureUrl =
    resolveDocUrl(snapInst?.signatureKey) ?? instSettings?.signatureUrl ?? null;
  const stampUrl =
    resolveDocUrl(snapInst?.stampKey) ?? instSettings?.stampUrl ?? null;

  return {
    id: input.id,
    refCode: input.id.slice(0, 8).toUpperCase(),
    year: input.year,
    month: input.month,
    kind: input.kind,
    status: input.status,
    publishedAt: input.publishedAt,
    isLegacy,
    institution: {
      name:
        (snapInst?.institutionName as string | undefined) ||
        instSettings?.institutionName ||
        "Pusat Studi Pendidikan & Kebijakan",
      subHeader:
        (snapInst?.subHeader as string | undefined) ||
        instSettings?.subHeader ||
        "Divisi SDM & Keuangan",
      addressLine:
        (snapInst?.addressLine as string | null | undefined) ?? instSettings?.addressLine ?? null,
      logoUrl,
      headerBannerUrl,
      borderStyle:
        (snapInst?.borderStyle as string | undefined) ||
        instSettings?.borderStyle ||
        "NAVY_SOLID",
      disclaimerText:
        (snapInst?.disclaimerText as string | undefined) ||
        instSettings?.disclaimerText ||
        PAYSLIP_LABELS.defaultDisclaimer,
      authorizedSignerName:
        (snapInst?.authorizedSignerName as string | null | undefined) ??
        instSettings?.authorizedSignerName ??
        null,
      authorizedSignerTitle:
        (snapInst?.authorizedSignerTitle as string | null | undefined) ??
        instSettings?.authorizedSignerTitle ??
        null,
      signatureUrl,
      stampUrl,
      showBankInfo:
        snapInst?.showBankInfo !== undefined
          ? Boolean(snapInst.showBankInfo)
          : (instSettings?.showBankInfo ?? true),
      bpjsFootnoteText:
        (snapInst?.bpjsFootnoteText as string | null | undefined) ??
        instSettings?.bpjsFootnoteText ??
        null,
      nettTaxFootnoteText:
        (snapInst?.nettTaxFootnoteText as string | null | undefined) ??
        instSettings?.nettTaxFootnoteText ??
        null,
    },
    employee: {
      fullName: String(snapEmp?.fullName || input.employee.fullName),
      employeeNo: String(snapEmp?.employeeNo || input.employee.employeeNo),
      positionTitle: String(snapEmp?.positionTitle || input.employee.positionTitle),
      gradeLabel,
      departmentName: String(snapEmp?.departmentName || input.employee.departmentName),
      employmentStatus: String(
        snapEmp?.employmentType ||
          input.employee.employmentStatus ||
          (isHourly ? "PKWT Per Jam" : "Pegawai Tetap"),
      ),
      ptkpLabel,
      taxMethod,
      joinDate,
      tenureLabel: computeTenureLabel(joinDate, input.year, input.month),
      bankName: (snapEmp?.bankName as string | null | undefined) ?? input.employee.bankName ?? null,
      bankAccountMasked:
        (snapEmp?.bankAccountMasked as string | undefined) ??
        input.employee.bankAccountMasked ??
        "-",
    },
    wageType: input.wageType,
    totalHours: input.totalHours ?? null,
    hourlyRate: input.hourlyRate ?? null,
    hoursAdjusted: input.hoursAdjusted,
    hoursAdjustmentNote: input.hoursAdjustmentNote,
    earningsRows,
    deductionRows,
    overflowEarnings,
    overflowDeductions,
    grossAmount: input.grossAmount,
    cashEarningsAmount: input.cashEarningsAmount ?? null,
    totalDeduction: input.totalDeduction,
    netAmount: input.netAmount,
    pph21Amount: input.pph21Amount ?? null,
    terCategory: input.terCategory ?? null,
    terRate: input.terRate ?? null,
    timesheetDailySummaries: input.timesheetDailySummaries ?? [],
  };
}

/**
 * Builder data contoh netral untuk pratinjau pengaturan payroll (tidak menggunakan data pegawai nyata).
 */
export function buildSamplePayslipDocumentData(
  settings: PayslipBuilderInput["institutionSettings"],
): PayslipDocumentData {
  return buildPayslipDocumentData({
    id: "SAMPLE-2026-10",
    year: 2026,
    month: 10,
    kind: "REGULAR",
    status: "PUBLISHED",
    publishedAt: "2026-10-25T09:00:00.000Z",
    grossAmount: 6912000,
    cashEarningsAmount: 6400000,
    totalDeduction: 837000,
    netAmount: 6075000,
    pph21Amount: 125000,
    terCategory: "TER_A",
    terRate: 0.0175,
    wageType: "MONTHLY",
    snapshot: { version: 2 },
    employee: {
      fullName: "Nama Pegawai Contoh",
      employeeNo: "PSPK-000",
      positionTitle: "Staf Peneliti",
      departmentName: "Divisi Riset Kebijakan",
      gradeLabel: "G3 - Peneliti Muda",
      employmentStatus: "Pegawai Tetap (Permanent)",
      ptkpStatus: "TK_0",
      taxMethod: "GROSS",
      joinDate: "2024-01-15",
      bankName: "BCA",
      bankAccountMasked: "•••• 1234",
    },
    lines: [
      { code: "BASE_SALARY", label: "Gaji Pokok", type: "EARNING", amount: 5000000 },
      { code: "ALW_POSITION", label: "Tunjangan Jabatan", type: "EARNING", amount: 1000000 },
      { code: "ALW_COMMUNICATION", label: "Tunjangan Komunikasi", type: "EARNING", amount: 400000 },
      { code: "ER_JKK_EARN", label: "Tunjangan Premi JKK (Yayasan)", type: "EARNING", amount: 12000 },
      { code: "ER_JKM_EARN", label: "Tunjangan Premi JKM (Yayasan)", type: "EARNING", amount: 15000 },
      { code: "ER_JHT_EARN", label: "Tunjangan Premi JHT (Yayasan)", type: "EARNING", amount: 185000 },
      { code: "ER_JP_EARN", label: "Tunjangan Premi JP (Yayasan)", type: "EARNING", amount: 100000 },
      { code: "ER_KES_EARN", label: "Tunjangan BPJS Kes (Yayasan)", type: "EARNING", amount: 200000 },
      { code: "ER_JKK_DED", label: "Premi JKK (Yayasan)", type: "DEDUCTION", amount: 12000 },
      { code: "ER_JKM_DED", label: "Premi JKM (Yayasan)", type: "DEDUCTION", amount: 15000 },
      { code: "ER_JHT_DED", label: "Premi JHT (Yayasan)", type: "DEDUCTION", amount: 185000 },
      { code: "ER_JP_DED", label: "Premi JP (Yayasan)", type: "DEDUCTION", amount: 100000 },
      { code: "ER_KES_DED", label: "Premi BPJS Kes (Yayasan)", type: "DEDUCTION", amount: 200000 },
      { code: "EE_JHT", label: "Premi JHT (Karyawan)", type: "DEDUCTION", amount: 100000 },
      { code: "EE_JP", label: "Premi JP (Karyawan)", type: "DEDUCTION", amount: 50000 },
      { code: "EE_KES", label: "Premi BPJS Kes (Karyawan)", type: "DEDUCTION", amount: 50000 },
      { code: "PPH21", label: "PPh 21", type: "DEDUCTION", amount: 125000 },
    ],
    institutionSettings: settings,
  });
}
