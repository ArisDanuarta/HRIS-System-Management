import React from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { getSession, getAuthContext } from "@pspk/auth";
import {
  getFinalApproverCase,
  getManagerOffboardingCase,
} from "@/server/queries/offboarding.queries";
import {
  ManagerCaseView,
  type ManagerCaseData,
} from "@/components/offboarding/manager-case-view";
import {
  FinalApprovalView,
  type FinalApproverCaseData,
} from "@/components/offboarding/final-approval-view";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Detail Persetujuan Offboarding - HRIS PSPK",
  description: "Tinjauan dan persetujuan proses offboarding pegawai PSPK",
};

export default async function DetailPersetujuanOffboardingPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const reqHeaders = await headers();
  const session = await getSession(reqHeaders);

  if (!session?.user) {
    redirect("/login");
  }

  const authCtx = await getAuthContext(session.user.id);
  if (!authCtx || !authCtx.employeeId) {
    redirect("/forbidden");
  }

  const { id } = await params;

  const [finalCaseRaw, managerCaseRaw] = await Promise.all([
    getFinalApproverCase(id, authCtx.employeeId),
    getManagerOffboardingCase(id, authCtx.employeeId),
  ]);

  if (!finalCaseRaw && !managerCaseRaw) {
    redirect("/forbidden");
  }

  // Prioritaskan tampilan Pengesah Akhir apabila kasus sedang menunggu pengesahan atau aktor bukan atasan langsung
  const showFinalApproverView =
    Boolean(finalCaseRaw) &&
    (!managerCaseRaw ||
      finalCaseRaw?.status === "PENDING_APPROVAL" ||
      finalCaseRaw?.status === "APPROVED" ||
      finalCaseRaw?.status === "COMPLETED");

  if (showFinalApproverView && finalCaseRaw) {
    const data: FinalApproverCaseData = {
      id: finalCaseRaw.id,
      type: finalCaseRaw.type,
      template: finalCaseRaw.template,
      status: finalCaseRaw.status,
      managerSkipped: finalCaseRaw.managerSkipped,
      managerObjectionNote: finalCaseRaw.managerObjectionNote,
      submittedAt: finalCaseRaw.submittedAt.toISOString(),
      requestedLastDate: finalCaseRaw.requestedLastDate.toISOString(),
      reasonNote: finalCaseRaw.reasonNote,
      noticeWaiverReason: finalCaseRaw.noticeWaiverReason,
      handoverSkippedReason: finalCaseRaw.handoverSkippedReason,
      feedbackLearning: finalCaseRaw.feedbackLearning,
      feedbackImprovement: finalCaseRaw.feedbackImprovement,
      feedbackSkippedReason: finalCaseRaw.feedbackSkippedReason,
      finalApprovalNote: finalCaseRaw.finalApprovalNote,
      finalApprovedAt: finalCaseRaw.finalApprovedAt?.toISOString() ?? null,
      exitAppliedAt: finalCaseRaw.exitAppliedAt?.toISOString() ?? null,
      employee: {
        id: finalCaseRaw.employee.id,
        employeeNo: finalCaseRaw.employee.employeeNo,
        fullName: finalCaseRaw.employee.fullName,
        joinDate: finalCaseRaw.employee.joinDate.toISOString(),
        departmentName: finalCaseRaw.employee.currentDepartment?.name ?? null,
        positionTitle: finalCaseRaw.employee.currentPosition?.title ?? null,
      },
      approverManager: finalCaseRaw.approverManager
        ? { id: finalCaseRaw.approverManager.id, fullName: finalCaseRaw.approverManager.fullName }
        : null,
      handoverItems: finalCaseRaw.handoverItems.map((h) => ({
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
      clearanceItems: finalCaseRaw.clearanceItems.map((c) => ({
        id: c.id,
        source: c.source,
        responsible: c.responsible,
        title: c.title,
        detail: c.detail,
        status: c.status,
        doneAt: c.doneAt?.toISOString() ?? null,
        note: c.note,
      })),
      documents: finalCaseRaw.documents.map((d) => ({
        id: d.id,
        category: d.category,
        fileName: d.fileName,
        fileKey: d.fileKey,
        fileSize: d.fileSize,
        mimeType: d.mimeType,
        createdAt: d.createdAt.toISOString(),
      })),
      events: finalCaseRaw.events.map((e) => ({
        id: e.id,
        actorId: e.actorId,
        action: e.action,
        fromStatus: e.fromStatus,
        toStatus: e.toStatus,
        note: e.note,
        createdAt: e.createdAt.toISOString(),
      })),
    };

    return <FinalApprovalView caseData={data} />;
  }

  // Tampilan Atasan Langsung (query MANAGER_CASE_SELECT: tidak pernah memuat umpan balik & exit interview)
  if (!managerCaseRaw) {
    redirect("/forbidden");
  }

  const managerData: ManagerCaseData = {
    id: managerCaseRaw.id,
    type: managerCaseRaw.type,
    template: managerCaseRaw.template,
    status: managerCaseRaw.status,
    managerSkipped: managerCaseRaw.managerSkipped,
    managerObjectionNote: managerCaseRaw.managerObjectionNote,
    submittedAt: managerCaseRaw.submittedAt.toISOString(),
    requestedLastDate: managerCaseRaw.requestedLastDate.toISOString(),
    reasonNote: managerCaseRaw.reasonNote,
    noticeWaiverReason: managerCaseRaw.noticeWaiverReason,
    handoverSkippedReason: managerCaseRaw.handoverSkippedReason,
    finalApprovedAt: managerCaseRaw.finalApprovedAt?.toISOString() ?? null,
    exitAppliedAt: managerCaseRaw.exitAppliedAt?.toISOString() ?? null,
    employee: {
      id: managerCaseRaw.employee.id,
      employeeNo: managerCaseRaw.employee.employeeNo,
      fullName: managerCaseRaw.employee.fullName,
      joinDate: managerCaseRaw.employee.joinDate.toISOString(),
      departmentName: managerCaseRaw.employee.currentDepartment?.name ?? null,
      positionTitle: managerCaseRaw.employee.currentPosition?.title ?? null,
    },
    handoverItems: managerCaseRaw.handoverItems.map((h) => ({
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
    clearanceItems: managerCaseRaw.clearanceItems.map((c) => ({
      id: c.id,
      source: c.source,
      responsible: c.responsible,
      title: c.title,
      detail: c.detail,
      status: c.status,
      doneAt: c.doneAt?.toISOString() ?? null,
      note: c.note,
    })),
    documents: managerCaseRaw.documents.map((d) => ({
      id: d.id,
      category: d.category,
      fileName: d.fileName,
      fileKey: d.fileKey,
      fileSize: d.fileSize,
      mimeType: d.mimeType,
      createdAt: d.createdAt.toISOString(),
    })),
    events: managerCaseRaw.events.map((e) => ({
      id: e.id,
      actorId: e.actorId,
      action: e.action,
      fromStatus: e.fromStatus,
      toStatus: e.toStatus,
      note: e.note,
      createdAt: e.createdAt.toISOString(),
    })),
  };

  return <ManagerCaseView caseData={managerData} />;
}
