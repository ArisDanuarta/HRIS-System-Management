import React from "react";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { getSession, getUserProfile, getAuthContext } from "@pspk/auth";
import { can } from "@pspk/rbac";
import { prisma, getModuleFlags, isModuleActive } from "@pspk/db";
import { getTimesheetSubmissionDetail } from "@/server/queries/timesheet.queries";
import { SubmissionReviewPage } from "@/components/timesheet/approval/submission-review-page";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Tinjau Timesheet - HRIS PSPK",
  description: "Workspace peninjauan harian dan keputusan approval timesheet PSPK",
};

export default async function TimesheetSubmissionReviewRoute(props: {
  params: Promise<{ submissionId: string }>;
}) {
  const { submissionId } = await props.params;
  const reqHeaders = await headers();
  const session = await getSession(reqHeaders);

  if (!session?.user) {
    redirect("/login");
  }

  const moduleFlags = await getModuleFlags(prisma);
  if (!isModuleActive(moduleFlags, "timesheet")) {
    redirect("/dashboard");
  }

  const userProfile = await getUserProfile(session.user.id);
  const ctx = getAuthContext(userProfile);

  if (!ctx?.employeeId) {
    redirect("/dashboard");
  }

  const canAccessApproval =
    can(ctx, "hris.timesheet.review:team") ||
    can(ctx, "hris.timesheet.read:all") ||
    ctx.roles.includes("manager") ||
    ctx.roles.includes("admin_hr") ||
    ctx.roles.includes("super_admin");

  if (!canAccessApproval) {
    redirect("/timesheet");
  }

  let detail = null;
  try {
    detail = await getTimesheetSubmissionDetail(submissionId, ctx);
  } catch {
    redirect("/timesheet/persetujuan");
  }

  if (!detail) {
    notFound();
  }

  return <SubmissionReviewPage detail={detail} currentEmployeeId={ctx.employeeId} />;
}
