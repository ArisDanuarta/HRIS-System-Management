import {
  prisma,
  Prisma,
  TimesheetStatus,
  ReviewerStatus,
  type TimesheetSource,
  type TimesheetEventAction,
  type TimesheetPeriod,
} from "@pspk/db";
import { assertCan, can, type AuthContext } from "@pspk/rbac";
import { isoDateToUtcDate, utcDateToIsoString } from "../services/timesheet-entry.service";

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

export interface TimesheetReviewEventItem {
  id: string;
  submissionId: string;
  actorId: string;
  actorName: string;
  action: TimesheetEventAction;
  notes: string | null;
  dayNotes: Array<{ date: string; note: string }> | null;
  meta: Record<string, unknown> | null;
  createdAt: string;
}

export interface TimesheetSubmissionItem {
  id: string;
  employeeId: string;
  employeeName: string;
  employeeNo: string;
  employeeDepartment: string;
  employeePosition: string;
  source: TimesheetSource;
  periodMonth: number;
  periodYear: number;
  periodStart: string | null;
  periodEnd: string | null;
  title: string;
  spreadsheetUrl: string;
  totalHours: number;
  totalMinutes: number | null;
  revisionCount: number;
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
    take: 200,
  });

  const items: TimesheetSubmissionItem[] = submissions.map((s) => ({
    id: s.id,
    employeeId: s.employeeId,
    employeeName: s.employee.fullName,
    employeeNo: s.employee.employeeNo,
    employeeDepartment: s.employee.currentDepartment?.name || "PSPK",
    employeePosition: s.employee.currentPosition?.title || "Staf Riset",
    source: s.source,
    periodMonth: s.periodMonth,
    periodYear: s.periodYear,
    periodStart: s.periodStart ? utcDateToIsoString(s.periodStart) : null,
    periodEnd: s.periodEnd ? utcDateToIsoString(s.periodEnd) : null,
    title: s.title,
    spreadsheetUrl: s.spreadsheetUrl ?? "",
    totalHours: Number(s.totalHours),
    totalMinutes: s.totalMinutes,
    revisionCount: s.revisionCount,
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
    take: 200,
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
      source: s.source,
      periodMonth: s.periodMonth,
      periodYear: s.periodYear,
      periodStart: s.periodStart ? utcDateToIsoString(s.periodStart) : null,
      periodEnd: s.periodEnd ? utcDateToIsoString(s.periodEnd) : null,
      title: s.title,
      spreadsheetUrl: s.spreadsheetUrl ?? "",
      totalHours: Number(s.totalHours),
      totalMinutes: s.totalMinutes,
      revisionCount: s.revisionCount,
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
 * Mengambil detail pengajuan timesheet beserta entri harian dan timeline event.
 * Memverifikasi akses bila `viewer` diberikan (pemilik, penilai terdaftar, atau izin read:all).
 */
export async function getTimesheetSubmissionDetail(submissionId: string, viewer?: AuthContext) {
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
      entries: {
        include: {
          attachments: { orderBy: { createdAt: "asc" } },
        },
        orderBy: [{ workDate: "asc" }, { startMinute: "asc" }],
      },
      events: {
        orderBy: { createdAt: "desc" },
      },
      payrollPeriod: {
        select: { id: true, year: true, month: true, status: true },
      },
    },
  });

  if (!submission) return null;

  if (viewer) {
    const isOwner = viewer.employeeId === submission.employeeId;
    const isReviewer = submission.reviewers.some((r) => r.reviewerId === viewer.employeeId);
    const canReadAll = can(viewer, "hris.timesheet.read:all");
    if (!isOwner && !isReviewer && !canReadAll) {
      throw new Error("Anda tidak memiliki hak untuk mengakses detail timesheet ini.");
    }
  }

  // Petakan nama aktor event
  const actorIds = Array.from(new Set(submission.events.map((e) => e.actorId)));
  const actorEmployees =
    actorIds.length > 0
      ? await prisma.employee.findMany({
          where: { id: { in: actorIds } },
          select: { id: true, fullName: true },
        })
      : [];
  const actorNameMap = new Map(actorEmployees.map((a) => [a.id, a.fullName]));

  return {
    id: submission.id,
    employeeId: submission.employeeId,
    employeeName: submission.employee.fullName,
    employeeNo: submission.employee.employeeNo,
    employeeDepartment: submission.employee.currentDepartment?.name || "PSPK",
    employeePosition: submission.employee.currentPosition?.title || "Staf Riset",
    source: submission.source,
    periodMonth: submission.periodMonth,
    periodYear: submission.periodYear,
    periodStart: submission.periodStart ? utcDateToIsoString(submission.periodStart) : null,
    periodEnd: submission.periodEnd ? utcDateToIsoString(submission.periodEnd) : null,
    title: submission.title,
    spreadsheetUrl: submission.spreadsheetUrl ?? "",
    totalHours: Number(submission.totalHours),
    totalMinutes: submission.totalMinutes,
    revisionCount: submission.revisionCount,
    description: submission.description,
    status: submission.status,
    submittedAt: submission.submittedAt.toISOString(),
    approvedAt: submission.approvedAt ? submission.approvedAt.toISOString() : null,
    payrollPeriodId: submission.payrollPeriodId,
    payrollPeriod: submission.payrollPeriod,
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
    entries: submission.entries.map((e) => ({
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
      submissionStatus: submission.status,
      isLocked: submission.status !== "REVISION_REQUESTED",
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
    })),
    events: submission.events.map((ev): TimesheetReviewEventItem => ({
      id: ev.id,
      submissionId: ev.submissionId,
      actorId: ev.actorId,
      actorName: actorNameMap.get(ev.actorId) || "Sistem / Admin",
      action: ev.action,
      notes: ev.notes,
      dayNotes: Array.isArray(ev.dayNotes)
        ? (ev.dayNotes as Array<{ date: string; note: string }>)
        : null,
      meta: (ev.meta as Record<string, unknown> | null) ?? null,
      createdAt: ev.createdAt.toISOString(),
    })),
  };
}

export type TimesheetSubmissionDetail = NonNullable<
  Awaited<ReturnType<typeof getTimesheetSubmissionDetail>>
>;

/**
 * Mengambil daftar penilai yang memenuhi syarat: HANYA pegawai ACTIVE dengan izin hris.timesheet.review:team (TS-03).
 */
export async function getEligibleReviewers(excludeEmployeeId?: string, directManagerId?: string | null) {
  const where: Prisma.EmployeeWhereInput = {
    status: "ACTIVE",
    user: {
      isActive: true,
      roles: {
        some: {
          role: {
            OR: [
              { key: "super_admin" },
              {
                permissions: {
                  some: {
                    permission: { key: "hris.timesheet.review:team" },
                  },
                },
              },
            ],
          },
        },
      },
    },
  };

  if (excludeEmployeeId) {
    where.id = { not: excludeEmployeeId };
  }

  const employees = await prisma.employee.findMany({
    where,
    select: {
      id: true,
      fullName: true,
      employeeNo: true,
      currentPosition: { select: { title: true } },
      currentDepartment: { select: { id: true, name: true } },
    },
    orderBy: { fullName: "asc" },
  });

  const mapped = employees.map((emp) => ({
    id: emp.id,
    fullName: emp.fullName,
    employeeNo: emp.employeeNo,
    positionTitle: emp.currentPosition?.title || "Lead / Manajer",
    departmentName: emp.currentDepartment?.name || "PSPK",
    isLeadOrManager: true,
    isDirectManager: Boolean(directManagerId && emp.id === directManagerId),
  }));

  mapped.sort((a, b) => Number(b.isDirectManager) - Number(a.isDirectManager));
  return mapped;
}

/**
 * Mengambil seluruh pengajuan timesheet organisasi untuk Monitoring HR (wajib izin hris.timesheet.read:all, TS-01).
 */
export async function getTimesheetOrganizationOverview(
  actorCtx: AuthContext,
  filters?: {
    year?: number;
    month?: number;
    status?: string;
    departmentId?: string;
    search?: string;
  },
): Promise<{ items: TimesheetSubmissionItem[] }> {
  assertCan(actorCtx, "hris.timesheet.read:all");

  const where: Prisma.TimesheetSubmissionWhereInput = {};
  if (filters?.year) where.periodYear = filters.year;
  if (filters?.month && filters.month > 0) where.periodMonth = filters.month;
  if (filters?.status && filters.status !== "ALL") {
    where.status = filters.status as TimesheetStatus;
  }
  if (filters?.departmentId && filters.departmentId !== "ALL") {
    where.employee = { currentDepartmentId: filters.departmentId };
  }
  if (filters?.search && filters.search.trim()) {
    const q = filters.search.trim();
    where.OR = [
      { title: { contains: q, mode: "insensitive" } },
      { employee: { fullName: { contains: q, mode: "insensitive" } } },
      { employee: { employeeNo: { contains: q, mode: "insensitive" } } },
    ];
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
              currentPosition: { select: { title: true } },
              currentDepartment: { select: { name: true } },
            },
          },
        },
        orderBy: { createdAt: "asc" },
      },
    },
    orderBy: [{ submittedAt: "desc" }],
    take: 200,
  });

  return {
    items: submissions.map((s) => ({
      id: s.id,
      employeeId: s.employeeId,
      employeeName: s.employee.fullName,
      employeeNo: s.employee.employeeNo,
      employeeDepartment: s.employee.currentDepartment?.name || "PSPK",
      employeePosition: s.employee.currentPosition?.title || "Staf Riset",
      source: s.source,
      periodMonth: s.periodMonth,
      periodYear: s.periodYear,
      periodStart: s.periodStart ? utcDateToIsoString(s.periodStart) : null,
      periodEnd: s.periodEnd ? utcDateToIsoString(s.periodEnd) : null,
      title: s.title,
      spreadsheetUrl: s.spreadsheetUrl ?? "",
      totalHours: Number(s.totalHours),
      totalMinutes: s.totalMinutes,
      revisionCount: s.revisionCount,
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
    })),
  };
}

/**
 * Mengambil daftar pegawai HOURLY aktif yang belum memiliki pengajuan aktif pada periode tertentu.
 */
export async function getMissingTimesheets(
  actorCtx: AuthContext,
  period: { payrollYear: number; payrollMonth: number },
) {
  assertCan(actorCtx, "hris.timesheet.read:all");

  const hourlyEmployees = await prisma.employee.findMany({
    where: {
      status: "ACTIVE",
      contracts: {
        some: { status: "ACTIVE", wageType: "HOURLY" },
      },
    },
    select: {
      id: true,
      fullName: true,
      employeeNo: true,
      currentDepartment: { select: { name: true } },
    },
    orderBy: { fullName: "asc" },
  });

  if (hourlyEmployees.length === 0) return [];

  const activeSubs = await prisma.timesheetSubmission.findMany({
    where: {
      employeeId: { in: hourlyEmployees.map((e) => e.id) },
      periodYear: period.payrollYear,
      periodMonth: period.payrollMonth,
      status: { in: ["PENDING", "IN_REVIEW", "REVISION_REQUESTED", "APPROVED"] },
    },
    select: { employeeId: true },
  });

  const submittedSet = new Set(activeSubs.map((s) => s.employeeId));
  return hourlyEmployees
    .filter((e) => !submittedSet.has(e.id))
    .map((e) => ({
      employeeId: e.id,
      employeeName: e.fullName,
      employeeNo: e.employeeNo,
      departmentName: e.currentDepartment?.name || "PSPK",
    }));
}

export interface PayrollTimesheetBlocker {
  employeeId: string;
  employeeName: string;
  employeeNo: string;
  submissionId?: string;
  submissionTitle?: string;
  submissionStatus?: TimesheetStatus;
  totalHours?: number;
  reason: "MISSING_TIMESHEET" | "PENDING_APPROVAL";
  pendingReviewers: string[]; // Daftar nama penilai yang belum menyetujui
}

/**
 * Validasi timesheet freelance sebelum kalkulasi payroll periode tertentu
 */
export async function getTimesheetValidationForPayroll(
  year: number,
  month: number,
  kind: "REGULAR" | "THR" = "REGULAR",
) {
  if (kind !== "REGULAR") {
    return {
      canProceed: true,
      totalHourlyEmployees: 0,
      approvedTimesheetsCount: 0,
      blockers: [],
    };
  }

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

  // 2. Ambil seluruh pengajuan timesheet untuk periode bulan & tahun ini terurut deterministik (terbaru lebih dulu)
  const submissions = await prisma.timesheetSubmission.findMany({
    where: {
      periodYear: year,
      periodMonth: month,
      employeeId: { in: hourlyEmployees.map((e) => e.id) },
    },
    orderBy: [{ submittedAt: "desc" }],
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

  // Kelompokkan per pegawai & pilih pengajuan paling relevan secara deterministik:
  // Prioritas: APPROVED terbaru -> aktif (PENDING / IN_REVIEW / REVISION_REQUESTED) terbaru -> REJECTED terbaru
  const groupedByEmployee = new Map<string, typeof submissions>();
  for (const s of submissions) {
    const arr = groupedByEmployee.get(s.employeeId) ?? [];
    arr.push(s);
    groupedByEmployee.set(s.employeeId, arr);
  }

  const blockers: PayrollTimesheetBlocker[] = [];
  let approvedCount = 0;

  for (const emp of hourlyEmployees) {
    const list = groupedByEmployee.get(emp.id) ?? [];
    // Jika pegawai sudah memiliki pengajuan in-app (ENTRY), prioritaskan kelompok ENTRY
    // agar record SPREADSHEET lama di bulan yang sama tidak menutupi pengajuan ENTRY yang masih PENDING.
    const entrySubs = list.filter((s) => s.source === "ENTRY");
    const candidateList = entrySubs.length > 0 ? entrySubs : list;

    const approvedSub = candidateList.find((s) => s.status === "APPROVED");
    if (approvedSub) {
      approvedCount++;
      continue;
    }

    const activeSub = candidateList.find(
      (s) =>
        s.status === "PENDING" ||
        s.status === "IN_REVIEW" ||
        s.status === "REVISION_REQUESTED",
    );

    if (activeSub) {
      const pendingNames = activeSub.reviewers
        .filter((r) => r.status !== "APPROVED")
        .map((r) => r.reviewer.fullName);

      blockers.push({
        employeeId: emp.id,
        employeeName: emp.fullName,
        employeeNo: emp.employeeNo,
        submissionId: activeSub.id,
        submissionTitle: activeSub.title,
        submissionStatus: activeSub.status,
        totalHours: Number(activeSub.totalHours),
        reason: "PENDING_APPROVAL",
        pendingReviewers: pendingNames,
      });
      continue;
    }

    const rejectedSub = candidateList.find((s) => s.status === "REJECTED");
    blockers.push({
      employeeId: emp.id,
      employeeName: emp.fullName,
      employeeNo: emp.employeeNo,
      submissionId: rejectedSub?.id,
      submissionTitle: rejectedSub?.title,
      submissionStatus: rejectedSub?.status,
      reason: "MISSING_TIMESHEET",
      pendingReviewers: [],
    });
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
