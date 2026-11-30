import React from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getSession, getUserProfile, getAuthContext } from "@pspk/auth";
import { can } from "@pspk/rbac";
import {
  prisma,
  getModuleFlags,
  isModuleActive,
  getTimesheetConfig,
  getTodayDateStringInTimeZone,
  getAvailableTimesheetPeriods,
} from "@pspk/db";
import {
  getTimesheetSubmissionsForReviewer,
  getTimesheetOrganizationOverview,
  getMissingTimesheets,
} from "@/server/queries/timesheet.queries";
import { TimesheetApprovalView } from "@/components/timesheet/approval/timesheet-approval-view";
import { MONTH_NAMES_ID } from "@/components/timesheet/submission-status";
import { UnlinkedEmployeeNotice } from "@/components/dashboard/unlinked-employee-notice";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Persetujuan Timesheet - HRIS PSPK",
  description: "Persetujuan lembar kerja jam kerja karyawan freelance PSPK",
};

export default async function TimesheetApprovalPage(props: {
  searchParams?: Promise<{ submissionId?: string }>;
}) {
  const reqHeaders = await headers();
  const session = await getSession(reqHeaders);

  if (!session?.user) {
    redirect("/login");
  }

  // Route Guard: Pastikan modul Timesheet aktif
  const moduleFlags = await getModuleFlags(prisma);
  if (!isModuleActive(moduleFlags, "timesheet")) {
    redirect("/dashboard");
  }

  const searchParams = await props.searchParams;
  if (searchParams?.submissionId) {
    redirect(`/timesheet/persetujuan/${searchParams.submissionId}`);
  }

  const [ctx, userProfile] = await Promise.all([
    getAuthContext(session.user.id),
    getUserProfile(session.user.id),
  ]);

  if (!ctx || !ctx.employeeId || !userProfile?.employee) {
    return <UnlinkedEmployeeNotice roleName="Atasan / Lead Reviewer" />;
  }

  // Otorisasi: Pastikan memiliki hak review tim atau baca seluruh organisasi
  const canReview =
    can(ctx, "hris.timesheet.review:team") ||
    ctx.roles.includes("manager") ||
    ctx.roles.includes("admin_hr") ||
    ctx.roles.includes("super_admin");
  const canReadAll = can(ctx, "hris.timesheet.read:all");

  if (!canReview && !canReadAll) {
    redirect("/timesheet");
  }

  const config = await getTimesheetConfig(prisma);
  const todayStr = getTodayDateStringInTimeZone(config.timezone);
  const currentPeriod = getAvailableTimesheetPeriods(todayStr, config.cutoffDay, 1)[0]!;
  const currentPeriodLabel = `${MONTH_NAMES_ID[currentPeriod.payrollMonth - 1]} ${currentPeriod.payrollYear}`;

  const [timesheetData, orgOverview, missingEmployees] = await Promise.all([
    canReview
      ? getTimesheetSubmissionsForReviewer(ctx.employeeId)
      : Promise.resolve({
          items: [],
          stats: {
            totalAssigned: 0,
            needsReviewCount: 0,
            approvedCount: 0,
            rejectedCount: 0,
            totalHoursApproved: 0,
            totalHoursPending: 0,
          },
        }),
    canReadAll ? getTimesheetOrganizationOverview(ctx) : Promise.resolve({ items: [] }),
    canReadAll
      ? getMissingTimesheets(ctx, {
          payrollYear: currentPeriod.payrollYear,
          payrollMonth: currentPeriod.payrollMonth,
        })
      : Promise.resolve([]),
  ]);

  return (
    <TimesheetApprovalView
      items={timesheetData.items}
      stats={timesheetData.stats}
      currentEmployeeId={ctx.employeeId}
      canReview={canReview}
      canReadAll={canReadAll}
      orgItems={orgOverview.items}
      missingEmployees={missingEmployees}
      currentPeriodLabel={currentPeriodLabel}
    />
  );
}
