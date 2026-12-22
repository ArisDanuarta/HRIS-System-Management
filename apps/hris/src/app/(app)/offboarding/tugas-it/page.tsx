import React from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { getSession, getAuthContext } from "@pspk/auth";
import { can } from "@pspk/rbac";
import { getTodayDateStringInTimeZone, diffCalendarDays } from "@pspk/db";
import { resolveAppUrl } from "@pspk/shared";
import { getItClearanceTasks } from "@/server/queries/offboarding.queries";
import { ItTasksView, type ItTaskItem } from "@/components/offboarding/it-tasks-view";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Tugas IT Offboarding - HRIS PSPK",
  description: "Daftar pencabutan akun kerja dan pengalihan kredensial pegawai offboarding untuk Admin IT",
};

export default async function TugasItOffboardingPage() {
  const reqHeaders = await headers();
  const session = await getSession(reqHeaders);

  if (!session?.user) {
    redirect("/login");
  }

  const authCtx = await getAuthContext(session.user.id);
  if (!authCtx || !can(authCtx, "hris.offboarding.clearance_it:all")) {
    redirect("/forbidden");
  }

  const rawTasks = await getItClearanceTasks();
  const todayStr = getTodayDateStringInTimeZone(
    process.env.APP_TIMEZONE?.trim() || "Asia/Jakarta",
  );

  const tasks: ItTaskItem[] = rawTasks.map((t) => {
    const lastDateStr = t.case.requestedLastDate.toISOString().slice(0, 10);
    return {
      id: t.id,
      caseId: t.caseId,
      source: t.source,
      title: t.title,
      detail: t.detail,
      status: t.status,
      caseStatus: t.case.status,
      requestedLastDate: t.case.requestedLastDate.toISOString(),
      exitAppliedAt: t.case.exitAppliedAt?.toISOString() ?? null,
      daysLeft: diffCalendarDays(todayStr, lastDateStr),
      employeeName: t.case.employee.fullName,
      employeeNo: t.case.employee.employeeNo,
      departmentName: t.case.employee.currentDepartment?.name ?? null,
      credentialSync: t.credentialSync,
    };
  });

  const sysmgmtUrl = resolveAppUrl(
    "sysmgmt",
    process.env.SYSMGMT_URL || process.env.NEXT_PUBLIC_SYSMGMT_URL,
  );

  return <ItTasksView tasks={tasks} sysmgmtUrl={sysmgmtUrl} />;
}
