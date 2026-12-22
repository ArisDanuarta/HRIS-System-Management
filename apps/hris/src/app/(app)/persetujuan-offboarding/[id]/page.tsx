import React from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { getSession, getAuthContext } from "@pspk/auth";
import {
  getFinalApproverCase,
  getInterviewerOffboardingCase,
  getManagerOffboardingCase,
  getNotifyRecipientOffboardingCase,
} from "@/server/queries/offboarding.queries";
import { formatOffboardingDateTime } from "@/components/offboarding/offboarding-labels";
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

  const [finalCaseRaw, managerCaseRaw, notifyCaseRaw, interviewerCaseRaw] = await Promise.all([
    getFinalApproverCase(id, authCtx.employeeId),
    getManagerOffboardingCase(id, authCtx.employeeId),
    getNotifyRecipientOffboardingCase(id, authCtx.employeeId),
    getInterviewerOffboardingCase(id, authCtx.employeeId),
  ]);

  if (!finalCaseRaw && !managerCaseRaw && !notifyCaseRaw && !interviewerCaseRaw) {
    redirect("/forbidden");
  }

  type ReadonlyCaseSource =
    | NonNullable<typeof finalCaseRaw>
    | NonNullable<typeof notifyCaseRaw>
    | (NonNullable<typeof interviewerCaseRaw> & {
        finalApprovalNote?: string | null;
        feedbackLearning?: string | null;
        feedbackImprovement?: string | null;
        feedbackSkippedReason?: string | null;
      });

  const mapReadonlyCaseData = (raw: ReadonlyCaseSource): FinalApproverCaseData => ({
    id: raw.id,
    type: raw.type,
    template: raw.template,
    status: raw.status,
    managerSkipped: raw.managerSkipped,
    managerObjectionNote: raw.managerObjectionNote,
    submittedAt: raw.submittedAt.toISOString(),
    requestedLastDate: raw.requestedLastDate.toISOString(),
    reasonNote: raw.reasonNote,
    noticeWaiverReason: raw.noticeWaiverReason,
    handoverSkippedReason: raw.handoverSkippedReason,
    feedbackLearning: raw.feedbackLearning ?? null,
    feedbackImprovement: raw.feedbackImprovement ?? null,
    feedbackSkippedReason: raw.feedbackSkippedReason ?? null,
    finalApprovalNote: raw.finalApprovalNote ?? null,
    finalApprovedAt: raw.finalApprovedAt?.toISOString() ?? null,
    exitAppliedAt: raw.exitAppliedAt?.toISOString() ?? null,
    employee: {
      id: raw.employee.id,
      employeeNo: raw.employee.employeeNo,
      fullName: raw.employee.fullName,
      joinDate: raw.employee.joinDate.toISOString(),
      departmentName: raw.employee.currentDepartment?.name ?? null,
      positionTitle: raw.employee.currentPosition?.title ?? null,
    },
    approverManager: raw.approverManager
      ? { id: raw.approverManager.id, fullName: raw.approverManager.fullName }
      : null,
    handoverItems: raw.handoverItems.map((h) => ({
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
    clearanceItems: raw.clearanceItems.map((c) => ({
      id: c.id,
      source: c.source,
      responsible: c.responsible,
      title: c.title,
      detail: c.detail,
      status: c.status,
      doneAt: c.doneAt?.toISOString() ?? null,
      note: c.note,
    })),
    documents: raw.documents.map((d) => ({
      id: d.id,
      category: d.category,
      fileName: d.fileName,
      fileKey: d.fileKey,
      fileSize: d.fileSize,
      mimeType: d.mimeType,
      createdAt: d.createdAt.toISOString(),
    })),
    events: raw.events.map((e) => ({
      id: e.id,
      actorId: e.actorId,
      action: e.action,
      fromStatus: e.fromStatus,
      toStatus: e.toStatus,
      note: e.note,
      createdAt: e.createdAt.toISOString(),
    })),
  });

  // Prioritaskan tampilan Pengesah Akhir apabila kasus sedang menunggu pengesahan atau aktor bukan atasan langsung
  const showFinalApproverView =
    Boolean(finalCaseRaw) &&
    (!managerCaseRaw ||
      finalCaseRaw?.status === "PENDING_APPROVAL" ||
      finalCaseRaw?.status === "APPROVED" ||
      finalCaseRaw?.status === "COMPLETED");

  if (showFinalApproverView && finalCaseRaw) {
    return <FinalApprovalView caseData={mapReadonlyCaseData(finalCaseRaw)} />;
  }

  if (managerCaseRaw) {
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

  if (notifyCaseRaw) {
    return (
      <FinalApprovalView
        caseData={mapReadonlyCaseData(notifyCaseRaw)}
        readOnly
        roleLabel="Peran Anda: Penerima Pemberitahuan"
        customGuidance={{
          title: "Pemberitahuan pengesahan langsung oleh HR",
          description:
            "HR telah mengesahkan proses offboarding ini secara langsung dan mencantumkan Anda sebagai penerima pemberitahuan (lihat-saja).",
          tone: "info",
        }}
      />
    );
  }

  if (interviewerCaseRaw) {
    const scheduledLabel = interviewerCaseRaw.exitInterview?.scheduledAt
      ? formatOffboardingDateTime(interviewerCaseRaw.exitInterview.scheduledAt)
      : "Jadwal menunggu konfirmasi HR";
    return (
      <FinalApprovalView
        caseData={mapReadonlyCaseData(interviewerCaseRaw)}
        readOnly
        hideFeedbackTab
        roleLabel="Peran Anda: Pewawancara Exit Interview"
        customGuidance={{
          title: interviewerCaseRaw.exitInterview?.completedAt
            ? "Sesi exit interview telah diselesaikan"
            : `Jadwal exit interview: ${scheduledLabel}`,
          description:
            "Anda ditugaskan oleh HR sebagai pewawancara exit interview untuk kasus ini. Penyelesaian status wawancara dicatat melalui Admin HR.",
          tone: interviewerCaseRaw.exitInterview?.completedAt ? "success" : "info",
        }}
      />
    );
  }

  redirect("/forbidden");
}
