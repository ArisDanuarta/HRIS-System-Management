import { prisma } from "@pspk/db";
import { AuthContext, assertCan } from "@pspk/rbac";
import { decryptField } from "@pspk/shared";
import { getPayrollSettings } from "./payroll-settings.queries";

export interface MyPayslipsFilter {
  year?: number;
  kind?: string;
}

export interface MyPayslipListItem {
  id: string;
  periodId: string;
  year: number;
  month: number;
  kind: "REGULAR" | "THR";
  grossAmount: number;
  cashEarningsAmount: number | null;
  totalDeduction: number;
  netAmount: number;
  status: string;
  wageType: string;
  totalHours: number | null;
  hourlyRate: number | null;
  publishedAt: string | null;
}

export interface MyPayslipsSummary {
  payslips: MyPayslipListItem[];
  latestPayslip: MyPayslipListItem | null;
  ytdTotalNet: number;
  totalCount: number;
  availableYears: number[];
}

export interface MyPayslipDetail {
  id: string;
  periodId: string;
  year: number;
  month: number;
  kind: "REGULAR" | "THR";
  status: string;
  publishedAt: string | null;
  grossAmount: number;
  cashEarningsAmount: number | null;
  totalDeduction: number;
  netAmount: number;
  taxableGross?: number | null;
  pph21Amount?: number | null;
  terCategory?: string | null;
  terRate?: number | null;
  wageType: string;
  totalHours: number | null;
  originalTotalHours?: number | null;
  hoursAdjusted?: boolean;
  hoursAdjustmentNote?: string | null;
  timesheetSource?: "SPREADSHEET" | "ENTRY" | null;
  timesheetDailySummaries?: {
    workDate: string;
    durationMinutes: number;
    projectTag: string | null;
    description: string;
  }[];
  hourlyRate: number | null;
  snapshot?: Record<string, unknown> | null;
  employee: {
    id: string;
    employeeNo: string;
    fullName: string;
    nickname: string | null;
    workEmail: string | null;
    departmentName: string;
    positionTitle: string;
    gradeLabel: string | null;
    employmentStatus: string | null;
    joinDate: string | null;
    bankName: string | null;
    bankAccountMasked: string;
    contractType: string | null;
    ptkpStatus?: string | null;
    taxMethod?: string | null;
  };
  lines: {
    id: string;
    code?: string | null;
    label: string;
    type: "EARNING" | "DEDUCTION";
    amount: number;
  }[];
  earnings: {
    id: string;
    label: string;
    amount: number;
  }[];
  deductions: {
    id: string;
    label: string;
    amount: number;
  }[];
  institutionSettings?: {
    institutionName: string;
    subHeader: string;
    addressLine: string | null;
    logoUrl: string | null;
    headerBannerUrl: string | null;
    borderStyle: string;
    disclaimerText: string;
    senderBankName: string;
    senderAccountMasked: string;
    senderAccountName: string;
    authorizedSignerName: string | null;
    authorizedSignerTitle: string | null;
    signatureUrl: string | null;
    stampUrl: string | null;
    showBankInfo?: boolean;
    bpjsFootnoteText?: string | null;
    nettTaxFootnoteText?: string | null;
  };
}

/**
 * Mengambil daftar seluruh slip gaji milik staf yang berstatus PUBLISHED atau LOCKED
 */
export async function getMyPayslips(
  ctx: AuthContext,
  filter?: MyPayslipsFilter,
): Promise<MyPayslipsSummary> {
  assertCan(ctx, "hris.payslip.read:own", { ownerEmployeeId: ctx.employeeId });

  if (!ctx.employeeId) {
    throw new Error("Profil karyawan tidak ditemukan untuk akun ini.");
  }

  const employeeId = ctx.employeeId;
  const currentYear = new Date().getFullYear();

  // Ambil seluruh slip gaji terbit milik user (dioptimasi menggunakan indeks komposit employeeId + status)
  const allPublishedPayslips = await prisma.payslip.findMany({
    where: {
      employeeId,
      status: { in: ["PUBLISHED", "LOCKED"] },
    },
    include: {
      period: true,
    },
    orderBy: [{ period: { year: "desc" } }, { period: { month: "desc" } }, { createdAt: "desc" }],
  });

  // Ekstrak daftar tahun unik untuk opsi filter dropdown
  const yearSet = new Set<number>();
  allPublishedPayslips.forEach((p) => yearSet.add(p.period.year));
  if (!yearSet.has(currentYear)) {
    yearSet.add(currentYear);
  }
  const availableYears = Array.from(yearSet).sort((a, b) => b - a);

  // Filter in-memory langsung dari dataset allPublishedPayslips untuk menghindari kueri database sekuensial ganda
  const filteredPayslips = allPublishedPayslips.filter((p) => {
    if (filter?.year && filter.year > 0 && p.period.year !== filter.year) {
      return false;
    }
    if (filter?.kind && filter.kind !== "ALL" && p.period.kind !== filter.kind) {
      return false;
    }
    return true;
  });

  const formattedPayslips: MyPayslipListItem[] = filteredPayslips.map((p) => ({
    id: p.id,
    periodId: p.periodId,
    year: p.period.year,
    month: p.period.month,
    kind: p.period.kind,
    grossAmount: Number(p.grossAmount),
    cashEarningsAmount: p.cashEarningsAmount ? Number(p.cashEarningsAmount) : null,
    totalDeduction: Number(p.totalDeduction),
    netAmount: Number(p.netAmount),
    status: p.status,
    wageType: p.wageType,
    totalHours: p.totalHours ? Number(p.totalHours) : null,
    hourlyRate: p.hourlyRate ? Number(p.hourlyRate) : null,
    publishedAt: p.publishedAt ? p.publishedAt.toISOString() : null,
  }));

  // Hitung akumulasi YTD (Tahun Berjalan) dari seluruh slip published
  const ytdTotalNet = allPublishedPayslips
    .filter((p) => p.period.year === currentYear)
    .reduce((sum, curr) => sum + Number(curr.netAmount), 0);

  const latestPayslip = allPublishedPayslips[0]
    ? {
        id: allPublishedPayslips[0].id,
        periodId: allPublishedPayslips[0].periodId,
        year: allPublishedPayslips[0].period.year,
        month: allPublishedPayslips[0].period.month,
        kind: allPublishedPayslips[0].period.kind,
        grossAmount: Number(allPublishedPayslips[0].grossAmount),
        cashEarningsAmount: allPublishedPayslips[0].cashEarningsAmount
          ? Number(allPublishedPayslips[0].cashEarningsAmount)
          : null,
        totalDeduction: Number(allPublishedPayslips[0].totalDeduction),
        netAmount: Number(allPublishedPayslips[0].netAmount),
        status: allPublishedPayslips[0].status,
        wageType: allPublishedPayslips[0].wageType,
        totalHours: allPublishedPayslips[0].totalHours
          ? Number(allPublishedPayslips[0].totalHours)
          : null,
        hourlyRate: allPublishedPayslips[0].hourlyRate
          ? Number(allPublishedPayslips[0].hourlyRate)
          : null,
        publishedAt: allPublishedPayslips[0].publishedAt
          ? allPublishedPayslips[0].publishedAt.toISOString()
          : null,
      }
    : null;

  return {
    payslips: formattedPayslips,
    latestPayslip,
    ytdTotalNet,
    totalCount: allPublishedPayslips.length,
    availableYears,
  };
}

/**
 * Mengambil rincian lengkap satu slip gaji milik staf (termasuk item pendapatan & potongan)
 */
export async function getMyPayslipDetail(
  ctx: AuthContext,
  payslipId: string,
): Promise<MyPayslipDetail | null> {
  assertCan(ctx, "hris.payslip.read:own", { ownerEmployeeId: ctx.employeeId });

  if (!ctx.employeeId) {
    throw new Error("Profil karyawan tidak ditemukan untuk akun ini.");
  }

  const p = await prisma.payslip.findFirst({
    where: {
      id: payslipId,
      employeeId: ctx.employeeId,
      status: { in: ["PUBLISHED", "LOCKED"] },
    },
    include: {
      period: true,
      employee: {
        select: {
          id: true,
          employeeNo: true,
          fullName: true,
          nickname: true,
          workEmail: true,
          bankName: true,
          bankAccountEnc: true,
          ptkpStatus: true,
          taxMethod: true,
          joinDate: true,
          currentDepartment: { select: { id: true, name: true } },
          currentPosition: {
            select: {
              id: true,
              title: true,
              grade: { select: { code: true, name: true } },
            },
          },
          gradeOverride: { select: { code: true, name: true } },
          contracts: {
            where: { status: "ACTIVE" },
            take: 1,
            select: {
              type: true,
              employmentTypeMaster: { select: { name: true } },
            },
          },
        },
      },
      lines: {
        orderBy: [{ sortOrder: "asc" }, { type: "asc" }, { amount: "desc" }],
      },
    },
  });

  if (!p) return null;

  const setting = await getPayrollSettings().catch(() => null);

  let timesheetSource: "SPREADSHEET" | "ENTRY" | null = null;
  let timesheetDailySummaries: MyPayslipDetail["timesheetDailySummaries"] = [];

  const hasCalculatedHours = Number(p.totalHours ?? 0) > 0;
  if (
    p.wageType === "HOURLY" &&
    p.period.kind === "REGULAR" &&
    (p.timesheetSubmissionId || hasCalculatedHours)
  ) {
    const linkedTs = await prisma.timesheetSubmission.findFirst({
      where: p.timesheetSubmissionId
        ? { id: p.timesheetSubmissionId }
        : {
            employeeId: p.employeeId,
            periodYear: p.period.year,
            periodMonth: p.period.month,
            status: "APPROVED",
          },
      orderBy: [{ submittedAt: "desc" }],
      select: {
        source: true,
        entries: {
          select: {
            workDate: true,
            durationMinutes: true,
            projectTag: true,
            description: true,
          },
          orderBy: [{ workDate: "asc" }, { startMinute: "asc" }],
        },
      },
    });
    if (linkedTs) {
      timesheetSource = linkedTs.source;
      timesheetDailySummaries = linkedTs.entries.map((e) => ({
        workDate: e.workDate.toISOString().slice(0, 10),
        durationMinutes: e.durationMinutes,
        projectTag: e.projectTag,
        description: e.description,
      }));
    }
  }

  // Masking nomor rekening: tampilkan hanya 4 digit terakhir
  let bankAccountMasked = "-";
  if (p.employee.bankAccountEnc) {
    try {
      const decrypted = decryptField(p.employee.bankAccountEnc);
      if (decrypted.length > 4) {
        bankAccountMasked = `•••• ${decrypted.slice(-4)}`;
      } else {
        bankAccountMasked = decrypted;
      }
    } catch {
      bankAccountMasked = "[Tersimpan Terenkripsi]";
    }
  }

  const earnings = p.lines
    .filter((l) => l.type === "EARNING")
    .map((l) => ({
      id: l.id,
      label: l.label,
      amount: Number(l.amount),
    }));

  const deductions = p.lines
    .filter((l) => l.type === "DEDUCTION")
    .map((l) => ({
      id: l.id,
      label: l.label,
      amount: Number(l.amount),
    }));

  const gradeCode = p.employee.gradeOverride?.code ?? p.employee.currentPosition?.grade?.code ?? null;
  const gradeName = p.employee.gradeOverride?.name ?? p.employee.currentPosition?.grade?.name ?? null;
  const gradeLabel =
    gradeCode && gradeName ? `${gradeCode} - ${gradeName}` : gradeName || gradeCode || null;

  return {
    id: p.id,
    periodId: p.periodId,
    year: p.period.year,
    month: p.period.month,
    kind: p.period.kind,
    status: p.status,
    publishedAt: p.publishedAt ? p.publishedAt.toISOString() : null,
    grossAmount: Number(p.grossAmount),
    cashEarningsAmount: p.cashEarningsAmount ? Number(p.cashEarningsAmount) : null,
    totalDeduction: Number(p.totalDeduction),
    netAmount: Number(p.netAmount),
    taxableGross: p.taxableGross ? Number(p.taxableGross) : null,
    pph21Amount: p.pph21Amount ? Number(p.pph21Amount) : null,
    terCategory: p.terCategory,
    terRate: p.terRate ? Number(p.terRate) : null,
    wageType: p.wageType,
    totalHours: p.totalHours ? Number(p.totalHours) : null,
    originalTotalHours: p.originalTotalHours ? Number(p.originalTotalHours) : null,
    hoursAdjusted: p.hoursAdjusted,
    hoursAdjustmentNote: p.hoursAdjustmentNote,
    timesheetSource,
    timesheetDailySummaries,
    hourlyRate: p.hourlyRate ? Number(p.hourlyRate) : null,
    snapshot:
      p.snapshot && typeof p.snapshot === "object" && !Array.isArray(p.snapshot)
        ? (p.snapshot as Record<string, unknown>)
        : null,
    employee: {
      id: p.employee.id,
      employeeNo: p.employee.employeeNo,
      fullName: p.employee.fullName,
      nickname: p.employee.nickname,
      workEmail: p.employee.workEmail,
      departmentName: p.employee.currentDepartment?.name || "Unit Riset / Staf",
      positionTitle: p.employee.currentPosition?.title || "Pegawai",
      gradeLabel,
      employmentStatus:
        p.employee.contracts[0]?.employmentTypeMaster?.name ||
        p.employee.contracts[0]?.type ||
        null,
      joinDate: p.employee.joinDate ? p.employee.joinDate.toISOString().slice(0, 10) : null,
      bankName: p.employee.bankName || "Bank Transfer",
      bankAccountMasked,
      contractType: p.employee.contracts[0]?.type || null,
      ptkpStatus: p.employee.ptkpStatus,
      taxMethod: p.employee.taxMethod,
    },
    lines: p.lines.map((l) => ({
      id: l.id,
      code: l.code,
      label: l.label,
      type: l.type,
      amount: Number(l.amount),
    })),
    earnings,
    deductions,
    institutionSettings: {
      institutionName: setting?.institutionName || "Pusat Studi Pendidikan & Kebijakan",
      subHeader: setting?.subHeader || "HR & Finance Division • Sistem Penggajian Elektronik",
      addressLine: setting?.addressLine || null,
      logoUrl: setting?.logoUrl || null,
      headerBannerUrl: setting?.headerBannerUrl || null,
      borderStyle: setting?.borderStyle || "NAVY_SOLID",
      disclaimerText:
        setting?.disclaimerText ||
        "Dokumen ini diterbitkan secara elektronik oleh Divisi SDM & Keuangan Pusat Studi Pendidikan dan Kebijakan (PSPK). Sah tanpa tanda tangan basah.",
      senderBankName: setting?.senderBankName || "Bank Central Asia (BCA)",
      senderAccountName: setting?.senderAccountName || "Pusat Studi Pendidikan dan Kebijakan",
      senderAccountMasked: setting?.senderAccountMasked || "-",
      authorizedSignerName: setting?.authorizedSignerName || null,
      authorizedSignerTitle: setting?.authorizedSignerTitle || null,
      signatureUrl: setting?.signatureUrl || null,
      stampUrl: setting?.stampUrl || null,
      showBankInfo: setting?.showBankInfo ?? true,
      bpjsFootnoteText: setting?.bpjsFootnoteText ?? null,
      nettTaxFootnoteText: setting?.nettTaxFootnoteText ?? null,
    },
  };
}
