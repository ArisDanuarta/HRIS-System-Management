import { JkkRiskClass, PayrollStatus, Prisma, PtkpStatus, prisma, writeAudit } from "@pspk/db";
import { decryptField, sanitizeCsvField } from "@pspk/shared";
import { getTimesheetValidationForPayroll } from "@/server/queries/timesheet.queries";
import {
  calculateEmployeePayslip,
  isEmployeeEndInPeriod,
  MasterSalaryComponentInput,
  PastPayslipInput,
  PayslipInstitutionSnapshotInput,
  StatutoryRateInput,
} from "./payroll/payslip-calculator";

function pickPeriodContract<
  T extends { status?: string; startDate?: Date | string; endDate?: Date | string | null },
>(contracts: T[], periodStart: Date, periodEnd: Date): T | undefined {
  const active = contracts.find((c) => c.status === "ACTIVE");
  if (active) return active;
  const overlapping = contracts.find((c) => {
    if (!c.startDate) return false;
    const start = new Date(c.startDate);
    const end = c.endDate ? new Date(c.endDate) : null;
    return start <= periodEnd && (!end || end >= periodStart);
  });
  return overlapping ?? contracts[0];
}

const FINAL_PAYROLL_STATUSES: PayrollStatus[] = ["APPROVED", "PUBLISHED", "LOCKED"];

const MONTH_NAMES_ID = [
  "Januari",
  "Februari",
  "Maret",
  "April",
  "Mei",
  "Juni",
  "Juli",
  "Agustus",
  "September",
  "Oktober",
  "November",
  "Desember",
];

async function assertPreviousPeriodsFinalized(year: number, month: number): Promise<void> {
  if (!prisma.payrollPeriod?.findMany || month <= 1) {
    return;
  }

  const unfinalized = await prisma.payrollPeriod.findMany({
    where: {
      year,
      month: { lt: month },
      status: { notIn: FINAL_PAYROLL_STATUSES },
    },
    select: {
      month: true,
      kind: true,
      status: true,
    },
    orderBy: [{ month: "asc" }],
  });

  if (unfinalized.length > 0) {
    const detailList = unfinalized
      .map((p) => {
        const monthLabel = MONTH_NAMES_ID[p.month - 1] ?? `Bulan ${p.month}`;
        return `${monthLabel} (${p.kind}: ${p.status})`;
      })
      .join(", ");
    throw new Error(
      `Kalkulasi masa pajak terakhir ditolak: periode bulan sebelumnya pada tahun ${year} belum final (${detailList}). Setujui atau publikasikan periode tersebut terlebih dahulu.`,
    );
  }
}

function maskSenderAccount(enc: string | null | undefined): string {
  if (!enc) return "-";
  try {
    const raw = decryptField(enc);
    return raw.length > 4 ? `•••• ${raw.slice(-4)}` : raw || "-";
  } catch {
    return "[Tersimpan Terenkripsi]";
  }
}

/**
 * Menghitung rentang tanggal cut-off presensi untuk suatu periode payroll.
 * Default tanggal cut-off PSPK adalah tanggal 20 (rentang: tgl 21 bulan sebelumnya s.d. tgl 20 bulan berjalan).
 */
export function resolveAttendanceCutoffBounds(
  year: number,
  month: number,
  cutoffDate?: Date | null,
): { cutoffStart: Date; cutoffEnd: Date } {
  const cutoffDay = cutoffDate ? cutoffDate.getUTCDate() : 20;
  const endYear = cutoffDate ? cutoffDate.getUTCFullYear() : year;
  const endMonthZeroIdx = cutoffDate ? cutoffDate.getUTCMonth() : month - 1;

  const cutoffEnd = new Date(Date.UTC(endYear, endMonthZeroIdx, cutoffDay, 23, 59, 59, 999));
  const prevMonthLastDay = new Date(Date.UTC(endYear, endMonthZeroIdx, 0)).getUTCDate();
  const startDay = Math.min(cutoffDay + 1, prevMonthLastDay);
  const cutoffStart = new Date(Date.UTC(endYear, endMonthZeroIdx - 1, startDay, 0, 0, 0, 0));

  return { cutoffStart, cutoffEnd };
}

async function loadPayrollConfigContext(): Promise<{
  masterComponents: MasterSalaryComponentInput[];
  statutoryRates: StatutoryRateInput[];
  jkkRiskClass: JkkRiskClass;
  institutionSnapshot: PayslipInstitutionSnapshotInput | undefined;
}> {
  const masterComponents = (await prisma.salaryComponent.findMany({
    where: { isActive: true },
  })) as MasterSalaryComponentInput[];

  const statutoryRates = prisma.statutoryRate?.findMany
    ? ((await prisma.statutoryRate.findMany()) as StatutoryRateInput[])
    : [];

  const setting = prisma.payrollSetting?.findFirst
    ? await prisma.payrollSetting.findFirst({ where: { isDefault: true } })
    : null;

  const jkkRiskClass: JkkRiskClass =
    (setting as { jkkRiskClass?: JkkRiskClass } | null)?.jkkRiskClass ?? "VERY_LOW";

  const institutionSnapshot: PayslipInstitutionSnapshotInput | undefined = setting
    ? {
        institutionName: setting.institutionName,
        subHeader: setting.subHeader,
        addressLine: setting.addressLine,
        logoKey: setting.logoKey,
        headerBannerKey: setting.headerBannerKey,
        borderStyle: setting.borderStyle,
        disclaimerText: setting.disclaimerText,
        senderBankName: setting.senderBankName,
        senderAccountMasked: maskSenderAccount(setting.senderBankAccountEnc),
        senderAccountName: setting.senderAccountName,
        authorizedSignerName: setting.authorizedSignerName,
        authorizedSignerTitle: setting.authorizedSignerTitle,
        signatureKey: setting.signatureKey,
        stampKey: setting.stampKey,
        showBankInfo:
          (setting as { showBankInfo?: boolean }).showBankInfo !== undefined
            ? Boolean((setting as { showBankInfo?: boolean }).showBankInfo)
            : true,
        jkkRiskClass,
        bpjsFootnoteText:
          (setting as { bpjsFootnoteText?: string | null }).bpjsFootnoteText ?? null,
        nettTaxFootnoteText:
          (setting as { nettTaxFootnoteText?: string | null }).nettTaxFootnoteText ?? null,
      }
    : undefined;

  return { masterComponents, statutoryRates, jkkRiskClass, institutionSnapshot };
}

export interface CalculatePayrollResult {
  totalProcessed: number;
  totalGross: number;
  totalDeduction: number;
  totalNet: number;
  skippedWithoutContract: string[];
  skippedManualTax: string[];
}

/**
 * Logika Kalkulasi Payroll Massal untuk Satu Periode
 */
export async function calculatePeriodPayroll(
  periodId: string,
  options?: { allowUnapprovedTimesheet?: boolean },
): Promise<CalculatePayrollResult> {
  const period = await prisma.payrollPeriod.findUnique({
    where: { id: periodId },
  });

  if (!period) {
    throw new Error("Periode penggajian tidak ditemukan.");
  }

  if (period.status === "PUBLISHED" || period.status === "LOCKED") {
    throw new Error(
      `Periode penggajian berstatus ${period.status} tidak dapat dihitung ulang. Kembalikan ke Draf terlebih dahulu jika perlu perubahan.`,
    );
  }

  const periodStart = new Date(Date.UTC(period.year, period.month - 1, 1));
  const periodEnd = new Date(Date.UTC(period.year, period.month, 0, 23, 59, 59, 999));

  // 1. Validasi Kelengkapan Timesheet Pegawai Per Jam (khusus Payroll Reguler)
  const periodKind = period.kind ?? "REGULAR";
  const timesheetValidation = await getTimesheetValidationForPayroll(
    period.year,
    period.month,
    periodKind,
  );
  if (!options?.allowUnapprovedTimesheet && !timesheetValidation.canProceed) {
    const missingList = timesheetValidation.blockers
      .filter((b) => b.reason === "MISSING_TIMESHEET")
      .map((b) => `${b.employeeName} (${b.employeeNo}) [Belum Mengumpulkan]`);

    const pendingList = timesheetValidation.blockers
      .filter((b) => b.reason === "PENDING_APPROVAL")
      .map(
        (b) =>
          `${b.employeeName} (${b.employeeNo}) [Menunggu Persetujuan: ${b.pendingReviewers.join(", ")}]`,
      );

    const details = [...missingList, ...pendingList].join("; ");
    throw new Error(
      `Kalkulasi penggajian ditangguhkan: terdapat ${timesheetValidation.blockers.length} pegawai per jam yang timesheet-nya belum disetujui atasan (${details}). Pastikan seluruh timesheet telah disetujui sebelum kalkulasi dijalankan.`,
    );
  }

  // 2. Ambil seluruh pegawai yang berhak diproses pada periode ini (ACTIVE, PROBATION, ON_LEAVE, serta berhenti pada bulan periode)
  const activeEmployees = await prisma.employee.findMany({
    where: {
      deletedAt: null,
      OR: [
        { status: { in: ["ACTIVE", "PROBATION", "ON_LEAVE"] } },
        {
          status: { in: ["RESIGNED", "TERMINATED"] },
          endDate: { gte: periodStart, lte: periodEnd },
        },
      ],
    },
    include: {
      contracts: {
        orderBy: { startDate: "desc" },
        take: 5,
        include: {
          employmentTypeMaster: {
            select: { name: true, appliesBpjs: true },
          },
        },
      },
      salaryComponents: {
        include: {
          component: true,
        },
      },
      currentDepartment: { select: { name: true } },
      currentPosition: {
        select: {
          title: true,
          grade: {
            select: {
              code: true,
              name: true,
              allowanceDefaults: {
                select: {
                  salaryComponentId: true,
                  valueType: true,
                  defaultAmount: true,
                },
              },
            },
          },
        },
      },
      gradeOverride: {
        select: {
          code: true,
          name: true,
          allowanceDefaults: {
            select: {
              salaryComponentId: true,
              valueType: true,
              defaultAmount: true,
            },
          },
        },
      },
    },
  });

  const hasLastTaxPeriodEmployees =
    period.month === 12 ||
    activeEmployees.some((emp) => isEmployeeEndInPeriod(emp.endDate, period.year, period.month));

  if (hasLastTaxPeriodEmployees) {
    await assertPreviousPeriodsFinalized(period.year, period.month);
  }

  // 3. Ambil master komponen, tarif BPJS berversi, dan pengaturan lembaga
  const { masterComponents, statutoryRates, jkkRiskClass, institutionSnapshot } =
    await loadPayrollConfigContext();

  const skippedWithoutContract: string[] = [];
  const skippedManualTax: string[] = [];
  let grandGross = 0;
  let grandDeduction = 0;
  let grandNet = 0;

  // Jalankan dalam Prisma Transaction
  await prisma.$transaction(async (tx) => {
    // Ambil data timesheet, hari kerja, & komponen manual yang mungkin sudah diinput HR sebelumnya pada periode ini
    const existingPayslips = await tx.payslip.findMany({
      where: { periodId: period.id },
      select: {
        employeeId: true,
        totalHours: true,
        originalTotalHours: true,
        hoursAdjusted: true,
        hoursAdjustmentNote: true,
        effectiveWorkingDays: true,
        originalWorkingDays: true,
        workingDaysAdjusted: true,
        workingDaysAdjustmentNote: true,
        hourlyRate: true,
        timesheetKey: true,
        timesheetSubmissionId: true,
        wageType: true,
        lines: {
          select: {
            componentId: true,
            amount: true,
          },
        },
      },
    });
    const existingTimesheetMap = new Map(existingPayslips.map((p) => [p.employeeId, p]));

    // Hitung jumlah hari hadir efektif pada rentang cut-off presensi (tgl 21 bln lalu s.d. tgl 20 bln berjalan)
    const { cutoffStart, cutoffEnd } = resolveAttendanceCutoffBounds(
      period.year,
      period.month,
      period.cutoffDate,
    );
    const holidaySet = new Set<string>();
    if (tx.holiday?.findMany) {
      const holidayRows =
        (await tx.holiday.findMany({
          where: {
            date: { gte: cutoffStart, lte: cutoffEnd },
          },
          select: { date: true },
        })) ?? [];
      for (const h of holidayRows) {
        holidaySet.add(h.date.toISOString().slice(0, 10));
      }
    }
    const attendanceCountMap = new Map<string, number>();
    if (tx.attendance?.findMany) {
      const attendanceRows =
        (await tx.attendance.findMany({
          where: {
            date: { gte: cutoffStart, lte: cutoffEnd },
            status: { in: ["PRESENT", "LATE", "WFH", "BUSINESS_TRIP"] },
          },
          select: { employeeId: true, date: true },
        })) ?? [];
      for (const row of attendanceRows) {
        const rowDateStr = row.date?.toISOString().slice(0, 10);
        if (rowDateStr && holidaySet.has(rowDateStr)) {
          continue;
        }
        attendanceCountMap.set(row.employeeId, (attendanceCountMap.get(row.employeeId) ?? 0) + 1);
      }
    }

    const manualComponentIds = new Set(
      masterComponents.filter((c) => c.calcType === "MANUAL" && !c.isSystem).map((c) => c.id),
    );

    // Ambil timesheet resmi berstatus APPROVED untuk bulan & tahun periode ini (urut terbaru)
    const approvedTimesheets = await tx.timesheetSubmission.findMany({
      where: {
        periodYear: period.year,
        periodMonth: period.month,
        status: "APPROVED",
      },
      orderBy: [{ submittedAt: "desc" }],
    });
    const approvedTimesheetMap = new Map<string, (typeof approvedTimesheets)[number]>();
    for (const ts of approvedTimesheets) {
      const existing = approvedTimesheetMap.get(ts.employeeId);
      if (!existing || (existing.source !== "ENTRY" && ts.source === "ENTRY")) {
        approvedTimesheetMap.set(ts.employeeId, ts);
      }
    }

    // Lepas tautan timesheet lama pada periode DRAFT ini sebelum menautkan ulang hasil kalkulasi terbaru
    await tx.timesheetSubmission.updateMany({
      where: { payrollPeriodId: period.id },
      data: { payrollPeriodId: null },
    });

    // Bersihkan slip lama pada periode ini
    await tx.payslip.deleteMany({
      where: {
        periodId: period.id,
      },
    });

    // Peta slip gaji final bulan sebelumnya jika menghitung periode Desember atau ada pegawai berhenti pada bulan periode
    const pastPayslipsByEmp = new Map<string, PastPayslipInput[]>();

    if (hasLastTaxPeriodEmployees) {
      const pastPayslips = await tx.payslip.findMany({
        where: {
          status: { in: FINAL_PAYROLL_STATUSES },
          period: {
            year: period.year,
            month: { lt: period.month },
            status: { in: FINAL_PAYROLL_STATUSES },
          },
        },
        select: {
          employeeId: true,
          taxableGross: true,
          grossAmount: true,
          pph21Amount: true,
          period: {
            select: {
              month: true,
              kind: true,
            },
          },
          lines: {
            select: {
              code: true,
              type: true,
              label: true,
              taxTreatment: true,
              amount: true,
            },
          },
        },
      });

      for (const p of pastPayslips) {
        const arr = pastPayslipsByEmp.get(p.employeeId) ?? [];
        arr.push({
          month: p.period?.month ?? null,
          kind: p.period?.kind ?? null,
          taxableGross: p.taxableGross,
          grossAmount: p.grossAmount,
          pph21Amount: p.pph21Amount,
          lines: p.lines,
        });
        pastPayslipsByEmp.set(p.employeeId, arr);
      }
    }

    // Ambil slip gaji final lain pada bulan & tahun yang sama (mis. REGULAR + THR dalam satu masa pajak)
    const sameMonthPayslipsByEmp = new Map<string, PastPayslipInput[]>();
    if (tx.payslip?.findMany) {
      const sameMonthRows =
        (await tx.payslip.findMany({
          where: {
            periodId: { not: period.id },
            status: { in: FINAL_PAYROLL_STATUSES },
            period: {
              year: period.year,
              month: period.month,
              status: { in: FINAL_PAYROLL_STATUSES },
            },
          },
          select: {
            employeeId: true,
            taxableGross: true,
            grossAmount: true,
            pph21Amount: true,
            period: {
              select: {
                month: true,
                kind: true,
              },
            },
            lines: {
              select: {
                code: true,
                type: true,
                label: true,
                taxTreatment: true,
                amount: true,
              },
            },
          },
        })) ?? [];

      for (const p of sameMonthRows) {
        if (!p.employeeId) continue;
        const arr = sameMonthPayslipsByEmp.get(p.employeeId) ?? [];
        arr.push({
          month: p.period?.month ?? null,
          kind: p.period?.kind ?? null,
          taxableGross: p.taxableGross,
          grossAmount: p.grossAmount,
          pph21Amount: p.pph21Amount,
          lines: p.lines,
        });
        sameMonthPayslipsByEmp.set(p.employeeId, arr);
      }
    }

    // Ambil atau inisialisasi data pajak tahunan (PTKP awal tahun & penanda hitung manual)
    const taxProfileMap = new Map<
      string,
      {
        initialPtkpStatus: PtkpStatus;
        requireManualTaxCalc: boolean;
        manualTaxReason: string | null;
      }
    >();
    const txWithTaxProfile = tx as typeof tx & {
      employeeAnnualTaxProfile?: {
        findMany?: (args: unknown) => Promise<
          Array<{
            employeeId: string;
            initialPtkpStatus: PtkpStatus;
            requireManualTaxCalc: boolean;
            manualTaxReason: string | null;
          }>
        >;
        upsert?: (args: unknown) => Promise<{
          employeeId: string;
          initialPtkpStatus: PtkpStatus;
          requireManualTaxCalc: boolean;
          manualTaxReason: string | null;
        }>;
      };
    };

    if (txWithTaxProfile.employeeAnnualTaxProfile?.findMany && activeEmployees.length > 0) {
      const existingProfiles = await txWithTaxProfile.employeeAnnualTaxProfile.findMany({
        where: {
          year: period.year,
          employeeId: { in: activeEmployees.map((e) => e.id) },
        },
        select: {
          employeeId: true,
          initialPtkpStatus: true,
          requireManualTaxCalc: true,
          manualTaxReason: true,
        },
      });
      for (const prof of existingProfiles) {
        taxProfileMap.set(prof.employeeId, prof);
      }
    }

    for (const emp of activeEmployees) {
      let taxProfile = taxProfileMap.get(emp.id);
      if (!taxProfile && txWithTaxProfile.employeeAnnualTaxProfile?.upsert) {
        taxProfile = await txWithTaxProfile.employeeAnnualTaxProfile.upsert({
          where: {
            employeeId_year: {
              employeeId: emp.id,
              year: period.year,
            },
          },
          update: {},
          create: {
            employeeId: emp.id,
            year: period.year,
            initialPtkpStatus: emp.ptkpStatus,
            requireManualTaxCalc: false,
          },
        });
        taxProfileMap.set(emp.id, taxProfile);
      }

      const effectivePtkpStatus = taxProfile?.initialPtkpStatus ?? emp.ptkpStatus;
      const requireManualTaxCalc = Boolean(taxProfile?.requireManualTaxCalc);
      const manualTaxReason = taxProfile?.manualTaxReason ?? null;
      const empIsLastTaxPeriod =
        period.month === 12 || isEmployeeEndInPeriod(emp.endDate, period.year, period.month);

      if (empIsLastTaxPeriod && requireManualTaxCalc) {
        skippedManualTax.push(`${emp.fullName} (${emp.employeeNo})`);
      }

      const activeContract = pickPeriodContract(emp.contracts, periodStart, periodEnd);
      const wageType = activeContract?.wageType || "MONTHLY";
      const baseSalary = activeContract?.baseSalary ? Number(activeContract.baseSalary) : 0;
      const contractHourlyRate = activeContract?.hourlyRate ? Number(activeContract.hourlyRate) : 0;

      const existingTimesheet = existingTimesheetMap.get(emp.id);
      const approvedTs = approvedTimesheetMap.get(emp.id);

      const approvedHoursFromTs = approvedTs
        ? approvedTs.source === "ENTRY" && approvedTs.totalMinutes != null
          ? Number((approvedTs.totalMinutes / 60).toFixed(2))
          : Number(approvedTs.totalHours)
        : null;

      const preserveAdjusted = existingTimesheet?.hoursAdjusted === true;

      const totalHours = preserveAdjusted
        ? existingTimesheet.totalHours != null
          ? Number(existingTimesheet.totalHours)
          : (approvedHoursFromTs ?? 0)
        : approvedHoursFromTs != null
          ? approvedHoursFromTs
          : existingTimesheet?.totalHours
            ? Number(existingTimesheet.totalHours)
            : 0;

      const originalTotalHours = preserveAdjusted
        ? existingTimesheet.originalTotalHours != null
          ? Number(existingTimesheet.originalTotalHours)
          : approvedHoursFromTs
        : approvedHoursFromTs;

      const hoursAdjusted = preserveAdjusted;
      const hoursAdjustmentNote = preserveAdjusted
        ? (existingTimesheet.hoursAdjustmentNote ?? null)
        : null;

      const effectiveHourlyRate =
        contractHourlyRate > 0
          ? contractHourlyRate
          : existingTimesheet?.hourlyRate && Number(existingTimesheet.hourlyRate) > 0
            ? Number(existingTimesheet.hourlyRate)
            : 0;

      const timesheetKey = approvedTs
        ? approvedTs.source === "SPREADSHEET"
          ? (approvedTs.spreadsheetUrl || null)
          : null
        : (existingTimesheet?.timesheetKey ?? null);

      const timesheetSubmissionId =
        approvedTs?.id ?? existingTimesheet?.timesheetSubmissionId ?? null;

      // Tautkan timesheet ke ID payroll period jika ada
      if (approvedTs) {
        await tx.timesheetSubmission.update({
          where: { id: approvedTs.id },
          data: { payrollPeriodId: period.id },
        });
      }

      if (wageType === "HOURLY") {
        if (!activeContract || effectiveHourlyRate <= 0) {
          skippedWithoutContract.push(
            `${emp.fullName} (${emp.employeeNo}) - Tarif per jam belum diatur pada kontrak`,
          );
        }
      } else if (!activeContract || baseSalary <= 0) {
        skippedWithoutContract.push(`${emp.fullName} (${emp.employeeNo})`);
      }

      const hourlyPayOverride =
        wageType === "HOURLY" &&
        !preserveAdjusted &&
        approvedTs?.source === "ENTRY" &&
        approvedTs.totalMinutes != null
          ? Math.round((approvedTs.totalMinutes / 60) * effectiveHourlyRate)
          : undefined;

      const appliesBpjs =
        activeContract?.employmentTypeMaster?.appliesBpjs !== undefined
          ? activeContract.employmentTypeMaster.appliesBpjs
          : wageType === "MONTHLY";

      const gradeCode = emp.gradeOverride?.code ?? emp.currentPosition?.grade?.code ?? null;
      const gradeName = emp.gradeOverride?.name ?? emp.currentPosition?.grade?.name ?? null;
      const rawGradeDefaults = emp.gradeOverrideId
        ? emp.gradeOverride?.allowanceDefaults
        : emp.currentPosition?.grade?.allowanceDefaults;
      const gradeDefaults = (rawGradeDefaults ?? []).map((gd) => ({
        componentId: gd.salaryComponentId,
        valueType: gd.valueType,
        defaultAmount: gd.defaultAmount,
      }));

      const originalWorkingDays = attendanceCountMap.get(emp.id) ?? 0;
      const preserveWorkingDaysAdjusted = Boolean(existingTimesheet?.workingDaysAdjusted);
      const effectiveWorkingDays =
        preserveWorkingDaysAdjusted &&
        existingTimesheet?.effectiveWorkingDays !== null &&
        existingTimesheet?.effectiveWorkingDays !== undefined
          ? existingTimesheet.effectiveWorkingDays
          : originalWorkingDays;
      const workingDaysAdjusted = preserveWorkingDaysAdjusted;
      const workingDaysAdjustmentNote = preserveWorkingDaysAdjusted
        ? (existingTimesheet?.workingDaysAdjustmentNote ?? null)
        : null;

      // Pertahankan input komponen manual per periode (mis. ALW_COMPENSATION) yang sudah diinput HR
      const periodManualAmounts: Record<string, number> = {};
      for (const existingLine of existingTimesheet?.lines ?? []) {
        if (existingLine.componentId && manualComponentIds.has(existingLine.componentId)) {
          periodManualAmounts[existingLine.componentId] = Number(existingLine.amount);
        }
      }

      const employmentTypeName =
        activeContract?.employmentTypeMaster?.name ??
        activeContract?.type ??
        (wageType === "HOURLY" ? "PKWT Per Jam" : "Bulanan Tetap");

      const calculated = calculateEmployeePayslip({
        year: period.year,
        month: period.month,
        periodKind,
        employee: {
          id: emp.id,
          employeeNo: emp.employeeNo,
          fullName: emp.fullName,
          joinDate: emp.joinDate,
          endDate: emp.endDate,
          ptkpStatus: effectivePtkpStatus,
          taxMethod: emp.taxMethod,
          requireManualTaxCalc,
          manualTaxReason,
          bankName: emp.bankName,
          bankAccountEnc: emp.bankAccountEnc,
          departmentName: emp.currentDepartment?.name || "Unit Riset / Staf",
          positionTitle: emp.currentPosition?.title || "Pegawai",
          gradeCode,
          gradeName,
          employmentTypeName,
          appliesBpjs,
          wageType,
          baseSalary,
          hourlyRate: effectiveHourlyRate,
          totalHours,
          hourlyPayOverride,
          effectiveWorkingDays,
          gradeDefaults,
          periodManualAmounts,
          salaryComponents: emp.salaryComponents,
        },
        masterComponents,
        statutoryRates,
        jkkRiskClass,
        pastPayslips: pastPayslipsByEmp.get(emp.id) ?? [],
        sameMonthPayslips: sameMonthPayslipsByEmp.get(emp.id) ?? [],
        institutionSnapshot,
      });

      const taxRecon = (calculated.snapshot as { taxReconciliation?: { requiresManualTaxCheck?: boolean } })
        .taxReconciliation;
      if (taxRecon?.requiresManualTaxCheck && !(empIsLastTaxPeriod && requireManualTaxCalc)) {
        skippedManualTax.push(`${emp.fullName} (${emp.employeeNo}) [Lebih potong NETT]`);
      }

      grandGross += calculated.grossAmount;
      grandDeduction += calculated.totalDeduction;
      grandNet += calculated.netAmount;

      // G. Simpan Payslip dan baris-baris rinciannya
      await tx.payslip.create({
        data: {
          periodId: period.id,
          employeeId: emp.id,
          grossAmount: calculated.grossAmount,
          cashEarningsAmount: calculated.cashEarningsAmount,
          totalDeduction: calculated.totalDeduction,
          netAmount: calculated.netAmount,
          wageType,
          totalHours: wageType === "HOURLY" ? totalHours : null,
          originalTotalHours: wageType === "HOURLY" ? originalTotalHours : null,
          hoursAdjusted: wageType === "HOURLY" ? hoursAdjusted : false,
          hoursAdjustmentNote: wageType === "HOURLY" ? hoursAdjustmentNote : null,
          effectiveWorkingDays,
          originalWorkingDays,
          workingDaysAdjusted,
          workingDaysAdjustmentNote,
          hourlyRate: wageType === "HOURLY" ? effectiveHourlyRate : null,
          timesheetKey,
          timesheetSubmissionId: wageType === "HOURLY" ? timesheetSubmissionId : null,
          taxableGross: calculated.taxableGross,
          pph21Amount: calculated.pph21Amount,
          terCategory: calculated.terCategory,
          terRate: calculated.terRate,
          snapshot: calculated.snapshot as Prisma.InputJsonValue,
          status: "CALCULATED",
          lines: {
            create: calculated.lines.map((l) => ({
              componentId: l.componentId,
              code: l.code,
              label: l.label,
              type: l.type,
              section: l.section,
              sortOrder: l.sortOrder,
              isPinned: l.isPinned,
              taxTreatment: l.taxTreatment,
              amount: l.amount,
            })),
          },
        },
      });
    }

    // Update status periode menjadi CALCULATED
    await tx.payrollPeriod.update({
      where: { id: period.id },
      data: {
        status: "CALCULATED",
      },
    });
  });

  return {
    totalProcessed: activeEmployees.length,
    totalGross: grandGross,
    totalDeduction: grandDeduction,
    totalNet: grandNet,
    skippedWithoutContract,
    skippedManualTax,
  };
}

/**
 * Setujui Periode Payroll (APPROVE)
 */
export async function approvePeriodPayroll(periodId: string) {
  const period = await prisma.payrollPeriod.findUnique({
    where: { id: periodId },
  });

  if (!period) throw new Error("Periode tidak ditemukan.");
  if (period.status !== "CALCULATED") {
    throw new Error("Hanya periode berstatus CALCULATED yang dapat disetujui (APPROVED).");
  }

  // Validasi Kelengkapan Timesheet Pegawai Per Jam (khusus Payroll Reguler)
  const timesheetValidation = await getTimesheetValidationForPayroll(
    period.year,
    period.month,
    period.kind ?? "REGULAR",
  );
  if (!timesheetValidation.canProceed) {
    const missingList = timesheetValidation.blockers
      .filter((b) => b.reason === "MISSING_TIMESHEET")
      .map((b) => `${b.employeeName} (${b.employeeNo}) [Belum Mengumpulkan]`);

    const pendingList = timesheetValidation.blockers
      .filter((b) => b.reason === "PENDING_APPROVAL")
      .map(
        (b) =>
          `${b.employeeName} (${b.employeeNo}) [Menunggu Persetujuan: ${b.pendingReviewers.join(", ")}]`,
      );

    const details = [...missingList, ...pendingList].join("; ");
    throw new Error(
      `Persetujuan penggajian ditangguhkan: terdapat ${timesheetValidation.blockers.length} pegawai per jam yang timesheet-nya belum disetujui pimpinan (${details}). Seluruh timesheet wajib disetujui sebelum periode disetujui HR.`,
    );
  }

  await prisma.$transaction([
    prisma.payrollPeriod.update({
      where: { id: period.id },
      data: { status: "APPROVED" },
    }),
    prisma.payslip.updateMany({
      where: { periodId: period.id },
      data: { status: "APPROVED" },
    }),
  ]);

  return { ok: true };
}

/**
 * Publikasikan Slip Gaji ke Pegawai (PUBLISH)
 */
export async function publishPeriodPayroll(periodId: string) {
  const period = await prisma.payrollPeriod.findUnique({
    where: { id: periodId },
  });

  if (!period) throw new Error("Periode tidak ditemukan.");
  if (period.status !== "APPROVED") {
    throw new Error("Hanya periode yang sudah disetujui (APPROVED) yang dapat dipublikasikan.");
  }

  // Validasi Kelengkapan Timesheet Pegawai Per Jam (khusus Payroll Reguler)
  const timesheetValidation = await getTimesheetValidationForPayroll(
    period.year,
    period.month,
    period.kind ?? "REGULAR",
  );
  if (!timesheetValidation.canProceed) {
    const missingList = timesheetValidation.blockers
      .filter((b) => b.reason === "MISSING_TIMESHEET")
      .map((b) => `${b.employeeName} (${b.employeeNo}) [Belum Mengumpulkan]`);

    const pendingList = timesheetValidation.blockers
      .filter((b) => b.reason === "PENDING_APPROVAL")
      .map(
        (b) =>
          `${b.employeeName} (${b.employeeNo}) [Menunggu Persetujuan: ${b.pendingReviewers.join(", ")}]`,
      );

    const details = [...missingList, ...pendingList].join("; ");
    throw new Error(
      `Publikasi slip gaji ditangguhkan: terdapat ${timesheetValidation.blockers.length} pegawai per jam yang timesheet-nya belum disetujui pimpinan (${details}). Slip gaji tidak dapat dipublikasikan sebelum seluruh timesheet diverifikasi lengkap.`,
    );
  }

  const now = new Date();
  const { institutionSnapshot } = await loadPayrollConfigContext();

  await prisma.$transaction(async (tx) => {
    if (institutionSnapshot && tx.payslip?.findMany && tx.payslip?.update) {
      const periodSlips = await tx.payslip.findMany({
        where: { periodId: period.id },
        select: { id: true, snapshot: true },
      });
      for (const slip of periodSlips) {
        const currentSnap =
          slip.snapshot && typeof slip.snapshot === "object" && !Array.isArray(slip.snapshot)
            ? (slip.snapshot as Record<string, unknown>)
            : {};
        await tx.payslip.update({
          where: { id: slip.id },
          data: {
            snapshot: {
              ...currentSnap,
              institution: institutionSnapshot,
            } as unknown as Prisma.InputJsonValue,
          },
        });
      }
    }

    await tx.payrollPeriod.update({
      where: { id: period.id },
      data: { status: "PUBLISHED" },
    });
    await tx.payslip.updateMany({
      where: { periodId: period.id },
      data: { status: "PUBLISHED", publishedAt: now },
    });
  });

  return { ok: true };
}

/**
 * Kunci Periode Payroll Permanen (LOCK)
 */
export async function lockPeriodPayroll(periodId: string) {
  const period = await prisma.payrollPeriod.findUnique({
    where: { id: periodId },
  });

  if (!period) throw new Error("Periode tidak ditemukan.");
  if (period.status !== "PUBLISHED") {
    throw new Error("Hanya periode berstatus PUBLISHED yang dapat dikunci (LOCKED).");
  }

  const timesheetValidation = await getTimesheetValidationForPayroll(
    period.year,
    period.month,
    period.kind ?? "REGULAR",
  );
  if (!timesheetValidation.canProceed) {
    throw new Error(
      "Periode tidak dapat dikunci karena masih terdapat data timesheet pegawai per jam yang belum disetujui.",
    );
  }

  const now = new Date();

  await prisma.$transaction([
    prisma.payrollPeriod.update({
      where: { id: period.id },
      data: { status: "LOCKED", lockedAt: now },
    }),
    prisma.payslip.updateMany({
      where: { periodId: period.id },
      data: { status: "LOCKED" },
    }),
  ]);

  return { ok: true };
}

/**
 * Kembalikan Status Periode Payroll ke Draf Awal (REVERT TO DRAFT)
 */
export async function revertPayrollPeriod(periodId: string, reason: string) {
  const trimmedReason = reason?.trim() || "";
  if (trimmedReason.length < 5) {
    throw new Error("Alasan pembatalan status periode (minimal 5 karakter) wajib diisi.");
  }

  const period = await prisma.payrollPeriod.findUnique({
    where: { id: periodId },
  });

  if (!period) throw new Error("Periode penggajian tidak ditemukan.");
  if (period.status === "LOCKED") {
    throw new Error(
      "Periode yang telah dikunci permanen (LOCKED) tidak dapat dikembalikan ke Draf.",
    );
  }
  if (period.status === "DRAFT") {
    throw new Error("Periode sudah berada pada status Draf Awal.");
  }

  await prisma.$transaction([
    prisma.payslip.deleteMany({
      where: { periodId: period.id },
    }),
    prisma.timesheetSubmission.updateMany({
      where: { payrollPeriodId: period.id },
      data: { payrollPeriodId: null },
    }),
    prisma.payrollPeriod.update({
      where: { id: period.id },
      data: { status: "DRAFT" },
    }),
  ]);

  return { ok: true, previousStatus: period.status, reason: trimmedReason };
}

/**
 * Rekap Penggajian untuk Transfer Perbankan (Disbursement Bank CSV Format)
 */
export async function generatePayrollBankExport(periodId: string) {
  const period = await prisma.payrollPeriod.findUnique({
    where: { id: periodId },
    include: {
      payslips: {
        include: {
          employee: {
            select: {
              employeeNo: true,
              fullName: true,
              bankName: true,
              bankAccountEnc: true,
              bankAccountName: true,
            },
          },
        },
        orderBy: [{ employee: { employeeNo: "asc" } }],
      },
    },
  });

  if (!period) throw new Error("Periode tidak ditemukan.");

  const monthNames = [
    "Januari",
    "Februari",
    "Maret",
    "April",
    "Mei",
    "Juni",
    "Juli",
    "Agustus",
    "September",
    "Oktober",
    "November",
    "Desember",
  ];
  const periodLabel = `${monthNames[period.month - 1]} ${period.year}`;

  const headers = [
    "No",
    "NIP",
    "Nama Pegawai",
    "Nama Bank",
    "Nomor Rekening",
    "Atas Nama Rekening",
    "Nominal Transfer (Rp)",
    "Keterangan",
  ];

  const rows: string[] = [headers.map(sanitizeCsvField).join(",")];

  period.payslips.forEach((p, idx) => {
    let plainAccount = "-";
    if (p.employee.bankAccountEnc) {
      try {
        plainAccount = decryptField(p.employee.bankAccountEnc);
      } catch {
        plainAccount = "[Terenkripsi]";
      }
    }

    const accountHolderName = p.employee.bankAccountName || p.employee.fullName;
    const transferAmount = Math.round(Number(p.netAmount));
    const transferNote = `Payroll PSPK ${periodLabel} - ${p.employee.employeeNo}`;

    rows.push(
      [
        idx + 1,
        p.employee.employeeNo,
        p.employee.fullName,
        p.employee.bankName || "-",
        plainAccount,
        accountHolderName,
        transferAmount,
        transferNote,
      ]
        .map(sanitizeCsvField)
        .join(","),
    );
  });

  // Tambahkan UTF-8 Byte Order Mark (BOM) agar Microsoft Excel & aplikasi perbankan
  // mengenali encoding UTF-8 secara instan tanpa mojibake
  const UTF8_BOM = "\uFEFF";
  const csvContent = UTF8_BOM + rows.join("\r\n");
  const filename = `Rekap_Transfer_Bank_PSPK_${period.year}_${String(period.month).padStart(2, "0")}_${period.kind}.csv`;

  return {
    filename,
    csvContent,
  };
}

export interface UpdatePayslipTimesheetInput {
  payslipId: string;
  totalHours: number;
  hourlyRate?: number;
  timesheetKey?: string | null;
  hoursAdjustmentNote?: string | null;
  resetToTimesheet?: boolean;
  actorEmployeeId?: string | null;
  actor: {
    userId: string;
    email: string;
    ip?: string | null;
    userAgent?: string | null;
  };
}

/**
 * Memperbarui data jam kerja timesheet pegawai pada periode penggajian
 */
export async function updatePayslipTimesheet(input: UpdatePayslipTimesheetInput) {
  const payslip = await prisma.payslip.findUnique({
    where: { id: input.payslipId },
    include: {
      period: true,
      employee: {
        include: {
          contracts: {
            orderBy: { startDate: "desc" },
            take: 5,
            include: {
              employmentTypeMaster: {
                select: { name: true, appliesBpjs: true },
              },
            },
          },
          salaryComponents: {
            include: { component: true },
          },
          currentDepartment: { select: { name: true } },
          currentPosition: {
            select: {
              title: true,
              grade: {
                select: {
                  code: true,
                  name: true,
                  allowanceDefaults: {
                    select: {
                      salaryComponentId: true,
                      valueType: true,
                      defaultAmount: true,
                    },
                  },
                },
              },
            },
          },
          gradeOverride: {
            select: {
              code: true,
              name: true,
              allowanceDefaults: {
                select: {
                  salaryComponentId: true,
                  valueType: true,
                  defaultAmount: true,
                },
              },
            },
          },
        },
      },
      lines: true,
    },
  });

  if (!payslip) {
    throw new Error("Slip gaji tidak ditemukan.");
  }

  if (payslip.period.status === "PUBLISHED" || payslip.period.status === "LOCKED") {
    throw new Error(
      `Periode penggajian berstatus ${payslip.period.status} tidak dapat diubah jam kerjanya.`,
    );
  }

  if (input.totalHours < 0) {
    throw new Error("Total jam kerja tidak boleh bernilai negatif.");
  }

  const linkedTimesheet = await prisma.timesheetSubmission.findFirst({
    where: payslip.timesheetSubmissionId
      ? { id: payslip.timesheetSubmissionId }
      : {
          employeeId: payslip.employeeId,
          periodYear: payslip.period.year,
          periodMonth: payslip.period.month,
          status: "APPROVED",
        },
    orderBy: [{ submittedAt: "desc" }],
    select: {
      id: true,
      source: true,
      totalHours: true,
      totalMinutes: true,
    },
  });

  const approvedHoursFromTs = linkedTimesheet
    ? linkedTimesheet.source === "ENTRY" && linkedTimesheet.totalMinutes != null
      ? Number((linkedTimesheet.totalMinutes / 60).toFixed(2))
      : Number(linkedTimesheet.totalHours)
    : null;

  let targetTotalHours = input.totalHours;
  let hoursAdjusted = Boolean(payslip.hoursAdjusted);
  let hoursAdjustmentNote: string | null = input.hoursAdjustmentNote?.trim() || null;
  const originalTotalHours = approvedHoursFromTs;
  let shouldLogHrAdjusted = false;

  if (input.resetToTimesheet && linkedTimesheet && approvedHoursFromTs != null) {
    targetTotalHours = approvedHoursFromTs;
    hoursAdjusted = false;
    hoursAdjustmentNote = null;
    shouldLogHrAdjusted = true;
  } else if (linkedTimesheet && approvedHoursFromTs != null) {
    const isDifferentFromApproved = Math.abs(targetTotalHours - approvedHoursFromTs) > 0.001;
    if (isDifferentFromApproved) {
      if (!hoursAdjustmentNote || hoursAdjustmentNote.length < 5) {
        throw new Error(
          "Alasan penyesuaian jam kerja wajib diisi (minimal 5 karakter) karena berbeda dari jam timesheet yang disetujui.",
        );
      }
      hoursAdjusted = true;
      shouldLogHrAdjusted = true;
    } else {
      hoursAdjusted = false;
      hoursAdjustmentNote = null;
    }
  } else if (hoursAdjustmentNote) {
    hoursAdjusted = true;
  }

  const periodStart = new Date(Date.UTC(payslip.period.year, payslip.period.month - 1, 1));
  const periodEnd = new Date(Date.UTC(payslip.period.year, payslip.period.month, 0, 23, 59, 59, 999));
  const activeContract = pickPeriodContract(payslip.employee.contracts, periodStart, periodEnd);
  const effectiveHourlyRate =
    input.hourlyRate && input.hourlyRate > 0
      ? input.hourlyRate
      : activeContract?.hourlyRate
        ? Number(activeContract.hourlyRate)
        : payslip.hourlyRate
          ? Number(payslip.hourlyRate)
          : 0;

  if (effectiveHourlyRate <= 0) {
    throw new Error("Tarif upah per jam belum ditentukan pada kontrak pegawai.");
  }

  const hourlyPayOverride =
    !hoursAdjusted &&
    linkedTimesheet?.source === "ENTRY" &&
    linkedTimesheet.totalMinutes != null
      ? Math.round((linkedTimesheet.totalMinutes / 60) * effectiveHourlyRate)
      : undefined;

  const { masterComponents, statutoryRates, jkkRiskClass, institutionSnapshot } =
    await loadPayrollConfigContext();

  const isLastTaxPeriod =
    payslip.period.month === 12 ||
    isEmployeeEndInPeriod(payslip.employee.endDate, payslip.period.year, payslip.period.month);

  if (isLastTaxPeriod) {
    await assertPreviousPeriodsFinalized(payslip.period.year, payslip.period.month);
  }

  const rawPastSlipsForDec = isLastTaxPeriod
    ? await prisma.payslip.findMany({
        where: {
          employeeId: payslip.employeeId,
          id: { not: payslip.id },
          status: { in: FINAL_PAYROLL_STATUSES },
          period: {
            year: payslip.period.year,
            month: { lt: payslip.period.month },
            status: { in: FINAL_PAYROLL_STATUSES },
          },
        },
        include: {
          lines: true,
          period: {
            select: {
              month: true,
              kind: true,
            },
          },
        },
      })
    : [];

  const prismaWithTaxProfile = prisma as typeof prisma & {
    employeeAnnualTaxProfile?: {
      upsert?: (args: unknown) => Promise<{
        initialPtkpStatus: PtkpStatus;
        requireManualTaxCalc: boolean;
        manualTaxReason: string | null;
      }>;
    };
  };
  const taxProfile = prismaWithTaxProfile.employeeAnnualTaxProfile?.upsert
    ? await prismaWithTaxProfile.employeeAnnualTaxProfile.upsert({
        where: {
          employeeId_year: {
            employeeId: payslip.employeeId,
            year: payslip.period.year,
          },
        },
        update: {},
        create: {
          employeeId: payslip.employeeId,
          year: payslip.period.year,
          initialPtkpStatus: payslip.employee.ptkpStatus,
          requireManualTaxCalc: false,
        },
      })
    : null;

  const pastSlipsForDec: PastPayslipInput[] = rawPastSlipsForDec.map((p) => ({
    month: p.period?.month ?? null,
    kind: p.period?.kind ?? null,
    taxableGross: p.taxableGross,
    grossAmount: p.grossAmount,
    pph21Amount: p.pph21Amount,
    lines: p.lines,
  }));

  const rawSameMonthSlips = prisma.payslip?.findMany
    ? ((await prisma.payslip.findMany({
        where: {
          employeeId: payslip.employee.id,
          periodId: { not: payslip.period.id },
          status: { in: FINAL_PAYROLL_STATUSES },
          period: {
            year: payslip.period.year,
            month: payslip.period.month,
            status: { in: FINAL_PAYROLL_STATUSES },
          },
        },
        select: {
          taxableGross: true,
          grossAmount: true,
          pph21Amount: true,
          period: { select: { month: true, kind: true } },
          lines: {
            select: { code: true, type: true, label: true, taxTreatment: true, amount: true },
          },
        },
      })) ?? [])
    : [];

  const sameMonthPayslips: PastPayslipInput[] = rawSameMonthSlips.map((p) => ({
    month: p.period?.month ?? null,
    kind: p.period?.kind ?? null,
    taxableGross: p.taxableGross,
    grossAmount: p.grossAmount,
    pph21Amount: p.pph21Amount,
    lines: p.lines,
  }));

  const appliesBpjs =
    activeContract?.employmentTypeMaster?.appliesBpjs !== undefined
      ? activeContract.employmentTypeMaster.appliesBpjs
      : false;

  const gradeCode =
    payslip.employee.gradeOverride?.code ?? payslip.employee.currentPosition?.grade?.code ?? null;
  const gradeName =
    payslip.employee.gradeOverride?.name ?? payslip.employee.currentPosition?.grade?.name ?? null;
  const rawGradeDefaults = payslip.employee.gradeOverrideId
    ? payslip.employee.gradeOverride?.allowanceDefaults
    : payslip.employee.currentPosition?.grade?.allowanceDefaults;
  const gradeDefaults = (rawGradeDefaults ?? []).map((gd) => ({
    componentId: gd.salaryComponentId,
    valueType: gd.valueType,
    defaultAmount: gd.defaultAmount,
  }));

  const manualComponentIds = new Set(
    masterComponents.filter((c) => c.calcType === "MANUAL" && !c.isSystem).map((c) => c.id),
  );
  const periodManualAmounts: Record<string, number> = {};
  for (const line of payslip.lines) {
    if (line.componentId && manualComponentIds.has(line.componentId)) {
      periodManualAmounts[line.componentId] = Number(line.amount);
    }
  }
  const effectiveWorkingDays = payslip.effectiveWorkingDays ?? 0;
  const employmentTypeName =
    activeContract?.employmentTypeMaster?.name ?? activeContract?.type ?? "PKWT Per Jam";

  const calculated = calculateEmployeePayslip({
    year: payslip.period.year,
    month: payslip.period.month,
    periodKind: payslip.period.kind ?? "REGULAR",
    employee: {
      id: payslip.employee.id,
      employeeNo: payslip.employee.employeeNo,
      fullName: payslip.employee.fullName,
      joinDate: payslip.employee.joinDate,
      endDate: payslip.employee.endDate,
      ptkpStatus: taxProfile?.initialPtkpStatus ?? payslip.employee.ptkpStatus,
      taxMethod: payslip.employee.taxMethod,
      requireManualTaxCalc: Boolean(taxProfile?.requireManualTaxCalc),
      manualTaxReason: taxProfile?.manualTaxReason ?? null,
      bankName: payslip.employee.bankName,
      bankAccountEnc: payslip.employee.bankAccountEnc,
      departmentName: payslip.employee.currentDepartment?.name || "Unit Riset / Staf",
      positionTitle: payslip.employee.currentPosition?.title || "Pegawai",
      gradeCode,
      gradeName,
      employmentTypeName,
      appliesBpjs,
      wageType: "HOURLY",
      baseSalary: 0,
      hourlyRate: effectiveHourlyRate,
      totalHours: targetTotalHours,
      hourlyPayOverride,
      effectiveWorkingDays,
      gradeDefaults,
      periodManualAmounts,
      salaryComponents: payslip.employee.salaryComponents,
    },
    masterComponents,
    statutoryRates,
    jkkRiskClass,
    pastPayslips: pastSlipsForDec,
    sameMonthPayslips,
    institutionSnapshot,
  });

  const finalTimesheetKey =
    input.timesheetKey !== undefined ? input.timesheetKey : payslip.timesheetKey;

  // Jalankan dalam transaksi
  const updated = await prisma.$transaction(async (tx) => {
    // Hapus rincian lama
    await tx.payslipLine.deleteMany({
      where: { payslipId: payslip.id },
    });

    // Update payslip dan buat rincian baru
    const updatedSlip = await tx.payslip.update({
      where: { id: payslip.id },
      data: {
        wageType: "HOURLY",
        totalHours: targetTotalHours,
        originalTotalHours,
        hoursAdjusted,
        hoursAdjustmentNote,
        timesheetSubmissionId: linkedTimesheet?.id ?? payslip.timesheetSubmissionId,
        hourlyRate: effectiveHourlyRate,
        timesheetKey: finalTimesheetKey,
        grossAmount: calculated.grossAmount,
        cashEarningsAmount: calculated.cashEarningsAmount,
        totalDeduction: calculated.totalDeduction,
        netAmount: calculated.netAmount,
        taxableGross: calculated.taxableGross,
        pph21Amount: calculated.pph21Amount,
        terCategory: calculated.terCategory,
        terRate: calculated.terRate,
        snapshot: calculated.snapshot as Prisma.InputJsonValue,
        lines: {
          create: calculated.lines.map((l) => ({
            componentId: l.componentId,
            code: l.code,
            label: l.label,
            type: l.type,
            section: l.section,
            sortOrder: l.sortOrder,
            isPinned: l.isPinned,
            taxTreatment: l.taxTreatment,
            amount: l.amount,
          })),
        },
      },
      include: {
        lines: true,
      },
    });

    if (shouldLogHrAdjusted && linkedTimesheet) {
      await tx.timesheetReviewEvent.create({
        data: {
          submissionId: linkedTimesheet.id,
          actorId: input.actorEmployeeId || input.actor.userId,
          action: "HR_ADJUSTED",
          notes: input.resetToTimesheet
            ? "Jam kerja payroll dikembalikan sesuai hasil persetujuan timesheet."
            : hoursAdjustmentNote,
          meta: {
            payslipId: payslip.id,
            beforeHours: payslip.totalHours ? Number(payslip.totalHours) : null,
            afterHours: targetTotalHours,
            approvedHours: approvedHoursFromTs,
            resetToTimesheet: Boolean(input.resetToTimesheet),
          },
        },
      });
    }

    // Tulis Audit Log
    await writeAudit(
      {
        actorUserId: input.actor.userId,
        actorEmail: input.actor.email,
        app: "hris",
        action: "UPDATE",
        entityType: "PayslipTimesheet",
        entityId: payslip.id,
        before: {
          totalHours: payslip.totalHours ? Number(payslip.totalHours) : null,
          hourlyRate: payslip.hourlyRate ? Number(payslip.hourlyRate) : null,
          grossAmount: Number(payslip.grossAmount),
          netAmount: Number(payslip.netAmount),
          taxableGross: payslip.taxableGross ? Number(payslip.taxableGross) : null,
          pph21Amount: payslip.pph21Amount ? Number(payslip.pph21Amount) : null,
          timesheetKey: payslip.timesheetKey,
        },
        after: {
          totalHours: targetTotalHours,
          hoursAdjusted,
          hoursAdjustmentNote,
          hourlyRate: effectiveHourlyRate,
          grossAmount: calculated.grossAmount,
          cashEarningsAmount: calculated.cashEarningsAmount,
          netAmount: calculated.netAmount,
          taxableGross: calculated.taxableGross,
          pph21Amount: calculated.pph21Amount,
          timesheetKey: finalTimesheetKey,
        },
        ip: input.actor.ip,
        userAgent: input.actor.userAgent,
      },
      tx,
    );

    return updatedSlip;
  });

  return updated;
}

/**
 * Helper bersama untuk mengkalkulasi ulang 1 slip gaji yang masih dapat diubah (DRAFT / CALCULATED)
 */
async function loadAndRecalculateSinglePayslip(
  payslipId: string,
  overrides: {
    effectiveWorkingDays?: number;
    periodManualAmounts?: Record<string, number>;
  },
) {
  const payslip = await prisma.payslip.findUnique({
    where: { id: payslipId },
    include: {
      period: true,
      employee: {
        include: {
          contracts: {
            orderBy: { startDate: "desc" },
            take: 5,
            include: {
              employmentTypeMaster: {
                select: { name: true, appliesBpjs: true },
              },
            },
          },
          salaryComponents: {
            include: { component: true },
          },
          currentDepartment: { select: { name: true } },
          currentPosition: {
            select: {
              title: true,
              grade: {
                select: {
                  code: true,
                  name: true,
                  allowanceDefaults: {
                    select: {
                      salaryComponentId: true,
                      valueType: true,
                      defaultAmount: true,
                    },
                  },
                },
              },
            },
          },
          gradeOverride: {
            select: {
              code: true,
              name: true,
              allowanceDefaults: {
                select: {
                  salaryComponentId: true,
                  valueType: true,
                  defaultAmount: true,
                },
              },
            },
          },
        },
      },
      lines: true,
    },
  });

  if (!payslip) {
    throw new Error("Slip gaji tidak ditemukan.");
  }

  if (payslip.period.status !== "DRAFT" && payslip.period.status !== "CALCULATED") {
    throw new Error(
      `Periode penggajian berstatus ${payslip.period.status} tidak dapat diubah. Hanya periode DRAFT atau CALCULATED yang dapat disesuaikan.`,
    );
  }

  const { masterComponents, statutoryRates, jkkRiskClass, institutionSnapshot } =
    await loadPayrollConfigContext();

  const periodStart = new Date(Date.UTC(payslip.period.year, payslip.period.month - 1, 1));
  const periodEnd = new Date(
    Date.UTC(payslip.period.year, payslip.period.month, 0, 23, 59, 59, 999),
  );
  const activeContract = pickPeriodContract(payslip.employee.contracts, periodStart, periodEnd);
  const wageType = activeContract?.wageType ?? payslip.wageType;
  const baseSalary =
    wageType === "MONTHLY" && activeContract?.baseSalary
      ? Number(activeContract.baseSalary)
      : 0;
  const effectiveHourlyRate =
    payslip.hourlyRate !== null && payslip.hourlyRate !== undefined
      ? Number(payslip.hourlyRate)
      : activeContract?.hourlyRate
        ? Number(activeContract.hourlyRate)
        : 0;
  const totalHours =
    payslip.totalHours !== null && payslip.totalHours !== undefined ? Number(payslip.totalHours) : 0;

  const isLastTaxPeriod =
    payslip.period.month === 12 ||
    isEmployeeEndInPeriod(payslip.employee.endDate, payslip.period.year, payslip.period.month);

  const rawPastSlips =
    isLastTaxPeriod && prisma.payslip?.findMany
      ? await prisma.payslip.findMany({
          where: {
            employeeId: payslip.employee.id,
            status: { in: FINAL_PAYROLL_STATUSES },
            period: {
              year: payslip.period.year,
              month: { lt: payslip.period.month },
              status: { in: FINAL_PAYROLL_STATUSES },
            },
          },
          select: {
            taxableGross: true,
            grossAmount: true,
            pph21Amount: true,
            period: { select: { month: true, kind: true } },
            lines: {
              select: { code: true, type: true, label: true, taxTreatment: true, amount: true },
            },
          },
        })
      : [];

  const pastPayslips: PastPayslipInput[] = rawPastSlips.map((p) => ({
    month: p.period?.month ?? null,
    kind: p.period?.kind ?? null,
    taxableGross: p.taxableGross,
    grossAmount: p.grossAmount,
    pph21Amount: p.pph21Amount,
    lines: p.lines,
  }));

  const rawSameMonth = prisma.payslip?.findMany
    ? ((await prisma.payslip.findMany({
        where: {
          employeeId: payslip.employee.id,
          periodId: { not: payslip.period.id },
          status: { in: FINAL_PAYROLL_STATUSES },
          period: {
            year: payslip.period.year,
            month: payslip.period.month,
            status: { in: FINAL_PAYROLL_STATUSES },
          },
        },
        select: {
          taxableGross: true,
          grossAmount: true,
          pph21Amount: true,
          period: { select: { month: true, kind: true } },
          lines: {
            select: { code: true, type: true, label: true, taxTreatment: true, amount: true },
          },
        },
      })) ?? [])
    : [];

  const sameMonthPayslips: PastPayslipInput[] = rawSameMonth.map((p) => ({
    month: p.period?.month ?? null,
    kind: p.period?.kind ?? null,
    taxableGross: p.taxableGross,
    grossAmount: p.grossAmount,
    pph21Amount: p.pph21Amount,
    lines: p.lines,
  }));

  const taxProfile = prisma.employeeAnnualTaxProfile?.findUnique
    ? await prisma.employeeAnnualTaxProfile.findUnique({
        where: {
          employeeId_year: {
            employeeId: payslip.employee.id,
            year: payslip.period.year,
          },
        },
      })
    : null;

  const appliesBpjs =
    activeContract?.employmentTypeMaster?.appliesBpjs !== undefined
      ? activeContract.employmentTypeMaster.appliesBpjs
      : wageType === "MONTHLY";

  const gradeCode =
    payslip.employee.gradeOverride?.code ?? payslip.employee.currentPosition?.grade?.code ?? null;
  const gradeName =
    payslip.employee.gradeOverride?.name ?? payslip.employee.currentPosition?.grade?.name ?? null;
  const rawGradeDefaults = payslip.employee.gradeOverrideId
    ? payslip.employee.gradeOverride?.allowanceDefaults
    : payslip.employee.currentPosition?.grade?.allowanceDefaults;
  const gradeDefaults = (rawGradeDefaults ?? []).map((gd) => ({
    componentId: gd.salaryComponentId,
    valueType: gd.valueType,
    defaultAmount: gd.defaultAmount,
  }));

  // Pertahankan nilai manual sebelumnya kecuali diganti di overrides
  const manualComponentIds = new Set(
    masterComponents.filter((c) => c.calcType === "MANUAL" && !c.isSystem).map((c) => c.id),
  );
  const existingManualAmounts: Record<string, number> = {};
  for (const line of payslip.lines) {
    if (line.componentId && manualComponentIds.has(line.componentId)) {
      existingManualAmounts[line.componentId] = Number(line.amount);
    }
  }
  const mergedManualAmounts = {
    ...existingManualAmounts,
    ...(overrides.periodManualAmounts ?? {}),
  };

  const effectiveWorkingDays =
    overrides.effectiveWorkingDays !== undefined
      ? overrides.effectiveWorkingDays
      : (payslip.effectiveWorkingDays ?? 0);

  const calculated = calculateEmployeePayslip({
    year: payslip.period.year,
    month: payslip.period.month,
    periodKind: payslip.period.kind ?? "REGULAR",
    employee: {
      id: payslip.employee.id,
      employeeNo: payslip.employee.employeeNo,
      fullName: payslip.employee.fullName,
      joinDate: payslip.employee.joinDate,
      endDate: payslip.employee.endDate,
      ptkpStatus: taxProfile?.initialPtkpStatus ?? payslip.employee.ptkpStatus,
      taxMethod: payslip.employee.taxMethod,
      requireManualTaxCalc: Boolean(taxProfile?.requireManualTaxCalc),
      manualTaxReason: taxProfile?.manualTaxReason ?? null,
      bankName: payslip.employee.bankName,
      bankAccountEnc: payslip.employee.bankAccountEnc,
      departmentName: payslip.employee.currentDepartment?.name || "Unit Riset / Staf",
      positionTitle: payslip.employee.currentPosition?.title || "Pegawai",
      gradeCode,
      gradeName,
      employmentTypeName:
        activeContract?.employmentTypeMaster?.name ?? activeContract?.type ?? "Bulanan Tetap",
      appliesBpjs,
      wageType,
      baseSalary,
      hourlyRate: effectiveHourlyRate,
      totalHours,
      effectiveWorkingDays,
      gradeDefaults,
      periodManualAmounts: mergedManualAmounts,
      salaryComponents: payslip.employee.salaryComponents,
    },
    masterComponents,
    statutoryRates,
    jkkRiskClass,
    pastPayslips,
    sameMonthPayslips,
    institutionSnapshot,
  });

  return { payslip, calculated, effectiveWorkingDays };
}

/**
 * Memperbarui jumlah hari hadir efektif pada slip gaji (koreksi manual untuk ALW_DAILY)
 */
export async function updatePayslipWorkingDays(input: {
  payslipId: string;
  effectiveWorkingDays: number;
  note?: string;
  actor: { userId: string; email: string; ip?: string; userAgent?: string };
}) {
  if (
    !Number.isInteger(input.effectiveWorkingDays) ||
    input.effectiveWorkingDays < 0 ||
    input.effectiveWorkingDays > 31
  ) {
    throw new Error("Jumlah hari hadir efektif harus berupa bilangan bulat antara 0 sampai 31.");
  }

  const { payslip, calculated, effectiveWorkingDays } = await loadAndRecalculateSinglePayslip(
    input.payslipId,
    { effectiveWorkingDays: input.effectiveWorkingDays },
  );

  const originalDays = payslip.originalWorkingDays ?? payslip.effectiveWorkingDays ?? 0;
  const workingDaysAdjusted = effectiveWorkingDays !== originalDays;

  const updated = await prisma.$transaction(async (tx) => {
    await tx.payslipLine.deleteMany({ where: { payslipId: payslip.id } });
    const updatedSlip = await tx.payslip.update({
      where: { id: payslip.id },
      data: {
        effectiveWorkingDays,
        originalWorkingDays: originalDays,
        workingDaysAdjusted,
        workingDaysAdjustmentNote: input.note?.trim() || null,
        grossAmount: calculated.grossAmount,
        cashEarningsAmount: calculated.cashEarningsAmount,
        totalDeduction: calculated.totalDeduction,
        netAmount: calculated.netAmount,
        taxableGross: calculated.taxableGross,
        pph21Amount: calculated.pph21Amount,
        terCategory: calculated.terCategory,
        terRate: calculated.terRate,
        snapshot: calculated.snapshot as Prisma.InputJsonValue,
        lines: {
          create: calculated.lines.map((l) => ({
            componentId: l.componentId,
            code: l.code,
            label: l.label,
            type: l.type,
            section: l.section,
            sortOrder: l.sortOrder,
            isPinned: l.isPinned,
            taxTreatment: l.taxTreatment,
            amount: l.amount,
          })),
        },
      },
      include: { lines: true },
    });

    await writeAudit(
      {
        actorUserId: input.actor.userId,
        actorEmail: input.actor.email,
        app: "hris",
        action: "UPDATE",
        entityType: "PayslipWorkingDays",
        entityId: payslip.id,
        before: {
          effectiveWorkingDays: payslip.effectiveWorkingDays,
          netAmount: Number(payslip.netAmount),
        },
        after: {
          effectiveWorkingDays,
          note: input.note?.trim() || null,
          netAmount: calculated.netAmount,
        },
        ip: input.actor.ip,
        userAgent: input.actor.userAgent,
      },
      tx,
    );

    return updatedSlip;
  });

  return updated;
}

/**
 * Menginput atau mengubah nominal komponen pendapatan/potongan manual per periode (mis. ALW_COMPENSATION)
 */
export async function updatePayslipManualComponents(input: {
  payslipId: string;
  amounts: Record<string, number>;
  actor: { userId: string; email: string; ip?: string; userAgent?: string };
}) {
  const { payslip, calculated } = await loadAndRecalculateSinglePayslip(input.payslipId, {
    periodManualAmounts: input.amounts,
  });

  const updated = await prisma.$transaction(async (tx) => {
    await tx.payslipLine.deleteMany({ where: { payslipId: payslip.id } });
    const updatedSlip = await tx.payslip.update({
      where: { id: payslip.id },
      data: {
        grossAmount: calculated.grossAmount,
        cashEarningsAmount: calculated.cashEarningsAmount,
        totalDeduction: calculated.totalDeduction,
        netAmount: calculated.netAmount,
        taxableGross: calculated.taxableGross,
        pph21Amount: calculated.pph21Amount,
        terCategory: calculated.terCategory,
        terRate: calculated.terRate,
        snapshot: calculated.snapshot as Prisma.InputJsonValue,
        lines: {
          create: calculated.lines.map((l) => ({
            componentId: l.componentId,
            code: l.code,
            label: l.label,
            type: l.type,
            section: l.section,
            sortOrder: l.sortOrder,
            isPinned: l.isPinned,
            taxTreatment: l.taxTreatment,
            amount: l.amount,
          })),
        },
      },
      include: { lines: true },
    });

    await writeAudit(
      {
        actorUserId: input.actor.userId,
        actorEmail: input.actor.email,
        app: "hris",
        action: "UPDATE",
        entityType: "PayslipManualComponents",
        entityId: payslip.id,
        before: {
          grossAmount: Number(payslip.grossAmount),
          pph21Amount: payslip.pph21Amount ? Number(payslip.pph21Amount) : null,
          netAmount: Number(payslip.netAmount),
        },
        after: {
          amounts: input.amounts,
          grossAmount: calculated.grossAmount,
          pph21Amount: calculated.pph21Amount,
          netAmount: calculated.netAmount,
        },
        ip: input.actor.ip,
        userAgent: input.actor.userAgent,
      },
      tx,
    );

    return updatedSlip;
  });

  return updated;
}
