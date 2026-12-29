import {
  prisma,
  diffCalendarDays,
  getTodayDateStringInTimeZone,
  type Prisma,
  type PrismaClient,
} from "@pspk/db";

export interface ReadinessItem {
  key: string;
  label: string;
  href?: string;
}

type DbClient = PrismaClient | Prisma.TransactionClient;

/**
 * Mengaudit dampak penonaktifan pegawai ke modul lain (bagian 11 spesifikasi).
 * Mengembalikan daftar peringatan (konfirmasi HR, bukan pemblokir) tanpa memuat data sensitif.
 */
export async function getOffboardingImpact(
  caseId: string,
  db: DbClient = prisma,
): Promise<ReadinessItem[]> {
  const caseRow = await db.offboardingCase.findUnique({
    where: { id: caseId },
    select: {
      id: true,
      employeeId: true,
      type: true,
      requestedLastDate: true,
      hasServiceBond: true,
      exitInterview: {
        select: {
          scheduledAt: true,
          completedAt: true,
        },
      },
    },
  });

  if (!caseRow) {
    throw new Error("Kasus offboarding tidak ditemukan.");
  }

  const lastDateStr = caseRow.requestedLastDate.toISOString().slice(0, 10);
  const [yearStr, monthStr] = lastDateStr.split("-");
  const lastYear = Number(yearStr);
  const lastMonth = Number(monthStr);

  const [
    directReportsCount,
    pendingTimesheetReviews,
    pendingLeavesCount,
    openPerformanceReviews,
    openApplicationsCount,
    payrollPeriod,
    activeFixedTermContract,
  ] = await Promise.all([
    db.employee.count({
      where: {
        managerId: caseRow.employeeId,
        deletedAt: null,
        status: { in: ["ACTIVE", "PROBATION", "ON_LEAVE"] },
      },
    }),
    db.timesheetReviewer.count({
      where: {
        reviewerId: caseRow.employeeId,
        status: { in: ["PENDING", "IN_REVIEW"] },
        submission: {
          status: { in: ["PENDING", "IN_REVIEW"] },
        },
      },
    }),
    db.leaveRequest.count({
      where: {
        status: "PENDING",
        OR: [
          { employeeId: caseRow.employeeId },
          { employee: { managerId: caseRow.employeeId } },
        ],
      },
    }),
    db.performanceReview.count({
      where: {
        reviewerId: caseRow.employeeId,
        status: { in: ["DRAFT", "SELF_REVIEW", "MANAGER_REVIEW"] },
        period: { status: "OPEN" },
      },
    }),
    db.application.count({
      where: {
        assignedReviewerId: caseRow.employeeId,
        stage: { in: ["APPLIED", "SCREENING", "INTERVIEW", "OFFER"] },
      },
    }),
    db.payrollPeriod.findUnique({
      where: {
        year_month_kind: {
          year: lastYear,
          month: lastMonth,
          kind: "REGULAR",
        },
      },
      select: { id: true, status: true },
    }),
    caseRow.type === "RESIGNATION"
      ? db.employmentContract.findFirst({
          where: {
            employeeId: caseRow.employeeId,
            status: "ACTIVE",
            type: "FIXED_TERM",
          },
          select: { id: true },
        })
      : Promise.resolve(null),
  ]);

  const warnings: ReadinessItem[] = [];

  if (directReportsCount > 0) {
    warnings.push({
      key: "direct_reports",
      label: `Terdapat ${directReportsCount} bawahan langsung aktif yang memerlukan penetapan atasan pengganti.`,
      href: "/karyawan",
    });
  }

  if (pendingTimesheetReviews > 0) {
    warnings.push({
      key: "timesheet_reviewer",
      label: `Terdapat ${pendingTimesheetReviews} pengajuan timesheet yang masih menunggu peninjauan pegawai ini.`,
      href: "/timesheet",
    });
  }

  if (pendingLeavesCount > 0) {
    warnings.push({
      key: "pending_leave",
      label: `Terdapat ${pendingLeavesCount} pengajuan cuti berstatus menunggu (milik sendiri atau bawahan) yang perlu dialihkan atau ditutup.`,
      href: "/cuti/persetujuan",
    });
  }

  if (openPerformanceReviews > 0) {
    warnings.push({
      key: "performance_review",
      label: `Terdapat ${openPerformanceReviews} evaluasi kinerja terbuka yang menugaskan pegawai ini sebagai penilai.`,
      href: "/kinerja",
    });
  }

  if (openApplicationsCount > 0) {
    warnings.push({
      key: "recruitment_reviewer",
      label: `Terdapat ${openApplicationsCount} lamaran rekrutmen aktif yang menugaskan pegawai ini sebagai peninjau.`,
      href: "/rekrutmen",
    });
  }

  if (!payrollPeriod || (payrollPeriod.status !== "PUBLISHED" && payrollPeriod.status !== "LOCKED")) {
    warnings.push({
      key: "payroll_period",
      label:
        "Hak akhir pada periode penggajian bulan terakhir bekerja belum diterbitkan. Pastikan proses payroll diperiksa.",
      href: "/payroll",
    });
  }

  if (caseRow.type === "RESIGNATION" && activeFixedTermContract) {
    warnings.push({
      key: "pkwt_resign",
      label:
        "Pegawai berkontrak PKWT mengajukan pengunduran diri. Periksa klausul kontrak dan kompensasi PKWT.",
      href: `/karyawan/${caseRow.employeeId}`,
    });
  }

  if (caseRow.hasServiceBond) {
    warnings.push({
      key: "service_bond",
      label:
        "Pegawai tercatat terikat ikatan dinas. Pastikan penyelesaian kewajiban sesuai perjanjian lembaga.",
    });
  }

  if (caseRow.exitInterview?.scheduledAt && !caseRow.exitInterview.completedAt) {
    const scheduledDateStr = getTodayDateStringInTimeZone(
      "Asia/Jakarta",
      caseRow.exitInterview.scheduledAt,
    );
    const daysBeforeLast = diffCalendarDays(scheduledDateStr, lastDateStr);
    if (daysBeforeLast < 3) {
      warnings.push({
        key: "interview_late",
        label:
          "Jadwal exit interview kurang dari H-3 sebelum tanggal terakhir bekerja. Pertimbangkan penjadwalan ulang.",
        href: `/offboarding/${caseId}?tab=exit-interview`,
      });
    }
  }

  return warnings;
}
