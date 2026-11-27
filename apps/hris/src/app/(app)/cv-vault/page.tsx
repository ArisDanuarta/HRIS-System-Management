import React from "react";
import Link from "next/link";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { ShieldAlert, Sliders } from "lucide-react";
import { getSession, getAuthContext } from "@pspk/auth";
import { can } from "@pspk/rbac";
import { prisma, getModuleFlags, isModuleActive } from "@pspk/db";
import type { Metadata } from "next";
import {
  getTalentPoolDirectory,
  getTalentPoolStats,
  getTalentFilterOptions,
} from "@/server/queries/talent-pool.queries";
import { getPublicConsentConfig } from "@/server/queries/public-job.queries";
import { talentPoolFilterSchema } from "@/server/schemas/talent-pool.schema";
import { TalentPoolView } from "@/components/talent-pool/talent-pool-view";
import { CV_VAULT_COPY } from "@/components/talent-pool/copy";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "CV Vault - HRIS PSPK",
  description: "Gudang CV, riwayat kerja, dan kualifikasi pelamar, pegawai, serta alumni PSPK",
  robots: { index: false, follow: false },
};

interface CvVaultPageProps {
  searchParams: Promise<{
    q?: string;
    source?: string;
    education?: string;
    exp?: string;
    status?: string;
    contact?: string;
    retention?: string;
    appResult?: string;
    applied?: string;
    skills?: string;
    domains?: string;
    docs?: string;
    sort?: string;
    page?: string;
  }>;
}

export default async function CvVaultPage({ searchParams }: CvVaultPageProps) {
  const reqHeaders = await headers();
  const session = await getSession(reqHeaders);

  if (!session?.user) {
    redirect("/login");
  }

  const [authCtx, moduleFlags] = await Promise.all([
    getAuthContext(session.user.id),
    getModuleFlags(prisma),
  ]);

  if (!isModuleActive(moduleFlags, "talent_pool")) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 p-8 sm:p-12 text-center max-w-lg mx-auto shadow-xs my-12">
        <div className="w-12 h-12 rounded-full bg-amber-50 text-amber-700 flex items-center justify-center mx-auto mb-4 border border-amber-200">
          <Sliders className="w-6 h-6" />
        </div>
        <h2 className="text-lg font-bold text-[#102E50] mb-2 font-heading">
          {CV_VAULT_COPY.errors.moduleDisabledTitle}
        </h2>
        <p className="text-xs text-slate-500 leading-relaxed mb-6">
          {CV_VAULT_COPY.errors.moduleDisabledBody}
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

  if (!authCtx || !can(authCtx, "hris.talent_pool.read:all")) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 p-8 sm:p-12 text-center max-w-lg mx-auto shadow-xs my-12">
        <div className="w-12 h-12 rounded-full bg-rose-50 text-[#A8281C] flex items-center justify-center mx-auto mb-4 border border-rose-200">
          <ShieldAlert className="w-6 h-6" />
        </div>
        <h2 className="text-lg font-bold text-[#102E50] mb-2 font-heading">
          {CV_VAULT_COPY.errors.forbiddenTitle}
        </h2>
        <p className="text-xs text-slate-500 leading-relaxed mb-6">
          {CV_VAULT_COPY.errors.forbiddenBody}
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
  const parsedFilters = talentPoolFilterSchema.parse({
    q: sp.q || "",
    source: sp.source || "ALL",
    education: sp.education || "ALL",
    experienceBucket: sp.exp || "ALL",
    status: sp.status || "ALL",
    contactStatus: sp.contact || "ALL",
    retentionFilter: sp.retention || "ALL",
    lastApplicationResult: sp.appResult || "ALL",
    appliedEver: sp.applied || "ALL",
    skills: sp.skills ? sp.skills.split(",").filter(Boolean) : [],
    domains: sp.domains ? sp.domains.split(",").filter(Boolean) : [],
    docCategories: sp.docs ? sp.docs.split(",").filter(Boolean) : [],
    sortBy: sp.sort || "RECENT",
    page: sp.page || 1,
    pageSize: 20,
  });

  const [initialDirectory, initialStats, filterOptions, consentConfig] = await Promise.all([
    getTalentPoolDirectory(parsedFilters, authCtx),
    getTalentPoolStats(authCtx),
    getTalentFilterOptions(authCtx),
    getPublicConsentConfig(),
  ]);

  return (
    <TalentPoolView
      initialDirectory={initialDirectory}
      initialStats={initialStats}
      filterOptions={filterOptions}
      initialFilters={parsedFilters}
      canManage={can(authCtx, "hris.talent_pool.manage:all")}
      canContact={can(authCtx, "hris.talent_pool.contact:all")}
      canExport={can(authCtx, "hris.talent_pool.export:all")}
      contactEmail={consentConfig.contactEmail}
      currentUserEmail={session.user.email || ""}
      currentUserName={session.user.name || ""}
    />
  );
}
