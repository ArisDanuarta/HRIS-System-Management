import { prisma, Prisma, TimesheetStatus, ReviewerStatus, type TimesheetPeriod } from "@pspk/db";
import { isoDateToUtcDate, utcDateToIsoString } from "@/server/services/timesheet-entry.service";

export interface TimesheetReviewerSummary {
  id: string;
  reviewerId: string;
  reviewerName: string;
  reviewerPosition: string;
  reviewerDepartment: string;
  status: ReviewerStatus;
  notes: string | null;
  actionAt: string | null;
}

export interface TimesheetSubmissionItem {
  id: string;
  employeeId: string;
  employeeName: string;
  employeeNo: string;
  employeeDepartment: string;
  employeePosition: string;
  periodMonth: number;
  periodYear: number;
  title: string;
  spreadsheetUrl: string;
  totalHours: number;
  description: string | null;
  status: TimesheetStatus;
  submittedAt: string;
  approvedAt: string | null;
  payrollPeriodId: string | null;
  reviewers: TimesheetReviewerSummary[];
  // Status penilai spesifik (berguna jika dilihat dari sudut pandang manajer/reviewer tertentu)
  currentUserReviewerStatus?: ReviewerStatus;
  currentUserReviewerNotes?: string | null;
}

/**
 * Mengambil daftar pengajuan timesheet milik staf tertentu (beserta ringkasan statistik)
 */
export async function getTimesheetSubmissionsByEmployee(
  employeeId: string,
  options?: {
    year?: number;
    month?: number;
    status?: string;
  },
) {
  const where: Prisma.TimesheetSubmissionWhereInput = {
    employeeId,
  };

  if (options?.year) {
    where.periodYear = options.year;
  }
  if (options?.month && options.month > 0) {
    where.periodMonth = options.month;
  }
  if (options?.status && options.status !== "ALL") {
    where.status = options.status as TimesheetStatus;
  }

  const submissions = await prisma.timesheetSubmission.findMany({
    where,
    include: {
      employee: {
        select: {
          fullName: true,
          employeeNo: true,
          currentPosition: { select: { title: true } },
          currentDepartment: { select: { name: true } },
        },
      },
      reviewers: {
        include: {
          reviewer: {
            select: {
              fullName: true,
              employeeNo: true,
              currentPosition: { select: { title: true } },
              currentDepartment: { select: { name: true } },
            },
          },
        },
        orderBy: { createdAt: "asc" },
      },
    },
    orderBy: [{ submittedAt: "desc" }],
  });

  const items: TimesheetSubmissionItem[] = submissions.map((s) => ({
    id: s.id,
    employeeId: s.employeeId,
    employeeName: s.employee.fullName,
    employeeNo: s.employee.employeeNo,
    employeeDepartment: s.employee.currentDepartment?.name || "PSPK",
    employeePosition: s.employee.currentPosition?.title || "Staf Riset",
    periodMonth: s.periodMonth,
    periodYear: s.periodYear,
    title: s.title,
    spreadsheetUrl: s.spreadsheetUrl ?? "",
    totalHours: Number(s.totalHours),
    description: s.description,
    status: s.status,
    submittedAt: s.submittedAt.toISOString(),
    approvedAt: s.approvedAt ? s.approvedAt.toISOString() : null,
    payrollPeriodId: s.payrollPeriodId,
    reviewers: s.reviewers.map((r) => ({
      id: r.id,
      reviewerId: r.reviewerId,
      reviewerName: r.reviewer.fullName,
      reviewerPosition: r.reviewer.currentPosition?.title || "Lead Divisi",
      reviewerDepartment: r.reviewer.currentDepartment?.name || "PSPK",
      status: r.status,
      notes: r.notes,
      actionAt: r.actionAt ? r.actionAt.toISOString() : null,
    })),
  }));

  // Hitung ringkasan jam kerja
  const totalHoursApproved = items
    .filter((s) => s.status === "APPROVED")
    .reduce((sum, s) => sum + s.totalHours, 0);

  const totalHoursPending = items
    .filter((s) => s.status === "PENDING" || s.status === "IN_REVIEW")
    .reduce((sum, s) => sum + s.totalHours, 0);

  return {
    items,
    stats: {
      totalSubmissions: items.length,
      totalHoursApproved: Math.round(totalHoursApproved * 100) / 100,
      totalHoursPending: Math.round(totalHoursPending * 100) / 100,
      approvedCount: items.filter((s) => s.status === "APPROVED").length,
      pendingCount: items.filter((s) => s.status === "PENDING" || s.status === "IN_REVIEW").length,
    },
  };
}

/**
 * Mengambil daftar timesheet tim yang memerlukan review atau telah direview oleh manajer tertentu
 */
export async function getTimesheetSubmissionsForReviewer(
  reviewerId: string,
  options?: {
    status?: string;
    search?: string;
    year?: number;
    month?: number;
  },
) {
  const reviewerWhere: Prisma.TimesheetReviewerWhereInput = {
    reviewerId,
  };

  if (options?.status && options.status !== "ALL") {
    reviewerWhere.status = options.status as ReviewerStatus;
  }

  const submissionWhere: Prisma.TimesheetSubmissionWhereInput = {
    reviewers: {
      some: reviewerWhere,
    },
  };

  if (options?.year) {
    submissionWhere.periodYear = options.year;
  }
  if (options?.month && options.month > 0) {
    submissionWhere.periodMonth = options.month;
  }

  if (options?.search && options.search.trim() !== "") {
    const q = options.search.trim();
    submissionWhere.OR = [
      { title: { contains: q, mode: "insensitive" } },
      { employee: { fullName: { contains: q, mode: "insensitive" } } },
      { employee: { employeeNo: { contains: q, mode: "insensitive" } } },
    ];
  }

  const submissions = await prisma.timesheetSubmission.findMany({
    where: submissionWhere,
    include: {
      employee: {
        select: {
          fullName: true,
          employeeNo: true,
          currentPosition: { select: { title: true } },
          currentDepartment: { select: { name: true } },
        },
      },
      reviewers: {
        include: {
          reviewer: {
            select: {
              fullName: true,
              employeeNo: true,
              currentPosition: { select: { title: true } },
              currentDepartment: { select: { name: true } },
            },
          },
        },
        orderBy: { createdAt: "asc" },
      },
    },
    orderBy: [{ submittedAt: "desc" }],
  });

  const items: TimesheetSubmissionItem[] = submissions.map((s) => {
    const currentReviewerRecord = s.reviewers.find((r) => r.reviewerId === reviewerId);

    return {
      id: s.id,
      employeeId: s.employeeId,
      employeeName: s.employee.fullName,
      employeeNo: s.employee.employeeNo,
      employeeDepartment: s.employee.currentDepartment?.name || "PSPK",
      employeePosition: s.employee.currentPosition?.title || "Staf Riset",
      periodMonth: s.periodMonth,
      periodYear: s.periodYear,
      title: s.title,
      spreadsheetUrl: s.spreadsheetUrl ?? "",
      totalHours: Number(s.totalHours),
      description: s.description,
      status: s.status,
      submittedAt: s.submittedAt.toISOString(),
      approvedAt: s.approvedAt ? s.approvedAt.toISOString() : null,
      payrollPeriodId: s.payrollPeriodId,
      currentUserReviewerStatus: currentReviewerRecord?.status,
      currentUserReviewerNotes: currentReviewerRecord?.notes || null,
      reviewers: s.reviewers.map((r) => ({
        id: r.id,
        reviewerId: r.reviewerId,
        reviewerName: r.reviewer.fullName,
        reviewerPosition: r.reviewer.currentPosition?.title || "Lead Divisi",
        reviewerDepartment: r.reviewer.currentDepartment?.name || "PSPK",
        status: r.status,
        notes: r.notes,
        actionAt: r.actionAt ? r.actionAt.toISOString() : null,
      })),
    };
  });

  const needsReviewItems = items.filter(
    (i) => i.currentUserReviewerStatus === "PENDING" || i.currentUserReviewerStatus === "IN_REVIEW",
  );

  const approvedItems = items.filter((i) => i.currentUserReviewerStatus === "APPROVED");

  const rejectedItems = items.filter((i) => i.currentUserReviewerStatus === "REJECTED");

  const totalHoursPending = needsReviewItems.reduce((sum, i) => sum + i.totalHours, 0);
  const totalHoursApproved = approvedItems.reduce((sum, i) => sum + i.totalHours, 0);

  return {
    items,
    stats: {
      totalAssigned: items.length,
      needsReviewCount: needsReviewItems.length,
      pendingCount: needsReviewItems.length,
      approvedCount: approvedItems.length,
      rejectedCount: rejectedItems.length,
      totalHoursPending: Math.round(totalHoursPending * 100) / 100,
      totalHoursApproved: Math.round(totalHoursApproved * 100) / 100,
    },
  };
}

/**
 * Mengambil detail pengajuan timesheet
 */
export async function getTimesheetSubmissionDetail(submissionId: string) {
  const submission = await prisma.timesheetSubmission.findUnique({
    where: { id: submissionId },
    include: {
      employee: {
        select: {
          id: true,
          fullName: true,
          employeeNo: true,
          workEmail: true,
          currentPosition: { select: { title: true } },
          currentDepartment: { select: { name: true } },
          contracts: {
            where: { status: "ACTIVE" },
            select: { wageType: true, hourlyRate: true, type: true },
            take: 1,
          },
        },
      },
      reviewers: {
        include: {
          reviewer: {
            select: {
              id: true,
              fullName: true,
              employeeNo: true,
              currentPosition: { select: { title: true } },
              currentDepartment: { select: { name: true } },
            },
          },
        },
        orderBy: { createdAt: "asc" },
      },
      payrollPeriod: {
        select: { id: true, year: true, month: true, status: true },
      },
    },
  });

  if (!submission) return null;

  return {
    ...submission,
    totalHours: Number(submission.totalHours),
    contract: submission.employee.contracts[0]
      ? {
          wageType: submission.employee.contracts[0].wageType,
          hourlyRate: submission.employee.contracts[0].hourlyRate
            ? Number(submission.employee.contracts[0].hourlyRate)
            : null,
          type: submission.employee.contracts[0].type,
        }
      : null,
    reviewers: submission.reviewers.map((r) => ({
      id: r.id,
      reviewerId: r.reviewerId,
      reviewerName: r.reviewer.fullName,
      reviewerPosition: r.reviewer.currentPosition?.title || "Lead Divisi",
      reviewerDepartment: r.reviewer.currentDepartment?.name || "PSPK",
      status: r.status,
      notes: r.notes,
      actionAt: r.actionAt ? r.actionAt.toISOString() : null,
    })),
  };
}

/**
 * Mengambil daftar atasan / lead / manajer yang dapat dipilih staf sebagai reviewer timesheet
 */
export async function getEligibleReviewers(excludeEmployeeId?: string) {
  const where: Prisma.EmployeeWhereInput = {
    status: "ACTIVE",
  };

  if (excludeEmployeeId) {
    where.id = { not: excludeEmployeeId };
  }

  // Pilih pegawai yang memiliki jabatan Manajer, Direktur, Lead, atau berada di role manager/admin_hr
  const employees = await prisma.employee.findMany({
    where,
    select: {
      id: true,
      fullName: true,
      employeeNo: true,
      currentPosition: {
        select: { title: true },
      },
      currentDepartment: {
        select: { id: true, name: true },
      },
      user: {
        select: {
          roles: {
            select: { role: { select: { key: true } } },
          },
        },
      },
    },
    orderBy: { fullName: "asc" },
  });

  // Urutkan atau tandai yang memiliki role manager atau admin_hr di prioritas atas
  return employees.map((emp) => {
    const roles = emp.user?.roles.map((r) => r.role.key) || [];
    const isLeadOrManager =
      roles.includes("manager") ||
      roles.includes("admin_hr") ||
      roles.includes("super_admin") ||
      (emp.currentPosition?.title || "").toLowerCase().includes("lead") ||
      (emp.currentPosition?.title || "").toLowerCase().includes("manajer") ||
      (emp.currentPosition?.title || "").toLowerCase().includes("direktur") ||
      (emp.currentPosition?.title || "").toLowerCase().includes("kepala");

    return {
      id: emp.id,
      fullName: emp.fullName,
      employeeNo: emp.employeeNo,
      positionTitle: emp.currentPosition?.title || "Pegawai",
      departmentName: emp.currentDepartment?.name || "PSPK",
      isLeadOrManager,
    };
  });
}

export interface PayrollTimesheetBlocker {
  employeeId: string;
  employeeName: string;
  employeeNo: string;
  submissionId?: string;
  submissionTitle?: string;
  totalHours?: number;
  reason: "MISSING_TIMESHEET" | "PENDING_APPROVAL";
  pendingReviewers: string[]; // Daftar nama atasan yang belum ACC
}

/**
 * Validasi timesheet freelance sebelum kalkulasi payroll periode tertentu
 */
export async function getTimesheetValidationForPayroll(year: number, month: number) {
  // 1. Ambil seluruh pegawai aktif yang memiliki kontrak aktif bertipe wageType: HOURLY
  const hourlyEmployees = await prisma.employee.findMany({
    where: {
      status: "ACTIVE",
      contracts: {
        some: {
          status: "ACTIVE",
          wageType: "HOURLY",
        },
      },
    },
    select: {
      id: true,
      fullName: true,
      employeeNo: true,
      contracts: {
        where: { status: "ACTIVE", wageType: "HOURLY" },
        select: { hourlyRate: true },
        take: 1,
      },
    },
    orderBy: { fullName: "asc" },
  });

  if (hourlyEmployees.length === 0) {
    return {
      canProceed: true,
      totalHourlyEmployees: 0,
      approvedTimesheetsCount: 0,
      blockers: [],
    };
  }

  // 2. Ambil seluruh pengajuan timesheet untuk periode bulan & tahun ini
  const submissions = await prisma.timesheetSubmission.findMany({
    where: {
      periodYear: year,
      periodMonth: month,
      employeeId: { in: hourlyEmployees.map((e) => e.id) },
    },
    include: {
      reviewers: {
        include: {
          reviewer: {
            select: { fullName: true },
          },
        },
      },
    },
  });

  const submissionMap = new Map<string, (typeof submissions)[0]>();
  for (const s of submissions) {
    submissionMap.set(s.employeeId, s);
  }

  const blockers: PayrollTimesheetBlocker[] = [];
  let approvedCount = 0;

  for (const emp of hourlyEmployees) {
    const sub = submissionMap.get(emp.id);

    if (!sub) {
      blockers.push({
        employeeId: emp.id,
        employeeName: emp.fullName,
        employeeNo: emp.employeeNo,
        reason: "MISSING_TIMESHEET",
        pendingReviewers: [],
      });
    } else if (sub.status !== "APPROVED") {
      const pendingNames = sub.reviewers
        .filter((r) => r.status !== "APPROVED")
        .map((r) => r.reviewer.fullName);

      blockers.push({
        employeeId: emp.id,
        employeeName: emp.fullName,
        employeeNo: emp.employeeNo,
        submissionId: sub.id,
        submissionTitle: sub.title,
        totalHours: Number(sub.totalHours),
        reason: "PENDING_APPROVAL",
        pendingReviewers: pendingNames,
      });
    } else {
      approvedCount++;
    }
  }

  return {
    canProceed: blockers.length === 0,
    totalHourlyEmployees: hourlyEmployees.length,
    approvedTimesheetsCount: approvedCount,
    blockers,
  };
}

// ============================================================================
// TIMESHEET V2 — QUERIES ENTRI HARIAN & RINGKASAN PERIODE
// ============================================================================

export interface TimesheetEntryAttachmentItem {
  id: string;
  type: "FILE" | "IMAGE" | "LINK";
  storageKey: string | null;
  url: string | null;
  fileName: string | null;
  mimeType: string | null;
  sizeBytes: number | null;
}

export interface TimesheetEntryItem {
  id: string;
  employeeId: string;
  workDate: string; // YYYY-MM-DD
  startMinute: number | null;
  endMinute: number | null;
  durationMinutes: number;
  description: string;
  projectTag: string | null;
  isLate: boolean;
  lateReason: string | null;
  submissionId: string | null;
  submissionStatus: TimesheetStatus | null;
  isLocked: boolean;
  attachments: TimesheetEntryAttachmentItem[];
  createdAt: string;
}

export interface TimesheetDaySummary {
  workDate: string; // YYYY-MM-DD
  totalMinutes: number;
  entryCount: number;
  hasLate: boolean;
  isLocked: boolean;
  submissionId: string | null;
  submissionStatus: TimesheetStatus | null;
}

export interface TimesheetPeriodPreview {
  period: TimesheetPeriod;
  totalMinutes: number;
  totalHours: number;
  filledDaysCount: number;
  expectedWorkingDaysCount: number;
  emptyWorkingDaysCount: number;
  lateEntriesCount: number;
  activeSubmission: {
    id: string;
    status: TimesheetStatus;
    title: string;
    revisionCount: number;
  } | null;
}

/**
 * Mengambil ringkasan per hari dalam satu periode memakai query agregasi tunggal + metadata status.
 */
export async function getTimesheetDaySummaries(
  employeeId: string,
  startStr: string,
  endStr: string,
): Promise<TimesheetDaySummary[]> {
  const startUtc = isoDateToUtcDate(startStr);
  const endUtc = isoDateToUtcDate(endStr);

  const [grouped, entriesMeta] = await Promise.all([
    prisma.timesheetEntry.groupBy({
      by: ["workDate"],
      where: {
        employeeId,
        workDate: { gte: startUtc, lte: endUtc },
      },
      _sum: { durationMinutes: true },
      _count: { id: true },
      orderBy: { workDate: "desc" },
    }),
    prisma.timesheetEntry.findMany({
      where: {
        employeeId,
        workDate: { gte: startUtc, lte: endUtc },
      },
      select: {
        workDate: true,
        isLate: true,
        submissionId: true,
        submission: { select: { status: true } },
      },
    }),
  ]);

  const metaByDate = new Map<
    string,
    { hasLate: boolean; submissionId: string | null; submissionStatus: TimesheetStatus | null }
  >();

  for (const m of entriesMeta) {
    const key = utcDateToIsoString(m.workDate);
    const cur = metaByDate.get(key) ?? {
      hasLate: false,
      submissionId: null,
      submissionStatus: null,
    };
    if (m.isLate) cur.hasLate = true;
    if (m.submissionId) {
      cur.submissionId = m.submissionId;
      cur.submissionStatus = m.submission?.status ?? null;
    }
    metaByDate.set(key, cur);
  }

  return grouped.map((g) => {
    const dateKey = utcDateToIsoString(g.workDate);
    const meta = metaByDate.get(dateKey);
    const submissionStatus = meta?.submissionStatus ?? null;
    const isLocked = Boolean(
      meta?.submissionId && submissionStatus !== "REVISION_REQUESTED",
    );

    return {
      workDate: dateKey,
      totalMinutes: g._sum.durationMinutes ?? 0,
      entryCount: g._count.id,
      hasLate: meta?.hasLate ?? false,
      isLocked,
      submissionId: meta?.submissionId ?? null,
      submissionStatus,
    };
  });
}

/**
 * Mengambil rincian entri untuk satu tanggal tertentu (lazy-load saat accordion/hari dibuka).
 */
export async function getTimesheetEntriesByDate(
  employeeId: string,
  dateStr: string,
): Promise<TimesheetEntryItem[]> {
  const workDateUtc = isoDateToUtcDate(dateStr);

  const entries = await prisma.timesheetEntry.findMany({
    where: {
      employeeId,
      workDate: workDateUtc,
    },
    include: {
      submission: { select: { status: true } },
      attachments: { orderBy: { createdAt: "asc" } },
    },
    orderBy: [{ startMinute: "asc" }, { createdAt: "asc" }],
  });

  return entries.map((e) => {
    const subStatus = e.submission?.status ?? null;
    return {
      id: e.id,
      employeeId: e.employeeId,
      workDate: utcDateToIsoString(e.workDate),
      startMinute: e.startMinute,
      endMinute: e.endMinute,
      durationMinutes: e.durationMinutes,
      description: e.description,
      projectTag: e.projectTag,
      isLate: e.isLate,
      lateReason: e.lateReason,
      submissionId: e.submissionId,
      submissionStatus: subStatus,
      isLocked: Boolean(e.submissionId && subStatus !== "REVISION_REQUESTED"),
      attachments: e.attachments.map((a) => ({
        id: a.id,
        type: a.type,
        storageKey: a.storageKey,
        url: a.url,
        fileName: a.fileName,
        mimeType: a.mimeType,
        sizeBytes: a.sizeBytes,
      })),
      createdAt: e.createdAt.toISOString(),
    };
  });
}

/**
 * Mengambil pratinjau metrik periode (total jam, hari terisi, hari kerja kosong, entri terlambat).
 */
export async function getTimesheetPeriodPreview(
  employeeId: string,
  period: TimesheetPeriod,
): Promise<TimesheetPeriodPreview> {
  const startUtc = isoDateToUtcDate(period.start);
  const endUtc = isoDateToUtcDate(period.end);

  const [entries, workSchedule, holidays, activeSubmission] = await Promise.all([
    prisma.timesheetEntry.findMany({
      where: {
        employeeId,
        workDate: { gte: startUtc, lte: endUtc },
      },
      select: { workDate: true, durationMinutes: true, isLate: true },
    }),
    prisma.workScheduleSetting.findFirst({
      where: { isDefault: true },
      select: { workingDays: true },
    }),
    prisma.holiday.findMany({
      where: { date: { gte: startUtc, lte: endUtc } },
      select: { date: true },
    }),
    prisma.timesheetSubmission.findFirst({
      where: {
        employeeId,
        periodYear: period.payrollYear,
        periodMonth: period.payrollMonth,
        status: { in: ["PENDING", "IN_REVIEW", "REVISION_REQUESTED", "APPROVED"] },
      },
      select: { id: true, status: true, title: true, revisionCount: true },
      orderBy: { submittedAt: "desc" },
    }),
  ]);

  const workingDayIndices = workSchedule?.workingDays ?? [1, 2, 3, 4, 5];
  const holidaySet = new Set(holidays.map((h) => utcDateToIsoString(h.date)));
  const filledDaySet = new Set<string>();

  let totalMinutes = 0;
  let lateEntriesCount = 0;
  for (const e of entries) {
    totalMinutes += e.durationMinutes;
    if (e.isLate) lateEntriesCount++;
    filledDaySet.add(utcDateToIsoString(e.workDate));
  }

  let expectedWorkingDaysCount = 0;
  let emptyWorkingDaysCount = 0;

  for (let ms = startUtc.getTime(); ms <= endUtc.getTime(); ms += 86_400_000) {
    const dt = new Date(ms);
    const iso = utcDateToIsoString(dt);
    const dayOfWeek = dt.getUTCDay();
    if (workingDayIndices.includes(dayOfWeek) && !holidaySet.has(iso)) {
      expectedWorkingDaysCount++;
      if (!filledDaySet.has(iso)) {
        emptyWorkingDaysCount++;
      }
    }
  }

  return {
    period,
    totalMinutes,
    totalHours: Math.round((totalMinutes / 60) * 100) / 100,
    filledDaysCount: filledDaySet.size,
    expectedWorkingDaysCount,
    emptyWorkingDaysCount,
    lateEntriesCount,
    activeSubmission,
  };
}
