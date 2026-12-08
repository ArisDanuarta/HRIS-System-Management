import React from "react";
import Link from "next/link";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { ShieldAlert, Sliders } from "lucide-react";
import type { Metadata } from "next";
import { getSession, getAuthContext } from "@pspk/auth";
import { can } from "@pspk/rbac";
import { prisma, getModuleFlags, isModuleActive } from "@pspk/db";
import {
  getRecruitmentSummary,
  getJobOpenings,
  getRecruitmentSettings,
  getApplicationsBoardData,
  getActiveInterviewerOptions,
} from "@/server/queries/recruitment.queries";
import { getOrgStructureData } from "@/server/queries/employee.queries";
import { resolveHrisBaseUrl } from "@/lib/public-url";
import { RecruitmentView } from "@/components/recruitment/recruitment-view";
import { RECRUITMENT_COPY } from "@/components/recruitment/copy";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Rekrutmen - HRIS PSPK",
  description: "Kelola lowongan kerja, susun form lamaran publik, dan pantau lamaran masuk PSPK",
  robots: { index: false, follow: false },
};

interface RekrutmenPageProps {
  searchParams: Promise<{ tab?: string; applicationId?: string }>;
}

export default async function RekrutmenPage({ searchParams }: RekrutmenPageProps) {
  const reqHeaders = await headers();
  const session = await getSession(reqHeaders);

  if (!session?.user) {
    redirect("/login");
  }

  const [authCtx, moduleFlags] = await Promise.all([
    getAuthContext(session.user.id),
    getModuleFlags(prisma),
  ]);

  if (!isModuleActive(moduleFlags, "recruitment")) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 p-8 sm:p-12 text-center max-w-lg mx-auto shadow-xs my-12">
        <div className="w-12 h-12 rounded-full bg-amber-50 text-amber-700 flex items-center justify-center mx-auto mb-4 border border-amber-200">
          <Sliders className="w-6 h-6" />
        </div>
        <h2 className="text-lg font-bold text-[#102E50] mb-2 font-heading">
          {RECRUITMENT_COPY.errors.moduleDisabledTitle}
        </h2>
        <p className="text-xs text-slate-500 leading-relaxed mb-6">
          {RECRUITMENT_COPY.errors.moduleDisabledBody}
        </p>
        <Link
          href="/dashboard"
          className="inline-flex items-center gap-2 px-4 py-2 bg-[#102E50] text-white text-xs font-semibold rounded-xl hover:bg-[#0c233d]"
        >
          Kembali ke Beranda
        </Link>
      </div>
    );
  }

  const canReadAll = Boolean(authCtx && can(authCtx, "hris.recruitment.read:all"));
  const canReviewAssigned = Boolean(authCtx && can(authCtx, "hris.recruitment.review:assigned"));

  if (!authCtx || (!canReadAll && !canReviewAssigned)) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 p-8 sm:p-12 text-center max-w-lg mx-auto shadow-xs my-12">
        <div className="w-12 h-12 rounded-full bg-rose-50 text-[#A8281C] flex items-center justify-center mx-auto mb-4 border border-rose-200">
          <ShieldAlert className="w-6 h-6" />
        </div>
        <h2 className="text-lg font-bold text-[#102E50] mb-2 font-heading">
          {RECRUITMENT_COPY.errors.forbiddenTitle}
        </h2>
        <p className="text-xs text-slate-500 leading-relaxed mb-6">
          {RECRUITMENT_COPY.errors.forbiddenBody}
        </p>
        <Link
          href="/dashboard"
          className="inline-flex items-center gap-2 px-4 py-2 bg-[#102E50] text-white text-xs font-semibold rounded-xl hover:bg-[#0c233d]"
        >
          Kembali ke Beranda
        </Link>
      </div>
    );
  }

  const sp = await searchParams;
  const initialTab = !canReadAll
    ? "applicants"
    : sp.tab === "pelamar"
      ? "applicants"
      : sp.tab === "lowongan"
        ? "jobs"
        : sp.tab === "pengaturan"
          ? "settings"
          : "summary";

  const [
    initialSummary,
    initialJobs,
    initialSettings,
    initialBoard,
    interviewerOptions,
    orgDepartments,
  ] = await Promise.all([
    canReadAll
      ? getRecruitmentSummary(authCtx)
      : Promise.resolve({
          stats: {
            openJobsCount: 0,
            unreadApplicationsCount: 0,
            inProcessCount: 0,
            hiredThisMonthCount: 0,
          },
          closingSoonJobs: [],
          unreadApplications: [],
          applicationsByJob: [],
          applicationsBySource: [],
        }),
    canReadAll ? getJobOpenings(authCtx, "WITH_ARCHIVED") : Promise.resolve([]),
    canReadAll ? getRecruitmentSettings(authCtx) : Promise.resolve(null),
    getApplicationsBoardData(authCtx, {}),
    getActiveInterviewerOptions(authCtx),
    canReadAll ? getOrgStructureData() : Promise.resolve([]),
  ]);

  const departments = orgDepartments.map((d) => ({ id: d.id, name: d.name }));
  const baseOrigin = resolveHrisBaseUrl(reqHeaders);
  const canCreateEmployee =
    authCtx.roles.includes("super_admin") || authCtx.roles.includes("admin_hr");

  return (
    <RecruitmentView
      initialSummary={initialSummary}
      initialJobs={initialJobs}
      initialSettings={initialSettings}
      initialBoard={initialBoard}
      interviewerOptions={interviewerOptions}
      departments={departments}
      baseOrigin={baseOrigin}
      canReadAll={canReadAll}
      canManage={can(authCtx, "hris.recruitment.manage:all")}
      canReviewAssigned={canReviewAssigned}
      canPublish={can(authCtx, "hris.recruitment.publish:all")}
      canAccessTalentPool={
        isModuleActive(moduleFlags, "talent_pool") &&
        can(authCtx, "hris.talent_pool.read:all")
      }
      canCreateEmployee={canCreateEmployee}
      currentEmployeeId={authCtx.employeeId ?? null}
      currentUserEmail={session.user.email || ""}
      currentUserName={session.user.name || ""}
      initialTab={initialTab}
      initialApplicationId={sp.applicationId || null}
    />
  );
}
