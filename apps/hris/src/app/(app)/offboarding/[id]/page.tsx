import React from "react";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import type { Metadata } from "next";
import { getSession, getAuthContext } from "@pspk/auth";
import { can } from "@pspk/rbac";
import { getTodayDateStringInTimeZone } from "@pspk/db";
import {
  getFinalApproverCandidates,
  getHrOffboardingCase,
  getLastSelectedFinalApproverId,
  getOffboardingNonHrAccessTarget,
} from "@/server/queries/offboarding.queries";
import { getOffboardingReadiness } from "@/server/services/offboarding/readiness";
import { computeMinLastDate } from "@/server/services/offboarding/notice-rule";
import {
  HrCaseDetail,
  type HrCaseDetailData,
} from "@/components/offboarding/hr-case-detail";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Detail Kasus Offboarding - HRIS PSPK",
  description: "Pengelolaan lengkap serah terima, fasilitas, exit interview, dan pengesahan offboarding",
};

export default async function HrOffboardingDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const reqHeaders = await headers();
  const session = await getSession(reqHeaders);

  if (!session?.user) {
    redirect("/login");
  }

  const [{ id }, sp, authCtx] = await Promise.all([
    params,
    searchParams,
    getAuthContext(session.user.id),
  ]);
  if (!authCtx) {
    redirect("/forbidden");
  }

  if (!can(authCtx, "hris.offboarding.manage:all")) {
    if (authCtx.employeeId) {
      const target = await getOffboardingNonHrAccessTarget(id, authCtx.employeeId);
      if (target) {
        redirect(target);
      }
    }
    redirect("/forbidden");
  }
  const caseRaw = await getHrOffboardingCase(id);
  if (!caseRaw) {
    notFound();
  }

  // Aturan konflik kepentingan: HR tidak memproses kasus miliknya sendiri dari portal HR
  if (authCtx.employeeId && caseRaw.employeeId === authCtx.employeeId) {
    redirect("/resign-saya");
  }

  const [readiness, approverCandidates, defaultApproverId] = await Promise.all([
    getOffboardingReadiness(caseRaw.id),
    getFinalApproverCandidates(caseRaw.employeeId),
    getLastSelectedFinalApproverId(),
  ]);

  const todayStr = getTodayDateStringInTimeZone(
    process.env.APP_TIMEZONE?.trim() || "Asia/Jakarta",
  );
  const minLastDate = computeMinLastDate(todayStr);

  const caseData: HrCaseDetailData = {
    id: caseRaw.id,
    type: caseRaw.type,
    template: caseRaw.template,
    status: caseRaw.status,
    managerSkipped: caseRaw.managerSkipped,
    managerObjectionNote: caseRaw.managerObjectionNote,
    hasServiceBond: caseRaw.hasServiceBond,
    approvalMode: caseRaw.approvalMode,
    submittedAt: caseRaw.submittedAt.toISOString(),
    requestedLastDate: caseRaw.requestedLastDate.toISOString(),
    reasonNote: caseRaw.reasonNote,
    noticeWaiverReason: caseRaw.noticeWaiverReason,
    handoverSkippedReason: caseRaw.handoverSkippedReason,
    feedbackLearning: caseRaw.feedbackLearning,
    feedbackImprovement: caseRaw.feedbackImprovement,
    feedbackSkippedReason: caseRaw.feedbackSkippedReason,
    interviewSkippedReason: caseRaw.interviewSkippedReason,
    finalApprovalNote: caseRaw.finalApprovalNote,
    finalApprovedAt: caseRaw.finalApprovedAt?.toISOString() ?? null,
    exitAppliedAt: caseRaw.exitAppliedAt?.toISOString() ?? null,
    completedAt: caseRaw.completedAt?.toISOString() ?? null,
    employee: {
      id: caseRaw.employee.id,
      employeeNo: caseRaw.employee.employeeNo,
      fullName: caseRaw.employee.fullName,
      joinDate: caseRaw.employee.joinDate.toISOString(),
      departmentName: caseRaw.employee.currentDepartment?.name ?? null,
      positionTitle: caseRaw.employee.currentPosition?.title ?? null,
    },
    approverManager: caseRaw.approverManager
      ? { id: caseRaw.approverManager.id, fullName: caseRaw.approverManager.fullName }
      : null,
    finalApprover: caseRaw.finalApprover
      ? { id: caseRaw.finalApprover.id, fullName: caseRaw.finalApprover.fullName }
      : null,
    handoverItems: caseRaw.handoverItems.map((h) => ({
      id: h.id,
      subject: h.subject,
      projectLeader: h.projectLeader,
      jobDesc: h.jobDesc,
      outputDetail: h.outputDetail,
      outputLocation: h.outputLocation,
      followUp: h.followUp,
      receiverId: h.receiverId,
      receiver: h.receiver,
      status: h.status,
      reviewNote: h.reviewNote,
    })),
    clearanceItems: caseRaw.clearanceItems.map((c) => ({
      id: c.id,
      source: c.source,
      responsible: c.responsible,
      title: c.title,
      detail: c.detail,
      status: c.status,
      doneAt: c.doneAt?.toISOString() ?? null,
      note: c.note,
    })),
    documents: caseRaw.documents.map((d) => ({
      id: d.id,
      category: d.category,
      fileName: d.fileName,
      fileKey: d.fileKey,
      fileSize: d.fileSize,
      mimeType: d.mimeType,
      createdAt: d.createdAt.toISOString(),
    })),
    events: caseRaw.events.map((e) => ({
      id: e.id,
      actorId: e.actorId,
      action: e.action,
      fromStatus: e.fromStatus,
      toStatus: e.toStatus,
      note: e.note,
      createdAt: e.createdAt.toISOString(),
    })),
    exitInterview: caseRaw.exitInterview
      ? {
          reason: caseRaw.exitInterview.reason,
          explanation: caseRaw.exitInterview.explanation,
          suggestions: caseRaw.exitInterview.suggestions,
          submittedAt: caseRaw.exitInterview.submittedAt?.toISOString() ?? null,
          scheduledAt: caseRaw.exitInterview.scheduledAt?.toISOString() ?? null,
          interviewerId: caseRaw.exitInterview.interviewerId,
          interviewer: caseRaw.exitInterview.interviewer
            ? {
                id: caseRaw.exitInterview.interviewer.id,
                fullName: caseRaw.exitInterview.interviewer.fullName,
              }
            : null,
          interviewerNote: caseRaw.exitInterview.interviewerNote,
          completedAt: caseRaw.exitInterview.completedAt?.toISOString() ?? null,
        }
      : null,
  };

  const isCurrentUserManager = Boolean(
    authCtx.employeeId && caseRaw.approverManager?.id === authCtx.employeeId,
  );

  return (
    <HrCaseDetail
      caseData={caseData}
      readiness={readiness}
      approverCandidates={approverCandidates}
      defaultApproverId={defaultApproverId}
      minLastDate={minLastDate}
      initialTab={typeof sp.tab === "string" ? sp.tab : undefined}
      isCurrentUserManager={isCurrentUserManager}
    />
  );
}
