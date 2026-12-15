import { prisma, Prisma } from "@pspk/db";
import { decryptField } from "@pspk/shared";
import { getTimesheetValidationForPayroll } from "./timesheet.queries";
import { getPayrollSettings } from "./payroll-settings.queries";

function maskBankAccountServer(bankAccountEnc: string | null): string {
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

export interface GetPayrollPeriodsFilter {
  year?: number;
  status?: string;
  kind?: string;
}

/**
 * Mengambil daftar seluruh periode penggajian
 */
export async function getPayrollPeriods(filter?: GetPayrollPeriodsFilter) {
  const { year, status, kind } = filter || {};

  const where: Prisma.PayrollPeriodWhereInput = {};

  if (year) {
    where.year = year;
  }

  if (status && status !== "ALL") {
    where.status = status as Prisma.EnumPayrollStatusFilter;
  }

  if (kind && kind !== "ALL") {
    where.kind = kind as Prisma.EnumPayrollKindFilter;
  }

  // Eksekusi kueri periode dan agregasi kalkulasi slip gaji secara paralel di level database
  const [periods, payslipAggregates] = await Promise.all([
    prisma.payrollPeriod.findMany({
      where,
      orderBy: [{ year: "desc" }, { month: "desc" }],
    }),
    prisma.payslip.groupBy({
      by: ["periodId"],
      where: Object.keys(where).length > 0 ? { period: where } : undefined,
      _count: { id: true },
      _sum: {
        grossAmount: true,
        cashEarningsAmount: true,
        totalDeduction: true,
        netAmount: true,
      },
    }),
  ]);

  // Siapkan map agregasi O(1) berdasarkan periodId
  const aggMap = new Map<
    string,
    {
      totalEmployees: number;
      totalGross: number;
      totalCashEarnings: number;
      totalDeduction: number;
      totalNet: number;
    }
  >();

  for (const agg of payslipAggregates) {
    const totalGross = Number(agg._sum.grossAmount || 0);
    const totalCashEarnings =
      agg._sum.cashEarningsAmount !== null && agg._sum.cashEarningsAmount !== undefined
        ? Number(agg._sum.cashEarningsAmount)
        : totalGross;
    aggMap.set(agg.periodId, {
      totalEmployees: agg._count.id,
      totalGross,
      totalCashEarnings,
      totalDeduction: Number(agg._sum.totalDeduction || 0),
      totalNet: Number(agg._sum.netAmount || 0),
    });
  }

  return periods.map((p) => {
    const agg = aggMap.get(p.id) || {
      totalEmployees: 0,
      totalGross: 0,
      totalCashEarnings: 0,
      totalDeduction: 0,
      totalNet: 0,
    };

    return {
      id: p.id,
      year: p.year,
      month: p.month,
      kind: p.kind,
      status: p.status,
      cutoffDate: p.cutoffDate ? p.cutoffDate.toISOString() : null,
      lockedAt: p.lockedAt ? p.lockedAt.toISOString() : null,
      createdAt: p.createdAt.toISOString(),
      updatedAt: p.updatedAt.toISOString(),
      totalEmployees: agg.totalEmployees,
      totalGross: agg.totalGross,
      totalCashEarnings: agg.totalCashEarnings,
      totalDeduction: agg.totalDeduction,
      totalNet: agg.totalNet,
    };
  });
}

/**
 * Mengambil satu periode payroll beserta detail seluruh slip gaji pegawai
 */
export async function getPayrollPeriodById(periodId: string) {
  const period = await prisma.payrollPeriod.findUnique({
    where: { id: periodId },
    include: {
      payslips: {
        include: {
          employee: {
            select: {
              id: true,
              employeeNo: true,
              fullName: true,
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
                orderBy: { startDate: "desc" },
                take: 1,
                select: {
                  type: true,
                  wageType: true,
                  hourlyRate: true,
                  baseSalary: true,
                  employmentTypeMaster: { select: { name: true } },
                },
              },
            },
          },
          lines: {
            orderBy: [{ sortOrder: "asc" }, { type: "asc" }, { amount: "desc" }],
          },
        },
        orderBy: {
          employee: {
            fullName: "asc",
          },
        },
      },
    },
  });

  if (!period) return null;

  const totalEmployees = period.payslips.length;
  const totalGross = period.payslips.reduce((acc, curr) => acc + Number(curr.grossAmount), 0);
  const totalCashEarnings = period.payslips.reduce(
    (acc, curr) => acc + Number(curr.cashEarningsAmount ?? curr.grossAmount),
    0,
  );
  const totalDeduction = period.payslips.reduce(
    (acc, curr) => acc + Number(curr.totalDeduction),
    0,
  );
  const totalNet = period.payslips.reduce((acc, curr) => acc + Number(curr.netAmount), 0);

  const institutionSettings = await getPayrollSettings({ includeRawBankAccount: false }).catch(
    () => null,
  );

  // Ambil data persetujuan timesheet yang terhubung dengan periode ini
  const approvedTimesheets = await prisma.timesheetSubmission.findMany({
    where: {
      OR: [
        { payrollPeriodId: period.id },
        {
          periodYear: period.year,
          periodMonth: period.month,
          status: "APPROVED",
        },
      ],
    },
    orderBy: [{ submittedAt: "desc" }],
    include: {
      reviewers: {
        where: { status: "APPROVED" },
        include: {
          reviewer: { select: { fullName: true } },
        },
      },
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
  const tsMap = new Map<string, (typeof approvedTimesheets)[number]>();
  for (const ts of approvedTimesheets) {
    const existing = tsMap.get(ts.employeeId);
    if (!existing || (existing.source !== "ENTRY" && ts.source === "ENTRY")) {
      tsMap.set(ts.employeeId, ts);
    }
  }

  const formattedPayslips = period.payslips.map((p) => {
    const matchedTs = tsMap.get(p.employeeId);
    const timesheetApproval = matchedTs
      ? {
          id: matchedTs.id,
          status: matchedTs.status,
          source: matchedTs.source,
          spreadsheetUrl: matchedTs.spreadsheetUrl,
          totalMinutes: matchedTs.totalMinutes,
          approvedAt: matchedTs.approvedAt ? matchedTs.approvedAt.toISOString() : null,
          reviewers: matchedTs.reviewers.map((r) => r.reviewer.fullName),
          title: matchedTs.title,
          entries: matchedTs.entries.map((e) => ({
            workDate: e.workDate.toISOString().slice(0, 10),
            durationMinutes: e.durationMinutes,
            projectTag: e.projectTag,
            description: e.description,
          })),
        }
      : null;

    const gradeCode = p.employee.gradeOverride?.code ?? p.employee.currentPosition?.grade?.code ?? null;
    const gradeName = p.employee.gradeOverride?.name ?? p.employee.currentPosition?.grade?.name ?? null;
    const gradeLabel =
      gradeCode && gradeName ? `${gradeCode} - ${gradeName}` : gradeName || gradeCode || null;

    return {
      id: p.id,
      periodId: p.periodId,
      employeeId: p.employeeId,
      status: p.status,
      publishedAt: p.publishedAt ? p.publishedAt.toISOString() : null,
      pdfKey: p.pdfKey,
      createdAt: p.createdAt.toISOString(),
      updatedAt: p.updatedAt.toISOString(),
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
      effectiveWorkingDays: p.effectiveWorkingDays,
      originalWorkingDays: p.originalWorkingDays,
      workingDaysAdjusted: p.workingDaysAdjusted,
      workingDaysAdjustmentNote: p.workingDaysAdjustmentNote,
      timesheetSubmissionId: p.timesheetSubmissionId,
      hourlyRate: p.hourlyRate ? Number(p.hourlyRate) : null,
      timesheetKey: p.timesheetKey,
      timesheetApproval,
      snapshot:
        p.snapshot && typeof p.snapshot === "object" && !Array.isArray(p.snapshot)
          ? (p.snapshot as Record<string, unknown>)
          : null,
      contract: p.employee.contracts[0]
        ? {
            wageType: p.employee.contracts[0].wageType,
            hourlyRate: p.employee.contracts[0].hourlyRate
              ? Number(p.employee.contracts[0].hourlyRate)
              : null,
            baseSalary: p.employee.contracts[0].baseSalary
              ? Number(p.employee.contracts[0].baseSalary)
              : null,
          }
        : null,
      employee: {
        id: p.employee.id,
        employeeNo: p.employee.employeeNo,
        fullName: p.employee.fullName,
        bankName: p.employee.bankName,
        bankAccountMasked: maskBankAccountServer(p.employee.bankAccountEnc),
        ptkpStatus: p.employee.ptkpStatus,
        taxMethod: p.employee.taxMethod,
        joinDate: p.employee.joinDate ? p.employee.joinDate.toISOString().slice(0, 10) : null,
        gradeLabel,
        employmentStatus:
          p.employee.contracts[0]?.employmentTypeMaster?.name ||
          p.employee.contracts[0]?.type ||
          null,
        currentDepartment: p.employee.currentDepartment,
        currentPosition: p.employee.currentPosition,
      },
      lines: p.lines.map((l) => ({
        id: l.id,
        payslipId: l.payslipId,
        componentId: l.componentId,
        code: l.code,
        label: l.label,
        type: l.type,
        amount: Number(l.amount),
      })),
    };
  });

  const timesheetValidation = await getTimesheetValidationForPayroll(
    period.year,
    period.month,
    period.kind,
  );

  const manualComponentOptions = await prisma.salaryComponent.findMany({
    where: {
      isActive: true,
      isSystem: false,
      calcType: "MANUAL",
    },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    select: {
      id: true,
      code: true,
      name: true,
      type: true,
    },
  });

  return {
    id: period.id,
    year: period.year,
    month: period.month,
    kind: period.kind,
    status: period.status,
    cutoffDate: period.cutoffDate ? period.cutoffDate.toISOString() : null,
    lockedAt: period.lockedAt ? period.lockedAt.toISOString() : null,
    createdAt: period.createdAt.toISOString(),
    updatedAt: period.updatedAt.toISOString(),
    totalEmployees,
    totalGross,
    totalCashEarnings,
    totalDeduction,
    totalNet,
    institutionSettings,
    payslips: formattedPayslips,
    timesheetValidation,
    manualComponentOptions,
  };
}

/**
 * Mengambil ringkasan statistik metrik payroll lembaga
 */
export async function getPayrollStats() {
  const now = new Date();
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth() + 1;

  const [totalPeriods, activePeriod, allComponentsCount, totalActiveEmployees] = await Promise.all([
    prisma.payrollPeriod.count(),
    prisma.payrollPeriod.findFirst({
      where: {
        year: currentYear,
        month: currentMonth,
        kind: "REGULAR",
      },
      select: {
        id: true,
        year: true,
        month: true,
        kind: true,
        status: true,
      },
    }),
    prisma.salaryComponent.count({ where: { isActive: true } }),
    prisma.employee.count({ where: { status: "ACTIVE", deletedAt: null } }),
  ]);

  let currentPeriodNet = 0;
  let currentPeriodEmployeesProcessed = 0;

  if (activePeriod) {
    const activePeriodAgg = await prisma.payslip.aggregate({
      where: { periodId: activePeriod.id },
      _count: { id: true },
      _sum: { netAmount: true },
    });
    currentPeriodEmployeesProcessed = activePeriodAgg._count.id || 0;
    currentPeriodNet = Number(activePeriodAgg._sum.netAmount || 0);
  }

  return {
    totalPeriods,
    activePeriod: activePeriod
      ? {
          id: activePeriod.id,
          year: activePeriod.year,
          month: activePeriod.month,
          kind: activePeriod.kind,
          status: activePeriod.status,
        }
      : null,
    allComponentsCount,
    totalActiveEmployees,
    currentPeriodNet,
    currentPeriodEmployeesProcessed,
  };
}

/**
 * Mengambil daftar seluruh master komponen gaji
 */
export async function getSalaryComponents() {
  const components = await prisma.salaryComponent.findMany({
    orderBy: [{ sortOrder: "asc" }, { type: "asc" }, { name: "asc" }],
    include: {
      _count: {
        select: {
          employeeComponents: true,
          payslipLines: true,
        },
      },
    },
  });

  return components.map((c) => ({
    id: c.id,
    code: c.code,
    name: c.name,
    type: c.type,
    calcType: c.calcType,
    defaultValue: c.defaultValue ? Number(c.defaultValue) : 0,
    category: c.category,
    taxTreatment: c.taxTreatment,
    inBpjsBase: c.inBpjsBase,
    isPinned: c.isPinned,
    slotCode: c.slotCode,
    sortOrder: c.sortOrder,
    isSystem: c.isSystem,
    isActive: c.isActive,
    createdAt: c.createdAt.toISOString(),
    updatedAt: c.updatedAt.toISOString(),
    _count: c._count,
  }));
}

/**
 * Mengambil daftar seluruh tarif & batas upah BPJS berversi (StatutoryRate)
 */
export async function getStatutoryRates() {
  const rates = await prisma.statutoryRate.findMany({
    orderBy: [{ program: "asc" }, { party: "asc" }, { effectiveFrom: "desc" }],
  });

  return rates.map((r) => ({
    id: r.id,
    program: r.program,
    party: r.party,
    riskClass: r.riskClass,
    rate: Number(r.rate),
    wageCap: r.wageCap ? Number(r.wageCap) : null,
    effectiveFrom: r.effectiveFrom.toISOString().slice(0, 10),
    effectiveTo: r.effectiveTo ? r.effectiveTo.toISOString().slice(0, 10) : null,
    note: r.note,
    sourceRef: r.sourceRef,
    sourceUrl: r.sourceUrl,
  }));
}

/**
 * Mengambil detail satu slip gaji dengan rincian barisnya
 */
export async function getPayslipById(payslipId: string) {
  const p = await prisma.payslip.findUnique({
    where: { id: payslipId },
    include: {
      period: true,
      employee: {
        select: {
          id: true,
          employeeNo: true,
          fullName: true,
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
            orderBy: { startDate: "desc" },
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

  const approvedTs = await prisma.timesheetSubmission.findFirst({
    where: p.timesheetSubmissionId
      ? { id: p.timesheetSubmissionId }
      : {
          employeeId: p.employeeId,
          OR: [
            { payrollPeriodId: p.periodId },
            {
              periodYear: p.period.year,
              periodMonth: p.period.month,
              status: "APPROVED",
            },
          ],
        },
    orderBy: [{ submittedAt: "desc" }],
    include: {
      reviewers: {
        where: { status: "APPROVED" },
        include: {
          reviewer: { select: { fullName: true } },
        },
      },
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

  const timesheetApproval = approvedTs
    ? {
        id: approvedTs.id,
        status: approvedTs.status,
        source: approvedTs.source,
        spreadsheetUrl: approvedTs.spreadsheetUrl,
        totalMinutes: approvedTs.totalMinutes,
        approvedAt: approvedTs.approvedAt ? approvedTs.approvedAt.toISOString() : null,
        reviewers: approvedTs.reviewers.map((r) => r.reviewer.fullName),
        title: approvedTs.title,
        entries: approvedTs.entries.map((e) => ({
          workDate: e.workDate.toISOString().slice(0, 10),
          durationMinutes: e.durationMinutes,
          projectTag: e.projectTag,
          description: e.description,
        })),
      }
    : null;

  const institutionSettings = await getPayrollSettings({ includeRawBankAccount: false }).catch(
    () => null,
  );
  const gradeCode = p.employee.gradeOverride?.code ?? p.employee.currentPosition?.grade?.code ?? null;
  const gradeName = p.employee.gradeOverride?.name ?? p.employee.currentPosition?.grade?.name ?? null;
  const gradeLabel =
    gradeCode && gradeName ? `${gradeCode} - ${gradeName}` : gradeName || gradeCode || null;

  return {
    id: p.id,
    periodId: p.periodId,
    employeeId: p.employeeId,
    status: p.status,
    publishedAt: p.publishedAt ? p.publishedAt.toISOString() : null,
    pdfKey: p.pdfKey,
    createdAt: p.createdAt.toISOString(),
    updatedAt: p.updatedAt.toISOString(),
    grossAmount: Number(p.grossAmount),
    cashEarningsAmount: p.cashEarningsAmount ? Number(p.cashEarningsAmount) : null,
    totalDeduction: Number(p.totalDeduction),
    netAmount: Number(p.netAmount),
    pph21Amount: p.pph21Amount ? Number(p.pph21Amount) : null,
    terCategory: p.terCategory,
    terRate: p.terRate ? Number(p.terRate) : null,
    wageType: p.wageType,
    totalHours: p.totalHours ? Number(p.totalHours) : null,
    originalTotalHours: p.originalTotalHours ? Number(p.originalTotalHours) : null,
    hoursAdjusted: p.hoursAdjusted,
    hoursAdjustmentNote: p.hoursAdjustmentNote,
    timesheetSubmissionId: p.timesheetSubmissionId,
    hourlyRate: p.hourlyRate ? Number(p.hourlyRate) : null,
    timesheetKey: p.timesheetKey,
    timesheetApproval,
    snapshot:
      p.snapshot && typeof p.snapshot === "object" && !Array.isArray(p.snapshot)
        ? (p.snapshot as Record<string, unknown>)
        : null,
    period: {
      id: p.period.id,
      year: p.period.year,
      month: p.period.month,
      kind: p.period.kind,
      status: p.period.status,
    },
    employee: {
      id: p.employee.id,
      employeeNo: p.employee.employeeNo,
      fullName: p.employee.fullName,
      bankName: p.employee.bankName,
      bankAccountMasked: maskBankAccountServer(p.employee.bankAccountEnc),
      ptkpStatus: p.employee.ptkpStatus,
      taxMethod: p.employee.taxMethod,
      joinDate: p.employee.joinDate ? p.employee.joinDate.toISOString().slice(0, 10) : null,
      gradeLabel,
      employmentStatus:
        p.employee.contracts[0]?.employmentTypeMaster?.name ||
        p.employee.contracts[0]?.type ||
        null,
      currentDepartment: p.employee.currentDepartment,
      currentPosition: p.employee.currentPosition,
    },
    institutionSettings,
    lines: p.lines.map((l) => ({
      id: l.id,
      payslipId: l.payslipId,
      componentId: l.componentId,
      code: l.code,
      label: l.label,
      type: l.type,
      amount: Number(l.amount),
    })),
  };
}
