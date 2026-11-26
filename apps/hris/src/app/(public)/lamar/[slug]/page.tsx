import React from "react";
import type { Metadata } from "next";
import { FileQuestion, Lock } from "lucide-react";
import { prisma, getModuleFlags, isModuleActive } from "@pspk/db";
import {
  getPublicConsentConfig,
  getPublicJobOpeningBySlug,
} from "@/server/queries/public-job.queries";
import { ApplyForm } from "@/components/public-apply/apply-form";
import { PUBLIC_APPLY_COPY } from "@/components/public-apply/copy";

export const dynamic = "force-dynamic";

interface PublicApplyPageProps {
  params: Promise<{ slug: string }>;
}

export async function generateMetadata({
  params,
}: PublicApplyPageProps): Promise<Metadata> {
  const { slug } = await params;
  const job = await getPublicJobOpeningBySlug(slug);

  if (!job) {
    return {
      title: "Lowongan Tidak Ditemukan - PSPK",
      robots: { index: false, follow: false },
    };
  }

  return {
    title: `Lamar: ${job.title} - PSPK`,
    description: `Formulir lamaran resmi PSPK untuk posisi ${job.title}`,
    robots: { index: false, follow: false },
  };
}

export default async function PublicApplyPage({ params }: PublicApplyPageProps) {
  const { slug } = await params;

  const [moduleFlags, job, consentConfig] = await Promise.all([
    getModuleFlags(prisma),
    getPublicJobOpeningBySlug(slug),
    getPublicConsentConfig(),
  ]);

  if (!isModuleActive(moduleFlags, "recruitment")) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 p-8 sm:p-10 text-center shadow-xs space-y-3">
        <div className="w-12 h-12 rounded-full bg-amber-50 text-amber-700 border border-amber-200 flex items-center justify-center mx-auto">
          <Lock className="w-6 h-6" />
        </div>
        <h1 className="text-xl font-bold text-[#102E50] font-heading">
          {PUBLIC_APPLY_COPY.moduleClosedTitle}
        </h1>
        <p className="text-sm text-slate-600 max-w-md mx-auto">
          {PUBLIC_APPLY_COPY.moduleClosedBody}
        </p>
      </div>
    );
  }

  if (!job) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 p-8 sm:p-10 text-center shadow-xs space-y-3">
        <div className="w-12 h-12 rounded-full bg-slate-100 text-slate-500 border border-slate-200 flex items-center justify-center mx-auto">
          <FileQuestion className="w-6 h-6" />
        </div>
        <h1 className="text-xl font-bold text-[#102E50] font-heading">
          {PUBLIC_APPLY_COPY.notFoundTitle}
        </h1>
        <p className="text-sm text-slate-600 max-w-md mx-auto">
          {PUBLIC_APPLY_COPY.notFoundBody}
        </p>
      </div>
    );
  }

  const isExpired = job.closesAt ? new Date(job.closesAt).getTime() < Date.now() : false;

  if (job.status === "DRAFT") {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 p-8 sm:p-10 text-center shadow-xs space-y-3">
        <div className="w-12 h-12 rounded-full bg-amber-50 text-amber-700 border border-amber-200 flex items-center justify-center mx-auto">
          <Lock className="w-6 h-6" />
        </div>
        <h1 className="text-xl font-bold text-[#102E50] font-heading">{job.title}</h1>
        <p className="text-sm text-slate-600 max-w-md mx-auto">
          {PUBLIC_APPLY_COPY.draftBody}
        </p>
      </div>
    );
  }

  if (job.status !== "OPEN" || isExpired) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 p-8 sm:p-10 text-center shadow-xs space-y-3">
        <div className="w-12 h-12 rounded-full bg-rose-50 text-[#A8281C] border border-rose-200 flex items-center justify-center mx-auto">
          <Lock className="w-6 h-6" />
        </div>
        <h1 className="text-xl font-bold text-[#102E50] font-heading">{job.title}</h1>
        <p className="text-sm text-slate-600 max-w-md mx-auto">
          {PUBLIC_APPLY_COPY.closedBody}
        </p>
      </div>
    );
  }

  return <ApplyForm job={job} consentConfig={consentConfig} />;
}
