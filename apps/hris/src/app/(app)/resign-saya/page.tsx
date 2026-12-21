import React from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { getSession, getAuthContext } from "@pspk/auth";
import { can } from "@pspk/rbac";
import { prisma, getTodayDateStringInTimeZone } from "@pspk/db";
import { UnlinkedEmployeeNotice } from "@/components/dashboard/unlinked-employee-notice";
import {
  getMyOffboardingCase,
  getMyOffboardingHistory,
} from "@/server/queries/offboarding.queries";
import { computeMinLastDate } from "@/server/services/offboarding/notice-rule";
import {
  MyOffboardingView,
  type MyOffboardingCaseData,
} from "@/components/offboarding/my-offboarding-view";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Resign Saya - HRIS PSPK",
  description: "Pengajuan pengunduran diri, serah terima pekerjaan, dan status offboarding pegawai PSPK",
};

export default async function ResignSayaPage() {
  const reqHeaders = await headers();
  const session = await getSession(reqHeaders);

  if (!session?.user) {
    redirect("/login");
  }

  const authCtx = await getAuthContext(session.user.id);
  if (!authCtx || !can(authCtx, "hris.offboarding.request:own")) {
    redirect("/forbidden");
  }

  const employee = authCtx.employeeId
    ? await prisma.employee.findUnique({
        where: { id: authCtx.employeeId },
        select: {
          id: true,
          employeeNo: true,
          fullName: true,
          joinDate: true,
          currentDepartment: { select: { name: true } },
          currentPosition: { select: { title: true } },
          manager: { select: { fullName: true } },
        },
      })
    : null;

  if (!employee) {
    return <UnlinkedEmployeeNotice roleName="Resign Saya" />;
  }

  const [latestCaseRaw, historyRaw, activeColleagues] = await Promise.all([
    getMyOffboardingCase(employee.id),
    getMyOffboardingHistory(employee.id),
    prisma.employee.findMany({
      where: {
        status: "ACTIVE",
        deletedAt: null,
        id: { not: employee.id },
      },
      orderBy: { fullName: "asc" },
      select: {
        id: true,
        fullName: true,
        employeeNo: true,
      },
    }),
  ]);

  const todayJakarta = getTodayDateStringInTimeZone(
    process.env.APP_TIMEZONE?.trim() || "Asia/Jakarta",
  );
  const minLastDate = computeMinLastDate(todayJakarta);

  const latestCase: MyOffboardingCaseData | null = latestCaseRaw
    ? {
        id: latestCaseRaw.id,
        type: latestCaseRaw.type,
        template: latestCaseRaw.template,
        status: latestCaseRaw.status,
        managerSkipped: latestCaseRaw.managerSkipped,
        managerObjectionNote: latestCaseRaw.managerObjectionNote,
        submittedAt: latestCaseRaw.submittedAt.toISOString(),
        requestedLastDate: latestCaseRaw.requestedLastDate.toISOString(),
        reasonNote: latestCaseRaw.reasonNote,
        noticeWaiverReason: latestCaseRaw.noticeWaiverReason,
        handoverSkippedReason: latestCaseRaw.handoverSkippedReason,
        feedbackLearning: latestCaseRaw.feedbackLearning,
        feedbackImprovement: latestCaseRaw.feedbackImprovement,
        feedbackSkippedReason: latestCaseRaw.feedbackSkippedReason,
        interviewSkippedReason: latestCaseRaw.interviewSkippedReason,
        finalApprovedAt: latestCaseRaw.finalApprovedAt?.toISOString() ?? null,
        exitAppliedAt: latestCaseRaw.exitAppliedAt?.toISOString() ?? null,
        completedAt: latestCaseRaw.completedAt?.toISOString() ?? null,
        approverManager: latestCaseRaw.approverManager
          ? { id: latestCaseRaw.approverManager.id, fullName: latestCaseRaw.approverManager.fullName }
          : null,
        finalApprover: latestCaseRaw.finalApprover
          ? { id: latestCaseRaw.finalApprover.id, fullName: latestCaseRaw.finalApprover.fullName }
          : null,
        handoverItems: latestCaseRaw.handoverItems.map((h) => ({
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
        clearanceItems: latestCaseRaw.clearanceItems.map((c) => ({
          id: c.id,
          source: c.source,
          responsible: c.responsible,
          title: c.title,
          detail: c.detail,
          status: c.status,
          doneAt: c.doneAt?.toISOString() ?? null,
          note: c.note,
        })),
        documents: latestCaseRaw.documents.map((d) => ({
          id: d.id,
          category: d.category,
          fileName: d.fileName,
          fileKey: d.fileKey,
          fileSize: d.fileSize,
          mimeType: d.mimeType,
          createdAt: d.createdAt.toISOString(),
        })),
        events: latestCaseRaw.events.map((e) => ({
          id: e.id,
          actorId: e.actorId,
          action: e.action,
          fromStatus: e.fromStatus,
          toStatus: e.toStatus,
          note: e.note,
          createdAt: e.createdAt.toISOString(),
        })),
        exitInterview: latestCaseRaw.exitInterview
          ? {
              reason: latestCaseRaw.exitInterview.reason,
              explanation: latestCaseRaw.exitInterview.explanation,
              suggestions: latestCaseRaw.exitInterview.suggestions,
              submittedAt: latestCaseRaw.exitInterview.submittedAt?.toISOString() ?? null,
              scheduledAt: latestCaseRaw.exitInterview.scheduledAt?.toISOString() ?? null,
              completedAt: latestCaseRaw.exitInterview.completedAt?.toISOString() ?? null,
              interviewer: latestCaseRaw.exitInterview.interviewer,
            }
          : null,
      }
    : null;

  const history = historyRaw.map((h) => ({
    id: h.id,
    type: h.type,
    status: h.status,
    submittedAt: h.submittedAt.toISOString(),
    requestedLastDate: h.requestedLastDate.toISOString(),
    completedAt: h.completedAt?.toISOString() ?? null,
  }));

  return (
    <MyOffboardingView
      employee={{
        id: employee.id,
        employeeNo: employee.employeeNo,
        fullName: employee.fullName,
        joinDate: employee.joinDate.toISOString(),
        departmentName: employee.currentDepartment?.name ?? null,
        positionTitle: employee.currentPosition?.title ?? null,
        managerName: employee.manager?.fullName ?? null,
      }}
      minLastDate={minLastDate}
      latestCase={latestCase}
      history={history}
      receivers={activeColleagues}
    />
  );
}
