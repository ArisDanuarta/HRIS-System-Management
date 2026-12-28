import React from "react";
import Link from "next/link";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getSession, getUserProfile, getAuthContext } from "@pspk/auth";
import { can } from "@pspk/rbac";
import { canUseTimesheet } from "@/lib/timesheet-access";
import {
  prisma,
  getModuleFlags,
  isModuleActive,
  getTimesheetConfig,
  getAvailableTimesheetPeriods,
  getTimesheetPeriod,
  getTodayDateStringInTimeZone,
} from "@pspk/db";
import { Clock, Fingerprint, LayoutDashboard, AlertCircle } from "lucide-react";
import {
  getTimesheetSubmissionsByEmployee,
  getEligibleReviewers,
  getTimesheetDaySummaries,
  getTimesheetEntriesByDate,
  getTimesheetPeriodPreview,
} from "@/server/queries/timesheet.queries";
import { TimesheetView } from "@/components/timesheet/timesheet-view";
import { UnlinkedEmployeeNotice } from "@/components/dashboard/unlinked-employee-notice";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Timesheet Saya - HRIS PSPK",
  description: "Pencatatan jam kerja harian dan pengajuan timesheet pegawai kontrak per jam PSPK",
};

export default async function TimesheetPage(props: {
  searchParams?: Promise<{ period?: string; tab?: string }>;
}) {
  const reqHeaders = await headers();
  const session = await getSession(reqHeaders);

  if (!session?.user) {
    redirect("/login");
  }

  // Ambil module flags, auth context, profil, dan config timesheet secara paralel
  const [moduleFlags, ctx, userProfile, config] = await Promise.all([
    getModuleFlags(prisma),
    getAuthContext(session.user.id),
    getUserProfile(session.user.id),
    getTimesheetConfig(prisma),
  ]);

  if (!isModuleActive(moduleFlags, "timesheet")) {
    redirect("/dashboard");
  }

  if (!ctx || !ctx.employeeId || !userProfile?.employee) {
    return <UnlinkedEmployeeNotice roleName="Pegawai" />;
  }

  // Ambil kontrak aktif, status timesheetEnabled, dan riwayat timesheet secara paralel
  const [activeContract, employeeRecord, entryCount, submissionCount] = await Promise.all([
    prisma.employmentContract.findFirst({
      where: {
        employeeId: ctx.employeeId,
        status: "ACTIVE",
      },
      select: {
        wageType: true,
        hourlyRate: true,
        type: true,
      },
      orderBy: { startDate: "desc" },
    }),
    prisma.employee.findUnique({
      where: { id: ctx.employeeId },
      select: { managerId: true, timesheetEnabled: true },
    }),
    prisma.timesheetEntry.count({
      where: { employeeId: ctx.employeeId },
    }),
    prisma.timesheetSubmission.count({
      where: { employeeId: ctx.employeeId },
    }),
  ]);

  const hasTimesheetAccess = canUseTimesheet({
    wageType: activeContract?.wageType,
    timesheetEnabled: employeeRecord?.timesheetEnabled,
  });
  const hasHistory = entryCount > 0 || submissionCount > 0;

  // Periksa apakah pengguna memiliki peran/hak untuk melakukan review persetujuan timesheet
  const canReview =
    can(ctx, "hris.timesheet.review:team") ||
    ctx.roles.includes("manager") ||
    ctx.roles.includes("admin_hr") ||
    ctx.roles.includes("super_admin");

  // Jika tidak punya akses timesheet & tidak punya riwayat, tapi berwenang review,
  // arahkan ke halaman Persetujuan Timesheet
  if (!hasTimesheetAccess && !hasHistory && canReview) {
    redirect("/timesheet/persetujuan");
  }

  // Jika tidak punya akses timesheet dan tidak punya riwayat (serta bukan reviewer)
  if (!hasTimesheetAccess && !hasHistory) {
    return (
      <div className="max-w-2xl mx-auto py-12 px-4">
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-8 text-center space-y-5 animate-in fade-in duration-200">
          <div className="w-16 h-16 rounded-2xl bg-amber-50 border border-amber-200/80 text-amber-700 mx-auto flex items-center justify-center">
            <Clock className="w-8 h-8" />
          </div>

          <div className="space-y-2">
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-slate-100 text-slate-700 text-xs font-semibold">
              <AlertCircle className="w-3.5 h-3.5 text-slate-500" />
              <span>Pencatatan Timesheet Belum Diaktifkan</span>
            </div>
            <h1 className="text-xl font-bold font-serif text-slate-900">
              Pencatatan Timesheet Tidak Aktif
            </h1>
            <p className="text-sm text-slate-600 max-w-lg mx-auto leading-relaxed">
              Pencatatan timesheet belum diaktifkan oleh HR pada profil kepegawaian Anda. Akun Anda
              saat ini tercatat dengan skema{" "}
              <strong className="text-slate-800">Gaji Bulanan Tetap</strong>.
            </p>
          </div>

          <div className="p-4 bg-slate-50 rounded-xl border border-slate-200/60 text-xs text-slate-500 text-left space-y-1.5">
            <div className="font-semibold text-slate-700 flex items-center gap-1.5">
              <span>Ketentuan Presensi & Penggajian Anda:</span>
            </div>
            <ul className="list-disc list-inside space-y-1 text-slate-600">
              <li>
                Pencatatan kehadiran harian Anda dilakukan melalui menu Absensi Harian (Clock-in /
                Clock-out).
              </li>
              <li>
                Gaji pokok dan tunjangan bulanan Anda dihitung otomatis pada periode penggajian
                tanpa perlu menyetor timesheet jam kerja.
              </li>
            </ul>
          </div>

          <div className="pt-2 flex flex-col sm:flex-row items-center justify-center gap-3">
            <Link
              href="/absensi"
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 bg-[#102E50] hover:bg-[#1a4473] text-white text-xs font-semibold rounded-xl shadow-xs transition-colors"
            >
              <Fingerprint className="w-4 h-4 text-[#F2AF3E]" />
              <span>Buka Absensi Harian</span>
            </Link>
            <Link
              href="/dashboard"
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold rounded-xl transition-colors"
            >
              <LayoutDashboard className="w-4 h-4" />
              <span>Kembali ke Beranda</span>
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const searchParams = await props.searchParams;
  const todayStr = getTodayDateStringInTimeZone(config.timezone);
  const availablePeriods = getAvailableTimesheetPeriods(todayStr, config.cutoffDay, 6);

  let selectedPeriod = availablePeriods[0]!;
  if (searchParams?.period) {
    const match = /^(\d{4})-(\d{1,2})$/.exec(searchParams.period.trim());
    if (match) {
      const py = Number(match[1]);
      const pm = Number(match[2]);
      if (pm >= 1 && pm <= 12 && py >= 2020 && py <= 2035) {
        selectedPeriod = getTimesheetPeriod(py, pm, config.cutoffDay);
        if (
          !availablePeriods.some(
            (p) => p.payrollYear === py && p.payrollMonth === pm,
          )
        ) {
          availablePeriods.unshift(selectedPeriod);
        }
      }
    }
  }

  const [timesheetData, eligibleReviewers, daySummaries, todayEntries, periodPreview] =
    await Promise.all([
      getTimesheetSubmissionsByEmployee(ctx.employeeId),
      getEligibleReviewers(ctx.employeeId, employeeRecord?.managerId),
      getTimesheetDaySummaries(ctx.employeeId, selectedPeriod.start, selectedPeriod.end),
      getTimesheetEntriesByDate(ctx.employeeId, todayStr),
      getTimesheetPeriodPreview(ctx.employeeId, selectedPeriod),
    ]);

  const isReadOnly = !hasTimesheetAccess;
  const defaultTab = isReadOnly ? "submissions" : "today";
  const initialTab =
    searchParams?.tab === "history" || searchParams?.tab === "submissions"
      ? searchParams.tab
      : defaultTab;

  return (
    <TimesheetView
      employeeId={ctx.employeeId}
      todayStr={todayStr}
      config={config}
      availablePeriods={availablePeriods}
      daySummaries={daySummaries}
      todayEntries={todayEntries}
      periodPreview={periodPreview}
      submissions={timesheetData.items}
      stats={timesheetData.stats}
      eligibleReviewers={eligibleReviewers}
      hourlyRate={activeContract?.hourlyRate ? Number(activeContract.hourlyRate) : null}
      wageType={activeContract?.wageType || "MONTHLY"}
      canReview={canReview}
      readOnly={isReadOnly}
      initialTab={initialTab}
    />
  );
}
